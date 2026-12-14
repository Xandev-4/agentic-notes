# Chapter 9: Observability and Reliability

> **Navigation:** [← Chapter 8: Deployment and Infrastructure](./ch08-deployment-and-infrastructure.md) | [Phase 11 Home](./README.md) | [Chapter 10: Performance and Scaling →](./ch10-performance-and-scaling.md)

---

## 1. Introduction

Imagine flying an airplane at night with zero cockpit instruments. You have no altimeter, no airspeed indicator, no fuel gauge, and no black box. You only find out something went wrong when passengers start screaming—or when the engine stops.

Deploying a **FastAPI** service to production without observability is exactly like that. In local development, you can just `print()` to your terminal and stare at a single request. In production, thousands of concurrent requests hit multiple Uvicorn workers, talk to Postgres and Redis, enqueue Celery jobs, and call external APIs. When a user says *"checkout was slow at 2:14 PM"*, `print()` statements won't save you.

In this chapter, you'll learn how to instrument a **FastAPI** production service so you can see inside it in real time and keep it reliable:
- The **Three Pillars of Observability**: **Logs** (`structlog` JSON), **Metrics** (`prometheus-client` / `prometheus-fastapi-instrumentator` Counters, Gauges, Histograms), and **Traces** (spans, parent-child span trees).
- **Correlation IDs** (`X-Request-ID` + `contextvars` + `trace_id`) and **Distributed Tracing** (W3C `traceparent` header across FastAPI → `httpx` → Celery/Postgres).
- **OpenTelemetry for Python** and auto-instrumentation (`opentelemetry-instrumentation-fastapi`, `sqlalchemy`, `redis`, `httpx`).
- **Prometheus** (pull-based scraping `/metrics`, PromQL basics) and **Grafana** (dashboards + alerts).
- **Health Checks**: **Liveness** (`/healthz`) vs **Readiness** (`/readyz` checking Postgres + Redis).
- **Error Monitoring** (Sentry SDK + `FastApiIntegration`).
- **Reliability Engineering**: **SLIs**, **SLOs**, and **Error Budgets**.
- **Production Profiling** with `py-spy` and continuous profilers (**Grafana Pyroscope** / **Polar Signals**).

---

## 2. Prerequisites

Before diving in, make sure you are comfortable with:
- **FastAPI middleware & `Annotated[..., Depends(...)]`** ([Phase 10, Chapter 3](../phase-10-backend-frameworks/ch03-dependency-injection-middleware-and-lifecycle.md)).
- **`httpx.AsyncClient`, SQLAlchemy AsyncEngine, and `redis.asyncio`** ([Chapter 2: Caching Engineering](./ch02-caching-engineering.md)).
- **Celery background tasks** ([Chapter 3: Background Jobs with Celery and Friends](./ch03-background-jobs-with-celery-and-friends.md)).

Install the observability libraries used in this chapter with `uv`:

```bash
uv add fastapi "uvicorn[standard]" structlog prometheus-client prometheus-fastapi-instrumentator \
  sentry-sdk[fastapi] opentelemetry-api opentelemetry-sdk opentelemetry-exporter-otlp \
  opentelemetry-instrumentation-fastapi opentelemetry-instrumentation-httpx \
  opentelemetry-instrumentation-sqlalchemy opentelemetry-instrumentation-redis
```

---

## 3. Simple Point-by-Point Explanations

### 3.1 The Three Pillars of Observability (Car Dashboard Analogy)

* **Analogy:** Think of your FastAPI service as a **car** driving down the highway:
  * **Logs = The Black Box / Dashcam:** Records discrete events with rich context (*"At 14:02:11, order `ord_91` failed payment because Stripe returned 502"*). Great for debugging *why* a specific event happened, terrible for counting how fast you've been going over the last hour.
  * **Metrics = The Speedometer & Fuel Gauge:** Lightweight numbers measured over time (*"Current RPM = 3,200; Requests/sec = 450; 99th-percentile latency = 180 ms"*). Cheap to store and alert on, but they don't tell you *which* user had a slow request.
  * **Traces = The GPS Route History:** Follows a *single* journey from start to finish across every turn (*"Request entered FastAPI → spent 4 ms in Redis → spent 35 ms in Postgres → spent 120 ms calling `httpx` Billing API"*). Shows you *where* time was spent across services.
