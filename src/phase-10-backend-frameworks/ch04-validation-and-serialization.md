# Chapter 4: Validation and Serialization

> **Navigation:** [← Chapter 3: Dependency Injection, Middleware and Lifecycle](./ch03-dependency-injection-middleware-and-lifecycle.md) | [Phase 10 Home](./README.md) | [Chapter 5: Request and Response Handling →](./ch05-request-and-response-handling.md)

---

## 1. Introduction

Every HTTP request that hits your FastAPI server comes from the outside world—a browser, a mobile app, a webhook, or a curious script sending malformed JSON. Before your business logic or database ever touches that data, you need a strict checkpoint that verifies its shape, types, and rules, and then strips out any internal secrets before sending a response back.

In FastAPI, **Pydantic v2** handles both sides of that boundary: **validation** (turning untrusted incoming bytes into safe, typed Python objects) and **serialization** (turning Python or ORM objects back into clean JSON). Even better, FastAPI uses those exact same models to automatically generate your **OpenAPI** specification, **JSON Schema**, and interactive **Swagger UI** and **ReDoc** documentation.

---

## 2. Prerequisites

- [Chapter 1: FastAPI & ASGI Introduction](./ch01-fastapi-and-asgi-introduction.md) — basic FastAPI app setup and `async def` endpoints.
- [Chapter 2: FastAPI Routing and Requests](./ch02-fastapi-routing-and-requests.md) — `Path`, `Query`, request bodies, and `response_model`.
- [Chapter 3: Dependency Injection, Middleware and Lifecycle](./ch03-dependency-injection-middleware-and-lifecycle.md) — `Annotated` and `Depends`.
- Basic familiarity with Python type hints (`str`, `int`, `list`, `dict`, `| None`).

---

## 3. Simple Point-by-Point Explanations

### 1. Why Validate at the Boundary
- **Plain analogy:** Think of your API boundary like airport security. You check passports and luggage at the gate *before* anyone boards the plane—not after they are already in the cockpit.
- **Technical meaning:** Validating at the HTTP boundary ensures that invalid types, missing fields, negative prices, or unexpected extra keys fail immediately with a `422 Unprocessable Entity` response. Your service layer and database never have to guess whether `user_id` is an `int` or a string like `"abc"`.

### 2. Pydantic v2 Models in Request and Response
- **Plain analogy:** A Pydantic `BaseModel` is a strict blueprint with built-in inspection. Give it raw JSON, and it either hands you a clean Python object with the exact types you asked for, or a detailed list of everything that didn't match.
- **Technical meaning:** Pydantic v2 runs on `pydantic-core` (written in Rust), making validation and serialization dramatically faster than v1. You define classes inheriting from `BaseModel` for both incoming request payloads and outgoing response payloads.

### 3. `Field`, `Query`, `Path`, and `Body` (plus `Annotated`)
- **Plain analogy:** If `BaseModel` is the blueprint for a whole house, `Field`, `Query`, `Path`, and `Body` are the tape measures and labels on individual rooms and doors.
- **Technical meaning:**
  - `Field(...)` adds constraints and metadata (like `min_length`, `gt`, `description`, `examples`) to attributes inside a `BaseModel`.
  - `Path(...)` validates URL path segments (e.g., `/users/{user_id}`).
  - `Query(...)` validates URL query parameters (e.g., `?page=1&limit=20`).
  - `Body(...)` marks a parameter as coming from the JSON request body (useful for single scalar body fields or multiple body models).
  - **`Annotated[int, Query(ge=1)]`** is the modern FastAPI standard: the Python type (`int`) stays clean for editors and static type checkers (`mypy`/`pyright`), while FastAPI metadata (`Query(ge=1)`) lives inside `Annotated[...]`.

### 4. Response Models and Filtering
- **Plain analogy:** A restaurant kitchen has raw ingredients, recipes, and staff notes, but the waiter only brings the plated dish to the table.
- **Technical meaning:** Your database model might contain `hashed_password`, `internal_notes`, or `is_deleted`. By setting `response_model=UserOut` on the route decorator—or using a return type annotation `-> UserOut`—FastAPI filters out every field not declared on `UserOut`.
- **`response_model_exclude_unset=True`** tells FastAPI to omit fields that were not explicitly set on the returned model (very useful for `PATCH` responses or sparse payloads).

