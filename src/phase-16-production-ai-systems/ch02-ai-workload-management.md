# Chapter 2: AI Workload Management

> **Navigation:** [← Chapter 1: Production AI Architecture](./ch01-production-ai-architecture.md) | [Phase 16 Home](./README.md) | [Chapter 3: AI Observability →](./ch03-ai-observability.md)

---

## 1. Introduction

In Chapter 1, you separated your FastAPI routers from your RAG and Agent services. Now imagine a user clicks **"Analyze 150-page Legal PDF"** or **"Run Deep Research Agent"**. That task takes **4 minutes**.

If you run it inside `POST /v1/analyze` over a normal HTTP request:
- **Load balancers & browsers time out** (Nginx/ALB [Application Load Balancer]/Cloudflare cut connections at 30–120 seconds).
- **FastAPI worker slots block** or burn memory until Uvicorn (the ASGI web server running FastAPI) kills the worker.
- **Deployments drop in-flight work:** Restarting a container mid-agent-loop wipes the user's progress.
- **Noisy neighbors starve interactive chat:** A tenant uploading 500 PDFs clogs the queue so a user waiting for a 2-second summary gets stuck behind a 20-minute batch.

Production AI backends solve this with **asynchronous job orchestration**: persistent job state in PostgreSQL, fast/slow Redis queues (Arq/Celery), cooperative cancellation, idempotent retries (safe to re-run without duplicating side effects), step-level checkpointing, graceful `SIGTERM` (the OS "please shut down cleanly" signal) draining, and durable workflow engines like **Temporal** for multi-day human-in-the-loop workflows.

---

## 2. Prerequisites

Before starting this chapter, you should understand:
- Chapter 1's service layer separation (`ApplicationService`, `AgentService`, `LLMGateway`).
- Async Python (`asyncio`, `async/await`) and FastAPI background/dependency patterns.
- Basic Redis operations (`SET`, `GET`, `LPUSH` [push to list], `BRPOP` [blocking pop from list]) and PostgreSQL state tables.

---

## 3. Simple Point-by-Point Explanations

### 3.1 Long-Running AI Tasks & Background Workers (Arq / Celery)
Think of a coffee shop vs. a custom bakery:
- An espresso (short chat) is handed to you at the counter (HTTP response or SSE stream).
- A 3-tier wedding cake (10-minute agent research or bulk PDF ingestion) gets an **order ticket number** (`job_id`) immediately (`202 Accepted`), while **bakers in the back** (Arq or Celery workers) build it asynchronously.
- **Arq** is built on `asyncio` + Redis, making it a natural fit when your `AgentService` and `LLMGateway` are already `async def`. **Celery** is battle-tested for CPU-heavy/sync workloads (like OCR [Optical Character Recognition] or `pypdf` parsing).

### 3.2 Fast vs. Slow Queues
**Analogy:** Grocery store express lanes ("10 items or less") vs. full-cart checkout lines—quick shoppers aren't stuck behind someone with three overflowing carts.

If you put 2-second interactive tasks and 10-minute bulk PDF jobs in the **same** queue, bulk uploads will starve interactive users.
- **`queue:fast`:** Short agent queries, single-doc summaries, high-priority interactive jobs.
- **`queue:slow`:** Bulk PDF ingestion, embedding backfills, batch evaluations.
Dedicated worker pools subscribe to each queue so interactive latency stays predictable.

### 3.3 Job Persistence & Task Status Tracking
**Analogy:** Tracking an online package on the carrier's permanent website rather than relying on a sticky note on the delivery van.

Never keep job status only in Redis (Redis can evict keys or restart). Store every job in a PostgreSQL **`ai_jobs`** table with an explicit state machine:
- `queued` → `running` → `completed` / `failed` / `cancelled`
- Plus `waiting_approval` when an agent pauses for human-in-the-loop sign-off.
Clients track progress via **polling** (`GET /v1/jobs/{id}`) or **Server-Sent Events (SSE)** (`GET /v1/jobs/{id}/events`).

