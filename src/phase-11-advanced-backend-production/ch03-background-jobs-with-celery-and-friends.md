# Chapter 3: Background Jobs with Celery and Friends

> **Navigation:** [← Chapter 2: Caching Engineering](./ch02-caching-engineering.md) | [Phase 11 Home](./README.md) | [Chapter 4: Real-Time Systems (FastAPI) →](./ch04-real-time-systems.md)

---

## 1. Introduction

Suppose a user clicks **"Export My Annual Report (PDF)"** or **"Sign Up"** in your FastAPI app. Generating a 40-page PDF or calling an external email API takes 3–15 seconds. If your FastAPI route `await`s that work inline, the user stares at a spinning browser tab, HTTP timeouts trigger, and your Uvicorn workers get tied up instead of serving fast API requests.

Background job systems solve this by letting FastAPI **hand off slow or unreliable work** to a durable queue and return `202 Accepted` in milliseconds, while dedicated **worker processes** execute the jobs reliably in the background—with retries, backoff, rate limits, and dead-letter handling. In this chapter, you will learn how task queues work, master **Celery**, discover async-first FastAPI alternatives (**Taskiq**, **Arq**, **Dramatiq**, **RQ**, **Huey**), understand **Temporal** for durable workflows, and know exactly when FastAPI's built-in `BackgroundTasks` is safe vs. dangerous.

---

## 2. Prerequisites

- [Phase 10, Chapter 8: FastAPI Background Tasks and Patterns](../phase-10-backend-frameworks/ch08-fastapi-background-tasks-and-patterns.md) — `BackgroundTasks` basics.
- [Phase 11, Chapter 1: Backend Architecture](./ch01-backend-architecture.md) — async communication patterns.
- [Phase 11, Chapter 2: Caching Engineering](./ch02-caching-engineering.md) — Redis connection setup in FastAPI `lifespan`.

---

## 3. Simple Point-by-Point Explanations

### 3.1 Why Background Processing Exists

**Everyday Analogy:** When you order a custom cake at a bakery, the cashier doesn't make you stand at the register for 2 hours while the baker bakes and frosts it. They hand you a **ticket number** (`job_id`), put your order slip on the **kitchen rail** (the **Queue**), and immediately serve the next customer.

**Technical Definition:** Offloading work from the HTTP request/response cycle to background workers gives you:
1. **Low HTTP Latency:** FastAPI responds in < 20 ms (`202 Accepted` + `job_id`).
2. **Resilience & Retries:** If SendGrid or Stripe returns `503 Service Unavailable`, the worker automatically retries later without losing the job.
3. **Traffic Smoothing:** If 10,000 users sign up during a launch spike, the queue buffers the emails and workers drain them at a steady pace without crashing your DB.

---

### 3.2 Task Queues, Producers, Consumers, Workers, and Message Brokers

**Everyday Analogy:** Think of a **post office**:
- **Producer (FastAPI):** Drops an addressed envelope (a **Task/Message** with JSON arguments) into the mailbox.
- **Message Broker (Redis / RabbitMQ):** The **post office sorting facility** that safely stores envelopes on disk/RAM until someone picks them up.
- **Consumer / Worker (Celery / Arq / Taskiq process):** The **delivery driver** running in a separate OS process, pulling envelopes from the mailbox and executing the Python function.

---

### 3.3 Celery: Tasks, Workers, Brokers, and Result Backends

**Technical Definition:** **Celery** is Python's most battle-tested distributed task queue:
- **Tasks (`@celery_app.task`):** Python functions registered with Celery. You enqueue them from FastAPI with `.delay(...)` or `.apply_async(...)`.
- **Broker (`broker_url`):** Stores pending task messages (**RabbitMQ** for rock-solid AMQP (*Advanced Message Queuing Protocol*) routing/acks, or **Redis** for simpler setup).
- **Workers (`celery -A app.worker worker`):** Separate processes (prefork [multi-process] / threads / gevent [cooperative greenlets]) that pull tasks from the broker and run them.
- **Result Backend (`result_backend`):** Optional store (Redis or Postgres) where Celery saves task return values or exceptions so FastAPI can poll `GET /jobs/{task_id}` (`AsyncResult(task_id)`). *Tip: If you don't need return values, disable `ignore_result=True` to save Redis memory!*

