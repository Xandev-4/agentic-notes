# Chapter 9: Python and PostgreSQL (with FastAPI)

> **Navigation:** [← Chapter 8: Transactions and Concurrency](./ch08-transactions-and-concurrency.md) | [Phase 9 Home](./README.md) | [Chapter 10: MongoDB (with FastAPI) →](./ch10-mongodb.md)

---

## 1. Introduction

Up to Chapter 8, you learned how PostgreSQL stores data, builds indexes, and isolates concurrent transactions—all from inside `psql`. In real backend engineering, your **Python application** (especially a FastAPI service) is the one talking to PostgreSQL thousands of times per second.

Connecting Python to PostgreSQL badly is one of the fastest ways to crash a production API: opening a new connection per request exhausts Postgres RAM, f-string SQL invites SQL injection, lazy-loading in async SQLAlchemy triggers cryptic `MissingGreenlet` errors, and N+1 loops turn one endpoint into 101 round-trips.

In this chapter, you will learn:
- **DB-API 2.0 (PEP 249):** Python's universal database driver contract.
- **`psycopg` 3 (sync & async) and `asyncpg`:** modern PostgreSQL drivers and when to use each.
- **Connection pooling:** `psycopg_pool`, SQLAlchemy `QueuePool`/`AsyncAdaptedQueuePool`, **PgBouncer**, `pool_pre_ping=True`, `pool_size`, and `max_overflow`.
- **Parameterized queries** and preventing SQL injection.
- **SQLAlchemy 2.0:** Core vs. ORM, engines, sessions, `select()`, `Mapped[]`, and `mapped_column`.
- **Async SQLAlchemy:** `AsyncSession` and why `expire_on_commit=False` is critical in async code.
- **Relationships & loading:** `selectinload`, `joinedload`, `lazy="raise"`, and defeating the **N+1 query problem**.
- **Transactions, session lifecycle, and raw SQL** with `text()`.
- **Alembic migrations:** autogenerate, async `env.py`, and **zero-downtime migration safety**.
- **Ecosystem awareness:** Django ORM, SQLModel, Tortoise ORM, Peewee, and **schema as code**.
- **Testing against real databases** (`pytest` fixtures and Testcontainers).
- **Complete FastAPI + Async SQLAlchemy 2.0 integration:** `lifespan`, `Annotated[AsyncSession, Depends(get_db)]`, and a runnable CRUD router.

---

## 2. Prerequisites

Before starting this chapter, you should understand:
- PostgreSQL architecture, connections, and `postmaster` ([Chapter 6](./ch06-postgresql-internals.md)).
- Transactions, `COMMIT`, `ROLLBACK`, and locks ([Chapter 8](./ch08-transactions-and-concurrency.md)).
- Python `async` / `await`, context managers (`with` / `async with`), and FastAPI basics (`FastAPI`, `Depends`, Pydantic models).

---

## 3. Simple Point-by-Point Explanations

### 3.1 DB-API 2.0 (PEP 249)

**Analogy:** Every car manufacturer builds different engines, yet every car has the same steering wheel, gas pedal, and brake pedal. Once you know how to drive one car, you can drive any car.

**PEP 249 (DB-API 2.0)** is Python's "steering wheel and pedals" specification for relational database drivers. Whether you use `sqlite3` (built into Python), `psycopg` (PostgreSQL), or `pymysql` (MySQL), they all follow the same core interface:
1. `connect(...)` opens a `Connection` object.
2. `conn.cursor()` creates a `Cursor` object (the handle that sends SQL and fetches rows).
3. `cursor.execute(sql, params)` runs a query safely with bound parameters.
4. `cursor.fetchone()` / `cursor.fetchall()` retrieves result rows.
5. `conn.commit()` or `conn.rollback()` ends the transaction.
6. `conn.close()` closes the connection.

### 3.2 `psycopg` 3 (Sync & Async) and `asyncpg`

