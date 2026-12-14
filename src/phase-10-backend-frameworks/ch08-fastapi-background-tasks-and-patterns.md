# Chapter 8: FastAPI Background Tasks & Production Patterns

> **Navigation:** [← Chapter 7: FastAPI WebSockets, SSE & Real-Time Streaming](./ch07-fastapi-websockets-and-streaming.md) | [Phase 10 Home](./README.md) | [Chapter 9: FastAPI Database Integration →](./ch09-fastapi-database-integration.md)

---

## 1. Introduction

Great APIs don't just return `200 OK` on your laptop—they stay fast, reliable, and observable when third-party services slow down, networks drop packets, clients retry `POST` requests twice, and Kubernetes restarts pods.

In this chapter, you'll learn when FastAPI's built-in `BackgroundTasks` is enough (and when you *must* move to Celery, Arq, or Taskiq), how to share a single pooled `httpx.AsyncClient` in `lifespan`, how to build resilient outbound HTTP calls with retries and circuit breakers, how to make `POST` endpoints idempotent with Redis, how to verify incoming `HMAC-SHA256` webhooks, and how to expose `/healthz`, `/readyz`, structured logs, Prometheus `/metrics`, and OpenTelemetry.

---

## 2. Prerequisites

- [Chapter 3: Dependency Injection, Middleware and Lifecycle](./ch03-dependency-injection-middleware-and-lifecycle.md) — `lifespan`, `Depends`, and `BackgroundTasks` basics.
- [Chapter 5: Request and Response Handling](./ch05-request-and-response-handling.md) — headers, status codes, and raw request bodies.

---

## 3. Simple Point-by-Point Explanations

### 1. `BackgroundTasks` Internals & Limitations vs. Celery / Arq / Taskiq
- **Plain analogy:** `BackgroundTasks` is asking your waiter to drop a postcard in the mailbox *right after* handing you the check. If the restaurant suddenly closes (server restarts), that postcard is lost forever. A real task queue (Celery, Arq, Taskiq) is handing the package to FedEx with a tracking number and automatic retries.
- **Technical meaning:**
  - Under the hood, Starlette attaches `BackgroundTasks` to the `Response` and executes them **in the same FastAPI worker process, after the HTTP response bytes are sent**.
  - **Great for:** Quick, non-critical side effects (firing an analytics event, invalidating a cache key, sending a welcome email you can afford to lose on a crash).
  - **Bad for (use Arq / Taskiq / Celery + Redis/RabbitMQ instead):**
    - Heavy CPU work (video encoding, PDF generation) that starves the worker.
    - Jobs that **must not be lost** if the pod scales down or restarts (there is no persistence, no dead-letter queue, and no automatic retry).
    - Scheduled/delayed jobs ("run in 24 hours").

### 2. Sharing a Single `httpx.AsyncClient` in `lifespan`
- **Plain analogy:** Creating a brand-new `httpx.AsyncClient()` inside every route is like buying a new car, driving to the grocery store, and throwing the car away when you get home. Sharing one client in `lifespan` is keeping one reliable car in the garage.
- **Technical meaning:** Every new `AsyncClient` opens a fresh TCP connection and performs a full TLS handshake (~50–150 ms) and risks exhausting OS file descriptors under load. Creating **one** `httpx.AsyncClient(http2=True, timeout=5.0, limits=...)` in `lifespan` reuses keep-alive TCP connections (connection pooling) and multiplexes requests over HTTP/2.

### 3. Outbound HTTP Retries (Exponential Backoff + Jitter) & Circuit Breakers
- **Retries with Exponential Backoff & Jitter:**
  - *Plain analogy:* If a friend doesn't pick up the phone, you don't redial 50 times in 1 second. You wait 1s, then 2s, then 4s, plus a random few milliseconds (**jitter**) so 1,000 callers don't all redial at the exact same millisecond (**thundering herd**).
  - *Technical meaning:* Retry only transient failures (`429`, `502`, `503`, `504`, timeouts)—never `400` or `404`! Use `tenacity` (`wait_exponential_jitter`) and only retry **idempotent** operations (or requests carrying an `Idempotency-Key`).
