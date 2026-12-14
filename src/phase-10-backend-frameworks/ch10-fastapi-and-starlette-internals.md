# Chapter 10: FastAPI & Starlette Internals

> **Navigation:** [← Chapter 9: FastAPI Database Integration](./ch09-fastapi-database-integration.md) | [Phase 10 Home](./README.md) | [Chapter 11: Testing FastAPI APIs →](./ch11-testing-fastapi-apis.md)

---

## 1. Introduction

Up to Chapter 9, you have used FastAPI as a high-level toolkit: you declare `@app.get(...)`, add `Depends(...)`, return a Pydantic model, and everything magically works. That "magic" is great for productivity—until something goes wrong in production: a middleware hangs while reading a request body, a `yield` dependency doesn't clean up when an exception happens, a single blocking library freezes all concurrent users, or you need to tune worker processes under load.

In this chapter, we lift the hood and trace every step of what actually happens when bytes arrive at your server and a JSON response leaves it.

By the end of this chapter, you will clearly understand:
- **The ASGI specification** (`scope`, `receive`, `send`) and how Uvicorn hands off a request to FastAPI.
- **How `uvicorn` parses HTTP** using `h11` and `httptools`.
- **The Starlette middleware and routing stack** (`ServerErrorMiddleware` → user middleware → `ExceptionMiddleware` → `Router`).
- **How FastAPI extends Starlette** (`APIRoute`, `Request`, `Response`) and **Pydantic v2** (`TypeAdapter`).
- **The dependency resolution graph** (`Dependant`, `solve_dependencies`, and `AsyncExitStack` for `yield` dependencies).
- **Body parsing internals** (`request.stream()`, `request.body()`, `request.json()` caching).
- **Error propagation** (`HTTPException`, `RequestValidationError`, and unhandled `500` errors).
- **Sync (`def`) endpoints in the `anyio` threadpool** (`anyio.to_thread.run_sync`, default 40 threads) and **async pitfalls** (freezing the event loop).
- **Production worker models**: `gunicorn` with `uvicorn-worker` (`uvicorn_worker.UvicornWorker`) vs. `uvicorn --workers N`.

---

## 2. Prerequisites

Before starting this chapter, you should be comfortable with:
- FastAPI routing, `Depends`, `yield` dependencies, and middleware from Chapters 1–3.
- `async` / `await` and the `asyncio` event loop from Phase 4.
- TCP sockets and HTTP wire format from Phase 7.

---

## 3. Simple Point-by-Point Explanations

### 3.1 The ASGI Specification: `scope`, `receive`, `send`

**Everyday analogy:** Imagine a drive-thru restaurant with a standardized intercom system. No matter which car pulls up (Uvicorn, Hypercorn, Granian) or which kitchen crew is inside (FastAPI, Starlette, Litestar), they communicate using the exact same three-part protocol:
1. **The order ticket (`scope`):** A dictionary describing *who* is calling and *what* they asked for (HTTP method, path, headers, client IP).
2. **The microphone (`receive`):** An async function the kitchen calls to pull incoming chunks of the request body (like a customer speaking their order bit by bit).
3. **The speaker/window (`send`):** An async function the kitchen calls to push the response status, headers, and body chunks back to the customer.

In **ASGI 3.0**, every application—including `FastAPI()` itself—is a single async callable with this exact signature:

```python
async def app(scope: dict, receive: Callable, send: Callable) -> None:
    ...
```

- **`scope`** (a `dict`): Created once per connection or HTTP request. For HTTP (`scope["type"] == "http"`), it contains:
  - `method`: `"GET"`, `"POST"`, etc.
  - `path`: `"/items/42"`
  - `raw_path`: `b"/items/42"`
  - `query_string`: `b"active=true"`
  - `headers`: list of `(name_bytes, value_bytes)` pairs, lowercased, e.g. `[(b"host", b"localhost:8000")]`
  - `client`: `("127.0.0.1", 54321)`
