# Phase 10 Capstone Project: Production-Style FastAPI Project Management API

> **Navigation:** [← Chapter 12: Professional FastAPI Architecture](./ch12-professional-fastapi-architecture.md) | [Phase 10 Home](./README.md)

## Goal
Build a complete, production-style **FastAPI Project Management API** with authentication, RBAC permissions, PostgreSQL (Async SQLAlchemy 2.0), Redis caching & rate limiting, Alembic migrations, structured logging with Request IDs, auto-generated OpenAPI docs, and a full `pytest` suite running in CI.

## Requirements Checklist
- [ ] **FastAPI + Async SQLAlchemy 2.0 + Alembic:** Modular `src/` layout with routers, services, repositories, and clean migrations.
- [ ] **JWT authentication with refresh-token rotation and RBAC:** Argon2 password hashing, short-lived access tokens, rotating refresh tokens stored/revoked in Redis or Postgres, and `Depends(require_role(...))` permissions.
- [ ] **Redis caching and rate limiting:** Cache-aside project/task reads with explicit invalidation, plus sliding-window rate limiting.
- [ ] **Structured logging with Request IDs:** Pure ASGI Request-ID middleware + `contextvars` + `structlog` JSON logs.
- [ ] **Auto-generated OpenAPI documentation:** Rich summaries, tags, response models, and RFC 9457 error schemas visible in `/docs` and `/redoc`.
- [ ] **Full `pytest` suite running in CI:** `httpx.AsyncClient` + `ASGITransport`, `dependency_overrides`, transaction rollback / Testcontainers, and GitHub Actions workflow.

---

## Suggested Project Structure
```text
project-api/
├── pyproject.toml
├── alembic.ini
├── alembic/
├── .github/workflows/ci.yml
├── src/
│   └── project_api/
│       ├── __init__.py
│       ├── main.py              # FastAPI app, lifespan, pure ASGI middleware, routers
│       ├── core/
│       │   ├── config.py        # pydantic-settings
│       │   ├── logging.py       # structlog + contextvars request_id
│       │   ├── security.py      # Argon2 + JWT access/refresh + RBAC deps
│       │   └── errors.py        # RFC 9457 Problem Details exception handlers
│       ├── db/
│       │   ├── session.py       # AsyncEngine, async_sessionmaker, get_db
│       │   └── redis.py         # redis.asyncio pool + get_redis
│       ├── models/              # SQLAlchemy 2.0 ORM models
│       ├── schemas/             # Pydantic v2 request/response DTOs
│       ├── repositories/        # Data access (selectinload, keyset pagination)
│       ├── services/            # Business logic
│       └── api/v1/              # APIRouter endpoints (auth, projects, tasks)
└── tests/
    ├── conftest.py
    ├── test_auth.py
    └── test_projects.py
```

---

> **Next Phase:** [Phase 11: Advanced Backend and Production Engineering →](../phase-11-advanced-backend-production/README.md)