* **Exact Definition:** **Observability** is how well you can understand a system's internal state solely from its external outputs (**logs**, **metrics**, and **traces**). Together, metrics tell you *something is wrong*, traces tell you *where* it is slow or failing, and logs tell you *why* it failed.

### 3.2 Structured Logging (`structlog` JSON)

* **Analogy:** Plain-text logs (`print("User 42 bought item 9")`) are like **handwritten sticky notes**—a human can read one, but a computer cannot easily search 10 million of them. **Structured JSON logs** are like **spreadsheet rows** (`{"event": "purchase_completed", "user_id": 42, "item_id": 9}`): every log collector (Datadog, Loki, Elasticsearch) can filter and aggregate them instantly.
* **Exact Definition:** **Structured logging** emits log records as machine-parseable key-value objects (typically JSON) rather than free-form strings, using libraries like `structlog` in Python.

### 3.3 Metrics: Counters, Gauges, and Histograms

* **Analogy:**
  * **Counter = Car Odometer:** Only ever goes **up** (or resets to 0 on restart). Examples: total HTTP requests served, total failed logins.
  * **Gauge = Speedometer / Fuel Gauge:** Can go **up and down** to reflect a current snapshot. Examples: active WebSocket connections, current DB pool connections in use, CPU temperature.
  * **Histogram = Lap Time Buckets:** Groups measurements into predefined buckets (e.g., `< 10 ms`, `< 50 ms`, `< 200 ms`, `< 1 s`) so you can compute percentiles like `p95` and `p99` accurately across thousands of servers.
* **Exact Definition:** In Prometheus (`prometheus-client`), a **Counter** is a monotonically increasing cumulative metric, a **Gauge** represents an instantaneous numerical value, and a **Histogram** samples observations (usually request durations or response sizes) into configurable `le` ("less than or equal") buckets.

### 3.4 Traces, Spans & Parent-Child Span Trees

* **Analogy:** A **trace** is a **family vacation itinerary** (`trace_id`), and each **span** is one **activity** on that trip (*"Flight to Tokyo"*, *"Taxi to Hotel"*, *"Check-in"*). Some activities happen inside others (*"Airport Security"* is a **child span** inside *"Flight to Tokyo"*).
* **Exact Definition:** A **Trace** represents the end-to-end execution of a single request across one or more services, identified by a `trace_id`. A **Span** is a named, timed operation (`span_id`, `start_time`, `end_time`, attributes) that optionally points to a `parent_span_id`, forming a **parent-child span tree**.

### 3.5 Correlation IDs (`X-Request-ID`, `contextvars`, `trace_id`)

* **Analogy:** When you drop off dry cleaning, they pin a **claim ticket number** (`X-Request-ID`) to your jacket. Even if your jacket moves from the front counter to the washer to the steamer, every worker writes that same ticket number on their clipboard.
* **Exact Definition:** A **Correlation ID** (commonly `X-Request-ID`) is a unique identifier attached to an incoming request at the edge and propagated through Python's `contextvars` (async-safe per-request storage) so every log line—and ideally the OpenTelemetry `trace_id`—shares the same ID.

### 3.6 Distributed Tracing & W3C `traceparent`

* **Analogy:** A relay race where each runner hands off a **baton** containing the team ID and the previous runner's number. Without the baton, the next runner starts a brand-new race, and nobody knows the two runs belonged to the same team.
* **Exact Definition:** **Distributed tracing** propagates trace context across network boundaries (FastAPI → `httpx` → downstream microservice, or FastAPI → Celery task headers) using the standardized **W3C Trace Context** HTTP header `traceparent`.

