# Chapter 8: Design Patterns in Python

> **Navigation:** [← Chapter 7: Git and GitHub](./ch07-git-and-github.md) | [Phase 6 Home](./README.md) | [Capstone Project →](./capstone-project.md)

---

## 1. Introduction

In 1994, four authors ("the Gang of Four" or GoF) published *Design Patterns*, cataloging 23 reusable solutions to common object-oriented problems in C++ and Smalltalk. Many beginners read that book and immediately try to force heavy Java-style `AbstractFactoryBuilderProxy` hierarchies into Python—making their code 5x harder to read.

Python is a **multi-paradigm language** with **first-class functions, modules, `@dataclass`, protocols, and decorators**. Half of the classic GoF patterns collapse into **three lines of idiomatic Python**, while a few architectural patterns—like **Dependency Injection**, **Repository**, **Strategy**, **Adapter**, and **Middleware**—are the secret sauce behind clean, testable FastAPI and Django backends.

By the end of this chapter, you will know how to:
- Use **modules as singletons** (and understand `sys.modules` caching) instead of writing clunky Singleton classes.
- Apply **Factory**, **Abstract Factory**, and **Builder** patterns Pythonically.
- Swap behaviors cleanly with **Strategy (first-class functions)**, **Adapter**, **Observer/Signals**, and **Decorators** (pattern vs. `@decorator` syntax).
- Structure testable backends with **Dependency Injection** (manual, containers, FastAPI `Depends`), **Repository**, and **Unit of Work**.
- Recognize **Command**, **State**, **Template Method**, **Middleware / Chain of Responsibility**, **Result types vs. exceptions**, and **Plugin architectures**.
- **Avoid overengineering** by choosing the simplest Pythonic tool that solves the real problem.

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **Classes, inheritance, `@dataclass`, and `Protocol` / ABCs** (Phase 2).
- **First-class functions, closures, and `@decorator` syntax** (Phase 2–3).
- **Layered architecture and Dependency Inversion** (Phase 6 Chapter 1).

---

## 3. Simple Point-by-Point Explanations

### 3.1 Modules as Singletons (and the Module Cache)

In Java or C++, you write a **Singleton** class with a private constructor and `getInstance()` so only *one* shared instance (like a database pool or config object) exists in memory.

In Python, **every module is already a singleton**! The first time Python imports `config.py`, it executes the file once and caches the resulting module object in **`sys.modules`**. Every subsequent `import config` anywhere in your app returns that exact same cached module object.

```python
# db.py — imported everywhere, initialized once
from dataclasses import dataclass


@dataclass
class DatabasePool:
    dsn: str
    connected: bool = False


# Module-level instance: Python's natural singleton
pool = DatabasePool(dsn="postgresql://localhost/app")
```

If you ever *do* need lazy initialization on a class, prefer a module-level factory with `@functools.lru_cache(maxsize=1)` over overriding `__new__`.

---

### 3.2 Factory and Abstract Factory

A **Factory** is a function or method that decides *which* class or configured object to create based on input, hiding messy `if/elif` setup from callers.

In Python, **a plain function (or `@classmethod`) returning objects from a dictionary mapping** is usually all you need:

```python
from typing import Protocol


class Notifier(Protocol):
    def send(self, message: str) -> None: ...


class EmailNotifier:
    def send(self, message: str) -> None:
        print(f"Email: {message}")


class SlackNotifier:
    def send(self, message: str) -> None:
        print(f"Slack: {message}")


NOTIFIERS: dict[str, type[Notifier]] = {
    "email": EmailNotifier,
    "slack": SlackNotifier,
}


def create_notifier(channel: str) -> Notifier:
    cls = NOTIFIERS.get(channel)
    if cls is None:
        raise ValueError(f"Unknown channel: {channel}")
    return cls()
```

An **Abstract Factory** simply groups *families* of related factories together (for example, a `CloudStorageFactory` that creates matching `S3Uploader` + `S3Signer` in production vs. `LocalUploader` + `LocalSigner` in tests).

---

### 3.3 Builder

The **Builder** pattern constructs a complex object step by step (like customizing a burger: bun -> patty -> cheese -> sauce -> `build()`).

