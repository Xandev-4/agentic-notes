# Chapter 3: Dependency Injection, Middleware and Lifecycle

> **Navigation:** [← Chapter 2: FastAPI Routing and Requests](./ch02-fastapi-routing-and-requests.md) | [Phase 10 Home](./README.md) | [Chapter 4: Validation and Serialization →](./ch04-validation-and-serialization.md)

---

## 1. Introduction

Once your API has more than a handful of endpoints, you will notice repeating needs everywhere: every route needs a database session, authentication, a unique Request ID in logs, CORS headers for browsers, rate limiting, and clean startup/shutdown of connection pools.

Copy-pasting that boilerplate into every endpoint creates fragile, untestable code. FastAPI solves this cleanly with three interlocking systems:
1. **Dependency Injection (`Depends`):** Per-route or per-router composable building blocks (with automatic request-scoped caching and `yield` cleanup).
2. **ASGI Middleware:** An "onion" of layers wrapping *every* request and response globally (CORS, GZip, TrustedHost, Request IDs, logging, rate limiting).
3. **Application Lifecycle (`lifespan` & `app.state`):** Startup and graceful shutdown hooks for long-lived resources like database pools, Redis clients, and ML models.

By the end of this chapter, you will clearly understand:
- **`Depends` and dependency injection** (and why it makes testing trivial).
- **Sub-dependencies and per-request dependency caching** (`use_cache=True`).
- **`yield` dependencies** for setup and cleanup (and when cleanup runs relative to the HTTP response).
- **Reusable `Annotated` dependency aliases** (`DbDep = Annotated[AsyncSession, Depends(get_db)]`).
- **The `lifespan` context manager** (`@asynccontextmanager`) and **application state** (`app.state` & `request.app.state`).
- **Graceful shutdown** of connection pools and background work.
- **ASGI middleware** and **`BaseHTTPMiddleware` pitfalls** (streaming, `ContextVar`, and memory issues—and how to write **pure ASGI middleware** instead).
- **Built-in middleware:** `CORSMiddleware` (including preflight `OPTIONS`), `GZipMiddleware`, and `TrustedHostMiddleware`.
- **Request logging & Request IDs** using `contextvars` + pure ASGI middleware.
- **Rate limiting** (`slowapi`, `fastapi-limiter`, and Redis).
- **Custom exception handlers** (`@app.exception_handler`).
- **`BackgroundTasks`** for lightweight post-response work.

---

## 2. Prerequisites

Before starting this chapter, you should be comfortable with:
- FastAPI routing, `APIRouter`, and `async def` vs. `def` ([Chapter 2](./ch02-fastapi-routing-and-requests.md)).
- Python context managers (`@contextmanager`, `@asynccontextmanager`) and generators (`yield`) from Phase 3.
- `asyncio` and `contextvars` basics from Phase 4.

---

## 3. Simple Point-by-Point Explanations

### 3.1 `Depends` and Dependency Injection

**Everyday analogy:** Imagine a surgeon in an operating room. The surgeon does not leave the room to sterilize scalpels, mix anesthesia, and check the patient's chart—a surgical team prepares and hands each tool to the surgeon right when needed.

In FastAPI, **Dependency Injection (DI)** means your endpoint function *declares* what it needs (`db: DbDep`, `user: CurrentUserDep`), and FastAPI automatically calls the provider functions, resolves their inputs, and passes the results into your endpoint.

Benefits:
- **Zero boilerplate:** Auth, DB sessions, pagination, and permissions live in reusable functions.
- **Automatic OpenAPI docs:** If a dependency reads a header or query param, it automatically appears in `/docs`!
- **Easy testing:** In tests, you can swap `get_db` with a test database in one line using `app.dependency_overrides` (Chapter 11).

---

### 3.2 Sub-Dependencies and Per-Request Caching (`use_cache=True`)