### 5. DTO Patterns (`UserCreate`, `UserUpdate`, `UserOut`)
- **Plain analogy:** You don't use the same form to apply for a driver's license, update your address, and display your public ID card.
- **Technical meaning:** **Data Transfer Objects (DTOs)** are separate Pydantic schemas for each operation instead of one bloated `User` model:
  - `UserCreate`: requires `email` and `password` (input only).
  - `UserUpdate`: all fields optional (`str | None = None`) for partial `PATCH` updates.
  - `UserOut`: includes `id`, `email`, `created_at`—never `password`.

### 6. Custom Validators (`@field_validator`, `@model_validator`)
- **Plain analogy:** Type checks verify that an envelope contains a date; custom validators check that the return date is actually *after* the departure date.
- **Technical meaning:**
  - `@field_validator("username")` validates or transforms a single field (use `mode="before"` to clean raw input like stripping spaces, or `mode="after"` to validate the already-typed value).
  - `@model_validator(mode="after")` validates relationships across *multiple* fields on the model (e.g., `password == confirm_password`, or `end_date > start_date`).

### 7. Serialization and `model_config`
- **Plain analogy:** `model_config` is the settings panel on a translator—telling it whether it can read directly from database objects or accept alternate field names.
- **Technical meaning:** In Pydantic v2, you configure model behavior with `model_config = ConfigDict(...)`:
  - `from_attributes=True` (formerly `orm_mode=True`): lets Pydantic read attributes directly from SQLAlchemy/ORM objects (`user.email`) instead of requiring a `dict`.
  - `populate_by_name=True`: allows populating a field by either its Python attribute name (`first_name`) or its `alias` (`firstName`).
  - `extra="forbid"`: rejects unknown JSON keys instead of silently ignoring them.

### 8. Error Format Design (RFC 9457 Problem Details)
- **Plain analogy:** Instead of every shop writing receipts in a different language, RFC 9457 is a universal receipt format for API errors.
- **Technical meaning:** **RFC 9457** (which replaced RFC 7807) standardizes HTTP error JSON with five core members and `Content-Type: application/problem+json`:
  - `type`: URI identifying the error category (e.g., `"https://api.example.com/errors/validation"`).
  - `title`: short, human-readable summary (e.g., `"Validation Error"`).
  - `status`: HTTP status code (`422`).
  - `detail`: human-readable explanation of this specific occurrence.
  - `instance`: URI of the specific request or resource that failed (e.g., `"/api/v1/users"`).

### 9. Custom Handlers for `RequestValidationError`
- **Plain analogy:** FastAPI's default `422` error message is like a raw mechanic's diagnostic dump; a custom exception handler translates it into a clean dashboard warning for your frontend.
- **Technical meaning:** Registering `@app.exception_handler(RequestValidationError)` intercepts every Pydantic validation failure at the boundary so you can return a consistent RFC 9457 `application/problem+json` payload with an `errors` list.

### 10. OpenAPI Generation, Swagger UI (`/docs`), and ReDoc (`/redoc`)
- **Plain analogy:** OpenAPI is the architectural blueprint of your API; Swagger UI and ReDoc are the interactive 3D walkthroughs generated automatically from that blueprint.
- **Technical meaning:** FastAPI inspects your route paths, HTTP methods, `Annotated` parameters, and Pydantic models to emit an **OpenAPI 3.1** JSON document at `/openapi.json`.
  - **Swagger UI** (`/docs`) gives an interactive "Try it out" console.
  - **ReDoc** (`/redoc`) gives a clean three-column reference page.
  - **Disabling in production:** Publicly exposing `/docs` or `/openapi.json` on sensitive internal/production APIs can leak endpoint structure. You can disable them via `FastAPI(docs_url=None, redoc_url=None, openapi_url=None)` based on an environment variable.

### 11. JSON Schema
- **Plain analogy:** If OpenAPI describes the whole building, JSON Schema describes the exact dimensions of each brick.
- **Technical meaning:** Every Pydantic v2 model can export a standard JSON Schema via `UserCreate.model_json_schema()`. FastAPI embeds these schemas under `components.schemas` in `/openapi.json`, enabling frontend TypeScript codegen, form generators, and contract testing.