> **Deep Dive (Optional / Skim for Now): Anatomy of the W3C `traceparent` Header**
> A `traceparent` header looks like:
> `traceparent: 00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01`
> It has 4 hyphen-separated fields:
> 1. `00`: Version (hex, currently `00`).
> 2. `4bf92f3577b34da6a3ce929d0e0e4736`: 16-byte (32-hex-char) **Trace ID** — identical across the entire distributed journey.
> 3. `00f067aa0ba902b7`: 8-byte (16-hex-char) **Parent Span ID** — the caller's span ID, so the receiver knows who called it.
> 4. `01`: **Trace Flags** (`01` = sampled/recorded, `00` = not sampled).

### 3.7 OpenTelemetry & Auto-Instrumentation

* **Analogy:** Instead of buying a proprietary speedometer that only works with one brand of car, **OpenTelemetry (OTel)** is a **universal OBD-II port**: one standard cable and protocol that exports traces, metrics, and logs to Jaeger, Grafana Tempo, Datadog, or Honeycomb without rewriting your app code.
* **Exact Definition:** **OpenTelemetry** is a vendor-neutral **CNCF** (*Cloud Native Computing Foundation*) observability framework. Its Python **auto-instrumentation** packages (`opentelemetry-instrumentation-fastapi`, `sqlalchemy`, `redis`, `httpx`) monkey-patch or hook into frameworks at startup so spans and `traceparent` headers are created and propagated automatically.

### 3.8 Prometheus & Grafana

* **Analogy:** **Prometheus** is a **security guard walking the halls every 15 seconds** with a clipboard, knocking on each FastAPI server's `/metrics` door to write down its numbers (**pull-based scraping**). **Grafana** is the **control room wall of TV monitors** that queries Prometheus using **PromQL** and sounds an alarm (Slack/PagerDuty) if a chart crosses a danger threshold.
* **Exact Definition:** **Prometheus** is a time-series database that periodically **scrapes** HTTP `/metrics` endpoints and evaluates **PromQL** queries (e.g., `rate(http_requests_total[5m])`). **Grafana** visualizes Prometheus metrics, Loki logs, and Tempo traces on dashboards and dispatches **alerts**.

### 3.9 Health Checks: Liveness (`/healthz`) vs Readiness (`/readyz`)

* **Analogy:**
  * **Liveness (`/healthz`) = "Are you awake?"** If a chef has fainted on the kitchen floor, restart the chef (kill and restart the container).
  * **Readiness (`/readyz`) = "Are you ready to take orders?"** If the chef is awake, *but* the stove is broken (Postgres or Redis is unreachable), don't kill the chef—just stop sending new customers to that station until the stove is back!
* **Exact Definition:** A **Liveness probe** (`/healthz`) verifies the FastAPI process and event loop are alive and not deadlocked (fast, zero external dependencies). A **Readiness probe** (`/readyz`) checks critical downstream dependencies (Postgres `SELECT 1`, Redis `PING`) and returns `503 Service Unavailable` if the instance should be temporarily removed from the load balancer pool.

### 3.10 Error Monitoring (Sentry SDK)

* **Analogy:** While Prometheus counts *"12 errors happened"*, **Sentry** is a **crime-scene photographer**: the instant an unhandled exception happens in FastAPI, Sentry captures the exact stack trace, local variables, HTTP URL, user ID, and recent **breadcrumbs** (*the trail of recent events leading up to the crash*), groups identical crashes together, and pings your team.
* **Exact Definition:** **Sentry** (`sentry-sdk[fastapi]`) hooks into FastAPI/Starlette via `FastApiIntegration` to capture unhandled exceptions, attach request context and release versions, and deduplicate stack traces into actionable issues.

### 3.11 SLIs, SLOs, and Error Budgets

* **Analogy:**
  * **SLI (Indicator) = The thermometer reading:** *"99.95% of `/checkout` requests returned non-5xx responses in under 300 ms this month."*
  * **SLO (Objective) = The target grade:** *"We promise at least 99.9% of `/checkout` requests succeed under 300 ms over a rolling 30-day window."*
  * **Error Budget = Your allowance of mistakes:** If your SLO is 99.9%, you are allowed `0.1%` bad requests (`~43 minutes` of downtime or `1,000` failed requests out of `1,000,000`). If you still have budget left, ship features fast! If the budget is spent, **freeze risky deploys** and focus on reliability.
