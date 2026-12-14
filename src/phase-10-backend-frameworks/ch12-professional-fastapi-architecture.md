# Chapter 12: Professional FastAPI Architecture

> **Navigation:** [← Chapter 11: Testing FastAPI APIs](./ch11-testing-fastapi-apis.md) | [Phase 10 Home](./README.md) | [Capstone Project →](./capstone-project.md)

---

## 1. Introduction

Putting every route, SQLAlchemy model, business rule, and Redis call inside one giant `main.py` works for a 100-line prototype, but it quickly turns into a tangled mess when a team of engineers ships features every week. On the other hand, blindly copying enterprise Java folder hierarchies into a 3-endpoint microservice is just as painful.

In this final chapter of Phase 10, you will learn how to structure real-world, maintainable FastAPI backends—knowing both **what** clean architecture layers look like and **when** to introduce them.

By the end of this chapter, you will clearly understand:
- **Modular FastAPI applications:** domain-based vs. layer-based package layouts.
- **Routers, services, and repositories** (and strict separation of concerns).
- **ORM models vs. Pydantic schemas** (why you never leak database models as API contracts).
- **Dependency wiring** (`core/deps.py` + `Annotated`) and **core configuration** (`pydantic-settings`).
- **Database layer** and **infrastructure layer** (Redis, S3, LLM/HTTP clients).
- **Clean Architecture** principles and **domain events** (in-process vs. transactional outbox).
- **API versioning strategies** (`/api/v1` vs. headers) and **project templates**.
- **Error-handling strategy:** domain exceptions → global `@app.exception_handler` → **RFC 9457** (`application/problem+json`).
- **Avoiding overengineering:** start simple and extract layers only when complexity demands it.

---

## 2. Prerequisites

Before starting this chapter, you should be comfortable with:
- `APIRouter`, `Annotated`, and `Depends` from Chapters 2–3.
- Pydantic v2 schemas and RFC 9457 Problem Details from Chapter 4.
- Async SQLAlchemy 2.0, repositories, and Unit of Work from Chapter 9.
- Testing with `dependency_overrides` from Chapter 11.

---

## 3. Simple Point-by-Point Explanations

### 3.1 Modular FastAPI Applications: Layer-Based vs. Domain-Based

**Everyday analogy:** Imagine organizing a supermarket. You can group everything by **shelf type** ("all canned goods together, all frozen goods together" = *layer-based*), or by **meal/department** ("bakery", "deli", "pharmacy", each with its own shelves and counter = *domain-based*).

1. **Layer-based (great for small-to-medium apps, 1–10 models):**
   ```text
   src/app/
   ├── core/          # config.py, deps.py, exceptions.py, security.py
   ├── db/            # session.py, base.py
   ├── models/        # SQLAlchemy ORM models
   ├── schemas/       # Pydantic v2 request/response DTOs
   ├── repositories/  # Data-access queries
   ├── services/      # Business logic
   └── api/v1/        # APIRouters
   ```
2. **Domain-based / feature-sliced (great for large apps & multiple teams):**
   ```text
   src/app/
   ├── core/          # Shared config, deps, exceptions, infra clients
   ├── users/         # router.py, schemas.py, service.py, repository.py, models.py
   ├── billing/       # router.py, schemas.py, service.py, repository.py, models.py
   └── orders/        # router.py, schemas.py, service.py, repository.py, models.py
   ```
   Domain-based packaging keeps everything related to `orders` in one folder so you don't jump across 6 directories to change one feature.

---

### 3.2 Routers, Services, and Repositories (Separation of Concerns)

**Everyday analogy:** In a restaurant:
- **Router (`api/`)** is the **waiter**: takes the HTTP order, validates the menu item (Pydantic), and delivers the plate (JSON). It never cooks or washes dishes.
- **Service (`services/`)** is the **head chef**: enforces business rules ("is the item in stock?", "apply 10% discount", "emit an `OrderPlaced` event"). It never writes raw SQL or HTTP status codes.
- **Repository (`repositories/`)** is the **pantry clerk**: fetches and saves rows in PostgreSQL using SQLAlchemy 2.0. It knows nothing about HTTP or business discounts.