- **Circuit Breakers:**
  - *Plain analogy:* An electrical breaker in your house trips when a wire shorts out, cutting power immediately instead of letting the house burn down.
  - *Technical meaning:* If an upstream API fails 5 times in a row, the circuit breaker **opens** for e.g. 30 seconds and fails fast (`503`) without waiting for 5-second timeouts to pile up and exhaust your FastAPI worker pool. After 30s (**half-open**), it lets 1 probe request through to see if the upstream recovered.

### 4. Idempotency Keys (`Idempotency-Key` Header + Redis)
- **Plain analogy:** Pressing an elevator button 10 times only calls the elevator once. An `Idempotency-Key` gives your `POST /payments` endpoint that same safety: if a mobile app retries the same payment because Wi-Fi flickered, the customer is charged **once**, not twice.
- **Technical meaning:**
  - Client generates a UUID and sends `Idempotency-Key: <uuid>` on `POST`.
  - FastAPI checks Redis:
    - If key exists with status `"completed"`, return the **cached status code and JSON body** immediately without re-running the payment.
    - If key exists with status `"in_progress"`, return `409 Conflict` (concurrent duplicate request).
    - Otherwise, acquire a short lock (`SET idemp:<key> "in_progress" NX EX 60`), process the request, and store the serialized response in Redis (`EX 86400`).

### 5. Webhooks (`HMAC-SHA256` + `hmac.compare_digest` + `await request.body()`)
- **Plain analogy:** A webhook is a sealed envelope from Stripe or GitHub with a wax stamp. You verify the stamp using a shared secret **on the exact raw paper** inside before trusting what it says.
- **Technical meaning:**
  - Providers sign the **raw request bytes** using `HMAC-SHA256(secret, raw_body)`.
  - **Critical rule:** Read `raw_body = await request.body()`. Never re-serialize a parsed Pydantic model (`json.dumps(payload.model_dump())`) to verify a signature—whitespace or key ordering differences will break verification!
  - Always compare signatures with **`hmac.compare_digest(expected_sig, received_sig)`** (constant-time comparison) to prevent timing attacks.

### 6. Health & Readiness Probes (`/healthz` vs `/readyz`)
- **Plain analogy:** `/healthz` (**liveness**) asks *"Is the worker process alive and not frozen?"* `/readyz` (**readiness**) asks *"Are Postgres and Redis reachable so this pod can serve real traffic?"*
- **Technical meaning:**
  - **`GET /healthz`:** Returns `200 {"status": "ok"}` with **zero external I/O**. If Postgres goes down, you do *not* want Kubernetes restarting healthy FastAPI pods in a crash loop!
  - **`GET /readyz`:** Runs lightweight checks (`SELECT 1` on Postgres, `PING` on Redis) with short timeouts. If a dependency is down, return `503 Service Unavailable` so the load balancer temporarily stops routing traffic to this pod until it recovers.

### 7. FastAPI Observability Preview (Logging, Prometheus, OpenTelemetry)
- **Structured Request Logging:** Emit JSON logs (`structlog` or `logging` + JSON formatter) containing `request_id`, `method`, `path`, `status_code`, and `duration_ms` so log tools (Datadog, Loki, CloudWatch) can filter instantly.
- **Prometheus `/metrics`:** Use `prometheus-fastapi-instrumentator` to expose request counts, latency histograms, and in-progress gauges at `/metrics`.
- **OpenTelemetry:** Use `opentelemetry-instrumentation-fastapi` + `httpx` + `sqlalchemy` to trace a single request's exact timeline across FastAPI -> Redis -> Postgres -> external APIs.

---

## 4. How It Works Under the Hood

### `BackgroundTasks` vs. External Task Queue (Arq / Taskiq / Celery)

```mermaid
flowchart LR
    subgraph InProcess["FastAPI BackgroundTasks (In-Process)"]
        R1["HTTP Request"] --> H1["Route Handler"]
        H1 -->|"1. Send 202 Response"| C1["Client"]
        H1 -->|"2. Run after response"| B1["Same Worker Memory (Lost on Crash)"]
    end
    subgraph ExternalQueue["External Queue (Arq / Taskiq / Celery)"]
        R2["HTTP Request"] --> H2["Route Handler"]
        H2 -->|"1. Enqueue Job"| Q["Redis / RabbitMQ"]
        H2 -->|"2. Send 202 Response"| C2["Client"]
        Q -->|"3. Pull + Retries"| W["Separate Worker Pod"]
    end
```

### Webhook Verification & Idempotent `POST` Flow

