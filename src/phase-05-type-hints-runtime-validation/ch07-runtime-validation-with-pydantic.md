# Chapter 7: Runtime Validation with Pydantic

> **Navigation:** [← Chapter 6: Classes, Dataclasses and Typed OOP](./ch06-classes-dataclasses-and-typed-oop.md) | [Phase 5 Home](./README.md) | [Chapter 8: Typing Tooling and Configuration →](./ch08-typing-tooling-and-configuration.md)

---

## 1. Introduction

Up through Chapter 6, you used Python type hints to catch bugs **before your code ever runs**—inside your editor and in `mypy` or `pyright`. That is **static type checking**.

But the moment your backend opens a port to the internet, reads a `.env` file, or calls a third-party REST API, static type checkers cannot help you. A JSON payload arriving over HTTP does not care what your type hints say. If a client sends `"age": "twenty"` instead of `"age": 20`, Python will happily store `"twenty"` in an `age: int` attribute—until your code crashes three functions later with a confusing `TypeError`.

**Pydantic v2** bridges that gap. It turns your Python type annotations into a **high-speed runtime border patrol** written in Rust (`pydantic-core`), validating, coercing, and serializing untrusted data at every system boundary.

By the end of this chapter, you will know how to:
- Explain **why Python type hints are ignored at runtime** and why **system boundaries** need runtime validation.
- Model and validate structured data with Pydantic v2 **`BaseModel`**, **`Field()`** constraints, and **`ConfigDict`**.
- Distinguish **validation**, **parsing/coercion**, and **strict mode**.
- Write custom **`@field_validator`** and **`@model_validator`** hooks.
- Validate standalone types (lists, dicts, unions, `TypedDict`) with **`TypeAdapter`**.
- Serialize models with **`model_dump()`**, **`model_dump_json()`**, **aliases**, and **`@computed_field`**.
- Build **discriminated unions**, **generic models**, and **JSON Schemas** (`model_json_schema()`).
- Manage and validate **environment variables and settings** with **`pydantic-settings`**.
- Format **`ValidationError`** cleanly and compare Pydantic with **`msgspec`**, **`attrs` + `cattrs`**, and plain **`dataclasses`**.
- Build **typed HTTP client wrappers** that never leak raw `dict[str, Any]` into your business logic.

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **Chapters 1–6 of Phase 5** — `Annotated`, `Literal`, `Union` (`A | B`), generics (`[T]`), `TypedDict`, and `dataclasses`.
- **JSON and HTTP basics** — dictionaries, lists, status codes, and environment variables.
- **Exception handling** (`try` / `except`) from Phase 1.

---

## 3. Simple Point-by-Point Explanations

### 3.1 Why Type Hints Are Not Enforced at Runtime

**Everyday Analogy: Road Signs vs. Speed Bumps**
Python type hints are like **speed limit signs** on a highway. A traffic camera (`mypy` / `pyright`) can read the sign and ticket you before you leave the garage, but the sign itself is just painted metal—it cannot physically stop a car from going 120 mph. If you want something to physically force cars to slow down at the entrance to a school zone, you need a **speed bump** (runtime validation).

**Exact Python 3.13 / 3.14 Rules:**
By design (PEP 484), Python treats type annotations as metadata stored on `__annotations__` (or lazily evaluated via `__annotate__` in Python 3.14 / PEP 649). The CPython interpreter **never** checks that arguments or attributes match their annotations at runtime.

```python
def charge_card(amount_cents: int) -> str:
    return f"Charged {amount_cents} cents"


# Python runs this without raising any error!
print(charge_card("not a number"))  # type: ignore[arg-type]
```

Even with `@dataclass`, Python stores `"not a number"` into an `int` field without complaining. That is intentional—checking every function call at runtime would make Python dramatically slower.

---

### 3.2 Why Runtime Validation Is Necessary at System Boundaries

**Everyday Analogy: Airport Customs / Bouncer at the Door**
Inside your house (your internal application modules), you trust your family—you don't ask your sibling for a passport every time they walk from the kitchen to the living room. That's **static type checking**: once data is already inside your system as trusted Python objects, `mypy` and `pyright` verify that your functions pass those objects around consistently.

