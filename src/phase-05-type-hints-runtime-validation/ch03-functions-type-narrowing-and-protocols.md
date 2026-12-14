# Chapter 3: Functions, Type Narrowing and Protocols

> **Navigation:** [← Chapter 2: Type System Basics](./ch02-type-system-basics.md) | [Phase 5 Home](./README.md) | [Chapter 4: Generics →](./ch04-generics.md)

---

## 1. Introduction

In Chapter 2, you learned how to label individual variables and simple containers (`int`, `str | None`, `Literal`, `Callable`). Real Python backends, however, are built out of **functions that accept flexible arguments**, **branching logic that inspects uncertain data**, and **interfaces that decouple your business logic from concrete databases or HTTP clients**.

Without the tools in this chapter, you would constantly hit frustrating type-checker errors like `"Item | None" has no attribute "id"` even right after an `if item is not None:` check—or you would be forced to couple your service layer to a specific `PostgresRepo` class just to satisfy `mypy` or `pyright`.

By the end of this chapter, you will know how to:
- Type **function signatures** with defaults, `*args`, `**kwargs`, and **`Unpack` + `TypedDict`** (PEP 692).
- Model input-dependent return types using **`@overload`**.
- Understand how type checkers use **control-flow analysis** and **type narrowing** (`isinstance`, `is None`, truthiness, `in`, `callable`, and `match`).
- Write custom narrowing functions with **`TypeGuard`** and **`TypeIs`** (PEP 742, Python 3.13+).
- Guarantee you never miss a case with **discriminated unions** and **`assert_never`**.
- Decouple components using **structural typing (`Protocol`)** and `@runtime_checkable` instead of rigid inheritance.
- Use **`Self`**, **`@final`**, and **`@override`** (PEP 698, Python 3.12+) to write safer classes and methods.

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **Chapter 1 & Chapter 2 of Phase 5** — `mypy`/`pyright`, `X | None`, `Literal`, `Callable`, and `Never`.
- **Functions, `*args`, `**kwargs`, and decorators** (Phase 1 & Phase 3).
- **`match` / `case` structural pattern matching** (Phase 1 / Phase 3).
- **Classes and inheritance** (Phase 2).

---

## 3. Simple Point-by-Point Explanations

### 3.1 Function Signatures: Defaults, `*args`, and `**kwargs`

**Everyday Analogy: Ordering at a Coffee Shop**
When you order a coffee, some options have sensible defaults ("size defaults to medium"), you can list any number of extra flavor shots (`*args`), and you can attach any number of custom notes (`**kwargs` like `oat_milk=True, extra_hot=True`). A type hint on a function signature simply writes down the rules for what is allowed at the counter.

**Exact Python 3.13+ Rules:**
1. **Default values** must match the parameter's annotated type (including `| None` if the default is `None`).
2. **`*args: T`** means *each individual positional extra argument* has type `T`. Inside the function, `args` is automatically typed as `tuple[T, ...]`.
3. **`**kwargs: T`** means *each individual keyword extra argument's value* has type `T` (the keys are always `str`). Inside the function, `kwargs` is automatically typed as `dict[str, T]`.

```python
def connect_db(
    host: str,
    port: int = 5432,
    timeout: float | None = None,
    *flags: str,
    **options: str | int | bool,
) -> None:
    # Inside the function:
    # flags   -> tuple[str, ...]
    # options -> dict[str, str | int | bool]
    print(f"Connecting to {host}:{port}, flags={flags}, options={options}")


connect_db("localhost", 5432, None, "--ssl", "--readonly", pool_size=10, echo=True)
```

> **Watch out:** Never write `*args: tuple[str, ...]` or `**kwargs: dict[str, int]` unless you literally intend for each *individual* argument passed in to be a tuple or a dict! Always annotate the **element/value type**, not the container.

---

### 3.2 `Unpack` with `TypedDict` for Keyword Arguments (PEP 692)

