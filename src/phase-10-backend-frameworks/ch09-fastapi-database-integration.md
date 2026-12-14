# Chapter 9: FastAPI Database Integration

> **Navigation:** [← Chapter 8: FastAPI Background Tasks & Production Patterns](./ch08-fastapi-background-tasks-and-patterns.md) | [Phase 10 Home](./README.md) | [Chapter 10: FastAPI & Starlette Internals →](./ch10-fastapi-and-starlette-internals.md)

---

## 1. Introduction

FastAPI intentionally does **not** ship with a built-in ORM—which is a superpower. You can pair it cleanly with **Async SQLAlchemy 2.0** for relational databases (PostgreSQL), **Beanie** for MongoDB, and **Redis** for high-speed caching, all wired together with FastAPI's `Depends` system.

In this chapter, you'll learn how to structure database access with the **Repository**, **Service**, and **Unit of Work** patterns, manage **AsyncEngine** connection pools and per-request `AsyncSession` transactions, run **Alembic** migrations, implement **keyset/cursor pagination** and **soft deletes**, eliminate **N+1 queries**, write **rollback test fixtures**, integrate **Beanie** (MongoDB) in `lifespan`, and add **Redis caching** in FastAPI handlers.

---

## 2. Prerequisites

- [Chapter 3: Dependency Injection, Middleware and Lifecycle](./ch03-dependency-injection-middleware-and-lifecycle.md) — `yield` dependencies (`Depends(get_db)`) and `lifespan`.
- [Chapter 4: Validation and Serialization](./ch04-validation-and-serialization.md) — Pydantic v2 schemas (`from_attributes=True`).

---

## 3. Simple Point-by-Point Explanations

### 1. The Repository Pattern
- **Plain analogy:** A repository is a librarian: your business logic asks *"Give me the active user with email X"* without knowing whether the librarian ran a SQL `SELECT`, checked a MongoDB collection, or read a file.
- **Technical meaning:** A class (e.g., `UserRepository`) that wraps all SQLAlchemy/Beanie queries for one aggregate/table. Routers and services never write raw `select(User)` statements directly.

### 2. The Service Layer
- **Plain analogy:** If the router is the waiter taking the order and the repository is the pantry fetching ingredients, the **service layer** is the chef following the recipe (business rules).
- **Technical meaning:** Plain Python functions or classes (`OrderService`) that coordinate business rules, call repositories, raise domain exceptions, and stay independent of HTTP (`Request`, `HTTPException`).

### 3. Connection and Session Lifecycle
- **Plain analogy:** A **connection pool** is a fleet of company cars parked in the garage (`AsyncEngine`). A **session** (`AsyncSession`) is checking out one car for a single errand and returning it clean when you're done.
- **Technical meaning:** Creating a TCP connection to Postgres is expensive. `create_async_engine` maintains a reusable pool of connections for the whole app's lifetime (disposed on shutdown in `lifespan`), while each HTTP request borrows a lightweight `AsyncSession` and closes it at the end of the request.

### 4. A Session per Request via `Depends(get_db)`
- **Plain analogy:** Every customer who walks in gets their own clean notepad for their order, and the notepad is shredded when they leave so two customers' orders never mix.
- **Technical meaning:** An `async def get_db() -> AsyncIterator[AsyncSession]:` generator dependency yields a fresh `AsyncSession` for that single request and guarantees `await session.close()` in the `finally:` (or `async with`) block.

### 5. Transactions per Request (`commit()` vs `rollback()`)
- **Plain analogy:** Editing a document and clicking **Save** (`commit`) at the end—or **Undo All** (`rollback`) if anything goes wrong halfway through.
- **Technical meaning:** Either wrap the request in `async with session.begin():` or commit on success and `await session.rollback()` on any exception. Never leave half-written changes (e.g., money deducted from Account A without being added to Account B).

