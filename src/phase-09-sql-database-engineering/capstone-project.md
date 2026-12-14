# Phase 9 Capstone Project: Task Management Backend Database & Redis Layer

> **Navigation:** [← Chapter 11: Redis Fundamentals](./ch11-redis-fundamentals.md) | [Phase 9 Home](./README.md)

## Goal
Build a production-grade **task management database layer** (ready to plug directly into **FastAPI**) with users, projects, tasks, memberships, permissions, justified indexes, Alembic migrations, serialization-retry transactions, Redis caching, a repeatable seed script, and real-PostgreSQL `pytest` tests.

## Requirements Checklist
- [ ] **SQLAlchemy 2.0 models and Alembic migrations:** Async `Mapped[]` / `mapped_column` models for `User`, `Project`, `Membership` (with `role` permissions), and `Task`, plus clean Alembic migration scripts.
- [ ] **Indexes justified with `EXPLAIN ANALYZE` output:** Documented composite/partial indexes (e.g., `(project_id, status)` or partial index on active tasks) with before/after `EXPLAIN (ANALYZE, BUFFERS)` results.
- [ ] **Transactional operations with retry on serialization failure:** E.g., transferring project ownership or updating task counts under `REPEATABLE READ` / `SERIALIZABLE` with backoff retry on SQLSTATE `40001`.
- [ ] **Redis cache-aside layer with explicit invalidation:** Cache project/task reads in `redis.asyncio` with TTL and explicit invalidation on writes.
- [ ] **Repeatable seed script & `pytest` suite against a real PostgreSQL container:** Using `testcontainers[postgres]` (or Docker Compose Postgres) + `pytest-asyncio`.
- [ ] **FastAPI Integration (Bonus / Recommended):** Wire `lifespan` (engine + Redis pool) and `Depends(get_db)` / `Depends(get_redis)` into minimal FastAPI endpoints (`POST /projects`, `GET /projects/{id}/tasks`).

---

## Suggested Project Layout
```text
taskdb/
├── pyproject.toml
├── alembic.ini
├── alembic/
│   └── versions/
├── docs/
│   └── explain_analyze_notes.md   # Before/after EXPLAIN (ANALYZE, BUFFERS) output
├── src/
│   └── taskdb/
│       ├── __init__.py
│       ├── db.py                  # AsyncEngine, async_sessionmaker(expire_on_commit=False)
│       ├── models.py              # User, Project, Membership, Task
│       ├── cache.py               # Redis cache-aside + explicit invalidation
│       ├── repositories.py        # Queries (selectinload, keyset pagination, retry tx)
│       ├── seed.py                # Idempotent seed script
│       └── api.py                 # FastAPI lifespan + Depends wiring
└── tests/
    ├── conftest.py                # Testcontainers PostgreSQL + Redis fixtures
    └── test_repositories.py
```

---

> **Next Phase:** [Phase 10: Backend Frameworks: FastAPI, Django, and Flask →](../phase-10-backend-frameworks/README.md)