Dependencies can depend on *other* dependencies, forming a **dependency tree** (DAG):
- `get_current_active_user` depends on `get_current_user`, which depends on `get_db` and `oauth2_scheme`.

**Per-request caching (`use_cache=True`):**
Suppose *both* `get_current_user` and your endpoint `create_order` declare `Depends(get_db)`. Does FastAPI open two database sessions for one HTTP request?

**No!** By default (`use_cache=True`), FastAPI caches the return value of each dependency **for the duration of that single HTTP request**. Both `get_current_user` and `create_order` receive the **exact same** `db` instance. If you ever *need* a fresh call every time within the same request, pass `Depends(get_counter, use_cache=False)`.

---

### 3.3 `yield` Dependencies for Setup and Cleanup

When a dependency needs **cleanup** after the request (like closing a database session or releasing a lock), use `yield` instead of `return`:

1. Code **before `yield`** runs **before** your endpoint (setup).
2. The `yield`ed value is injected into your endpoint.
3. Code **after `yield`** (typically inside `try ... finally`) runs **after** your endpoint finishes—even if an exception occurred!

> **Deep Dive (Optional / Skim for Now):** **When does `yield` cleanup run relative to sending the HTTP response?**
> - In FastAPI `0.106.0`–`0.117.x`, `yield` dependency exit code ran **before** sending the response (which broke `StreamingResponse` generators that still needed the yielded resource, such as a DB session, while streaming). **FastAPI `0.118.0+`** fixed this by defaulting `yield` dependencies to `scope="request"` (cleanup runs **after** the response or stream finishes) and adding `Depends(..., scope="function")` when you explicitly want early cleanup before the response is sent. Because `scope="request"` cleanup runs after response headers have already been sent, **exceptions raised in `finally:` cannot change the HTTP status code**—so always commit or raise validation/business errors *inside* the endpoint (or use `scope="function"`), and keep `finally:` strictly for safe resource cleanup (`await session.close()`).

---

### 3.4 `Annotated` Dependencies

Instead of repeating `db: AsyncSession = Depends(get_db)` in 50 endpoints, create clean, reusable type aliases with `typing.Annotated`:

```python
from typing import Annotated
from fastapi import Depends

# Define once in a shared deps.py module:
DbDep = Annotated[AsyncSession, Depends(get_db)]
CurrentUserDep = Annotated[User, Depends(get_current_user)]

# Use cleanly in every endpoint:
@router.get("/orders")
async def list_orders(db: DbDep, user: CurrentUserDep):
    ...
```

This keeps function signatures short, readable, and fully understood by type checkers (`mypy`/`pyright`) and FastAPI alike.

---

### 3.5 The `lifespan` Context Manager & Application State (`app.state`)

**Everyday analogy:** Opening a coffee shop at 6:00 AM (turn on espresso machines, unlock doors) and closing at 8:00 PM (flush pipes, lock doors) happens **once per day**, not once per customer.

In FastAPI, startup and shutdown logic belongs in a single `@asynccontextmanager` function passed to `FastAPI(lifespan=lifespan)` (replacing the legacy `@app.on_event("startup")` / `"shutdown"` decorators):

1. Everything **before `yield`** runs **once at server startup** before accepting requests (e.g., creating an `AsyncEngine`, `redis.asyncio.Redis` pool, or `httpx.AsyncClient`).
2. Store shared resources on **`app.state`** (e.g., `app.state.http_client = ...`) and access them inside endpoints or dependencies via **`request.app.state.http_client`**.
3. Everything **after `yield`** runs **once during graceful shutdown** after in-flight requests finish (e.g., `await app.state.http_client.aclose()`, `await engine.dispose()`).

**Graceful shutdown:** When Kubernetes or `Ctrl+C` sends `SIGTERM` to Uvicorn, Uvicorn stops accepting *new* connections, waits for active requests to complete (up to `--timeout-graceful-shutdown`), and then executes the post-`yield` cleanup in `lifespan` so no database connections are leaked or abruptly severed.