```mermaid
sequenceDiagram
    participant Client as Client / Webhook Sender
    participant API as FastAPI Route
    participant Redis as Redis Cache

    Client->>API: POST /payments (Idempotency-Key: abc-123)
    API->>Redis: SET idemp:abc-123 "in_progress" NX EX 60
    alt Key already completed
        Redis-->>API: Cached 201 JSON response
        API-->>Client: 201 Created (Replayed safely)
    else New key acquired
        API->>API: Charge card / create order
        API->>Redis: SET idemp:abc-123 cached_response EX 86400
        API-->>Client: 201 Created
    end
```

> **Deep Dive (Optional / Skim for Now):**
> What if a request with the same `Idempotency-Key` is sent with a **different** request body (e.g., `$10` first, then `$999`)? Production payment APIs (like Stripe) hash the request payload (`sha256(raw_body)`) and store it alongside the cached response, returning `422 Unprocessable Entity` if the same key is reused with different parameters.

---

## 5. Step-by-Step Code Examples

### Example 1: Shared `httpx.AsyncClient` in `lifespan` + Retries & Circuit Breaker

```python
import asyncio
import time
from contextlib import asynccontextmanager
from typing import Annotated

import httpx
from fastapi import Depends, FastAPI, HTTPException, Request
from tenacity import retry, retry_if_exception_type, stop_after_attempt, wait_exponential_jitter


class SimpleCircuitBreaker:
    def __init__(self, failure_threshold: int = 5, recovery_seconds: float = 30.0) -> None:
        self.failure_threshold = failure_threshold
        self.recovery_seconds = recovery_seconds
        self.failures = 0
        self.opened_at: float | None = None

    def allow_request(self) -> bool:
        if self.opened_at is None:
            return True
        if (time.monotonic() - self.opened_at) >= self.recovery_seconds:
            return True  # Half-open probe allowed
        return False

    def record_success(self) -> None:
        self.failures = 0
        self.opened_at = None

    def record_failure(self) -> None:
        self.failures += 1
        if self.failures >= self.failure_threshold:
            self.opened_at = time.monotonic()


@asynccontextmanager
async def lifespan(app: FastAPI):
    limits = httpx.Limits(max_connections=100, max_keepalive_connections=20)
    app.state.http = httpx.AsyncClient(
        http2=True,
        timeout=httpx.Timeout(5.0, connect=2.0),
        limits=limits,
    )
    app.state.breaker = SimpleCircuitBreaker()
    try:
        yield
    finally:
        await app.state.http.aclose()


app = FastAPI(lifespan=lifespan)


def get_http(request: Request) -> httpx.AsyncClient:
    return request.app.state.http


@retry(
    stop=stop_after_attempt(3),
    wait=wait_exponential_jitter(initial=0.2, max=2.0),
    retry=retry_if_exception_type((httpx.TimeoutException, httpx.TransportError)),
    reraise=True,
)
async def fetch_with_retry(client: httpx.AsyncClient, url: str) -> dict:
    resp = await client.get(url)
    resp.raise_for_status()
    return resp.json()


@app.get("/rates")
async def get_exchange_rates(
    request: Request,
    http: Annotated[httpx.AsyncClient, Depends(get_http)],
) -> dict:
    breaker: SimpleCircuitBreaker = request.app.state.breaker
    if not breaker.allow_request():
        raise HTTPException(status_code=503, detail="Upstream circuit open")

    try:
        data = await fetch_with_retry(http, "https://api.example.com/rates")
        breaker.record_success()
        return data
    except (httpx.HTTPError, asyncio.TimeoutError) as exc:
        breaker.record_failure()
        raise HTTPException(status_code=502, detail="Upstream service unavailable") from exc
```

### Example 2: Idempotent `POST /orders` with `Idempotency-Key` + Redis

