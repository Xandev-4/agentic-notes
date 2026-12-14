# Chapter 7: Docker and Containers

> **Navigation:** [← Chapter 6: Distributed Systems Fundamentals](./ch06-distributed-systems-fundamentals.md) | [Phase 11 Home](./README.md) | [Chapter 8: Deployment and Infrastructure →](./ch08-deployment-and-infrastructure.md)

---

## 1. Introduction

You have built a FastAPI app on your laptop with Python 3.13, Postgres 16, Redis 7, and a Celery worker. Everything passes locally. Then you deploy it to a Linux server running Python 3.10 with a missing C library, an older Redis, and a different timezone—and it crashes on startup.

**Docker and containers** solve the *"it works on my machine"* problem permanently by packaging your FastAPI code, Python interpreter, `uv`-locked dependencies, and OS libraries into a single, portable, reproducible unit that runs identically on your laptop, in CI/CD, and in production.

In this chapter, you'll learn how to containerize a **FastAPI** production stack the right way:
- **Why containers exist** and **Virtual Machines vs. Containers**.
- **Images, containers, Dockerfiles**, and **layer caching** (`uv.lock` + `pyproject.toml` before `src/`).
- **Named volumes** for databases and **Docker bridge networks** (`redis:6379`, `postgres:5432`).
- **Docker Compose** (`compose.yaml`) for FastAPI + Postgres + Redis + Celery + **Health checks**.
- **Multi-stage builds with `uv`** (`ghcr.io/astral-sh/uv` -> `python:3.13-slim`).
- **Python image best practices** (`slim` vs. Alpine `musl`, non-root user, `PYTHONUNBUFFERED=1`, PID 1 & `SIGTERM`).
- **Environment configuration** (`.dockerignore`, never `COPY .env`) and **image security scanning** (`trivy`, `docker scout`).

---

## 2. Prerequisites

Before starting this chapter, make sure you are familiar with:
- **FastAPI + Uvicorn basics** ([Phase 10, Chapter 1](../phase-10-backend-frameworks/ch01-fastapi-and-asgi-introduction.md)).
- **`uv` project & lockfile workflow** (`pyproject.toml`, `uv.lock`).
- **Postgres, Redis, and Celery** ([Chapter 3: Background Jobs with Celery and Friends](./ch03-background-jobs-with-celery-and-friends.md)).

Make sure you have **Docker Engine** (or Docker Desktop / OrbStack) installed with the `docker compose` plugin:

```bash
docker --version
docker compose version
```

---

## 3. Simple Point-by-Point Explanations

### 3.1 Why Containers Exist

* **Analogy:** Moving a house plant without a pot means digging up its roots and hoping the new soil matches. Putting it in a **pot** means the plant brings its own soil everywhere it goes.
* **What it is:** Software depends on exact Python versions, system C libraries (like `libpq` for Postgres), environment variables, and directory layouts. Containers bundle your FastAPI app together with its entire userspace environment so it behaves identically on macOS, Windows, GitHub Actions, and AWS Linux.

### 3.2 Virtual Machines vs. Containers

* **Analogy:** A **Virtual Machine (VM)** is like renting an entire **cargo ship** just to carry your goods—it brings its own engine, crew, and hull (a full Guest OS). A **Container** is a standardized **shipping container**—dozens of containers share the same ship's engine and hull (the **Host Linux Kernel**) while staying isolated from one another.
* **What it is:**
  * **Virtual Machine:** Runs a **Hypervisor** that emulates hardware and boots a complete Guest OS (kernel + drivers + userspace) for every app. Slow to boot (tens of seconds), heavy on RAM/disk (gigabytes).
  * **Container:** Runs directly on the **Host OS Kernel** using Linux kernel isolation features (**namespaces** for process/network/filesystem isolation, and **cgroups** for CPU/RAM limits). Starts in milliseconds and adds near-zero overhead.

### 3.3 Images and Containers

