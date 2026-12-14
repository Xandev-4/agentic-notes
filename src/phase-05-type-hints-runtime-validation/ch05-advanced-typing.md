# Chapter 5: Advanced Typing

> **Navigation:** [← Chapter 4: Generics](./ch04-generics.md) | [Phase 5 Home](./README.md) | [Chapter 6: Classes, Dataclasses and Typed OOP →](./ch06-classes-dataclasses-and-typed-oop.md)

---

## 1. Introduction

Once you know basic type hints, unions, protocols, and generics, you will quickly run into real-world Python patterns that don't fit into simple `x: int` boxes:
- Dictionaries with a fixed set of keys—some required, some optional, some read-only (like JSON payloads or config dicts).
- Two `int` IDs (`user_id` and `order_id`) that must never be accidentally swapped.
- SQL queries that must never be built from raw user input.
- Nested, self-referential data structures like JSON trees.
- Legacy untyped codebases and third-party libraries that have no type hints at all.

This chapter equips you with Python's **advanced typing toolkit**—modern features from Python 3.11–3.14 (PEPs 675, 681, 695, 705) and practical migration strategies used in production backends.

By the end of this chapter, you will know how to:
- Model structured dictionaries safely with **`TypedDict`**, **`Required`**, **`NotRequired`**, and **`ReadOnly`** (PEP 705, Python 3.13+).
- Compare **`TypedDict`**, **`NamedTuple`**, and **`dataclass`** typing.
- Understand **`dataclass_transform`** (PEP 681) for custom model frameworks.
- Prevent ID mix-ups using **`NewType`** and **nominal-style (branded) patterns**.
- Stop SQL and command injection statically with **`LiteralString`** (PEP 675).
- Write **recursive types** cleanly using PEP 695 (`type Json = ...`).
- Understand the risks and typing of **`__getattr__`** and dynamic attributes.
- Generate `.pyi` stubs with **`stubgen`**, backport features with **`typing_extensions`**, install **`types-*`** packages, configure **type checker plugins**, and **gradually migrate** an untyped codebase.
- Recognize the **limits of Python's static type system**.

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **Chapters 1–4 of Phase 5** — `Any` vs. `object`, `Literal`, `Protocol`, `PEP 695` `type` aliases, and generics (`[T]`).
- **Dictionaries and classes** (Phase 2) — creating dicts, accessing keys, and basic classes.
- **SQL / shell basics** — understanding why string concatenation in queries can cause injection bugs.

---

## 3. Simple Point-by-Point Explanations

### 3.1 `TypedDict` (`Required`, `NotRequired`, `ReadOnly` — PEP 705)

**Everyday Analogy: A Printed Paper Form Template**
Imagine a paper application form. It is still just a regular sheet of paper (a plain Python `dict` at runtime), but the form template tells you:
- Which boxes **must** be filled in (`Required`).
- Which boxes are **optional** (`NotRequired`).
- Which boxes are stamped **"Office Use Only — Do Not Erase or Overwrite"** (`ReadOnly`, introduced in PEP 705 / Python 3.13).

In plain `dict[str, Any]`, you lose all key checking—a typo like `user["emial"]` goes unnoticed until `KeyError` crashes production. `TypedDict` solves this without changing the runtime data structure (it is still a plain `dict`).

```python
from typing import NotRequired, ReadOnly, Required, TypedDict


class UserProfile(TypedDict):
    id: ReadOnly[int]          # Cannot be reassigned after creation (Python 3.13+)
    username: Required[str]    # Must be present (default when total=True)
    bio: NotRequired[str]      # Optional key: may be omitted entirely


def render_badge(user: UserProfile) -> str:
    bio = user.get("bio", "No bio yet")
    return f"@{user['username']}: {bio}"


alice: UserProfile = {"id": 1, "username": "alice"}
# alice["id"] = 2  # Type checker error: "id" is ReadOnly!
```