At the **front door** (your **system boundaries**), strangers walk in off the street:
- Incoming HTTP request bodies, query parameters, and headers
- Responses from third-party APIs or webhooks
- Environment variables and `.env` / YAML / TOML config files
- Messages pulled from Kafka, RabbitMQ, or Redis queues
- Rows or JSONB blobs read from external files or legacy databases

You put a **bouncer / airport customs officer (Pydantic)** at the door. Every piece of untrusted data is inspected, cleaned, and converted into a verified Python object *once* at the boundary. Everything downstream receives a guaranteed-valid object.

```mermaid
flowchart LR
    Ext["Untrusted External Data (JSON / Env / API)"] -->|"1. Airport Customs (Pydantic v2)"| Val{"Valid?"}
    Val -->|"No"| Err["ValidationError (422 / Fail-Fast)"]
    Val -->|"Yes"| Mod["Trusted BaseModel Instance"]
    Mod -->|"2. Static Types Only (mypy / pyright)"| Core["Internal Business Logic"]
    Core --> Out["model_dump_json() Outbound Boundary"]
```

---

### 3.3 Pydantic v2 `BaseModel`

**Everyday Analogy: A Smart Blueprint with a Built-In Inspector**
A `dataclass` is a blank form: whatever you write on it, it accepts. A Pydantic `BaseModel` is a form with an **inspector standing right beside it**—the moment you instantiate the class, every field is checked, coerced if safe, and locked into the declared types.

**Exact Pydantic v2 Rules:**
Subclass `pydantic.BaseModel` and declare fields using standard type annotations.

```python
from datetime import datetime
from pydantic import BaseModel


class User(BaseModel):
    id: int
    email: str
    is_active: bool = True
    created_at: datetime


user = User(
    id="42",  # Coerced from str to int!
    email="ada@example.com",
    created_at="2026-01-15T09:30:00Z",  # Parsed into datetime!
)
print(user.id, type(user.id))  # 42 <class 'int'>
print(user.created_at.year)    # 2026
```

Key `BaseModel` constructors:
- `User(**data)` — validate from keyword arguments.
- `User.model_validate(data)` — validate from a `dict` or another object (with `from_attributes=True`).
- `User.model_validate_json(raw_bytes_or_str)` — parse JSON and validate in **one single Rust pass** (no intermediate `json.loads()` needed!).

---

### 3.4 Fields, Defaults, and `Field()` Constraints

**Everyday Analogy: Form Rules on a Passport Application**
Saying "Date of Birth must be a date" isn't enough—you also want rules like *"Age must be at least 18"*, *"Username must be 3–20 characters"*, and *"Each new account gets its own empty list of roles, not a shared list."*

**Exact Pydantic v2 Rules:**
Use `pydantic.Field(...)` (directly or inside `Annotated[...]`) to set defaults, numeric/string constraints, metadata, and `default_factory` for mutable defaults.

```python
from typing import Annotated
from uuid import UUID, uuid4
from pydantic import BaseModel, Field

PositiveInt = Annotated[int, Field(gt=0)]


class Product(BaseModel):
    # Mutable default: ALWAYS use default_factory, never tags: list[str] = []
    id: UUID = Field(default_factory=uuid4)
    sku: str = Field(min_length=3, max_length=20, pattern=r"^[A-Z0-9-]+$")
    price_cents: PositiveInt
    discount_pct: float = Field(default=0.0, ge=0.0, le=100.0)
    tags: list[str] = Field(default_factory=list, max_length=10)
    description: str | None = Field(default=None, description="Optional product summary")
```

Common `Field()` constraint arguments:
- **Numbers:** `gt` (`>`), `ge` (`>=`), `lt` (`<`), `le` (`<=`), `multiple_of`.
- **Strings / Sequences:** `min_length`, `max_length`.
- **Strings only:** `pattern` (regex).
- **Defaults:** `default=...`, `default_factory=...` (takes a zero-argument callable).
- **Metadata for JSON Schema / OpenAPI:** `title`, `description`, `examples`.

> **Tip:** Putting `Field(...)` inside `Annotated[int, Field(gt=0)]` lets you reuse the constrained type across multiple models cleanly and plays nicely with `mypy` / `pyright`!

---

### 3.5 Validation vs. Parsing and Coercion; Strict Mode