### 12. Faster Serialization (`ORJSONResponse`, `msgspec`)
- **Plain analogy:** Python's built-in `json` module is a reliable city bus; `orjson` and `msgspec` are high-speed bullet trains for large payloads.
- **Technical meaning:**
  - `ORJSONResponse` (from `fastapi.responses`, requires `orjson`) serializes `datetime`, `UUID`, `dataclass`, and NumPy/nested dicts in Rust at ~5–10x the speed of stdlib `json`.
  - `msgspec` (`msgspec.Struct` + `msgspec.json.encode`) is a C-extension library that validates and encodes JSON in a single ultra-fast pass, ideal for high-throughput endpoints returning thousands of records.

---

## 4. How It Works Under the Hood

When a request arrives, FastAPI acts as a strict pipeline between raw HTTP bytes and your Python domain logic:

```mermaid
flowchart LR
    A["Raw HTTP Request (JSON / Query / Path)"] --> B["FastAPI Boundary"]
    B --> C["Pydantic v2 DTO (UserCreate / Query)"]
    C -->|"Validation Fails"| D["RequestValidationError -> RFC 9457 Handler (422)"]
    C -->|"Valid Typed Data"| E["Endpoint & Service Layer"]
    E --> F["ORM / Domain Object"]
    F --> G["Response Filter (UserOut / exclude_unset)"]
    G --> H["Serializer (JSONResponse / ORJSONResponse / msgspec)"]
    H --> I["HTTP Response (Clean JSON)"]
```

1. **Parsing & Validation:** Starlette reads the request bytes, and FastAPI passes Path, Query, Header, and Body inputs into Pydantic v2's `TypeAdapter` / `BaseModel` validators (running in `pydantic-core` Rust).
2. **Error Short-Circuit:** If any constraint fails, FastAPI raises `RequestValidationError` *before* your route function ever executes.
3. **Response Filtering:** When your route returns an ORM object or dict, FastAPI validates it against `response_model` (or the return type annotation), strips any unapproved fields, and passes the result to the response class (`JSONResponse`, `ORJSONResponse`, etc.).

> **Deep Dive (Optional / Skim for Now):** Why does `response_model` validate *outgoing* data too? Because if a developer accidentally returns a dict missing a required `UserOut` field or with the wrong type, FastAPI catches the bug immediately on the server instead of silently sending broken JSON to clients. If you already validated/constructed a trusted `UserOut` or `msgspec.Struct` and want maximum throughput on huge lists, returning a `Response` / `ORJSONResponse` directly bypasses FastAPI's `jsonable_encoder` overhead (the helper that converts `datetime`, `UUID`, `BaseModel`, etc., into JSON-safe dicts and lists).

---

## 5. Step-by-Step Code Examples

### Example 1: Boundary Parameters with `Annotated`, `Query`, `Path`, `Field`, and DTOs

```python
from datetime import datetime
from typing import Annotated

from fastapi import Body, FastAPI, Path, Query
from pydantic import BaseModel, ConfigDict, EmailStr, Field

app = FastAPI(title="Validation & Serialization Demo")


class UserCreate(BaseModel):
    email: EmailStr
    username: str = Field(min_length=3, max_length=30, pattern=r"^[a-zA-Z0-9_]+$")
    password: str = Field(min_length=10, max_length=128)


class UserUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    username: str | None = Field(default=None, min_length=3, max_length=30)
    bio: str | None = Field(default=None, max_length=200)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True, populate_by_name=True)

    id: int
    email: EmailStr
    username: str
    bio: str | None = None
    created_at: datetime = Field(alias="createdAt")


@app.get("/users/{user_id}", response_model=UserOut)
async def get_user(
    user_id: Annotated[int, Path(ge=1, description="Positive user ID")],
    include_bio: Annotated[bool, Query()] = True,
) -> dict[str, object]:
    # Simulate an internal DB record containing a secret field
    db_record = {
        "id": user_id,
        "email": "ada@example.com",
        "username": "ada_lovelace",
        "bio": "First programmer" if include_bio else None,
        "hashed_password": "$argon2id$secret_never_exposed",
        "createdAt": datetime.now(),
    }
    return db_record


@app.patch("/users/{user_id}", response_model=UserOut, response_model_exclude_unset=True)
async def update_user(
    user_id: Annotated[int, Path(ge=1)],
    payload: Annotated[UserUpdate, Body()],
) -> UserOut:
    # response_model_exclude_unset=True omits fields not set on the returned UserOut
    return UserOut(
        id=user_id,
        email="ada@example.com",
        username=payload.username or "ada_lovelace",
        createdAt=datetime.now(),
    )
```