* **Exact Definition:** An **SLI** is a quantitative measure of service behavior (availability, latency). An **SLO** is the target reliability threshold for an SLI over a time window. An **Error Budget** (`100% - SLO`) quantifies acceptable unreliability to balance feature velocity against stability.

> **Deep Dive (Optional / Skim for Now): Error Budget Math & Burn Rate Alerts**
> Suppose you serve `10,000,000` requests/month with a **99.9% availability SLO**:
> - Error budget = `0.1% × 10,000,000 = 10,000` failed requests per 30 days.
> - Instead of alerting only when all 10,000 are gone, **SRE** (*Site Reliability Engineering*) teams use **burn-rate alerts**: if you burn **2% of your monthly budget in 1 hour** (a `14.4×` burn rate), you'll exhaust the entire month's budget in ~2 days—page the on-call engineer immediately!

### 3.12 Production Profiling (`py-spy` & Continuous Profilers)

* **Analogy:** A trace says *"This FastAPI endpoint took 800 ms of pure Python CPU time"*, but it doesn't tell you *which line* inside your function was spinning. **`py-spy`** is an **X-ray machine** you can point at a live running Python process *without restarting it or slowing it down* to see a **flame graph** of every function eating CPU. **Continuous profilers** (Grafana Pyroscope, Polar Signals) take those X-rays 24/7 with <1% overhead.
* **Exact Definition:** **`py-spy`** is a sampling profiler for Python written in Rust that reads a running Python process's memory externally (via `process_vm_readv` / `ptrace` — *Linux OS memory-reading and debugging syscalls*) with near-zero overhead to generate flame graphs. **Continuous profiling** tools (Pyroscope, Polar Signals) stream these samples continuously to correlate CPU/memory spikes with deployments.

---

## 4. How It Works Under the Hood

Let's see how the **Three Pillars** and **OpenTelemetry Trace Propagation** connect inside a real FastAPI request lifecycle.

### Architecture 1: The Three Pillars Working Together

```mermaid
flowchart LR
    U["Client Request"] --> F["FastAPI App"]
    F -->|"1. Emits JSON + trace_id"| L["Logs (structlog -> Loki)"]
    F -->|"2. Updates Counter/Histogram"| M["Metrics (/metrics -> Prometheus -> Grafana)"]
    F -->|"3. Exports Spans (OTLP)"| T["Traces (OTel -> Tempo/Jaeger)"]
    F -->|"4. Captures Exceptions"| S["Errors (Sentry SDK)"]
```

### Architecture 2: Distributed Trace Propagation Across FastAPI → `httpx` → Postgres & Celery

```mermaid
sequenceDiagram
    participant C as "Client"
    participant A as "FastAPI API (Span A)"
    participant P as "Postgres (Span B)"
    participant H as "Billing Service via httpx (Span C)"
    participant W as "Celery Worker (Span D)"

    C->>A: "POST /orders (X-Request-ID)"
    Note over A: "OTel creates trace_id + Span A"
    A->>P: "INSERT INTO orders (SQLAlchemy OTel)"
    P-->>A: "Row created (Span B ends)"
    A->>H: "POST /charge with traceparent header"
    H-->>A: "200 OK (Span C ends)"
    A->>W: "enqueue email task (injects traceparent)"
    A-->>C: "201 Created (X-Request-ID)"
    W->>W: "Extracts traceparent -> Span D under same trace_id"
```

Notice the magic: because `trace_id` is stored in Python's `contextvars` and injected into `structlog`, `httpx` headers, and Celery task headers, clicking **one** slow trace in Grafana Tempo lets you immediately jump to the exact `structlog` JSON logs for that request across both FastAPI and Celery!

---

## 5. Step-by-Step Code Examples

### 5.1 Structured JSON Logging + Correlation IDs (`structlog` + `contextvars`)