* **Analogy:** An **Image** is a **cookie cutter** (or a class definition in Python). A **Container** is a **cookie** (a running instance of that class). You can stamp out 10 identical containers from 1 image.
* **What it is:**
  * **Docker Image:** An immutable, read-only template built from stacked filesystem layers (e.g., `python:3.13-slim` + installed packages + your `src/`).
  * **Docker Container:** A running (or stopped) instance of an image with a thin, **ephemeral writable layer** on top. When you delete the container, anything written to that thin layer vanishes.

### 3.4 Dockerfiles

* **Analogy:** A **Dockerfile** is a **recipe card** that tells Docker, step by step, how to bake an image.
* **What it is:** A plain text file named `Dockerfile` with instructions like `FROM` (base image), `WORKDIR` (working directory), `COPY` (copy files in), `RUN` (execute build commands), `ENV` (set environment variables), `USER` (switch to non-root), and `CMD` (default startup command).

### 3.5 Layers and Layer Caching for Dependencies

* **Analogy:** Building an image is like **stacking Lego bricks**. If you change a brick near the *bottom* of the stack, you have to rebuild every brick above it. If you only change the *top* brick, the bottom bricks stay cached and untouched.
* **What it is:** Every `COPY` and `RUN` instruction creates a cached layer. If you `COPY . .` *before* running `uv sync`, then editing a single line in `src/main.py` invalidates the cache and forces Docker to re-download and re-install all Python packages! Instead, **copy `pyproject.toml` and `uv.lock` first**, run `uv sync`, and `COPY src/ ./src` *last*.

### 3.6 Volumes (Why Databases Need Named Volumes)

* **Analogy:** Container storage is like a **hotel whiteboard**—housekeeping wipes it clean when you check out (`docker rm`). A **Named Volume** is a **bank safe-deposit box** outside the hotel that persists even if the hotel is torn down and rebuilt.
* **What it is:**
  * **Ephemeral container layer:** Destroyed when the container is removed. Fine for stateless FastAPI app servers; **catastrophic for Postgres or Redis**.
  * **Bind Mount (`./src:/app/src`):** Maps a host folder directly into the container—great for local hot-reload development.
  * **Named Volume (`pgdata:/var/lib/postgresql/data`):** Managed by Docker on the host disk, survives `docker compose down`, and gives Postgres fast, reliable persistent storage.

### 3.7 Networks (Docker Bridge DNS)

* **Analogy:** Inside a container, `localhost` (`127.0.0.1`) means *"talk to myself"*—like dialing your own phone extension. Docker Compose puts all services on a shared **private office switchboard** (a bridge network) where you call teammates by their **service name**.
* **What it is:** Docker runs an internal DNS server on custom bridge networks. If your `compose.yaml` defines services named `postgres` and `redis`, your FastAPI app connects to:
  * `postgresql+asyncpg://app:secret@postgres:5432/appdb`
  * `redis://redis:6379/0`
  Using `localhost` inside the FastAPI container will fail with `Connection refused` because Postgres is in a *different* container!

### 3.8 Docker Compose (`compose.yaml`)

* **Analogy:** Running `docker run` four times with long flags is like **conducting four musicians individually**. `compose.yaml` is the **musical score** that starts, wires, and stops the whole orchestra with one command (`docker compose up`).
* **What it is:** A declarative YAML file defining multi-container applications (FastAPI API, Celery worker, Postgres, Redis), their networks, volumes, environment variables, and startup dependencies.

### 3.9 Health Checks (`HEALTHCHECK` and `service_healthy`)

* **Analogy:** Waiting for Postgres to start with `depends_on` alone is like **knocking on a restaurant door the second the lights turn on**—the chef hasn't even turned on the stove yet. A **health check** waits until the chef yells *"Kitchen is open!"*
* **What it is:** `depends_on` by default only waits for the container *process* to start, not for Postgres to finish initializing or accept TCP connections. Adding a `healthcheck` (`pg_isready`, `redis-cli ping`, or HTTP `/healthz`) plus `condition: service_healthy` ensures FastAPI and Celery only start once Postgres and Redis are truly ready.

### 3.10 Multi-Stage Builds with `uv`

