# Chapter 7: FastAPI WebSockets, SSE & Real-Time Streaming

> **Navigation:** [← Chapter 6: Authentication and Security](./ch06-authentication-and-security.md) | [Phase 10 Home](./README.md) | [Chapter 8: FastAPI Background Tasks & Production Patterns →](./ch08-fastapi-background-tasks-and-patterns.md)

---

## 1. Introduction

Traditional HTTP works like sending letters: the client sends a request, waits for a response, and the conversation ends. Real-time applications—like live chat rooms, collaborative editors, stock tickers, and AI/LLM token streaming—need the server to push data **the instant it happens** without the client constantly asking *"Anything new yet?"*

FastAPI (built on Starlette and ASGI) natively supports both **WebSockets** (two-way, full-duplex persistent connections) and **Server-Sent Events (SSE)** (one-way server-to-client streaming over standard HTTP). In this chapter, you'll learn the FastAPI `WebSocket` lifecycle, how to build safe multi-room connection managers, how to authenticate WebSockets when browsers restrict headers, how to scale across multiple Uvicorn workers with Redis Pub/Sub, how to stream AI tokens with SSE, and how to handle heartbeats and backpressure.

---

## 2. Prerequisites

- [Chapter 1: FastAPI & ASGI Introduction](./ch01-fastapi-and-asgi-introduction.md) — `async def`, ASGI event loop, and Uvicorn workers.
- [Chapter 3: Dependency Injection, Middleware and Lifecycle](./ch03-dependency-injection-middleware-and-lifecycle.md) — `lifespan` and `Depends`.
- [Chapter 5: Request and Response Handling](./ch05-request-and-response-handling.md) — `StreamingResponse` and SSE basics.
- [Chapter 6: Authentication and Security](./ch06-authentication-and-security.md) — JWTs and cookies.

---

## 3. Simple Point-by-Point Explanations

### 1. The `WebSocket` Lifecycle in FastAPI
- **Plain analogy:** Standard HTTP is a walkie-talkie where you press to talk, wait for a reply, and hang up. A WebSocket is an open phone call: both sides can speak and listen at the same time until someone hangs up.
- **Technical meaning:**
  1. **Handshake & Accept:** The client sends an HTTP `Upgrade: websocket` request. Your `@app.websocket("/ws")` route calls `await websocket.accept()` to complete the handshake (or `await websocket.close(code=1008)` to reject it).
  2. **Send & Receive:** Inside a `while True:` loop, you read messages with `await websocket.receive_text()` / `receive_json()` / `receive_bytes()` and push messages with `await websocket.send_text()` / `send_json()` / `send_bytes()`.
  3. **Disconnect:** When the client closes the tab or loses network, Starlette raises `WebSocketDisconnect`. You catch it in a `try ... except WebSocketDisconnect:` block and clean up any server-side state.

### 2. `ConnectionManager` & Multi-Room Chat Pattern
- **Plain analogy:** A `ConnectionManager` is a receptionist's switchboard: it keeps a list of who is currently in each meeting room (`room_id -> set[WebSocket]`) so announcements in Room A only reach people in Room A.
- **Technical meaning:**
  - Store active connections in memory (e.g., `dict[str, set[WebSocket]]` or `dict[str, dict[WebSocket, str]]`).
  - **Safe cleanup rule:** When broadcasting to a room, a client might have silently dropped *mid-broadcast*. Never iterate over a `set` while mutating it, and always wrap `await ws.send_json(...)` in `try ... except (WebSocketDisconnect, RuntimeError):`—collecting dead sockets and removing them *after* the loop (or iterating over `list(room_sockets)`).

