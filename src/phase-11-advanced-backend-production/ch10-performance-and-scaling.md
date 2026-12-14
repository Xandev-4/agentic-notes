# Chapter 10: Performance and Scaling

> **Navigation:** [← Chapter 9: Observability and Reliability](./ch09-observability-and-reliability.md) | [Phase 11 Home](./README.md) | [Capstone Project →](./capstone-project.md)

---

## 1. Introduction

Your FastAPI app works great for 5 users on your laptop. Then you launch on Hacker News or run a flash sale, and suddenly:
- Response times jump from `25 ms` to `8,000 ms`.
- Postgres throws `QueuePool limit of size 5 overflow 10 reached`.
- One accidentally synchronous `time.sleep()` or `requests.get()` freezes *every* user on the entire Uvicorn worker!

Scaling is not about guessing *"maybe we should buy a bigger server?"* It is a scientific loop: **measure** with load tests, **profile** to find the exact bottleneck (CPU, DB, external API, or blocked event loop), **fix** the root cause, and **protect** your service with connection pools, concurrency limits, and backpressure.

In this chapter, you'll learn how to make **FastAPI** fast and resilient under heavy load:
- **Latency (`p50`/`p95`/`p99`)** vs **Throughput (RPS)** and **Event Loop Lag** (`asyncio` drift).
- **Profiling** (`py-spy`, `pyinstrument`, `cProfile`) and **Load Testing** (**Locust** in Python, **k6** in JS).
- **Sync (`def`) vs Async (`async def`)** throughput trade-offs in FastAPI and **`anyio` threadpool (40 tokens)**.
- **Concurrency Limits** (`uvicorn --limit-concurrency`, DB pool size) and **Connection Pooling** (`AsyncEngine` `pool_size` + `max_overflow` + **PgBouncer**).
- **Bottleneck Identification** (CPU vs DB vs External API vs Event Loop blocking) and **Database Optimization** (`EXPLAIN (ANALYZE, BUFFERS)`, N+1 fixes, read replicas).
- **Scaling & Load Balancing**: Vertical vs Horizontal scaling, Round Robin vs Least Connections + Health Checks, and **Worker Counts vs the GIL** (`uvicorn --workers N`).
- **Backpressure**: bounded queues and `429` / `503` load shedding.

---

## 2. Prerequisites

Before diving in, make sure you are comfortable with:
- **FastAPI `async def` vs `def` endpoints and `asyncio` event loop** ([Phase 4](../phase-04-concurrency-parallelism-asyncio/README.md)).
- **SQLAlchemy `AsyncEngine` & `AsyncSession`** ([Phase 10, Chapter 9](../phase-10-backend-frameworks/ch09-fastapi-database-integration.md)).
- **Prometheus metrics & `py-spy` basics** ([Chapter 9: Observability and Reliability](./ch09-observability-and-reliability.md)).

Install the profiling and Python load-testing tools with `uv`:

```bash
uv add fastapi "uvicorn[standard]" sqlalchemy[asyncio] asyncpg pyinstrument
uv add --dev locust py-spy
```

*(For **k6**, install the standalone binary from `grafana/k6` via `brew install k6` or `apt install k6`.)*

---

## 3. Simple Point-by-Point Explanations

### 3.1 Latency (Mean vs Tail `p95`/`p99`) & Throughput (RPS)

* **Analogy:** Imagine a **highway toll plaza**:
  * **Latency** is how long *one* car takes to pay and pass through the booth.
  * **Mean (average) latency** lies! If 99 cars take `10 ms` and 1 VIP truck gets stuck for `10,000 ms`, the average is `~110 ms`, hiding the disaster.
  * **Tail latency (`p95`, `p99`)** tells the truth: **`p95 = 120 ms`** means 95% of requests finished in `120 ms` or less, while the slowest 5% took longer. **`p99`** is the slowest 1%—usually your most active users making complex requests!
  * **Throughput (RPS = Requests Per Second)** is how many total cars cross the toll plaza every second.
* **Exact Definition:** **Latency** is the elapsed time for a single request (`p50` = median, `p95` = 95th percentile, `p99` = 99th percentile). **Throughput** is the rate of completed requests per unit time (RPS).

### 3.2 Event Loop Lag in FastAPI (`asyncio`)

