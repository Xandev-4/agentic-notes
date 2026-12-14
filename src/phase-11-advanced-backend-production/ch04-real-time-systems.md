# Chapter 4: Real-Time Systems (FastAPI)

> **Navigation:** [← Chapter 3: Background Jobs with Celery and Friends](./ch03-background-jobs-with-celery-and-friends.md) | [Phase 11 Home](./README.md) | [Chapter 5: Messaging Systems →](./ch05-messaging-systems.md)

---

## 1. Introduction

Standard HTTP works like sending letters in the mail: the client sends a request, waits for the server to reply, and the connection's job is done. If you want live updates—like a chat room, multiplayer cursor positions, a live sports scoreboard, or an AI streaming tokens word-by-word—asking the server *"Anything new yet?"* every second wastes bandwidth, battery, and database connections.

**Real-time systems** flip this around so the server can push updates to clients **the instant an event happens**. In Python's FastAPI ecosystem, you don't need a separate heavy framework like Django Channels. Because FastAPI is built on **Starlette** and **ASGI** (an asynchronous server interface), it handles thousands of open, long-lived connections natively on a single event loop.

In this chapter, you'll learn how to build production-grade real-time systems in **100% FastAPI**:
- Native WebSockets (`websockets` and FastAPI `@app.websocket`) and Socket.IO (`python-socketio` mounted as an `ASGIApp`).
- How FastAPI + Redis Pub/Sub replaces Django Channels for rooms, groups, and multi-worker scaling.
- WebSocket authentication patterns, acknowledgements, heartbeats, exponential backoff + jitter reconnection, presence tracking, Server-Sent Events (`sse-starlette`), and backpressure protection.

---

## 2. Prerequisites

Before diving into this chapter, make sure you are comfortable with:
- **FastAPI & ASGI basics** ([Phase 10, Chapter 1](../phase-10-backend-frameworks/ch01-fastapi-and-asgi-introduction.md)) and FastAPI WebSocket basics ([Phase 10, Chapter 7](../phase-10-backend-frameworks/ch07-fastapi-websockets-and-streaming.md)).
- **`asyncio` fundamentals**: `async def`, `await`, `asyncio.Queue`, `asyncio.create_task`, and non-blocking I/O ([Phase 4](../phase-04-concurrency-parallelism-asyncio/README.md)).
- **Redis basics**: `redis.asyncio`, Sets, and TTL keys ([Chapter 2: Caching Engineering](./ch02-caching-engineering.md)).

To run the examples in this chapter, install the packages with `uv`:

```bash
uv add fastapi "uvicorn[standard]" redis python-socketio sse-starlette websockets
```

---

## 3. Simple Point-by-Point Explanations

### 3.1 WebSockets (`websockets`, Starlette / FastAPI `@app.websocket`)

* **Analogy:** Standard HTTP is a **walkie-talkie** where you press to talk, wait for a reply, and hang up. A **WebSocket** is a **phone call**: you dial once (the HTTP `Upgrade` handshake), both sides keep the line open, and either side can talk at any moment without re-dialing.
* **Exact Definition:** A persistent, full-duplex (two-way) TCP communication protocol (`ws://` or encrypted `wss://`) defined in RFC 6455. It starts as an HTTP/1.1 `GET` request with `Upgrade: websocket` and `Connection: Upgrade` headers, then switches to a lightweight binary/text framing protocol.
* **In FastAPI:** `@app.websocket("/ws/{room_id}")` gives you a `WebSocket` object (from Starlette) backed by the `websockets` or `wsproto` library inside Uvicorn.

### 3.2 Socket.IO with `python-socketio` (`AsyncServer` + `ASGIApp`)