---

### 3.4 Job Lifecycle and `acks_late=True` (+ `reject_on_worker_lost`)

**Everyday Analogy:** Suppose a delivery driver marks a package **"Delivered"** the moment they pick it up from the warehouse (`acks_late=False`, Celery's default). If their truck breaks down halfway there, the package vanishes forever! Instead, you want the driver to mark it **"Delivered" only AFTER dropping it at the customer's door** (`acks_late=True`).

**Technical Definition:**
1. **Default (`acks_late=False`):** The worker acknowledges (deletes) the message from the broker *as soon as it receives it*. Fast, but if the worker crashes mid-task (`OOMKill` — *Out-Of-Memory kill*, deploy restart), the job is **lost**.
2. **Safe (`acks_late=True` + `reject_on_worker_lost=True`):**
   - `acks_late=True`: The broker keeps the message unacknowledged until the task **finishes**.
   - `reject_on_worker_lost=True`: If the worker process is killed (`SIGKILL` / OOM) mid-execution, the broker re-queues the task for another healthy worker!

---

### 3.5 Retry Policies and Exponential Backoff

**Everyday Analogy:** If your friend doesn't answer the phone, calling 50 times in 1 second just annoys them. You wait 2 seconds, then 4 seconds, then 8 seconds—plus a random second or two so 1,000 callers don't redial at the exact same instant.

**Technical Definition:** External APIs fail transiently. Celery handles this declaratively:
- `autoretry_for=(httpx.HTTPError, ConnectionError)`: Automatically retry only on transient exceptions (never retry `ValueError` or `400 Bad Request`!).
- `max_retries=5`: Stop after 5 attempts so a broken task doesn't loop forever.
- `retry_backoff=True`: Exponentially increases delay (e.g., 2s → 4s → 8s → 16s → 32s).
- `retry_jitter=True`: Adds randomness to the backoff delay to prevent a **thundering herd** against the recovering API.

---

### 3.6 Dead-Letter Handling (DLQ)

**Everyday Analogy:** Undeliverable mail with a bad address goes to the **Dead-Letter Office** where a human can inspect it, fix the address, and re-send it—instead of clogging the main sorting belt forever.

**Technical Definition:** A **Dead-Letter Queue (DLQ)** is a dedicated queue (or database table) where tasks land after exhausting all `max_retries`.
- **RabbitMQ:** Supports native `x-dead-letter-exchange` routing automatically when a message is rejected (`requeue=False`).
- **Redis / Celery:** Since Redis lacks native AMQP DLQs, you catch permanent failures in Celery's `on_failure` hook (or a `MaxRetriesExceededError` handler) and push the payload + traceback to a `failed_jobs` Postgres table or Redis list for alerting and manual replay.

---

### 3.7 Idempotency (Why `acks_late` Can Deliver a Task Twice!)

**Everyday Analogy:** If you press an elevator button twice because the light flickered, the elevator shouldn't stop at your floor twice. Pressing it 1 time or 5 times has the **same outcome**.

**Technical Definition:** With `acks_late=True`, you get **at-least-once delivery**: if a worker charges a credit card and crashes *one millisecond before* sending the `ACK` back to Redis, another worker will run the task **a second time**!

**How to make tasks idempotent:**
- Pass a deterministic `idempotency_key` (e.g., `f"charge:{order_id}"`).
- Check a Postgres unique constraint or Redis `SETNX` before performing the side effect (e.g., pass `idempotency_key` to Stripe's API, or `INSERT INTO processed_jobs (job_id) ON CONFLICT DO NOTHING`).

---

### 3.8 Delayed and Periodic Jobs (Celery Beat)

**Technical Definition:**
- **Delayed (Scheduled) Jobs:** Run a task in the future using `send_welcome_followup.apply_async(args=[user_id], countdown=3600)` (1 hour from now) or `eta=datetime(...)`.
- **Periodic Jobs (Celery Beat):** A lightweight scheduler process (`celery -A app.worker beat`) that acts like a distributed `cron`, pushing scheduled tasks onto the broker at intervals (e.g., `crontab(hour=2, minute=0)` for nightly billing). *Run only ONE Beat instance to avoid duplicate schedules!*

---

### 3.9 Job Flows: `chain`, `group`, `chord`

Celery's **Canvas** lets you compose multi-step workflows:
- **`chain(t1.s() | t2.s() | t3.s())`:** Sequential pipeline—the return value of `t1` is passed as the first argument to `t2`.
- **`group(t.s(i) for i in items)`:** Fan-out—runs all tasks in parallel across workers.
- **`chord(header_group, callback.s())`:** Fan-out + Fan-in—runs `group` in parallel, then triggers `callback` once **every** task in the group finishes (requires a result backend!).

---

### 3.10 Rate-Limited Queues (`rate_limit="10/m"`)

**Technical Definition:** If a third-party API allows only 10 requests per minute, set `@celery_app.task(rate_limit="10/m")` (or route to a dedicated queue `-Q external_api`). Celery throttles task execution across the worker so you don't get `429 Too Many Requests` banned.

---

### 3.11 Monitoring with Flower

**Technical Definition:** **Flower** (`uv run celery -A app.worker flower --port=5555`) is a real-time web UI and REST API for Celery. It shows active/failed/retried tasks, worker CPU/status, queue lengths, and lets you inspect tracebacks or manually revoke/retry jobs.

---

### 3.12 Lighter Async-First Alternatives for FastAPI

Celery was built in the pre-`asyncio` era—its core worker loop is **synchronous** (calling `async def` functions inside Celery requires wrapping with `asyncio.run(...)` or `asgiref.sync.async_to_sync`). If your FastAPI stack is 100% `async def` (async SQLAlchemy, `httpx.AsyncClient`, `redis.asyncio`), consider these lighter alternatives:

| Tool | Broker | Native `async def`? | Best For |
| :--- | :--- | :--- | :--- |
| **Taskiq** | Redis, RabbitMQ, NATS, Kafka | **Yes (1st-class!)** | **FastAPI-native stacks** — supports FastAPI-style `Depends(...)` inside tasks! |
| **Arq** | Redis (`redis.asyncio`) | **Yes (1st-class!)** | Lightweight, ultra-fast async Redis jobs by the Pydantic author (Samuel Colvin) |
| **Dramatiq** | RabbitMQ / Redis | Partial (middleware) | Clean, reliable Celery alternative with simpler defaults |
| **RQ (Redis Queue)** | Redis | No (sync) | Very simple Python scripts/small apps |
| **Huey** | Redis / SQLite | No (sync) | Tiny apps wanting zero-infra SQLite or Redis jobs |

> **Deep Dive (Optional / Skim for Now):** **Taskiq** integrates directly with FastAPI via `taskiq-fastapi` so your background tasks can inject the exact same `AsyncSession` or `Redis` dependencies using `TaskiqDepends(...)`—eliminating duplicated setup code between API routes and workers.

---

### 3.13 Durable Workflow Engines Awareness (**Temporal**)

**Everyday Analogy:** A normal task queue is like sticky notes—if a 5-step onboarding workflow fails at Step 4 after waiting 3 days, you have to manually stitch together database state, timers, and retries. **Temporal** is like a **flight data recorder (black box)** for code: even if the server crashes mid-sleep during a 30-day subscription trial, Temporal replays the event history and resumes the exact line of Python where it left off.

**Technical Definition:** **Temporal** is a **durable execution engine**. Instead of chaining brittle callbacks, you write a normal Python `async def` workflow (`await workflow.sleep(timedelta(days=7))`, `await workflow.execute_activity(...)`), and Temporal persists every state transition, timer, and retry durably. Use Temporal when workflows span hours/days/months or involve complex multi-service sagas (*multi-step compensating transactions*: payments, bookings, AI agent pipelines).

---

### 3.14 FastAPI `BackgroundTasks` vs. Real Queues (When Each Is Safe)

| Criteria | FastAPI `BackgroundTasks` | Real Queue (Celery / Arq / Taskiq) |
| :--- | :--- | :--- |
| **Where it runs** | Inside the **same Uvicorn worker process** after sending the HTTP response | Separate **worker processes / containers** |
| **Survives deploy/restart?** | **NO** — in-memory; lost on `SIGTERM` or crash | **YES** — persisted in Redis/RabbitMQ |
| **Retries & Backoff?** | **NO** — if it raises, it's gone | **YES** — automatic retries + DLQ |
| **CPU-heavy work safe?** | **NO** — blocks/starves the Uvicorn worker | **YES** — isolated from API traffic |
| **When is it safe?** | Tiny, fire-and-forget, non-critical work (< 100ms, e.g., sending a metric or audit log) | Emails, payments, webhooks, PDFs, LLM calls, anything that **must not be lost** |

---

## 4. Visual / Mental Model

### FastAPI -> Broker -> Worker -> Result Backend / DLQ

```mermaid
flowchart LR
    Client["Client Browser / App"] -->|"POST /reports (202 Accepted)"| API["FastAPI (Producer)"]
    API -->|"Enqueue JSON Task"| Broker["Message Broker (Redis / RabbitMQ)"]
    Broker -->|"Deliver Task"| Worker["Celery / Arq / Taskiq Worker"]
    Worker -->|"Success: Save Result"| Backend["Result Backend (Redis / Postgres)"]
    Worker -->|"Transient Error: Retry + Backoff"| Broker
    Worker -->|"Max Retries Exhausted"| DLQ["Dead-Letter Queue / Failed Jobs Table"]
    Client -->|"GET /reports/job_id"| API
    API -->|"Poll Status"| Backend
```

---

## 5. Complete Code Examples

### Example 1: Production Celery Worker (`acks_late`, Exponential Backoff, Idempotency, Canvas, Beat)

```python
import os
from datetime import timedelta

import httpx
from celery import Celery, chain, chord, group
from celery.schedules import crontab

BROKER_URL = os.getenv("CELERY_BROKER_URL", "redis://localhost:6379/1")
RESULT_BACKEND = os.getenv("CELERY_RESULT_BACKEND", "redis://localhost:6379/2")

celery_app = Celery("backend_tasks", broker=BROKER_URL, backend=RESULT_BACKEND)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    # Reliability settings: ACK only after completion, requeue if worker is killed
    task_acks_late=True,
    task_reject_on_worker_lost=True,
    worker_prefetch_multiplier=1,  # Fair dispatch for slow tasks
)


@celery_app.task(
    bind=True,
    autoretry_for=(httpx.RequestError, httpx.HTTPStatusError),
    retry_backoff=True,       # 2s, 4s, 8s, 16s...
    retry_backoff_max=300,    # Cap at 5 minutes
    retry_jitter=True,        # Randomize delay to prevent thundering herd
    max_retries=5,
    rate_limit="10/m",        # Protect external API from 429s
)
def send_receipt_webhook(self, order_id: str, webhook_url: str) -> dict:
    """Idempotent webhook sender: passes order_id as Idempotency-Key."""
    try:
        with httpx.Client(timeout=5.0) as client:
            resp = client.post(
                webhook_url,
                json={"order_id": order_id, "event": "receipt.sent"},
                headers={"Idempotency-Key": f"receipt:{order_id}"},
            )
            resp.raise_for_status()
            return {"status": "delivered", "order_id": order_id}
    except Exception as exc:
        if self.request.retries >= self.max_retries:
            # Dead-letter handling hook (log/alert/save to failed_jobs table)
            record_dead_letter(task_name=self.name, payload={"order_id": order_id}, error=str(exc))
        raise


def record_dead_letter(task_name: str, payload: dict, error: str) -> None:
    print(f"[DLQ] task={task_name} payload={payload} error={error}")


@celery_app.task
def generate_invoice_pdf(order_id: str) -> str:
    return f"/tmp/invoices/{order_id}.pdf"


@celery_app.task
def email_invoice(pdf_path: str, email: str) -> str:
    return f"Emailed {pdf_path} to {email}"


@celery_app.task
def summarize_batch(results: list[str]) -> int:
    return len(results)


def trigger_order_pipeline(order_id: str, email: str) -> None:
    # Chain: generate PDF -> pass pdf_path to email_invoice
    workflow = chain(generate_invoice_pdf.s(order_id), email_invoice.s(email=email))
    workflow.apply_async()


def trigger_batch_reports(order_ids: list[str]) -> None:
    # Chord: fan-out group in parallel, then fan-in to summarize_batch
    header = group(generate_invoice_pdf.s(oid) for oid in order_ids)
    chord(header)(summarize_batch.s())


# Celery Beat periodic schedule
celery_app.conf.beat_schedule = {
    "nightly-cleanup": {
        "task": "backend_tasks.summarize_batch",
        "schedule": crontab(hour=2, minute=0),
        "args": ([],),
    },
    "heartbeat-every-5-min": {
        "task": "backend_tasks.summarize_batch",
        "schedule": timedelta(minutes=5),
        "args": ([],),
    },
}
```

---

### Example 2: Enqueueing Celery from FastAPI (`202 Accepted` + Status Polling)

```python
from celery.result import AsyncResult
from fastapi import APIRouter, status
from pydantic import BaseModel

router = APIRouter(prefix="/jobs", tags=["jobs"])


class WebhookJobRequest(BaseModel):
    order_id: str
    webhook_url: str


class JobSubmittedResponse(BaseModel):
    job_id: str
    status: str


@router.post("/receipt-webhook", response_model=JobSubmittedResponse, status_code=status.HTTP_202_ACCEPTED)
async def enqueue_receipt_webhook(payload: WebhookJobRequest) -> JobSubmittedResponse:
    # In real code, import both celery_app and send_receipt_webhook from your tasks module
    task = send_receipt_webhook.delay(payload.order_id, payload.webhook_url)
    return JobSubmittedResponse(job_id=task.id, status="queued")


@router.get("/{job_id}")
async def get_job_status(job_id: str) -> dict:
    # Uses celery_app imported alongside send_receipt_webhook
    result = AsyncResult(job_id, app=celery_app)
    response: dict = {"job_id": job_id, "state": result.state}
    if result.successful():
        response["result"] = result.result
    elif result.failed():
        response["error"] = str(result.result)
    return response
```

---

### Example 3: Async-First FastAPI Alternative — **Arq** (`async def` Native)

Notice how clean **Arq** is when your entire FastAPI app is `async def`: no sync wrappers, native `httpx.AsyncClient`, and `app.state.arq_pool` managed in `lifespan`.

```python
from contextlib import asynccontextmanager
from typing import Annotated

import httpx
from arq import create_pool
from arq.connections import ArqRedis, RedisSettings
from fastapi import Depends, FastAPI, Request, status


# --- Arq Worker Task (runs in `arq app.worker.WorkerSettings`) ---
async def send_welcome_email(ctx: dict, user_id: str, email: str) -> str:
    http_client: httpx.AsyncClient = ctx["http"]
    await http_client.post("https://api.example.com/email", json={"to": email, "user_id": user_id})
    return f"sent:{user_id}"


async def startup(ctx: dict) -> None:
    ctx["http"] = httpx.AsyncClient(timeout=5.0)


async def shutdown(ctx: dict) -> None:
    await ctx["http"].aclose()


class WorkerSettings:
    functions = [send_welcome_email]
    on_startup = startup
    on_shutdown = shutdown
    redis_settings = RedisSettings(host="localhost", port=6379)
    max_tries = 5


# --- FastAPI Producer ---
@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.arq = await create_pool(RedisSettings(host="localhost", port=6379))
    try:
        yield
    finally:
        await app.state.arq.aclose()


app = FastAPI(lifespan=lifespan)


def get_arq(request: Request) -> ArqRedis:
    return request.app.state.arq


@app.post("/users/{user_id}/welcome", status_code=status.HTTP_202_ACCEPTED)
async def enqueue_welcome(
    user_id: str,
    email: str,
    arq: Annotated[ArqRedis, Depends(get_arq)],
) -> dict:
    job = await arq.enqueue_job("send_welcome_email", user_id, email)
    return {"job_id": job.job_id if job else None, "status": "queued"}
```

---

## 6. Common Beginner Mistakes

1. **Passing SQLAlchemy ORM objects as task arguments:** Celery/Arq serialize arguments to JSON. Passing `user: User` fails with `TypeError: Object of type User is not JSON serializable`. Always pass **IDs** (`user_id: str`) and fetch fresh data inside the worker!
2. **Using `BackgroundTasks` for critical payments or emails:** When Kubernetes or Docker restarts your FastAPI container during a deploy, in-flight `BackgroundTasks` are silently killed. Use a real brokered queue.
3. **Enabling `acks_late=True` without idempotency:** If a worker dies right before `ACK`, the task runs twice—charging a customer twice or sending duplicate emails. Always pair `acks_late=True` with idempotency keys.
4. **Running 3 replicas of Celery Beat:** Every Beat instance schedules the same cron job, running your nightly billing script 3 times! Always run **exactly 1** Beat process.
5. **Forgetting `worker_prefetch_multiplier=1`:** By default, Celery workers prefetch 4 tasks per process. If one slow 10-minute video task hogs a worker, 3 fast 1-second tasks sit stuck behind it. Setting `1` ensures fair distribution.

---

## 7. Real-World Usage

- **SaaS & E-Commerce:** FastAPI handles instant checkout/API responses (`202 Accepted`), while Celery/Taskiq workers handle Stripe webhook reconciliation, PDF invoice generation, and transactional emails.
- **AI / LLM Pipelines:** FastAPI enqueues document chunking, embedding generation, and long-running LLM calls to Arq/Taskiq/Celery workers, streaming progress back via Redis Pub/Sub + WebSockets/SSE (covered in Chapter 4!).
- **Monitoring:** Teams run **Flower** behind internal auth or export Celery Prometheus metrics to Grafana to alert when queue depth spikes or DLQ count > 0.

---

## 8. Quick Cheat Sheet

| Concept / Tool | Purpose | Key Flag / Pattern |
| :--- | :--- | :--- |
| **Celery** | Full-featured distributed task queue | `task_acks_late=True`, `task_reject_on_worker_lost=True` |
| **Retries + Backoff** | Handle transient external failures | `autoretry_for=(...)`, `retry_backoff=True`, `retry_jitter=True` |
| **DLQ** | Capture permanently failed jobs | `x-dead-letter-exchange` (RabbitMQ) or `on_failure` hook |
| **Idempotency** | Safe duplicate execution | Deterministic `Idempotency-Key` / `ON CONFLICT DO NOTHING` |
| **Canvas** | Multi-step job flows | `chain` (seq), `group` (parallel), `chord` (parallel + callback) |
| **Celery Beat** | Periodic cron jobs | Run **1** Beat process only |
| **Flower** | Web UI for Celery monitoring | `celery -A app.worker flower` |
| **Arq / Taskiq** | Native `async def` FastAPI queues | `create_pool` in `lifespan`, `TaskiqDepends` |
| **Temporal** | Durable multi-day/saga workflows | Survives restarts mid-`sleep` |
| **`BackgroundTasks`** | In-process fire-and-forget | Only for non-critical, < 100ms work |

---

## 9. Practice Exercises

1. **Test `retry_backoff` & DLQ:** Run a local Redis container (`docker run -p 6379:6379 redis:7`), start the Celery worker from Example 1, and call `send_receipt_webhook.delay("order-1", "http://localhost:9999/dead")` to watch exponential backoff retries and the `[DLQ]` log after `max_retries`.
2. **Build a `chord`:** Write a Celery `chord` that squares `[1, 2, 3, 4, 5]` in parallel (`group`) and sums the results in a callback task.
3. **Compare `BackgroundTasks` vs. Arq:** Convert a FastAPI endpoint that currently uses `BackgroundTasks` to send an email into an `Arq` endpoint using `lifespan` + `Annotated[ArqRedis, Depends(get_arq)]`.

---

## 10. Mastery Checkpoint

Before moving on, make sure you can answer:

- [ ] What are the roles of the **producer**, **broker**, **worker**, and **result backend**?
- [ ] What do `acks_late=True` and `reject_on_worker_lost=True` do, and why do they require **idempotent** tasks?
- [ ] Why should you combine `retry_backoff=True` with `retry_jitter=True`?
- [ ] When would you choose **Taskiq** or **Arq** over **Celery** in a FastAPI project, and when would you reach for **Temporal**?
- [ ] Why is FastAPI's `BackgroundTasks` unsafe for sending receipts or processing payments?

---

> **Next:** [Chapter 4: Real-Time Systems (FastAPI) →](./ch04-real-time-systems.md)