* **Analogy:** The `asyncio` event loop is a **single waiter** serving 100 tables by moving rapidly between them whenever someone raises a hand. If Table 4 asks the waiter to chop onions for 500 ms (a blocking CPU loop or `time.sleep(0.5)`), **every other table waits 500 ms** before the waiter even notices their raised hands.
* **Exact Definition:** **Event loop lag (drift)** is the delay between when an `asyncio` callback/timer is scheduled to run (e.g., `await asyncio.sleep(0.1)`) and when it actually resumes. Any lag above ~10–20 ms means synchronous or CPU-heavy code is blocking the event loop.

### 3.3 Sync (`def`) vs Async (`async def`) in FastAPI & `anyio` Threadpool

* **Analogy:**
  * `async def` routes run directly on the **single fast waiter** (the event loop)—zero thread-switching overhead, ideal for `await httpx`, `await db.execute()`, and `await redis.get()`.
  * Plain `def` routes are handed off to a **pool of 40 back-kitchen helpers** (`anyio` worker threads) so they don't freeze the main waiter. Once all 40 helpers are busy, the 41st `def` request waits in line!
* **Exact Definition:** FastAPI runs `async def` endpoints directly on the `asyncio` event loop and dispatches synchronous `def` endpoints to `anyio`'s default threadpool (40 threads).

> **Deep Dive (Optional / Skim for Now): The `anyio` 40-Token Threadpool Limit**
> By default, Starlette/FastAPI uses `anyio.to_thread.current_default_thread_limiter()`, which starts with **`total_tokens = 40`**.
> - If you write `def my_route():` and call a slow synchronous DB driver or `requests.get()` taking 1 second, **40 concurrent users saturate the entire threadpool** (max 40 RPS!), even if CPU is at 5%.
> - **Rule of thumb:** Use `async def` + async drivers (`asyncpg`, `httpx.AsyncClient`, `redis.asyncio`) for I/O. If you *must* wrap a blocking library in `def`, tune the limiter at startup—or better yet, offload heavy work to Celery.

### 3.4 Profiling (`py-spy`, `pyinstrument`, `cProfile`)

* **Analogy:**
  * **`cProfile`** is a **stopwatch on every single function call**—super detailed (counts every call), but adds noticeable overhead.
  * **`pyinstrument`** is a **statistical call-stack recorder**—only samples every 1 ms, hides noise, and prints a clean color-coded tree showing *where wall-clock time actually went* (great in dev/middleware).
  * **`py-spy`** is a **non-invasive X-ray**—attaches to a live production PID with near-zero overhead and builds an SVG flame graph.
* **Exact Definition:** **Profiling** measures CPU time, wall-clock time, or memory per function to pinpoint hot code paths. Deterministic profilers (`cProfile`) instrument every call; sampling profilers (`pyinstrument`, `py-spy`) inspect stack frames periodically.

### 3.5 Load Testing (Locust & k6)

* **Analogy:** Before opening a new bridge, engineers drive 100 heavy trucks across it and measure how much it bends. **Locust** (written in Python) and **k6** (written in Go, scripted in JS) simulate thousands of virtual users hammering your FastAPI endpoints and report `p50`, `p95`, `p99`, error rates, and RPS.
* **Exact Definition:** **Load testing** applies synthetic concurrent traffic to an API to measure throughput, tail latency, and failure thresholds before real users hit them.

### 3.6 Connection Pooling (`AsyncEngine` + PgBouncer)

* **Analogy:** Opening a brand-new TCP + TLS + Postgres authentication handshake takes ~20–50 ms—like **building a new road for every single car**. A **connection pool** keeps a set of already-open roads ready to reuse. **PgBouncer** sits in front of Postgres like a **valet parking hub** so 20 FastAPI pods don't open 1,000 idle connections to Postgres.
* **Exact Definition:** SQLAlchemy's `AsyncEngine` maintains an in-process pool (`pool_size` persistent connections + `max_overflow` temporary burst connections). **PgBouncer** is a lightweight external connection pooler (typically in `transaction` pooling mode) that multiplexes thousands of app connections onto a small number of Postgres backend processes.

### 3.7 Horizontal vs Vertical Scaling & Load Balancing