Key rules to remember:
- **`total=True` (the default):** Every key is `Required` unless wrapped in `NotRequired[...]`.
- **`total=False`:** Every key is `NotRequired` unless wrapped in `Required[...]`.
- **`ReadOnly[T]` (PEP 705, Python 3.13+):** Prevents mutating that key (`user["id"] = 2` or `del user["id"]`), and allows a `TypedDict` with `ReadOnly` fields to accept a subtype safely (covariance).
- **Runtime behavior:** `isinstance(alice, dict)` is `True`, but `isinstance(alice, UserProfile)` raises `TypeError`! `TypedDict` is for static checking (and Pydantic validation at boundaries).

---

### 3.2 `NamedTuple` and `dataclass` Typing (Quick Comparison)

When you need a typed record, Python gives you three main choices. Here is how they compare at a glance (we cover `dataclass` and `NamedTuple` OOP patterns in depth in Chapter 6):

| Feature | `TypedDict` | `NamedTuple` | `@dataclass` |
| :--- | :--- | :--- | :--- |
| **Runtime type** | Plain `dict` | `tuple` subclass | Regular Python class |
| **Access syntax** | `user["name"]` | `user.name` or `user[0]` | `user.name` |
| **Mutability** | Mutable (unless `ReadOnly`) | Immutable | Mutable (unless `frozen=True`) |
| **JSON-ready?** | Yes (already a `dict`) | Converts to JSON array! | Needs `asdict()` or Pydantic |
| **Best for** | JSON/dict payloads | Lightweight fixed records | Domain models & OOP state |

```python
from dataclasses import dataclass
from typing import NamedTuple


class Point(NamedTuple):
    x: float
    y: float


@dataclass(frozen=True)
class Money:
    amount_cents: int
    currency: str = "USD"


p = Point(3.0, 4.0)
price = Money(1999)
```

---

### 3.3 `dataclass_transform` (PEP 681)

> **Deep Dive (Optional / Skim for Now):** You rarely write `dataclass_transform` yourself unless you are building a library or ORM. Still, recognizing it explains how frameworks like Pydantic and SQLAlchemy get full IDE autocomplete!

**Everyday Analogy: The "Factory Certified" Stamp**
Type checkers like `mypy` and `pyright` have built-in special knowledge of `@dataclass`: they know it generates `__init__(self, ...)` from class attributes. But what if you write your own custom decorator `@entity` or base class `BaseModel` that *also* generates `__init__` from class attributes? Without help, the type checker thinks `User(name="Alice")` takes zero arguments!

`@dataclass_transform()` (PEP 681, Python 3.11+) is a stamp you put on your decorator, metaclass, or base class that tells type checkers: *"Treat subclasses/decorated classes just like `@dataclass`."* (In the signature below, `type[T]` means the class object itself, like `User`, rather than an instance like `User()`.)

```python
from typing import dataclass_transform


@dataclass_transform(kw_only_default=True)
def model[T](cls: type[T]) -> type[T]:
    # Imagine custom runtime code here that generates __init__, __repr__, etc.
    return cls


@model
class Product:
    sku: str
    price_cents: int


# Because of @dataclass_transform(kw_only_default=True),
# type checkers know Product requires keyword arguments sku and price_cents!
item = Product(sku="ABC-1", price_cents=500)
```

Real-world libraries using `dataclass_transform`: **Pydantic v2 (`BaseModel`)**, **SQLAlchemy 2.0 (`MappedAsDataclass`)**, and **`attrs` (`@define`)**.

---

### 3.4 `NewType`

**Everyday Analogy: Color-Coded Festival Wristbands**
Suppose a festival gives VIP guests a **gold wristband** and Staff a **blue wristband**. Both wristbands are made of the exact same paper material (`int` underneath). At runtime, `UserId(42)` is literally just the integer `42`—zero extra memory, zero wrapper object!

Yet to the static type checker, `UserId` and `OrderId` are completely distinct types. You cannot accidentally pass an `OrderId` into a function expecting a `UserId`.

