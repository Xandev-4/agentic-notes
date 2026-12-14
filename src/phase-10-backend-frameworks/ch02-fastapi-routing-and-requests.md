# Chapter 2: FastAPI Routing and Requests

> **Navigation:** [← Chapter 1: FastAPI & ASGI Introduction](./ch01-fastapi-and-asgi-introduction.md) | [Phase 10 Home](./README.md) | [Chapter 3: Dependency Injection, Middleware and Lifecycle →](./ch03-dependency-injection-middleware-and-lifecycle.md)

---

## 1. Introduction

An HTTP API is fundamentally a mapping from **(HTTP Method + URL Path + Input Data)** to **(Python Function + Status Code + Response Body)**. In Chapter 1, you started your first FastAPI server. Now it is time to master how FastAPI routes incoming requests, extracts and validates every part of an HTTP request, organizes growing codebases with `APIRouter`, and shapes outgoing responses safely.

By the end of this chapter, you will clearly understand:
- **The `FastAPI` application object** and its configuration options (`title`, `version`, `docs_url`, `lifespan`).
- **Path operation decorators** and the five core HTTP methods (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`).
- **Path parameters** with automatic type validation and the **route ordering pitfall** (`/users/me` before `/users/{user_id}`).
- **Query parameters** (required, optional, defaults, and `Annotated` constraints).
- **Request bodies** validated with **Pydantic v2** models.
- **Headers, cookies, and form fields** (`Header`, `Cookie`, `Form`).
- **Response classes and HTTP status codes** (`status.HTTP_201_CREATED`, `JSONResponse`, `PlainTextResponse`, `HTMLResponse`, `RedirectResponse`).
- **`APIRouter`** and **API versioning** (`/api/v1/...`).
- **Serving static files** with `StaticFiles`.
- **`async def` vs. `def` handlers and the `anyio` threadpool** (including why `time.sleep` inside `async def` freezes the entire server).
- **`response_model` and response filtering** (like ensuring `hashed_password` is never leaked to clients).

---

## 2. Prerequisites

Before starting this chapter, you should be comfortable with:
- Running a FastAPI app with `fastapi dev` or `uvicorn` ([Chapter 1](./ch01-fastapi-and-asgi-introduction.md)).
- Pydantic `BaseModel` basics and Python `Annotated` type hints from Phase 5.
- HTTP methods and status codes (`200`, `201`, `204`, `404`, `422`) from Phase 7.

---

## 3. Simple Point-by-Point Explanations

### 3.1 The `FastAPI` Application Object

**Everyday analogy:** The `FastAPI()` object is the **front desk and switchboard** of a hotel. Every guest (HTTP request) arrives at the front desk first, and the switchboard decides which room (endpoint function) handles them—and also holds the hotel directory (`/docs`).

`FastAPI` inherits from Starlette's `Starlette` class and adds OpenAPI generation, Pydantic validation, and dependency injection. You can configure metadata and docs paths right when creating `app`:

```python
from fastapi import FastAPI

app = FastAPI(
    title="TaskFlow API",
    description="Project management backend",
    version="1.0.0",
    docs_url="/docs",       # Set to None to disable Swagger UI in production
    redoc_url="/redoc",
)
```

---

### 3.2 Path Operation Decorators (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`)

**Everyday analogy:** A URL path (`/tasks`) is a **street address**, and the HTTP method (`GET`, `POST`, etc.) is **what you want to do at that address**—read the mailbox (`GET`), drop off a new package (`POST`), replace the whole sign (`PUT`), repaint one letter (`PATCH`), or tear down the mailbox (`DELETE`).

In FastAPI, a **path operation** is a function decorated with `@app.<method>("/path")`:

| Decorator | HTTP Method | Typical Use | Idempotent? |
| :--- | :--- | :--- | :--- |
| `@app.get("/tasks")` | `GET` | Read/list resources (no side effects) | Yes |
| `@app.post("/tasks")` | `POST` | Create a new resource or trigger an action | No |
| `@app.put("/tasks/{id}")` | `PUT` | **Full replacement** of an existing resource | Yes |
| `@app.patch("/tasks/{id}")` | `PATCH` | **Partial update** (only send fields you want to change) | Usually |
| `@app.delete("/tasks/{id}")` | `DELETE` | Delete a resource (often returns `204 No Content`) | Yes |