### 6. Async SQLAlchemy 2.0 (`AsyncEngine`, `async_sessionmaker(expire_on_commit=False)`)
- **Plain analogy:** In async Python, if an object silently tries to knock on the database door *after* you've already committed, it crashes because hidden sync I/O isn't allowed in `async def`.
- **Technical meaning:**
  - Use `create_async_engine("postgresql+asyncpg://...")` and `async_sessionmaker(engine, expire_on_commit=False)`.
  - **`expire_on_commit=False` is mandatory in async FastAPI!** Without it, accessing `user.id` or `user.email` after `await session.commit()` triggers a lazy reload, raising `MissingGreenlet` (*SQLAlchemy's error when hidden synchronous DB I/O is triggered inside `async def`*).

### 7. Alembic Migrations in FastAPI Workflows
- **Plain analogy:** Git commits, but for your database tables and columns.
- **Technical meaning:** Use `alembic init -t async alembic` so `alembic/env.py` runs with `AsyncEngine`. Update your SQLAlchemy models, run `alembic revision --autogenerate -m "add orders"`, inspect the generated script, and apply with `alembic upgrade head` in CI/CD before starting Uvicorn.

### 8. Database Pagination (Keyset & Cursor vs. `OFFSET`)
- **Plain analogy:** `OFFSET 100000` is like counting 100,000 pages from page 1 every time you open a book. **Keyset pagination** is using a bookmark: *"Start right after item #100,000."*
- **Technical meaning:** `OFFSET` slows down linearly as tables grow and skips/duplicates rows when new rows are inserted. Keyset pagination uses `WHERE (created_at, id) < (:cursor_ts, :cursor_id) ORDER BY created_at DESC, id DESC LIMIT :limit`, giving constant $O(1)$ index lookups. Encode `(created_at, id)` in a base64 opaque **cursor** token for clients.

### 9. Soft Deletes (`deleted_at` + Partial Unique Indexes)
- **Plain analogy:** Moving a file to the Trash instead of shredding it—with one catch: if you delete `alice@example.com`, Alice should still be able to sign up again with `alice@example.com`!
- **Technical meaning:** Add `deleted_at: Mapped[datetime | None]`. Filter active queries with `.where(User.deleted_at.is_(None))`. To allow re-registration of deleted emails in PostgreSQL, create a **partial unique index**: `Index("uq_active_user_email", "email", unique=True, postgresql_where=text("deleted_at IS NULL"))`.

### 10. Unit of Work (UoW)
- **Plain analogy:** A shopping cart that holds changes across multiple aisles (Users, Orders, AuditLogs) and checks them all out together at one register.
- **Technical meaning:** A `UnitOfWork` context manager holds one `AsyncSession` and exposes repositories (`uow.users`, `uow.orders`) sharing that same session. Calling `await uow.commit()` commits all repository changes atomically; an exception rolls them all back.

### 11. Database Testing with Rollback Fixtures
- **Plain analogy:** Practicing on a whiteboard you wipe clean after every single test, so Test 2 never sees Test 1's leftover doodles.
- **Technical meaning:** In `pytest`, open an outer connection + transaction per test, bind the `AsyncSession` to it (with `join_transaction_mode="create_savepoint"`—see Chapter 11 for the full `SAVEPOINT` explanation), override `app.dependency_overrides[get_db]`, and **roll back the outer transaction** when the test finishes—keeping tests fast and isolated.

### 12. Avoiding N+1 Queries (`selectinload`, `joinedload`, `lazy="raise"`)
- **Plain analogy:** Buying 50 items one-by-one in 50 separate trips to the store instead of bringing 1 shopping list.
- **Technical meaning:** Fetching 50 `Author` rows and accessing `author.books` in a loop fires 1 query for authors + 50 queries for books.
  - **`selectinload(Author.books)`:** Fires 2 fast queries (`SELECT authors...` then `SELECT books WHERE author_id IN (...)`). Best for 1-to-many collections.
  - **`joinedload(Book.author)`:** Uses a SQL `LEFT OUTER JOIN` in 1 query. Best for many-to-1 / 1-to-1.
  - **`lazy="raise"`:** Set on relationships in async models so any accidental lazy load immediately raises an error during development instead of silently failing or causing N+1s!

### 13. MongoDB with Beanie (`init_beanie` in `lifespan`)
- **Plain analogy:** Pydantic models that live directly inside MongoDB collections.
- **Technical meaning:** Beanie combines `motor` / `pymongo` async driver with Pydantic v2 `Document` classes. Initialize it once at startup inside FastAPI's `lifespan` with `await init_beanie(database=client.mydb, document_models=[...])`.

### 14. Redis Caching in FastAPI Handlers
- **Plain analogy:** Keeping your most-used phone numbers on a sticky note on your monitor instead of looking them up in the phone book every time.
- **Technical meaning:** Use the **cache-aside** pattern via `Depends(get_redis)`: check `await redis.get(key)` first; on a miss, query Postgres, store JSON with a TTL (`await redis.set(key, data, ex=60)`), and return it. Invalidate (`await redis.delete(key)`) when the record is updated.

### 15. Connection Pool Sizing (`pool_size`, `max_overflow`, `pool_pre_ping`)
- **Plain analogy:** `pool_size` is the number of permanent parking spots; `max_overflow` is extra temporary spots during rush hour; `pool_pre_ping` is checking that a car's engine actually starts before handing over the keys.
- **Technical meaning:**
  - `pool_size=10, max_overflow=20` per Uvicorn worker (remember: `4 workers × 30 max = 120` Postgres connections—size against Postgres `max_connections`!).
  - `pool_pre_ping=True` tests stale connections (e.g., after a DB restart or idle firewall drop) before use, preventing random `ConnectionDoesNotExistError`s.
  - `pool_recycle=1800` refreshes connections every 30 minutes.

---

## 4. How It Works Under the Hood

Here is how a clean FastAPI request flows through the Router, Service, Repository/Unit of Work, `AsyncSession`, and `AsyncEngine` connection pool:

```mermaid
flowchart LR
    Req["HTTP Request"] --> Router["FastAPI Router"]
    Router -->|"Depends(get_uow)"| UoW["UnitOfWork (AsyncSession)"]
    Router --> Service["Service Layer"]
    Service --> Repo["Repository"]
    Repo -->|"SQLAlchemy 2.0 select()"| UoW
    UoW -->|"Checkout / Return"| Pool["AsyncEngine Pool (pool_size + max_overflow)"]
    Pool -->|"asyncpg"| PG["PostgreSQL"]
```

> **Deep Dive (Optional / Skim for Now):**
> Why does `Depends(get_db)` work so cleanly with `AsyncSession`? FastAPI's dependency resolver wraps `yield` dependencies in an `AsyncExitStack` for the duration of the request. Even if your route handler raises an `HTTPException` or `ValueError`, FastAPI guarantees the code after `yield` runs, rolling back any uncommitted transaction and returning the connection to `AsyncEngine`'s pool.

---

## 5. Step-by-Step Code Examples

### Example 1: Async SQLAlchemy 2.0 Engine, Models (`lazy="raise"`, Soft Delete) & `get_db`

```python
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import datetime
from typing import Annotated

from fastapi import Depends, FastAPI
from sqlalchemy import DateTime, ForeignKey, Index, String, select, text
from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship, selectinload

DATABASE_URL = "postgresql+asyncpg://postgres:postgres@localhost:5432/appdb"

engine = create_async_engine(
    DATABASE_URL,
    pool_size=10,
    max_overflow=20,
    pool_pre_ping=True,
    pool_recycle=1800,
)

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,  # Mandatory for async FastAPI!
)


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        # Partial unique index: deleted emails can be re-registered
        Index(
            "uq_active_user_email",
            "email",
            unique=True,
            postgresql_where=text("deleted_at IS NULL"),
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(255))
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), default=None)
    orders: Mapped[list["Order"]] = relationship(
        back_populates="user",
        lazy="raise",  # Prevent accidental N+1 / MissingGreenlet
    )


class Order(Base):
    __tablename__ = "orders"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    total_cents: Mapped[int]
    user: Mapped[User] = relationship(back_populates="orders", lazy="raise")


@asynccontextmanager
async def lifespan(app: FastAPI):
    yield
    await engine.dispose()


app = FastAPI(lifespan=lifespan)


async def get_db() -> AsyncIterator[AsyncSession]:
    async with AsyncSessionLocal() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise


@app.get("/users/{user_id}")
async def read_user_with_orders(
    user_id: int,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    stmt = (
        select(User)
        .options(selectinload(User.orders))  # Explicit eager load (2 queries, no N+1)
        .where(User.id == user_id, User.deleted_at.is_(None))
    )
    user = await db.scalar(stmt)
    if not user:
        return {"error": "Not found"}
    return {
        "id": user.id,
        "email": user.email,
        "order_ids": [o.id for o in user.orders],
    }
```

### Example 2: Repository + Service + Unit of Work + Keyset Cursor Pagination

```python
import base64
import json
from datetime import datetime
from typing import Self

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import and_, desc, or_, select
from sqlalchemy.ext.asyncio import AsyncSession


class OrderOut(BaseModel):
    id: int
    total_cents: int
    model_config = {"from_attributes": True}


class OrderRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def list_keyset(
        self,
        limit: int,
        cursor_id: int | None = None,
    ) -> list:
        # Assume Order model from Example 1
        stmt = select(Order).order_by(desc(Order.id)).limit(limit + 1)
        if cursor_id is not None:
            stmt = stmt.where(Order.id < cursor_id)
        result = await self.session.scalars(stmt)
        return list(result.all())


class UnitOfWork:
    def __init__(self, session_factory) -> None:
        self._session_factory = session_factory
        self.session: AsyncSession | None = None
        self.orders: OrderRepository

    async def __aenter__(self) -> Self:
        self.session = self._session_factory()
        self.orders = OrderRepository(self.session)
        return self

    async def __aexit__(self, exc_type, exc, tb) -> None:
        assert self.session is not None
        if exc_type is not None:
            await self.session.rollback()
        await self.session.close()

    async def commit(self) -> None:
        assert self.session is not None
        await self.session.commit()


def encode_cursor(last_id: int) -> str:
    raw = json.dumps({"id": last_id}).encode()
    return base64.urlsafe_b64encode(raw).decode()


def decode_cursor(cursor: str) -> int:
    try:
        data = json.loads(base64.urlsafe_b64decode(cursor.encode()).decode())
        return int(data["id"])
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Invalid pagination cursor") from exc


class OrderService:
    def __init__(self, uow: UnitOfWork) -> None:
        self.uow = uow

    async def get_page(self, limit: int, cursor: str | None) -> dict:
        cursor_id = decode_cursor(cursor) if cursor else None
        async with self.uow as uow:
            rows = await uow.orders.list_keyset(limit=limit, cursor_id=cursor_id)
            has_more = len(rows) > limit
            items = rows[:limit]
            next_cursor = encode_cursor(items[-1].id) if has_more and items else None
            return {
                "items": [OrderOut.model_validate(item) for item in items],
                "next_cursor": next_cursor,
            }
```

### Example 3: Database Testing with Rollback Fixtures (`pytest`)

```python
import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine


@pytest.fixture
async def db_session():
    engine = create_async_engine("postgresql+asyncpg://postgres:postgres@localhost:5432/testdb")
    async with engine.connect() as conn:
        outer_tx = await conn.begin()
        session = AsyncSession(
            bind=conn,
            expire_on_commit=False,
            join_transaction_mode="create_savepoint",
        )
        try:
            yield session
        finally:
            await session.close()
            await outer_tx.rollback()
    await engine.dispose()


@pytest.fixture
async def client(app, db_session: AsyncSession):
    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac
    app.dependency_overrides.clear()
```

### Example 4: MongoDB with Beanie (`init_beanie` in `lifespan`) + Redis Cache-Aside

```python
import json
from contextlib import asynccontextmanager
from typing import Annotated

from beanie import Document, init_beanie
from fastapi import Depends, FastAPI, Request
from pymongo import AsyncMongoClient
import redis.asyncio as redis


class Article(Document):
    slug: str
    title: str

    class Settings:
        name = "articles"


@asynccontextmanager
async def lifespan(app: FastAPI):
    mongo_client = AsyncMongoClient("mongodb://localhost:27017")
    await init_beanie(database=mongo_client["blog_db"], document_models=[Article])
    app.state.redis = redis.from_url("redis://localhost:6379/0", decode_responses=True)
    try:
        yield
    finally:
        await app.state.redis.aclose()
        await mongo_client.close()


app = FastAPI(lifespan=lifespan)


def get_redis(request: Request) -> redis.Redis:
    return request.app.state.redis


@app.get("/articles/{slug}")
async def get_article(
    slug: str,
    r: Annotated[redis.Redis, Depends(get_redis)],
) -> dict:
    cache_key = f"article:{slug}"
    cached = await r.get(cache_key)
    if cached:
        return json.loads(cached)

    article = await Article.find_one(Article.slug == slug)
    if not article:
        return {"error": "Not found"}

    data = {"slug": article.slug, "title": article.title}
    await r.set(cache_key, json.dumps(data), ex=120)
    return data
```

---

## 6. Common Beginner Mistakes

1. **Forgetting `expire_on_commit=False` on `async_sessionmaker`:** Accessing any ORM attribute after `await session.commit()` triggers an implicit synchronous reload and crashes with `sqlalchemy.exc.MissingGreenlet`.
2. **Leaving `lazy="select"` (default) on SQLAlchemy relationships in async apps:** Accessing `user.orders` silently fires N+1 queries in sync code or crashes in async code. Set `lazy="raise"` and explicitly load with `selectinload` or `joinedload`.
3. **Oversizing `pool_size` across multiple Uvicorn workers:** Setting `pool_size=50` with 8 Uvicorn workers requests up to 400 Postgres connections, quickly hitting Postgres's `max_connections` limit (`100` by default).
4. **Using `OFFSET` pagination on large, active tables:** `OFFSET 50000` scans and discards 50,000 rows on every request. Use keyset/cursor pagination (`WHERE id < last_id`) instead.
5. **Using a plain `UNIQUE` constraint with soft deletes:** If `email` has a standard `UNIQUE` index, a soft-deleted user (`deleted_at IS NOT NULL`) permanently blocks anyone from reusing that email. Use a partial unique index (`WHERE deleted_at IS NULL`).

---

## 7. Real-World Usage

- **PostgreSQL + FastAPI:** `AsyncEngine` (`asyncpg`) + `async_sessionmaker(expire_on_commit=False)` + `Depends(get_db)` + Alembic async migrations in CI/CD + `selectinload` with `lazy="raise"`.
- **High-Read Endpoints:** Cache-aside in Redis (`EX 60`) in front of Postgres or Beanie, invalidating keys on `PATCH`/`DELETE`.
- **Fast Integration Tests:** `pytest` + `AsyncClient(ASGITransport(app=app))` + `join_transaction_mode="create_savepoint"` rollback fixtures so 200 DB tests finish in seconds.

---

## 8. Quick Cheat Sheet

| Concept | FastAPI / Library Tool | Key Rule |
| :--- | :--- | :--- |
| Async SQLAlchemy | `create_async_engine` + `async_sessionmaker` | Always set `expire_on_commit=False` |
| Session per request | `async def get_db()` with `yield` | Commit on success, `rollback()` on error |
| Clean layering | Router -> Service -> Repository / UoW | Keep SQL out of routers |
| Migrations | `alembic init -t async alembic` | Run `alembic upgrade head` before deploy |
| Pagination | Keyset + base64 cursor | `WHERE id < cursor_id ORDER BY id DESC` |
| Soft deletes | `deleted_at` + partial unique index | `postgresql_where=text("deleted_at IS NULL")` |
| N+1 prevention | `selectinload` / `joinedload` + `lazy="raise"` | Never rely on implicit lazy loading |
| Pool sizing | `pool_size`, `max_overflow`, `pool_pre_ping=True` | Multiply by worker count! |
| MongoDB | `beanie` (`init_beanie` in `lifespan`) | Async Pydantic `Document` models |
| Caching | `redis.asyncio` cache-aside (`get` / `set(..., ex=...)`) | Invalidate on writes |

---

## 9. Practice Exercises

1. **Alembic Async Setup:** Initialize `alembic init -t async alembic`, point `env.py` to your `Base.metadata`, and generate an initial migration for `User` and `Order`.
2. **Soft Delete + Partial Index:** Add a `DELETE /users/{user_id}` endpoint that sets `deleted_at = datetime.now(UTC)` instead of deleting the row, then test creating a new user with the same email.
3. **Cache Invalidation:** Add a `PATCH /articles/{slug}` endpoint to Example 4 that updates MongoDB via Beanie and calls `await r.delete(f"article:{slug}")`.

---

## 10. Mastery Checkpoint

- [ ] Can I explain the roles of the Repository, Service, and Unit of Work layers in a FastAPI app?
- [ ] Do I know why `expire_on_commit=False` and `lazy="raise"` are essential with Async SQLAlchemy 2.0?
- [ ] Can I write a `Depends(get_db)` generator that commits on success and rolls back on exceptions?
- [ ] Can I explain keyset/cursor pagination and why it outperforms `OFFSET` at scale?
- [ ] Do I know how soft deletes work with PostgreSQL partial unique indexes?
- [ ] Can I size `pool_size` and `max_overflow` across multiple Uvicorn workers and enable `pool_pre_ping=True`?
- [ ] Can I initialize Beanie in `lifespan`, cache queries in Redis, and write rollback-isolated `pytest` DB fixtures?

---

> **Next:** [Chapter 10: FastAPI & Starlette Internals →](./ch10-fastapi-and-starlette-internals.md)