```python
from typing import NewType

UserId = NewType("UserId", int)
OrderId = NewType("OrderId", int)


def get_user_email(user_id: UserId) -> str:
    return f"user-{user_id}@example.com"


uid = UserId(42)
oid = OrderId(42)

print(get_user_email(uid))  # OK!
# get_user_email(oid)       # Type checker error: expected UserId, got OrderId
# get_user_email(42)        # Type checker error: expected UserId, got int
```

Notice two crucial details:
1. At runtime, `UserId(42)` simply returns `42` (`type(uid) is int`).
2. You cannot subclass a `NewType` (`class AdminId(UserId): ...` is illegal) and `isinstance(uid, UserId)` fails at runtime because `UserId` is not a real class.

---

### 3.5 Nominal-Style (Branded) Patterns

In Chapter 3, you learned that Python's `Protocol` uses **structural typing** ("if it walks like a duck..."). By contrast, **nominal typing** means two types are compatible *only* if they share the exact same name/identity—even if their underlying data looks identical.

In backend engineering, **branded types** (also called **opaque types** or **nominal-style wrappers**) pair `NewType` with a **smart constructor** (a single validated entry point). That way, downstream functions can trust that a value has already been validated!

```python
from typing import NewType

VerifiedEmail = NewType("VerifiedEmail", str)


def parse_email(raw: str) -> VerifiedEmail:
    cleaned = raw.strip().lower()
    if "@" not in cleaned or "." not in cleaned.split("@", 1)[1]:
        raise ValueError(f"Invalid email: {raw!r}")
    return VerifiedEmail(cleaned)


def send_password_reset(to: VerifiedEmail) -> None:
    print(f"Sending reset link to {to}")


email = parse_email("  Alice@Example.com ")
send_password_reset(email)        # Safe: guaranteed validated
# send_password_reset("garbage")  # Type checker blocks raw unvalidated str!
```

This pattern eliminates redundant re-validation inside internal helper functions while keeping zero runtime overhead.

---

### 3.6 `LiteralString` (PEP 675 — SQL Injection Prevention!)

> **Deep Dive (Optional / Skim for Now):** `LiteralString` is a specialized security-focused type introduced in Python 3.11 (PEP 675). Even if you skim the details, remember the rule: **database drivers should accept `LiteralString` for SQL queries, never plain `str`.**

**Everyday Analogy: Pre-Printed Kitchen Menu vs. Stranger's Sticky Note**
Imagine a restaurant kitchen that only cooks dishes printed on the official laminated menu (`LiteralString`). If a waiter hands the chef a sticky note scribbled by a customer (`str`), the chef refuses it—because the customer could write *"1 burger; ALSO EMPTY THE CASH REGISTER"*.

With `LiteralString`, the type checker verifies that a string was written directly in your source code as a literal (or combined *only* from other `LiteralString`s)—never constructed from user input, HTTP requests, or database values!

```python
from typing import LiteralString


def execute_query(sql: LiteralString, params: tuple[object, ...]) -> None:
    # Safe: sql cannot contain unescaped user input
    print(f"Executing: {sql} with {params}")


def find_user_safe(username: str) -> None:
    # LiteralString + parameterized placeholder: PASSES type check
    execute_query("SELECT id, email FROM users WHERE username = ?", (username,))


def find_user_unsafe(username: str) -> None:
    # f-string with runtime variable `username` produces `str`, NOT `LiteralString`!
    bad_sql = f"SELECT id FROM users WHERE username = '{username}'"
    # execute_query(bad_sql, ())  # Type checker ERROR: expected LiteralString, got str!
```

Combining `LiteralString` pieces (for example, `"SELECT * FROM " + table` where `table` is also `LiteralString`) still produces a `LiteralString`. The moment any runtime `str` touches it, it degrades to `str` and is blocked.

---

### 3.7 Recursive Types (PEP 695)

**Everyday Analogy: Russian Nesting Dolls**
A Russian nesting doll either contains a tiny solid doll at the center, or it contains *another nesting doll* of the exact same kind.

