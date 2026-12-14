# Chapter 4: Generics

> **Navigation:** [← Chapter 3: Functions, Type Narrowing and Protocols](./ch03-functions-type-narrowing-and-protocols.md) | [Phase 5 Home](./README.md) | [Chapter 5: Advanced Typing →](./ch05-advanced-typing.md)

---

## 1. Introduction

Suppose you write a helper function `first(items)` that returns the first element of a list. If you annotate `items: list[Any] -> Any`, you throw away type safety—the caller loses all autocomplete and bug checking on the returned value. If you annotate `items: list[object] -> object`, the caller only knows they got an `object`, even when they passed `list[User]`.

**Generics** solve this problem. They let you write a function, class, type alias, or protocol **once**, while preserving the exact type relationship between its inputs and outputs.

By the end of this chapter, you will know how to:
- Explain **why generics exist** using the placeholder-box mental model.
- Write generic functions, classes, and type aliases using **modern PEP 695 syntax** (`def f[T](x: T) -> T`) and recognize legacy `TypeVar` syntax.
- Restrict generic types with **bounds** (`T: Base`) and **constraints** (`T: (int, str)`).
- Type decorators cleanly with **`ParamSpec`** and **`Concatenate`**.
- Type variable-length tuples/shapes with **`TypeVarTuple`**.
- Understand **variance** (**covariant**, **contravariant**, **invariant**) and how PEP 695 infers it automatically.
- Use **default type parameters** (PEP 696, Python 3.13+).
- Build **generic protocols** and avoid common **type inference pitfalls**.

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **Chapters 1–3 of Phase 5** — `Any` vs. `object`, `Callable`, `Protocol`, and `Self`.
- **Decorators** (Phase 3) — wrapping functions with `functools.wraps`.
- **Classes and inheritance** (Phase 2) — subclasses and method overriding.

---

## 3. Simple Point-by-Point Explanations

### 3.1 Why Generics Exist

**Everyday Analogy: Placeholder Boxes `[T]`**
Imagine a shipping label template with a blank placeholder box `[T]`:
*"Whatever type `[T]` you put **in** the box, you get that exact same type `[T]` **out** of the box."*
- If you pass a `list[int]`, `[T]` becomes `int`, and the return type is `int`.
- If you pass a `list[User]`, `[T]` becomes `User`, and the return type is `User`.

Without generics, you would either:
1. Duplicate the function for every type (`first_int`, `first_str`, `first_user`), or
2. Use `Any` / `object` and lose the specific type information at the call site.

---

### 3.2 `TypeVar` and the PEP 695 Syntax (`def f[T](x: T) -> T`)

**Exact Python 3.12+ / 3.13+ Rules:**
Before Python 3.12, you had to declare a `TypeVar("T")` at module level and reference it in your function. **PEP 695 (Python 3.12+)** introduced a much cleaner inline syntax using square brackets `[T]` right after the function or class name.

```python
from typing import TypeVar

# Modern PEP 695 syntax (Python 3.12+, recommended):
def first[T](items: list[T]) -> T:
    return items[0]


# Legacy TypeVar syntax (Python < 3.12, still common in existing codebases):
T_legacy = TypeVar("T_legacy")


def first_legacy(items: list[T_legacy]) -> T_legacy:
    return items[0]


num = first([10, 20, 30])         # Inferred as int
name = first(["ada", "grace"])    # Inferred as str
```

Notice that `[T]` is **scoped to `first`**: it cannot collide with another function's `[T]`, and you don't need to import `TypeVar` at all.

---

### 3.3 Generic Classes

**Everyday Analogy: A Labeled Storage Container**
A `Page[T]` (paginated API response) or `Repository[T]` (database repository) works the same way regardless of whether it holds `User`, `Order`, or `Invoice`. You parameterize the class with `[T]` so every instance knows what it holds.

```python
from dataclasses import dataclass


@dataclass
class Page[T]:
    items: list[T]
    total: int
    has_next: bool

    def first_or_none(self) -> T | None:
        return self.items[0] if self.items else None


user_page: Page[str] = Page(items=["ada", "linus"], total=2, has_next=False)
first_user = user_page.first_or_none()  # Inferred as str | None
```

*(In legacy Python < 3.12, generic classes inherited from `Generic[T]`: `class Page(Generic[T]): ...`.)*

---

### 3.4 Bounds and Constraints