---

### 3.6 ASGI Middleware & Why You Should Avoid `BaseHTTPMiddleware`

**Everyday analogy:** Middleware is like **airport security and customs**—an onion of checkpoints that *every* passenger (request) passes through on the way in, and passes back through on the way out.

In Starlette/FastAPI, middleware wraps the entire ASGI application. Starlette provides a convenience class called `BaseHTTPMiddleware`, **but it has well-known production pitfalls**:
1. **Streaming & memory overhead:** `BaseHTTPMiddleware` reads/buffers response bodies into memory streams, which can break or degrade `StreamingResponse` / SSE token streaming.
2. **`ContextVar` propagation bugs:** `BaseHTTPMiddleware` spawns an `anyio` task group internally; `contextvars` set inside `dispatch()` can behave unexpectedly or fail to propagate cleanly in certain error/streaming paths.
3. **Exception masking:** Unhandled errors inside background/streaming paths are wrapped in Python's `ExceptionGroup` (a container bundling one or more concurrent exceptions from an `anyio` task group), which can bypass standard `except ValueError:` handlers unless caught with `except*`.

**The production best practice:** Write **pure ASGI middleware**—a simple class implementing `__init__(self, app: ASGIApp)` and `async def __call__(self, scope: Scope, receive: Receive, send: Send)`. Zero extra task groups, zero memory buffering, 100% compatible with streaming and `contextvars`!

---

### 3.7 Built-In Middleware: CORS, GZip, and TrustedHost

FastAPI/Starlette ships battle-tested middleware you can add with `app.add_middleware(...)`:

1. **`CORSMiddleware` (Cross-Origin Resource Sharing):**
   Browsers block JavaScript on `https://app.example.com` from calling `https://api.example.com` unless the API explicitly permits it. Before sending `POST`/`PUT`/`DELETE` with `Authorization` headers, the browser sends a **preflight `OPTIONS` request**. `CORSMiddleware` intercepts `OPTIONS`, checks `allow_origins` (never use `["*"]` together with `allow_credentials=True`!), and replies with `Access-Control-Allow-*` headers.
2. **`GZipMiddleware`:**
   Compresses responses larger than `minimum_size` bytes (e.g., `minimum_size=1000`) when the client sends `Accept-Encoding: gzip`, saving bandwidth on large JSON payloads.
3. **`TrustedHostMiddleware`:**
   Rejects requests whose `Host` header is not in `allowed_hosts` (e.g., `["api.example.com", "localhost"]`), protecting against HTTP Host Header attacks.

---

### 3.8 Request Logging & Request IDs (`contextvars` + Pure ASGI Middleware)

When 500 requests per second are interleaved in your logs, how do you trace all log lines belonging to *one* failing request?

You assign every incoming request a **Request ID** (reading an incoming `X-Request-ID` header if present, or generating a `uuid4()`), store it in a **`contextvars.ContextVar`**, and echo `X-Request-ID` back in the response headers! Because `contextvars` are coroutine-safe in `asyncio`, every `logger.info(...)` anywhere in your endpoint, service, or database layer automatically includes that request's ID without passing `request_id` as a function argument everywhere.

---

### 3.9 Rate Limiting (`slowapi`, `fastapi-limiter`, Redis)

To protect your API from brute-force logins, scrapers, and accidental infinite loops, you enforce **rate limits** (e.g., `100 requests/minute per IP or user`):
- **`slowapi`:** Inspired by Flask-Limiter; great for simple per-IP or per-key limits using `@limiter.limit("10/minute")` with an in-memory or Redis backend.
- **`fastapi-limiter` + Redis:** Built natively for async FastAPI using **Redis** (`redis.asyncio`) and `Depends(RateLimiter(times=10, seconds=60))`. Because Redis is shared across all Uvicorn workers and containers, rate limits stay accurate in multi-worker production deployments.

---