### 3. WebSocket Authentication (Why `Authorization` Headers Don't Work in Browsers!)
- **Plain analogy:** Imagine a nightclub where the bouncer normally checks your ID badge at the front door (`Authorization: Bearer ...` header). Unfortunately, browser JavaScript's `new WebSocket(url)` API simply **does not let you attach custom headers**—so you have to pass your ticket a different way.
- **Technical meaning:** The browser's native `WebSocket` constructor only accepts `(url, protocols)`. You have four practical options in FastAPI:
  1. **HttpOnly Cookies (Best for same-origin web apps):** Browsers *do* automatically send cookies on WebSocket handshake requests! Read `websocket.cookies.get("session_id")` before `accept()`. (Verify `Origin` header to prevent Cross-Site WebSocket Hijacking.)
  2. **First-Message Auth (Best for mobile/SPA with JWTs):** Accept the socket, wait for the very first JSON message `{"type": "auth", "token": "..."}` (with a short `asyncio.wait_for(..., timeout=5.0)`), verify the JWT, and close with `1008` (Policy Violation) if invalid.
  3. **Short-lived One-Time Ticket in Query Param:** Exchange your JWT over normal HTTPS `POST /ws-ticket` for a 30-second single-use opaque ticket, then connect to `wss://api.example.com/ws?ticket=...`. (Never put long-lived JWTs directly in `?token=...` because URLs get logged in proxies, browser history, and server access logs!)
  4. **Subprotocols (`Sec-WebSocket-Protocol`):** Pass `["bearer", token]` as the second argument to `new WebSocket(url, ["bearer", token])`, read `websocket.headers.get("sec-websocket-protocol")`, and echo `"bearer"` in `await websocket.accept(subprotocol="bearer")` (*the browser's WebSocket handshake requires the server to confirm one of the client's offered subprotocols, or the browser will abort the connection*).

### 4. Scaling WebSockets Across Multiple Uvicorn Workers with Redis Pub/Sub
- **Plain analogy:** Suppose you run 4 Uvicorn workers (4 separate kitchen counters). Alice is connected to Worker 1 and Bob is connected to Worker 3. If Worker 1 only shouts to its own `ConnectionManager` in memory, Bob on Worker 3 never hears Alice! Redis Pub/Sub acts as an intercom connecting all 4 workers.
- **Technical meaning:**
  - Each Uvicorn worker has its own process memory and its own `ConnectionManager`.
  - When Worker 1 receives a chat message from Alice, it **publishes** the message to a Redis channel (`chat:room:42`).
  - Every worker runs a background `asyncio.Task` (started in FastAPI's `lifespan`) **subscribed** to `chat:room:*` (or specific channels). When Worker 3 receives the Redis event, it forwards the message to Bob's local `WebSocket` in Worker 3's `ConnectionManager`.

### 5. Server-Sent Events (SSE) for AI/LLM Token Streaming
- **Plain analogy:** If WebSockets are a two-way phone call, SSE is a live radio broadcast: the server streams text chunks (`data: ...`) over a normal HTTP response, and the browser listens. You don't need two-way sockets just to stream ChatGPT-style tokens!
- **Technical meaning:**
  - SSE uses standard HTTP (`Content-Type: text/event-stream`), works cleanly through HTTP/2, CDNs, and corporate proxies, and browsers automatically reconnect with `EventSource` (or `fetch()` + `ReadableStream` for `POST` requests).
  - Use FastAPI's `StreamingResponse` (or `sse-starlette`'s `EventSourceResponse` for automatic `id:`, `event:`, `retry:`, and keep-alive pings).
  - **Crucial detail:** Always check `if await request.is_disconnected(): break` inside your async generator so you stop burning LLM/GPU tokens the moment the user clicks "Stop generating" or closes the tab!

### 6. Heartbeats (`ping`/`pong`) and Backpressure
- **Heartbeats (`ping`/`pong`):**
  - *Plain analogy:* Saying *"You still there?"* every 25 seconds on a quiet phone call so neither side—nor an intermediate load balancer like NGINX/AWS ALB—hangs up due to an idle timeout.
  - *Technical meaning:* Most reverse proxies kill idle WebSocket/SSE connections after 60 seconds. Send periodic `ping` frames (or JSON `{"type": "ping"}` / SSE `: ping\n\n` comments) and disconnect clients that fail to respond within a deadline.
- **Backpressure:**
  - *Plain analogy:* A firehose pouring water into a teacup. If a slow client can't read messages as fast as the server produces them, your server's RAM fills up with queued messages until it crashes.
  - *Technical meaning:* Give each client a bounded `asyncio.Queue(maxsize=100)` with a dedicated sender task, or wrap `send_*` in `asyncio.wait_for(..., timeout=2.0)`. If a client's queue is full (`asyncio.QueueFull`), drop old non-critical updates (e.g., live price ticks) or disconnect the slow consumer cleanly.

---

## 4. How It Works Under the Hood

Here is how Redis Pub/Sub bridges multiple Uvicorn workers so clients connected to different worker processes can still chat in real time:

```mermaid
flowchart LR
    Alice["Alice Browser (WS)"] -->|"1. Send msg"| W1["Uvicorn Worker 1"]
    W1 -->|"2. PUBLISH chat:general"| Redis["Redis Pub/Sub"]
    Redis -->|"3. Deliver event"| W1
    Redis -->|"3. Deliver event"| W2["Uvicorn Worker 2"]
    W1 -->|"4. Local broadcast"| Carol["Carol Browser (WS)"]
    W2 -->|"4. Local broadcast"| Bob["Bob Browser (WS)"]
```

> **Deep Dive (Optional / Skim for Now):**
> Notice that Redis Pub/Sub is **fire-and-forget**: if a worker is temporarily disconnected from Redis, messages published during that split are not replayed. If you need durable message history or guaranteed delivery when clients reconnect, pair Redis Pub/Sub with **Redis Streams (`XADD` / `XREAD`)** or persist messages to PostgreSQL before publishing.

---

## 5. Step-by-Step Code Examples

### Example 1: Safe Multi-Room `ConnectionManager` + Heartbeat & Disconnect Cleanup

```python
import asyncio
from collections import defaultdict
from fastapi import FastAPI, WebSocket, WebSocketDisconnect

app = FastAPI(title="Multi-Room WebSocket Chat")


class ConnectionManager:
    def __init__(self) -> None:
        # room_id -> set of active WebSocket connections in this worker
        self.rooms: dict[str, set[WebSocket]] = defaultdict(set)

    async def connect(self, room_id: str, websocket: WebSocket) -> None:
        await websocket.accept()
        self.rooms[room_id].add(websocket)

    def disconnect(self, room_id: str, websocket: WebSocket) -> None:
        room = self.rooms.get(room_id)
        if not room:
            return
        room.discard(websocket)
        if not room:
            del self.rooms[room_id]

    async def broadcast(self, room_id: str, payload: dict) -> None:
        sockets = list(self.rooms.get(room_id, ()))
        dead_sockets: list[WebSocket] = []

        for ws in sockets:
            try:
                await asyncio.wait_for(ws.send_json(payload), timeout=2.0)
            except (WebSocketDisconnect, RuntimeError, TimeoutError):
                dead_sockets.append(ws)

        for dead in dead_sockets:
            self.disconnect(room_id, dead)


manager = ConnectionManager()


async def heartbeat_loop(websocket: WebSocket, interval: float = 25.0) -> None:
    """Keep proxies from closing idle connections."""
    while True:
        await asyncio.sleep(interval)
        await websocket.send_json({"type": "ping"})


@app.websocket("/ws/{room_id}")
async def room_websocket(websocket: WebSocket, room_id: str) -> None:
    await manager.connect(room_id, websocket)
    hb_task = asyncio.create_task(heartbeat_loop(websocket))

    try:
        await manager.broadcast(room_id, {"type": "system", "text": "A user joined."})
        while True:
            data = await websocket.receive_json()
            if data.get("type") == "pong":
                continue
            await manager.broadcast(
                room_id,
                {"type": "message", "text": data.get("text", "")},
            )
    except WebSocketDisconnect:
        pass
    finally:
        hb_task.cancel()
        manager.disconnect(room_id, websocket)
        await manager.broadcast(room_id, {"type": "system", "text": "A user left."})
```

### Example 2: WebSocket Authentication (First-Message Auth + Origin Check)

```python
import asyncio
import jwt
from fastapi import FastAPI, WebSocket, WebSocketDisconnect, status

app = FastAPI()
JWT_SECRET = "replace-with-env-secret"
ALLOWED_ORIGINS = {"https://app.example.com", "http://localhost:3000"}


def verify_jwt(token: str) -> dict | None:
    try:
        return jwt.decode(token, JWT_SECRET, algorithms=["HS256"])
    except jwt.PyJWTError:
        return None


@app.websocket("/ws/secure")
async def secure_websocket(websocket: WebSocket) -> None:
    origin = websocket.headers.get("origin")
    if origin and origin not in ALLOWED_ORIGINS:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    await websocket.accept()

    try:
        # Require an auth message within 5 seconds of connecting
        first_msg = await asyncio.wait_for(websocket.receive_json(), timeout=5.0)
    except (TimeoutError, WebSocketDisconnect, ValueError):
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    if first_msg.get("type") != "auth":
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    claims = verify_jwt(first_msg.get("token", ""))
    if not claims:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    user_id = claims["sub"]
    await websocket.send_json({"type": "auth_ok", "user_id": user_id})

    try:
        while True:
            msg = await websocket.receive_json()
            await websocket.send_json({"echo": msg, "from": user_id})
    except WebSocketDisconnect:
        pass
```