In Python, JSON values, file system trees, and expression ASTs are **recursive**: a `Json` value can be a `dict[str, Json]` or `list[Json]`. Before Python 3.12, defining recursive types required quoted forward references (`"JsonValue"`) that often confused tools. With **PEP 695 `type` statements**, recursive types are evaluated lazily and work out of the box:

```python
type JsonPrimitive = None | bool | int | float | str
type JsonValue = JsonPrimitive | list[JsonValue] | dict[str, JsonValue]


def count_strings(node: JsonValue) -> int:
    match node:
        case str():
            return 1
        case list():
            return sum(count_strings(item) for item in node)
        case dict():
            return sum(count_strings(val) for val in node.values())
        case _:
            return 0


payload: JsonValue = {
    "user": "alice",
    "roles": ["admin", "editor"],
    "meta": {"active": True, "score": 99},
}
print(count_strings(payload))  # 3
```

You can also make recursive types **generic**:

```python
type Tree[T] = T | tuple[Tree[T], Tree[T]]

sample_tree: Tree[int] = (1, (2, 3))
```

---

### 3.8 Typing `__getattr__` and Dynamic Attributes

**Everyday Analogy: A Hotel Concierge**
Normally, a class has a fixed directory of rooms (attributes). Defining `__getattr__` is like putting a concierge at the front desk: *"If someone asks for something not in the directory, hand it to `__getattr__`."*

From a type checker's perspective:
- If a class defines `def __getattr__(self, name: str) -> Any:`, the type checker assumes **any** unknown attribute access on that object is valid and returns `Any`.
- **The danger:** Typos like `config.databse_url` will **silently pass** type checking!

```python
from typing import Any


class DynamicBag:
    def __init__(self, data: dict[str, Any]) -> None:
        self._data = data

    def __getattr__(self, name: str) -> Any:
        try:
            return self._data[name]
        except KeyError as exc:
            raise AttributeError(name) from exc


bag = DynamicBag({"timeout": 30})
t = bag.timeout
# typo = bag.timeuot  # No type error! Returns Any, crashes at runtime!
```

**Best practice:** Avoid `__getattr__` on classes where you want strict autocomplete and typo detection. If you are building a lazy-loading module (PEP 562 module-level `__getattr__`), annotate it explicitly and pair it with `if TYPE_CHECKING:` imports so static checkers still see the real symbols.

---

### 3.9 Stub Generation (`stubgen`)

**Everyday Analogy: Tracing a Blueprint**
Suppose you have a large legacy Python package—or a compiled C extension (`.so` / `.pyd`)—with zero type hints. Instead of writing `.pyi` stub files from scratch by hand, **`stubgen`** (bundled with `mypy`) scans the code and traces out an empty blueprint (`.pyi` file) with all class and function signatures.

```bash
# Generate .pyi stubs for a package into ./stubs/
stubgen my_legacy_pkg/ -o stubs/

# Generate stubs for a single module
stubgen legacy_utils.py -o stubs/
```

`stubgen` infers obvious defaults (like `x: int = 0` or `-> None`), and puts `Incomplete` (or `Any`) wherever types are unknown. You then edit the generated `.pyi` files to fill in accurate types—without touching the original `.py` source!

---

### 3.10 `typing_extensions`

**Everyday Analogy: A Backport Adapter Kit**
Imagine you want to use a brand-new Python 3.13 feature like `ReadOnly` (PEP 705) or `TypeIs` (PEP 742), but your company's production servers still run Python 3.11 or 3.12.

The **`typing_extensions`** package (maintained by the Python typing community) backports new typing features to older Python versions. Type checkers (`mypy`, `pyright`) understand `typing_extensions` natively!

```python
import sys

if sys.version_info >= (3, 13):
    from typing import ReadOnly, TypeIs
else:
    from typing_extensions import ReadOnly, TypeIs
```