### Example 2: Custom Validators (`@field_validator` and `@model_validator`)

```python
from datetime import date
from pydantic import BaseModel, Field, field_validator, model_validator


class BookingRequest(BaseModel):
    guest_name: str = Field(min_length=2)
    check_in: date
    check_out: date
    promo_code: str | None = None

    @field_validator("guest_name", mode="before")
    @classmethod
    def strip_guest_name(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip()
        return value

    @field_validator("promo_code")
    @classmethod
    def uppercase_promo(cls, value: str | None) -> str | None:
        if value is not None:
            return value.upper()
        return value

    @model_validator(mode="after")
    def validate_dates(self) -> "BookingRequest":
        if self.check_out <= self.check_in:
            raise ValueError("check_out must be after check_in")
        return self
```

### Example 3: RFC 9457 Problem Details + Custom `RequestValidationError` Handler

```python
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

app = FastAPI()


@app.exception_handler(RequestValidationError)
async def problem_validation_handler(
    request: Request,
    exc: RequestValidationError,
) -> JSONResponse:
    problem_body = {
        "type": "https://api.example.com/problems/validation-error",
        "title": "Request validation failed",
        "status": 422,
        "detail": f"{len(exc.errors())} validation error(s) in request.",
        "instance": str(request.url.path),
        "errors": [
            {
                "field": ".".join(str(part) for part in err["loc"]),
                "message": err["msg"],
                "code": err["type"],
            }
            for err in exc.errors()
        ],
    }
    return JSONResponse(
        status_code=422,
        content=problem_body,
        media_type="application/problem+json",
    )
```

### Example 4: Disabling Docs in Production, JSON Schema, `ORJSONResponse`, and `msgspec`

```python
import os
import msgspec
from fastapi import FastAPI, Response
from fastapi.responses import ORJSONResponse
from pydantic import BaseModel

IS_PROD = os.getenv("APP_ENV") == "production"

app = FastAPI(
    title="High-Speed API",
    default_response_class=ORJSONResponse,
    docs_url=None if IS_PROD else "/docs",
    redoc_url=None if IS_PROD else "/redoc",
    openapi_url=None if IS_PROD else "/openapi.json",
)


class ItemOut(BaseModel):
    id: int
    name: str
    price_cents: int


# Inspect JSON Schema programmatically
ITEM_JSON_SCHEMA = ItemOut.model_json_schema()


class FastItem(msgspec.Struct):
    id: int
    name: str
    price_cents: int


@app.get("/items-orjson", response_model=list[ItemOut])
async def list_items_orjson() -> list[dict[str, object]]:
    return [{"id": 1, "name": "Keyboard", "price_cents": 9900}]


@app.get("/items-msgspec")
async def list_items_msgspec() -> Response:
    payload = [FastItem(id=1, name="Keyboard", price_cents=9900)]
    return Response(
        content=msgspec.json.encode(payload),
        media_type="application/json",
    )
```

---

## 6. Common Beginner Mistakes

1. **Using one giant `User` model for everything:** Putting `password` and `id` on a single `User` schema either leaks `password` in responses or forces clients to send a fake `id` when creating a user. Always split into `UserCreate`, `UserUpdate`, and `UserOut`.
2. **Forgetting `from_attributes=True` with SQLAlchemy:** Passing an ORM instance to `UserOut` without `model_config = ConfigDict(from_attributes=True)` raises a `ValidationError` because Pydantic expects a `dict` by default.
3. **Mutating/validating without `Annotated`:** Writing `limit: int = Query(ge=1)` works in older FastAPI, but `Annotated[int, Query(ge=1)] = 20` is cleaner, reusable across routes, and keeps default values separate from validation rules.
4. **Assuming `docs_url=None` hides your API if `/openapi.json` is still enabled:** If you want docs disabled in production, disable `docs_url=None`, `redoc_url=None`, *and* `openapi_url=None` together.
5. **Leaking raw `RequestValidationError` details in public APIs:** FastAPI's default error format is great for development, but production frontends and external consumers expect a consistent contract like RFC 9457 (`application/problem+json`).