**Everyday Analogy: Flexible Receptionist vs. Strict Security Guard**
- **Lax mode (default in Pydantic):** A helpful receptionist. If you hand over `"42"` for an `int` field or `"true"` for a `bool` field (common in query strings and env vars), Pydantic **coerces** (parses) it into `42` and `True`.
- **Strict mode:** A strict security guard. `"42"` is a `str`, NOT an `int`—rejected immediately!

**Exact Pydantic v2 Rules:**
Pydantic v2 does **lax coercion** by default, but only when the conversion is unambiguous (for example, `"123"` → `123` works, `"12.5"` → `int` fails because it would lose `.5`; `12.0` → `int` works, `12.5` → `int` fails).

You can enable **strict mode** at three levels:
1. **Per-model:** `model_config = ConfigDict(strict=True)`
2. **Per-call:** `Model.model_validate(data, strict=True)` or `Model.model_validate_json(raw, strict=True)`
3. **Per-field:** Use `StrictInt`, `StrictStr`, `StrictBool`, `StrictFloat`, or `Field(strict=True)`.

```python
from pydantic import BaseModel, ConfigDict, StrictInt, ValidationError


class LaxOrder(BaseModel):
    qty: int


class StrictOrder(BaseModel):
    model_config = ConfigDict(strict=True)
    qty: int


class MixedOrder(BaseModel):
    qty: StrictInt  # Only this field is strict
    note: str


print(LaxOrder(qty="3").qty)  # 3 (coerced)

try:
    StrictOrder(qty="3")
except ValidationError as exc:
    print("Strict rejected string:", exc.errors()[0]["type"])  # int_type
```

Note that in JSON (`model_validate_json`), `strict=True` still allows ISO datetime strings to parse into `datetime` and JSON strings into `UUID` because JSON has no native `datetime` or `UUID` type.

---

### 3.6 Validators (`@field_validator`, `@model_validator`)

**Everyday Analogy: Custom Inspection Checkpoints**
Built-in `Field()` checks handle single-field rules like length or range. Sometimes you need custom logic:
- *"Normalize this email to lowercase before checking it"* → **`@field_validator(..., mode="before")`**
- *"Make sure the password isn't `'password123'` after it's parsed as a string"* → **`@field_validator(..., mode="after")`**
- *"Make sure `end_date` is after `start_date`"* (cross-field check!) → **`@model_validator(mode="after")`**

**Exact Pydantic v2 Rules:**
- `@field_validator("field_name", ...)` is a `@classmethod` that receives `(cls, value)` (and optionally `info: ValidationInfo` to inspect already-validated fields via `info.data`).
- `@model_validator(mode="after")` is an **instance method** `(self) -> Self` that runs after all fields are validated.
- `@model_validator(mode="before")` is a `@classmethod` `(cls, data: Any) -> Any` that inspects raw input before fields are parsed.

```python
from datetime import date
from typing import Self
from pydantic import BaseModel, field_validator, model_validator


class Booking(BaseModel):
    guest_email: str
    check_in: date
    check_out: date

    @field_validator("guest_email", mode="before")
    @classmethod
    def normalize_email(cls, v: object) -> object:
        if isinstance(v, str):
            return v.strip().lower()
        return v

    @field_validator("guest_email", mode="after")
    @classmethod
    def must_contain_at(cls, v: str) -> str:
        if "@" not in v:
            raise ValueError("guest_email must contain '@'")
        return v

    @model_validator(mode="after")
    def check_dates(self) -> Self:
        if self.check_out <= self.check_in:
            raise ValueError("check_out must be after check_in")
        return self
```

> **Note:** Prefer stacking `@field_validator` *above* `@classmethod` for `mypy`/`pyright` compatibility, and raise `ValueError` (or `AssertionError`) inside validators—Pydantic catches it and wraps it into a structured `ValidationError`.

---

### 3.7 `TypeAdapter`

> **Deep Dive (Optional / Skim for Now):** `TypeAdapter` lets you use Pydantic's Rust validation engine on *any* Python type—`list[User]`, `dict[str, int]`, unions, `TypedDict`, or standard `@dataclass`—without creating a wrapper `BaseModel`.