### Example 3: Multi-Worker WebSocket Scaling with Redis Pub/Sub (`lifespan`)

```python
import asyncio
import json
from collections import defaultdict
from contextlib import asynccontextmanager

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
import redis.asyncio as redis


class RedisRoomManager:
    def __init__(self, redis_client: redis.Redis) -> None:
        self.redis = redis_client
        self.local_rooms: dict[str, set[WebSocket]] = defaultdict(set)

    async def connect(self, room_id: str, ws: WebSocket) -> None:
        await ws.accept()
        self.local_rooms[room_id].add(ws)

    def disconnect(self, room_id: str, ws: WebSocket) -> None:
        self.local_rooms[room_id].discard(ws)
        if not self.local_rooms[room_id]:
            del self.local_rooms[room_id]

    async def publish(self, room_id: str, payload: dict) -> None:
        await self.redis.publish(f"chat:{room_id}", json.dumps(payload))

    async def _deliver_local(self, room_id: str, payload: dict) -> None:
        dead: list[WebSocket] = []
        for ws in list(self.local_rooms.get(room_id, ())):
            try:
                await ws.send_json(payload)
            except (WebSocketDisconnect, RuntimeError):
                dead.append(ws)
        for ws in dead:
            self.disconnect(room_id, ws)

    async def listen_loop(self) -> None:
        pubsub = self.redis.pubsub()
        await pubsub.psubscribe("chat:*")
        try:
            async for message in pubsub.listen():
                if message["type"] != "pmessage":
                    continue
                channel: str = message["channel"]
                room_id = channel.removeprefix("chat:")
                payload = json.loads(message["data"])
                await self._deliver_local(room_id, payload)
        finally:
            await pubsub.punsubscribe("chat:*")
            await pubsub.aclose()


@asynccontextmanager
async def lifespan(app: FastAPI):
    redis_client = redis.from_url("redis://localhost:6379/0", decode_responses=True)
    manager = RedisRoomManager(redis_client)
    app.state.ws_manager = manager
    listener_task = asyncio.create_task(manager.listen_loop())
    try:
        yield
    finally:
        listener_task.cancel()
        try:
            await listener_task
        except asyncio.CancelledError:
            pass
        await redis_client.aclose()


app = FastAPI(lifespan=lifespan)


@app.websocket("/ws/rooms/{room_id}")
async def scaled_room_ws(websocket: WebSocket, room_id: str) -> None:
    manager: RedisRoomManager = websocket.app.state.ws_manager
    await manager.connect(room_id, websocket)
    try:
        while True:
            text = await websocket.receive_text()
            await manager.publish(room_id, {"room": room_id, "text": text})
    except WebSocketDisconnect:
        manager.disconnect(room_id, websocket)
```

### Example 4: AI/LLM Token Streaming with SSE + Client Disconnect Detection

```python
import asyncio
import json
from collections.abc import AsyncIterator

from fastapi import FastAPI, Request
from fastapi.responses import StreamingResponse
# Optional alternative: from sse_starlette.sse import EventSourceResponse

app = FastAPI()


async def fake_llm_stream(prompt: str) -> AsyncIterator[str]:
    tokens = ["FastAPI ", "makes ", "streaming ", "AI ", "tokens ", "effortless!"]
    for token in tokens:
        await asyncio.sleep(0.15)
        yield token


@app.get("/ai/stream")
async def stream_ai_tokens(request: Request, prompt: str = "Hello") -> StreamingResponse:
    async def event_generator() -> AsyncIterator[str]:
        try:
            async for token in fake_llm_stream(prompt):
                if await request.is_disconnected():
                    # Client closed tab or clicked "Stop"; stop generating immediately!
                    break
                data = json.dumps({"token": token})
                yield f"event: token\ndata: {data}\n\n"

            if not await request.is_disconnected():
                yield "event: done\ndata: [DONE]\n\n"
        except asyncio.CancelledError:
            # Clean up upstream LLM HTTP stream if needed
            raise

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",  # Disable NGINX proxy buffering for SSE
        },
    )
```

---

## 6. Common Beginner Mistakes

