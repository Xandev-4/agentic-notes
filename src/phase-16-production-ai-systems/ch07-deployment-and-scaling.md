# Chapter 7: Deployment and Scaling

> **Navigation:** [← Chapter 6: AI Performance Optimization](./ch06-ai-performance-optimization.md) | [Phase 16 Home](./README.md) | [Chapter 8: Advanced AI System Design →](./ch08-advanced-ai-system-design.md)

---

## 1. Introduction

Your FastAPI AI backend works locally with `uvicorn main:app --reload`, a local Postgres container, and a `.env` file. The moment you deploy it to production with real users, three things happen that rarely break in a normal CRUD app:

1. **Images bloat to 6+ GB:** Installing `torch`, `transformers`, or PDF OCR libraries inside your FastAPI API container slows down autoscaling from 10 seconds to 8 minutes.
2. **SSE streams hang or drop:** Reverse proxies like Nginx buffer responses by default, turning smooth token-by-token streaming into a frozen UI followed by a `504 Gateway Timeout`.
3. **Workers get killed mid-agent:** During a rolling deploy, `SIGTERM` kills a worker while it is halfway through a 5-step agent run, leaving orphan jobs and half-written database rows.

This chapter covers how to **containerize, deploy, scale, monitor, and recover** a production FastAPI AI system—from multi-stage `uv` Dockerfiles and `pgvector` RAM sizing to AWS infrastructure, eval-gated CI/CD pipelines, and graceful shutdown probes.

---

## 2. Prerequisites

Before starting this chapter, you should be comfortable with:
- FastAPI `lifespan` events, async endpoints, and Server-Sent Events (`StreamingResponse`).
- Docker basics (`Dockerfile`, `docker-compose.yml`, environment variables).
- PostgreSQL + `pgvector` and Redis + Arq/Celery worker concepts from Chapters 1 and 2.
- Basic cloud concepts (load balancers, managed databases, object storage).

---

## 3. Simple Point-by-Point Explanations