* **Analogy:** When baking a cake, you use mixing bowls, measuring cups, and an oven—but you **don't serve the oven on the dinner plate**.
* **What it is:** A **multi-stage Dockerfile** uses a heavy **builder stage** (`ghcr.io/astral-sh/uv:python3.13-bookworm-slim` or `uv` binary + build tools) to resolve and compile Python dependencies into a `.venv`, then copies *only* `/app/.venv` and `src/` into a clean, tiny **`python:3.13-slim` runtime stage**. You get faster builds, smaller images (often 150 MB instead of 1 GB+), and a smaller attack surface.

### 3.11 Python Image Best Practices

* **`python:3.13-slim` vs. Alpine:** Always prefer `-slim` (Debian) over `-alpine` for Python backends.
* **Non-root user:** Containers run as `root` by default. Create a dedicated `appuser` and switch to `USER appuser` so an **RCE** (*Remote Code Execution*) bug in your app doesn't grant root inside the container.
* **`PYTHONUNBUFFERED=1`:** Forces Python to flush `stdout`/`stderr` immediately instead of buffering in memory, so FastAPI logs appear in `docker logs` in real time—especially if the container crashes.
* **PID 1 & `SIGTERM`:** Always use JSON exec-form `CMD ["uvicorn", ...]` instead of shell-form `CMD uvicorn ...` so Uvicorn receives `SIGTERM` directly and drains in-flight requests cleanly.

> **Deep Dive (Optional / Skim for Now): Why Alpine Breaks Python Wheels & How PID 1 Swallows `SIGTERM`**
>
> **1. Alpine (`musl`) vs. Debian (`glibc`):** Most pre-built Python binary wheels on PyPI (`manylinux`) are compiled against **glibc** (used by Debian/Ubuntu/`-slim`). Alpine Linux uses **musl libc**, which is incompatible with standard `manylinux` wheels (though `musllinux` wheels exist for some packages, many still lack them). When `uv` or `pip` can't find a matching wheel on Alpine, it falls back to downloading source tarballs and compiling C/Rust extensions (`pydantic-core`, `cryptography`, `asyncpg`, `numpy`) from scratch—requiring `gcc`, `musl-dev`, and `cargo`, turning a 10-second build into a 10-minute build and often producing a *larger* image than `python:3.13-slim`.
>
> **2. PID 1 and `SIGTERM`:** In Linux, **PID 1** (the first process in a container) has special signal-handling rules: the kernel ignores default `SIGTERM` handlers unless the process explicitly registers one. Worse, if you write shell-form `CMD uvicorn app.main:app`, Docker wraps it in `/bin/sh -c "uvicorn app.main:app"`. Here, `/bin/sh` is PID 1, and `/bin/sh` **does not forward `SIGTERM`** to child processes. When you run `docker stop`, Docker waits 10 seconds, gives up, and sends `SIGKILL`—killing Uvicorn mid-request and dropping client connections. Using exec-form `CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]` makes `uvicorn` PID 1 directly so it handles `SIGTERM` and shuts down gracefully.

### 3.12 Environment Configuration

* **Analogy:** Never **print your house key onto the front door** of every shipping container. Hand the key to the driver only when the container arrives at its destination.
* **What it is:** Never `COPY .env` into your Docker image—anyone who pulls the image from a registry can extract `.env` from the image layers. Exclude `.env` in `.dockerignore`, and inject secrets at **runtime** via `env_file:` in `compose.yaml` (local dev) or `environment` / Secrets Manager in production.

### 3.13 Container Security and Image Scanning

* **What it is:** Even slim base images contain OS packages (`openssl`, `glibc`, `zlib`) that occasionally have **CVEs** (*Common Vulnerabilities and Exposures*). Tools like **`trivy`** and **`docker scout`** scan your built image layers against vulnerability databases so you can catch critical CVEs in CI before deploying.

---

## 4. How It Works Under the Hood

### Multi-Stage `uv` Build & Docker Compose Network

Below is how a multi-stage `uv` Dockerfile produces a lean runtime image, and how Compose wires that image into an isolated bridge network with persistent named volumes:

```mermaid
flowchart LR
    subgraph Builder["Stage 1: Builder (uv + python:3.13-slim)"]
        B1["COPY pyproject.toml uv.lock"] --> B2["RUN uv sync --locked --no-install-project"]
        B2 --> B3["COPY src/ + uv sync --locked"]
    end

    subgraph Runtime["Stage 2: Runtime (python:3.13-slim)"]
        R1["COPY --from=builder /app/.venv"] --> R2["COPY --from=builder /app/src"]
        R2 --> R3["USER appuser + CMD uvicorn"]
    end

    Builder -->|"Clean .venv + src (no uv/gcc)"| Runtime
```

And at runtime under `docker compose up`, every service joins a shared bridge network with automatic DNS resolution:

```mermaid
flowchart TD
    Client["Host Browser / curl (localhost:8000)"] -->|"Port 8000:8000"| API["api (FastAPI + Uvicorn)"]

    subgraph Net["Docker Bridge Network (app-net)"]
        API -->|"postgresql+asyncpg://postgres:5432/app"| PG["postgres (PostgreSQL 16)"]
        API -->|"redis://redis:6379/0"| RD["redis (Redis 7)"]
        Worker["worker (Celery)"] -->|"redis://redis:6379/0"| RD
        Worker -->|"postgresql+asyncpg://postgres:5432/app"| PG
    end

    PG --- VolPG[("Named Volume: pgdata")]
    RD --- VolRD[("Named Volume: redisdata")]
```

---

## 5. Step-by-Step Code Examples

### 5.1 Project Layout and FastAPI `/healthz` Endpoint

Assume a `src/` layout managed by `uv`:

```text
my-fastapi-app/
├── pyproject.toml
├── uv.lock
├── .dockerignore
├── .env              # Local only, NEVER copied into image
├── Dockerfile
├── compose.yaml
└── src/
    └── app/
        ├── __init__.py
        ├── main.py
        └── worker.py
```

Let's write `src/app/main.py` with a `/healthz` endpoint that Docker's `HEALTHCHECK` and Compose can probe:

```python
import os
from contextlib import asynccontextmanager
from typing import Annotated

import redis.asyncio as redis
from fastapi import Depends, FastAPI, HTTPException, status


REDIS_URL = os.getenv("REDIS_URL", "redis://localhost:6379/0")
DATABASE_URL = os.getenv("DATABASE_URL", "postgresql+asyncpg://app:secret@localhost:5432/appdb")


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.redis = redis.from_url(REDIS_URL, decode_responses=True)
    yield
    await app.state.redis.aclose()


app = FastAPI(title="Containerized FastAPI", lifespan=lifespan)


async def get_redis() -> redis.Redis:
    return app.state.redis


@app.get("/healthz")
async def healthz(r: Annotated[redis.Redis, Depends(get_redis)]) -> dict[str, str]:
    try:
        await r.ping()
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Redis unavailable",
        ) from exc
    return {"status": "ok"}


@app.get("/")
async def root() -> dict[str, str]:
    return {"message": "Hello from Dockerized FastAPI!"}
```

### 5.2 `.dockerignore` (Critical for Security & Cache Speed)

Create `.dockerignore` in the project root so Docker never sends `.venv`, `.git`, or `.env` into the build context:

```text
.git
.gitignore
.venv
__pycache__
*.pyc
.pytest_cache
.env
.env.*
!.env.example
```

### 5.3 Production Multi-Stage `Dockerfile` with `uv`

This `Dockerfile` uses `ghcr.io/astral-sh/uv` in the builder stage, caches dependencies before copying `src/`, compiles bytecode for faster startup, runs as a non-root user, includes a `HEALTHCHECK`, and uses exec-form `CMD`:

```dockerfile
# syntax=docker/dockerfile:1

# --- Stage 1: Builder ---
FROM ghcr.io/astral-sh/uv:python3.13-bookworm-slim AS builder

ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy

WORKDIR /app

# 1. Copy ONLY lockfile and project manifest first for layer caching
COPY pyproject.toml uv.lock ./

# 2. Install dependencies into /app/.venv (without the project itself yet)
# --locked: fail if uv.lock is out of date; --no-install-project: deps only; --no-dev: omit dev tools
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --locked --no-install-project --no-dev

# 3. Now copy source code (changes here won't re-run step 2!)
COPY src/ ./src/

# 4. Install the project itself into /app/.venv (--no-editable: copy package into venv for runtime)
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --locked --no-dev --no-editable


# --- Stage 2: Runtime ---
FROM python:3.13-slim-bookworm AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PATH="/app/.venv/bin:$PATH"

WORKDIR /app

# Create a non-root user and group
RUN groupadd --system --gid 1001 appgroup && \
    useradd --system --uid 1001 --gid appgroup --no-create-home appuser

# Copy virtual environment and source code from builder
COPY --from=builder --chown=appuser:appgroup /app/.venv /app/.venv
COPY --from=builder --chown=appuser:appgroup /app/src /app/src

USER appuser

EXPOSE 8000

# Container-level health check using Python's stdlib (no curl needed!)
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/healthz')"]

# Exec-form CMD so uvicorn is PID 1 and handles SIGTERM gracefully
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
```

Notice two clever production touches here:
1. Using `python -c "import urllib.request; ..."` in `HEALTHCHECK` avoids installing `curl` into the runtime image, keeping the image smaller and with fewer CVEs.
2. Putting `/app/.venv/bin` on `PATH` means `CMD ["uvicorn", ...]` runs directly from the virtual environment without needing `uv` in the runtime stage.

### 5.4 `compose.yaml` (FastAPI + Postgres + Redis + Celery Worker)

```yaml
services:
  postgres:
    image: postgres:16-alpine
    restart: unless-stopped
    environment:
      POSTGRES_USER: ${POSTGRES_USER:-app}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:-secret}
      POSTGRES_DB: ${POSTGRES_DB:-appdb}
    volumes:
      - pgdata:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ${POSTGRES_USER:-app} -d ${POSTGRES_DB:-appdb}"]
      interval: 5s
      timeout: 5s
      retries: 5
    networks:
      - app-net

  redis:
    image: redis:7-alpine
    restart: unless-stopped
    command: ["redis-server", "--appendonly", "yes"]
    volumes:
      - redisdata:/data
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 5s
      timeout: 5s
      retries: 5
    networks:
      - app-net

  api:
    build:
      context: .
      dockerfile: Dockerfile
    restart: unless-stopped
    ports:
      - "8000:8000"
    env_file:
      - path: .env
        required: false  # Compose v2.24+: skip if .env hasn't been created yet
    environment:
      DATABASE_URL: postgresql+asyncpg://${POSTGRES_USER:-app}:${POSTGRES_PASSWORD:-secret}@postgres:5432/${POSTGRES_DB:-appdb}
      REDIS_URL: redis://redis:6379/0
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_healthy
    networks:
      - app-net

  worker:
    build:
      context: .
      dockerfile: Dockerfile
    restart: unless-stopped
    command: ["celery", "-A", "app.worker:celery_app", "worker", "--loglevel=info"]
    env_file:
      - path: .env
        required: false  # Compose v2.24+: skip if .env hasn't been created yet
    environment:
      DATABASE_URL: postgresql+asyncpg://${POSTGRES_USER:-app}:${POSTGRES_PASSWORD:-secret}@postgres:5432/${POSTGRES_DB:-appdb}
      REDIS_URL: redis://redis:6379/0
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_healthy
    networks:
      - app-net

volumes:
  pgdata:
  redisdata:

networks:
  app-net:
    driver: bridge
```

### 5.5 Scanning Your Image for Vulnerabilities (`trivy` & `docker scout`)

Build and scan your image before pushing it to a registry:

```bash
# Build the image
docker build -t my-fastapi-app:0.1.0 .

# Scan with Trivy (fails if HIGH or CRITICAL CVEs are found)
trivy image --severity HIGH,CRITICAL my-fastapi-app:0.1.0

# Or scan with Docker Scout (built into modern Docker CLI)
docker scout cves my-fastapi-app:0.1.0
```

---

## 6. Common Beginner Mistakes