**Everyday Analogy: A Portable Handheld Scanner**
A `BaseModel` is a fixed airport security gate. A **`TypeAdapter`** is a handheld security scanner you can point at *any* luggage—like a bare `list[User]` returned by an API—without building a wrapper class around it.

**Exact Pydantic v2 Rules:**
Instantiate `TypeAdapter(SomeType)` **once** at module level (creating it builds the Rust schema, so reuse it rather than recreating it inside a hot loop).

```python
from pydantic import BaseModel, TypeAdapter


class Item(BaseModel):
    sku: str
    qty: int


# Create once at module level and reuse
ItemListAdapter = TypeAdapter(list[Item])

raw_json = b'[{"sku": "A1", "qty": "2"}, {"sku": "B2", "qty": 5}]'
items: list[Item] = ItemListAdapter.validate_json(raw_json)
print(items[0].qty)  # 2

# Also serializes back to JSON bytes directly:
json_bytes = ItemListAdapter.dump_json(items)
```

---

### 3.8 Serialization: `model_dump`, `model_dump_json`, Aliases, `@computed_field`

**Everyday Analogy: Packing a Suitcase for Two Different Trips**
Inside your Python app, you want snake_case names (`first_name`) and Python `datetime` objects. When sending data out to a JavaScript frontend, you need camelCase (`firstName`), JSON strings, maybe without internal fields like `password_hash`, plus derived fields like `full_name`.

**Exact Pydantic v2 Rules:**
- `model.model_dump()` → returns a Python `dict` (supports `exclude={"secret"}`, `include={...}`, `exclude_none=True`, `by_alias=True`, `mode="json"`).
- `model.model_dump_json()` → returns a JSON `str` directly from Rust (much faster than `json.dumps(model.model_dump())`).
- **Aliases:**
  - `alias="firstName"` — used for both input and output (when `by_alias=True`).
  - `validation_alias="first_name_in"` — input only.
  - `serialization_alias="firstName"` — output only.
  - `ConfigDict(populate_by_name=True)` — lets you pass *either* the Python field name or the alias when creating the model.
- **`@computed_field`:** Decorate a `@property` so it is included in `model_dump()`, `model_dump_json()`, and `model_json_schema()`.

```python
from pydantic import BaseModel, ConfigDict, Field, computed_field


class UserOut(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    first_name: str = Field(serialization_alias="firstName")
    last_name: str = Field(serialization_alias="lastName")
    password_hash: str = Field(exclude=True)  # Never serialized!

    @computed_field
    @property
    def full_name(self) -> str:
        return f"{self.first_name} {self.last_name}"


u = UserOut(first_name="Ada", last_name="Lovelace", password_hash="hashed")
print(u.model_dump(by_alias=True))
# {'firstName': 'Ada', 'lastName': 'Lovelace', 'full_name': 'Ada Lovelace'}
print(u.model_dump_json(by_alias=True))
```

---

### 3.9 Discriminated Unions

**Everyday Analogy: Express Lane by Ticket Color**
If a union has 5 possible event types (`UserCreated | OrderPaid | RefundIssued | ...`), checking each one from top to bottom is slow and produces noisy errors ("it failed all 5 schemas!"). If every event has a `"type"` tag, Pydantic jumps straight to the matching model in **O(1)** time.

**Exact Pydantic v2 Rules:**
Give each member model a `Literal[...]` tag field, then annotate the union with `Annotated[A | B, Field(discriminator="tag_field")]`.

```python
from typing import Annotated, Literal
from pydantic import BaseModel, Field


class CardPayment(BaseModel):
    method: Literal["card"]
    last4: str = Field(min_length=4, max_length=4)


class BankTransfer(BaseModel):
    method: Literal["bank"]
    iban: str


Payment = Annotated[CardPayment | BankTransfer, Field(discriminator="method")]


class Checkout(BaseModel):
    order_id: str
    payment: Payment


c = Checkout.model_validate(
    {"order_id": "ord_1", "payment": {"method": "card", "last4": "4242"}}
)
print(type(c.payment).__name__)  # CardPayment
```

---

### 3.10 Generic Models

**Everyday Analogy: A Reusable Envelope**
Instead of writing `UserPage`, `ProductPage`, and `OrderPage` separately, you write one generic `Page[T]` envelope that validates both the pagination metadata and every item inside `items: list[T]`.