1. **Forgetting `uvicorn --workers 4` breaks in-memory `ConnectionManager`:** A single-worker dev server works fine, but in production with 4 workers, users on Worker 1 cannot reach users on Worker 2 unless you add Redis Pub/Sub.
2. **Putting JWTs in WebSocket query parameters (`?token=eyJ...`):** Query strings are stored in NGINX logs, browser history, and APM traces. Use `HttpOnly` cookies, first-message auth, or a 30-second one-time ticket instead.
3. **Mutating a `set` of WebSockets while iterating over it:** If a client disconnects mid-broadcast and you call `self.rooms[room_id].remove(ws)` inside `for ws in self.rooms[room_id]:`, Python raises `RuntimeError: Set changed size during iteration`. Always iterate over `list(...)` and clean up afterward.
4. **Ignoring `await request.is_disconnected()` in SSE generators:** Without checking for client disconnect, an expensive LLM stream keeps running and billing tokens even after the user closes the browser.
5. **Forgetting `X-Accel-Buffering: no` behind NGINX:** NGINX buffers responses by default, causing SSE events to arrive all at once instead of token-by-token.

---

## 7. Real-World Usage

- **AI Chat Assistants (SSE):** Streaming `POST /chat/completions` responses token-by-token using `StreamingResponse` or `EventSourceResponse`, stopping upstream generation when `request.is_disconnected()` is `True`.
- **Live Dashboards & Notifications (WebSockets + Redis Pub/Sub):** Background workers publish `order.updated` events to Redis; FastAPI's `lifespan` listener pushes updates to connected browser tabs across all Uvicorn workers.
- **High-Frequency Feeds (Bounded `asyncio.Queue`):** Giving each WebSocket a bounded per-client queue so one slow mobile client never causes memory bloat for the rest of the server.

---

## 8. Quick Cheat Sheet

| Need | FastAPI Pattern | Key Detail |
| :--- | :--- | :--- |
| Two-way real-time | `@app.websocket("/ws")` | `await ws.accept()`, catch `WebSocketDisconnect` |
| One-way server push / LLM | `StreamingResponse(..., media_type="text/event-stream")` | Check `await request.is_disconnected()` |
| Clean SSE formatting | `sse-starlette` (`EventSourceResponse`) | Handles `id`, `event`, `retry`, and pings |
| Browser WS auth | Cookie / First-message auth / 1-time ticket | `new WebSocket()` cannot set `Authorization` header |
| Multi-worker broadcast | Redis Pub/Sub in `lifespan` | Bridges separate Uvicorn worker memories |
| Proxy idle timeout | Periodic `ping` / `pong` (20–30s) | Prevents ALB/NGINX 60s idle drops |
| Slow-client protection | `asyncio.wait_for` or bounded `asyncio.Queue` | Drop slow clients instead of exhausting RAM |

---

## 9. Practice Exercises

1. **Bounded Queue Backpressure:** Modify Example 1 so each connected client has an `asyncio.Queue(maxsize=20)` and a dedicated sender task. If `queue.put_nowait(...)` raises `asyncio.QueueFull`, disconnect the slow client cleanly.
2. **SSE with `sse-starlette`:** Install `sse-starlette` and rewrite Example 4 using `EventSourceResponse`, emitting `{"event": "token", "data": token}` dictionaries.
3. **One-Time WS Ticket:** Add a `POST /ws-ticket` HTTP endpoint protected by `Depends(get_current_user)` that stores a random UUID in Redis with a 30-second TTL, then validate and delete (`GETDEL`) that ticket inside `@app.websocket("/ws")`.

---

## 10. Mastery Checkpoint

- [ ] Can I trace the full FastAPI `WebSocket` lifecycle (`accept`, `receive_*`, `send_*`, `WebSocketDisconnect`)?
- [ ] Can I write a `ConnectionManager` that broadcasts to rooms and removes dead sockets without `RuntimeError`?
- [ ] Can I explain why browsers cannot send custom `Authorization` headers on `new WebSocket(url)` and list safe auth alternatives?
- [ ] Do I know how Redis Pub/Sub solves the multi-worker WebSocket scaling problem in Uvicorn?
- [ ] Can I stream AI/LLM tokens with SSE and abort generation via `await request.is_disconnected()`?
- [ ] Do I know why heartbeats (`ping`/`pong`) and bounded queues/timeouts are essential in production?

---

> **Next:** [Chapter 8: FastAPI Background Tasks & Production Patterns →](./ch08-fastapi-background-tasks-and-patterns.md)