In Python, **keyword arguments with sensible defaults**, **`@dataclass`**, and **Pydantic models** replace 80% of Builder classes. You only reach for a fluent Builder (methods returning `self`) when building multi-step queries (like SQLAlchemy's `select(...).where(...).limit(...)`) or complex test fixtures.

```python
class QueryBuilder:
    def __init__(self, table: str) -> None:
        self._table = table
        self._filters: list[str] = []
        self._limit: int | None = None

    def where(self, condition: str) -> "QueryBuilder":
        self._filters.append(condition)
        return self

    def limit(self, count: int) -> "QueryBuilder":
        self._limit = count
        return self

    def build(self) -> str:
        sql = f"SELECT * FROM {self._table}"
        if self._filters:
            sql += " WHERE " + " AND ".join(self._filters)
        if self._limit is not None:
            sql += f" LIMIT {self._limit}"
        return sql
```

---

### 3.4 Strategy (The "Interchangeable Coffee Pods" Analogy)

Think of a **pod coffee machine**: the machine's brew button stays the same, but you can swap in an Espresso pod, a Decaf pod, or a Chai pod at runtime. That is the **Strategy** pattern—defining a family of interchangeable algorithms behind a common interface.

In Python, **functions are first-class objects**, so you rarely need a `DiscountStrategy` base class with 5 subclasses. Just pass a **function (`Callable`)**!

```python
from collections.abc import Callable

DiscountFn = Callable[[float], float]


def no_discount(total: float) -> float:
    return total


def vip_discount(total: float) -> float:
    return total * 0.85


def checkout(total: float, discount: DiscountFn = no_discount) -> float:
    return round(discount(total), 2)
```

---

### 3.5 Adapter (The "Electrical Plug Adapter" Analogy)

When you travel from the US to Europe, your laptop charger's prongs don't fit the wall socket. You don't rewire the hotel wall or buy a new laptop—you snap on a small **plug adapter** that translates one shape into the other.

In software, an **Adapter** wraps an incompatible third-party library or legacy class so it matches the clean `Protocol` your application expects:

```python
from typing import Protocol


class PaymentGateway(Protocol):
    def charge(self, cents: int) -> bool: ...


class LegacyStripeSDK:
    def make_payment(self, dollars: float) -> str:
        return "OK"


class StripeAdapter:
    def __init__(self, sdk: LegacyStripeSDK) -> None:
        self._sdk = sdk

    def charge(self, cents: int) -> bool:
        result = self._sdk.make_payment(dollars=cents / 100)
        return result == "OK"
```

```mermaid
flowchart LR
    subgraph Strategy["Strategy (Swappable Algorithm)"]
        Checkout["Checkout"] --> DiscountFn["discount_fn(total)"]
        DiscountFn --> VIP["vip_discount(total)"]
        DiscountFn --> Seasonal["seasonal_discount(total)"]
    end
    subgraph Adapter["Adapter (Incompatible Interface)"]
        App["Your App: PaymentGateway.charge(cents)"] --> SA["StripeAdapter.charge(cents)"]
        SA --> SDK["LegacyStripeSDK.make_payment(dollars)"]
    end
```

---

### 3.6 Observer and Signals

The **Observer** pattern lets an object (**subject**) notify a list of subscribers (**observers**) whenever an event happens—without knowing who those subscribers are. Examples: Django's `post_save` signals, `blinker`, or a simple list of callback functions:

```python
from collections.abc import Callable

EventHandler = Callable[[str], None]


class OrderEvents:
    def __init__(self) -> None:
        self._subscribers: list[EventHandler] = []

    def subscribe(self, handler: EventHandler) -> None:
        self._subscribers.append(handler)

    def emit(self, order_id: str) -> None:
        for handler in self._subscribers:
            handler(order_id)
```

---

### 3.7 The Decorator Pattern vs. Python `@decorator`s

Don't confuse the **GoF Decorator pattern** with **Python's `@decorator` syntax**—they are related, but distinct:
- **Python `@decorator` syntax:** Wraps a **function or class at definition time** (`@lru_cache`, `@app.get("/users")`) to add cross-cutting behavior like timing, caching, or auth checks.
- **GoF Decorator pattern:** Wraps an **object instance at runtime** with another object that implements the *same* interface (e.g., `LoggingRepository(CachingRepository(PostgresRepository()))`). Both are useful—use `@decorator` for functions, and object wrapping when stacking runtime behaviors on an instance.

---

### 3.8 Dependency Injection (Manual, Containers, FastAPI `Depends`)

Instead of a service creating its own database connection (`self.db = PostgresDB()`), **Dependency Injection (DI)** means **passing the dependency in from the outside** (`def __init__(self, db: UserRepo)`).

Three ways Python teams do DI:
1. **Manual (Constructor) DI (Recommended default):** Wire dependencies together in `main.py` or a `create_app()` factory. Zero magic, crystal-clear stack traces, trivial to test by passing a `FakeUserRepo()`.
2. **DI Containers (`dependency-injector`, `punq`, `dishka`):** Useful in very large apps with dozens of nested dependencies, though they add indirection.
3. **FastAPI `Depends`:** FastAPI has a built-in, lightweight DI system specifically for request handlers—it resolves, caches per-request, and cleans up dependencies (like DB sessions) automatically.

---

### 3.9 Repository and Unit of Work

The **Repository** pattern puts a **collection-like interface** (`get(id)`, `add(user)`, `list_active()`) in front of your database queries so business logic never imports SQLAlchemy or raw SQL directly.

```mermaid
flowchart LR
    Route["FastAPI Route (Depends)"] --> Service["OrderService (Business Logic)"]
    Service --> Repo["OrderRepository (Protocol)"]
    Repo -.-> PgRepo["PostgresOrderRepo (Production)"]
    Repo -.-> FakeRepo["InMemoryOrderRepo (Unit Tests)"]
```

> **Deep Dive (Optional / Skim for Now): Unit of Work (UoW)**
>
> What if creating an order must save to *two* repositories (`orders` and `inventory`) inside **one atomic database transaction**—so if inventory fails, the order rolls back? The **Unit of Work** pattern wraps a transaction in a Python context manager (`with uow:`):
> - On `__enter__`, it opens a DB session and exposes `uow.orders` and `uow.inventory`.
> - On normal exit, you call `uow.commit()`.
> - On exception in `__exit__`, it automatically calls `uow.rollback()`.

---

### 3.10 Command, State, and Template Method

> **Deep Dive (Optional / Skim for Now): Classic Behavioral GoF Patterns in Python**
>
> - **Command:** Encapsulate an action as an object (or `@dataclass` + `execute()` / `undo()`), useful for job queues (Celery/ARQ), CLI undo stacks, or audit logs. For simple callbacks, a closure or `functools.partial` is enough.
> - **State:** When an object's behavior changes dramatically by state (e.g., `Order` in `DRAFT -> PAID -> SHIPPED -> CANCELLED`), replace sprawling `if status == ...` chains with explicit state classes or a transition table (`dict[(State, Event), State]`).
> - **Template Method:** A base class defines a skeleton algorithm (`run()`) and subclasses override specific hook steps (`extract()`, `transform()`, `load()`). In Python, passing step functions (Strategy/composition) is often cleaner than inheritance.

---

### 3.11 Middleware and Chain of Responsibility

Think of **Chain of Responsibility** like **airport security checkpoints**: your boarding pass, ID, and luggage pass through a sequence of stations—each station can inspect or stamp them, stop you immediately (e.g., `401 Unauthorized`), or wave you through to the next station (`next_handler(request)`).

Web frameworks call this **Middleware** (`ASGI`—*Python's async web server interface, covered in Phase 7/10*—Starlette/FastAPI middleware, or Django middleware). Logging, CORS, rate limiting, and authentication all live here so route handlers stay focused on business logic.

---

### 3.12 Result Types vs. Exceptions

Python traditionally uses **exceptions** (`raise InsufficientFundsError(...)`) for errors, which is fast and idiomatic for unexpected failures.

However, for **expected domain outcomes** (like validation or payment declines) where callers *must* handle both success and failure explicitly, some teams use **Result types** (returning `Ok(order) | Err(OutOfStock)` using `@dataclass` unions or the `returns` library) so type checkers (`mypy`/`pyright`) force you to handle the error branch.

```python
from dataclasses import dataclass


@dataclass(frozen=True)
class Ok[T]:
    value: T


@dataclass(frozen=True)
class Err[E]:
    error: E


type Result[T, E] = Ok[T] | Err[E]

# Caller handles both branches explicitly with match:
match place_order(cart):
    case Ok(order):
        print(f"Confirmed {order}")
    case Err(err):
        print(f"Declined: {err}")
```

---

### 3.13 Plugin Architectures

A **Plugin Architecture** lets external packages or new modules add features to your app *without* modifying your core code:
- **Simple registry:** A `@register_plugin("csv")` decorator adds handlers to a central dictionary.
- **Installed packages (`importlib.metadata.entry_points`):** Tools like `pytest` and `flake8` discover third-party plugins automatically via `pyproject.toml` `[project.entry-points]`.

---

### 3.14 Pythonic Alternatives & Avoiding Overengineering

Before reaching for a named pattern, check the Pythonic alternative:

| Classic GoF Pattern | Pythonic Equivalent |
| :--- | :--- |
| **Singleton** | A module (`import config`) or `@lru_cache(maxsize=1)` |
| **Strategy** | Pass a function (`Callable`) |
| **Command** | A function, closure, or `functools.partial` |
| **Builder** | `@dataclass` / keyword args with defaults |
| **Iterator** | Generators (`yield`) and `__iter__` |
| **Decorator** | `@decorator` syntax for functions |

**Avoiding Overengineering (YAGNI — "You Aren't Gonna Need It"):**
Don't add an `AbstractFactory`, `UnitOfWork`, and `DI Container` to a 150-line script. Start with clean functions and modules; introduce `Protocol` + Repository + DI when you actually have **multiple implementations** (e.g., Postgres + in-memory test fake) or **complex business rules** that need isolated unit tests.

---

## 4. How It Works Under the Hood

Why do **modules as singletons** and **first-class functions** work so cleanly in Python?
1. **`sys.modules` dictionary:** When Python executes `import myapp.db`, it checks `sys.modules["myapp.db"]`. If present, it returns the cached `ModuleType` object immediately without re-running the file.
2. **Everything is an object:** Functions are instances of `function` with `__call__`, `__name__`, and attributes—so storing functions in a `dict` (Factory/Plugin registry) or passing them as arguments (Strategy) has zero extra boilerplate.
3. **`Protocol` (PEP 544) structural subtyping:** Unlike Java `interface`, your classes don't need to inherit from a `Protocol` to satisfy it—if `InMemoryUserRepo` has `get(user_id: int) -> User | None`, static type checkers accept it anywhere `UserRepo` is expected.

---

## 5. Step-by-Step Code Examples

### Example 1: Repository + Manual Dependency Injection + FastAPI `Depends`

This complete example shows how a service depends only on a `Protocol`, making it trivial to test without a real database:

```python
from dataclasses import dataclass
from typing import Protocol


@dataclass(frozen=True)
class User:
    id: int
    email: str


class UserRepository(Protocol):
    def get_by_id(self, user_id: int) -> User | None: ...


class InMemoryUserRepo:
    def __init__(self, users: dict[int, User]) -> None:
        self._users = users

    def get_by_id(self, user_id: int) -> User | None:
        return self._users.get(user_id)


class UserService:
    def __init__(self, repo: UserRepository) -> None:
        self._repo = repo

    def get_welcome_message(self, user_id: int) -> str:
        user = self._repo.get_by_id(user_id)
        if user is None:
            return "Guest"
        return f"Welcome, {user.email}!"


# In tests: zero database needed!
repo = InMemoryUserRepo({1: User(id=1, email="ada@example.com")})
service = UserService(repo=repo)
assert service.get_welcome_message(1) == "Welcome, ada@example.com!"
```

In **FastAPI** *(a Phase 10 preview)*, you wire this with `Depends`:

```python
from typing import Annotated

from fastapi import Depends, FastAPI

app = FastAPI()


def get_user_repo() -> UserRepository:
    return InMemoryUserRepo({1: User(id=1, email="ada@example.com")})


def get_user_service(
    repo: Annotated[UserRepository, Depends(get_user_repo)],
) -> UserService:
    return UserService(repo=repo)


@app.get("/users/{user_id}/welcome")
def welcome(
    user_id: int,
    service: Annotated[UserService, Depends(get_user_service)],
) -> dict[str, str]:
    return {"message": service.get_welcome_message(user_id)}
```

---

## 6. Common Beginner Mistakes

1. **Writing Java-style `Singleton` classes with `__new__`:** It breaks pickling, complicates testing, and fights Python's module cache. Use a module or pass a shared instance via DI.
2. **Creating Strategy classes with a single `execute()` method:** If a class only has `__init__` and one method, it should probably be a plain function.
3. **Overengineering small scripts:** Adding 6 layers of abstractions (Factory -> Service -> UnitOfWork -> Repository -> Adapter) for a 2-endpoint CRUD app slows everyone down.
4. **Confusing `Protocol` with `ABC`:** `Protocol` gives static structural typing without forcing inheritance; `ABC` enforces runtime instantiation checks. Pick one intentionally.
5. **Hidden global imports inside services:** Calling `from myapp.db import session` inside business logic instead of injecting it makes unit testing painful.

---

## 7. Real-World Usage

In production Python backends:
- **FastAPI services** rely heavily on **Dependency Injection (`Depends`)**, **Repository**, **Adapter** (wrapping Stripe, S3, or SendGrid SDKs), and **Middleware** (auth, logging, CORS).
- **Data & ML pipelines** use **Strategy** (swappable preprocessing functions), **Factory** (selecting model/loader by config), and **Plugin registries** (`@register_transform`).
- **Event-driven systems** use **Observer/Signals** and **Command** objects serialized onto task queues.

---

## 8. Quick Cheat Sheet

| Need | Pattern to Use |
| :--- | :--- |
| One shared instance app-wide | Python **module** or `@lru_cache(maxsize=1)` |
| Pick implementation from config string | **Factory** function + `dict` lookup |
| Swap an algorithm at runtime | **Strategy** (pass a `Callable`) |
| Wrap an ugly third-party SDK | **Adapter** class matching your `Protocol` |
| Decouple business logic from SQL | **Repository** (`Protocol`) + **DI** |
| Atomic multi-repo DB transaction | **Unit of Work** context manager |
| Request pipeline (auth, logging, CORS) | **Middleware / Chain of Responsibility** |
| Explicit, type-checked error returns | **Result type** (`Ok[T] \| Err[E]`) |

---

## 9. Practice Exercises

1. **Refactor to Strategy:** Write a `calculate_shipping(weight_kg: float, method: str)` function that uses `if/elif` for `"standard"`, `"express"`, and `"overnight"`, then refactor it to accept a `Callable[[float], float]` strategy function.
2. **Write an Adapter:** Imagine a third-party `LegacyWeatherAPI` with a method `fetch_temp_f(city: str) -> float`. Write a `WeatherAdapter` that implements a `WeatherClient` `Protocol` with `get_celsius(city: str) -> float`.
3. **Test with Manual DI:** Build a `NotificationService` that takes a `Notifier` `Protocol` via `__init__`, and write a unit test using a `FakeNotifier` list that records sent messages without touching the network.

---

## 10. Mastery Checkpoint

Before moving on to the Capstone Project, make sure you can answer **yes** to every item:

- [ ] Can I explain why Python **modules act as singletons** via `sys.modules`?
- [ ] Do I know how to implement **Factory**, **Builder**, **Strategy** (via functions), **Observer**, and **Adapter** in idiomatic Python?
- [ ] Can I distinguish the **GoF Decorator pattern** from Python's **`@decorator` syntax**?
- [ ] Can I wire dependencies cleanly using **manual DI** and **FastAPI `Depends`**, and explain the **Repository** (and **Unit of Work**) pattern?
- [ ] Do I recognize **Command**, **State**, **Template Method**, **Middleware / Chain of Responsibility**, **Result types vs. exceptions**, and **Plugin architectures**?
- [ ] Do I know how to **avoid overengineering** by choosing simple Pythonic constructs first?

---

> **Next:** [Capstone Project →](./capstone-project.md)