**Exact Pydantic v2 Rules (Python 3.12+ / 3.13+):**
In Pydantic v2.10+, you can use PEP 695 generic syntax (`class Page[T](BaseModel):`) or the classic `Generic[T]` base class.

```python
from pydantic import BaseModel


class UserSummary(BaseModel):
    id: int
    name: str


class Page[T](BaseModel):
    items: list[T]
    total: int
    page: int = 1


user_page = Page[UserSummary].model_validate(
    {
        "items": [{"id": "1", "name": "Grace"}],
        "total": 1,
    }
)
print(user_page.items[0].id)  # 1 (validated as int!)
```

---

### 3.11 Settings Management & Environment Variable Validation (`pydantic-settings`)

**Everyday Analogy: Pre-Flight Checklist**
A pilot does not wait until the plane is at 30,000 feet to discover the fuel gauge is unplugged. Your backend should not wait until 3:00 AM when a user hits `/checkout` to crash with `KeyError: 'STRIPE_API_KEY'`.

**Exact `pydantic-settings` Rules:**
Install `pydantic-settings` (`pip install pydantic-settings`) and subclass `BaseSettings`. It automatically reads environment variables (case-insensitive by default), `.env` files, and secrets directories, and validates them at startup.

```python
from pydantic import Field, PostgresDsn, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: str = "development"
    port: int = Field(default=8000, ge=1, le=65535)
    database_url: PostgresDsn  # Pydantic's built-in PostgreSQL connection-string validator
    api_secret: SecretStr  # Masked as '**********' in logs and repr()!


# Call at startup; crashes immediately with a clear error if misconfigured
# settings = Settings()
```

Using `SecretStr` prevents accidental leaks when printing `settings` or logging exceptions.

---

### 3.12 Error Handling and `ValidationError` Formatting

When validation fails, Pydantic raises `pydantic.ValidationError`. You can inspect:
- `exc.error_count()` — number of validation failures.
- `exc.errors()` — list of dicts, each with `type`, `loc` (tuple path like `("items", 0, "price")`), `msg`, and `input`.
- `exc.json()` — JSON string of errors.

```python
from pydantic import BaseModel, Field, ValidationError


class Signup(BaseModel):
    username: str = Field(min_length=3)
    age: int = Field(ge=18)


def format_validation_errors(exc: ValidationError) -> list[dict[str, str]]:
    return [
        {
            "field": ".".join(str(part) for part in err["loc"]),
            "message": err["msg"],
            "code": err["type"],
        }
        for err in exc.errors()
    ]


try:
    Signup(username="ab", age=15)
except ValidationError as exc:
    print(format_validation_errors(exc))
```

---

### 3.13 JSON Schema Generation (`model_json_schema`)

Every `BaseModel` and `TypeAdapter` can export a standard **JSON Schema (Draft 2020-12)** dictionary via `.model_json_schema()` or `.json_schema()`.
- FastAPI uses this automatically to generate `/docs` (OpenAPI / Swagger).
- AI agent frameworks use this to tell LLMs the exact JSON shape for structured outputs / tool calling.

```python
import json
from pydantic import BaseModel, Field


class SearchQuery(BaseModel):
    query: str = Field(min_length=1, description="Search keywords")
    limit: int = Field(default=10, ge=1, le=100)


print(json.dumps(SearchQuery.model_json_schema(), indent=2))
```

---

### 3.14 Performance and the Rust Core (`pydantic-core`)

> **Deep Dive (Optional / Skim for Now):** Pydantic v1 was pure Python and could be a bottleneck on large JSON payloads. Pydantic v2 rewrote the entire validation and serialization engine in **Rust** (`pydantic-core`).

Why this matters in practice:
1. **5x–50x faster** than Pydantic v1.
2. **`model_validate_json(raw_bytes)`** parses JSON and validates types *inside Rust* without creating intermediate Python `dict` objects—always prefer it over `model_validate(json.loads(raw_bytes))`.
3. **`model_dump_json()`** serializes directly from Rust to UTF-8 JSON.
4. **Reuse `TypeAdapter` instances** at module level instead of recreating them per request.

---

### 3.15 Alternatives: `msgspec`, `attrs` + `cattrs`, Plain `dataclasses`

