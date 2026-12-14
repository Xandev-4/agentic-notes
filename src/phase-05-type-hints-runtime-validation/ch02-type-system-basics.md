# Chapter 2: Type System Basics

> **Navigation:** [← Chapter 1: Why Type Hints](./ch01-why-type-hints.md) | [Phase 5 Home](./README.md) | [Chapter 3: Functions, Type Narrowing and Protocols →](./ch03-functions-type-narrowing-and-protocols.md)

---

## 1. Introduction

In Chapter 1, you learned *why* type hints exist: they are the permanent-marker labels on your moving boxes that let static checkers spot mismatches before your code ever runs. Now it is time to learn the **vocabulary** printed on those labels.

If you only know `int` and `str`, you will quickly get stuck when you need to describe a function that:
- takes a read-only list of user IDs (or *any* iterable of them),
- returns either a `User` or `None` when a database row is missing,
- accepts only `"GET"` or `"POST"` for an HTTP method,
- takes another function as a callback, or
- attaches validation rules like `"must be > 0"` right onto a type.

By the end of this chapter, you will know every core building block of Python's modern (3.12–3.14) type system:
- **Annotating variables and functions**, and when **type inference** makes annotations optional.
- **Built-in generics**: `list[int]`, `dict[str, int]`, `set[str]`, fixed tuples `tuple[int, str]`, and variable-length tuples `tuple[int, ...]`.
- The special boundary types: **`Any`**, **`object`**, **`Never`**, **`NoReturn`**, and **`None`**.
- **Unions and optionals** using modern `X | None` and `int | str` syntax.
- **`Literal`** for exact allowed values.
- **`Final`** and **`ClassVar`** for constants and class-level attributes.
- **`TypeAlias`** vs. the modern **`type` statement (PEP 695)**.
- **`Callable`** for typing functions and callbacks.
- **`Annotated`** for attaching runtime metadata to types.
- **`cast()`**, **`TYPE_CHECKING`**, and **`# type: ignore`** (and their hidden costs).
- **Abstract types in function signatures**: `Sequence`, `Mapping`, and `Iterable`.

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **Static vs. dynamic type checking and gradual typing** ([Chapter 1](./ch01-why-type-hints.md)).
- **Lists, tuples, dicts, sets, and functions** (Phase 1).
- **Classes, instance attributes vs. class attributes** (Phase 2).

---

## 3. Simple Point-by-Point Explanations

### 3.1 Annotating Variables and Functions

**Everyday Analogy: Labeling Both the Box and the Shipping Manifest**
- A **variable annotation** labels a single box: `retries: int = 3`.
- A **function annotation** is a shipping manifest: it states what must go *into* the function (parameters) and what comes *out* (`-> return_type`).

```python
# Variable annotations (PEP 526)
port: int = 8080
host: str = "127.0.0.1"
is_debug: bool = False

# Declaration without an initial value (useful before if/else branches)
greeting: str
if is_debug:
    greeting = "Debug mode active"
else:
    greeting = "Production mode"

# Function annotations
def format_price(amount_cents: int, currency: str = "USD") -> str:
    return f"{currency} {amount_cents / 100:.2f}"
```

If a function does not return a meaningful value (like `print()` or a procedure that writes to a log), annotate its return type as **`-> None`**:

```python
def log_event(message: str) -> None:
    print(f"[EVENT] {message}")
```

---

### 3.2 Type Inference

**Everyday Analogy: Transparent Glass Jars**
If you pour bright orange juice into a **clear glass jar**, you do not need a sticker saying "Orange Juice" for everyone to see what is inside. You only need labels on opaque boxes—or on *empty* jars before anything is poured in.

Static type checkers perform **type inference** automatically:

```python
count = 10            # Inferred as `int`
ratio = 0.75          # Inferred as `float`
name = "fastapi"      # Inferred as `str`
tags = ["api", "v2"]  # Inferred as `list[str]`
```

**When SHOULD you still annotate a variable?**
1. **Empty containers:** `items = []` is ambiguous—is it `list[int]` or `list[str]`? Write `items: list[str] = []`.
2. **Wider types than the initial value:** `user_id: int | None = None` (otherwise the checker might infer `None` only).
3. **Function parameters and return types:** Most teams require explicit annotations on **all function signatures** (`--disallow-untyped-defs`), because signatures are public contracts between modules.