* **Analogy:** Back to our **highway toll plaza**:
  * **Vertical scaling (scale up):** Replace the human toll collector with a **faster robot** (bigger CPU/RAM machine). Simple, no code changes, but eventually hits a hardware ceiling.
  * **Horizontal scaling (scale out):** Open **more toll lanes** (run 10 FastAPI containers behind a Load Balancer). Virtually unlimited scale, provided your FastAPI app is **stateless** (sessions/state live in Postgres/Redis, not in Python memory).
  * **Load Balancing Strategies:**
    * **Round Robin:** Send car 1 → Lane A, car 2 → Lane B, car 3 → Lane C. Fair when all requests cost the same.
    * **Least Connections:** Send the next car to whichever lane currently has the *fewest* cars waiting. Much better when some FastAPI requests take 10 ms and others take 2 seconds!
    * **Health Checks:** Automatically close a lane (`/readyz` returns `503`) so cars aren't sent into a broken booth.

### 3.8 Choosing Worker Counts & the Effect of the GIL

* **Analogy:** Python's **GIL (Global Interpreter Lock)** means **one Python process can only execute Python bytecode on one CPU core at a time**—like a kitchen where only one chef can hold the knife at once, no matter how many stoves you have. To use an 8-core server for CPU work, you run **8 separate Uvicorn worker processes** (`--workers 8`), each with its own event loop and its own GIL.
* **Exact Definition:** Because of the CPython GIL, a single `uvicorn` process is bound to 1 CPU core for Python execution. On a bare-metal/VM server, set `--workers` roughly equal to **CPU cores** (`nproc`). Inside **Kubernetes**, prefer **`--workers 1` per pod** and let Kubernetes horizontally scale the number of pods!

### 3.9 Bottleneck Identification & Database Optimization

* **Analogy:** A chain is only as fast as its weakest link. Making your Python JSON serializer 2× faster won't help if Postgres is doing a full table scan on 5 million rows!
  * **CPU-bound:** `py-spy` shows 95% time in Python functions (e.g., Pydantic validation, `bcrypt`, image/PDF processing). Fix: cache, offload to Celery, use Rust-backed libs (`orjson`, `pydantic` v2), or add workers.
  * **DB-bound:** Slow spans in Postgres. Fix: run `EXPLAIN (ANALYZE, BUFFERS)`, add missing indexes, fix **N+1 queries** (`selectinload` / `joinedload`), and route heavy `SELECT`s to **read replicas**.
  * **External API-bound:** Slow spans in `httpx` (Stripe, OpenAI). Fix: reuse a single `httpx.AsyncClient` connection pool, set strict timeouts, cache responses, or move to background jobs.
  * **Event loop-bound:** High event loop lag, low CPU. Fix: hunt down blocking sync calls inside `async def` routes!

### 3.10 Backpressure (Bounded Queues & `429` / `503` Load Shedding)

* **Analogy:** If 10,000 cars try to squeeze onto a 2-lane bridge at once, **everyone sits in gridlock for 3 hours and nobody gets across**. Smart highways put **ramp meters** (red/green lights at the on-ramp) and close the ramp when full so the cars already on the bridge keep moving at 60 mph!
* **Exact Definition:** **Backpressure** prevents cascading failure by bounding work queues and **shedding excess load** early with `429 Too Many Requests` (rate limiting) or `503 Service Unavailable` (concurrency limit reached, e.g., `uvicorn --limit-concurrency` or an `asyncio.Semaphore` with immediate reject).

---

## 4. How It Works Under the Hood

Performance engineering is never a one-shot guess—it's a closed feedback loop:

```mermaid
flowchart TD
    A["1. Run Load Test (Locust or k6)"] --> B["2. Check Metrics (RPS, p95/p99, Error Rate)"]
    B --> C{"3. Meets SLO?"}
    C -->|"Yes"| D["Done: Document Capacity"]
    C -->|"No"| E["4. Diagnose Bottleneck"]
    E --> F["Event Loop Lag > 20ms -> Find sync call in async def"]
    E --> G["High CPU -> Profile with py-spy / pyinstrument"]
    E --> H["Slow DB Spans -> EXPLAIN ANALYZE + Fix N+1 / Pool"]
    E --> I["Pool Exhausted -> Tune pool_size / PgBouncer / 503 Shedding"]
    F --> A
    G --> A
    H --> A
    I --> A
```

---

## 5. Step-by-Step Code Examples

### 5.1 Measuring Event Loop Lag in FastAPI

Add a lightweight background task in FastAPI's `lifespan` that sleeps for `0.1s` and measures how late it actually woke up. If `lag_ms` spikes, something is blocking your event loop!