This **separation of concerns** means you can unit-test your Service without HTTP, swap PostgreSQL queries in your Repository without touching business rules, and reuse the same Service from both an HTTP router and a background worker!

---

### 3.3 ORM Models vs. Pydantic Schemas

**Everyday analogy:** Your passport (`ORM model`) has internal government numbers and stamps you should *never* hand to a coffee shop. You show a simple coffee loyalty card (`Pydantic schema`) with only your name and points.

Never return a SQLAlchemy ORM model directly without a strict Pydantic `response_model` (or explicit schema mapping), because:
1. **Security leaks:** An ORM `User` model often has `hashed_password`, `is_superuser`, or `internal_notes`.
2. **Lazy-loading crashes:** In Async SQLAlchemy, accessing an unloaded relationship during JSON serialization raises `MissingGreenlet`.
3. **Coupling:** Renaming a DB column shouldn't silently break your public mobile API contract.

---

### 3.4 Dependency Wiring (`core/deps.py` + `Annotated`) & Core Config (`pydantic-settings`)

- **`core/deps.py` + `Annotated`:** Instead of repeating `db: AsyncSession = Depends(get_db)` and `user: User = Depends(get_current_user)` in 40 endpoints, define reusable type aliases once:

```python
DbSession = Annotated[AsyncSession, Depends(get_db)]
CurrentUser = Annotated[User, Depends(get_current_user)]
```

Your route signatures stay clean: `async def create_order(body: OrderCreate, db: DbSession, user: CurrentUser):`.
- **Core configuration (`pydantic-settings`):** Load `.env` and environment variables once into a typed, validated `Settings(BaseSettings)` singleton cached with `@lru_cache`, so missing secrets fail fast at startup instead of at 3 a.m. in production.

---

### 3.5 Database Layer & Infrastructure Layer

- **Database layer (`db/`):** Owns the async `create_async_engine`, `async_sessionmaker`, declarative `Base`, and `get_db()` generator.
- **Infrastructure layer (`infra/`):** Wraps external I/O clients behind clean interfaces:
  - **Redis** (`redis.asyncio`) for caching, rate limiting, and Pub/Sub.
  - **S3 / Object Storage** (`aioboto3` / presigned URLs) for file uploads.
  - **LLM / External HTTP clients** (`httpx.AsyncClient` initialized in `lifespan` with timeouts & retries).

---

### 3.6 Clean Architecture & Domain Events (In-Process vs. Outbox)

**Everyday analogy:** Clean Architecture is like a castle with concentric rings: your core **domain rules** sit in the center and *never* import FastAPI, SQLAlchemy, or Redis. The outer rings (HTTP routers, SQLAlchemy repositories, S3 adapters) depend inward on the domain—never the other way around.

> **Deep Dive (Optional / Skim for Now):**
> When an important business action happens (e.g., `OrderPaid`), **Domain Events** decouple side effects (sending an email, updating analytics) from the main transaction:
> - **In-process events** (e.g., FastAPI `BackgroundTasks` or an in-memory dispatcher): Simple and fast, but if the process crashes right after `db.commit()`, the email is lost forever.
> - **Transactional Outbox pattern:** Inside the *exact same* DB transaction as `INSERT INTO orders`, you `INSERT INTO outbox_events (event_type, payload)`. A background worker reliably polls/streams `outbox_events` and publishes to Kafka/RabbitMQ/email—guaranteeing **at-least-once delivery** with zero dual-write bugs.

---

### 3.7 API Versioning Strategies & Project Templates