### 3.10 Exception Handlers (`@app.exception_handler`)

Instead of scattering `try/except` blocks across every route, register global **exception handlers** with `@app.exception_handler(MyDomainError)`:
- Your domain/service layer raises clean Python exceptions like `InsufficientFundsError(balance=10, required=50)`.
- The global handler catches it and translates it into a consistent JSON error response (e.g., `400 Bad Request` or `409 Conflict`).

---

### 3.11 `BackgroundTasks`

When an endpoint needs to trigger a quick, non-critical side effect *after* returning the HTTP response (like sending a welcome email or writing an audit log), inject **`BackgroundTasks`**:
- `background_tasks.add_task(send_welcome_email, user.email)`
- FastAPI sends the `201 Created` response immediately and runs the task right after.
- *(Note: `BackgroundTasks` runs in the same server process—for heavy, retriable jobs across restarts, use a dedicated task queue like Celery, ARQ, or Taskiq, covered in Chapter 8.)*

---

## 4. How It Works Under the Hood

### 4.1 Middleware Onion + `Depends` Tree + `lifespan`

```mermaid
flowchart TD
    Startup["1. Lifespan Startup (before yield): Init DB Pool, Redis, HTTP Client -> app.state"] --> Req["2. Incoming HTTP Request"]
    Req --> MW1["3. Pure ASGI Middleware In: Request ID (ContextVar) + Logging"]
    MW1 --> MW2["4. CORS / TrustedHost / GZip Middleware"]
    MW2 --> Dep["5. Resolve Depends Tree (use_cache=True per request)"]
    Dep --> EP["6. Execute Endpoint Handler"]
    EP --> BG["7. Schedule BackgroundTasks (runs after response)"]
    EP --> MW2Out["8. Middleware Out: Add X-Request-ID + GZip"]
    MW2Out --> YieldExit["9. Yield Dependency Cleanup (finally: close session)"]
    YieldExit --> Resp["10. HTTP Response Sent to Client"]
    Resp -.->|"On SIGTERM"| Shutdown["11. Lifespan Shutdown (after yield): Close Pools Gracefully"]
```

---

## 5. Step-by-Step Code Examples

### Example 1: `lifespan`, `app.state`, `Annotated` + `yield` Dependencies, and Caching

```python
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import Depends, FastAPI, Request


class FakeAsyncDBSession:
    def __init__(self, dsn: str) -> None:
        self.dsn = dsn
        self.closed = False

    async def query_user(self, user_id: int) -> dict[str, object]:
        return {"id": user_id, "name": "Ada Lovelace"}

    async def close(self) -> None:
        self.closed = True


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    # Startup: initialize shared resources ONCE
    app.state.db_dsn = "postgresql+asyncpg://localhost/app"
    print("Startup complete: DB config loaded into app.state")
    yield
    # Graceful shutdown: dispose pools / close clients
    print("Shutdown complete: resources released")


app = FastAPI(lifespan=lifespan)


async def get_db(request: Request) -> AsyncIterator[FakeAsyncDBSession]:
    # Access shared app.state via request.app.state
    session = FakeAsyncDBSession(dsn=request.app.state.db_dsn)
    try:
        yield session
    finally:
        await session.close()


DbDep = Annotated[FakeAsyncDBSession, Depends(get_db)]


async def get_current_user(db: DbDep) -> dict[str, object]:
    # Reuses the SAME cached `db` session for this request (use_cache=True)
    return await db.query_user(1)


CurrentUserDep = Annotated[dict[str, object], Depends(get_current_user)]


@app.get("/profile")
async def read_profile(db: DbDep, user: CurrentUserDep) -> dict[str, object]:
    # `db` here and `db` inside `get_current_user` are the exact same object!
    return {"user": user, "dsn": db.dsn}
```

### Example 2: Pure ASGI Middleware (Request ID + `contextvars` + Logging), CORS, GZip, Exception Handler, and `BackgroundTasks`