Here is a production-ready `structlog` setup for FastAPI that binds `request_id` (from `X-Request-ID` or a generated UUID) and `trace_id` (from OpenTelemetry if active) to every log line automatically.

```python
import logging
import uuid
from contextvars import ContextVar

import structlog
from fastapi import FastAPI, Request, Response
from opentelemetry import trace

request_id_ctx: ContextVar[str] = ContextVar("request_id", default="")


def add_correlation_context(
    logger: logging.Logger,
    method_name: str,
    event_dict: dict,
) -> dict:
    """Attach request_id and OpenTelemetry trace_id to every log record."""
    if req_id := request_id_ctx.get():
        event_dict["request_id"] = req_id

    span = trace.get_current_span()
    span_ctx = span.get_span_context()
    if span_ctx and span_ctx.is_valid:
        event_dict["trace_id"] = format(span_ctx.trace_id, "032x")
        event_dict["span_id"] = format(span_ctx.span_id, "016x")
    return event_dict


def configure_logging() -> None:
    """Configure structlog to emit single-line JSON logs for production."""
    structlog.configure(
        processors=[
            structlog.contextvars.merge_contextvars,
            structlog.processors.add_log_level,
            structlog.processors.TimeStamper(fmt="iso", utc=True),
            add_correlation_context,
            structlog.processors.StackInfoRenderer(),
            structlog.processors.format_exc_info,
            structlog.processors.JSONRenderer(),
        ],
        wrapper_class=structlog.make_filtering_bound_logger(logging.INFO),
        logger_factory=structlog.PrintLoggerFactory(),
        cache_logger_on_first_use=True,
    )


configure_logging()
log = structlog.get_logger()
app = FastAPI()


@app.middleware("http")
async def correlation_id_middleware(request: Request, call_next) -> Response:
    """Read or generate X-Request-ID and expose it in contextvars and response."""
    req_id = request.headers.get("X-Request-ID") or str(uuid.uuid4())
    token = request_id_ctx.set(req_id)
    try:
        response: Response = await call_next(request)
        response.headers["X-Request-ID"] = req_id
        return response
    finally:
        request_id_ctx.reset(token)


@app.get("/orders/{order_id}")
async def get_order(order_id: str) -> dict[str, str]:
    log.info("fetching_order", order_id=order_id)
    return {"order_id": order_id, "status": "paid"}
```

### 5.2 Prometheus Metrics in FastAPI (Counters, Gauges, Histograms + Instrumentator)

You get automatic HTTP request metrics with `prometheus-fastapi-instrumentator`, plus you can define custom business **Counters**, **Gauges**, and **Histograms** using `prometheus-client`.

```python
import time
from fastapi import FastAPI
from prometheus_client import Counter, Gauge, Histogram
from prometheus_fastapi_instrumentator import Instrumentator

app = FastAPI()

# 1. Auto-instrument all FastAPI routes and expose /metrics
Instrumentator(
    should_group_status_codes=True,
    excluded_handlers=["/metrics", "/healthz", "/readyz"],
).instrument(app).expose(app, endpoint="/metrics", include_in_schema=False)

# 2. Custom business metrics
ORDERS_CREATED = Counter(
    "orders_created_total",
    "Total number of orders created",
    labelnames=["payment_method"],
)
ACTIVE_CHECKOUTS = Gauge(
    "active_checkouts_in_progress",
    "Number of checkouts currently executing",
)
PAYMENT_GATEWAY_LATENCY = Histogram(
    "payment_gateway_duration_seconds",
    "Time spent waiting on the external payment gateway",
    buckets=[0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0],
)


@app.post("/checkout")
async def checkout(payment_method: str = "card") -> dict[str, str]:
    ACTIVE_CHECKOUTS.inc()
    start = time.perf_counter()
    try:
        # Simulate external payment call
        ORDERS_CREATED.labels(payment_method=payment_method).inc()
        return {"status": "ok"}
    finally:
        PAYMENT_GATEWAY_LATENCY.observe(time.perf_counter() - start)
        ACTIVE_CHECKOUTS.dec()
```