```python
import json
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import FastAPI, Header, HTTPException, Request, Response, status
from pydantic import BaseModel
import redis.asyncio as redis


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.redis = redis.from_url("redis://localhost:6379/0", decode_responses=True)
    try:
        yield
    finally:
        await app.state.redis.aclose()


app = FastAPI(lifespan=lifespan)


class OrderCreate(BaseModel):
    item_id: str
    amount_cents: int


@app.post("/orders", status_code=status.HTTP_201_CREATED)
async def create_order(
    payload: OrderCreate,
    request: Request,
    response: Response,
    idempotency_key: Annotated[str, Header(alias="Idempotency-Key")],
) -> dict:
    r: redis.Redis = request.app.state.redis
    cache_key = f"idemp:orders:{idempotency_key}"

    acquired = await r.set(cache_key, json.dumps({"state": "in_progress"}), nx=True, ex=60)
    if not acquired:
        existing_raw = await r.get(cache_key)
        if not existing_raw:
            raise HTTPException(status_code=409, detail="Concurrent request; retry shortly")
        existing = json.loads(existing_raw)
        if existing.get("state") == "in_progress":
            raise HTTPException(status_code=409, detail="Request already in progress")
        response.status_code = existing["status_code"]
        return existing["body"]

    try:
        # Simulate creating the order / charging payment once
        order_body = {
            "order_id": f"ord_{idempotency_key[:8]}",
            "item_id": payload.item_id,
            "amount_cents": payload.amount_cents,
            "status": "paid",
        }
        record = {
            "state": "completed",
            "status_code": status.HTTP_201_CREATED,
            "body": order_body,
        }
        await r.set(cache_key, json.dumps(record), ex=86400)
        return order_body
    except Exception:
        await r.delete(cache_key)
        raise
```

### Example 3: Verifying `HMAC-SHA256` Webhooks Using Raw `await request.body()`

```python
import hashlib
import hmac
import json
from typing import Annotated

from fastapi import FastAPI, Header, HTTPException, Request, status

app = FastAPI()
WEBHOOK_SECRET = b"whsec_super_secret_key"


@app.post("/webhooks/payments")
async def payment_webhook(
    request: Request,
    x_signature: Annotated[str, Header(alias="X-Signature")],
) -> dict:
    # 1. Read exact raw bytes before any JSON parsing
    raw_body = await request.body()

    # 2. Compute expected HMAC-SHA256 hex digest
    expected_mac = hmac.new(WEBHOOK_SECRET, raw_body, hashlib.sha256).hexdigest()

    # 3. Constant-time comparison to prevent timing attacks
    if not hmac.compare_digest(expected_mac, x_signature):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid webhook signature",
        )

    event = json.loads(raw_body)
    return {"received": True, "event_type": event.get("type")}
```

### Example 4: `/healthz`, `/readyz`, Structured Request Logging & Prometheus Preview

```python
import logging
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from starlette.types import ASGIApp, Message, Receive, Scope, Send
# Optional: uv add prometheus-fastapi-instrumentator
# from prometheus_fastapi_instrumentator import Instrumentator

logger = logging.getLogger("api.access")


class AccessLogMiddleware:
    """Pure ASGI middleware for structured request logging without BaseHTTPMiddleware overhead."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        start = time.perf_counter()
        status_code = 500

        async def send_wrapper(message: Message) -> None:
            nonlocal status_code
            if message["type"] == "http.response.start":
                status_code = message["status"]
            await send(message)

        try:
            await self.app(scope, receive, send_wrapper)
        finally:
            duration_ms = round((time.perf_counter() - start) * 1000, 2)
            logger.info(
                "http_request",
                extra={
                    "method": scope["method"],
                    "path": scope["path"],
                    "status_code": status_code,
                    "duration_ms": duration_ms,
                },
            )


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Assume app.state.db and app.state.redis are initialized here
    yield


app = FastAPI(lifespan=lifespan)
app.add_middleware(AccessLogMiddleware)
# Instrumentator().instrument(app).expose(app, endpoint="/metrics")


@app.get("/healthz", include_in_schema=False)
async def liveness_probe() -> dict[str, str]:
    """Liveness: zero external I/O. Confirms the event loop is responsive."""
    return {"status": "ok"}


@app.get("/readyz", include_in_schema=False)
async def readiness_probe(request: Request) -> dict[str, str]:
    """Readiness: verify Postgres + Redis before accepting load balancer traffic."""
    try:
        # Example checks (replace with real asyncpg/SQLAlchemy + Redis calls)
        db = getattr(request.app.state, "db", None)
        redis_client = getattr(request.app.state, "redis", None)
        if db is not None:
            await db.execute("SELECT 1")
        if redis_client is not None:
            await redis_client.ping()
    except Exception as exc:
        raise HTTPException(status_code=503, detail="Dependencies not ready") from exc
    return {"status": "ready"}
```

---

## 6. Common Beginner Mistakes

