# Phase 10: FastAPI Mastery & Production Backend Engineering

**Goal:** Master **FastAPI** end-to-end — from routing, Pydantic v2 validation, dependency injection, security, WebSockets/SSE, and background tasks to database integration, Starlette/Uvicorn internals, testing, and Clean Architecture.

> **100% FastAPI Focus:** Every chapter, diagram, and production pattern in this phase is dedicated exclusively to **FastAPI** (with Starlette, Pydantic v2, Uvicorn, Async SQLAlchemy 2.0, and Redis).

---

## Chapters

| # | Chapter | What You'll Learn | Notes |
| :---: | :--- | :--- | :--- |
| 1 | [FastAPI & ASGI Introduction](./ch01-fastapi-and-asgi-introduction.md) | Why FastAPI, ASGI vs. raw sockets, `uvicorn`/`gunicorn`/`Granian`, install, first app, `fastapi dev`, sync vs. `async def` | [Read Chapter 1](./ch01-fastapi-and-asgi-introduction.md) |
| 2 | [FastAPI Routing and Requests](./ch02-fastapi-routing-and-requests.md) | `FastAPI` app, HTTP methods, `Path`/`Query`/Pydantic bodies, headers/cookies/forms, `APIRouter`, versioning, `response_model` | [Read Chapter 2](./ch02-fastapi-routing-and-requests.md) |
| 3 | [Dependency Injection, Middleware and Lifecycle](./ch03-dependency-injection-middleware-and-lifecycle.md) | `Depends`, sub-dependencies, `yield` deps, `Annotated`, `lifespan`, pure ASGI middleware, CORS/GZip, Request IDs, `BackgroundTasks` | [Read Chapter 3](./ch03-dependency-injection-middleware-and-lifecycle.md) |
| 4 | [Validation and Serialization](./ch04-validation-and-serialization.md) | Boundary validation, `Field`/`Query`/`Path`/`Body`, DTOs, validators, RFC 9457 errors, OpenAPI/Swagger/ReDoc, `orjson`/`msgspec` | [Read Chapter 4](./ch04-validation-and-serialization.md) |
| 5 | [Request and Response Handling](./ch05-request-and-response-handling.md) | Custom responses, `UploadFile`, `StreamingResponse`, SSE, pagination, ETag caching, S3 presigned URLs, WebSockets intro, Jinja2 | [Read Chapter 5](./ch05-request-and-response-handling.md) |
| 6 | [Authentication and Security](./ch06-authentication-and-security.md) | Argon2/bcrypt, JWT access/refresh rotation, `OAuth2PasswordBearer`, OAuth 2.0/OIDC, RBAC, API keys, OWASP Top 10, CSRF/XSS/SSRF | [Read Chapter 6](./ch06-authentication-and-security.md) |
| 7 | [FastAPI WebSockets, SSE & Real-Time Streaming](./ch07-fastapi-websockets-and-streaming.md) | `WebSocket` lifecycle, connection managers & rooms, WS auth, Redis Pub/Sub scaling, SSE for AI token streaming, backpressure | [Read Chapter 7](./ch07-fastapi-websockets-and-streaming.md) |
| 8 | [FastAPI Background Tasks & Production Patterns](./ch08-fastapi-background-tasks-and-patterns.md) | `BackgroundTasks` vs. task queues, shared `httpx.AsyncClient`, retries/circuit breakers, idempotency keys, HMAC webhooks, health probes | [Read Chapter 8](./ch08-fastapi-background-tasks-and-patterns.md) |
| 9 | [FastAPI Database Integration](./ch09-fastapi-database-integration.md) | Repository & service layers, `Depends(get_db)`, Async SQLAlchemy 2.0, Alembic, keyset pagination, soft deletes, UoW, Beanie, Redis | [Read Chapter 9](./ch09-fastapi-database-integration.md) |
| 10 | [FastAPI & Starlette Internals](./ch10-fastapi-and-starlette-internals.md) | ASGI `scope`/`receive`/`send`, Starlette stack, dependency graph (`AsyncExitStack`), request lifecycle, `uvicorn`/`h11`, `anyio` threadpool | [Read Chapter 10](./ch10-fastapi-and-starlette-internals.md) |
| 11 | [Testing FastAPI APIs](./ch11-testing-fastapi-apis.md) | `TestClient` vs. `httpx.AsyncClient` + `ASGITransport`, `dependency_overrides`, Testcontainers, `polyfactory`, `respx`, Schemathesis, CI | [Read Chapter 11](./ch11-testing-fastapi-apis.md) |
| 12 | [Professional FastAPI Application Architecture](./ch12-professional-fastapi-architecture.md) | Modular routers/services/repositories, models vs. schemas, `pydantic-settings`, Clean Architecture, domain events, error strategy | [Read Chapter 12](./ch12-professional-fastapi-architecture.md) |

---

## Capstone Project

- [Phase 10 Capstone: Production-Style FastAPI Project Management API](./capstone-project.md)