---

### 3.3 Built-in Generics: `list[int]`, `dict[str, int]`, `tuple[int, ...]`

**Everyday Analogy: Egg Cartons vs. Bento Boxes**
- A **`list[int]`** is an **egg carton**: every slot holds the same kind of item (`int`), and it can grow or shrink.
- A **`tuple[int, str]`** is a **bento box**: each compartment has a fixed position and its own specific type (slot 0 is an `int`, slot 1 is a `str`).
- A **`tuple[int, ...]`** is an **immutable egg carton**: any number of items, *all* of type `int`.

Since Python 3.9 (**PEP 585**), built-in collection types accept square brackets directly—you do **not** import `List`, `Dict`, `Set`, or `Tuple` from `typing`:

```python
scores: list[int] = [95, 88, 72]
unique_roles: set[str] = {"admin", "editor"}
word_counts: dict[str, int] = {"python": 12, "typing": 9}

# Fixed-length tuple: exact number and type of each position
point: tuple[float, float] = (37.7749, -122.4194)
user_row: tuple[int, str, bool] = (42, "alice", True)

# Variable-length homogeneous tuple: 0 or more ints
ids: tuple[int, ...] = (101, 102, 103)

# Empty tuple
empty: tuple[()] = ()
```

Notice the difference: `tuple[int]` means a **1-element tuple** containing one `int`, whereas `tuple[int, ...]` (with literal `...` Ellipsis) means **zero or more `int`s**.

---

### 3.4 `Any`, `object`, `Never`, `NoReturn`, and `None`

These five types form the **top and bottom** of Python's type hierarchy. Beginners often confuse `Any` and `object`, or `None` and `Never`. Here is the exact mental model:

```mermaid
flowchart TD
    Top["object (Top Type: every value is an object)"]
    AnyNode["Any (Escape Hatch: compatible with everything in both directions)"]
    Mid1["int / str / User / list[int]"]
    NoneNode["None (Value representing nothing returned)"]
    Bottom["Never / NoReturn (Bottom Type: impossible / never returns)"]

    Top -->|"supertype of"| Mid1
    Top -->|"supertype of"| NoneNode
    Mid1 -->|"supertype of"| Bottom
    NoneNode -->|"supertype of"| Bottom
    AnyNode -.->|"Bypasses checks"| Mid1
```

1. **`object` (The Top Type — Safe & Strict):**
   Every Python value is an `object`. If a parameter is `x: object`, you can pass *anything* (`42`, `"hi"`, `User()`), **but inside the function you can only call operations that exist on every `object`** (like `str(x)`, `id(x)`, `isinstance(x, ...)`). Trying `x.upper()` is a static error until you narrow the type.
2. **`Any` (The Escape Hatch — Unsafe):**
   `Any` disables static type checking for that value. A checker lets you pass `Any` anywhere *and* call `.anything_at_all()` on it without complaint. Use `Any` sparingly—it pokes a hole in your type safety net.
3. **`None` (The Absence of a Value):**
   `None` is a real runtime singleton object (`type(None)`). In type annotations, writing `None` means `NoneType` (for example, `-> None` means the function finishes normally and returns `None`).
4. **`NoReturn` and `Never` (The Bottom Type — Impossible / Unreachable):**
   - **`NoReturn`** (Python 3.5+): Used as a **function return type** when the function *never* finishes normally—it always raises an exception, calls `sys.exit()`, or loops forever.
   - **`Never`** (Python 3.11+): The general bottom type meaning **"no value can ever exist here"** (useful for return types, empty collections, or exhaustiveness checks with `assert_never()`). For return types, `-> Never` and `-> NoReturn` mean the same thing.

```python
from typing import Any, Never, NoReturn

def accept_anything_safely(x: object) -> str:
    # x.upper()  # Static error! `object` has no `.upper()`
    if isinstance(x, str):
        return x.upper()
    return str(x)

def accept_anything_unchecked(x: Any) -> Any:
    return x.totally_made_up_method()  # Allowed by checker, may crash at runtime!

def crash_now(reason: str) -> NoReturn:
    raise RuntimeError(reason)

def stop_forever() -> Never:
    while True:
        pass
```

---

### 3.5 Optional and Union Syntax (`X | None`)