*Note: **Idempotent** means repeating the exact same request multiple times produces the same server state as making it once.*

---

### 3.3 Path Parameters & the Route Ordering Pitfall

**Everyday analogy:** Path parameters are **blank spaces on a printed form**—like `/users/{user_id}`. Whatever the client puts in that slot gets handed to your Python function as an argument.

Because you add a Python type hint (`user_id: int`), FastAPI automatically:
1. Parses `"42"` from the URL into the Python `int` `42`.
2. Rejects `/users/abc` with a clean `422 Unprocessable Entity` JSON error before your function even runs!

#### Critical Pitfall: Route Ordering!
FastAPI (via Starlette) evaluates routes **in the exact order they are registered, top to bottom**.

If you define `/users/{user_id}` **before** `/users/me`, a request to `GET /users/me` matches `/users/{user_id}` with `user_id = "me"`, which fails integer validation (`422`) or hits the wrong handler!

**Rule:** Always place **static/specific routes** (`/users/me`) **before** dynamic parameterized routes (`/users/{user_id}`).

---

### 3.4 Query Parameters

**Everyday analogy:** If a path parameter identifies *which* resource (`/tasks`), query parameters are the **filter and sort knobs** after the `?`—like `/tasks?status=open&limit=20&offset=0`.

Any function parameter in a FastAPI endpoint that is **not** in the URL path and is a simple scalar type (`int`, `str`, `bool`, `float`, or `Enum`) is automatically treated as a **query parameter**:
- **Required query param:** `q: str` (no default value -> client must send `?q=...`).
- **Optional with default:** `limit: int = 20` (if omitted, uses `20`).
- **Optional nullable:** `status: str | None = None`.
- **Validated with `Query`:** `q: Annotated[str | None, Query(min_length=2, max_length=50)] = None`.

---

### 3.5 Request Bodies with Pydantic Models

For `POST`, `PUT`, and `PATCH` requests, clients send structured JSON in the **request body**. In FastAPI, you declare a **Pydantic `BaseModel`** parameter:

1. FastAPI reads the JSON body.
2. Validates every field type and constraint via Pydantic v2.
3. Passes a fully typed Python model instance to your function.
4. Documents the JSON schema automatically in `/docs`.

If the client sends invalid JSON or wrong types (e.g., `"priority": "high"` when `int` is expected), FastAPI returns `422` with exact field-level error locations.

---

### 3.6 Headers, Cookies, and Form Fields

Not all inputs come from the URL or JSON body:
- **HTTP Headers (`Header`):** Metadata like `X-Request-ID`, `User-Agent`, or `Authorization`. Note: FastAPI automatically converts underscores to hyphens (`x_api_key: Annotated[str, Header()]` reads `X-Api-Key`), because HTTP headers are case-insensitive and use hyphens.
- **Cookies (`Cookie`):** Small key-value pairs stored by browsers (e.g., `session_id: Annotated[str | None, Cookie()] = None`).
- **Form Fields (`Form`):** Used for HTML forms or OAuth2 login endpoints (`application/x-www-form-urlencoded`), e.g. `username: Annotated[str, Form()]`. Requires `python-multipart` (included in `fastapi[standard]`).

---

### 3.7 Response Classes and Status Codes

By default, returning a `dict`, `list`, or Pydantic model returns **`200 OK`** with `JSONResponse`.

You can customize both:
- **Status codes (`status` module):** Always use named constants like `status.HTTP_201_CREATED` (for `POST` creation) or `status.HTTP_204_NO_CONTENT` (for `DELETE` with no body) instead of magic numbers.
- **Response classes (`fastapi.responses`):**
  - `JSONResponse`: Explicit JSON with custom status/headers.
  - `PlainTextResponse`: Plain text (`text/plain`)—great for `/robots.txt` or Prometheus metrics.
  - `HTMLResponse`: HTML pages (`text/html`).
  - `RedirectResponse`: HTTP `307` / `302` / `301` redirects.
  - `FileResponse` / `StreamingResponse`: Covered in depth in Chapter 5.

---

### 3.8 `APIRouter` and API Versioning (`/api/v1/...`)

**Everyday analogy:** A growing company doesn't put HR, Finance, and Engineering in one giant room. It gives each department its own office (`APIRouter`), and the main building directory (`app.include_router(...)`) connects them under clear floor numbers (`/api/v1/users`, `/api/v1/tasks`).