```python
import asyncio
from contextlib import asynccontextmanager, suppress
import time

from fastapi import FastAPI
from prometheus_client import Gauge

EVENT_LOOP_LAG_SECONDS = Gauge(
    "fastapi_event_loop_lag_seconds",
    "Measured asyncio event loop scheduling drift in seconds",
)


async def monitor_event_loop_lag(interval: float = 0.1) -> None:
    """Measure how late asyncio.sleep(interval) resumes."""
    loop = asyncio.get_running_loop()
    while True:
        expected = loop.time() + interval
        await asyncio.sleep(interval)
        lag = max(0.0, loop.time() - expected)
        EVENT_LOOP_LAG_SECONDS.set(lag)


@asynccontextmanager
async def lifespan(app: FastAPI):
    task = asyncio.create_task(monitor_event_loop_lag())
    try:
        yield
    finally:
        task.cancel()
        with suppress(asyncio.CancelledError):
            await task


app = FastAPI(lifespan=lifespan)


@app.get("/bad-blocking")
async def bad_blocking() -> dict[str, str]:
    # WARNING: time.sleep() inside `async def` freezes the entire event loop!
    time.sleep(0.5)
    return {"warning": "event loop was blocked for 500ms"}


@app.get("/good-async")
async def good_async() -> dict[str, str]:
    await asyncio.sleep(0.5)
    return {"status": "non-blocking"}
```

### 5.2 Profiling a Slow FastAPI Request with `pyinstrument` & `cProfile`

In staging/dev, you can attach a `?profile=1` middleware using `pyinstrument` to see the exact wall-clock breakdown of any slow endpoint.

```python
from fastapi import FastAPI, Request, Response
from pyinstrument import Profiler

app = FastAPI()


@app.middleware("http")
async def pyinstrument_middleware(request: Request, call_next) -> Response:
    """Profile a request when ?profile=1 is passed (dev/staging only)."""
    if request.query_params.get("profile") != "1":
        return await call_next(request)

    profiler = Profiler(async_mode="enabled")
    profiler.start()
    try:
        await call_next(request)
    finally:
        profiler.stop()
    return Response(profiler.output_html(), media_type="text/html")
```

For quick local CPU micro-benchmarking of a pure Python function, use **`cProfile`**:

```python
import cProfile
import pstats


def compute_heavy() -> int:
    return sum(i * i for i in range(2_000_000))


if __name__ == "__main__":
    with cProfile.Profile() as pr:
        compute_heavy()
    stats = pstats.Stats(pr).sort_stats(pstats.SortKey.CUMULATIVE)
    stats.print_stats(10)
```

### 5.3 Load Testing FastAPI with Locust (Python) & k6 (JavaScript)

**Locust (`locustfile.py`):**

```python
from locust import HttpUser, between, task


class FastAPIUser(HttpUser):
    wait_time = between(0.1, 0.5)

    @task(3)
    def get_items(self) -> None:
        self.client.get("/items/42", name="/items/[id]")

    @task(1)
    def create_order(self) -> None:
        self.client.post("/orders", json={"item_id": 42, "qty": 1})
```

Run Locust headless (great for CI) and inspect `p50`, `p95`, `p99`, and `RPS`:

```bash
locust -f locustfile.py --headless -u 200 -r 20 --run-time 1m --host http://localhost:8000
```

**k6 (`load_test.js`):**

```javascript
import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  stages: [
    { duration: "15s", target: 50 },  // Ramp up to 50 virtual users
    { duration: "30s", target: 200 }, // Hold at 200 VUs
    { duration: "15s", target: 0 },   // Ramp down
  ],
  thresholds: {
    http_req_duration: ["p(95)<250", "p(99)<500"], // Fail CI if SLO breached!
    http_req_failed: ["rate<0.01"],                // <1% errors
  },
};

export default function () {
  const res = http.get("http://localhost:8000/items/42");
  check(res, { "status is 200": (r) => r.status === 200 });
  sleep(0.1);
}
```

Run k6: `k6 run load_test.js`. Look at `http_req_duration` (`med` = `p50`, `p(95)`, `p(99)`) and `http_reqs` (`RPS`).

### 5.4 SQLAlchemy `AsyncEngine` Connection Pooling & Tuning `anyio` Threadpool

Configure `pool_size`, `max_overflow`, `pool_timeout`, and `pool_pre_ping` so your FastAPI workers reuse DB connections safely and fail fast instead of hanging forever.