**Everyday Analogy: "Must Be at Least a Vehicle" vs. "Only Car or Boat"**
Sometimes a generic function cannot accept *literally anything*—it needs a method or attribute on `T`.
- **Upper Bound (`T: Base`):** `T` can be `Base` **or any subclass of `Base`**. (Like: *"Any Vehicle, including Car, Truck, or Motorcycle."*)
- **Constraints (`T: (A, B)`):** `T` must be **exactly** one of the listed types (or a subtype that resolves to one of them, *not* a union `A | B`). (Like: *"Only `str` or `bytes`—nothing else."*)

```python
from typing import Protocol


class HasId(Protocol):
    id: str


# Upper bound: T must satisfy HasId (works for any subclass/structural match)
def index_by_id[T: HasId](records: list[T]) -> dict[str, T]:
    return {r.id: r for r in records}


# Constraint: T must be either str or bytes (not str | bytes mixed)
def ensure_prefix[T: (str, bytes)](value: T, prefix: T) -> T:
    if value.startswith(prefix):
        return value
    return prefix + value


ensure_prefix("users/42", "/")     # Inferred as str
ensure_prefix(b"users/42", b"/")   # Inferred as bytes
```

> **Bound vs. Constraint:** Use a **bound** (`[T: Base]`) 95% of the time—it is open to new subclasses and Protocols. Use **constraints** (`[T: (str, bytes)]`) only when a function works identically on two unrelated types whose operations (like `+` on `str` vs `bytes`) must match each other.

---

### 3.5 `ParamSpec` and `Concatenate` for Typing Decorators

> **Deep Dive (Optional / Skim for Now):** You can skim this section on a first read and return to it whenever you write a decorator that wraps functions with arbitrary parameters. *(Note: Required later for the Phase 5 Capstone!)*

**Everyday Analogy: A Valet Ticket That Remembers Your Exact Car**
If you write a `@log_timing` decorator using `Callable[..., R]`, the `...` erases the wrapped function's parameter names and types—so callers lose autocomplete and type checking on arguments! `ParamSpec` (`**P` in PEP 695) is a **photocopy of the entire parameter list** `(a: int, b: str = "x") -> R`, preserving every argument name, default, and type through the decorator.

`Concatenate[FirstArg, P]` goes one step further: it lets a decorator **inject** (or remove) a leading argument—for example, injecting a `Request` or `Session` object before passing through the rest of `P`.

```python
from collections.abc import Callable
from functools import wraps
import time


# Modern PEP 695 ParamSpec syntax: `**P` (`R` is the return type; `*args: P.args, **kwargs: P.kwargs` is required instead of `*args: P` because `P` captures both positional and keyword parameters together)
def timed[**P, R](fn: Callable[P, R]) -> Callable[P, R]:
    @wraps(fn)
    def wrapper(*args: P.args, **kwargs: P.kwargs) -> R:
        start = time.perf_counter()
        try:
            return fn(*args, **kwargs)
        finally:
            elapsed = time.perf_counter() - start
            print(f"{fn.__name__} took {elapsed:.4f}s")

    return wrapper


@timed
def add(x: int, y: int) -> int:
    return x + y


# Callers still get full checking for `(x: int, y: int) -> int`!
result = add(2, 3)
```

Now here is `Concatenate` (used when a decorator supplies the first argument, such as a `db_session: str`):

```python
from collections.abc import Callable
from functools import wraps
from typing import Concatenate


def with_session[**P, R](
    fn: Callable[Concatenate[str, P], R],
) -> Callable[P, R]:
    @wraps(fn)
    def wrapper(*args: P.args, **kwargs: P.kwargs) -> R:
        session = "session_123"
        return fn(session, *args, **kwargs)

    return wrapper


@with_session
def fetch_user(session: str, user_id: int) -> str:
    return f"{session}:user:{user_id}"


# Notice `session` is already provided by the decorator; caller only passes `user_id`!
msg = fetch_user(42)
```

---

### 3.6 `TypeVarTuple` (Variadic Generics, PEP 646)

> **Deep Dive (Optional / Skim for Now):** `TypeVarTuple` is mainly needed for numerical/tensor libraries (`Array[Batch, Height, Width]`) or variadic tuple/pipeline helpers. Skim this for awareness.

**Everyday Analogy: `*args` for Types**
Just as `*args` captures any number of positional *values*, `TypeVarTuple` (`*Ts` in PEP 695) captures any number of positional *types* inside a `tuple[...]` or generic class.