### 3.1 Dockerized AI Applications (Slim API vs. Heavy ML Images)
Think of a commercial kitchen: you do not strap a walk-in industrial freezer onto every waiter.
- **FastAPI API & Lightweight LLM Workers:** Only need Python, `fastapi`, `httpx`/`openai`, `asyncpg`, and `redis`. Using a **multi-stage `Dockerfile` with `uv`** (an ultra-fast Rust-based Python package/venv manager) and `python:3.12-slim` keeps this image around **150–250 MB** and lets new containers boot in seconds.
- **Heavy ML / Ingestion Workers:** PDF parsing (`pymupdf`, `docling`), local rerankers (**`cross-encoder`**—a neural model that scores query-document pairs together for high-precision ranking), or **CUDA** (NVIDIA's GPU computing platform) models belong in a **separate worker/inference image** so they never slow down API autoscaling.
- **Non-root user:** Always run containers as a non-root user (`appuser`) so a vulnerability in a PDF parser or dependency cannot escalate to root inside the container.

### 3.2 API Deployment (Uvicorn/Granian + Nginx/ALB + SSE)
FastAPI runs on an ASGI server like **Uvicorn** (or **Granian**, a Rust-based ASGI server with lower overhead) behind a reverse proxy (**Nginx** or **AWS ALB** [Application Load Balancer]).
- **The SSE trap:** Nginx buffers upstream responses by default to optimize throughput for normal HTML/JSON. For AI token streaming (`text/event-stream`), buffering holds tokens in memory until the buffer fills—making Time to First Token (TTFT) look terrible. You must disable proxy buffering (`proxy_buffering off` and `X-Accel-Buffering: no`) and raise proxy/ALB idle timeouts (e.g., 120–300 seconds) so slow reasoning models do not trigger premature disconnects.

### 3.3 Worker Deployment & Graceful `SIGTERM` Drain
Background workers (Arq or Celery) run in **separate containers** from the FastAPI API.
- When Kubernetes or **ECS** (AWS Elastic Container Service) scales down or deploys a new version, it sends `SIGTERM` to the container, waits a grace period (e.g., 60–120 seconds), and then sends `SIGKILL`.
- A well-behaved AI worker catches `SIGTERM`, **stops pulling new jobs** from Redis, finishes or checkpoints the current LLM/tool step, and exits cleanly.

### 3.4 Database Scaling (`pgvector` HNSW RAM, PgBouncer, Read Replicas)
- **PgBouncer:** FastAPI async apps and dozens of worker replicas can easily exhaust PostgreSQL's `max_connections` (often 100–300). **PgBouncer** sits in front of Postgres and multiplexes thousands of app connections onto a small pool of real DB connections.
- **Read Replicas:** Route heavy read-only traffic (conversation history dashboards, analytics, audit log exports) to a **read replica**, keeping the primary free for writes and vector updates.
- **`pgvector` HNSW RAM Sizing:** **HNSW** (Hierarchical Navigable Small World, a fast graph-based approximate nearest-neighbor index) vector search is fast *only* when the HNSW graph fits in RAM (**`shared_buffers`** [PostgreSQL's dedicated in-memory page cache] + OS page cache). Once the index spills to disk, P95 latency jumps from ~15 ms to 500+ ms.
  - **Rule of thumb:** `Index RAM ≈ num_vectors × dimensions × 4 bytes × 1.5 to 2.0`.
  - Example: 1 million 1536-dim `float32` vectors ≈ `1,000,000 × 1536 × 4 × 1.75` ≈ **10.75 GB** of RAM just for the index! (Using `halfvec` / 16-bit floats cuts this in half to ~5.4 GB.)

### 3.5 Redis Deployment (Persistence vs. Ephemeral Cache)
Do not mix **job queues** and **caches** on the same eviction policy:
- **Queue & Rate-Limit Redis:** Needs **AOF/RDB persistence** (Append-Only File / Redis Database snapshots that save data to disk across restarts) and **`noeviction`** (return an error instead of deleting existing keys when RAM is full) so queued Arq/Celery jobs and tenant budget counters are never silently dropped when memory fills up.
- **Cache Redis:** Uses **ephemeral memory** with **`allkeys-lru`** (evict any least-recently-used key when full) or **`volatile-lru`** (evict only keys with an expiration TTL) so old semantic/prompt cache entries are automatically evicted when full.
- **High Availability:** Use **Redis Sentinel** or **Redis Cluster** (or AWS ElastiCache Multi-AZ) so a single node reboot does not halt your job queue.

### 3.6 Vector Database Deployment (Self-Hosted vs. Managed)
- **Self-hosted `pgvector` (or RDS `pgvector`):** Best default up to ~10–50M vectors. Zero extra network hops, ACID joins with `tenants` and `permissions`, and one backup pipeline.
- **Self-hosted Qdrant / Managed Qdrant / Pinecone:** Worth adding when you exceed single-node Postgres RAM, need dedicated horizontal sharding across hundreds of millions of vectors, or want isolated vector scaling independent of your transactional DB.

### 3.7 Cloud Object Storage (S3 / R2)
- Use **presigned upload/download URLs** so large PDFs, audio, and images flow directly between the client and S3/R2 without passing through FastAPI RAM.
- Set **lifecycle policies**: transition raw uploads to Infrequent Access / Glacier after 30–90 days, and auto-expire temporary extraction artifacts after 7 days.

### 3.8 AWS Infrastructure Mapping
A standard production AI stack on AWS maps cleanly inside an isolated **VPC** (Virtual Private Cloud):
- **Compute:** ECS Fargate (serverless container ops) or EKS (Kubernetes, great for **KEDA** [Kubernetes Event-Driven Autoscaling] and GPU nodes).
- **Database:** Amazon RDS for PostgreSQL (**Multi-AZ** [Multi-Availability-Zone deployment across separate data centers for automatic failover] + `pgvector` + Read Replica) + RDS Proxy / PgBouncer.
- **Cache & Queue:** Amazon ElastiCache for Redis (Multi-AZ with replication groups).
- **Storage & Secrets:** S3 (buckets with tenant prefixes + KMS encryption) + AWS Secrets Manager (LLM API keys, DB credentials).
- **Observability:** CloudWatch Logs/Metrics + OpenTelemetry collector exporting to Prometheus/Grafana or Langfuse.

### 3.9 CI/CD with Eval & Red-Team Gates
Standard software CI/CD checks syntax and unit tests. AI CI/CD adds an **evaluation gate**:
1. **Lint & Unit Tests:** `ruff`, `mypy`, `pytest` (mocked LLM calls).
2. **Golden Eval & Red-Team Gate:** Run your Chapter 4 golden dataset and prompt-injection red-team suite against a staging/ephemeral environment. If accuracy drops or a jailbreak succeeds, **block the merge/deploy**.
3. **Docker Build & Security Scan:** Build multi-stage image, scan with **Trivy** for critical **CVEs** (Common Vulnerabilities and Exposures—known security flaws), push to **ECR** (AWS Elastic Container Registry).
4. **Rolling Deploy:** Update ECS/EKS tasks gradually while checking `/health/ready`.

### 3.10 Monitoring, Autoscaling & Failure Recovery
- **Monitoring:** Track **queue depth** (pending jobs), **`429` rate** from LLM providers, **TTFT / P95 latency**, and **hourly/daily LLM spend alerts** (Prometheus + OpenTelemetry).
- **Autoscaling:** Scale **API containers** on **CPU / Request-per-Second (RPS)**; scale **AI workers** on **Redis queue depth** (e.g., KEDA ScaledObject or ECS Target Tracking on custom CloudWatch metric) because CPU stays low while workers `await` LLM APIs!
- **Failure Recovery:** Multi-AZ DB/Redis failover, **Dead-Letter Queue (DLQ)** (a holding queue for jobs that fail all retries so engineers can inspect and replay them later) replay for permanently failed jobs, and **circuit-breaker model fallback** (e.g., OpenAI `503` → automatic fallback to Anthropic or Bedrock).

---

## 4. How It Works Under the Hood

### 4.1 AWS Production AI Deployment Topology

```mermaid
flowchart TB
    Users["Web / Mobile / API Clients"] -->|HTTPS + SSE| ALB["AWS ALB (Idle Timeout 180s)"]
    Users -->|Presigned URL Upload| S3["Amazon S3 (Lifecycle Policies)"]

    subgraph VPC["AWS VPC (Multi-AZ)"]
        ALB --> API["ECS Fargate / EKS: FastAPI API (Uvicorn/Granian)"]
        API -->|Read/Write| PGB["PgBouncer / RDS Proxy"]
        API -->|Read Analytics| RDS_RO["RDS PostgreSQL Read Replica"]
        API -->|Enqueue / Rate Limit| RedisQ["ElastiCache Redis (AOF, noeviction)"]
        API -->|Response Cache| RedisC["ElastiCache Redis (LRU Cache)"]
        API -->|Fetch Keys| Secrets["AWS Secrets Manager"]

        Workers["ECS / EKS: Arq Workers (Queue-Depth Autoscale)"] -->|Pull Jobs| RedisQ
        Workers -->|Read/Write| PGB
        Workers -->|Fetch Raw Docs| S3

        PGB --> RDS_RW["RDS PostgreSQL Primary + pgvector (Multi-AZ)"]
    end

    API -->|LLM Gateway / Circuit Breaker| LLM["OpenAI / Anthropic / Bedrock"]
    Workers -->|Batch Embed & Agent Steps| LLM
    API -->|OTel Metrics & Logs| Obs["CloudWatch / Prometheus / Grafana"]
    Workers -->|OTel Metrics & Logs| Obs
```

### 4.2 CI/CD Eval-Gated Pipeline

```mermaid
flowchart LR
    PR["Git Push / Pull Request"] --> Lint["Lint & Typecheck (ruff, mypy)"]
    Lint --> Unit["Unit Tests (pytest, mocked LLMs)"]
    Unit --> EvalGate["Golden Eval & Red-Team Gate"]
    EvalGate -->|Score Below Threshold| Block["Block Merge & Alert"]
    EvalGate -->|Pass| Build["Multi-Stage Docker Build (uv)"]
    Build --> Scan["Container CVE Scan (Trivy)"]
    Scan --> Push["Push Tagged Image to ECR"]
    Push --> Deploy["Rolling Deploy to ECS / EKS"]
    Deploy --> Health["Verify /health/ready & Canary Metrics"]
```

> **Deep Dive (Optional / Skim for Now): PgBouncer `transaction` Mode & `asyncpg` Prepared Statements**
> When running PgBouncer in `transaction` pooling mode (recommended for maximum connection sharing), different transactions from the same FastAPI process may land on different backend Postgres connections. Because `asyncpg` caches prepared statements per connection by default, it can fail with `InvalidSqlStatementNameError`. Always pass `statement_cache_size=0` in your `asyncpg` / SQLAlchemy `connect_args` when connecting through PgBouncer in `transaction` mode.

---

## 5. Step-by-Step Code Examples

### 5.1 Production Multi-Stage `Dockerfile` with `uv` (Non-Root, Slim)

This `Dockerfile` separates build-time dependencies from the runtime image, uses `uv` for fast deterministic installs, and runs as a non-root user.

```dockerfile
# syntax=docker/dockerfile:1
# ---- Stage 1: Builder ----
FROM python:3.12-slim AS builder

COPY --from=ghcr.io/astral-sh/uv:0.5.0 /uv /uvx /bin/

WORKDIR /app

# Compile .pyc files upfront for faster startup and copy files (rather than hardlinking) across Docker build mounts
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy

COPY pyproject.toml uv.lock ./
# Install only third-party dependencies from uv.lock first so code edits don't invalidate this cached layer
RUN uv sync --frozen --no-install-project --no-dev

# Copy application source and install project
COPY app ./app
RUN uv sync --frozen --no-dev

# ---- Stage 2: Runtime ----
FROM python:3.12-slim AS runtime

# Create non-root user
RUN groupadd --system appgroup && useradd --system --gid appgroup appuser

WORKDIR /app

# Copy virtual environment and app from builder
COPY --from=builder --chown=appuser:appgroup /app/.venv /app/.venv
COPY --from=builder --chown=appuser:appgroup /app/app /app/app

ENV PATH="/app/.venv/bin:$PATH" \
    # Flush Python stdout/stderr immediately so container logs appear in real time
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1

USER appuser

EXPOSE 8000

# Granian or Uvicorn for production API
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "2", "--timeout-graceful-shutdown", "30"]
```

### 5.2 `docker-compose.yml` for Local Production-Like Stack

This compose file mirrors production separation: FastAPI API, Arq worker, `pgvector` Postgres, and Redis.

```yaml
services:
  api:
    build: .
    ports:
      - "8000:8000"
    environment:
      DATABASE_URL: postgresql+asyncpg://postgres:postgres@db:5432/ai_app
      REDIS_URL: redis://redis:6379/0
      APP_VERSION: "1.0.0"
    depends_on:
      db:
        condition: service_healthy
      redis:
        condition: service_healthy
    healthcheck:
      test: ["CMD", "python", "-c", "import urllib.request; urllib.request.urlopen('http://localhost:8000/health/ready')"]
      interval: 10s
      timeout: 5s
      retries: 3

  worker:
    build: .
    command: ["arq", "app.worker.WorkerSettings"]
    environment:
      DATABASE_URL: postgresql+asyncpg://postgres:postgres@db:5432/ai_app
      REDIS_URL: redis://redis:6379/0
    depends_on:
      db:
        condition: service_healthy
      redis:
        condition: service_healthy
    stop_grace_period: 60s

  db:
    image: pgvector/pgvector:pg16
    environment:
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: postgres
      POSTGRES_DB: ai_app
    ports:
      - "5432:5432"
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres"]
      interval: 5s
      timeout: 5s
      retries: 5

  redis:
    image: redis:7-alpine
    command: ["redis-server", "--appendonly", "yes"]
    ports:
      - "6379:6379"
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 5s
      timeout: 3s
      retries: 5
```

### 5.3 FastAPI `/health/live`, `/health/ready`, and Graceful Shutdown

Kubernetes, ECS, and load balancers need two distinct probes:
- **`/health/live` (Liveness):** Is the Python event loop alive? Never check external DBs here, or a brief Postgres blip will cause ECS/K8s to restart all your API pods simultaneously.
- **`/health/ready` (Readiness):** Can this container serve traffic? Checks Postgres (`SELECT 1`), Redis (`PING`), and returns `503` immediately once `SIGTERM` / shutdown begins so the load balancer stops sending new requests while in-flight SSE streams finish.

```python
import asyncio
import logging
import os
from contextlib import asynccontextmanager
from typing import AsyncIterator

from fastapi import FastAPI, HTTPException, Request, status
from fastapi.responses import JSONResponse, StreamingResponse
from redis.asyncio import Redis
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine

logger = logging.getLogger("app.health")

DATABASE_URL = os.getenv(
    "DATABASE_URL", "postgresql+asyncpg://postgres:postgres@localhost:5432/ai_app"
)
REDIS_URL = os.getenv("REDIS_URL", "redis://localhost:6379/0")


class AppState:
    def __init__(self) -> None:
        self.engine: AsyncEngine | None = None
        self.redis: Redis | None = None
        self.is_shutting_down: bool = False
        self.active_streams: int = 0


state = AppState()


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    # Startup: initialize pooled Postgres engine & Redis client
    state.engine = create_async_engine(
        DATABASE_URL,
        pool_size=10,
        max_overflow=10,
        # Test each pooled connection with a lightweight ping before use to drop stale sockets
        pool_pre_ping=True,
        # Required if connecting through PgBouncer in transaction mode:
        connect_args={"statement_cache_size": 0},
    )
    state.redis = Redis.from_url(REDIS_URL, decode_responses=True)
    logger.info("Startup complete: DB and Redis pools initialized.")

    try:
        yield
    finally:
        # Shutdown: mark unready immediately so ALB drains traffic
        state.is_shutting_down = True
        logger.info(
            "Shutdown initiated. Waiting for %d active SSE streams to drain...",
            state.active_streams,
        )

        # Wait up to 25s for in-flight SSE streams to finish cleanly
        for _ in range(50):
            if state.active_streams == 0:
                break
            await asyncio.sleep(0.5)

        if state.redis is not None:
            await state.redis.aclose()
        if state.engine is not None:
            await state.engine.dispose()
        logger.info("Shutdown complete: pools closed.")


app = FastAPI(title="Production AI API", lifespan=lifespan)


@app.get("/health/live", tags=["Health"])
async def liveness() -> dict[str, str]:
    """Liveness probe: confirms the ASGI event loop is responsive."""
    return {"status": "alive"}


@app.get("/health/ready", tags=["Health"])
async def readiness() -> JSONResponse:
    """Readiness probe: checks shutdown state, PostgreSQL, and Redis."""
    if state.is_shutting_down:
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={"status": "draining", "reason": "shutdown_in_progress"},
        )

    checks: dict[str, str] = {}
    healthy = True

    # Check PostgreSQL
    try:
        # Narrow type for static type checkers; lifespan() always initializes engine before serving
        assert state.engine is not None
        async with state.engine.connect() as conn:
            await asyncio.wait_for(conn.execute(text("SELECT 1")), timeout=2.0)
        checks["postgres"] = "ok"
    except Exception as exc:
        logger.warning("Postgres readiness check failed: %s", exc)
        checks["postgres"] = "error"
        healthy = False

    # Check Redis
    try:
        assert state.redis is not None
        pong = await asyncio.wait_for(state.redis.ping(), timeout=2.0)
        checks["redis"] = "ok" if pong else "error"
        if not pong:
            healthy = False
    except Exception as exc:
        logger.warning("Redis readiness check failed: %s", exc)
        checks["redis"] = "error"
        healthy = False

    code = status.HTTP_200_OK if healthy else status.HTTP_503_SERVICE_UNAVAILABLE
    return JSONResponse(
        status_code=code,
        content={"status": "ready" if healthy else "not_ready", "checks": checks},
    )


@app.post("/v1/chat/stream")
async def stream_chat(request: Request) -> StreamingResponse:
    """Example SSE endpoint tracking active streams & disabling proxy buffering."""
    if state.is_shutting_down:
        raise HTTPException(status_code=503, detail="Server is draining")

    async def event_generator() -> AsyncIterator[str]:
        state.active_streams += 1
        try:
            for token in ["Hello", " from", " production", " FastAPI!"]:
                if await request.is_disconnected():
                    break
                yield f"data: {token}\n\n"
                await asyncio.sleep(0.05)
            yield "data: [DONE]\n\n"
        finally:
            state.active_streams -= 1

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            # Critical for Nginx / reverse proxies to disable SSE buffering:
            "X-Accel-Buffering": "no",
        },
    )
```

### 5.4 Nginx SSE Reverse-Proxy Configuration Snippet

```nginx
location /v1/chat/stream {
    proxy_pass http://fastapi_upstream;
    proxy_http_version 1.1;
    proxy_set_header Connection "";
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;

    # Disable buffering so tokens stream immediately
    proxy_buffering off;
    proxy_cache off;
    chunked_transfer_encoding on;

    # Allow long reasoning/TTFT pauses without 504 timeout
    proxy_read_timeout 180s;
    proxy_send_timeout 180s;
}
```

### 5.5 Arq Worker Graceful Shutdown & DLQ Pattern

```python
import logging
from typing import Any

logger = logging.getLogger("app.worker")


async def run_document_ingestion(ctx: dict[str, Any], doc_id: str, tenant_id: str) -> str:
    """Example Arq task that respects job retries and pushes permanent failures to a DLQ."""
    redis = ctx["redis"]
    job_try = ctx.get("job_try", 1)

    try:
        logger.info("Processing doc=%s tenant=%s attempt=%d", doc_id, tenant_id, job_try)
        # Simulate ingestion work (download from S3, chunk, embed, upsert to pgvector)
        return f"indexed:{doc_id}"
    except Exception as exc:
        max_tries = 3
        if job_try >= max_tries:
            # Push to Dead-Letter Queue (Redis list) for manual inspection & replay
            await redis.rpush("dlq:document_ingestion", f"{tenant_id}:{doc_id}:{exc}")
            logger.error("Moved doc=%s to DLQ after %d attempts", doc_id, job_try)
        raise


async def on_startup(ctx: dict[str, Any]) -> None:
    logger.info("Worker started; initializing DB/S3 clients.")


async def on_shutdown(ctx: dict[str, Any]) -> None:
    # Arq stops picking up new jobs on SIGTERM and waits up to job_completion_wait
    logger.info("Worker shutting down cleanly; closing DB/S3 clients.")


class WorkerSettings:
    functions = [run_document_ingestion]
    on_startup = on_startup
    on_shutdown = on_shutdown
    max_jobs = 10
    job_timeout = 300
    max_tries = 3
    # Wait up to 60s on SIGTERM for in-flight jobs to finish before force-closing
    job_completion_wait = 60
```

---

## 6. Common Beginner Mistakes

1. **Checking Postgres/Redis inside `/health/live`:**
   - *Problem:* A 3-second database failover causes liveness probes to fail, triggering a cascading restart of every API container at the worst possible moment.
   - *Fix:* Keep `/health/live` dependency-free; put DB/Redis checks in `/health/ready`.
2. **Installing PyTorch & CUDA in the FastAPI container:**
   - *Problem:* 7 GB Docker images take minutes to pull during autoscaling spikes.
   - *Fix:* Keep the FastAPI container slim (`~200 MB`) and offload heavy ML/OCR to separate worker containers or dedicated inference endpoints.
3. **Scaling AI workers by CPU instead of Queue Depth:**
   - *Problem:* Workers spend 95% of their time `await`ing OpenAI/Anthropic HTTP calls, so CPU stays at 5% even when 10,000 jobs are backed up in Redis.
   - *Fix:* Autoscale workers on **Redis queue depth** (e.g., KEDA or CloudWatch custom metric).
4. **Forgetting `X-Accel-Buffering: no` and ALB idle timeouts:**
   - *Problem:* SSE streams appear frozen or disconnect after 60 seconds.
   - *Fix:* Disable proxy buffering in Nginx/FastAPI headers and raise ALB idle timeout to 120–300s.
5. **Running PgBouncer in `transaction` mode without `statement_cache_size=0`:**
   - *Problem:* Random `InvalidSqlStatementNameError` crashes under load.
   - *Fix:* Set `connect_args={"statement_cache_size": 0}` on `asyncpg`.

---

## 7. Real-World Usage in FastAPI Backends

In a real production FastAPI deployment:
- **Multi-process ASGI:** Run `uvicorn` with `--workers` (or `granian --workers`) matched to vCPU count inside ECS/Kubernetes, while keeping container replicas horizontally scalable.
- **Read/Write Engine Split:** Maintain two SQLAlchemy engines (`primary_engine` and `replica_engine`) and inject `get_read_db` vs. `get_write_db` via FastAPI `Depends(...)` so dashboard/history queries never contend with ingestion writes.
- **Circuit-Breaker Fallback:** Wrap your LLM client in a circuit breaker (tracking rolling `429`/`5xx` rates in Redis) that automatically switches from Primary Provider (e.g., OpenAI) to Secondary Provider (e.g., Anthropic/Bedrock) without redeploying.

---

## 8. Quick Cheat Sheet

| Component | Production Best Practice |
| :--- | :--- |
| **Dockerfile** | Multi-stage with `uv`, `python:3.12-slim`, non-root user, separate ML image |
| **API + SSE** | Uvicorn/Granian + `X-Accel-Buffering: no` + `proxy_buffering off` + 180s timeout |
| **Probes** | `/health/live` (event loop only) vs. `/health/ready` (DB + Redis + drain flag) |
| **PgBouncer** | `transaction` mode + `statement_cache_size=0` in `asyncpg` |
| **`pgvector` RAM** | `vectors × dims × 4 × 1.75` bytes (use `halfvec` to halve RAM) |
| **Redis** | Separate AOF `noeviction` (queues/budgets) from `allkeys-lru` (cache) |
| **Autoscaling** | API on CPU/RPS; Workers on Redis queue depth |
| **CI/CD** | `ruff` + `pytest` + **Golden Eval & Red-Team Gate** + Trivy scan + rolling deploy |

---

## 9. Practice Exercises

1. **HNSW Memory Calculation:** You have 4 million document chunks embedded with `text-embedding-3-small` (`1536` dimensions). Estimate the `pgvector` HNSW RAM requirement for `float32` vs. `halfvec` (`float16`). What RDS instance class would you choose?
2. **Graceful Drain Simulation:** Run the FastAPI health probe example locally, start a long-running SSE request, and send `SIGINT`/`SIGTERM` to the process. Verify `/health/ready` immediately returns `503` while the active stream finishes cleanly.
3. **Eval-Gated CI Workflow:** Write a GitHub Actions YAML workflow that runs `ruff check`, `pytest`, a custom `python scripts/run_eval_gate.py --min-score 0.85` step, and blocks Docker build if the eval gate exits non-zero.

---

## 10. Mastery Checkpoint

Before moving to Chapter 8, make sure you can answer **yes** to all of the following:
- [ ] Can you explain why `/health/live` and `/health/ready` must be separated in an AI backend?
- [ ] Can you calculate `pgvector` HNSW RAM requirements and explain why spilling to disk destroys latency?
- [ ] Do you know why AI workers must autoscale on **queue depth** rather than CPU?
- [ ] Can you configure Nginx/ALB and FastAPI headers so SSE streaming never buffers or times out prematurely?
- [ ] Can you design an eval-gated CI/CD pipeline with rolling deploys and DLQ/circuit-breaker recovery?