You need a **driver** to translate Python types (`int`, `str`, `datetime`, `UUID`) into PostgreSQL's wire protocol over TCP port `5432`.

| Driver | Sync / Async | Protocol & Speed | Best For |
| :--- | :--- | :--- | :--- |
| **`psycopg` (v3)** | Both (`Connection` & `AsyncConnection`) | C/Cython libpq binding; supports `%s` placeholders, pipelining, `COPY`, server-side cursors | General Python + Postgres, SQLAlchemy sync/async (`postgresql+psycopg://`), scripts |
| **`asyncpg`** | Async only | Pure Cython implementation of Postgres binary wire protocol (no `libpq`); **fastest** Python Postgres driver | High-throughput FastAPI + Async SQLAlchemy (`postgresql+asyncpg://`) or raw async queries |

> **Deep Dive (Optional / Skim for Now):** Placeholder syntax differs by driver! `psycopg` uses `%s` (or `%(name)s` for dicts), whereas `asyncpg` uses PostgreSQL's native positional `$1, $2` syntax. When you use **SQLAlchemy**, SQLAlchemy translates `:name` placeholders into the right driver syntax automatically.

### 3.3 Connection Pooling (`psycopg_pool`, SQLAlchemy, PgBouncer)

**Analogy:** Hiring and training a new chef every time a single customer orders a sandwich wastes 10 minutes per order. Instead, a restaurant keeps a **team of 10 chefs** ready in the kitchen. When an order arrives, an available chef cooks it and returns to the pool.

As you learned in [Chapter 6](./ch06-postgresql-internals.md), PostgreSQL forks a brand-new OS process (~5–10 MB RAM + TLS/auth handshake) for every TCP connection. Opening a connection per FastAPI HTTP request destroys latency and crashes Postgres under load.

**Application-level pooling (inside your Python process):**
- **`psycopg_pool`:** `ConnectionPool` (sync) and `AsyncConnectionPool` (async) for raw `psycopg` 3 apps.
- **SQLAlchemy pooling:** Uses `QueuePool` (sync) and `AsyncAdaptedQueuePool` (async) by default. Key parameters:
  - `pool_size=10`: Number of persistent connections kept open in the pool.
  - `max_overflow=20`: Extra temporary connections allowed during traffic spikes (closed when returned). Total max per worker = `pool_size + max_overflow` (30 here).
  - `pool_pre_ping=True`: Runs a lightweight `SELECT 1` before handing a connection to your code. If Postgres restarted or a firewall dropped an idle TCP socket, SQLAlchemy silently replaces the dead connection instead of crashing your user's request!
  - `pool_recycle=1800`: Replaces connections older than 30 minutes to avoid stale cloud load-balancer timeouts.

**External pooling (`PgBouncer`):**
If you run 8 Uvicorn/Gunicorn FastAPI workers, each with `pool_size=10, max_overflow=20`, your app can open `8 * 30 = 240` connections—and if you scale to 5 containers, that's `1,200` connections! **PgBouncer** sits in front of PostgreSQL in **transaction pooling mode**: 1,200 app connections share just 40 real PostgreSQL backend processes.

> **Deep Dive (Optional / Skim for Now):** When using **PgBouncer in transaction pooling mode** with `asyncpg`, disable `asyncpg`'s prepared statement cache (`connect_args={"statement_cache_size": 0}`) because prepared statements are tied to a single backend session, not a transaction.

### 3.4 Parameterized Queries and SQL Injection

**Analogy:** Filling out a paper form where your name goes inside a labeled box (`Name: [ _______ ]`) keeps your name separate from the form's printed instructions. If you instead let someone write directly onto the instructions, they can rewrite the rules.

**Never** build SQL with f-strings, `%` formatting, or `+` concatenation:
- **Vulnerable:** `f"SELECT * FROM users WHERE email = '{user_input}'"` — if `user_input` is `' OR '1'='1`, the attacker bypasses login or dumps the table.
- **Safe (Parameterized):** Pass the SQL template and the values **separately**. The database driver sends the SQL structure and the data in separate protocol fields, so user input can *never* be parsed as SQL commands.