### 3.4 Cooperative Cancellation
**Analogy:** Leaving a note on the kitchen whiteboard saying "Order #42 cancelled" so the chef stops between courses instead of yanking the pan off the stove mid-sauté.

In Python, you should never forcefully `task.cancel()` in the middle of a database commit or file write without cleanup. Instead, use **cooperative cancellation**:
1. `POST /v1/jobs/{id}/cancel` sets a Redis flag `cancel:job:{id} = 1` (with TTL [Time-To-Live auto-expiration]) and marks `cancel_requested = True` in Postgres.
2. Between every agent step (before the next LLM or tool call), the worker checks `is_cancelled(job_id)`.
3. If set, the worker saves its final checkpoint, marks the job `cancelled`, and exits cleanly.

### 3.5 Retries, Checkpointing & Resumption
**Analogy:** Video game auto-saves after every boss fight—if the console unplugs, you restart from the last checkpoint instead of level 1.

LLM APIs fail transiently (`429`, `502`, network timeouts).
- **Idempotent step retries:** Retry individual LLM/tool steps with exponential backoff + jitter (doubling wait times plus small random delays to avoid retry spikes)—never blindly re-run already-completed side effects (like sending an email twice).
- **Checkpointing & Resumption:** After each completed step, persist `current_step` and `checkpoint_state` (`JSONB` — PostgreSQL's binary JSON column) to PostgreSQL. If a worker crashes or restarts during a deploy, a new worker picks up the job and resumes from `current_step + 1`.

### 3.6 Worker Scaling & Concurrency Control
**Analogy:** Opening extra toll booths during rush hour while limiting how many trucks from one company can enter the bridge at once.

- **Queue-depth autoscaling:** Scale worker replicas up when `LLEN queue:fast` or `LLEN queue:slow` exceeds a threshold, and drain gracefully on `SIGTERM` (finish the current step, checkpoint, re-enqueue, then exit).
- **Per-tenant fairness & provider semaphores:** Limit each tenant to `N` concurrent jobs so one customer cannot monopolize all workers, and use an `asyncio.Semaphore` (an async concurrency cap) or Redis semaphore to stay under OpenAI/Anthropic RPM/TPM (Requests Per Minute / Tokens Per Minute) limits.

### 3.7 Durable Workflow Engines (Temporal Awareness)
**Analogy:** A flight logbook that records every completed leg of a multi-day trip so a replacement crew can pick up at the exact layover city without re-flying earlier legs.

When an AI workflow spans **hours or days** (e.g., an agent drafts a contract, pauses `waiting_approval` for 3 days, then resumes), Redis queues + manual checkpoints become fragile. **Temporal** uses **event-sourced replay** (rebuilding state by re-reading saved history events): if a worker dies on day 2, Temporal replays the workflow's deterministic history from the event log and resumes at the exact `await workflow.wait_condition(...)` line without re-running past LLM calls.

---

## 4. How It Works Under the Hood

### 4.1 Async Job Lifecycle with Cancellation & Checkpointing

```mermaid
stateDiagram-v2
    [*] --> queued: "POST /v1/jobs (202 Accepted)"
    queued --> running: "Worker pops job_id"
    running --> running: "Step N done -> Save Checkpoint"
    running --> waiting_approval: "Human-in-the-loop pause"
    waiting_approval --> running: "POST /v1/jobs/{id}/approve"
    running --> cancelled: "Cooperative cancel flag detected"
    queued --> cancelled: "Cancelled before start"
    running --> completed: "All steps finished"
    running --> failed: "Non-retryable error / max retries"
    completed --> [*]
    failed --> [*]
    cancelled --> [*]
```

### 4.2 Fast/Slow Queue Worker Scaling & Fairness

```mermaid
flowchart LR
    API["FastAPI API (POST /v1/jobs)"] -->|priority='fast'| QFast["Redis: queue:fast"]
    API -->|priority='slow'| QSlow["Redis: queue:slow"]

    QFast --> WFast["Fast Worker Pool (Autoscale on fast depth)"]
    QSlow --> WSlow["Slow Worker Pool (Autoscale on slow depth)"]

    WFast --> Sem["Provider & Tenant Concurrency Guard"]
    WSlow --> Sem

    Sem --> GW["LLM Gateway"]
    WFast --> PG["PostgreSQL (ai_jobs + checkpoints)"]
    WSlow --> PG
```

> **Deep Dive (Optional / Skim for Now): Graceful `SIGTERM` Drain in Kubernetes / ECS**
> When Kubernetes scales down a worker pod or rolls out a new deploy, it sends `SIGTERM` and waits `terminationGracePeriodSeconds` (e.g., 60s) before `SIGKILL`. Your worker should catch `SIGTERM`, stop pulling *new* jobs from Redis immediately, finish the *current* atomic agent step, save its checkpoint to PostgreSQL, re-queue the `job_id` if more steps remain, and exit `0`.
> In custom `asyncio` workers, register `loop.add_signal_handler(signal.SIGTERM, ...)` to flip `worker.shutting_down = True`; in **Arq**, configure `WorkerSettings.on_shutdown` together with `job_completion_wait` so in-flight steps finish cleanly before exit. That guarantees zero lost work during deploys.

---

## 5. Step-by-Step Code Examples

Below is a complete, runnable Python module implementing:
1. A PostgreSQL-style **`AIJob` state machine** (`queued`, `running`, `waiting_approval`, `completed`, `failed`, `cancelled`) with checkpoint persistence.
2. FastAPI endpoints: `POST /v1/jobs`, `GET /v1/jobs/{job_id}`, and `POST /v1/jobs/{job_id}/cancel`.
3. A **cooperative Arq-style worker loop** with fast/slow queues, per-tenant concurrency guard, idempotent step retries with backoff, cooperative cancellation, and mid-run checkpoint resumption.

```python
from __future__ import annotations

import asyncio
import enum
import random
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any

from fastapi import Depends, FastAPI, Header, HTTPException, status
from pydantic import BaseModel, Field


# =============================================================================
# 1. Job State Machine & Persistence (PostgreSQL ai_jobs abstraction)
# =============================================================================

# Inheriting from `str` and `enum.Enum` lets Pydantic serialize statuses cleanly as JSON strings
class JobStatus(str, enum.Enum):
    QUEUED = "queued"
    RUNNING = "running"
    WAITING_APPROVAL = "waiting_approval"
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELLED = "cancelled"


TERMINAL_STATUSES = {JobStatus.COMPLETED, JobStatus.FAILED, JobStatus.CANCELLED}


@dataclass
class AIJob:
    job_id: str
    tenant_id: str
    queue_name: str  # "fast" or "slow"
    prompt: str
    total_steps: int = 3
    status: JobStatus = JobStatus.QUEUED
    current_step: int = 0
    checkpoint_state: dict[str, Any] = field(default_factory=dict)
    result: str | None = None
    error: str | None = None
    cancel_requested: bool = False
    # default_factory evaluates the UTC timestamp per job instance rather than once at import time
    updated_at: datetime = field(default_factory=lambda: datetime.now(timezone.utc))

    def transition_to(self, new_status: JobStatus) -> None:
        if self.status in TERMINAL_STATUSES:
            raise ValueError(f"Cannot transition from terminal status {self.status}")
        self.status = new_status
        self.updated_at = datetime.now(timezone.utc)


class JobStore:
    """Simulates PostgreSQL ai_jobs table + Redis queues & cancel flags."""

    def __init__(self) -> None:
        self.jobs: dict[str, AIJob] = {}
        self.queues: dict[str, asyncio.Queue[str]] = {
            "fast": asyncio.Queue(),
            "slow": asyncio.Queue(),
        }
        self.cancel_flags: set[str] = set()
        self.tenant_active_counts: dict[str, int] = {}

    async def create_and_enqueue(
        self,
        tenant_id: str,
        prompt: str,
        priority: str,
        total_steps: int = 3,
    ) -> AIJob:
        job_id = str(uuid.uuid4())
        queue_name = "fast" if priority == "fast" else "slow"
        job = AIJob(
            job_id=job_id,
            tenant_id=tenant_id,
            queue_name=queue_name,
            prompt=prompt,
            total_steps=total_steps,
        )
        self.jobs[job_id] = job
        await self.queues[queue_name].put(job_id)
        return job

    def get_job_for_tenant(self, job_id: str, tenant_id: str) -> AIJob:
        job = self.jobs.get(job_id)
        if not job or job.tenant_id != tenant_id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Job not found",
            )
        return job

    async def request_cancel(self, job_id: str, tenant_id: str) -> AIJob:
        job = self.get_job_for_tenant(job_id, tenant_id)
        if job.status in TERMINAL_STATUSES:
            return job
        job.cancel_requested = True
        self.cancel_flags.add(job_id)
        if job.status == JobStatus.QUEUED:
            job.transition_to(JobStatus.CANCELLED)
        return job

    def is_cancelled(self, job_id: str) -> bool:
        return job_id in self.cancel_flags


# =============================================================================
# 2. Cooperative Worker Loop (Retries, Checkpointing, Resumption, Concurrency)
# =============================================================================

class AIWorker:
    """Arq-style async worker with cooperative cancellation and checkpointing."""

    def __init__(
        self,
        store: JobStore,
        max_provider_concurrency: int = 5,
        max_tenant_concurrency: int = 2,
    ) -> None:
        self._store = store
        # Limits how many LLM calls this worker can run concurrently against upstream providers
        self._provider_sem = asyncio.Semaphore(max_provider_concurrency)
        self._max_tenant_concurrency = max_tenant_concurrency
        self.shutting_down = False

    async def _run_step_with_retry(
        self,
        job: AIJob,
        step_index: int,
        max_retries: int = 3,
    ) -> str:
        """Idempotent step execution with exponential backoff + jitter."""
        step_key = f"step_{step_index}"
        # Idempotency check: if checkpoint already has this step's output, reuse it
        if step_key in job.checkpoint_state:
            return str(job.checkpoint_state[step_key])

        for attempt in range(1, max_retries + 1):
            try:
                async with self._provider_sem:
                    await asyncio.sleep(0.05)  # Simulate LLM/tool latency
                    if "flaky" in job.prompt and attempt == 1:
                        raise RuntimeError("Transient 429 Rate Limit")
                    return f"Step {step_index} output for '{job.prompt[:25]}'"
            except RuntimeError:
                if attempt == max_retries:
                    raise
                # Exponential backoff (0.05s, 0.10s, ...) plus random jitter to prevent retry storms
                backoff = (0.05 * (2 ** (attempt - 1))) + random.uniform(0.0, 0.02)
                await asyncio.sleep(backoff)

        raise RuntimeError("Unreachable retry state")

    async def process_job(self, job_id: str) -> None:
        job = self._store.jobs.get(job_id)
        if not job or job.status in TERMINAL_STATUSES:
            return

        # Per-tenant fairness check
        active = self._store.tenant_active_counts.get(job.tenant_id, 0)
        if active >= self._max_tenant_concurrency:
            # Re-enqueue briefly so another tenant isn't starved
            await asyncio.sleep(0.02)
            await self._store.queues[job.queue_name].put(job_id)
            return

        self._store.tenant_active_counts[job.tenant_id] = active + 1
        try:
            if self._store.is_cancelled(job_id):
                job.transition_to(JobStatus.CANCELLED)
                return

            job.transition_to(JobStatus.RUNNING)

            # Resume from job.current_step (supports worker crash/restart!)
            while job.current_step < job.total_steps:
                if self._store.is_cancelled(job_id):
                    job.transition_to(JobStatus.CANCELLED)
                    return

                if self.shutting_down:
                    # Graceful SIGTERM drain: save progress and re-queue
                    job.transition_to(JobStatus.QUEUED)
                    await self._store.queues[job.queue_name].put(job_id)
                    return

                next_step = job.current_step + 1
                step_output = await self._run_step_with_retry(job, next_step)

                # Persist checkpoint atomically after each completed step
                job.checkpoint_state[f"step_{next_step}"] = step_output
                job.current_step = next_step
                job.updated_at = datetime.now(timezone.utc)

            job.result = " | ".join(
                str(job.checkpoint_state[f"step_{i}"])
                for i in range(1, job.total_steps + 1)
            )
            job.transition_to(JobStatus.COMPLETED)

        except Exception as exc:
            job.error = str(exc)
            if job.status not in TERMINAL_STATUSES:
                job.transition_to(JobStatus.FAILED)
        finally:
            self._store.tenant_active_counts[job.tenant_id] = max(
                0, self._store.tenant_active_counts.get(job.tenant_id, 1) - 1
            )


# =============================================================================
# 3. FastAPI Endpoints (POST /v1/jobs, GET /v1/jobs/{id}, POST /cancel)
# =============================================================================

app = FastAPI(title="AI Workload Management Demo")
_job_store = JobStore()
_worker = AIWorker(store=_job_store)


def get_tenant_id(x_tenant_id: str = Header(...)) -> str:
    return x_tenant_id


def get_store() -> JobStore:
    return _job_store


class CreateJobRequest(BaseModel):
    prompt: str = Field(..., min_length=1, max_length=2000)
    priority: str = Field(default="fast", pattern="^(fast|slow)$")
    total_steps: int = Field(default=3, ge=1, le=10)


class JobResponse(BaseModel):
    job_id: str
    tenant_id: str
    queue_name: str
    status: JobStatus
    current_step: int
    total_steps: int
    result: str | None = None
    error: str | None = None


def _to_response(job: AIJob) -> JobResponse:
    return JobResponse(
        job_id=job.job_id,
        tenant_id=job.tenant_id,
        queue_name=job.queue_name,
        status=job.status,
        current_step=job.current_step,
        total_steps=job.total_steps,
        result=job.result,
        error=job.error,
    )


@app.post(
    "/v1/jobs",
    response_model=JobResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def submit_job(
    payload: CreateJobRequest,
    tenant_id: str = Depends(get_tenant_id),
    store: JobStore = Depends(get_store),
) -> JobResponse:
    job = await store.create_and_enqueue(
        tenant_id=tenant_id,
        prompt=payload.prompt,
        priority=payload.priority,
        total_steps=payload.total_steps,
    )
    return _to_response(job)


@app.get("/v1/jobs/{job_id}", response_model=JobResponse)
async def get_job_status(
    job_id: str,
    tenant_id: str = Depends(get_tenant_id),
    store: JobStore = Depends(get_store),
) -> JobResponse:
    job = store.get_job_for_tenant(job_id, tenant_id)
    return _to_response(job)


@app.post("/v1/jobs/{job_id}/cancel", response_model=JobResponse)
async def cancel_job(
    job_id: str,
    tenant_id: str = Depends(get_tenant_id),
    store: JobStore = Depends(get_store),
) -> JobResponse:
    job = await store.request_cancel(job_id, tenant_id)
    return _to_response(job)
```

---

## 6. Common Beginner Mistakes

1. **Using FastAPI `BackgroundTasks` for 5-minute AI jobs:**
   `BackgroundTasks` runs inside the API web process. If Kubernetes restarts the API pod or you scale API pods independently, those tasks vanish without checkpoints. Use Arq/Celery workers backed by Redis + Postgres.
2. **Retrying an entire multi-step agent from Step 1 on a transient error:**
   If Step 4 fails with a `429`, re-running Steps 1–3 wastes tokens and may duplicate external tool side effects. Checkpoint after every step and make each step idempotent.
3. **Putting all jobs in one Redis queue:**
   A single bulk PDF import of 1,000 files will block interactive user requests for minutes. Always separate `fast` and `slow` queues with dedicated worker pools.
4. **Ignoring `SIGTERM` during worker deployments:**
   Without a graceful drain handler, every deploy kills in-progress agent runs mid-step.

---

## 7. Real-World Usage in FastAPI Backends

In production:
- **PostgreSQL `ai_jobs` table** is indexed on `(tenant_id, status, created_at)` so tenant dashboards load instantly.
- **SSE streaming for async jobs:** Instead of polling `GET /v1/jobs/{id}` every second, workers publish step events to Redis Pub/Sub (Publish/Subscribe live messaging on `job_events:{job_id}`), and a FastAPI `StreamingResponse` (`text/event-stream`) streams progress to the browser.
- **Arq worker configuration** runs separate deployments:
  - `worker-fast`: `--queues fast --concurrency 20` (autoscales aggressively).
  - `worker-slow`: `--queues slow --concurrency 4` (bounded memory/CPU for PDF parsing).
- **Temporal** is introduced when workflows need multi-day timers, `waiting_approval` human-in-the-loop signals, or complex compensation logic across microservices.

---

## 8. Quick Cheat Sheet

| Concept | Purpose | Implementation Pattern |
| :--- | :--- | :--- |
| **Async Job API** | Avoid HTTP timeouts | `POST /v1/jobs` → `202 Accepted` + `job_id` |
| **Queue Separation** | Protect interactive latency | `queue:fast` vs. `queue:slow` worker pools |
| **Job Persistence** | Survive Redis/pod restarts | PostgreSQL `ai_jobs` table + state machine |
| **Cooperative Cancel** | Cleanly stop running agents | Redis `cancel:job:{id}` checked every step |
| **Step Checkpointing** | Resume mid-run after crash | Save `current_step` + `JSONB` state per step |
| **Idempotent Retries** | Handle `429`/`503` safely | Backoff + jitter; skip already-saved steps |
| **Concurrency Control** | Fairness & rate-limit safety | Per-tenant caps + provider `Semaphore` |
| **Durable Workflows** | Multi-day HITL (Human-in-the-Loop) workflows | Temporal event-sourced replay |

---

## 9. Practice Exercises

1. **Add `waiting_approval` & `POST /v1/jobs/{job_id}/approve`:** Modify `AIWorker.process_job` so that if `next_step == 2` and `"require_approval"` is in `job.prompt`, the job transitions to `WAITING_APPROVAL` and exits; then add an `/approve` endpoint that transitions it back to `QUEUED` and re-enqueues `job_id`.
2. **Simulate Crash & Resumption:** Write a short test script that runs `job.current_step` to `1`, sets `worker.shutting_down = True` so it re-queues, then creates a *new* `AIWorker` instance and verifies it resumes at Step 2 without re-running Step 1.
3. **Add SSE Progress Endpoint:** Add `GET /v1/jobs/{job_id}/stream` using FastAPI `StreamingResponse` that yields `data: {"step": ..., "status": ...}\n\n` until the job reaches a terminal status.

---

## 10. Mastery Checkpoint

Before moving to Chapter 3, make sure you can answer:
- Why do HTTP request/response cycles fail for 30s–10m AI workloads, and how do `202 Accepted` + Arq/Celery solve this?
- How do fast vs. slow queues prevent bulk ingestion from starving interactive users?
- How does cooperative cancellation work without corrupting database state?
- What is the difference between Redis-backed Arq checkpointing and Temporal's event-sourced replay?

---

> **Navigation:** [← Chapter 1: Production AI Architecture](./ch01-production-ai-architecture.md) | [Phase 16 Home](./README.md) | [Chapter 3: AI Observability →](./ch03-ai-observability.md)