**Everyday Analogy: A Pre-Printed Shipping Form**
`**options: Any` is like a blank sticky note—anyone can write anything, and typos like `timout=5` go unnoticed. `Unpack[RequestOptions]` is a pre-printed form with exact field names and types, even though the caller still passes them as normal keyword arguments.

**Exact Python 3.12+ / 3.13+ Rules:**
When a wrapper function forwards `**kwargs` to another function, or accepts a fixed set of optional keyword parameters without repeating 15 arguments in every signature, use `typing.Unpack` with a `TypedDict` (a `TypedDict` defines the exact allowed keys and value types of a dictionary—covered in Ch. 5):

```python
from typing import NotRequired, Required, TypedDict, Unpack


class HttpClientOptions(TypedDict, total=False):
    timeout: float
    retries: int
    verify_ssl: bool
    user_agent: Required[str]  # Must be passed!


def fetch_json(url: str, **kwargs: Unpack[HttpClientOptions]) -> dict[str, object]:
    timeout = kwargs.get("timeout", 5.0)
    retries = kwargs.get("retries", 3)
    print(f"GET {url} (timeout={timeout}, retries={retries}, ua={kwargs['user_agent']})")
    return {}


# Valid call:
fetch_json("https://api.example.com/users", user_agent="my-backend/1.0", timeout=2.5)

# Type-checker errors caught statically:
# fetch_json("https://api.example.com/users")  # Missing required 'user_agent'
# fetch_json("https://api.example.com/users", user_agent="app", timout=2.5)  # Unknown key 'timout'
```

*(We will explore `TypedDict`, `Required`, and `NotRequired` in full detail in Chapter 5.)*

---

### 3.3 Function Overloads with `@overload`

**Everyday Analogy: A Vending Machine Price Chart**
A vending machine has one slot-handling mechanism inside, but the sign on the front says: *"Insert \$1 → get water; Insert \$3 → get sandwich."* If you only wrote `def buy(money: int) -> Water | Sandwich`, the caller would have to check what they got every single time, even when they know they put in \$3!

**Exact Python Rules:**
When a function's **return type depends on its input types**, you write two or more `@overload` stubs (with `...` as the body) followed by **one real implementation** (without `@overload`):
- The `@overload` signatures are **for the type checker only** and are discarded at runtime.
- The **implementation signature** is **not** part of the public type signature seen by callers—it only needs to be broad enough to cover all overloads.
- Order matters: put more specific overloads (like `Literal`) **before** broader ones.

```python
from typing import overload


@overload
def parse_id(raw: int) -> int: ...


@overload
def parse_id(raw: str) -> str: ...


@overload
def parse_id(raw: None) -> None: ...


def parse_id(raw: int | str | None) -> int | str | None:
    if raw is None:
        return None
    if isinstance(raw, int):
        return raw
    return raw.strip()


# Callers get exact, narrow return types:
a = parse_id(42)       # Inferred as int (not int | str | None!)
b = parse_id("u_123")  # Inferred as str
c = parse_id(None)     # Inferred as None
```

Another classic backend use case is a `get_user(..., strict=True/False)` or `fetch(..., as_bytes=True/False)` flag using `Literal[True]` and `Literal[False]`.

---

### 3.4 Control-Flow Analysis & Type Narrowing

**Everyday Analogy: A Security Checkpoint Narrowing Down Suspects**
Imagine a security guard starts with a broad list of who might walk through a door: *"Either an Employee, a Visitor, or Nobody (`None`)."*
1. Guard checks: *"Is nobody there (`is None`)?"* → If not, "Nobody" is crossed off the list. Only Employee or Visitor remain.
2. Guard checks: *"Do they have an Employee badge (`isinstance(x, Employee)`)?"* → If yes, inside that room, the guard knows for 100% certainty they are talking to an Employee.

Type checkers do the exact same thing! They read your `if` / `elif` / `else`, `assert`, `while`, `match`, and early `return`/`raise` statements—a process called **control-flow analysis**—and **narrow** a broad union type down to a specific type on each branch.