### 5.3 OpenTelemetry Auto-Instrumentation (FastAPI + `httpx` + SQLAlchemy + Redis)

Here is how you wire OpenTelemetry once at app startup so FastAPI, `httpx`, SQLAlchemy, and Redis all emit parent-child spans automatically and propagate `traceparent` headers.

```python
from contextlib import asynccontextmanager

from fastapi import FastAPI
import httpx
from opentelemetry import trace
from opentelemetry.exporter.otlp.proto.grpc.trace_exporter import OTLPSpanExporter
from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor
from opentelemetry.instrumentation.httpx import HTTPXClientInstrumentor
from opentelemetry.instrumentation.redis import RedisInstrumentor
from opentelemetry.instrumentation.sqlalchemy import SQLAlchemyInstrumentor
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor
from sqlalchemy.ext.asyncio import create_async_engine

engine = create_async_engine("postgresql+asyncpg://user:pass@localhost:5432/app")


def setup_opentelemetry(app: FastAPI) -> None:
    """Configure OTLP trace export and auto-instrument FastAPI stack."""
    resource = Resource.create({"service.name": "orders-api", "deployment.environment": "prod"})
    provider = TracerProvider(resource=resource)
    otlp_exporter = OTLPSpanExporter(endpoint="http://otel-collector:4317", insecure=True)
    provider.add_span_processor(BatchSpanProcessor(otlp_exporter))
    trace.set_tracer_provider(provider)

    # Auto-instrument frameworks and clients
    FastAPIInstrumentor.instrument_app(app, excluded_urls="healthz,readyz,metrics")
    HTTPXClientInstrumentor().instrument()
    RedisInstrumentor().instrument()
    # OTel's SQLAlchemy instrumentor hooks the underlying sync Engine wrapped by AsyncEngine
    SQLAlchemyInstrumentor().instrument(engine=engine.sync_engine)


@asynccontextmanager
async def lifespan(app: FastAPI):
    yield
    # Flush the final BatchSpanProcessor batch on SIGTERM so tail spans aren't dropped
    trace.get_tracer_provider().shutdown()


app = FastAPI(lifespan=lifespan)
setup_opentelemetry(app)
tracer = trace.get_tracer(__name__)


@app.get("/users/{user_id}/summary")
async def user_summary(user_id: int) -> dict[str, int | str]:
    # Custom child span for a specific business step
    with tracer.start_as_current_span("build_user_summary") as span:
        span.set_attribute("user.id", user_id)
        async with httpx.AsyncClient(timeout=2.0) as client:
            # OTel automatically injects the W3C `traceparent` header here!
            resp = await client.get(f"http://billing-service:8001/accounts/{user_id}")
        return {"user_id": user_id, "billing_status": resp.status_code}
```

### 5.4 Liveness (`/healthz`) vs Readiness (`/readyz`) in FastAPI

Liveness must be instant and dependency-free. Readiness verifies Postgres (`SELECT 1`) and Redis (`PING`) with tight timeouts so a hung database doesn't hang the probe itself.

```python
import asyncio
from typing import Annotated

from fastapi import Depends, FastAPI, Response, status
from redis.asyncio import Redis
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

app = FastAPI()


async def get_db() -> AsyncSession:
    raise NotImplementedError("Wire your AsyncSession dependency here")


async def get_redis() -> Redis:
    raise NotImplementedError("Wire your Redis dependency here")


@app.get("/healthz", status_code=status.HTTP_200_OK)
async def liveness() -> dict[str, str]:
    """Liveness probe: confirms the FastAPI event loop is responsive."""
    return {"status": "alive"}


@app.get("/readyz")
async def readiness(
    response: Response,
    db: Annotated[AsyncSession, Depends(get_db)],
    redis: Annotated[Redis, Depends(get_redis)],
) -> dict[str, str]:
    """Readiness probe: confirms Postgres and Redis are reachable."""
    checks = {"postgres": "ok", "redis": "ok"}
    is_ready = True

    try:
        await asyncio.wait_for(db.execute(text("SELECT 1")), timeout=1.5)
    except Exception:
        checks["postgres"] = "error"
        is_ready = False

    try:
        await asyncio.wait_for(redis.ping(), timeout=1.5)
    except Exception:
        checks["redis"] = "error"
        is_ready = False

    if not is_ready:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return checks
```