* **Analogy:** Raw WebSockets are like buying a **bare car chassis**—fast and lightweight, but you have to build your own seatbelts (reconnection), turn signals (rooms), and radio (acknowledgements). **Socket.IO** is a **fully equipped car** that includes those features out of the box, plus a fallback to HTTP long-polling if a corporate firewall blocks WebSockets.
* **Exact Definition:** Socket.IO is an application-level protocol built *on top of* Engine.IO (*Socket.IO's low-level transport layer*, which manages HTTP long-polling and WebSocket upgrades). In Python, `python-socketio` provides `socketio.AsyncServer(async_mode="asgi")` wrapped in `socketio.ASGIApp(sio, other_asgi_app=app)` so it runs seamlessly alongside FastAPI routes.
* **Important Gotcha:** Socket.IO is **not** compatible with a plain browser `new WebSocket(...)` client—Socket.IO servers require Socket.IO clients (and vice versa) because of its custom packet framing (`42["event", data]`).

### 3.3 FastAPI WebSocket Architecture (Replacing Django Channels)

* **Analogy:** Django was built for synchronous "one request, one response" letters. To support phone calls (WebSockets), Django needed an add-on adapter called **Django Channels** with a separate `ChannelLayer` protocol and ASGI worker process (`daphne`). FastAPI is **already** native ASGI—its Uvicorn workers speak HTTP *and* WebSockets directly in the same process.
* **Exact Definition:** Instead of Django Channels' `AsyncWebsocketConsumer` + `channel_layer.group_send`, a FastAPI real-time service uses:
  1. **Local ConnectionManager** (in-memory `dict[room_id, set[WebSocket]]` per Uvicorn worker) to hold active socket objects.
  2. **Redis Pub/Sub Backplane** (`redis.asyncio`) so that when Worker 1 publishes a message to `room:42`, Worker 2, Worker 3, and Worker 4 also receive it and forward it to their locally connected clients.

### 3.4 Rooms and Namespaces

* **Analogy:** Think of a **conference building**:
  * A **Namespace** (`/chat`, `/notifications`, `/admin`) is a **separate floor or department** on the same server address, with its own auth rules and event handlers.
  * A **Room** (`room:general`, `doc:99`) is a **meeting room** inside that floor—only people who joined that room hear messages broadcast to it.
* **Exact Definition:**
  * **Rooms:** Logical groupings of connections (e.g., `dict[str, set[WebSocket]]` in native FastAPI, or `sio.enter_room(sid, "room-1")` in Socket.IO).
  * **Namespaces:** Multiplexed logical channels over a single connection path (native to Socket.IO via `namespace="/chat"`, or simulated in FastAPI with separate `@app.websocket("/ws/chat")` and `@app.websocket("/ws/alerts")` endpoints).

### 3.5 Acknowledgements (App-Level ACKs & Socket.IO Callbacks)

* **Analogy:** Sending a text message and seeing **"Delivered ✓"**—you don't just fire words into the void; the receiver sends back a tiny receipt confirming it got message `#42`.
* **Exact Definition:** WebSockets guarantee TCP packet delivery at the OS level, *not* that your application logic processed the message.
  * **Native FastAPI:** Include a client-generated `msg_id` (UUID) in JSON payloads, and have the server reply with `{"type": "ack", "msg_id": "...", "status": "ok"}`.
  * **Socket.IO:** Built-in callback support! When the client emits with a callback, returning a value (e.g., `return {"ok": True, "id": 123}`) from the `@sio.on("send_msg")` handler automatically invokes the client's ACK function.

### 3.6 Authentication on Sockets

* **Analogy:** Browsers won't let you tape an ID badge (`Authorization: Bearer ...` header) onto the outside of a `new WebSocket(url)` envelope. So you either show your **stamped wristband** (HttpOnly cookie), whisper the **secret password** as your very first sentence (first-message auth), or exchange your ID for a **one-time 30-second VIP ticket** at the door.
* **Exact Definition:** Because the browser `WebSocket` API does not allow custom HTTP headers during the upgrade handshake, production FastAPI apps use one of four patterns:
  1. **HttpOnly Cookies:** Browsers *do* send cookies automatically on same-origin `wss://` upgrades (`websocket.cookies.get("session")`).
  2. **First-Message Auth:** Accept the socket, require the first JSON frame within 5 seconds to be `{"type": "auth", "token": "..."}`, validate the JWT, or close with code `4001`.
  3. **Short-Lived Ticket (Recommended for Cross-Origin/Mobile):** Client calls `POST /api/ws-ticket` (authenticated via normal `Authorization: Bearer` header), server stores a random `ticket` in Redis with `EX=30`, and client connects to `wss://api.example.com/ws?ticket=...`. The server atomically consumes (`GETDEL`) the ticket in Redis—so even if a URL appears in a proxy log, it is already dead.
  4. **Subprotocols (`Sec-WebSocket-Protocol`):** Client passes `new WebSocket(url, ["bearer", jwt])` (avoid putting raw long-lived JWTs here if proxies log headers; prefer tickets).

### 3.7 Redis Pub/Sub as a Backplane & Horizontal Scaling

* **Analogy:** Imagine 4 customer support agents (Uvicorn workers) sitting in separate soundproof booths. If Alice is on the phone with Agent 1 and Bob is on the phone with Agent 2, Agent 1 can't just yell across the room. Instead, every agent listens to a **shared intercom channel** (Redis Pub/Sub). When Alice sends a message, Agent 1 announces it on the intercom, and Agent 2 hears it and tells Bob.
* **Exact Definition:** Uvicorn runs multiple worker processes (`uvicorn main:app --workers 4`) to use multiple CPU cores. Each worker has its own memory, so `worker_1`'s `ConnectionManager` cannot see `worker_2`'s sockets. A **Redis Pub/Sub backplane** (`PUBLISH` / `PSUBSCRIBE`) broadcasts events across all workers in sub-millisecond time.

> **Deep Dive (Optional / Skim for Now):** Redis Pub/Sub is **fire-and-forget**—if a Uvicorn worker briefly disconnects from Redis, messages published during that gap are not replayed. For chat history or guaranteed delivery, persist messages in Postgres or Redis Streams, and use Redis Pub/Sub purely for live fan-out.

### 3.8 Sticky Sessions (Socket.IO Long-Polling vs. Pure WebSockets)

* **Analogy:** A **pure WebSocket** is one continuous phone call—once connected to Worker 2, you stay on Worker 2 until you hang up. **HTTP long-polling** (used by Socket.IO during its initial handshake before upgrading) is like sending **3 separate postcards** (`POST /socket.io/?sid=abc`, `GET /socket.io/?sid=abc`) to establish the session. If Postcard 1 goes to Worker 1 and Postcard 2 goes to Worker 2, Worker 2 says *"Who is `sid=abc`? Never heard of you!"* (`400 Bad Request`).
* **Exact Definition:**
  * **Pure WebSockets:** Do **not** require load-balancer sticky sessions because the TCP connection stays pinned to the same backend worker for its entire lifetime (as long as you use Redis Pub/Sub for cross-worker fan-out).
  * **Socket.IO:** Starts with HTTP long-polling by default, so a multi-worker or multi-server deployment **must** either enable sticky sessions (e.g., Nginx `ip_hash` or cookie affinity) *or* force `transports: ["websocket"]` on the client and configure `socketio.AsyncRedisManager`.

### 3.9 Heartbeats (`ping`/`pong`) and Reconnection (Exponential Backoff + Jitter)

* **Analogy:**
  * **Heartbeat:** Saying *"You still there?"* / *"Yep, still here!"* every 20 seconds so neither side—nor a silent Wi-Fi router or Nginx proxy—hangs up thinking the line went dead.
  * **Exponential Backoff + Jitter:** If a concert hall's power flickers and 10,000 people try to walk through the exit door at the exact same second, everyone gets crushed (**thundering herd**). Instead, wait 1s, then 2s, then 4s, plus a random delay (**jitter**) so clients reconnect smoothly in waves.
* **Exact Definition:**
  * **Heartbeats:** Protocol-level WebSocket `ping`/`pong` frames (handled by Uvicorn `--ws-ping-interval 20 --ws-ping-timeout 20`) *plus* optional application-level `{"type": "ping"}` / `{"type": "pong"}` JSON heartbeats so JavaScript clients can detect half-open connections.
  * **Reconnection:** Client waits `delay = min(max_delay, base * 2^attempt) + random(0, jitter)` before reconnecting.

### 3.10 Presence Tracking (Redis Sets / TTL Keys)

* **Analogy:** An office whiteboard with magnetic name tags—and a rule that if you don't tap your badge every 30 seconds, your tag automatically falls off so you don't appear "Online" forever if your laptop battery dies.
* **Exact Definition:** Track online users in Redis using either:
  * **TTL Keys per connection/user:** `SET presence:user:{user_id} "1" EX 35` refreshed on every heartbeat/pong, plus `SADD room:{id}:online {user_id}` cleaned up on disconnect or expiry.
  * **Redis Sets + Sorted Sets (`ZSET`):** Store `ZADD presence:room:{id} <unix_timestamp> <user_id>` and prune stale users with `ZREMRANGEBYSCORE` where `score < now - 35`.

### 3.11 Server-Sent Events (SSE with FastAPI + `sse-starlette`)

* **Analogy:** If a WebSocket is a two-way phone call, **SSE** is a **one-way radio broadcast** over plain HTTP. The server keeps an HTTP response open and streams `data: ...\n\n` events; the client only listens.
* **Exact Definition:** A standard HTTP/1.1 or HTTP/2 protocol (`Content-Type: text/event-stream`) where the browser's built-in `EventSource` API automatically reconnects and tracks `Last-Event-ID`. In FastAPI, **`sse-starlette`** provides `EventSourceResponse` with clean disconnect detection and ping keepalives—making it the #1 choice for LLM token streaming, live notifications, and dashboards where the client doesn't need to push high-frequency messages back.

### 3.12 Backpressure in Real-Time Streams

* **Analogy:** A firehose pouring water into a tiny funnel. If the server produces 1,000 stock ticks per second, and one user is on a slow 3G train connection that only reads 10 messages per second, buffering unread messages in RAM will eventually crash your entire FastAPI worker with an **Out-Of-Memory (OOM)** error.
* **Exact Definition:** **Backpressure** occurs when a producer generates data faster than a consumer can drain it. In FastAPI, never `await websocket.send_json(...)` directly inside a broadcast loop (one slow client stalls everyone!). Instead, give each client a **bounded `asyncio.Queue(maxsize=100)`** and a dedicated writer task: if the queue is full (`asyncio.QueueFull`), either drop stale non-critical updates (e.g., old price ticks) or disconnect the slow consumer cleanly (`code=1008` — *Policy Violation*).

---

## 4. How It Works Under the Hood

### Multi-Worker FastAPI WebSocket + Redis Pub/Sub Backplane

When you run `uvicorn app.main:app --workers 4`, the OS spawns 4 independent Python processes. Here is how a message sent by Alice (connected to Worker 1) reaches Bob (connected to Worker 2):

```mermaid
flowchart LR
    Alice["Alice Browser (WS)"] -->|1. send_json| W1["Uvicorn Worker 1"]
    W1 -->|2. PUBLISH room:42| Redis[("Redis Pub/Sub Backplane")]
    Redis -->|3. message on room:42| W1
    Redis -->|3. message on room:42| W2["Uvicorn Worker 2"]
    W1 -->|4. enqueue| Q1["Alice Queue (maxsize=100)"]
    W2 -->|4. enqueue| Q2["Bob Queue (maxsize=100)"]
    Q2 -->|5. writer task send_json| Bob["Bob Browser (WS)"]
```

Notice two critical design details in this architecture:
1. **Decoupled Listener:** Each Uvicorn worker runs a single background `asyncio` task during FastAPI's `lifespan` that subscribes to Redis Pub/Sub (`room:*`).
2. **Per-Client Bounded Queue:** When Redis delivers a message to Worker 2, Worker 2 puts it into Bob's `asyncio.Queue(maxsize=100)` using `put_nowait()`. A separate per-connection writer task drains Bob's queue and calls `await ws.send_json(...)`. If Bob's network freezes, only Bob's queue fills up—Alice and other users never slow down.

> **Deep Dive (Optional / Skim for Now):** Under the hood, Starlette's `WebSocket` wraps the ASGI `receive` and `send` callables. Calling `await websocket.accept()` sends `{"type": "websocket.accept"}` to Uvicorn, which completes the HTTP 101 Switching Protocols response. Calling `await websocket.receive_json()` awaits `{"type": "websocket.receive", "text": ...}` from Uvicorn's socket reader.

---

## 5. Step-by-Step Code Examples

### Example 1: Production FastAPI WebSocket + Redis Pub/Sub + Ticket Auth + Bounded Queue + ACKs

This complete, runnable FastAPI module demonstrates:
1. **Short-lived ticket auth** (`POST /ws-ticket` -> `GETDEL` on `/ws/{room_id}?ticket=...`).
2. **Redis Pub/Sub backplane** in FastAPI `lifespan` for multi-worker scaling.
3. **Bounded `asyncio.Queue(maxsize=100)`** per client to prevent slow-consumer OOMs.
4. **App-level ACKs** and **Presence tracking** with Redis TTL/Sets.

```python
from __future__ import annotations

import asyncio
import json
import secrets
from contextlib import asynccontextmanager, suppress
from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect, status
import redis.asyncio as aioredis


REDIS_URL = "redis://localhost:6379/0"


class RoomBackplane:
    """Manages local WebSocket queues and cross-worker Redis Pub/Sub fan-out."""

    def __init__(self, redis_client: aioredis.Redis) -> None:
        self.redis = redis_client
        # room_id -> set of per-client bounded outbound queues
        self.rooms: dict[str, set[asyncio.Queue[dict]]] = {}
        self._listener_task: asyncio.Task[None] | None = None

    async def start(self) -> None:
        self._listener_task = asyncio.create_task(self._redis_listener())

    async def stop(self) -> None:
        if self._listener_task:
            self._listener_task.cancel()
            with suppress(asyncio.CancelledError):
                await self._listener_task

    async def _redis_listener(self) -> None:
        pubsub = self.redis.pubsub()
        await pubsub.psubscribe("ws:room:*")
        try:
            async for raw_msg in pubsub.listen():
                if raw_msg["type"] != "pmessage":
                    continue
                channel = raw_msg["channel"]
                if isinstance(channel, bytes):
                    channel = channel.decode("utf-8")
                room_id = channel.removeprefix("ws:room:")
                payload = json.loads(raw_msg["data"])
                self._enqueue_local(room_id, payload)
        finally:
            await pubsub.punsubscribe("ws:room:*")
            await pubsub.aclose()

    def _enqueue_local(self, room_id: str, payload: dict) -> None:
        for queue in list(self.rooms.get(room_id, ())):
            try:
                queue.put_nowait(payload)
            except asyncio.QueueFull:
                # Backpressure: drop oldest message or signal disconnect
                with suppress(asyncio.QueueEmpty):
                    queue.get_nowait()
                with suppress(asyncio.QueueFull):
                    queue.put_nowait(payload)

    def join(self, room_id: str, queue: asyncio.Queue[dict]) -> None:
        self.rooms.setdefault(room_id, set()).add(queue)

    def leave(self, room_id: str, queue: asyncio.Queue[dict]) -> None:
        clients = self.rooms.get(room_id)
        if not clients:
            return
        clients.discard(queue)
        if not clients:
            self.rooms.pop(room_id, None)

    async def broadcast(self, room_id: str, payload: dict) -> None:
        await self.redis.publish(f"ws:room:{room_id}", json.dumps(payload))


@asynccontextmanager
async def lifespan(app: FastAPI):
    redis_client = aioredis.from_url(REDIS_URL, decode_responses=True)
    backplane = RoomBackplane(redis_client)
    await backplane.start()
    app.state.redis = redis_client
    app.state.backplane = backplane
    try:
        yield
    finally:
        await backplane.stop()
        await redis_client.aclose()


app = FastAPI(title="FastAPI Real-Time Chat", lifespan=lifespan)


def get_redis() -> aioredis.Redis:
    return app.state.redis


def get_backplane() -> RoomBackplane:
    return app.state.backplane


@app.post("/api/ws-ticket")
async def create_ws_ticket(
    user_id: str,
    redis_client: Annotated[aioredis.Redis, Depends(get_redis)],
) -> dict[str, str]:
    """Exchange normal HTTP auth for a single-use, 30-second WebSocket ticket."""
    if not user_id.strip():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid user_id")
    ticket = secrets.token_urlsafe(24)
    await redis_client.set(f"ws:ticket:{ticket}", user_id, ex=30)
    return {"ticket": ticket}


async def _writer_loop(websocket: WebSocket, queue: asyncio.Queue[dict]) -> None:
    while True:
        payload = await queue.get()
        await websocket.send_json(payload)


@app.websocket("/ws/{room_id}")
async def websocket_endpoint(
    websocket: WebSocket,
    room_id: str,
    ticket: Annotated[str, Query(...)],
    redis_client: Annotated[aioredis.Redis, Depends(get_redis)],
    backplane: Annotated[RoomBackplane, Depends(get_backplane)],
) -> None:
    # 1. Atomically verify and consume the one-time ticket
    user_id = await redis_client.getdel(f"ws:ticket:{ticket}")
    if not user_id:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION, reason="Invalid or expired ticket")
        return

    await websocket.accept()

    # 2. Track presence (TTL key + room set)
    await redis_client.set(f"presence:user:{user_id}", "online", ex=35)
    await redis_client.sadd(f"presence:room:{room_id}", user_id)

    outbound_queue: asyncio.Queue[dict] = asyncio.Queue(maxsize=100)
    backplane.join(room_id, outbound_queue)
    writer_task = asyncio.create_task(_writer_loop(websocket, outbound_queue))

    await backplane.broadcast(room_id, {"type": "presence", "user_id": user_id, "status": "joined"})

    try:
        while True:
            data = await websocket.receive_json()
            msg_type = data.get("type")

            if msg_type == "ping":
                # Refresh presence TTL on application heartbeat
                await redis_client.expire(f"presence:user:{user_id}", 35)
                try:
                    outbound_queue.put_nowait({"type": "pong"})
                except asyncio.QueueFull:
                    pass  # Never block the receive loop if outbound buffer is full
                continue

            if msg_type == "chat":
                msg_id = data.get("msg_id")
                await backplane.broadcast(
                    room_id,
                    {"type": "chat", "user_id": user_id, "text": data.get("text", ""), "msg_id": msg_id},
                )
                # Send app-level ACK back to the sender
                if msg_id:
                    try:
                        outbound_queue.put_nowait({"type": "ack", "msg_id": msg_id, "status": "delivered"})
                    except asyncio.QueueFull:
                        pass  # Never block the receive loop if outbound buffer is full
    except WebSocketDisconnect:
        pass
    finally:
        writer_task.cancel()
        with suppress(asyncio.CancelledError):
            await writer_task
        backplane.leave(room_id, outbound_queue)
        await redis_client.srem(f"presence:room:{room_id}", user_id)
        await backplane.broadcast(room_id, {"type": "presence", "user_id": user_id, "status": "left"})
```

### Example 2: Socket.IO Mounted on FastAPI (`python-socketio` + `AsyncRedisManager`)

Use `python-socketio` when you need built-in namespaces, rooms, callback ACKs, and automatic HTTP long-polling fallback.

```python
from fastapi import FastAPI
import socketio


# AsyncRedisManager keeps rooms/broadcasts synced across Uvicorn workers
mgr = socketio.AsyncRedisManager("redis://localhost:6379/0")
sio = socketio.AsyncServer(
    async_mode="asgi",
    client_manager=mgr,
    cors_allowed_origins="*",
)

fastapi_app = FastAPI(title="FastAPI + Socket.IO")


@fastapi_app.get("/healthz")
async def healthz() -> dict[str, str]:
    return {"status": "ok"}


@sio.event(namespace="/chat")
async def connect(sid: str, environ: dict, auth: dict | None) -> bool:
    # auth dict comes from the Socket.IO client handshake: io("/chat", { auth: { token: "..." } })
    token = (auth or {}).get("token")
    if token != "secret-demo-token":
        return False  # Rejects connection with ConnectionRefusedError
    await sio.save_session(sid, {"user": "alice"}, namespace="/chat")
    return True


@sio.on("join_room", namespace="/chat")
async def handle_join(sid: str, data: dict) -> dict[str, str]:
    room = data["room"]
    await sio.enter_room(sid, room, namespace="/chat")
    # Returning a dict automatically triggers the client's ACK callback!
    return {"status": "joined", "room": room}


@sio.on("send_message", namespace="/chat")
async def handle_message(sid: str, data: dict) -> dict[str, bool]:
    session = await sio.get_session(sid, namespace="/chat")
    await sio.emit(
        "new_message",
        {"user": session["user"], "text": data["text"]},
        room=data["room"],
        namespace="/chat",
    )
    return {"delivered": True}


# Mount FastAPI inside Socket.IO's ASGIApp (run with: uvicorn app:socket_app --workers 4)
socket_app = socketio.ASGIApp(sio, other_asgi_app=fastapi_app)
```

### Example 3: Server-Sent Events (SSE) with FastAPI + `sse-starlette`

Use SSE for one-way server-to-client streaming (e.g., AI token generation, live job progress). Notice `request.is_disconnected()` so you stop wasting CPU/GPU if the user closes their browser tab.

```python
import asyncio
import json
from collections.abc import AsyncIterator

from fastapi import FastAPI, Request
from sse_starlette.sse import EventSourceResponse


app = FastAPI(title="FastAPI SSE Streaming")


async def token_generator(request: Request, prompt: str) -> AsyncIterator[dict[str, str]]:
    tokens = ["FastAPI", "streams", "tokens", "over", "SSE", "cleanly!"]
    for idx, token in enumerate(tokens, start=1):
        if await request.is_disconnected():
            # Client closed the tab; abort work immediately
            break
        yield {
            "id": str(idx),
            "event": "token",
            "data": json.dumps({"token": token}),
            "retry": "3000",  # Tell EventSource to wait 3s before reconnecting
        }
        await asyncio.sleep(0.25)

    yield {"event": "done", "data": json.dumps({"finished": True})}


@app.get("/api/stream")
async def stream_tokens(request: Request, prompt: str = "hello") -> EventSourceResponse:
    return EventSourceResponse(token_generator(request, prompt), ping=15)
```

### Example 4: Client-Side Reconnection with Exponential Backoff + Jitter

```python
import asyncio
import random


async def connect_with_backoff(connect_fn, max_delay: float = 30.0) -> None:
    """Reconnect loop using exponential backoff + full jitter to avoid thundering herds."""
    attempt = 0
    while True:
        try:
            await connect_fn()
            attempt = 0  # Reset after a clean session
        except Exception as exc:
            base_delay = min(max_delay, 1.0 * (2 ** attempt))
            jitter = random.uniform(0, base_delay * 0.5)
            sleep_for = base_delay + jitter
            print(f"Disconnected ({exc}); reconnecting in {sleep_for:.2f}s...")
            await asyncio.sleep(sleep_for)
            attempt += 1
```

---

## 6. Common Beginner Mistakes

1. **Storing WebSockets only in a Python `dict` and running `--workers 4`:** Half your users connect to Worker 1 and the other half to Worker 2, so broadcasts silently miss half the room. Always back multi-worker WebSockets with Redis Pub/Sub.
2. **Broadcasting with `await ws.send_json(...)` inside a `for ws in room:` loop:** One user on a slow connection stalls the loop for every other user in the room—and if one socket is dead, `RuntimeError` aborts the loop for everyone else. Use per-client bounded `asyncio.Queue`s and writer tasks.
3. **Putting long-lived JWTs in `?token=...` query strings:** Query parameters are routinely logged in plain text by Nginx, AWS ALB, and browser history. Use short-lived single-use tickets (`GETDEL` in Redis) or `HttpOnly` cookies instead.
4. **Forgetting sticky sessions with Socket.IO:** Socket.IO starts with HTTP long-polling; without sticky sessions (or forcing `transports: ["websocket"]`), load-balanced requests hit different workers and fail with `400 Session ID unknown`.
5. **Reconnecting immediately (`while True: connect()`) on disconnect:** If your server restarts, 10,000 clients hammering `/ws` at the exact same millisecond will DDoS your own API. Always use exponential backoff + jitter.

---

## 7. Real-World Usage

| Use Case | Best Tool in FastAPI | Why |
| :--- | :--- | :--- |
| **Chat, multiplayer games, live collaboration** | FastAPI `@app.websocket` + Redis Pub/Sub | Low-latency two-way binary/JSON frames, full control over backpressure. |
| **Legacy browsers / corporate firewalls / rooms+ACKs out of the box** | `python-socketio` (`ASGIApp`) + `AsyncRedisManager` | Automatic long-polling fallback, built-in namespaces, rooms, and callbacks. |
| **AI/LLM token streaming, live notifications, job progress** | `sse-starlette` (`EventSourceResponse`) | Standard HTTP, works with CDN/HTTP/2, automatic browser `EventSource` reconnect + `Last-Event-ID`. |

---

## 8. Quick Cheat Sheet

| Concept | FastAPI Implementation | Key Takeaway |
| :--- | :--- | :--- |
| **Native WebSocket** | `@app.websocket("/ws")` + `WebSocket` | Full-duplex, zero extra framework needed (replaces Django Channels). |
| **Socket.IO** | `socketio.AsyncServer(async_mode="asgi")` + `ASGIApp` | Needs Socket.IO client; use sticky sessions if HTTP polling is enabled. |
| **Multi-worker scaling** | `redis.asyncio` Pub/Sub (`PUBLISH` / `PSUBSCRIBE`) | Syncs events across Uvicorn workers; pure WS doesn't need sticky sessions. |
| **Socket Auth** | `POST /ws-ticket` (`GETDEL` in Redis) or `HttpOnly` cookie | Browser `WebSocket` API cannot set custom `Authorization` headers. |
| **Backpressure** | `asyncio.Queue(maxsize=100)` + writer task | Never let one slow consumer OOM or stall the whole worker. |
| **Heartbeats** | Uvicorn `--ws-ping-interval 20` + app `ping`/`pong` | Detects silent half-open TCP drops and refreshes presence TTLs. |
| **SSE** | `sse-starlette` `EventSourceResponse` | One-way HTTP streaming; check `await request.is_disconnected()`. |

---

## 9. Practice Exercises

1. **Ticket Auth + Presence API:** Extend Example 1 with a `GET /api/rooms/{room_id}/online` endpoint that reads `SMEMBERS presence:room:{room_id}`, cross-checks each user's `presence:user:{user_id}` TTL key, and prunes any stale users.
2. **Slow-Consumer Disconnect:** Modify `_enqueue_local` in Example 1 so that instead of dropping old messages when `asyncio.QueueFull` occurs, it tracks a counter and closes the slow client's WebSocket with code `1008` ("Slow consumer").
3. **SSE + Redis Pub/Sub:** Build a `GET /api/notifications/stream` SSE endpoint using `sse-starlette` that subscribes to `notifications:{user_id}` in Redis Pub/Sub and streams events until `await request.is_disconnected()` becomes `True`.

---

## 10. Mastery Checkpoint

- [ ] Can I explain how FastAPI + Uvicorn + Redis Pub/Sub replaces Django Channels without a separate adapter layer?
- [ ] Do I know the difference between native WebSockets (`@app.websocket`) and `python-socketio` (`ASGIApp`), and why Socket.IO long-polling needs sticky sessions while pure WebSockets don't?
- [ ] Can I implement short-lived single-use ticket authentication (`GETDEL`) for WebSockets?
- [ ] Can I design a multi-worker Redis Pub/Sub backplane with per-client bounded `asyncio.Queue`s to handle backpressure safely?
- [ ] Can I explain why exponential backoff + jitter prevents thundering herds during server restarts?
- [ ] Do I know when to choose SSE (`sse-starlette`) over WebSockets?

---

> **Next:** [Chapter 5: Messaging Systems →](./ch05-messaging-systems.md)