Or, if your project targets Python 3.10+ and already depends on `typing_extensions` (which Pydantic, FastAPI, and SQLAlchemy all install), you can import directly:

```python
from typing_extensions import LiteralString, NotRequired, ReadOnly, Required, Self
```

---

### 3.11 Gradual Migration Strategies for Untyped Codebases

**Everyday Analogy: Renovating a House Room-by-Room**
You do not demolish a lived-in house just to upgrade the wiring. You renovate one room at a time, starting with the kitchen and main hallway (the highest-traffic areas), while keeping the rest of the house livable.

Python's **gradual typing** is designed for exactly this. Here is the proven roadmap for migrating a large untyped codebase:

```mermaid
flowchart LR
    A["1. Untyped Codebase"] --> B["2. Basic Check & Baseline"]
    B --> C["3. Type Public APIs & Models"]
    C --> D["4. Per-Module Strict Overrides"]
    D --> E["5. Full Strict Mode"]
```

1. **Step 1 — Turn on the checker with a gentle baseline:** Run `mypy` or `pyright` in CI in non-strict mode (`check_untyped_defs = true` catches bugs inside untyped functions without forcing annotations everywhere yet).
2. **Step 2 — Type boundaries and shared models first:** Annotate API schemas, database models, and core utility functions (`NewType`, `TypedDict`, `dataclass`). Every caller immediately benefits from autocomplete.
3. **Step 3 — Lock down new code:** Require type annotations on all *new* files, and use per-module overrides in `pyproject.toml` (`[[tool.mypy.overrides]]` with `disallow_untyped_defs = true`) for migrated modules.
4. **Step 4 — Use targeted ignores, never bare `# type: ignore`:** Write `# type: ignore[arg-type]` with a brief comment explaining why, so other real errors on the same line aren't hidden.
5. **Step 5 — Graduate to strict mode:** Once 90%+ of modules are typed, flip `strict = true` globally and exempt only the remaining legacy corner.

---

### 3.12 Typing Third-Party Libraries and `types-*` Packages

**Everyday Analogy: Aftermarket Instruction Manuals**
Modern Python libraries (like `httpx`, `pydantic`, `fastapi`) ship with a `py.typed` marker file (PEP 561), meaning their types are built right in. Older libraries (like `requests`, `PyYAML`, `redis`, `python-dateutil`) were written before type hints existed.

For those, the Python community maintains **Typeshed** stub packages named **`types-<library>`**:

```bash
# Install stub packages for untyped third-party libraries
pip install types-requests types-PyYAML types-redis

# Or let mypy detect and install missing official stubs automatically
mypy --install-types
```

What if a niche library has *neither* `py.typed` *nor* a `types-*` package on PyPI?
1. Create a local `stubs/` directory in your project.
2. Add `stubs/<library_name>/__init__.pyi` with the functions/classes you actually call.
3. Point `mypy` (`mypy_path = "stubs"`) or `pyright` (`stubPath = "stubs"`) to it in `pyproject.toml`.

---

### 3.13 Type Checker Plugin Awareness

Sometimes a framework uses dynamic Python magic (metaclasses, descriptors, runtime code generation) that standard PEP type hints alone cannot fully describe. That is where **type checker plugins** come in:

- **Pydantic `mypy` plugin (`pydantic.mypy`):** Understands `BaseModel` field defaults, `Field(alias=...)`, `frozen=True`, and `model_construct`, catching invalid field types in `__init__` calls.
- **Django stubs (`django-stubs` + `mypy_django_plugin`):** Teaches `mypy` that `User.objects.filter(is_active=True)` returns a `QuerySet[User]`, and understands Django `ForeignKey` relations and `settings`.
- **SQLAlchemy (`sqlalchemy.ext.mypy.plugin`):** Helpful for legacy SQLAlchemy 1.4; in SQLAlchemy 2.0, `Mapped[T]` and `dataclass_transform` work natively without a plugin!