### 5.5 Error Monitoring with Sentry SDK (`FastApiIntegration`)

Initialize `sentry_sdk.init(...)` **before** creating your `FastAPI()` app so it captures startup and route errors cleanly.

```python
import sentry_sdk
from fastapi import FastAPI
from sentry_sdk.integrations.fastapi import FastApiIntegration
from sentry_sdk.integrations.starlette import StarletteIntegration

sentry_sdk.init(
    dsn="https://examplePublicKey@o0.ingest.sentry.io/0",
    environment="production",
    release="orders-api@1.4.2",
    traces_sample_rate=0.1,  # Sample 10% of transactions for Sentry performance
    integrations=[
        StarletteIntegration(transaction_style="endpoint"),
        FastApiIntegration(transaction_style="endpoint"),
    ],
)

app = FastAPI()


@app.get("/boom")
async def trigger_error() -> None:
    # Unhandled exceptions are captured by Sentry with full request context
    raise RuntimeError("Unexpected payment state")
```

### 5.6 Prometheus Scrape Config, PromQL Basics & Production Profiling (`py-spy`)

**Prometheus `prometheus.yml` (pull-based scraping):**

```yaml
global:
  scrape_interval: 15s

scrape_configs:
  - job_name: "fastapi-orders"
    metrics_path: "/metrics"
    static_configs:
      - targets: ["orders-api:8000"]
```

**Essential PromQL queries for Grafana dashboards & alerts:**
- **Requests per second (RPS):**
  `sum(rate(http_requests_total[5m]))`
- **5xx error rate (%):**
  `sum(rate(http_requests_total{status=~"5.."}[5m])) / sum(rate(http_requests_total[5m])) * 100`
- **p95 request latency (seconds):**
  `histogram_quantile(0.95, sum(rate(http_request_duration_seconds_bucket[5m])) by (le))`

**Production profiling with `py-spy` (no restart required):**

```bash
# 1. Live top-like view of CPU-hot Python functions in Uvicorn PID 1234
py-spy top --pid 1234

# 2. Record a 30-second SVG flame graph (safe in production, <1% overhead)
py-spy record -o profile.svg --pid 1234 --duration 30
```

For **24/7 continuous profiling**, run **Grafana Pyroscope** (`pyroscope-io` Python SDK) or **Polar Signals** (**eBPF**-based Parca agent — *extended Berkeley Packet Filter for safe, low-overhead kernel-level profiling*) so you can compare yesterday's flame graph against today's after a deploy.

---

## 6. Common Beginner Mistakes

1. **Checking Postgres/Redis inside `/healthz` (Liveness):** If Postgres restarts for 10 seconds, Kubernetes fails `/healthz` on *every* FastAPI pod and restarts your whole fleet in a death spiral. Put dependency checks in `/readyz` only!
2. **High-cardinality labels in Prometheus:** Never put `user_id`, `order_id`, or `request_id` as a Prometheus metric label (`ORDERS.labels(user_id=...)`). Each unique value creates a new time series and will crash Prometheus with Out-Of-Memory. Put high-cardinality IDs in **logs** and **traces**, not metrics.
3. **Logging with `print()` or multi-line strings:** Multi-line tracebacks printed to stdout get split into separate broken lines by Docker/Kubernetes log drivers. Always use `structlog` JSON logging (`format_exc_info`).
4. **Forgetting to reset `ContextVar`:** Setting `request_id_ctx.set(...)` without a `try...finally: request_id_ctx.reset(token)` can leak a previous user's `request_id` into background tasks or subsequent code.
5. **100% trace sampling at high traffic:** Tracing every single request at 5,000 RPS generates huge storage bills. Use head-based sampling (e.g., 5–10%) or tail-based sampling (keep 100% of errors and slow requests, 5% of fast `200 OK`s).

---