```python
from contextlib import asynccontextmanager
import anyio
from fastapi import FastAPI
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

# If running behind PgBouncer in transaction mode, disable asyncpg's prepared statement cache
# (prepared statements are per-connection, but transaction pooling rotates backend connections between transactions):
# connect_args={"statement_cache_size": 0}
engine = create_async_engine(
    "postgresql+asyncpg://user:pass@localhost:5432/app",
    pool_size=10,        # Steady-state open connections per worker
    max_overflow=10,     # Extra burst connections (max 20 total per worker)
    pool_timeout=5.0,    # Raise TimeoutError after 5s instead of hanging forever
    pool_recycle=1800,   # Recycle connections every 30 min
    pool_pre_ping=True,  # Check connection health before checkout
)

AsyncSessionLocal = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Optional: increase anyio's default 40-thread pool if you have many sync `def` routes
    limiter = anyio.to_thread.current_default_thread_limiter()
    limiter.total_tokens = 80
    try:
        yield
    finally:
        await engine.dispose()


app = FastAPI(lifespan=lifespan)
```

> **Math Check:** If you run `4` Uvicorn workers on 2 pods (`8` total processes), each with `pool_size=10, max_overflow=10`, your app can open up to `8 × 20 = 160` Postgres connections! Keep `workers × (pool_size + max_overflow) < Postgres max_connections`, or put **PgBouncer** in front of Postgres.

### 5.5 Database Optimization: `EXPLAIN (ANALYZE, BUFFERS)` & Fixing N+1 Queries

**1. Inspecting slow SQL with `EXPLAIN (ANALYZE, BUFFERS)`:**

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT * FROM orders WHERE user_id = 42 ORDER BY created_at DESC LIMIT 20;
```

Look for:
- `Seq Scan` on a large table → add an index (`CREATE INDEX idx_orders_user_created ON orders (user_id, created_at DESC);`).
- High `Buffers: shared read=...` → reading from disk instead of RAM (`shared hit`).
- `actual time=...` vs `rows=...` → verify the query planner isn't scanning 500,000 rows just to return 20.

**2. Fixing N+1 Queries (*1 query for N parents + N queries for each parent's children*) in Async SQLAlchemy:**

```python
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload


async def get_users_with_orders_fast(db: AsyncSession):
    """Load users AND their orders in 2 queries total instead of 1 + N queries."""
    stmt = (
        select(User)
        .options(selectinload(User.orders))  # Eager-load relationship in 1 extra IN(...) query
        .limit(50)
    )
    result = await db.execute(stmt)
    return result.scalars().all()
```

For read-heavy dashboards, create a second `AsyncEngine` pointing to a **Postgres Read Replica** and inject it via a `get_read_db` dependency so heavy `SELECT`s never slow down primary writes.

### 5.6 Backpressure: Bounded Concurrency & `503` Load Shedding

At the server level, run Uvicorn with `--limit-concurrency`:

```bash
# Reject requests above 200 concurrent connections with 503 Service Unavailable
uvicorn app.main:app --workers 4 --limit-concurrency 200 --backlog 2048
```

Inside FastAPI, you can also protect an expensive endpoint (e.g., PDF export or ML inference) with a **non-blocking `asyncio.Semaphore` + immediate `503`** so callers fail fast instead of piling up a 30-second queue:

```python
import asyncio
from fastapi import FastAPI, HTTPException, status

app = FastAPI()
MAX_CONCURRENT_EXPORTS = asyncio.Semaphore(10)


@app.post("/reports/export")
async def export_report() -> dict[str, str]:
    """Shed excess load immediately with 503 instead of building an unbounded queue."""
    if MAX_CONCURRENT_EXPORTS.locked():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Export capacity full, please retry shortly",
            headers={"Retry-After": "5"},
        )

    async with MAX_CONCURRENT_EXPORTS:
        await asyncio.sleep(0.2)  # Simulate heavy export work
        return {"status": "exported"}