**Everyday Analogy: "Cash or Card" and "Receipt or Nothing"**
A **union type** says: "This box holds *either* an `int` *or* a `str`."
An **optional type** is simply a union with `None`: "This box holds a `User`, *or* it is empty (`None`)."

Since Python 3.10 (**PEP 604**), use the pipe operator `|` instead of legacy `Union[int, str]` or `Optional[User]`:

```python
def parse_id(raw: int | str) -> int:
    return int(raw)

def find_username(user_id: int) -> str | None:
    if user_id == 1:
        return "alice"
    return None
```

Important gotcha: `str | None` does **not** mean "the argument is optional to omit in the call." To make an argument optional to omit, you still need a default value (`= None`):

```python
# Caller MUST pass an argument, though it may be None:
def send_email(cc: str | None) -> None: ...

# Caller MAY omit `cc`, defaulting to None:
def send_email_opt(cc: str | None = None) -> None: ...
```

---

### 3.6 `Literal`

**Everyday Analogy: A Multiple-Choice Bubble Sheet**
Sometimes `str` is too broad. If an HTTP helper only supports `"GET"` and `"POST"`, typing `method: str` lets someone pass `"DELETE"` or `"get"` by mistake. **`Literal`** restricts a type to **exact constant values**:

```python
from typing import Literal

HttpMethod = Literal["GET", "POST", "PUT", "DELETE"]

def request(url: str, method: HttpMethod = "GET") -> None:
    print(f"{method} {url}")

request("/users", "POST")   # OK
# request("/users", "PATCH")  # Static error! "PATCH" is not in Literal[...]
```

`Literal` works with strings, `bytes`, ints, bools, `None`, and `Enum` members (not floats or arbitrary objects).

---

### 3.7 `Final` and `ClassVar`

1. **`Final` (PEP 591) — "Do Not Reassign This Name":**
   Python has no `const` keyword at runtime, so `MAX_RETRIES = 3` can accidentally be overwritten later. Annotating with **`Final`** tells the static checker: *this variable must never be reassigned* (and in classes, a `Final` attribute cannot be overridden by subclasses):

```python
from typing import Final

MAX_RETRIES: Final[int] = 3
API_VERSION: Final = "v2"  # Type `str` is inferred automatically!

# MAX_RETRIES = 5  # Static error: Cannot assign to final name "MAX_RETRIES"
```

2. **`ClassVar` (PEP 526) — "Shared by the Class, Not Per Instance":**
   Inside a class body, an annotation like `count: int = 0` normally declares an **instance attribute** (`self.count`). Use **`ClassVar`** to declare that an attribute belongs to the **class itself** (`MyClass.count`) and should not be set on `self`:

```python
from typing import ClassVar

class Connection:
    max_pool_size: ClassVar[int] = 20  # Class-level shared setting
    host: str                          # Instance-level attribute

    def __init__(self, host: str) -> None:
        self.host = host
```

---

### 3.8 `TypeAlias` and the `type` Statement (PEP 695)

**Everyday Analogy: Giving a Nickname to a Long Address**
Writing `dict[str, list[tuple[int, str]]]` in five different function signatures is noisy and error-prone. A **type alias** gives that complex type a clear, domain-meaningful name.

Python has two ways to define one:
- **Python 3.10–3.11 (`TypeAlias`):** Explicitly marks a variable as a type alias (instead of a runtime value).
- **Python 3.12+ (`type` statement, PEP 695 — Recommended):** Clean keyword syntax that also supports lazy evaluation and generics out of the box.

```python
from typing import TypeAlias

# Legacy / Python 3.10-3.11 style:
HeadersLegacy: TypeAlias = dict[str, str]

# Modern Python 3.12+ style (PEP 695):
type UserId = int
type Headers = dict[str, str]
type JsonValue = str | int | float | bool | None | list[JsonValue] | dict[str, JsonValue]

def fetch(url: str, headers: Headers) -> UserId:
    return 42
```

Notice how PEP 695's `type` statement even lets `JsonValue` reference itself cleanly!

---

### 3.9 `Callable`

**Everyday Analogy: Describing a Vending Machine by Its Slot and Tray**
When a function takes *another function* as an argument (a callback, sorter key, or middleware), you don't care what the function's name is—you only care about **what arguments it takes** and **what it returns**.

Use **`Callable[[Arg1Type, Arg2Type], ReturnType]`** imported from **`collections.abc`** (preferred in Python 3.9+ over `typing.Callable`):