1. **Copying the whole repo before installing dependencies:** Writing `COPY . .` then `RUN uv sync` breaks layer caching—every single Python file edit forces a full dependency reinstall. Always copy `pyproject.toml` and `uv.lock` first.
2. **Using `localhost` to connect to Postgres/Redis inside Docker:** Inside the `api` container, `localhost:5432` refers to the `api` container itself. Use the Compose service hostname: `postgres:5432` and `redis:6379`.
3. **Forgetting a named volume for Postgres:** Running Postgres without `pgdata:/var/lib/postgresql/data` wipes your entire database every time `docker compose down` runs.
4. **Baking `.env` into the image:** If `.env` isn't in `.dockerignore` and you run `COPY . .`, your database passwords and API keys are permanently embedded in the image layers.
5. **Using shell-form `CMD uvicorn ...`:** Spawns `/bin/sh` as PID 1, swallowing `SIGTERM` and causing 10-second `SIGKILL` delays on every deployment. Always use exec-form `CMD ["uvicorn", ...]`.
6. **Picking `python:3.13-alpine` by default:** Triggers `musl` wheel mismatches and slow C/Rust builds. Use `python:3.13-slim-bookworm`.

---

## 7. Real-World Usage

- **Identical Dev-to-Prod Parity:** Engineers run `docker compose up --watch` locally (with Postgres, Redis, and Celery) and ship the exact same `Dockerfile` image to AWS ECS Fargate, Google Cloud Run, or Kubernetes.
- **Image Size Optimization:** Switching from a single-stage `python:3.13` image (~1.05 GB) to a multi-stage `uv` + `python:3.13-slim-bookworm` image (~160–220 MB) cuts CI push/pull times and ECS container startup latency by 5x.
- **CI Security Gates:** Production teams run `trivy image --exit-code 1 --severity CRITICAL` in GitHub Actions so vulnerable OS packages never reach production registries.

---

## 8. Quick Cheat Sheet

| Concept / Command | What It Does |
| :--- | :--- |
| `docker build -t app:latest .` | Build an image from `Dockerfile` in current directory |
| `docker compose up -d --build` | Rebuild and start all Compose services in background |
| `docker compose logs -f api` | Stream live logs from the `api` service |
| `docker compose down` | Stop and remove containers/networks (keeps named volumes) |
| `docker compose down -v` | Stop and **delete named volumes** (wipes DB data!) |
| `docker exec -it <id> sh` | Open a shell inside a running container for debugging |
| `PYTHONUNBUFFERED=1` | Flush Python logs immediately to Docker `stdout` |
| `CMD ["uvicorn", ...]` | Exec-form so Uvicorn is PID 1 and handles `SIGTERM` |
| `condition: service_healthy` | Wait for `healthcheck` to pass before starting dependent service |
| `trivy image <tag>` | Scan image layers for OS and Python CVEs |

---

## 9. Practice Exercises

1. **Layer Cache Test:** Build the multi-stage `Dockerfile` from Section 5.3, then add a comment to `src/app/main.py` and run `docker build` again. Observe which layers say `CACHED` and confirm `uv sync --locked --no-install-project` is skipped.
2. **Compose Networking & Persistence:** Run `docker compose up -d`, insert a row into Postgres, run `docker compose down`, then `docker compose up -d` again. Verify the row is still there because of the `pgdata` named volume.
3. **Graceful Shutdown Check:** Run `docker compose stop api` and watch the logs. Verify Uvicorn logs `Shutting down` immediately rather than hanging for 10 seconds.

---

## 10. Mastery Checkpoint

Before moving on, make sure you can answer:
- [ ] Why do containers start in milliseconds compared to virtual machines?
- [ ] Why must `pyproject.toml` and `uv.lock` be copied *before* `src/` in a `Dockerfile`?
- [ ] Why does `localhost:6379` fail inside a FastAPI container when Redis is in another container?
- [ ] What happens to Postgres data on `docker compose down` if you forget a named volume?
- [ ] Why do we use `python:3.13-slim` instead of Alpine, and exec-form `CMD` instead of shell-form?

---

> **Next:** [Chapter 8: Deployment and Infrastructure →](./ch08-deployment-and-infrastructure.md)