- **URI path versioning (`/api/v1/...`, `/api/v2/...`):** The most common, explicit, and cache-friendly strategy in FastAPI. Mount `v1_router` under `app.include_router(v1_router, prefix="/api/v1")`.
- **Header versioning (`Accept: application/vnd.myapi.v2+json` or `X-API-Version: 2`):** Keeps URLs clean, but harder to test in browsers and Swagger UI.
- **Project templates:** Teams standardize on a `src/` layout with `pyproject.toml` (`uv`), `ruff`, `mypy`/`pyright`, `alembic/`, `tests/`, and `Dockerfile` (such as FastAPI's official full-stack template or an internal company cookiecutter).

---

### 3.8 Error-Handling Strategy: Domain Exceptions → Global `@app.exception_handler` → RFC 9457

**Everyday analogy:** Your head chef (`Service`) shouldn't know HTTP status codes (`404` or `409`). The chef simply yells `"OrderNotFound!"` (a pure Python **domain exception**). The front-of-house manager (`@app.exception_handler`) translates that into a polite, standardized **RFC 9457** `application/problem+json` response for the customer.

1. Services raise **domain exceptions** (`InsufficientStockError`, `OrderNotFoundError`).
2. A global `@app.exception_handler(DomainError)` catches them and returns **RFC 9457 Problem Details** (`type`, `title`, `status`, `detail`, `instance`) with `Content-Type: application/problem+json`.
3. Routers stay 100% free of repetitive `try ... except` blocks!

---

### 3.9 Avoiding Overengineering

**Everyday analogy:** Don't buy an 18-wheeler semi-truck just to pick up groceries.

Start simple:
1. **Stage 1 (Prototype / Small service):** Routers + Pydantic schemas + `get_db` directly in routes.
2. **Stage 2 (Growing app):** Extract a **Service** when business logic gets non-trivial or is shared across routes/tasks.
3. **Stage 3 (Complex queries / multiple stores):** Extract **Repositories**, **Domain Events**, and **Clean Architecture** boundaries only when the codebase and team size justify the extra files.

---

## 4. Visual / Mental Model

```mermaid
flowchart TD
    Client["HTTP Client"] -->|"POST /api/v1/orders"| Router["APIRouter (v1) + core/deps.py (Annotated)"]
    Router -->|"Validates OrderCreate DTO"| Service["Service Layer (Business Rules)"]
    Service -->|"Raises DomainError"| Handler["Global @app.exception_handler"]
    Handler -->|"RFC 9457 application/problem+json"| Client
    Service -->|"Calls"| Repo["Repository / DB Layer (AsyncSession + ORM)"]
    Service -->|"Calls"| Infra["Infrastructure Layer (Redis, S3, httpx)"]
    Service -->|"Optional"| Events["Domain Events (In-Process / Outbox)"]
    Repo -->|"Maps ORM -> Pydantic OrderOut"| Router
    Router -->|"201 Created JSON"| Client
```

---

## 5. Complete Code Examples

### Example 1: `pydantic-settings` + `core/deps.py` (`Annotated`) + Domain Exceptions → RFC 9457

```python
from functools import lru_cache
from typing import Annotated

from fastapi import Depends, FastAPI, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "Orders API"
    database_url: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/app"
    redis_url: str = "redis://localhost:6379/0"


@lru_cache
def get_settings() -> Settings:
    return Settings()


# --- Domain Exceptions (zero HTTP coupling) ---
class DomainError(Exception):
    status_code: int = 400
    error_type: str = "about:blank"
    title: str = "Domain Error"

    def __init__(self, detail: str) -> None:
        self.detail = detail
        super().__init__(detail)


class InsufficientStockError(DomainError):
    status_code = 409
    error_type = "https://api.example.com/errors/insufficient-stock"
    title = "Insufficient Stock"


# --- Clean Service & Repository ---
class OrderRepository:
    async def get_stock(self, sku: str) -> int:
        # Real app queries AsyncSession here
        return 3 if sku == "WIDGET-1" else 0


class OrderService:
    def __init__(self, repo: OrderRepository) -> None:
        self.repo = repo

    async def place_order(self, sku: str, qty: int) -> dict[str, str | int]:
        available = await self.repo.get_stock(sku)
        if qty > available:
            raise InsufficientStockError(
                f"Requested {qty} of {sku}, but only {available} available."
            )
        return {"sku": sku, "quantity": qty, "status": "confirmed"}


# --- Dependency Wiring (core/deps.py) ---
def get_order_service() -> OrderService:
    return OrderService(repo=OrderRepository())


AppSettings = Annotated[Settings, Depends(get_settings)]
OrderSvc = Annotated[OrderService, Depends(get_order_service)]


# --- App & Global RFC 9457 Exception Handler ---
app = FastAPI(title="Clean Architecture Demo")


@app.exception_handler(DomainError)
async def domain_error_handler(request: Request, exc: DomainError) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        media_type="application/problem+json",
        content={
            "type": exc.error_type,
            "title": exc.title,
            "status": exc.status_code,
            "detail": exc.detail,
            "instance": str(request.url.path),
        },
    )


class OrderCreate(BaseModel):
    sku: str = Field(min_length=3)
    quantity: int = Field(ge=1)


class OrderOut(BaseModel):
    sku: str
    quantity: int
    status: str


@app.post("/api/v1/orders", response_model=OrderOut, status_code=201)
async def create_order(
    body: OrderCreate,
    service: OrderSvc,
    settings: AppSettings,
) -> dict[str, str | int]:
    return await service.place_order(body.sku, body.quantity)
```

---

## 6. Common Beginner Mistakes

1. **Putting SQLAlchemy queries directly inside routers:** Makes routes impossible to unit-test without HTTP and duplicates query logic across endpoints.
2. **Returning ORM models directly without a Pydantic `response_model`:** Risks leaking sensitive fields (`hashed_password`) and triggering `MissingGreenlet` errors on lazy relationships.
3. **Raising `HTTPException` inside the Service layer:** Couples your business logic to HTTP. Raise domain exceptions instead and translate them in `@app.exception_handler`.
4. **Overengineering day one:** Creating 12 abstract base classes and 5 repository interfaces for a 2-table CRUD service slows everyone down. Add layers when real complexity appears.

---

## 7. Real-World Usage

- **Multi-team scaling:** Feature-sliced modules (`users/`, `billing/`, `orders/`) let squads own their vertical slice end-to-end with minimal merge conflicts.
- **Zero-boilerplate routes:** `Annotated` aliases in `core/deps.py` + global `@app.exception_handler` keep routers to 5–10 readable lines.

---

## 8. Quick Cheat Sheet

| Concept / File | Responsibility |
| :--- | :--- |
| `api/v1/*.py` (`APIRouter`) | HTTP parsing, Pydantic validation, calling Services |
| `services/*.py` | Pure business rules, raising `DomainError` |
| `repositories/*.py` | SQLAlchemy 2.0 queries, returning ORM/domain objects |
| `schemas/*.py` | Pydantic v2 public API contracts (never leak ORM!) |
| `core/config.py` | `pydantic-settings` `BaseSettings` + `@lru_cache` |
| `core/deps.py` | `Annotated[..., Depends(...)]` wiring aliases |
| `infra/` | Redis, S3, shared `httpx.AsyncClient` adapters |
| `@app.exception_handler` | Maps `DomainError` → RFC 9457 `application/problem+json` |

---

## 9. Practice Exercises

1. **Refactor to Layers:** Take a single-file FastAPI app from an earlier chapter and split it into `core/config.py`, `core/deps.py`, `schemas.py`, `repository.py`, `service.py`, and `router.py` mounted under `/api/v1`.
2. **RFC 9457 Error Handler:** Add a `NotFoundError(DomainError)` (`status_code = 404`) and verify that raising it from a Service returns `Content-Type: application/problem+json` with `type`, `title`, `status`, `detail`, and `instance`.
3. **Settings Validation:** Remove a required variable from `.env` and confirm `pydantic-settings` fails immediately at app startup with a clear `ValidationError`.

---

## 10. Mastery Checkpoint

Before moving on to the Phase 10 Capstone Project, make sure you can answer **yes** to every item:

- [ ] Can I compare domain-based vs. layer-based FastAPI project layouts?
- [ ] Do I understand the distinct responsibilities of routers, services, repositories, and infrastructure adapters?
- [ ] Can I explain why ORM models must not be leaked directly as API contracts?
- [ ] Can I wire dependencies cleanly using `core/deps.py` + `Annotated` and load config with `pydantic-settings`?
- [ ] Do I know how domain exceptions map to RFC 9457 via `@app.exception_handler`?
- [ ] Can I recognize when to keep an app simple vs. when to introduce Clean Architecture & outbox events?

---

> **Next:** [Phase 10 Capstone Project →](./capstone-project.md)