### 3.5 SQLAlchemy 2.0: Core vs. ORM, Engines, Sessions, `select()`

SQLAlchemy has two layers built on top of each other:
1. **SQLAlchemy Core:** Pythonic SQL expression builder (`Table`, `select()`, `insert()`, `update()`) that returns raw row tuples. Great for bulk analytics or dynamic queries without object overhead.
2. **SQLAlchemy ORM (Object-Relational Mapper):** Maps Python classes (`User`, `Task`) to database tables and table rows to Python objects, tracking changes automatically via the **Unit of Work** pattern.

Key building blocks in **SQLAlchemy 2.0** (never use the legacy 1.x `session.query(User)` API in new code):
- **Engine (`create_engine` / `create_async_engine`):** Holds the connection pool and database dialect. Created **once** at app startup.
- **Session (`Session` / `AsyncSession`):** Your short-lived "workspace" for a single unit of work (e.g., one HTTP request). Created via `sessionmaker` / `async_sessionmaker`.
- **`select()`:** Unified 2.0 query builder used by both Core and ORM (`await session.execute(select(User).where(User.is_active.is_(True)))`).

### 3.6 Declarative Mapping with `Mapped[]` and `mapped_column`

SQLAlchemy 2.0 uses standard Python type annotations so your IDE, `mypy`/`pyright`, and database schema stay in sync:
- `class Base(DeclarativeBase): pass` is your shared base class.
- `id: Mapped[int] = mapped_column(primary_key=True)` tells both the Python type checker (`int`) and Postgres (`INTEGER PRIMARY KEY`) what the column is.
- `bio: Mapped[str | None] = mapped_column(Text, nullable=True)` automatically maps `str | None` to a nullable `TEXT` column.

### 3.7 Async SQLAlchemy & Why `expire_on_commit=False` Is Critical

In synchronous SQLAlchemy, after you call `session.commit()`, SQLAlchemy marks all attributes on your ORM objects as **expired**. If you then read `user.email`, sync SQLAlchemy silently fires a hidden `SELECT` behind the scenes to refresh it.

In **Async SQLAlchemy**, hidden synchronous I/O inside property access (`user.email`) is **impossible** inside an `asyncio` event loop—SQLAlchemy immediately crashes with:
`sqlalchemy.exc.MissingGreenlet: greenlet_spawn has not been called; can't call await_only() here.`
*(A **greenlet** is the lightweight micro-thread SQLAlchemy uses internally to bridge `asyncio` with its ORM attribute and lazy-loading machinery; when you access an unloaded or expired attribute outside an explicit `await`, no greenlet context exists.)*

Setting **`async_sessionmaker(engine, expire_on_commit=False)`** tells SQLAlchemy: *"Keep the Python object's attribute values in memory after `commit()` instead of expiring them."* That way, FastAPI can safely serialize `return user` into a Pydantic JSON response right after `await session.commit()`!

### 3.8 Relationships, Lazy vs. Eager Loading, and `lazy="raise"`

Suppose a `User` has many `Task` objects (`tasks: Mapped[list["Task"]] = relationship(back_populates="owner")`).
- **Lazy loading (default `lazy="select"`):** Doesn't load `user.tasks` until you access `user.tasks`. In **async** SQLAlchemy, accessing an unloaded relationship triggers `MissingGreenlet` and crashes!
- **`lazy="raise"` (Best Practice in Async):** Put `lazy="raise"` on every `relationship(...)`. Instead of silently issuing N+1 queries or crashing mysteriously in production, it immediately raises an explicit error in development if you forgot to load a relationship.
- **Eager loading options:**
  - **`selectinload(User.tasks)`:** Runs **1 extra query** (`SELECT * FROM tasks WHERE owner_id IN (...)`). Best for **one-to-many** (`User -> tasks`) and **many-to-many** collections because it avoids duplicating parent row data across joins.
  - **`joinedload(Task.owner)`:** Uses a **`LEFT OUTER JOIN`** in the same single query. Best for **many-to-one** or **one-to-one** (`Task -> owner`) where each child has at most one parent.