```python
import contextvars
import logging
import time
import uuid
from typing import Any

from fastapi import BackgroundTasks, FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

# Coroutine-safe storage for the current request's ID
request_id_ctx: contextvars.ContextVar[str] = contextvars.ContextVar(
    "request_id", default="-"
)

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("api")


class RequestIDAndLoggingMiddleware:
    """Pure ASGI middleware: zero streaming buffering, safe with ContextVar."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        # Extract incoming X-Request-ID header or generate a new UUID
        headers = dict(scope.get("headers", []))
        raw_id = headers.get(b"x-request-id")
        req_id = raw_id.decode("latin-1") if raw_id else str(uuid.uuid4())

        # set() returns a Token so reset(token) in finally restores the prior value and prevents IDs leaking across reused contexts
        token = request_id_ctx.set(req_id)
        start = time.perf_counter()

        async def send_wrapper(message: Message) -> None:
            if message["type"] == "http.response.start":
                resp_headers: list[tuple[bytes, bytes]] = list(message.get("headers", []))
                resp_headers.append((b"x-request-id", req_id.encode("latin-1")))
                message["headers"] = resp_headers
            await send(message)

        try:
            await self.app(scope, receive, send_wrapper)
        finally:
            elapsed_ms = (time.perf_counter() - start) * 1000
            logger.info(
                "[req_id=%s] %s %s %.2fms",
                request_id_ctx.get(),
                scope.get("method"),
                scope.get("path"),
                elapsed_ms,
            )
            request_id_ctx.reset(token)


class DomainRuleError(Exception):
    def __init__(self, detail: str) -> None:
        self.detail = detail


app = FastAPI(title="Production Middleware Demo")

# 1. Built-in Starlette/FastAPI middlewares
app.add_middleware(
    CORSMiddleware,
    allow_origins=["https://app.example.com", "http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type", "X-Request-ID"],
)
app.add_middleware(GZipMiddleware, minimum_size=1000)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1", "api.example.com"])

# 2. Pure ASGI middleware (outermost when added last!)
app.add_middleware(RequestIDAndLoggingMiddleware)


@app.exception_handler(DomainRuleError)
async def domain_rule_handler(request: Request, exc: DomainRuleError) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_409_CONFLICT,
        content={"error": "domain_rule_violation", "detail": exc.detail, "request_id": request_id_ctx.get()},
    )


def write_audit_log(event: str, req_id: str) -> None:
    logger.info("[req_id=%s] Background audit: %s", req_id, event)


@app.post("/orders", status_code=status.HTTP_201_CREATED)
async def create_order(amount: int, background_tasks: BackgroundTasks) -> dict[str, Any]:
    if amount <= 0:
        raise DomainRuleError("Order amount must be positive")
    background_tasks.add_task(write_audit_log, f"order:{amount}", request_id_ctx.get())
    return {"status": "created", "amount": amount, "request_id": request_id_ctx.get()}
```

### Example 3: Rate Limiting Concept with `slowapi`

```python
from fastapi import FastAPI, Request
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address

# In production multi-worker setups, pass storage_uri="redis://localhost:6379"
limiter = Limiter(key_func=get_remote_address)
app = FastAPI()
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)


@app.get("/public-search")
@limiter.limit("5/minute")
async def public_search(request: Request) -> dict[str, str]:
    _ = request  # Required by slowapi decorator
    return {"results": "ok"}
```

---

## 6. Common Beginner Mistakes