## 7. Real-World Usage

In a real production FastAPI deployment (Kubernetes + Grafana Stack or Datadog):
- **Startup:** `sentry_sdk.init()` + `setup_opentelemetry(app)` + `Instrumentator().instrument(app).expose(app)` run before traffic arrives.
- **Traffic Routing:** Kubernetes sends `/healthz` every 10s (restarts pod if it hangs) and `/readyz` every 5s (removes pod from Service LoadBalancer if Postgres/Redis drops).
- **Incident Response:** Grafana fires a PagerDuty/Slack alert because `p95` latency crossed your **SLO** (`> 300 ms`). You open Grafana Tempo, grab a slow `trace_id`, see `Span B (Postgres)` took 900 ms, and filter Loki logs by `trace_id` to see the exact query parameters.

---

## 8. Quick Cheat Sheet

| Tool / Concept | Role | FastAPI Integration |
| :--- | :--- | :--- |
| **`structlog`** | JSON structured logs | `add_correlation_context` + `JSONRenderer()` |
| **`ContextVar`** | Async-safe per-request state | Store `X-Request-ID` in HTTP middleware |
| **`prometheus-fastapi-instrumentator`** | Auto HTTP metrics `/metrics` | `Instrumentator().instrument(app).expose(app)` |
| **Counter / Gauge / Histogram** | Up-only / Snapshot / Buckets | `prometheus_client` custom business metrics |
| **OpenTelemetry (`OTel`)** | Vendor-neutral tracing | `FastAPIInstrumentor`, `HTTPXClientInstrumentor`, `SQLAlchemyInstrumentor`, `RedisInstrumentor` |
| **W3C `traceparent`** | Cross-service trace header | Auto-injected by OTel `httpx` / Celery instrumentation |
| **`/healthz` vs `/readyz`** | Liveness vs Readiness | `/healthz` returns 200; `/readyz` checks Postgres + Redis |
| **Sentry** | Unhandled exception grouping | `sentry_sdk.init(integrations=[FastApiIntegration()])` |
| **SLI / SLO / Error Budget** | Reliability targets | `Error Budget = 100% - SLO` |
| **`py-spy` / Pyroscope** | Live & continuous profiling | `py-spy record -o profile.svg --pid <PID>` |

---

## 9. Practice Exercises

1. **Correlation ID Middleware:** Add `correlation_id_middleware` to a FastAPI app with two endpoints, call `/orders/123` with `curl -H "X-Request-ID: demo-999"`, and verify both the JSON log line and the HTTP response header contain `demo-999`.
2. **Custom Histogram + PromQL:** Add a `Histogram` metric to a FastAPI route, hit it 20 times with varying `asyncio.sleep()` durations, scrape `/metrics` with `curl`, and locate the `_bucket{le=...}`, `_sum`, and `_count` lines.
3. **Readiness Failure Simulation:** Wire `/readyz` to a local Redis instance, stop Redis, and verify `/readyz` returns `503 Service Unavailable` while `/healthz` still returns `200 OK`.
4. **Flame Graph Capture:** Run a FastAPI endpoint that intentionally does a CPU-heavy loop (`sum(i*i for i in range(5_000_000))`), attach `py-spy record -o flame.svg --pid <uvicorn_pid> --duration 15` while curling it, and inspect the SVG in your browser.

---

## 10. Mastery Checkpoint

Before moving on, make sure you can answer:
- [ ] What is the difference between a **log**, a **metric**, and a **trace**, and when do you reach for each during an outage?
- [ ] Why should you **never** put `user_id` as a label on a Prometheus `Counter`?
- [ ] How does the W3C `traceparent` header connect a FastAPI request to a downstream `httpx` call or Celery worker?
- [ ] Why must `/healthz` (liveness) **not** check Postgres or Redis, whereas `/readyz` (readiness) **must**?
- [ ] If your API has a **99.9% availability SLO**, what is your **error budget** and what should your team do when it hits zero?

---

> **Next:** [Chapter 10: Performance and Scaling →](./ch10-performance-and-scaling.md)