- **`receive`** (`async def receive() -> dict`): Returns event dictionaries such as `{"type": "http.request", "body": b"...", "more_body": False}` or `{"type": "http.disconnect"}`.
- **`send`** (`async def send(message: dict) -> None`): Accepts two event dictionaries in order for HTTP:
  1. `{"type": "http.response.start", "status": 200, "headers": [(b"content-type", b"application/json")]}`
  2. `{"type": "http.response.body", "body": b'{"ok":true}', "more_body": False}`
- **Lifespan (`scope["type"] == "lifespan"`):** Used by Uvicorn at server startup/shutdown to send `lifespan.startup` and `lifespan.shutdown` events via `receive()`, expecting `lifespan.startup.complete` / `lifespan.shutdown.complete` via `send()`.

---

### 3.2 `uvicorn`, `h11`, and `httptools`, and the Server-to-Framework Handoff

**Everyday analogy:** Think of `uvicorn` as the airport customs desk. Travelers (raw TCP bytes) arrive speaking raw HTTP text. The customs officer (`h11` or `httptools`) reads their passport and stamps a standardized form (`scope`), then hands that form to the airline gate agent (FastAPI) via `await app(scope, receive, send)`.

When a client connects to `uvicorn`:
1. **`asyncio` (or `uvloop` on Linux/macOS)** accepts the raw TCP socket connection.
2. **HTTP parsing (`h11` vs. `httptools`):**
   - `h11` is a pure-Python HTTP/1.1 parser—safe, portable, and used when C extensions aren't available.
   - `httptools` (installed by `uvicorn[standard]` / `fastapi[standard]`) is a fast Cython wrapper around Node.js's `llhttp` C parser. It parses HTTP headers and chunked bodies with minimal CPU overhead.
3. **Server-to-framework handoff:** Once `uvicorn` finishes parsing the HTTP request line and headers, it builds the `scope` dictionary, creates `receive` and `send` callables backed by the TCP transport, and invokes your ASGI app:

```python
async def handle_http(self, scope: dict, receive, send) -> None:
    await self.app(scope, receive, send)
```

From that `await` onward, **FastAPI / Starlette is in control** until `app(...)` returns.

---

### 3.3 Starlette Routing and Middleware Stack

**Everyday analogy:** Imagine an onion around your endpoint handler. Every incoming request peels from the outside layer inward to the core (`Router` → your endpoint), and every outgoing response travels from the core back out through the same layers.

`FastAPI` inherits directly from Starlette's `Starlette` class (`class FastAPI(Starlette):`). When your app starts (or builds its middleware stack in `build_middleware_stack()`), Starlette wraps your `Router` in three distinct layers from **outermost to innermost**:

1. **`ServerErrorMiddleware` (outermost):** Catches *unhandled* Python exceptions (bugs like `ZeroDivisionError` or `KeyError`). In production (`debug=False`), it logs the traceback and returns a plain `500 Internal Server Error` response so the server never crashes or leaks sensitive tracebacks.
2. **User Middleware (middle):** Every middleware you add with `app.add_middleware(...)` or `@app.middleware("http")` (such as `CORSMiddleware`, `GZipMiddleware`, or your custom Request ID middleware).
   - **Important ordering rule (LIFO):** Each `add_middleware()` call wraps the existing stack. So the **last** middleware you add is the **outermost** user middleware (runs first on the request, last on the response).