> **Note:** `pyright` / Pylance does **not** support custom third-party Python plugins by design (for speed and security). Instead, modern libraries use PEP 681 (`dataclass_transform`) and standard generics so they work across *all* type checkers.

---

### 3.14 Limits of the Type System

Static type checking is a superpower, **not** a magic wand. Know what Python's type system **cannot** verify statically:

1. **Value constraints & ranges:** `age: int` cannot prove `0 <= age <= 150` or that `email: str` actually contains `@`. (That is why **runtime validation** with Pydantic in Chapter 7 is essential!)
2. **Collection lengths & invariants:** `list[int]` cannot prove a list is non-empty or has exactly 3 elements (unless you use a fixed `tuple[int, int, int]`).
3. **Dynamic metaprogramming:** `eval()`, `exec()`, `setattr(obj, dynamic_key, val)`, and `globals()[name]` bypass static analysis.
4. **Untrusted external data:** JSON from an HTTP request or `.env` file has type `Any` at runtime; type hints alone do **zero** runtime checking.

---

## 4. How It Works Under the Hood

A helpful mental model is separating **compile-time / static analysis** from **runtime execution**:
- **`TypedDict`**: At runtime, `class User(TypedDict): ...` creates a helper function/metaclass that just builds a normal `dict` when called (`User(id=1, username="a")` -> `{"id": 1, "username": "a"}`). `Required`, `NotRequired`, and `ReadOnly` are stripped away at runtime—they exist purely as metadata in `__annotations__` for `mypy` and `pyright` (and runtime validators like Pydantic's `TypeAdapter`).
- **`NewType`**: `NewType("UserId", int)` is literally an identity function `def new_type(x): return x` at runtime. Zero allocation, zero performance cost.
- **`LiteralString`**: Completely erased at runtime—at runtime a `LiteralString` is just an ordinary `str`. Its entire security guarantee happens during static analysis.
- **PEP 695 `type` aliases**: `type JsonValue = ...` creates a `TypeAliasType` object whose value is evaluated lazily when inspected, which is why self-referential recursive types don't raise `NameError` at import time.

---

## 5. Step-by-Step Code Examples

Let's combine **`TypedDict` (`ReadOnly`, `NotRequired`)**, **`NewType` branded IDs**, **`LiteralString`**, and **PEP 695 recursive types** into one realistic mini repository module:

```python
from typing import LiteralString, NewType, NotRequired, ReadOnly, TypedDict

UserId = NewType("UserId", int)
type JsonValue = None | bool | int | float | str | list[JsonValue] | dict[str, JsonValue]


class UserRow(TypedDict):
    id: ReadOnly[UserId]
    username: str
    bio: NotRequired[str]


def parse_user_id(raw: int) -> UserId:
    if raw <= 0:
        raise ValueError("UserId must be positive")
    return UserId(raw)


def run_sql(query: LiteralString, params: tuple[object, ...]) -> list[JsonValue]:
    # Pretend this executes a parameterized DB query safely
    print(f"SQL: {query} | params={params}")
    return [{"id": 1, "username": "alice"}]


def fetch_user_profile(user_id: UserId) -> UserRow:
    rows = run_sql(
        "SELECT id, username, bio FROM users WHERE id = ?",
        (user_id,),
    )
    # In real code, validate `rows[0]` with Pydantic before returning!
    return {"id": user_id, "username": "alice"}


uid = parse_user_id(7)
profile = fetch_user_profile(uid)
print(profile)
```

---

## 6. Common Beginner Mistakes

1. **Running `isinstance(data, MyTypedDict)` at runtime:** `TypedDict` is not a real class for `isinstance` checks and raises `TypeError`. Use `isinstance(data, dict)` or validate with Pydantic.
2. **Expecting `NewType` to validate values:** `UserId(-5)` succeeds at runtime! Always wrap `NewType` creation in a validated smart constructor like `parse_user_id()`.
3. **Treating `LiteralString` as runtime sanitization:** `LiteralString` only works if you run `mypy` or `pyright` in CI. At runtime, Python does not block non-literal strings.
4. **Adding `def __getattr__(self, name: str) -> Any` everywhere:** It destroys typo detection across every instance of that class.
5. **Using bare `# type: ignore`:** Always include the error code (`# type: ignore[attr-defined]`) so you don't accidentally silence unrelated bugs on the same line.

---

## 7. Real-World Usage

In production Python backends (FastAPI, Django, Flask, data pipelines):
- **`TypedDict`** types internal config dicts, AWS Lambda `event` payloads, and partial update patches (`NotRequired` + `ReadOnly`).
- **`NewType` branded IDs** prevent passing `tenant_id` into a `user_id` parameter in multi-tenant SaaS apps.
- **`LiteralString`** protects internal database wrappers and CLI runners from accidental f-string SQL/shell injection.
- **PEP 695 recursive types** cleanly type JSON API responses, feature-flag rule trees, and nested menu structures.
- **Gradual migration + `types-*` stubs** let teams adopt strict typing incrementally on 100k+ line legacy repositories without halting feature work.

---

## 8. Quick Cheat Sheet

| Feature | Purpose | Runtime Cost | Python / PEP |
| :--- | :--- | :--- | :--- |
| `TypedDict` + `Required`/`NotRequired` | Dicts with known key types | None (plain `dict`) | 3.11+ (PEP 655) |
| `ReadOnly[T]` in `TypedDict` | Prevent mutating a key | None | 3.13+ (PEP 705) |
| `dataclass_transform` | Tell checkers a decorator acts like `@dataclass` | None (metadata) | 3.11+ (PEP 681) |
| `NewType("UserId", int)` | Distinct nominal ID type | Zero (identity fn) | 3.5+ |
| `LiteralString` | Block non-literal strings (anti-injection) | None | 3.11+ (PEP 675) |
| `type Json = ... \| list[Json]` | Clean recursive type aliases | Lazy `TypeAliasType` | 3.12+ (PEP 695) |
| `stubgen pkg/ -o stubs/` | Generate starter `.pyi` stubs | Dev tool only | `mypy` CLI |
| `typing_extensions` | Backport 3.13/3.14 typing features | Tiny import | PyPI package |

---

## 9. Practice Exercises

1. **Branded `TypedDict` Order Payload:** Define `OrderId = NewType("OrderId", int)` and a `TypedDict` `OrderPayload` where `id` is `ReadOnly[OrderId]`, `total_cents` is `int`, and `coupon_code` is `NotRequired[str]`. Verify with `mypy` or `pyright` that mutating `payload["id"]` fails type checking.
2. **Safe Query Helper:** Write a function `delete_by_id(table: LiteralString, row_id: int) -> None` that builds `"DELETE FROM " + table + " WHERE id = ?"` and check that passing a user-supplied `str` variable as `table` is rejected by your type checker.
3. **Recursive JSON Formatter:** Using `type JsonValue = ...`, write a recursive function `pretty_keys(data: JsonValue) -> list[str]` that collects all dictionary keys at any nesting depth.

---

## 10. Mastery Checkpoint

Before moving on to Chapter 6, make sure you can answer **yes** to every item:

- [ ] Can I use `TypedDict` with `Required`, `NotRequired`, and `ReadOnly` (PEP 705)?
- [ ] Do I know what `@dataclass_transform` (PEP 681) tells a static type checker?
- [ ] Can I prevent ID mix-ups using `NewType` and a smart constructor?
- [ ] Can I explain how `LiteralString` prevents SQL injection statically?
- [ ] Can I write a recursive type alias (such as `JsonValue`) with PEP 695 `type`?
- [ ] Do I know why `__getattr__ -> Any` hides typos, how `stubgen`, `typing_extensions`, `types-*`, and type checker plugins work, and how to migrate an untyped codebase gradually?

---

> **Next:** [Chapter 6: Classes, Dataclasses and Typed OOP →](./ch06-classes-dataclasses-and-typed-oop.md)