### 3.9 The N+1 Query Problem

**Analogy:** You go to the grocery store to buy 50 items. Instead of putting all 50 items in one cart (1 trip), you drive home after buying *each single item* and drive back for the next one (51 trips).

If you fetch 50 `User` rows (1 query) and loop over them accessing `user.tasks` with lazy loading enabled, SQLAlchemy fires **50 separate `SELECT` queries**—51 queries total! Using `selectinload(User.tasks)` turns 51 queries into **2 queries** regardless of whether you have 50 or 5,000 users.

```mermaid
flowchart LR
    subgraph Bad["N+1 Problem (51 Queries)"]
        Q1["1. SELECT * FROM users LIMIT 50"] --> L1["Loop user 1 -> SELECT tasks WHERE user_id=1"]
        L1 --> L2["Loop user 2 -> SELECT tasks WHERE user_id=2"]
        L2 --> LN["... 48 more queries ..."]
    end
    subgraph Good["selectinload (Always 2 Queries)"]
        G1["1. SELECT * FROM users LIMIT 50"] --> G2["2. SELECT * FROM tasks WHERE user_id IN (1..50)"]
    end
```

### 3.10 Transactions and the Session Lifecycle

An `AsyncSession` follows the **Unit of Work** pattern:
1. **`session.add(obj)`:** Stages a new object in Python memory (no SQL sent yet).
2. **`await session.flush()`:** Sends pending `INSERT`/`UPDATE`/`DELETE` SQL to Postgres inside the current transaction (so auto-generated `id`s are available), **without** committing yet.
3. **`await session.commit()`:** Commits the transaction to Postgres WAL (permanent!) and ends the transaction.
4. **`await session.rollback()`:** Undoes all flushed/uncommitted changes if an exception occurs.
5. **`await session.close()`:** Returns the underlying DB connection back to the pool.

### 3.11 Alembic Migrations & Zero-Downtime Safety

**Alembic** is the official database migration tool for SQLAlchemy. Think of it as **Git for your database schema**:
- `alembic init -t async alembic` initializes a migration folder configured for async SQLAlchemy.
- `alembic revision --autogenerate -m "create tasks table"` compares your SQLAlchemy `Base.metadata` against the live database and generates an `upgrade()` / `downgrade()` Python script.
- `alembic upgrade head` applies all pending migrations in order.

**Zero-Downtime Migration Safety Tips (Production Critical):**
1. **Never trust `--autogenerate` blindly:** Always inspect generated scripts! Autogenerate cannot detect column renames (it generates `DROP COLUMN` + `ADD COLUMN`, deleting your data!) and sometimes misses server defaults.
2. **Expand-and-Contract for dropping/renaming columns:** During a rolling deploy, old app containers and new app containers run at the same time.
   - *Step 1 (Expand):* Add the new column as nullable; deploy code that writes to both and reads the new one.
   - *Step 2 (Backfill):* Copy old data in small batches.
   - *Step 3 (Contract):* Deploy code that no longer references the old column, *then* run a migration to drop it.
3. **Adding `NOT NULL` columns:** On Postgres 11+, `ALTER TABLE ... ADD COLUMN ... NOT NULL DEFAULT '...'` is instant for constant defaults. For computed defaults, add as nullable first, backfill, then add `NOT NULL` using a `NOT VALID` `CHECK` constraint + `VALIDATE CONSTRAINT` to avoid locking the table (`ADD CONSTRAINT ... CHECK (col IS NOT NULL) NOT VALID` only checks new/updated rows without a full table scan, then `VALIDATE CONSTRAINT` scans existing rows while allowing concurrent reads and writes).
4. **Creating indexes without locking writes:** Standard `CREATE INDEX` blocks `INSERT`/`UPDATE`/`DELETE` on the table. Use `CREATE INDEX CONCURRENTLY` inside Alembic's `with op.get_context().autocommit_block():`.