3. **`ExceptionMiddleware` (innermost wrapper around `Router`):** Catches *known, intentional* exceptions—specifically Starlette/FastAPI `HTTPException`, `WebSocketException`, and custom handlers registered with `@app.exception_handler(...)` (including FastAPI's `RequestValidationError` handler).
4. **`Router` (core):** Matches `scope["path"]` and `scope["method"]` against your registered routes and dispatches to the matching `APIRoute`.

---

### 3.4 How FastAPI Builds on Starlette and Pydantic v2

**Everyday analogy:** Starlette gives you a sturdy car chassis (routing, `Request`, `Response`, middleware, WebSockets). FastAPI bolts on a smart GPS, automatic seatbelts, and a dashboard (`APIRoute`, Pydantic v2 `TypeAdapter`, and OpenAPI generation) without reinventing the wheels.

Here is how the pieces fit together:
- **`APIRoute` (extends Starlette's `Route`):** When you write `@app.get("/users/{user_id}")`, FastAPI creates an `APIRoute` instead of a plain Starlette `Route`. At startup (registration time), `APIRoute` inspects your function's signature and type hints (`user_id: int`, `q: str | None = None`, `body: UserCreate`, `db: AsyncSession = Depends(get_db)`) and builds:
  - A **`Dependant`** tree describing all parameters and dependencies.
  - **`TypeAdapter` instances (Pydantic v2)** for validating path, query, header, cookie, body, and `response_model` types at C/Rust speed (`pydantic-core`), without needing to wrap single primitives like `int` or `list[UserOut]` in a dummy `BaseModel`.
- **`Request` & `Response`:** FastAPI re-exports Starlette's `Request` and `Response` (plus `JSONResponse`, `StreamingResponse`, `FileResponse`, etc.). Inside an `APIRoute`, FastAPI wraps your endpoint in `get_request_handler()`, which parses inputs, runs dependencies, calls your endpoint, validates/serializes the return value, and returns a Starlette `Response`.

---

### 3.5 The Dependency Resolution Graph (`Dependant`, `solve_dependencies`, `AsyncExitStack`)

**Everyday analogy:** Suppose you order a custom meal kit. To cook dinner (`endpoint`), you need a prepped pan (`db_session`), which needs a stove burner (`db_engine`), and you also need chopped veggies (`current_user`), which *also* needs the pan (`db_session`). A smart kitchen manager (`solve_dependencies`) figures out the order, shares the *same* pan within that single meal (`use_cache=True`), and makes sure the burner is turned off (`AsyncExitStack`) when the meal finishes—even if you burn the food!

Let's map each piece:
- **`Dependant`:** Built once when the app starts for each route. It is a tree node holding lists of `path_params`, `query_params`, `body_params`, and nested `dependencies` (other `Dependant` objects).
- **`solve_dependencies()`:** Called on **every incoming request**. It walks the `Dependant` tree, resolves sub-dependencies recursively, extracts/validates parameters from `Request`, and stores results in a per-request `dependency_cache` dict (when `use_cache=True`, the default). If two dependencies in the same request both ask for `Depends(get_db)`, `get_db` runs **once** and the cached result is shared!
- **`AsyncExitStack` for `yield` dependencies:** When a dependency uses `yield` (like `get_db` yielding an `AsyncSession` and closing it after `yield`), FastAPI wraps it as an async context manager and pushes it onto a per-request `AsyncExitStack` (stored in `scope["fastapi_astack"]`). When the request finishes—**or raises an exception**—`AsyncExitStack.__aexit__()` automatically runs the cleanup code after `yield` in reverse (LIFO) order.

> **Deep Dive (Optional / Skim for Now):**
> In FastAPI `0.118+`, `yield` dependencies have two exit scopes:
> - **`scope="request"` (the default):** Uses `AsyncExitStackMiddleware` (stored in `scope["fastapi_astack"]`), so `yield` teardown runs **after** the response (including streaming responses and background tasks) finishes sending.
> - **`scope="function"`:** Uses a local `AsyncExitStack` inside `routing.py`'s `get_request_handler()`, so `yield` teardown runs **before** response finalization (useful when you want DB commits/errors handled before headers are sent).
> In both cases, if an error occurs, the exception is passed into the generator's `yield` point so your `except` / `finally` block can roll back a DB transaction.

---

### 3.6 The Complete Request Lifecycle (TCP Bytes to JSON Response)

Let's trace a `POST /orders` request end-to-end:
1. **TCP & HTTP parse:** Client sends raw bytes over TCP. `uvicorn` + `httptools`/`h11` parses the request line and headers into `scope`.
2. **Handoff:** `uvicorn` calls `await app(scope, receive, send)`.
3. **Middleware inward:** Request passes through `ServerErrorMiddleware` → user middlewares (e.g., CORS, Request ID) → `ExceptionMiddleware`.
4. **Routing:** `Router` matches `POST /orders` to the `APIRoute`.
5. **Body & params:** FastAPI reads/caches the request body (`await request.body()`), parses JSON, and runs `solve_dependencies()` + Pydantic v2 `TypeAdapter` validation.
   - If validation fails, `RequestValidationError` is raised and caught by `ExceptionMiddleware` → `422 Unprocessable Entity`.
6. **Handler execution:**
   - If `async def`, FastAPI awaits it directly on the event loop.
   - If `def`, FastAPI dispatches it to the `anyio` worker threadpool.
7. **Serialization:** Return value is validated against `response_model` (if set) via `TypeAdapter` and serialized into a `JSONResponse`.
8. **Dependency cleanup:** `scope="function"` `yield` dependencies tear down before response finalization; `scope="request"` (default in FastAPI `0.118+`) tears down in `AsyncExitStackMiddleware` after the response/stream finishes.
9. **Middleware outward & `send()`:** Response travels back out through user middlewares and `ServerErrorMiddleware`, which calls `await send({"type": "http.response.start", ...})` and `await send({"type": "http.response.body", ...})`.
10. **TCP write:** `uvicorn` writes the HTTP response bytes back to the client socket.

---

### 3.7 Body Parsing Internals (`request.stream()`, `request.body()`, `request.json()`)

**Everyday analogy:** Imagine reading a physical letter. If you read it out loud once and shred it (`receive()`), the next person who asks to read it gets nothing. Starlette solves this by photocopying the letter into a pocket (`self._body`) the very first time anyone calls `await request.body()`.

Inside Starlette's `Request`:
- **`request.stream()`** is an `async for chunk in request.stream():` generator that pulls raw bytes directly from ASGI `receive()`. If you consume `request.stream()` directly without calling `request.body()`, the stream is **consumed** and cannot be read again!
- **`await request.body()`** loops over `self.stream()`, concatenates all chunks into `bytes`, and **caches** the result in `self._body`. Subsequent calls to `await request.body()` immediately return `self._body`.
- **`await request.json()`** calls `await self.body()`, decodes UTF-8, runs `json.loads()`, and **caches** the parsed Python object in `self._json`.

**Why this matters in middleware:** If you write a `@app.middleware("http")` (which uses `BaseHTTPMiddleware`) or a pure ASGI middleware that calls `await request.body()` to log or verify an HMAC signature, `BaseHTTPMiddleware` famously had streaming/body-caching pitfalls in older Starlette versions, and consuming `receive()` directly in a pure ASGI middleware *without* replaying the body will leave FastAPI's endpoint with an empty body (`b""`)!

---

### 3.8 Error Propagation (`HTTPException`, `RequestValidationError`, `500` Unhandled)

When something goes wrong, *where* it is caught determines what the client sees:
- **`HTTPException` (FastAPI/Starlette):** Raised by your code or a dependency (e.g., `raise HTTPException(status_code=404, detail="Not found")`). Caught by **`ExceptionMiddleware`**, which invokes `http_exception_handler` and returns a clean JSON response with that status code.
- **`RequestValidationError`:** Raised by FastAPI when `solve_dependencies()` finds invalid query/path/header/body data. Caught by **`ExceptionMiddleware`**, which invokes `request_validation_exception_handler` and returns `422 Unprocessable Entity` with structured error details.
- **Unhandled Python exception (e.g., `ZeroDivisionError`):** `ExceptionMiddleware` does *not* have a handler for generic `Exception` (unless you register `@app.exception_handler(Exception)`). So it bubbles up to **`ServerErrorMiddleware`**, which logs the error and returns a `500 Internal Server Error` text/plain response.

---

### 3.9 Sync Endpoints (`def`) in `anyio` Threadpool & Async Pitfalls

**Everyday analogy:** The `asyncio` event loop is a single super-fast waiter serving 1,000 tables. As long as the waiter only drops off orders and moves on (`await`), everyone gets served instantly. If the waiter stops at Table 1 and stands in the kitchen for 5 seconds waiting for soup to boil (`time.sleep(5)` or `requests.get(...)` inside `async def`), **all 999 other tables freeze**.

How FastAPI handles this:
- **`async def` endpoints (and `async def` dependencies):** Run directly on the main `asyncio` event loop. **Never** call blocking I/O (`time.sleep`, `requests`, `psycopg2`, `open().read()` on large files) inside `async def`—it freezes the entire worker process!
- **`def` endpoints (and `def` dependencies):** FastAPI automatically wraps them with `await run_in_threadpool(func, *args)`, which calls **`anyio.to_thread.run_sync()`**.
  - **Default threadpool size: 40 threads** (`anyio.to_thread.current_default_thread_limiter()`, a `CapacityLimiter(40)`).
  - If 40 sync requests block simultaneously, the 41st waits in line until a thread frees up—without freezing the event loop for `async def` routes!

---

### 3.10 Worker Models: `gunicorn` with `uvicorn-worker` vs. `uvicorn --workers N`

**Everyday analogy:** One `uvicorn` worker is one kitchen with one head chef (one Python process, one GIL, one event loop). To use all 4 CPU cores on your server, you need a restaurant manager to run 4 separate kitchens side-by-side.

You have two main ways to run multiple worker processes:
1. **`uvicorn main:app --workers 4` (or `fastapi run --workers 4`):**
   - Uses Uvicorn's built-in `Multiprocess` supervisor.
   - Simple, zero extra dependencies, great for containers/Kubernetes where the orchestrator handles restarts and health checks.
2. **`gunicorn main:app -k uvicorn_worker.UvicornWorker -w 4`:**
   - Uses **Gunicorn** as the battle-tested process manager and **`uvicorn-worker`** (`uvicorn_worker.UvicornWorker`, the modern standalone package replacing the deprecated `uvicorn.workers.UvicornWorker`) as each worker's ASGI loop.
   - Offers mature process-management features: automatic worker respawn on crash/memory-limit (`--max-requests`), graceful reloads (`SIGHUP`), and `--preload`.
   - **Container rule of thumb:** In Kubernetes/Docker, many teams prefer **1 Uvicorn process per container** (and scale pods horizontally) or `uvicorn --workers N` sized to CPU limits, whereas on VMs, `gunicorn -k uvicorn_worker.UvicornWorker` shines.

---

## 4. Visual / Mental Model

```mermaid
flowchart TD
    Client["Client TCP Bytes"] --> Uvicorn["Uvicorn Server (h11 / httptools + asyncio / uvloop)"]
    Uvicorn -->|"await app(scope, receive, send)"| SEM["ServerErrorMiddleware (catches unhandled 500s)"]
    SEM --> UserMW["User Middleware Stack (LIFO: CORS, RequestID, GZip)"]
    UserMW --> ExcMW["ExceptionMiddleware (catches HTTPException & 422)"]
    ExcMW --> Router["Starlette Router (matches method + path)"]
    Router --> APIRoute["FastAPI APIRoute"]
    APIRoute --> Deps["solve_dependencies() + TypeAdapter + AsyncExitStack"]
    Deps -->|Valid| Handler{"Endpoint Type?"}
    Deps -->|Invalid| ValErr["RequestValidationError (422)"]
    ValErr --> ExcMW
    Handler -->|"async def"| EventLoop["Main asyncio Event Loop"]
    Handler -->|"def (sync)"| ThreadPool["anyio.to_thread.run_sync (40 threads)"]
    EventLoop --> Resp["Response + AsyncExitStack Cleanup"]
    ThreadPool --> Resp
    Resp -->|"send(http.response.start / body)"| Uvicorn
    Uvicorn --> Client
```

---

## 5. Complete Code Examples

### Example 1: Inspecting ASGI `scope`, `receive`, `send` Directly

Save as `asgi_inspector.py` and run with `uv run uvicorn asgi_inspector:app`:

```python
import json
from typing import Any, Awaitable, Callable

Scope = dict[str, Any]
Receive = Callable[[], Awaitable[dict[str, Any]]]
Send = Callable[[dict[str, Any]], Awaitable[None]]


async def app(scope: Scope, receive: Receive, send: Send) -> None:
    """Minimal raw ASGI 3.0 app that reads the body and echoes scope metadata."""
    if scope["type"] == "lifespan":
        while True:
            event = await receive()
            if event["type"] == "lifespan.startup":
                await send({"type": "lifespan.startup.complete"})
            elif event["type"] == "lifespan.shutdown":
                await send({"type": "lifespan.shutdown.complete"})
                return
        return

    if scope["type"] != "http":
        return

    # Pull all body chunks from receive()
    chunks: list[bytes] = []
    more_body = True
    while more_body:
        message = await receive()
        chunks.append(message.get("body", b""))
        more_body = message.get("more_body", False)

    payload = {
        "method": scope["method"],
        "path": scope["path"],
        "query": scope["query_string"].decode("latin-1"),
        "body_bytes": len(b"".join(chunks)),
    }
    body = json.dumps(payload).encode("utf-8")

    await send(
        {
            "type": "http.response.start",
            "status": 200,
            "headers": [
                (b"content-type", b"application/json"),
                (b"content-length", str(len(body)).encode("ascii")),
            ],
        }
    )
    await send({"type": "http.response.body", "body": body, "more_body": False})
```

---

### Example 2: `yield` Dependency + `AsyncExitStack` Cleanup + `TypeAdapter` + `anyio` Threadpool

Save as `internals_demo.py` and run with `uv run fastapi dev internals_demo.py`:

```python
import time
from collections.abc import AsyncIterator
from typing import Annotated

import anyio
from fastapi import Depends, FastAPI, HTTPException, Request
from pydantic import BaseModel, TypeAdapter

app = FastAPI(title="FastAPI Internals Demo")


class ItemOut(BaseModel):
    id: int
    name: str


# Pydantic v2 TypeAdapter validates any type without needing a wrapper BaseModel
item_list_adapter = TypeAdapter(list[ItemOut])


async def get_resource() -> AsyncIterator[dict[str, str]]:
    """Simulates a DB session managed by FastAPI's per-request AsyncExitStack."""
    resource = {"status": "open"}
    print("[dep] Opened resource")
    try:
        yield resource
    except Exception as exc:
        print(f"[dep] Rolling back due to error: {exc!r}")
        raise
    finally:
        resource["status"] = "closed"
        print("[dep] Closed resource")


@app.get("/items")
async def list_items(
    request: Request,
    resource: Annotated[dict[str, str], Depends(get_resource)],
) -> list[ItemOut]:
    # Demonstrates TypeAdapter validation on a plain list
    raw_rows = [{"id": 1, "name": "Widget"}, {"id": 2, "name": "Gadget"}]
    validated = item_list_adapter.validate_python(raw_rows)
    print(f"[route] Resource={resource['status']} Path={request.url.path}")
    return validated


@app.get("/items/{item_id}")
async def fail_on_purpose(
    item_id: int,
    resource: Annotated[dict[str, str], Depends(get_resource)],
) -> dict[str, str]:
    if item_id == 0:
        # Caught by ExceptionMiddleware -> AsyncExitStack still runs finally!
        raise HTTPException(status_code=404, detail="Item 0 does not exist")
    return {"item_id": str(item_id), "resource": resource["status"]}


@app.get("/sync-work")
def sync_work() -> dict[str, int | str]:
    # Runs inside anyio.to_thread.run_sync (default 40 threads)
    time.sleep(0.1)
    limiter = anyio.to_thread.current_default_thread_limiter()
    return {
        "mode": "threadpool",
        "total_tokens": int(limiter.total_tokens),
    }
```

---

## 6. Common Beginner Mistakes

1. **Calling `request.stream()` in middleware and expecting the endpoint to still read JSON:** `request.stream()` consumes `receive()` without caching. If you need the body in middleware and in the route, use `await request.body()` (or replay `receive` in a pure ASGI middleware).
2. **Putting blocking I/O (`requests.get`, `time.sleep`, sync SQLAlchemy) inside `async def`:** This blocks the single event loop for *all* concurrent requests. Use `def` (so FastAPI offloads to the `anyio` threadpool) or switch to async libraries (`httpx.AsyncClient`, `asyncio.sleep`, Async SQLAlchemy).
3. **Forgetting middleware LIFO order:** If you add `MiddlewareA` then `MiddlewareB`, `MiddlewareB` runs **first** on the incoming request and **last** on the outgoing response.
4. **Using the deprecated `uvicorn.workers.UvicornWorker`:** In modern setups, install `uvicorn-worker` and pass `-k uvicorn_worker.UvicornWorker` to `gunicorn`.

---

## 7. Real-World Usage

- **Triage slowdowns with threadpool awareness:** If an endpoint slows down under load while `/health` (`async def`) stays instant, a sync `def` endpoint is likely saturating the 40 `anyio` threads; if `/health` *also* hangs, someone put blocking code inside an `async def` route or dependency!
- **Pure ASGI middleware for high-throughput logging/auth:** Production services avoid `BaseHTTPMiddleware` (which buffers bodies and adds task overhead) and write pure ASGI middleware operating directly on `(scope, receive, send)`.
- **Production process managers:** Teams run `gunicorn main:app -k uvicorn_worker.UvicornWorker -w 4` on VMs or `uvicorn main:app --workers 2` (or 1 worker per Kubernetes pod).

---

## 8. Quick Cheat Sheet

| Component | Role in FastAPI |
| :--- | :--- |
| `scope`, `receive`, `send` | ASGI 3.0 interface between `uvicorn` and `FastAPI` |
| `h11` / `httptools` | Pure-Python vs. C-accelerated HTTP/1.1 parsers used by `uvicorn` |
| `ServerErrorMiddleware` | Outermost layer; catches unhandled exceptions → `500` |
| `ExceptionMiddleware` | Inner layer around `Router`; catches `HTTPException` & `422` |
| `APIRoute` + `TypeAdapter` | FastAPI route wrapper + Pydantic v2 validator for params & responses |
| `Dependant` + `solve_dependencies` | Builds & resolves dependency graph per request (`use_cache=True`) |
| `AsyncExitStack` | Guarantees `yield` dependency teardown runs even on exceptions |
| `request.body()` / `request.json()` | Reads `receive()` once and caches bytes/JSON on `Request` |
| `anyio.to_thread.run_sync` | Runs `def` endpoints in a threadpool (default **40** threads) |
| `uvicorn_worker.UvicornWorker` | Gunicorn worker class for running ASGI apps in production |

---

## 9. Practice Exercises

1. **Trace `AsyncExitStack` cleanup:** Run `internals_demo.py` and call `GET /items/0`. Watch the terminal logs to confirm `[dep] Rolling back...` and `[dep] Closed resource` execute even when `HTTPException(404)` is raised.
2. **Threadpool saturation test:** Add a `def /slow` endpoint with `time.sleep(2)` and an `async def /fast` endpoint. Send 5 concurrent requests to `/slow` and 1 to `/fast`—verify `/fast` responds immediately because the event loop isn't blocked.
3. **Middleware LIFO check:** Add two simple middlewares that print `"MW1 before"`, `"MW2 before"`, `"MW2 after"`, `"MW1 after"` and verify their exact execution order.

---

## 10. Mastery Checkpoint

Before moving on to Chapter 11, make sure you can answer **yes** to every item:

- [ ] Can I explain what `scope`, `receive`, and `send` do in ASGI 3.0?
- [ ] Do I know the order of Starlette's middleware stack (`ServerErrorMiddleware` → user middleware → `ExceptionMiddleware` → `Router`)?
- [ ] Can I explain how `Dependant`, `solve_dependencies`, and `AsyncExitStack` manage `Depends` and `yield` dependencies?
- [ ] Do I understand why `request.body()` caches the body while `request.stream()` does not?
- [ ] Can I explain why blocking code in `async def` freezes the event loop, while `def` runs in the 40-thread `anyio` pool?
- [ ] Do I know the difference between `uvicorn --workers N` and `gunicorn -k uvicorn_worker.UvicornWorker`?

---

> **Next:** [Chapter 11: Testing FastAPI APIs →](./ch11-testing-fastapi-apis.md)
