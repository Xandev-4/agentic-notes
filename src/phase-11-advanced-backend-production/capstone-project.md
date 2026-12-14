# Phase 11 Capstone Project: Containerized Production FastAPI Platform

> **Navigation:** [← Chapter 10: Performance and Scaling](./ch10-performance-and-scaling.md) | [Phase 11 Home](./README.md)

## Goal
Deploy a containerized **FastAPI** production stack with PostgreSQL, Redis, Celery workers, WebSocket/SSE live status updates, automated tests, GitHub Actions CI/CD, structured logs, Prometheus metrics, OpenTelemetry traces, and a load-test report.

## Requirements Checklist
- [ ] **Multi-stage Dockerfile and Docker Compose stack:** Multi-stage `uv` build (`python:3.13-slim`, non-root user, `PYTHONUNBUFFERED=1`), Compose services for `api`, `worker`, `postgres`, `redis`, `prometheus`, and `grafana` (with healthchecks).
- [ ] **Celery workers with retries and idempotent tasks:** Enqueue jobs from FastAPI `POST /jobs`, handle `acks_late=True`, exponential backoff retries, and Redis idempotency guards.
- [ ] **WebSocket or SSE live status updates backed by Redis:** Worker publishes progress to Redis Pub/Sub; FastAPI streams live job updates to clients over WebSocket or SSE.
- [ ] **GitHub Actions pipeline (`test`, `build`, `push`, `deploy`):** Runs `ruff`, `mypy`, `pytest` against Postgres/Redis services, builds Docker image, and pushes to GHCR/ECR.
- [ ] **Structured logs, Prometheus metrics, and OpenTelemetry traces:** `structlog` JSON logs with correlation/trace IDs, `/metrics` endpoint, and OTel FastAPI + SQLAlchemy + Redis instrumentation.
- [ ] **Load-test report identifying the first bottleneck:** Run `k6` or `locust`, capture `p50`/`p95`/`p99` latency + RPS, profile with `py-spy`, and document the bottleneck and fix.

---

## Suggested Project Structure
```text
prod-fastapi-platform/
├── pyproject.toml
├── Dockerfile
├── compose.yaml
├── .github/workflows/cd.yml
├── loadtest/
│   ├── k6_script.js
│   └── REPORT.md
├── src/
│   └── app/
│       ├── main.py          # FastAPI app, lifespan, OTel + Prometheus, WS/SSE routes
│       ├── worker.py        # Celery app + idempotent retryable tasks
│       ├── db.py            # Async SQLAlchemy 2.0 + Redis pool
│       └── observability.py # structlog + OpenTelemetry setup
└── tests/
    └── test_jobs_api.py
```

---

> **Next Phase:** [Phase 12: AI Foundations and LLM Architecture →](../phase-12-ai-foundations-llm-architecture/README.md)