```mermaid
flowchart TD
    Start["x: Employee | Visitor | None"] --> CheckNone{"x is None?"}
    CheckNone -->|"Yes (True branch)"| NoneBranch["x: None -> return early"]
    CheckNone -->|"No (False branch)"| NotNone["x: Employee | Visitor"]
    NotNone --> CheckEmp{"isinstance(x, Employee)?"}
    CheckEmp -->|"Yes (True branch)"| EmpBranch["x: Employee -> access x.badge_id"]
    CheckEmp -->|"No (False branch)"| VisBranch["x: Visitor -> access x.pass_expiry"]
```

#### The 5 Built-In Narrowing Constructs

Type checkers automatically understand these standard Python checks:

1. **`isinstance(x, T)`** (and `issubclass(cls, T)`): Narrows `x` to `T` in the `True` branch and removes `T` in the `False` branch.
2. **`x is None` / `x is not None`**: Adds or removes `None` from a union.
3. **Truthiness (`if x:` / `if not x:`)**: Removes `None` (and empty/falsy types where unambiguous, e.g., `str | None` narrows to `str` inside `if x:`). *Careful:* `if x:` on `int | None` does **not** narrow `int` out of the `else` branch because `0` is also falsy!
4. **`in` checks (`key in mapping` / `val in ("a", "b")`)**: Narrows `Literal` or `TypedDict` keys, or checks membership in a tuple of literals.
5. **`callable(x)`**: Narrows `Callable[..., Any] | int` to `Callable[..., Any]`.

```python
from collections.abc import Callable


def process_input(
    value: str | int | None,
    handler: Callable[[str], str] | str,
) -> str:
    # 1. is None narrowing
    if value is None:
        return "empty"
    # Here: value is str | int

    # 2. isinstance narrowing
    if isinstance(value, int):
        return f"number:{value + 1}"
    # Here: value is str (int was eliminated!)

    # 3. Truthiness narrowing
    maybe_tag: str | None = value.strip() or None
    if maybe_tag:
        # Here: maybe_tag is str
        tag = maybe_tag.upper()
    else:
        tag = "DEFAULT"

    # 4. callable() narrowing
    if callable(handler):
        return handler(tag)
    # Here: handler is str
    return f"{handler}:{tag}"


def check_role(role: str) -> str:
    # 5. `in` narrowing with literal tuple
    if role in ("admin", "editor"):
        # Type checkers narrow `role` to Literal["admin", "editor"]
        return f"privileged:{role}"
    return "viewer"
```

---

### 3.5 `TypeGuard` and `TypeIs` (PEP 742, Python 3.13+)

> **Deep Dive (Optional / Skim for Now):** You can skip this section on a first read and come back when you write reusable validation helper functions (like `is_list_of_strings(x)`).

**Everyday Analogy: A Certified Lab Test**
Built-in checks like `isinstance(x, list)` only check the outer box—they cannot tell you whether every item *inside* the list is a `str`. A custom helper function like `is_str_list(val)` can check every item at runtime, but normally the type checker only sees `-> bool` and forgets what you proved. `TypeGuard` and `TypeIs` are **certificates** you attach to the return type telling the type checker: *"If this returns `True`, you may trust that `val` is this exact type."*

**Exact Python 3.13+ Rules:**
Both `TypeGuard[T]` and `TypeIs[T]` turn a boolean-returning function into a custom narrowing check on its **first argument** (or first argument after `self`/`cls` for methods):