1. **Using `BackgroundTasks` for critical jobs (billing, invoices, emails that must arrive):** If your container restarts 200 ms after returning `200 OK`, the background task dies mid-flight. Use Arq, Taskiq, or Celery with Redis/RabbitMQ for durable jobs.
2. **Creating `httpx.AsyncClient()` inside every route handler:** Under load, this leaks sockets and wastes 50–150 ms per call on repeated TCP/TLS handshakes. Create one client in `lifespan` and close it on shutdown.
3. **Verifying webhook signatures on `payload.model_dump_json()` instead of `await request.body()`:** Re-serializing JSON changes key order or whitespace, causing `hmac.compare_digest` to fail on valid webhooks.
4. **Checking Postgres inside `/healthz` (liveness):** If your database blips for 5 seconds, Kubernetes will kill and restart all your API pods simultaneously, making recovery much slower. Put DB/Redis checks in `/readyz` (readiness), not `/healthz`.
5. **Retrying `POST` requests without an `Idempotency-Key`:** Retrying a timed-out `POST /charge` without idempotency double-charges your customer!

---

## 7. Real-World Usage

- **Payment & Checkout APIs:** Combining `Idempotency-Key` + Redis locks on `POST /charges`, `HMAC-SHA256` verification on incoming Stripe/Razorpay webhooks, and `Taskiq`/`Arq` workers for generating PDF receipts.
- **Microservice Gateways:** One `httpx.AsyncClient(http2=True)` in `lifespan` per app, wrapped with `tenacity` retries (with jitter) and a circuit breaker so one slow downstream service cannot take down the whole API.
- **Kubernetes Deployments:** Wiring `livenessProbe` to `/healthz`, `readinessProbe` to `/readyz`, and scraping `/metrics` with Prometheus + Grafana.

---

## 8. Quick Cheat Sheet

| Pattern | FastAPI / Python Tool | Rule of Thumb |
| :--- | :--- | :--- |
| Fast, non-critical side effect | `BackgroundTasks` | Same process; lost if pod restarts |
| Durable / heavy jobs | Arq / Taskiq / Celery | Separate worker + Redis/RabbitMQ |
| Outbound HTTP | Single `httpx.AsyncClient` in `lifespan` | Enable `http2=True`, set timeouts & limits |
| Transient failure retries | `tenacity` (`wait_exponential_jitter`) | Retry 5xx/timeouts only; add jitter |
| Cascading failure protection | Circuit breaker | Fail fast (`503`) when upstream is down |
| Safe `POST` retries | `Idempotency-Key` + Redis `SET NX` | Return cached response on replay |
| Webhook verification | `await request.body()` + `hmac.compare_digest` | Never verify re-serialized JSON |
| Kubernetes probes | `/healthz` (no I/O) vs `/readyz` (DB + Redis) | Never check DB in liveness probe |

---

## 9. Practice Exercises

1. **Payload Mismatch Guard:** Enhance Example 2 so it hashes `payload.model_dump_json()` with SHA-256, stores `body_hash` in Redis alongside the response, and returns `422` if a client reuses an `Idempotency-Key` with a different payload.
2. **Webhook Replay Protection:** Add a `X-Timestamp` header check to Example 3 that rejects webhooks older than 5 minutes (`abs(time.time() - ts) > 300`) before checking the HMAC signature.
3. **Resilient Client Test:** Write a small script using `httpx.MockTransport` (*a built-in `httpx` test helper for faking HTTP responses without a real server*) that fails twice with `503` and succeeds on the third attempt, and verify `fetch_with_retry` succeeds.

---

## 10. Mastery Checkpoint

- [ ] Can I explain why `BackgroundTasks` runs in the same process after the response and when to switch to Arq/Taskiq/Celery?
- [ ] Do I know how to manage a single `httpx.AsyncClient` with `lifespan` for connection pooling and HTTP/2?
- [ ] Can I explain exponential backoff with jitter and how a circuit breaker prevents cascading failures?
- [ ] Can I implement `Idempotency-Key` handling in FastAPI + Redis for safe `POST` retries?
- [ ] Can I verify `HMAC-SHA256` webhooks using `await request.body()` and `hmac.compare_digest`?
- [ ] Can I explain the difference between `/healthz` (liveness) and `/readyz` (readiness) and list the three pillars of observability (logs, metrics, traces)?

---

> **Next:** [Chapter 9: FastAPI Database Integration →](./ch09-fastapi-database-integration.md)