```

---

## 6. Common Beginner Mistakes

1. **Calling `requests.get()` or `time.sleep()` inside `async def`:** Because it doesn't `await`, it blocks the entire Uvicorn worker's event loop—dropping throughput from 2,000 RPS to 2 RPS.
2. **Assuming `mean` latency represents user experience:** A 40 ms average can hide a `p99` of 4,500 ms. Always track `p95` and `p99`.
3. **Setting `uvicorn --workers 32` on a 2-core container:** Too many workers cause constant CPU context-switching and multiply Postgres connection pool usage by 32×. Match workers to CPU cores (or `--workers 1` per Kubernetes pod).
4. **Creating a new `httpx.AsyncClient()` inside every request:** Every call opens a new TCP+TLS connection! Create **one shared `httpx.AsyncClient`** in FastAPI's `lifespan` so it reuses pooled connections.
5. **Unbounded queues without backpressure:** Letting 5,000 slow requests wait in memory until OOM-kill crashes the whole pod. Always set timeouts (`pool_timeout`, `httpx` timeout) and shed load with `429` or `503`.

---

## 7. Real-World Usage

When preparing a FastAPI service for a major traffic spike:
- **Kubernetes Pod:** Run `uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 1 --limit-concurrency 250` per pod, with a HorizontalPodAutoscaler (HPA) scaling pods out when CPU > 70% or RPS rises.
- **Load Balancer:** Nginx / AWS ALB using **Least Connections** + `/readyz` health checks.
- **Database:** SQLAlchemy `AsyncEngine` (`pool_size=10, max_overflow=10`) talking to **PgBouncer** in `transaction` mode, with heavy analytics queries routed to a **Read Replica**.
- **CI Gate:** Run **k6** in staging on every release and fail the pipeline if `p95 > 250 ms` or error rate `> 1%`.

---

## 8. Quick Cheat Sheet

| Topic | Key Rule / Tool | FastAPI Action |
| :--- | :--- | :--- |
| **Tail Latency** | Mean hides outliers | Track `p50`, `p95`, `p99` & RPS |
| **Event Loop Lag** | Drift > 20 ms = blocked loop | Never put sync I/O or heavy CPU in `async def` |
| **Sync vs Async** | `def` uses 40-thread `anyio` pool | Prefer `async def` + `asyncpg` + `httpx.AsyncClient` |
| **Profiling** | `cProfile` / `pyinstrument` / `py-spy` | Use `py-spy` in prod, `pyinstrument` in dev |
| **Load Testing** | **Locust** (Python) / **k6** (JS) | Assert `p95` / `p99` thresholds in CI |
| **DB Pooling** | `pool_size` + `max_overflow` + PgBouncer | Keep total connections `< Postgres max_connections` |
| **Workers & GIL** | 1 GIL per process | `--workers = CPU cores` (VM) or `1` per K8s pod |
| **DB Optimization** | `EXPLAIN (ANALYZE, BUFFERS)` | Add indexes, `selectinload` for N+1, read replicas |
| **Backpressure** | Fail fast > cascading gridlock | `--limit-concurrency`, `Semaphore` → `503` / `429` |

---

## 9. Practice Exercises

1. **Event Loop Lag Demo:** Run the `monitor_event_loop_lag` FastAPI app from Section 5.1, hit `/good-async` and `/bad-blocking`, and watch `fastapi_event_loop_lag_seconds` on `/metrics` jump to `0.5s` when `/bad-blocking` is called.
2. **Threadpool Saturation:** Create a `def /slow-sync` route with `time.sleep(1.0)` and hit it with 60 concurrent requests in Locust or k6. Observe how the first 40 finish in ~1s and the remaining 20 wait for ~2s because of `anyio`'s 40-token limit.
3. **k6 Threshold Gate:** Write a `k6` script targeting a local FastAPI route with `thresholds: { http_req_duration: ["p(95)<100"] }` and verify k6 exits with a non-zero status code when you add `await asyncio.sleep(0.15)`.
4. **N+1 Fix:** Log SQLAlchemy queries (`echo=True`) on a parent-child model without `selectinload`, count the `SELECT` statements, then add `selectinload(...)` and verify it drops to 2 queries.

---

## 10. Mastery Checkpoint

Before moving to the Capstone Project, make sure you can answer:
- [ ] Why can an endpoint with a `40 ms` **mean** latency still give users a terrible experience?
- [ ] What happens when you put a synchronous `requests.get()` inside an `async def` FastAPI route vs a `def` FastAPI route?
- [ ] How does the Python **GIL** determine how many `uvicorn --workers` you should run?
- [ ] How do `pool_size`, `max_overflow`, and **PgBouncer** work together to protect Postgres?
- [ ] Why is returning `503 Service Unavailable` immediately (load shedding) better than letting requests wait in an unbounded queue?

---

> **Next:** [Capstone Project →](./capstone-project.md)