```python
from collections.abc import Callable

def apply_twice(fn: Callable[[int], int], value: int) -> int:
    return fn(fn(value))

def add_one(x: int) -> int:
    return x + 1

print(apply_twice(add_one, 10))  # Output: 12
```

- Zero arguments: `Callable[[], str]` (a function taking no args and returning `str`).
- Any arguments (when you don't restrict parameters): `Callable[..., bool]` (uses literal `...`).

---

### 3.10 `Annotated`

**Everyday Analogy: A Shipping Label + a Fragile Sticker**
Sometimes the static type (`int` or `str`) is not enough—you want to attach **extra runtime metadata** (like "minimum value is 1", "max length is 50", or "inject this from FastAPI's dependency system") without changing what the static type checker sees.

**`Annotated[BaseType, metadata1, metadata2, ...]`** (PEP 593) wraps a base type with arbitrary metadata:
- **Static type checkers** look *only* at the first argument (`BaseType`) and ignore the rest.
- **Runtime tools** (Pydantic, FastAPI, Typer) read the metadata via `get_type_hints(..., include_extras=True)`.

```python
from typing import Annotated

PositiveInt = Annotated[int, "must be > 0"]

def set_workers(count: PositiveInt) -> None:
    print(f"Starting {count} workers")

# To mypy/pyright, `count` is simply `int`:
set_workers(4)
```

---

### 3.11 `cast` and `TYPE_CHECKING`

1. **`typing.cast(TargetType, value)` — "Trust Me, Checker":**
   Sometimes you know more than the type checker (for example, `json.loads()` returns `Any`, or a legacy untyped library returns `object`). **`cast(T, val)`** tells the static checker *"treat `val` as type `T` from here on."*
   **Critical warning:** `cast()` is a **no-op at runtime**—it returns `val` unchanged without converting or checking anything! Never use `cast()` as a substitute for `int(...)` or Pydantic validation.

```python
from typing import Any, cast

def get_port(config: dict[str, Any]) -> int:
    # We already validated config earlier; tell mypy this is an int
    return cast(int, config["port"])
```

2. **`typing.TYPE_CHECKING` — "Import Only for the Type Checker":**
   This boolean constant is **`True` when `mypy`/`pyright` runs**, and **`False` at runtime**. Use it to break circular imports or avoid importing heavy modules purely for type annotations (especially when paired with `from __future__ import annotations` or string quotes):

```python
from __future__ import annotations
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from httpx import AsyncClient  # Never imported at runtime!

def build_service(client: AsyncClient) -> None:
    pass
```

---

### 3.12 `# type: ignore` and Its Cost

When a type checker reports an error you cannot fix immediately (e.g., a bug in a third-party stub), you can silence that line with `# type: ignore`.

**The Cost:**
- A bare `# type: ignore` silences **all** type errors on that line—including real bugs you might introduce on the same line six months later!
- **Best practice:** Always attach the **specific error code** (e.g., `# type: ignore[arg-type]` for `mypy`, or `# pyright: ignore[reportArgumentType]` for `pyright`) and add a brief comment explaining *why* it is needed. Enable `--warn-unused-ignores` in CI so stale ignores are deleted automatically.

---

### 3.13 Abstract Types in Signatures: `Sequence`, `Mapping`, `Iterable`

**Everyday Analogy: "Any Vehicle with Four Wheels" vs. "Specifically a Red Honda Civic"**
If your function only needs to *loop over* items, why demand a `list[str]`? What if the caller has a `tuple[str, ...]` or a generator?

Follow **Postel's Law** for type signatures:
> **Accept abstract types (`Iterable`, `Sequence`, `Mapping`) in parameters; return concrete types (`list`, `tuple`, `dict`) from functions.**

Import these abstract collection types from **`collections.abc`** (never `typing` in Python 3.9+):

| Abstract Type | What It Supports | Accepts at Call Site |
| :--- | :--- | :--- |
| **`Iterable[T]`** | `for x in items:` (one-pass iteration) | `list`, `tuple`, `set`, `dict` keys, generators |
| **`Sequence[T]`** | Indexing (`items[0]`), `len()`, slicing, read-only | `list`, `tuple`, `str`, `range` (NOT `set` or generator) |
| **`Mapping[K, V]`** | Read-only key lookup (`d[k]`, `.get()`, `in`) | `dict`, `MappingProxyType`, custom read-only maps |

```python
from collections.abc import Iterable, Mapping, Sequence

def sum_positive(numbers: Iterable[int]) -> int:
    return sum(n for n in numbers if n > 0)

def first_and_last(items: Sequence[str]) -> tuple[str, str]:
    return (items[0], items[-1])

def get_timeout(config: Mapping[str, int]) -> int:
    return config.get("timeout", 30)

# All of these work cleanly:
print(sum_positive([1, -2, 3]))
print(sum_positive((1, 2, 3)))
print(sum_positive(x for x in range(4)))
print(first_and_last(("a", "b", "c")))
print(get_timeout({"timeout": 10}))
```

Bonus safety benefit: because `Sequence` and `Mapping` are **read-only**, the type checker prevents your function from accidentally mutating the caller's `list` (`.append()`) or `dict` (`.pop()`)!

---

## 4. How It Works Under the Hood

1. **Structural vs. Nominal Matching in `collections.abc`:**
   When you annotate `items: Sequence[str]`, `mypy` and `pyright` check whether the argument implements the `Sequence` interface (`__getitem__`, `__len__`, etc.). Both `list[str]` and `tuple[str, ...]` satisfy it; `set[str]` does not because sets have no index order.
2. **Runtime Cost of `Annotated`, `Final`, `ClassVar`, `cast`, `type`:**
   - `cast(T, x)` is literally `def cast(typ, val): return val` in CPython's `typing.py`.
   - `Final` and `ClassVar` are wrapper objects inspected only by static checkers (and `dataclasses`).
   - `type Alias = ...` (PEP 695) creates a lightweight `typing.TypeAliasType` object at runtime whose target expression is evaluated lazily.

---

## 5. Step-by-Step Code Examples

### Example 1: Putting Modern Python 3.12+ Basics Together

```python
from collections.abc import Callable, Mapping, Sequence
from typing import Annotated, Final, Literal

type UserId = int
type Role = Literal["admin", "member", "guest"]
type AuditHook = Callable[[UserId, str], None]

DEFAULT_ROLE: Final[Role] = "guest"

def assign_roles(
    user_ids: Sequence[UserId],
    existing_roles: Mapping[UserId, Role],
    on_assign: AuditHook | None = None,
) -> dict[UserId, Role]:
    updated: dict[UserId, Role] = dict(existing_roles)
    for uid in user_ids:
        if uid not in updated:
            updated[uid] = DEFAULT_ROLE
            if on_assign is not None:
                on_assign(uid, DEFAULT_ROLE)
    return updated

def print_audit(uid: UserId, role: str) -> None:
    print(f"Assigned {role} to user {uid}")

result = assign_roles((1, 2, 3), {1: "admin"}, on_assign=print_audit)
print(result)
```

### Example 2: `Annotated` with Runtime Metadata Inspection

```python
from typing import Annotated, get_type_hints

NonEmptyStr = Annotated[str, "min_length=1"]

class Config:
    service_name: NonEmptyStr
    retries: Annotated[int, "ge=0", "le=5"] = 3

print("Without extras:", get_type_hints(Config))
print("With extras:", get_type_hints(Config, include_extras=True))
```

---

## 6. Common Beginner Mistakes

1. **Using `list[int]` in a parameter when `Sequence[int]` or `Iterable[int]` is better:**
   Demanding `list[int]` unnecessarily blocks callers who have a `tuple` or generator.
2. **Confusing `Any` with `object`:**
   Use `object` when a function accepts any value and you want the checker to force `isinstance()` checks before using it. Use `Any` only as a last resort when opting out of type checking.
3. **Writing `tuple[int]` instead of `tuple[int, ...]`:**
   `tuple[int]` means a tuple of **exactly one** `int`. Add `, ...` for variable-length tuples.
4. **Assuming `cast(int, val)` converts `val` to an `int` at runtime:**
   `cast` does zero runtime conversion or checking. `cast(int, "hello")` returns `"hello"`!
5. **Using bare `# type: ignore` instead of `# type: ignore[code]`:**
   Bare ignores hide future bugs on the same line.
6. **Forgetting `= None` with `X | None`:**
   `def f(x: str | None)` still makes `x` a **required** argument; add `= None` to make it optional to pass.

---

## 7. Real-World Usage

In a production FastAPI + Pydantic backend:
- **Route parameters & schemas** rely heavily on `X | None`, `Literal["asc", "desc"]`, and `Annotated[int, Field(gt=0)]`.
- **Service & utility functions** accept `Sequence[...]` and `Mapping[...]` so callers can pass tuples, lists, or read-only mappings without copying, and return concrete `list[...]` or `dict[...]` objects.
- **Constants & configuration** use `Final` and `type` aliases (`type TenantId = str`) for self-documenting domain models.
- **Circular imports** between SQLAlchemy models and service layers are cleanly avoided with `if TYPE_CHECKING:`.

---

## 8. Quick Cheat Sheet

| Type / Construct | Meaning | Example |
| :--- | :--- | :--- |
| **`x: T = val`** | Variable annotation (often inferred) | `items: list[str] = []` |
| **`list[T]` / `dict[K, V]`** | Mutable homogeneous list / dict | `scores: dict[str, int]` |
| **`tuple[A, B]` / `tuple[T, ...]`** | Fixed-shape vs. variable-length tuple | `tuple[int, str]` / `tuple[int, ...]` |
| **`X \| None`** | Value of type `X` or `None` | `user: User \| None = None` |
| **`object` vs. `Any`** | Safe top type vs. unchecked escape hatch | `x: object` (must narrow) |
| **`Never` / `NoReturn`** | Unreachable / function never returns | `def fail() -> Never:` |
| **`Literal[...]`** | Exact allowed constant values | `Literal["GET", "POST"]` |
| **`Final` / `ClassVar`** | No reassignment / class-level attribute | `MAX: Final = 5` |
| **`type Name = ...`** | PEP 695 type alias (Python 3.12+) | `type Matrix = list[list[float]]` |
| **`Callable[[A, B], R]`** | Function taking `(A, B)` returning `R` | `Callable[[int], str]` |
| **`Annotated[T, meta]`** | Type `T` plus runtime metadata | `Annotated[int, "gt=0"]` |
| **`cast(T, x)` / `TYPE_CHECKING`** | Static-only cast / type-only import guard | `if TYPE_CHECKING:` |
| **`Sequence` / `Mapping` / `Iterable`** | Read-only / abstract input signatures | `def f(xs: Sequence[int]) -> list[int]:` |

---

## 9. Practice Exercises

1. **Fix the Overly Strict Signature:** Rewrite the function signature below using `collections.abc` abstract types so it accepts any iterable of numbers (including generators and tuples) and a read-only mapping of weights, while returning a concrete `dict[str, float]`:

```python
def weighted_scores(names: list[str], weights: dict[str, float]) -> dict[str, float]:
    return {name: weights.get(name, 1.0) for name in names}
```

2. **Choose Between `Any`, `object`, `None`, and `Never`:** For each scenario, pick the most accurate type:
   - (a) A function that always raises `SystemExit(1)` and never returns.
   - (b) A function that logs any value using `repr(val)` without calling any type-specific methods.
   - (c) A function that writes a row to a database and returns nothing meaningful.
3. **Spot the `cast()` Trap:** Why is `port = cast(int, os.environ["PORT"])` a bug waiting to happen in production? What should you write instead?

---

## 10. Mastery Checkpoint

Before moving on to Chapter 3, make sure you can answer **yes** to every item:

- [ ] Can I annotate variables, functions, and empty containers, and explain when **type inference** handles it for me?
- [ ] Do I know the difference between `tuple[int, str]`, `tuple[int]`, and `tuple[int, ...]`?
- [ ] Can I explain the exact difference between **`Any`**, **`object`**, **`Never`/`NoReturn`**, and **`None`**?
- [ ] Can I use **`X | None`**, **`Literal`**, **`Final`**, **`ClassVar`**, and **`type` aliases (PEP 695)**?
- [ ] Can I type a callback function with **`Callable[[...], ...]`** and attach metadata with **`Annotated`**?
- [ ] Do I understand why **`cast()`** and **`# type: ignore`** are dangerous if overused, and how **`TYPE_CHECKING`** prevents circular imports?
- [ ] Do I know why **`Sequence`**, **`Mapping`**, and **`Iterable`** belong in function parameters instead of `list` and `dict`?

---

> **Next:** [Chapter 3: Functions, Type Narrowing and Protocols →](./ch03-functions-type-narrowing-and-protocols.md)