---

## 7. Real-World Usage

- **E-commerce & Fintech APIs:** Strict `Field(gt=0)` checks on quantities and amounts, `extra="forbid"` on payment payloads so typos in optional fields are never silently ignored, and `ORJSONResponse` for large catalog responses.
- **Multi-team Frontend/Backend Contracts:** Exporting `/openapi.json` in CI to auto-generate TypeScript types (`openapi-typescript`), while keeping Swagger UI disabled in production.
- **Enterprise Error Handling:** Standardizing every `400`, `404`, `422`, and `500` response onto RFC 9457 Problem Details so mobile apps and web dashboards parse errors uniformly.

---

## 8. Quick Cheat Sheet

| Feature | FastAPI / Pydantic v2 Syntax | Purpose |
| :--- | :--- | :--- |
| Boundary param | `Annotated[int, Query(ge=1, le=100)] = 20` | Type-safe query validation |
| Path param | `Annotated[int, Path(ge=1)]` | Validate URL path segments |
| Model field | `Field(min_length=3, alias="firstName")` | Constraints + JSON alias |
| ORM support | `model_config = ConfigDict(from_attributes=True)` | Read SQLAlchemy/ORM attributes |
| Alias flexibility | `ConfigDict(populate_by_name=True)` | Accept Python name or alias |
| Response filter | `@app.get(..., response_model=UserOut)` | Strip internal/secret fields |
| Omit unset | `response_model_exclude_unset=True` | Skip unset optional fields |
| Field validator | `@field_validator("email", mode="before")` | Clean/check one field |
| Cross-field check | `@model_validator(mode="after")` | Validate multiple fields together |
| Custom 422 | `@app.exception_handler(RequestValidationError)` | Return RFC 9457 Problem Details |
| Fast JSON | `default_response_class=ORJSONResponse` | Rust-speed JSON serialization |
| Hide docs in prod | `docs_url=None, redoc_url=None, openapi_url=None` | Disable Swagger/ReDoc/OpenAPI |

---

## 9. Practice Exercises

1. **DTO Split & Filtering:** Build a `/products` `POST` and `GET` pair using `ProductCreate`, `ProductOut`, and a simulated DB dict containing an internal `supplier_cost_cents` field. Verify `supplier_cost_cents` never appears in the response.
2. **Cross-Field Validator:** Create a `DiscountCoupon` model with `percent_off: int | None` and `amount_off_cents: int | None`. Write a `@model_validator(mode="after")` ensuring *exactly one* of them is provided.
3. **RFC 9457 Handler:** Add a custom `RequestValidationError` handler to a FastAPI app that returns `status`, `type`, `title`, `detail`, `instance`, and `application/problem+json`. Test it with an invalid `Query(ge=1)` parameter.

---

## 10. Mastery Checkpoint

- [ ] Can I explain why validating at the HTTP boundary protects downstream services and databases?
- [ ] Can I write `Annotated[int, Query(ge=1)]`, `Path`, `Body`, and `Field` constraints cleanly?
- [ ] Do I know why `UserCreate`, `UserUpdate`, and `UserOut` should be separate DTOs?
- [ ] Can I use `@field_validator` and `@model_validator` in Pydantic v2?
- [ ] Do I know what `ConfigDict(from_attributes=True, populate_by_name=True)` does?
- [ ] Can I implement an RFC 9457 Problem Details handler for `RequestValidationError`?
- [ ] Do I know how to disable Swagger UI (`/docs`), ReDoc (`/redoc`), and `/openapi.json` in production, and when to use `ORJSONResponse` or `msgspec`?

---

> **Next:** [Chapter 5: Request and Response Handling →](./ch05-request-and-response-handling.md)