### 3.12 Ecosystem Awareness: Django ORM, SQLModel, Tortoise ORM, Peewee

| Tool | Style & Async Support | When You'll See It |
| :--- | :--- | :--- |
| **Django ORM** | Active Record (`User.objects.filter(...)`), built-in `makemigrations` / `migrate`, `select_related` (= `joinedload`) & `prefetch_related` (= `selectinload`). Growing async support (`aget`, `afilter`). | Full-stack Django apps, admin-heavy backends. |
| **SQLModel** | Built by FastAPI's creator on top of SQLAlchemy + Pydantic. One class acts as both ORM model and Pydantic schema (though large production apps often separate schemas + SQLAlchemy 2.0). | Small-to-medium FastAPI prototypes and CRUD services. |
| **Tortoise ORM** | Async-first ORM inspired by Django's API (`await User.filter(...)`), uses `aerich` for migrations. | Pure-async Python projects wanting a Django-like API. |
| **Peewee** | Lightweight, synchronous-only Active Record ORM. | Small scripts, CLI tools, simple SQLite/Postgres apps. |

### 3.13 Raw SQL with `text()` and Query Builders

Even with an ORM, complex reports, window functions, or `SELECT ... FOR UPDATE SKIP LOCKED` are often cleaner in raw SQL. Always wrap raw SQL in SQLAlchemy's `text()` and pass parameters as a dict:
`await session.execute(text("SELECT id, email FROM users WHERE id = :uid"), {"uid": user_id})`

### 3.14 Schema as Code

**Schema as code** means your database tables, constraints, and indexes are defined in version-controlled code (SQLAlchemy models + Alembic migration scripts in Git)—never created by hand-clicking in pgAdmin or running ad-hoc `ALTER TABLE` commands in production. Every environment (local dev, CI, staging, production) reaches the exact same schema by running `alembic upgrade head`.

### 3.15 Testing Against Real Databases (`pytest` + Testcontainers)

Testing Postgres apps against SQLite hides critical bugs (`JSONB`, `ARRAY`, `ON CONFLICT`, `UUID`, strict types, and locking all behave differently).
- **Best Practice:** Run tests against a real PostgreSQL instance using **Testcontainers** (`PostgresContainer("postgres:16-alpine")`) or a dedicated Docker Postgres service in CI.
- **Fast test isolation:** Create tables once per test session, wrap each test in a transaction (or savepoint) that rolls back at the end of the test, or truncate tables between tests.

---

## 4. How It Works Under the Hood

### Complete FastAPI + Async SQLAlchemy 2.0 Request Flow

When a client sends an HTTP request to FastAPI, here is how every piece connects:

```mermaid
flowchart LR
    Req["HTTP Request"] --> Route["FastAPI Route Handler"]
    Route -->|"Depends(get_db)"| Dep["get_db() Generator"]
    Dep -->|"acquires from"| Pool["AsyncAdaptedQueuePool (pool_size + max_overflow)"]
    Pool -->|"reuses TCP socket"| PG["PostgreSQL (port 5432)"]
    Dep -->|"yields"| Sess["AsyncSession (expire_on_commit=False)"]
    Sess -->|"await session.commit() or rollback()"| Dep
    Dep -->|"await session.close() returns conn"| Pool
```

**Why this architecture works:**
1. **`lifespan`** creates the `AsyncEngine` (and its connection pool) **once** when FastAPI boots, and calls `await engine.dispose()` on shutdown so no connections leak.
2. **`get_db()`** opens a lightweight `AsyncSession` per HTTP request, yields it to the route, commits if the route succeeded (or rolls back on any exception), and closes the session—returning the TCP connection immediately to the pool.
3. **`Annotated[AsyncSession, Depends(get_db)]`** gives you clean type hints and automatic dependency injection in every endpoint.

---

## 5. Step-by-Step Code Examples