`APIRouter` works just like `FastAPI()`, letting you group related endpoints in separate files (`users.py`, `tasks.py`) with shared:
- `prefix` (e.g., `prefix="/tasks"` or `prefix="/api/v1"`)
- `tags` (groups endpoints cleanly in Swagger UI)
- `dependencies` (e.g., require auth on every route in a router)

**API Versioning:** Mounting routers under `/api/v1` (e.g., `app.include_router(v1_router, prefix="/api/v1")`) lets you later introduce `/api/v2` with breaking schema changes without breaking existing mobile apps or customers still on `v1`.

---

### 3.9 Static Files (`StaticFiles`)

If your FastAPI backend also serves static assets (CSS, JavaScript bundles, images, or a built frontend), you can mount a directory using Starlette's `StaticFiles` (re-exported by `fastapi.staticfiles`):

```python
from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

app = FastAPI()
app.mount("/static", StaticFiles(directory="static"), name="static")
```

Now a request to `GET /static/logo.png` serves `./static/logo.png` directly without needing a route function.

---

### 3.10 `async def` vs. `def` Handlers and the `anyio` Threadpool

This is one of the most important performance concepts in FastAPI:

- **`async def` handlers** run **directly on the main `asyncio` event loop thread**. There is only **one** event loop thread per worker process!
  - If you `await asyncio.sleep(2)` or `await db.execute(...)`, the event loop pauses *just that coroutine* and serves other users immediately.
  - **Danger:** If you call **`time.sleep(2)`** (or `requests.get()`, or `sqlite3`) inside `async def`, there is no `await` yield point—the **entire event loop thread freezes** for 2 seconds. Every single user hitting your server stalls!
- **`def` (sync) handlers** are automatically detected by FastAPI/Starlette and dispatched to **`anyio`'s worker threadpool** (default limit: **40 threads** per worker process).
  - That means `time.sleep(2)` inside a `def` handler blocks *one worker thread*, **not** the event loop, so other requests continue normally.
  - However, if all 40 threads get stuck on slow sync calls, new `def` requests queue up waiting for a free thread.

---

### 3.11 `response_model` and Response Filtering

**Everyday analogy:** A restaurant kitchen has raw ingredients, supplier invoices, and secret recipes—but the waiter only brings the **plated dish** to the customer's table.

Your internal database or user dictionary often contains sensitive or internal fields like `hashed_password`, `internal_notes`, or `is_superuser`. If you return that object directly, you leak secrets!

Setting `response_model=UserPublic` on your decorator tells FastAPI + Pydantic v2 to **filter and validate** the outgoing data:
1. Any field **not** in `UserPublic` (such as `hashed_password`) is **stripped out** automatically.
2. Output types are serialized cleanly and documented in OpenAPI.

---

## 4. How It Works Under the Hood

### 4.1 Route Matching Order

```mermaid
flowchart TD
    Req["Incoming Request: GET /users/me"] --> R1{"Match /users/me ?"}
    R1 -->|"Yes (Static route first!)"| H1["Run read_current_user()"]
    R1 -->|"No (e.g. GET /users/42)"| R2{"Match /users/{user_id: int} ?"}
    R2 -->|"Yes & valid int"| H2["Run read_user(user_id=42)"]
    R2 -->|"Invalid int (e.g. /users/abc)"| Err422["Return 422 Validation Error"]
    R2 -->|"No match"| Err404["Return 404 Not Found"]
```

### 4.2 `async def` vs. `def` Execution Path (`anyio` Threadpool)

```mermaid
flowchart LR
    EL["Main Asyncio Event Loop (1 Thread)"] -->|"Handler is async def"| Coro["Runs directly on Event Loop"]
    Coro -->|"await I/O"| Free["Event Loop stays FREE"]
    Coro -->|"time.sleep() (BUG!)"| Freeze["FREEZES entire server!"]
    EL -->|"Handler is def (sync)"| TP["Dispatched to AnyIO Threadpool (40 threads)"]
    TP -->|"time.sleep() / sync DB"| Safe["Blocks 1 thread; Event Loop stays FREE"]
```

---

## 5. Step-by-Step Code Examples

### Example 1: Complete Routing, Validation, `APIRouter`, and `response_model`

Here is a complete, runnable FastAPI application demonstrating path/query/body/header/cookie parameters, route ordering, status codes, `response_model` filtering, and `/api/v1` versioning with `APIRouter`:

```python
from typing import Annotated
from fastapi import APIRouter, Cookie, FastAPI, Header, HTTPException, Path, Query, status
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, EmailStr, Field


# --- 1. Pydantic Schemas (Input vs. Public Output) ---
class UserCreate(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=80)
    password: str = Field(min_length=8)


class UserPublic(BaseModel):
    id: int
    email: EmailStr
    full_name: str


class TaskUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=120)
    done: bool | None = None


# Fake in-memory store (contains sensitive hashed_password!)
FAKE_USERS: dict[int, dict[str, object]] = {
    1: {
        "id": 1,
        "email": "ada@example.com",
        "full_name": "Ada Lovelace",
        "hashed_password": "argon2id$secret_never_leak_this",
    }
}
FAKE_TASKS: dict[int, dict[str, object]] = {
    1: {"id": 1, "title": "Learn FastAPI routing", "done": False}
}


# --- 2. Modular APIRouter ---
users_router = APIRouter(prefix="/users", tags=["Users"])
tasks_router = APIRouter(prefix="/tasks", tags=["Tasks"])


# IMPORTANT: Static route `/users/me` MUST come BEFORE `/users/{user_id}`!
@users_router.get("/me", response_model=UserPublic)
async def read_current_user(
    x_client_version: Annotated[str | None, Header()] = None,
    session_id: Annotated[str | None, Cookie()] = None,
) -> dict[str, object]:
    _ = (x_client_version, session_id)  # Available for logging/auth
    return FAKE_USERS[1]


@users_router.get("/{user_id}", response_model=UserPublic)
async def read_user(
    user_id: Annotated[int, Path(ge=1, description="Positive integer user ID")],
) -> dict[str, object]:
    user = FAKE_USERS.get(user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    return user


@users_router.post(
    "/",
    response_model=UserPublic,
    status_code=status.HTTP_201_CREATED,
)
async def create_user(payload: UserCreate) -> dict[str, object]:
    new_id = max(FAKE_USERS) + 1
    new_user: dict[str, object] = {
        "id": new_id,
        "email": payload.email,
        "full_name": payload.full_name,
        "hashed_password": f"hashed_{payload.password}",  # Filtered out by UserPublic!
    }
    FAKE_USERS[new_id] = new_user
    return new_user


@tasks_router.get("/")
async def list_tasks(
    done: Annotated[bool | None, Query(description="Filter by completion")] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
) -> list[dict[str, object]]:
    items = list(FAKE_TASKS.values())
    if done is not None:
        items = [t for t in items if t["done"] is done]
    return items[:limit]


@tasks_router.patch("/{task_id}")
async def patch_task(task_id: int, payload: TaskUpdate) -> dict[str, object]:
    task = FAKE_TASKS.get(task_id)
    if task is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found")
    # exclude_unset=True updates ONLY fields the client actually sent
    updates = payload.model_dump(exclude_unset=True)
    task.update(updates)
    return task


@tasks_router.delete("/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_task(task_id: int) -> None:
    if task_id not in FAKE_TASKS:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found")
    del FAKE_TASKS[task_id]


# --- 3. Versioned API Router (/api/v1) & Main App ---
api_v1 = APIRouter(prefix="/api/v1")
api_v1.include_router(users_router)
api_v1.include_router(tasks_router)

app = FastAPI(title="TaskFlow API", version="1.0.0")
app.include_router(api_v1)


@app.get("/robots.txt", response_class=PlainTextResponse, include_in_schema=False)  # Hide from /docs and /openapi.json
def robots() -> str:
    return "User-agent: *\nDisallow: /api/\n"
```

### Example 2: Form Fields (`Form`) Endpoint

```python
from typing import Annotated
from fastapi import FastAPI, Form

app = FastAPI()


@app.post("/login")
async def login_form(
    username: Annotated[str, Form()],
    password: Annotated[str, Form(min_length=6)],
) -> dict[str, str]:
    # In real apps, verify password hash and issue a JWT (Chapter 6)
    return {"logged_in_as": username}
```

---

## 6. Common Beginner Mistakes

