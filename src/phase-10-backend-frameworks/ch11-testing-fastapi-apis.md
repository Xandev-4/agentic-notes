# Chapter 11: Testing FastAPI APIs

> **Navigation:** [← Chapter 10: FastAPI & Starlette Internals](./ch10-fastapi-and-starlette-internals.md) | [Phase 10 Home](./README.md) | [Chapter 12: Professional FastAPI Architecture →](./ch12-professional-fastapi-architecture.md)

---

## 1. Introduction

Untested APIs break silently: a schema rename breaks a mobile client, a missing RBAC check exposes admin endpoints, or a database query fails only against real PostgreSQL. FastAPI was designed from day one to be **remarkably easy to test**—you can call your ASGI app directly in memory without even opening a network port, swap out dependencies cleanly with `app.dependency_overrides`, and spin up disposable PostgreSQL containers in seconds.

By the end of this chapter, you will clearly understand:
- **How `pytest` tests FastAPI APIs** synchronously and asynchronously.
- **`TestClient` (sync, `anyio` portal) vs. `httpx.AsyncClient` with `ASGITransport` and `asgi-lifespan`**.
- **Swapping dependencies with `app.dependency_overrides`** (and always clearing overrides in teardown).
- **Real test databases using Testcontainers (`testcontainers[postgres]`)**.
- **Fast test isolation via SQLAlchemy 2.0 transaction rollback** (`join_transaction_mode="create_savepoint"`).
- **Test data generation** with `polyfactory` (for Pydantic models), `factory_boy`, and `faker`.
- **Mocking external HTTP services** with `respx`, `pytest-httpx`, and VCR.
- **Authentication & RBAC tests**, **integration vs. end-to-end tests**, **contract testing** (Schemathesis against `/openapi.json`, Pact), and **coverage (`pytest-cov`) + CI**.

---

## 2. Prerequisites

Before starting this chapter, you should be comfortable with:
- FastAPI routing, `Depends`, and `lifespan` from Chapters 2–3.
- Async SQLAlchemy 2.0 sessions (`AsyncSession`) from Chapter 9.
- Authentication (`OAuth2PasswordBearer`, JWTs, RBAC) from Chapter 6.
- Basic `pytest` fixtures from Phase 5.

---

## 3. Simple Point-by-Point Explanations

### 3.1 `pytest` for FastAPI APIs

**Everyday analogy:** Think of `pytest` as an automated flight simulator. Before passengers board your airplane (production), the simulator runs hundreds of automated checks—bad weather, engine failure, invalid inputs—in seconds.