### Example 1: DB-API 2.0 & Parameterized Queries with `psycopg` 3 (Sync & Async)

```python
import asyncio
import psycopg
from psycopg.rows import dict_row
from psycopg_pool import AsyncConnectionPool

DSN = "postgresql://postgres:postgres@localhost:5432/appdb"


def sync_psycopg_example(user_email: str) -> dict | None:
    # Parameterized query: %s keeps user_email separate from SQL (no SQL injection)
    with psycopg.connect(DSN, row_factory=dict_row) as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id, email, created_at FROM users WHERE email = %s",
                (user_email,),
            )
            return cur.fetchone()


async def async_pool_example(user_id: int) -> dict | None:
    pool = AsyncConnectionPool(conninfo=DSN, min_size=2, max_size=10, open=False)
    await pool.open()
    try:
        async with pool.connection() as conn:
            async with conn.cursor(row_factory=dict_row) as cur:
                await cur.execute(
                    "SELECT id, email FROM users WHERE id = %s",
                    (user_id,),
                )
                return await cur.fetchone()
    finally:
        await pool.close()
```

### Example 2: `asyncpg` Raw High-Speed Query

```python
import asyncpg


async def fetch_user_asyncpg(user_id: int) -> asyncpg.Record | None:
    # asyncpg uses $1, $2 positional placeholders
    pool = await asyncpg.create_pool(
        "postgresql://postgres:postgres@localhost:5432/appdb",
        min_size=2,
        max_size=10,
    )
    try:
        async with pool.acquire() as conn:
            return await conn.fetchrow(
                "SELECT id, email FROM users WHERE id = $1",
                user_id,
            )
    finally:
        await pool.close()
```

### Example 3: SQLAlchemy 2.0 Models (`Mapped[]`, `mapped_column`, `lazy="raise"`)

```python
from datetime import datetime
from sqlalchemy import ForeignKey, String, Text, func
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())

    # lazy="raise" prevents accidental N+1 queries and MissingGreenlet crashes in async
    tasks: Mapped[list["Task"]] = relationship(
        back_populates="owner",
        cascade="all, delete-orphan",
        lazy="raise",
    )


class Task(Base):
    __tablename__ = "tasks"

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(200))
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_done: Mapped[bool] = mapped_column(default=False, server_default="false")
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))

    owner: Mapped["User"] = relationship(back_populates="tasks", lazy="raise")
```

### Example 4: Eager Loading (`selectinload` & `joinedload`) + Raw SQL `text()`

```python
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload, selectinload


async def get_users_with_tasks(session: AsyncSession) -> list[User]:
    # 2 queries total: 1 for users, 1 for all matching tasks (defeats N+1)
    stmt = select(User).options(selectinload(User.tasks)).order_by(User.id)
    result = await session.execute(stmt)
    return list(result.scalars().all())


async def get_task_with_owner(session: AsyncSession, task_id: int) -> Task | None:
    # 1 query total using LEFT OUTER JOIN (best for many-to-one)
    stmt = select(Task).options(joinedload(Task.owner)).where(Task.id == task_id)
    result = await session.execute(stmt)
    return result.scalar_one_or_none()


async def count_done_tasks_raw(session: AsyncSession, owner_id: int) -> int:
    stmt = text("SELECT COUNT(*) FROM tasks WHERE owner_id = :oid AND is_done = true")
    result = await session.execute(stmt, {"oid": owner_id})
    return int(result.scalar_one())
```

### Example 5: Complete Runnable FastAPI + Async SQLAlchemy 2.0 CRUD App

> **FastAPI Preview:** You'll master FastAPI in Phase 10; for now, focus on how the DB pool and session are managed: `lifespan` is FastAPI's startup/shutdown hook (creating tables on startup and disposing the engine on shutdown), and `Depends(get_db)` is per-request dependency injection that yields one `AsyncSession` per HTTP request and commits or rolls back automatically.

Save this as `app.py` and run with `uvicorn app:app --reload`:

```python
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import APIRouter, Depends, FastAPI, HTTPException, status
from pydantic import BaseModel, ConfigDict
from sqlalchemy import ForeignKey, String, select
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship

DATABASE_URL = "postgresql+asyncpg://postgres:postgres@localhost:5432/appdb"


# --- 1. ORM Models ---
class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True)
    tasks: Mapped[list["Task"]] = relationship(back_populates="owner", lazy="raise")


class Task(Base):
    __tablename__ = "tasks"
    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(200))
    is_done: Mapped[bool] = mapped_column(default=False)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    owner: Mapped["User"] = relationship(back_populates="tasks", lazy="raise")


# --- 2. Pydantic Schemas ---
class UserCreate(BaseModel):
    email: str


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    email: str


class TaskCreate(BaseModel):
    title: str
    owner_id: int


class TaskUpdate(BaseModel):
    title: str | None = None
    is_done: bool | None = None


class TaskOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    title: str
    is_done: bool
    owner_id: int


# --- 3. Engine & Session Factory (disposed cleanly in lifespan) ---
engine: AsyncEngine = create_async_engine(
    DATABASE_URL,
    pool_size=10,
    max_overflow=20,
    pool_pre_ping=True,
    echo=False,
)
SessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,  # Critical in async: avoids MissingGreenlet after commit!
)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    # Startup: verify DB connectivity (in production, Alembic manages schema)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield
    # Shutdown: cleanly close all pooled connections
    await engine.dispose()


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async with SessionLocal() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise


DBSession = Annotated[AsyncSession, Depends(get_db)]

# --- 4. CRUD Routers ---
users_router = APIRouter(prefix="/users", tags=["users"])


@users_router.post("", response_model=UserOut, status_code=status.HTTP_201_CREATED)
async def create_user(payload: UserCreate, db: DBSession) -> User:
    user = User(email=payload.email)
    db.add(user)
    await db.flush()
    return user


router = APIRouter(prefix="/tasks", tags=["tasks"])


@router.post("", response_model=TaskOut, status_code=status.HTTP_201_CREATED)
async def create_task(payload: TaskCreate, db: DBSession) -> Task:
    task = Task(title=payload.title, owner_id=payload.owner_id)
    db.add(task)
    await db.flush()  # Populates task.id and task.is_done via RETURNING; refresh() is unnecessary
    return task


@router.get("", response_model=list[TaskOut])
async def list_tasks(db: DBSession, limit: int = 20, offset: int = 0) -> list[Task]:
    stmt = select(Task).order_by(Task.id).limit(limit).offset(offset)
    result = await db.execute(stmt)
    return list(result.scalars().all())


@router.get("/{task_id}", response_model=TaskOut)
async def get_task(task_id: int, db: DBSession) -> Task:
    task = await db.get(Task, task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="Task not found")
    return task


@router.patch("/{task_id}", response_model=TaskOut)
async def update_task(task_id: int, payload: TaskUpdate, db: DBSession) -> Task:
    task = await db.get(Task, task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="Task not found")
    if payload.title is not None:
        task.title = payload.title
    if payload.is_done is not None:
        task.is_done = payload.is_done
    await db.flush()
    return task


@router.delete("/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_task(task_id: int, db: DBSession) -> None:
    task = await db.get(Task, task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="Task not found")
    await db.delete(task)


app = FastAPI(title="Task API", lifespan=lifespan)
app.include_router(users_router)
app.include_router(router)
```

### Example 6: Testing Against Real PostgreSQL with `pytest` + Testcontainers

```python
import pytest
from sqlalchemy import create_engine, text
from testcontainers.postgres import PostgresContainer


@pytest.fixture(scope="session")
def pg_url():
    with PostgresContainer("postgres:16-alpine") as postgres:
        yield postgres.get_connection_url()


def test_real_postgres_query(pg_url: str) -> None:
    engine = create_engine(pg_url)
    with engine.connect() as conn:
        version = conn.execute(text("SELECT version()")).scalar_one()
        assert "PostgreSQL" in version
    engine.dispose()
```