```python
# Modern PEP 695 TypeVarTuple syntax: `*Ts`
def prepend[Head, *Ts](head: Head, rest: tuple[*Ts]) -> tuple[Head, *Ts]:
    return (head, *rest)


# Inferred as tuple[str, int, bool]!
row = prepend("id", (42, True))
```

*(In legacy Python < 3.12, you wrote `Ts = TypeVarTuple("Ts")` and `tuple[Head, *Ts]` or `Unpack[Ts]`.)*

---

### 3.7 Variance: Covariant, Contravariant, and Invariant

> **Deep Dive (Optional / Skim for Now):** Variance explains why `list[Dog]` is **not** a `list[Animal]`, even though `Dog` is an `Animal`. With PEP 695 (`class Box[T]:`), Python type checkers **infer variance automatically**, so you rarely need to configure it manually—but understanding it prevents confusing mypy/pyright errors!

**Everyday Analogy: Producers vs. Consumers vs. Read-Write Boxes**
Suppose `Dog` is a subclass of `Animal`. Can you pass a `Box[Dog]` where a `Box[Animal]` is expected?

1. **Covariant (Read-Only / Producer):** *"If I only **take items out** of the box (`Sequence[T]`, `Iterator[T]`), expecting an `Animal` and getting a `Dog` is completely safe!"* → `Sequence[Dog]` **is** a subtype of `Sequence[Animal]`.
2. **Contravariant (Write-Only / Consumer):** *"If I only **put items into** a handler (`Callable[[T], None]`), a handler that accepts **any** `Animal` can safely accept a `Dog`—so `Handler[Animal]` works where `Handler[Dog]` is expected!"* → The direction flips!
3. **Invariant (Read & Write):** *"If you can **both read and write** (`list[T]`, `dict[K, V]`), it must match **exactly**."* Why? If `list[Dog]` were treated as `list[Animal]`, someone could `.append(Cat())` into your `list[Dog]`!

```mermaid
flowchart LR
    Sub["Dog is a subtype of Animal"] --> Cov["Covariant (Read-only, e.g. Sequence[T]): Sequence[Dog] is assignable to Sequence[Animal]"]
    Sub --> Contra["Contravariant (Write-only, e.g. Callable[[T], None]): Handler[Animal] is assignable to Handler[Dog]"]
    Sub --> Inv["Invariant (Read/Write, e.g. list[T]): list[Dog] != list[Animal]"]
```

```python
from collections.abc import Callable, Sequence


class Animal:
    pass


class Dog(Animal):
    def bark(self) -> None:
        print("Woof!")


def inspect_animals(animals: Sequence[Animal]) -> None:
    print(len(animals))


def mutate_animals(animals: list[Animal]) -> None:
    animals.append(Animal())


dogs: list[Dog] = [Dog()]
inspect_animals(dogs)  # OK! Sequence is covariant (read-only)
# mutate_animals(dogs) # Type error! list is invariant (read/write)


def run_dog_handler(fn: Callable[[Dog], None]) -> None:
    fn(Dog())


def handle_any_animal(a: Animal) -> None:
    print(a)


run_dog_handler(handle_any_animal)  # OK! Callable argument is contravariant
```

With **PEP 695** (`class ReadOnlyBox[T]:`), type checkers automatically infer `T` as covariant, contravariant, or invariant based on how `T` is used in methods. (In legacy `TypeVar("T", covariant=True)`, you had to declare it by hand.)

---

### 3.8 Default Type Parameters (PEP 696, Python 3.13+)

**Everyday Analogy: Sensible Defaults for Type Arguments**
Just like function parameters can have default values (`port: int = 5432`), **PEP 696 (Python 3.13+)** lets type parameters have defaults (`[T = str]`). Callers who care can specify `Response[User]`; callers who don't can just write `Response` and get `Response[dict[str, object]]` automatically!

```python
from dataclasses import dataclass


@dataclass
class ApiResponse[PayloadT = dict[str, object]]:
    status: int
    data: PayloadT


# Uses the default type parameter: PayloadT = dict[str, object]
raw_resp: ApiResponse = ApiResponse(status=200, data={"ok": True})

# Overrides the default type parameter: PayloadT = list[str]
names_resp: ApiResponse[list[str]] = ApiResponse(status=200, data=["ada", "grace"])
```