For FastAPI, your test suite typically uses:
- `pytest` as the test runner.
- `pytest-asyncio` (or `anyio`'s pytest plugin) so you can write `async def test_...():` functions.
- `httpx` (required by both `TestClient` and `AsyncClient`).

---

### 3.2 `TestClient` vs. `httpx.AsyncClient` + `ASGITransport` (+ `asgi-lifespan`)

**Everyday analogy:**
- **`TestClient`** is like driving a car on an indoor dyno: it looks synchronous from the outside, while an `anyio` blocking portal runs the async engine in a background thread.
- **`httpx.AsyncClient` + `ASGITransport`** is driving directly on the same async track as your app—no thread bridge needed, which prevents event-loop mismatch bugs with `AsyncSession` and Redis!

Key differences:
1. **`fastapi.testclient.TestClient(app)` (sync):**
   - Built on Starlette's `TestClient` + `httpx`.
   - Uses an **`anyio` portal** (`BlockingPortal`) in a background thread to run your async ASGI app from synchronous `def test_...()` functions.
   - Using `with TestClient(app) as client:` triggers FastAPI's `lifespan` startup/shutdown automatically.
   - **Gotcha:** Because `TestClient` runs the app on *its own* background event loop, sharing an `AsyncSession` or `asyncpg` pool created on pytest's main event loop causes `RuntimeError: Task got Future attached to a different loop`.
2. **`httpx.AsyncClient` + `ASGITransport(app=app)` (async):**
   - Runs directly on the **same event loop** as your `async def test_...()` function!
   - **Important:** `ASGITransport` alone does **not** run FastAPI's `lifespan` events (`@asynccontextmanager async def lifespan(app)`). Wrap `app` with **`asgi-lifespan`** (`async with LifespanManager(app) as manager:`) so startup/shutdown hooks (like creating `httpx.AsyncClient` or DB pools) execute properly!

---

### 3.3 `app.dependency_overrides` (and Clearing in Teardown)

**Everyday analogy:** Imagine a movie stunt double. During normal filming (`production`), the real star (`get_db` or `get_current_user`) performs. During a dangerous test scene, you temporarily swap in a stunt double (`override_get_db`)—and as soon as the scene ends, you **must** take the stunt double off the set (`app.dependency_overrides.clear()`).

FastAPI stores a dictionary `app.dependency_overrides: dict[Callable, Callable]`. Whenever `solve_dependencies()` sees a dependency function `dep`, it checks `app.dependency_overrides.get(dep, dep)` first.

**Golden rule:** Always clear overrides in fixture teardown (`yield` + `app.dependency_overrides.clear()` or `del app.dependency_overrides[dep]`), otherwise one test's fake user or test DB leaks into every test that runs after it!

---

### 3.4 Test Databases with Testcontainers (`testcontainers[postgres]`)

**Everyday analogy:** Instead of testing your kitchen recipes in a toy plastic oven (SQLite) when your restaurant uses a commercial gas oven (PostgreSQL), Testcontainers automatically spins up a real, disposable Docker PostgreSQL container at the start of `pytest` and throws it away when tests finish.

Why `testcontainers[postgres]` beats SQLite for testing PostgreSQL apps:
- SQLite lacks PostgreSQL-specific types (`UUID`, `JSONB`, `ARRAY`), strict `ALTER TABLE` behavior, and `FOR UPDATE` locking.
- With a **session-scoped** `PostgresContainer("postgres:16-alpine")` fixture, Docker starts once per test run (~1–2 seconds), runs Alembic migrations (or `Base.metadata.create_all`), and gives every test a real Postgres engine.

---

### 3.5 Test Isolation with Transaction Rollback (`create_savepoint`)

**Everyday analogy:** Imagine playing a video game where every test loads the exact same save file, plays a level (inserts rows, commits them), and then resets to the save file in 1 millisecond—without reinstalling the game.

If each test truncates tables, tests get slow. Instead, SQLAlchemy 2.0 gives us **`join_transaction_mode="create_savepoint"`**:
1. Before each test, open a real DB connection and start an **outer transaction** (`conn.begin()`).
2. Bind an `AsyncSession` to that connection with `join_transaction_mode="create_savepoint"`.
3. Even if your FastAPI endpoint calls `await session.commit()`, SQLAlchemy only commits a **nested `SAVEPOINT`**—not the outer transaction!
4. After the test finishes, roll back the outer transaction (`await outer_tx.rollback()`). Every row created during the test vanishes instantly.

> **Deep Dive (Optional / Skim for Now):**
> In SQLAlchemy 1.4, nesting `session.commit()` inside a test transaction required custom event listeners (`@event.listens_for(session, "after_transaction_end")`) to reopen `begin_nested()`. SQLAlchemy 2.0 replaced that boilerplate with a single parameter: `AsyncSession(bind=conn, join_transaction_mode="create_savepoint", expire_on_commit=False)`. Every `session.commit()` inside your service or router becomes `RELEASE SAVEPOINT`, while the outer test transaction stays uncommitted and rolls back cleanly at fixture teardown.

---

### 3.6 Fixtures and Factories (`polyfactory`, `factory_boy`, `faker`)

**Everyday analogy:** Typing out 15-field JSON dictionaries by hand in every test is like hand-carving every LEGO brick. A factory stamps out valid, randomized objects in one line, letting your test specify *only* the one field it cares about (e.g., `role="admin"`).

- **`polyfactory` (`ModelFactory`):** Built specifically for **Pydantic v2** (and dataclasses). Give it any `BaseModel` like `UserCreate`, and `UserCreateFactory.build()` generates valid emails, UUIDs, ints, and nested models automatically!
- **`factory_boy`:** Ideal for generating **SQLAlchemy ORM models** with relationships (`SubFactory`, `Sequence`).
- **`faker`:** Powers realistic names, emails, dates, and addresses (`fake.email()`, `fake.uuid4()`), often used under the hood by both `polyfactory` and `factory_boy`.

---

### 3.7 Mocking External Services (`respx`, `pytest-httpx`, VCR)

**Everyday analogy:** If your API calls Stripe or OpenAI, you don't want `pytest` charging real credit cards or failing when Wi-Fi drops. You put a flight-control simulator in front of `httpx.AsyncClient`.

- **`respx`:** Intercepts `httpx` requests cleanly with pattern matching (`respx.post("https://api.stripe.com/v1/charges").mock(return_value=Response(200, json={...}))`). Supports `assert_all_mocked` and call-count assertions.
- **`pytest-httpx`:** Provides an `httpx_mock` pytest fixture for quick `httpx_mock.add_response(...)` stubbing.
- **VCR (`pytest-recording` / `vcrpy`):** Records real HTTP interactions to YAML "cassettes" the first time, then replays them offline in CI—great for complex third-party APIs.

---

### 3.8 Authentication & RBAC Tests, Integration vs. E2E Tests

- **Auth & RBAC tests:** For every protected route, test all three cases:
  1. **401 Unauthorized:** No token or expired/invalid JWT.
  2. **403 Forbidden:** Valid JWT, but wrong role (e.g., `"viewer"` hitting an `"admin"` endpoint).
  3. **200 / 201 Allowed:** Valid JWT with the required role/permission.
  You can either generate real short-lived test JWTs *or* override `get_current_user` via `app.dependency_overrides` for unit/integration speed—just make sure at least one suite tests the real JWT middleware/dependency!
- **Integration vs. End-to-End (E2E) tests:**
  - **Integration tests:** Test FastAPI routes + Pydantic + real DB (`Testcontainers`) + mocked external HTTP (`respx`) via `ASGITransport` (no TCP socket). Fast and thorough.
  - **End-to-End (E2E) tests:** Hit a real running `uvicorn` server over HTTP (or Docker Compose stack) with real/sandboxed dependencies to verify TLS, headers, migrations, and startup.

---

### 3.9 Contract Testing (Schemathesis & Pact)

**Everyday analogy:** Your `/openapi.json` schema is a promise to every frontend and mobile developer. **Schemathesis** is an automated chaos monkey that reads that promise and throws thousands of edge-case requests at your API to catch crashes (`500`s) or responses that violate your own schema!

> **Deep Dive (Optional / Skim for Now):**
> **Schemathesis** uses property-based testing (`hypothesis`) directly against FastAPI's `/openapi.json` (in-memory via `schemathesis.openapi.from_asgi("/openapi.json", app)` or over HTTP). It automatically generates boundary inputs (empty strings, huge ints, missing optional fields, weird Unicode) and verifies: (1) no `500 Internal Server Error`, (2) response status codes match OpenAPI, and (3) response JSON matches your `response_model` schema. **Pact** complements this for **consumer-driven contracts** between microservices: the consumer publishes a Pact JSON file of expected requests/responses, and the FastAPI provider verifies it can satisfy every consumer's expectations in CI.

---

### 3.10 Coverage (`pytest-cov`) and CI

Run tests with coverage in one command:

```bash
uv run pytest --cov=src --cov-report=term-missing --cov-fail-under=80
```

In CI (e.g., GitHub Actions), run `uv sync`, execute `pytest` (with Docker available for Testcontainers), upload coverage, and run `ruff` / `mypy` before merging.

---

## 4. Visual / Mental Model

```mermaid
flowchart LR
    Pytest["pytest (async test)"] --> Client["httpx.AsyncClient + ASGITransport"]
    Pytest --> Lifespan["asgi-lifespan (LifespanManager)"]
    Lifespan --> App["FastAPI App"]
    Client --> App
    App --> Overrides["app.dependency_overrides (get_db, get_current_user)"]
    Overrides --> Session["AsyncSession (join_transaction_mode='create_savepoint')"]
    Session --> PG["Testcontainers PostgreSQL"]
    App -->|"Outbound HTTP"| Respx["respx / pytest-httpx Mock"]
```

---

## 5. Complete Code Examples

### Example 1: Async FastAPI Test Setup (`conftest.py`) with `ASGITransport`, `asgi-lifespan`, `Testcontainers`, and `create_savepoint`

```python
from collections.abc import AsyncIterator, Iterator

import pytest
from asgi_lifespan import LifespanManager
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, create_async_engine
from testcontainers.postgres import PostgresContainer

from app.db import Base, get_db
from app.main import app


@pytest.fixture(scope="session")
def pg_url() -> Iterator[str]:
    """Start one disposable PostgreSQL container for the entire test session."""
    with PostgresContainer("postgres:16-alpine") as postgres:
        # Convert psycopg2 URL to asyncpg URL
        sync_url = postgres.get_connection_url()
        yield sync_url.replace("postgresql+psycopg2://", "postgresql+asyncpg://")


@pytest.fixture(scope="session")
async def db_engine(pg_url: str) -> AsyncIterator[AsyncEngine]:
    engine = create_async_engine(pg_url, echo=False)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield engine
    await engine.dispose()


@pytest.fixture
async def db_session(db_engine: AsyncEngine) -> AsyncIterator[AsyncSession]:
    """Isolate every test inside a rolled-back outer transaction + savepoint."""
    async with db_engine.connect() as conn:
        outer_tx = await conn.begin()
        session = AsyncSession(
            bind=conn,
            join_transaction_mode="create_savepoint",
            expire_on_commit=False,
        )
        try:
            yield session
        finally:
            await session.close()
            await outer_tx.rollback()


@pytest.fixture
async def client(db_session: AsyncSession) -> AsyncIterator[AsyncClient]:
    """AsyncClient wired to FastAPI via ASGITransport + LifespanManager."""

    async def override_get_db() -> AsyncIterator[AsyncSession]:
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    try:
        async with LifespanManager(app) as manager:
            transport = ASGITransport(app=manager.app)
            async with AsyncClient(
                transport=transport,
                base_url="http://testserver",
            ) as ac:
                yield ac
    finally:
        # Critical: never leak overrides to other tests
        app.dependency_overrides.clear()
```

---

### Example 2: `polyfactory`, `respx` Mocking, and RBAC Tests (`test_orders.py`)

```python
import httpx
import pytest
import respx
from polyfactory.factories.pydantic_factory import ModelFactory
from pydantic import BaseModel, Field

from app.auth import User, get_current_user
from app.main import app


class OrderCreate(BaseModel):
    item_sku: str = Field(min_length=3)
    quantity: int = Field(ge=1, le=100)


class OrderCreateFactory(ModelFactory[OrderCreate]):
    __model__ = OrderCreate


@pytest.mark.asyncio
async def test_create_order_mocks_payment_gateway(client: httpx.AsyncClient) -> None:
    payload = OrderCreateFactory.build(quantity=2).model_dump()

    app.dependency_overrides[get_current_user] = lambda: User(id=1, role="customer")
    try:
        with respx.mock(assert_all_called=True) as mock_http:
            mock_http.post("https://payments.example.com/charge").mock(
                return_value=httpx.Response(200, json={"charge_id": "ch_123"})
            )
            resp = await client.post("/orders", json=payload)

        assert resp.status_code == 201
        assert resp.json()["charge_id"] == "ch_123"
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_admin_endpoint_rbac(client: httpx.AsyncClient) -> None:
    # 1. Unauthenticated -> 401
    resp_anon = await client.get("/admin/metrics")
    assert resp_anon.status_code == 401

    # 2. Non-admin role -> 403
    app.dependency_overrides[get_current_user] = lambda: User(id=2, role="viewer")
    try:
        resp_forbidden = await client.get("/admin/metrics")
        assert resp_forbidden.status_code == 403
    finally:
        app.dependency_overrides.clear()

    # 3. Admin role -> 200
    app.dependency_overrides[get_current_user] = lambda: User(id=1, role="admin")
    try:
        resp_ok = await client.get("/admin/metrics")
        assert resp_ok.status_code == 200
    finally:
        app.dependency_overrides.clear()
```

---

### Example 3: Contract Testing with Schemathesis (`test_contract.py`)

```python
import schemathesis
from fastapi.testclient import TestClient

from app.main import app

schema = schemathesis.openapi.from_asgi("/openapi.json", app)


@schema.parametrize()
def test_api_contract(case: schemathesis.Case) -> None:
    """Auto-generate edge-case requests from /openapi.json and validate responses."""
    with TestClient(app) as client:
        response = client.request(
            method=case.method,
            url=case.formatted_path,
            params=case.query,
            headers=case.headers,
            json=case.body if isinstance(case.body, (dict, list)) else None,
        )
    case.validate_response(response)
```

*(Note: Schemathesis also provides `case.call_asgi()` directly for async tests without `TestClient`.)*

---

## 6. Common Beginner Mistakes

1. **Forgetting `app.dependency_overrides.clear()` in teardown:** If a test fails before reaching the end of the function, an un-cleared override stays active and silently breaks subsequent tests. Always use `try ... finally` or a `yield` fixture.
2. **Mixing `TestClient` with `AsyncSession` created on pytest's event loop:** `TestClient` runs your app in a separate `anyio` thread loop, causing `Future attached to a different loop` errors. Use `httpx.AsyncClient` + `ASGITransport` for async DB tests.
3. **Using `ASGITransport` without `asgi-lifespan`:** Your `lifespan` startup code (DB pools, shared `httpx.AsyncClient`, ML models) won't run, causing `AttributeError: 'State' object has no attribute ...` during tests.
4. **Testing only against SQLite:** SQLite lets invalid Postgres queries, missing casts, or broken migrations pass. Use `testcontainers[postgres]` for integration tests.

---

## 7. Real-World Usage

- **Fast local feedback + strict CI:** Engineers run fast unit & `create_savepoint` integration tests locally in < 3 seconds, while GitHub Actions runs the full suite + Schemathesis + `pytest --cov-fail-under=80`.
- **Zero-flakiness external APIs:** Payment, email, and LLM calls are always mocked with `respx` or VCR in CI so tests never fail due to third-party rate limits or network blips.

---

## 8. Quick Cheat Sheet

| Tool / Pattern | Purpose |
| :--- | :--- |
| `TestClient(app)` | Sync testing via `anyio` portal (great for simple apps) |
| `httpx.AsyncClient` + `ASGITransport` | Native async testing on the same event loop |
| `asgi_lifespan.LifespanManager` | Runs `lifespan` startup/shutdown with `ASGITransport` |
| `app.dependency_overrides` | Swap dependencies (`get_db`, `get_current_user`) in tests |
| `testcontainers[postgres]` | Disposable real PostgreSQL Docker container for tests |
| `join_transaction_mode="create_savepoint"` | SQLAlchemy 2.0 fast per-test rollback isolation |
| `polyfactory` / `factory_boy` / `faker` | Generate valid Pydantic / ORM test data |
| `respx` / `pytest-httpx` / VCR | Mock or record/replay outbound HTTP calls |
| `schemathesis` / `pact` | OpenAPI fuzzing & consumer-driven contract testing |
| `pytest --cov=src --cov-fail-under=80` | Enforce test coverage threshold in CI |

---

## 9. Practice Exercises

1. **Async Test Harness:** Write a `conftest.py` using `httpx.AsyncClient`, `ASGITransport`, and `LifespanManager` for one of your Phase 10 apps and verify `lifespan` startup runs once per test.
2. **RBAC Matrix:** Pick an endpoint and write parameterized tests covering `401` (no auth), `403` (wrong role), and `200` (authorized role).
3. **Schemathesis Fuzzing:** Run `uv run schemathesis run http://127.0.0.1:8000/openapi.json` against a running local FastAPI server and fix any `500` or schema mismatch it discovers.

---

## 10. Mastery Checkpoint

Before moving on to Chapter 12, make sure you can answer **yes** to every item:

- [ ] Do I know when to use `TestClient` vs. `httpx.AsyncClient` + `ASGITransport` + `LifespanManager`?
- [ ] Do I always clear `app.dependency_overrides` in fixture teardown?
- [ ] Can I explain how `join_transaction_mode="create_savepoint"` isolates database tests without truncating tables?
- [ ] Can I generate Pydantic test payloads with `polyfactory` and mock outbound `httpx` calls with `respx`?
- [ ] Do I know how to test authentication (`401`), RBAC (`403`), and OpenAPI contracts (Schemathesis)?

---

> **Next:** [Chapter 12: Professional FastAPI Architecture →](./ch12-professional-fastapi-architecture.md)