1. **Defining `/users/{user_id}` before `/users/me`:** FastAPI matches routes top-to-bottom. Always put fixed paths (`/users/me`) above parameterized paths (`/users/{user_id}`).
2. **Returning ORM/DB objects without `response_model`:** Returning a raw user dict or SQLAlchemy model without `response_model` can accidentally expose `hashed_password` or internal columns in JSON responses.
3. **Using `PUT` semantics for `PATCH` without `exclude_unset=True`:** If a client sends `{"done": true}` to `PATCH /tasks/1`, calling `payload.model_dump()` without `exclude_unset=True` will include `"title": None` and overwrite the existing title!
4. **Calling `time.sleep()` or `requests.get()` inside `async def`:** This blocks the single event loop thread and freezes all concurrent requests.
5. **Forgetting `python-multipart` for `Form(...)`:** `Form` and `UploadFile` require `python-multipart` (already included if you installed `"fastapi[standard]"`).

---

## 7. Real-World Usage

- **Modular microservices & monoliths:** Real FastAPI codebases split domains into `APIRouter` modules (`auth.py`, `users.py`, `billing.py`) and mount them under `/api/v1`.
- **Strict input/output separation:** Every endpoint uses separate input schemas (`UserCreate`, `UserUpdate`) and output schemas (`UserPublic`) via `response_model`, guaranteeing API contracts never leak database internals.
- **Mixed async/sync workloads:** I/O endpoints use `async def` with `asyncpg`/`httpx.AsyncClient`, while legacy sync SDKs (like `boto3` or PDF generation) use plain `def` so FastAPI's `anyio` threadpool isolates the blocking call.

---

## 8. Quick Cheat Sheet

| Feature | FastAPI Syntax | Notes |
| :--- | :--- | :--- |
| Path parameter | `@app.get("/items/{item_id}")` | Type hint (`item_id: int`) validates & converts |
| Query parameter | `limit: Annotated[int, Query(le=100)] = 20` | Function arg not in path |
| JSON body | `payload: ItemCreate` | Pydantic `BaseModel` parameter |
| Header / Cookie | `Annotated[str, Header()]` / `Cookie()` | Underscores map to hyphens in `Header` |
| Form field | `Annotated[str, Form()]` | Needs `python-multipart` |
| Status code | `status_code=status.HTTP_201_CREATED` | Set on the route decorator |
| Response filter | `response_model=UserPublic` | Strips unlisted fields like `hashed_password` |
| Router & versioning | `APIRouter(prefix="/api/v1")` | Included with `app.include_router(...)` |
| Static files | `app.mount("/static", StaticFiles(directory="static"))` | Serves files directly |

---

## 9. Practice Exercises

1. **Route Ordering Fix:** Write a FastAPI app with `/products/featured` and `/products/{product_id: int}`. Intentionally put `{product_id}` first, call `GET /products/featured` in `/docs` to observe the `422` error, and then fix the ordering.
2. **Safe `PATCH` + `response_model`:** Build a `POST /accounts` and `PATCH /accounts/{account_id}` endpoint using `AccountCreate`, `AccountUpdate` (with `model_dump(exclude_unset=True)`), and `AccountPublic` (`response_model=AccountPublic`) so `secret_token` is stored in memory but never returned in any response.
3. **API Versioning:** Create two routers (`v1` and `v2`) under `/api/v1/status` and `/api/v2/status` returning different payload shapes, and mount both on one `FastAPI` app.

---

## 10. Mastery Checkpoint

Before moving on to Chapter 3, make sure you can answer **yes** to every item:

- [ ] Can I configure a `FastAPI` app and attach `GET`, `POST`, `PUT`, `PATCH`, and `DELETE` routes?
- [ ] Do I know why static routes like `/users/me` must be declared before `/users/{user_id}`?
- [ ] Can I extract and validate **path**, **query**, **body**, **header**, **cookie**, and **form** inputs?
- [ ] Do I know how to return custom status codes (`status.HTTP_201_CREATED`, `204`) and response classes (`PlainTextResponse`, `HTMLResponse`)?
- [ ] Can I organize endpoints into `APIRouter` modules with `/api/v1` versioning and mount `StaticFiles`?
- [ ] Can I explain why `time.sleep()` inside `async def` freezes the server while `def` uses the `anyio` threadpool?
- [ ] Do I use `response_model` to filter out sensitive fields like `hashed_password`?

---

> **Next:** [Chapter 3: Dependency Injection, Middleware and Lifecycle →](./ch03-dependency-injection-middleware-and-lifecycle.md)