- **`TypeGuard[T]` (PEP 647, Python 3.10+):**
  - Narrows the `True` branch to `T` (even if `T` wasn't a subtype of the input, or replaces it).
  - Does **NOT** narrow the `False` branch!
- **`TypeIs[T]` (PEP 742, Python 3.13+):**
  - Requires `T` to be consistent with (a subtype/narrowing of) the input type.
  - Narrows the `True` branch to `T` **AND** narrows the `False` branch by removing `T` (just like `isinstance`!).
  - **Prefer `TypeIs[T]` in Python 3.13+** whenever it applies—it behaves just like `isinstance`.

```python
from typing import TypeGuard, TypeIs  # TypeIs: Python 3.13+; use typing_extensions on 3.12


def is_str_list(val: list[object]) -> TypeGuard[list[str]]:
    """TypeGuard: True branch becomes list[str]; False branch stays list[object]."""
    return all(isinstance(item, str) for item in val)


def is_str(val: str | int | None) -> TypeIs[str]:
    """TypeIs (PEP 742): True branch becomes str; False branch becomes int | None."""
    return isinstance(val, str)


def handle_payload(items: list[object], label: str | int | None) -> None:
    if is_str_list(items):
        # items is narrowed to list[str]
        print(", ".join(items))

    if is_str(label):
        # label is narrowed to str
        print(label.upper())
    else:
        # Type checkers unconditionally subtract `str` from `str | int | None`
        # in the else branch, narrowing `label` to `int | None`.
        print("Not a string:", label)
```

> **Note on `TypeIs` soundness (Anti-pattern):** Only use `TypeIs[T]` when returning `False` truly means the value is *not* a `T` (for example, `isinstance(x, str)`). Because type checkers unconditionally subtract `T` in the `else` branch, a stricter predicate like `is_non_empty_str` must use `TypeGuard[str]` instead:
>
> ```python
> # Anti-pattern: `TypeIs[str]` is unsound here—empty `""` enters `else` typed as `int | None`!
> # def is_non_empty_str(val: str | int | None) -> TypeIs[str]:
> #     return isinstance(val, str) and len(val) > 0
>
> # Sound fix: use `TypeGuard[str]` so the `else` branch keeps `str | int | None`
> def is_non_empty_str(val: str | int | None) -> TypeGuard[str]:
>     return isinstance(val, str) and len(val) > 0
> ```

---

### 3.6 Discriminated Unions with `Literal` Tags

**Everyday Analogy: Color-Coded Shipping Labels**
Suppose your warehouse receives three kinds of boxes: **Return**, **NewOrder**, and **Restock**. Instead of opening every box to guess what's inside, each box has a bright sticker on the front: `kind="return"`, `kind="new_order"`, or `kind="restock"`. One glance at the sticker tells you which fields exist inside.

**Exact Python Rules:**
A **discriminated (tagged) union** combines two or more dataclasses (or `TypedDict`s) that share a common field annotated with distinct `Literal[...]` values. Checking that single field narrows the entire union!

```python
from dataclasses import dataclass
from typing import Literal


@dataclass(frozen=True)
class PaymentSucceeded:
    kind: Literal["succeeded"]
    transaction_id: str
    amount_cents: int


@dataclass(frozen=True)
class PaymentFailed:
    kind: Literal["failed"]
    error_code: str
    retryable: bool


type PaymentEvent = PaymentSucceeded | PaymentFailed


def handle_payment(event: PaymentEvent) -> str:
    if event.kind == "succeeded":
        # Narrowed to PaymentSucceeded!
        return f"Paid {event.amount_cents} (tx={event.transaction_id})"
    # Narrowed to PaymentFailed!
    return f"Failed [{event.error_code}], retryable={event.retryable}"
```

---

### 3.7 `assert_never` and Exhaustiveness Checking

**Everyday Analogy: A Failsafe Alarm at the End of a Checklist**
Imagine you handle `"succeeded"` and `"failed"` payment events today. Six months later, a teammate adds `PaymentRefunded` to `PaymentEvent` and forgets to update `handle_payment`. Without exhaustiveness checking, your code silently falls through or hits an unexpected runtime bug. `assert_never` is an alarm that goes off **in the type checker at CI time** the moment a new case isn't handled.

**Exact Python 3.11+ Rules:**
`typing.assert_never(arg: Never) -> Never` only compiles/type-checks if the type checker can prove that `arg` has been narrowed down to **`Never`** (meaning *all* possible union variants were already handled). At runtime, if reached anyway (e.g., due to untyped external data), it raises `AssertionError`.

```python
from typing import Literal, assert_never

type Role = Literal["admin", "member", "guest"]


def permissions_for(role: Role) -> list[str]:
    if role == "admin":
        return ["read", "write", "delete"]
    if role == "member":
        return ["read", "write"]
    if role == "guest":
        return ["read"]

    # If someone later adds "auditor" to Role, mypy/pyright immediately
    # reports an error here: Argument of type 'Literal["auditor"]'
    # cannot be assigned to parameter of type 'Never'.
    assert_never(role)
```

---

### 3.8 Narrowing with `match`

Python's structural pattern matching (`match` / `case`) integrates seamlessly with both type narrowing and `assert_never`:

```python
from typing import assert_never


def handle_event_match(event: PaymentEvent) -> str:
    match event:
        case PaymentSucceeded(transaction_id=tx, amount_cents=cents):
            return f"Paid {cents} ({tx})"
        case PaymentFailed(error_code=code, retryable=True):
            return f"Retrying after {code}"
        case PaymentFailed(error_code=code, retryable=False):
            return f"Permanent failure: {code}"
        case _ as unreachable:
            assert_never(unreachable)
```

Notice how `match` both **narrows** the type of `event` in each `case` and **destructures** its attributes in one clean block, while `case _ as unreachable: assert_never(unreachable)` guarantees exhaustiveness.

---

### 3.9 Nominal vs. Structural Typing (`Protocol` and `runtime_checkable`)

**Everyday Analogy: Passport vs. "If It Quacks Like a Duck"**
- **Nominal typing** (Java, C#, standard Python `isinstance` on subclasses) is like a **passport**: *"Show me your official birth certificate proving you inherit from `class Bird`."* Even if something flies and quacks identically, without the `Bird` parent class, it is rejected.
- **Structural typing** (Python's `Protocol`, Go interfaces, TypeScript) is **duck typing made static**: *"I don't care who your parents are. If you have a `.quack() -> str` method, you're a `Quacker`!"*

```python
from typing import Protocol, runtime_checkable


class EmailSender(Protocol):
    def send(self, to: str, subject: str, body: str) -> None: ...


# Notice: SmtpClient does NOT inherit from EmailSender!
class SmtpClient:
    def send(self, to: str, subject: str, body: str) -> None:
        print(f"SMTP -> {to}: {subject}")


class FakeEmailSender:
    def __init__(self) -> None:
        self.sent: list[tuple[str, str]] = []

    def send(self, to: str, subject: str, body: str) -> None:
        self.sent.append((to, subject))


def welcome_user(mailer: EmailSender, email: str) -> None:
    mailer.send(email, "Welcome!", "Thanks for signing up.")


welcome_user(SmtpClient(), "ada@example.com")       # Passes type check!
welcome_user(FakeEmailSender(), "ada@example.com")  # Passes type check!
```

#### `@runtime_checkable`
By default, `isinstance(obj, EmailSender)` raises `TypeError` at runtime because Protocols are purely static. Adding `@runtime_checkable` enables `isinstance(obj, EmailSender)`, **but with a critical caveat**: at runtime, Python only checks that the method/attribute *names exist*—it does **not** verify parameter types or return types!

```python
@runtime_checkable
class Closeable(Protocol):
    def close(self) -> None: ...


class FileHandle:
    def close(self) -> None:
        pass


assert isinstance(FileHandle(), Closeable)  # True at runtime!
```

---

### 3.10 The `Self` Type (PEP 673, Python 3.11+)

**Everyday Analogy: "Return Another One Like Me"**
Suppose a `QueryBuilder` class has a `.where(...)` method that returns `self` so you can chain calls. If you annotate `def where(...) -> QueryBuilder:`, then when someone creates a subclass `PostgresQueryBuilder(QueryBuilder)` and calls `.where(...)`, the type checker thinks it got back a plain `QueryBuilder` and forgets all the Postgres-specific methods! `Self` means **"whatever concrete class `self` actually is."**

```python
from typing import Self


class QueryBuilder:
    def __init__(self) -> None:
        self._filters: list[str] = []

    def where(self, condition: str) -> Self:
        self._filters.append(condition)
        return self

    @classmethod
    def empty(cls) -> Self:
        return cls()


class PostgresQueryBuilder(QueryBuilder):
    def returning(self, *cols: str) -> Self:
        return self


# Because `where` returns `Self`, `qb` stays `PostgresQueryBuilder`!
qb = PostgresQueryBuilder.empty().where("active = true").returning("id", "email")
```

---

### 3.11 `@final` and `@override` (PEP 698, Python 3.12+)

**Everyday Analogy: "Do Not Renovate" vs. "Replacement Part"**
- **`@final`** on a class or method is a **"Do Not Modify / Do Not Subclass"** sticker. Subclassing a `@final` class or overriding a `@final` method triggers a static type error.
- **`@override`** (PEP 698, Python 3.12+) on a subclass method is a **"This Intentionally Replaces a Parent Method"** label. If you misspell the method name (`def sav(self)` instead of `def save(self)`), or if someone later renames the parent method, the type checker immediately catches the broken override instead of silently leaving a dead method.

```python
from typing import final, override


@final
class ImmutableToken:
    """Cannot be subclassed."""

    def __init__(self, value: str) -> None:
        self.value = value


class BaseRepository:
    def save(self, record: dict[str, object]) -> None:
        raise NotImplementedError

    @final
    def health_check(self) -> bool:
        return True


class UserRepository(BaseRepository):
    @override
    def save(self, record: dict[str, object]) -> None:
        print("Saving user:", record)

    # @override
    # def saev(self, record: dict[str, object]) -> None: ...  # Error: no `saev` on BaseRepository!
```

---

## 4. Deep Dive: Real-World Backend Pattern (Typed Event Dispatcher)

Let's combine **Protocols**, **Discriminated Unions**, **`match`**, **`assert_never`**, and **`@override`** into one clean, testable backend pattern:

```python
from dataclasses import dataclass
from typing import Literal, Protocol, assert_never


class EventStore(Protocol):
    def append(self, stream: str, payload: dict[str, object]) -> None: ...


@dataclass(frozen=True)
class UserRegistered:
    kind: Literal["user_registered"]
    user_id: str
    email: str


@dataclass(frozen=True)
class UserDeleted:
    kind: Literal["user_deleted"]
    user_id: str


type DomainEvent = UserRegistered | UserDeleted


class InMemoryEventStore:
    def __init__(self) -> None:
        self.events: list[tuple[str, dict[str, object]]] = []

    def append(self, stream: str, payload: dict[str, object]) -> None:
        self.events.append((stream, payload))


def record_event(store: EventStore, event: DomainEvent) -> None:
    match event:
        case UserRegistered(user_id=uid, email=email):
            store.append("users", {"type": "registered", "id": uid, "email": email})
        case UserDeleted(user_id=uid):
            store.append("users", {"type": "deleted", "id": uid})
        case _ as unreachable:
            assert_never(unreachable)
```

Notice how `record_event` works with **any** `EventStore` (Postgres, Kafka, or `InMemoryEventStore` in unit tests) without inheritance, and `assert_never` guarantees every `DomainEvent` is handled.

---

## 5. Common Pitfalls & Best Practices

1. **Pitfall: Annotating `*args` as `tuple[...]` or `**kwargs` as `dict[...]`.**
   - *Fix:* Annotate the **element** type (`*args: str`, `**kwargs: int`), or use `**kwargs: Unpack[MyTypedDict]` for structured keyword arguments.
2. **Pitfall: Forgetting `@overload` order.**
   - *Fix:* Always place more specific overloads (e.g., `Literal["json"]`) **above** general overloads (e.g., `str`).
3. **Pitfall: Using `TypeGuard` when `TypeIs` (Python 3.13+) is better.**
   - *Fix:* Use `TypeIs[T]` for pure type predicates so the `else` branch also narrows; reserve `TypeGuard[T]` for cases where `False` doesn't rule out `T`.
4. **Pitfall: Assuming `@runtime_checkable` checks method signatures.**
   - *Fix:* `isinstance(x, MyProtocol)` only checks attribute existence at runtime, not argument/return types. Rely on `mypy`/`pyright` for signature verification.
5. **Best Practice: Always use `@override` (Python 3.12+) in subclasses.**
   - It turns silent typo bugs and refactoring drift into instant static errors.

---

## 6. Quick Reference

| Feature | Purpose | Python Version / PEP |
| :--- | :--- | :--- |
| `*args: T` / `**kwargs: T` | Type individual extra positional/keyword values | Python 3.0+ |
| `Unpack[TypedDict]` | Type structured `**kwargs` | Python 3.12+ (PEP 692) |
| `@overload` | Input-dependent return types | Python 3.5+ |
| `TypeGuard[T]` | Custom narrowing (True branch only) | Python 3.10+ (PEP 647) |
| `TypeIs[T]` | Custom narrowing (both True & False branches) | Python 3.13+ (PEP 742) |
| `assert_never(x)` | Exhaustiveness check on unions/`Literal` | Python 3.11+ |
| `Protocol` / `@runtime_checkable` | Structural (duck) typing | Python 3.8+ (PEP 544) |
| `Self` | Return the concrete subclass type | Python 3.11+ (PEP 673) |
| `@final` | Prevent subclassing or method overriding | Python 3.8+ (PEP 591) |
| `@override` | Verify a method actually overrides a parent | Python 3.12+ (PEP 698) |

---

## 7. Exercises

1. **Structured Keyword Arguments:** Create a `TypedDict` called `RetryPolicy` with `max_attempts: int` (required) and `backoff_seconds: float` (optional). Write a function `run_with_retry(fn_name: str, **policy: Unpack[RetryPolicy]) -> None` and verify that missing `max_attempts` or passing `max_attemps=3` is caught by `mypy` or `pyright`.
2. **Overloaded Config Reader:** Write `@overload` signatures and an implementation for `get_env(key: str, *, as_int: Literal[True]) -> int` and `get_env(key: str, *, as_int: Literal[False] = False) -> str`.
3. **Exhaustive State Machine:** Define a discriminated union `JobState = Queued | Running | Completed` using `Literal` `status` tags. Write a `describe_job(state: JobState) -> str` function using `match` and `assert_never`.
4. **Protocol Refactor:** Define a `CacheBackend(Protocol)` with `get(self, key: str) -> str | None` and `set(self, key: str, value: str) -> None`. Implement two unrelated classes (`DictCache` and `NoopCache`) that satisfy it without inheriting from `CacheBackend`.

---

## 8. Mastery Checkpoint

Before moving on to Chapter 4, make sure you can answer **yes** to every item:

- [ ] Can I annotate `*args`, `**kwargs`, and structured `**kwargs` with `Unpack[TypedDict]`?
- [ ] Do I know how `@overload` works and why the implementation signature isn't exposed to callers?
- [ ] Can I explain control-flow analysis and the five built-in narrowing checks (`isinstance`, `is None`, truthiness, `in`, `callable`)?
- [ ] Do I know when to use `TypeIs` (Python 3.13+) vs. `TypeGuard`?
- [ ] Can I model a discriminated union with `Literal` tags and enforce exhaustiveness with `match` + `assert_never`?
- [ ] Can I explain nominal vs. structural typing and design decoupled interfaces with `Protocol` (and know the runtime limits of `@runtime_checkable`)?
- [ ] Do I know how `Self`, `@final`, and `@override` prevent subclassing bugs?

---

> **Next:** [Chapter 4: Generics →](./ch04-generics.md)