---

### 3.9 Generic Protocols

You can combine `Protocol` (Chapter 3) with `[T]` to define **generic structural interfaces**—one of the cleanest patterns in Python architecture (e.g., `Repository[T]`, `Serializer[T]`).

```python
from typing import Protocol


class Repository[T](Protocol):
    def get(self, item_id: str) -> T | None: ...
    def save(self, item: T) -> None: ...


class User:
    def __init__(self, id: str, email: str) -> None:
        self.id = id
        self.email = email


class InMemoryUserRepo:
    def __init__(self) -> None:
        self._data: dict[str, User] = {}

    def get(self, item_id: str) -> User | None:
        return self._data.get(item_id)

    def save(self, item: User) -> None:
        self._data[item.id] = item


def load_or_fail[T](repo: Repository[T], item_id: str) -> T:
    item = repo.get(item_id)
    if item is None:
        raise LookupError(f"Missing {item_id}")
    return item


repo = InMemoryUserRepo()
repo.save(User("u1", "ada@example.com"))
user = load_or_fail(repo, "u1")  # Inferred as User!
```

---

### 3.10 Generic Type Aliases

Using PEP 695 `type` statements (Python 3.12+), you can create **generic type aliases** that are lazily evaluated and clean to read:

```python
type Result[T, E = Exception] = tuple[T, None] | tuple[None, E]
type JsonDict[V = object] = dict[str, V]


def parse_port(raw: str) -> Result[int, str]:
    if raw.isdigit():
        return (int(raw), None)
    return (None, f"Invalid port: {raw!r}")
```

---

### 3.11 Inference Pitfalls

Type checkers are smart, but three common patterns trip up generic inference:

1. **Empty container literals (`[]`, `{}`):**
   If you write `items = []`, the type checker doesn't know what `T` is until you annotate `items: list[str] = []`.
2. **Invariant `list[Sub]` passed to `list[Base]`:**
   As we saw in Section 3.7, `list[Dog]` cannot be passed to `list[Animal]`. *Fix:* Accept `Sequence[Animal]` or `Iterable[Animal]` for read-only parameters.
3. **Unconstrained `T` inferred too broadly (`object` or `Any`):**
   If you write `def merge[T](a: list[T], b: list[T]) -> list[T]: ...` and call `merge([1], ["a"])`, some checkers infer `T = object` or `T = int | str`. Be explicit or use a bound if you didn't intend mixed types.

---

### 3.12 Typing Common Decorator Patterns

In real backends, you will mostly write three kinds of decorators:

1. **Transparent decorator** (preserves exact signature): use `def dec[**P, R](fn: Callable[P, R]) -> Callable[P, R]`.
2. **Decorator with arguments** (factory `@retry(attempts=3)`):
   The factory returns a decorator!
3. **Decorator that transforms the return type** (e.g., `@to_json` turning `-> R` into `-> str`, or `@async_wrap` turning `-> R` into `-> Awaitable[R]`): keep `**P` and change `R`!

```python
from collections.abc import Callable
from functools import wraps
from typing import Protocol


class RetryDecorator(Protocol):
    def __call__[**P, R](self, fn: Callable[P, R]) -> Callable[P, R]: ...


def retry(attempts: int = 3) -> RetryDecorator:
    def decorator[**P, R](fn: Callable[P, R]) -> Callable[P, R]:
        @wraps(fn)
        def wrapper(*args: P.args, **kwargs: P.kwargs) -> R:
            last_err: Exception | None = None
            for _ in range(attempts):
                try:
                    return fn(*args, **kwargs)
                except Exception as exc:
                    last_err = exc
            assert last_err is not None
            raise last_err

        return wrapper

    return decorator


@retry(attempts=2)
def call_api(endpoint: str) -> dict[str, str]:
    return {"endpoint": endpoint}
```

---

## 4. Deep Dive: Real-World Backend Pattern (Generic Result & Paginated Service)

Putting **PEP 695 generics**, **default type parameters (PEP 696)**, **generic protocols**, and **`ParamSpec`** together:

```python
from collections.abc import Callable
from dataclasses import dataclass
from functools import wraps
from typing import Protocol


@dataclass(frozen=True)
class Paginated[T, MetaT = dict[str, int]]:
    items: list[T]
    meta: MetaT


class ReadRepo[T](Protocol):
    def list_all(self) -> list[T]: ...


def audit[**P, R](fn: Callable[P, R]) -> Callable[P, R]:
    @wraps(fn)
    def wrapper(*args: P.args, **kwargs: P.kwargs) -> R:
        print(f"[AUDIT] calling {fn.__name__}")
        return fn(*args, **kwargs)

    return wrapper


@audit
def fetch_page[T](repo: ReadRepo[T], limit: int = 20) -> Paginated[T]:
    items = repo.list_all()[:limit]
    return Paginated(items=items, meta={"count": len(items), "limit": limit})
```

---

## 5. Common Pitfalls & Best Practices

1. **Pitfall: Using `list[Base]` for read-only function parameters.**
   - *Fix:* Use `Sequence[Base]` or `Iterable[Base]` so callers can pass `list[Sub]`.
2. **Pitfall: Typing decorators with `Callable[..., Any]`.**
   - *Fix:* Use `**P` (`ParamSpec`) and `R` so callers keep full argument and return type checking.
3. **Pitfall: Mixing up bounds `[T: Base]` and constraints `[T: (A, B)]`.**
   - *Fix:* Prefer bounds (`[T: Base]`) whenever you want any subtype or `Protocol` match.
4. **Best Practice: Prefer PEP 695 (`def f[T]`, `class Box[T]`, `type Alias[T]`) on Python 3.12+.**
   - It eliminates boilerplate `TypeVar` declarations and automatically handles variance.

---

## 6. Quick Reference

| Feature | Modern PEP 695 / 696 Syntax | Purpose |
| :--- | :--- | :--- |
| Generic function | `def f[T](x: T) -> T:` | Preserve input-to-output type |
| Generic class | `class Box[T]:` | Parameterized container/service |
| Upper bound | `def f[T: Base](x: T) -> T:` | `T` must be `Base` or subtype |
| Type constraints | `def f[T: (int, str)](x: T) -> T:` | `T` must be `int` or `str` |
| `ParamSpec` | `def dec[**P, R](fn: Callable[P, R]) -> Callable[P, R]:` | Preserve decorator parameters |
| `Concatenate` | `Callable[Concatenate[Ctx, P], R]` | Add/remove leading parameter |
| `TypeVarTuple` | `def f[*Ts](xs: tuple[*Ts]) -> ...:` | Variadic tuple/shape types |
| Default type param | `class Resp[T = dict[str, object]]:` | Optional type argument (3.13+, PEP 696) |
| Generic alias | `type Pair[T] = tuple[T, T]` | Reusable parameterized alias |

---

## 7. Exercises

1. **Generic `chunked` Helper:** Write `def chunked[T](items: Sequence[T], size: int) -> list[list[T]]:` using PEP 695 syntax. Verify that `chunked([1, 2, 3, 4], 2)` is inferred as `list[list[int]]`.
2. **Variance Fix:** Write a function `total_bytes(buffers: list[bytes | bytearray]) -> int`—then notice why passing `list[bytes]` fails! Fix the parameter type using `Sequence` so `list[bytes]` works cleanly.
3. **Decorator with `ParamSpec`:** Write a `@catch_and_default(default)` decorator factory using `[**P, R]` that catches `ValueError` and returns `default: R` while preserving `P`.
4. **Default Type Parameter (Python 3.13+):** Create `class CacheEntry[V = str]:` holding `value: V` and `ttl_seconds: int`, and instantiate both `CacheEntry` (defaulting to `str`) and `CacheEntry[int]`.

---

## 8. Mastery Checkpoint

Before moving on to Chapter 5, make sure you can answer **yes** to every item:

- [ ] Can I explain why generics exist instead of `Any` or `object`?
- [ ] Can I write generic functions, classes, protocols, and type aliases using PEP 695 (`[T]`) syntax?
- [ ] Do I know the difference between an upper bound (`[T: Base]`) and type constraints (`[T: (A, B)]`)?
- [ ] Can I type a decorator (and a decorator factory) using `**P` (`ParamSpec`) and `Concatenate`?
- [ ] Can I explain covariance, contravariance, and invariance—and why `list[Dog]` is not a `list[Animal]`?
- [ ] Do I know what `TypeVarTuple` (`*Ts`) and PEP 696 default type parameters (`[T = ...]`) are for?

---

> **Next:** [Chapter 5: Advanced Typing →](./ch05-advanced-typing.md)