Pydantic is the default choice for Python web APIs (FastAPI, Litestar) and LLM apps, but it is not the only tool:

| Tool | Speed | Validation | JSON Schema | Best For |
| :--- | :--- | :--- | :--- | :--- |
| **Pydantic v2** | Very Fast (Rust) | Rich (validators, coercion, `Field`) | Built-in | Web APIs, settings, LLM structured output |
| **`msgspec`** | Fastest (C extension) | Fast type/constraint validation | Built-in | Ultra-high-throughput microservices, MessagePack/JSON |
| **`attrs` + `cattrs`** | Fast | Explicit converters (`cattrs`) | Via plugins | Clean domain models decoupled from serialization |
| **Plain `dataclasses`** | Fast instantiation | None at runtime | None | Internal data transfer *inside* already-validated boundaries |

---

### 3.16 Typed HTTP Client Wrappers

Never let `response.json()` return an untyped `dict[str, Any]` into your application! Wrap external HTTP calls in a typed client method that validates the response at the boundary using `model_validate_json`.

```python
from pydantic import BaseModel


class WeatherResponse(BaseModel):
    city: str
    temp_c: float
    condition: str


class WeatherClient:
    def get_weather(self, raw_response_body: bytes) -> WeatherResponse:
        # In real code: resp = self._http.get(...); resp.raise_for_status()
        # Validate immediately at the boundary:
        return WeatherResponse.model_validate_json(raw_response_body)
```

If the third-party API unexpectedly renames `temp_c` to `temperature`, your wrapper raises `ValidationError` immediately at the HTTP boundary instead of failing mysteriously somewhere deep in your billing or UI code.

---

## 4. How It Works Under the Hood

When you define a `BaseModel` subclass, Pydantic's metaclass inspects your class annotations (including `Annotated` metadata and `Field` constraints) **once at class definition time** and compiles a **core schema** tree. That core schema is handed to `pydantic-core` (Rust), which builds a fast validator and serializer state machine.

When you call `User.model_validate_json(payload)`:
1. Rust tokenizes the JSON bytes directly without allocating Python `dict`s.
2. Each token is checked and coerced against the compiled schema in Rust.
3. Custom Python `@field_validator` / `@model_validator` hooks are called only if you defined them.
4. If anything fails, all errors are collected into a `ValidationError` with exact `loc` paths; otherwise, a `User` instance is constructed.

---

## 5. Step-by-Step Code Examples

Let's put everything together into a realistic **webhook + config** example:
1. Validate startup config with `BaseSettings`.
2. Validate an incoming webhook payload using a discriminated union and `@model_validator`.
3. Serialize a clean response with `exclude` and `@computed_field`.

```python
from typing import Annotated, Literal
from pydantic import BaseModel, ConfigDict, Field, ValidationError, computed_field


class OrderCreated(BaseModel):
    event_type: Literal["order.created"]
    order_id: str
    amount_cents: int = Field(gt=0)
    internal_trace_id: str = Field(exclude=True)

    @computed_field
    @property
    def amount_dollars(self) -> float:
        return round(self.amount_cents / 100, 2)


class OrderRefunded(BaseModel):
    event_type: Literal["order.refunded"]
    order_id: str
    reason: str = Field(min_length=3)


WebhookEvent = Annotated[
    OrderCreated | OrderRefunded,
    Field(discriminator="event_type"),
]


class WebhookEnvelope(BaseModel):
    model_config = ConfigDict(extra="forbid")
    webhook_id: str
    event: WebhookEvent


raw_payload = b'''
{
  "webhook_id": "wh_99",
  "event": {
    "event_type": "order.created",
    "order_id": "ord_123",
    "amount_cents": 2599,
    "internal_trace_id": "secret-trace-xyz"
  }
}
'''

try:
    envelope = WebhookEnvelope.model_validate_json(raw_payload)
    print(envelope.event.model_dump_json())
except ValidationError as exc:
    print(exc.json())
```

---

## 6. Common Beginner Mistakes