1. **Writing `BaseHTTPMiddleware` for streaming or `ContextVar`-heavy apps:** It buffers responses and can break SSE streaming or context propagation. Prefer pure ASGI middleware (`__call__(scope, receive, send)`).
2. **Using `allow_origins=["*"]` with `allow_credentials=True` in `CORSMiddleware`:** Browsers reject wildcard origins when credentials (cookies/`Authorization`) are enabled. Always list explicit allowed origins.
3. **Forgetting middleware execution order:** `app.add_middleware(...)` wraps like an onion—the **last** middleware added is the **outermost** layer (it runs *first* on incoming requests and *last* on outgoing responses).
4. **Raising HTTP-changing logic after `yield` in a `yield` dependency:** Once headers/response start streaming, `finally:` cleanup cannot change the HTTP status code. Validate and commit before `yield` or inside the endpoint.
5. **Using in-memory rate limiting across multiple Uvicorn workers:** With `--workers 4`, each worker has its own RAM, so a user gets 4× the limit. Always use **Redis** as the shared rate-limit backend in production.

---

## 7. Real-World Usage

- **`lifespan` + `app.state`:** Standard pattern for holding one shared `AsyncEngine`, `redis.asyncio.Redis` pool, and `httpx.AsyncClient` per worker process, with clean teardown on `SIGTERM`.
- **Observability:** Pure ASGI Request ID + structured JSON logging middleware lets teams correlate a single user click across FastAPI, SQLAlchemy queries, and downstream microservices.
- **Global error contracts:** Custom `@app.exception_handler` hooks translate domain exceptions into RFC 9457 Problem Details (covered in Chapter 4).

---

## 8. Quick Cheat Sheet

| Feature | Pattern / Tool | Key Detail |
| :--- | :--- | :--- |
| Dependency injection | `DbDep = Annotated[Session, Depends(get_db)]` | Cached per request by default (`use_cache=True`) |
| Setup + cleanup | `yield` inside dependency + `try/finally` | Cleanup runs after endpoint finishes |
| App startup/shutdown | `@asynccontextmanager async def lifespan(app)` | Store shared pools on `app.state` |
| Pure ASGI middleware | `async def __call__(self, scope, receive, send)` | Avoids `BaseHTTPMiddleware` streaming/memory bugs |
| Request ID tracing | `contextvars.ContextVar` + pure ASGI middleware | Coroutine-safe across `async`/`await` |
| CORS | `CORSMiddleware` | Handles preflight `OPTIONS` requests |
| Rate limiting | `slowapi` or `fastapi-limiter` + Redis | Use Redis when running multiple workers |
| Post-response work | `background_tasks: BackgroundTasks` | Lightweight, in-process after response |

---

## 9. Practice Exercises

1. **Dependency Caching Proof:** Write a `get_request_counter()` dependency that generates a random UUID, and inject it into *both* a sub-dependency and an endpoint. Verify both receive the same UUID with `use_cache=True`, then set `use_cache=False` on one of them and observe two different UUIDs.
2. **Pure ASGI Timing Header:** Extend `RequestIDAndLoggingMiddleware` so it also adds an `X-Process-Time-Ms` header to every HTTP response.
3. **Custom Exception Handler:** Create a `RateQuotaExceededError` exception, register `@app.exception_handler(RateQuotaExceededError)` returning `429 Too Many Requests` with a `Retry-After: 60` header, and trigger it from an endpoint.

---

## 10. Mastery Checkpoint

Before moving on to Chapter 4, make sure you can answer **yes** to every item:

- [ ] Can I build reusable dependencies with `Depends`, sub-dependencies, and `Annotated` aliases?
- [ ] Do I understand per-request caching (`use_cache=True`) and `yield` dependency setup/cleanup?
- [ ] Can I manage startup and graceful shutdown with `@asynccontextmanager` `lifespan` and `app.state`?
- [ ] Do I know why pure ASGI middleware is preferred over `BaseHTTPMiddleware`?
- [ ] Can I configure `CORSMiddleware`, `GZipMiddleware`, and `TrustedHostMiddleware` safely?
- [ ] Can I implement Request IDs with `contextvars`, custom `@app.exception_handler`s, rate limiting, and `BackgroundTasks`?

---

> **Next:** [Chapter 4: Validation and Serialization →](./ch04-validation-and-serialization.md)