---

## 6. Common Beginner Mistakes

1. **Forgetting `expire_on_commit=False` in `async_sessionmaker`:** Returning an ORM object from a FastAPI route after `await session.commit()` triggers `MissingGreenlet` when Pydantic reads `task.id` or `task.title`.
2. **Creating an `AsyncEngine` inside `get_db()`:** Creating a new engine per request leaks TCP sockets and destroys pooling. Create the engine **once** at module/app startup and dispose of it in `lifespan`.
3. **Leaving relationships on default `lazy="select"` in async:** Any accidental `user.tasks` access crashes with `MissingGreenlet`. Always set `lazy="raise"` and explicitly pass `selectinload()` or `joinedload()`.
4. **Using `session.query()` from SQLAlchemy 1.x:** Deprecated in 2.0 and unsupported in `AsyncSession`. Always use `select()` + `await session.execute(...)`.
5. **Running `alembic revision --autogenerate` without reading the output:** Dropping/renaming columns or adding `NOT NULL` without a default can wipe data or lock production tables.

---

## 7. Real-World Usage

In production FastAPI microservices:
- **`asyncpg` + Async SQLAlchemy 2.0** handles high-concurrency I/O-bound endpoints cleanly.
- **PgBouncer** sits between multi-worker Uvicorn/Kubernetes pods and PostgreSQL to cap total backend processes.
- **Alembic** runs as an init container (a short-lived container that runs to completion before the main app container starts) or CI/CD pre-deploy step (`alembic upgrade head`) using **expand-and-contract** migrations so zero-downtime rolling deploys never break.
- **Testcontainers** runs integration tests against the exact same PostgreSQL major version used in production.

---

## 8. Quick Cheat Sheet

| Concept | Key Rule / Pattern |
| :--- | :--- |
| **Drivers** | `psycopg` 3 (sync/async, `%s`) or `asyncpg` (fastest async, `$1`) |
| **Pooling** | `pool_size=10, max_overflow=20, pool_pre_ping=True`; add **PgBouncer** for multi-worker |
| **SQL Injection** | Always pass parameters separately (`:param`, `%s`, `$1`); never f-strings |
| **Async Session** | `async_sessionmaker(engine, expire_on_commit=False)` |
| **Eager Loading** | `lazy="raise"` on models + `selectinload` (1:N) or `joinedload` (N:1) |
| **Alembic** | `alembic revision --autogenerate` -> review -> `alembic upgrade head` |
| **FastAPI** | `lifespan` creates/disposes engine; `Depends(get_db)` yields session + commit/rollback |

---

## 9. Practice Exercises

1. **Fix the N+1 Bug:** Take a query that fetches 20 `User` rows and prints `[t.title for t in u.tasks]`. Add `lazy="raise"` to `User.tasks`, observe the error, and fix it with `selectinload(User.tasks)`.
2. **Zero-Downtime Plan:** Write out the 3 migration + deploy steps needed to rename a column `full_name` to `display_name` on a live 10-million-row `users` table without downtime.
3. **FastAPI Endpoint:** Extend Example 5 with a `GET /users/{user_id}/tasks` endpoint that uses `selectinload(User.tasks)` and returns `404` if the user does not exist.

---

## 10. Mastery Checkpoint

Before moving to Chapter 10, make sure you can answer:
- [ ] Why does `expire_on_commit=False` matter in Async SQLAlchemy, and what error happens without it?
- [ ] When should you use `selectinload` vs. `joinedload`, and why is `lazy="raise"` recommended?
- [ ] What do `pool_size`, `max_overflow`, `pool_pre_ping=True`, and PgBouncer each solve?
- [ ] How does FastAPI's `lifespan` + `Depends(get_db)` manage the engine and per-request session lifecycle?

---

> **Next:** [Chapter 10: MongoDB (with FastAPI) →](./ch10-mongodb.md)