1. **Mutable defaults without `default_factory`:** Writing `tags: list[str] = []` in older tools caused shared-list bugs; in Pydantic v2, always write `tags: list[str] = Field(default_factory=list)` for clarity and consistency.
2. **Calling `json.loads()` before `model_validate()`:** Use `Model.model_validate_json(raw_bytes)` directly—it skips Python dict allocation and is significantly faster.
3. **Creating `TypeAdapter(...)` inside a loop or request handler:** Instantiate `TypeAdapter(list[User])` once at module level and reuse it.
4. **Forgetting `@classmethod` under `@field_validator`:** `@field_validator` must wrap `@classmethod`, whereas `@model_validator(mode="after")` is an instance method taking `self`.
5. **Silently ignoring extra fields when you meant to reject them:** By default, Pydantic ignores unknown keys (`extra="ignore"`). Set `ConfigDict(extra="forbid")` on strict API request models if unknown fields should return a 422 error.

---

## 7. Real-World Usage

- **FastAPI / Litestar:** Request bodies, query params, and response models are Pydantic `BaseModel`s—giving you automatic validation, 422 error responses, and OpenAPI docs.
- **Configuration at Startup:** Every production service validates `PORT`, `DATABASE_URL`, and API keys with `pydantic-settings` before binding a socket.
- **LLM Structured Outputs:** OpenAI, Anthropic, and Gemini SDKs accept `BaseModel` classes directly (via `model_json_schema()`) and return validated Python objects.

---

## 8. Quick Cheat Sheet

| Task | Pydantic v2 API |
| :--- | :--- |
| Define a model | `class User(BaseModel): ...` |
| Model configuration | `model_config = ConfigDict(strict=True, extra="forbid")` |
| Field constraints & defaults | `Field(gt=0, min_length=3, default_factory=list)` |
| Validate dict / JSON | `User.model_validate(d)` / `User.model_validate_json(b)` |
| Validate non-model type | `TypeAdapter(list[User]).validate_json(b)` |
| Custom field / cross-field check | `@field_validator("x")` / `@model_validator(mode="after")` |
| Serialize to dict / JSON | `u.model_dump(by_alias=True)` / `u.model_dump_json()` |
| Computed output field | `@computed_field` + `@property` |
| Discriminated union | `Annotated[A \| B, Field(discriminator="kind")]` |
| Settings & `.env` validation | `class Settings(BaseSettings): ...` |
| Export JSON Schema | `User.model_json_schema()` |

---

## 9. Practice Exercises

1. **Strict Registration Model:** Create a `RegisterRequest(BaseModel)` with `username` (`min_length=3`, `max_length=20`, alphanumeric regex), `age` (`ge=13`), and `password` + `confirm_password`. Add a `@model_validator(mode="after")` that raises `ValueError` if the passwords do not match.
2. **Webhook Discriminated Union:** Model `EmailSent` (`kind: Literal["email"]`, `recipient: str`) and `SmsSent` (`kind: Literal["sms"]`, `phone: str`), combine them with `Field(discriminator="kind")`, and validate a JSON list of mixed events using `TypeAdapter(list[NotificationEvent])`.
3. **Startup Settings:** Write a `ServiceSettings(BaseSettings)` class with `debug: bool = False`, `max_workers: int = Field(default=4, ge=1, le=32)`, and `api_token: SecretStr`. Test it with `monkeypatch.setenv(...)` in `pytest` and verify `ValidationError` is raised when `max_workers=0`.

---

## 10. Mastery Checkpoint

Before moving on to Chapter 8, make sure you can answer **yes** to every item:

- [ ] Can I explain why Python type hints are not enforced at runtime and why system boundaries need Pydantic?
- [ ] Can I define a `BaseModel` with `Field()` constraints, `default_factory`, and `ConfigDict` options (`strict`, `extra="forbid"`, `populate_by_name`)?
- [ ] Do I know when to use `@field_validator` vs. `@model_validator(mode="after")`?
- [ ] Can I validate standalone types like `list[Model]` using a module-level `TypeAdapter`?
- [ ] Can I serialize models with `model_dump()`, `model_dump_json()`, aliases, `exclude=True`, and `@computed_field`?
- [ ] Can I build a discriminated union, a generic `BaseModel`, and a `BaseSettings` class for environment variable validation?

---

> **Next:** [Chapter 8: Typing Tooling and Configuration →](./ch08-typing-tooling-and-configuration.md)
