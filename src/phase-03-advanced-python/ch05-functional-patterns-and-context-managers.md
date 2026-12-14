# Chapter 5: Functional Patterns and Context Managers

> **Navigation:** [← Chapter 4: Modules, Packages and the Import System](./ch04-modules-packages-and-import-system.md) | [Phase 3 Home](./README.md) | [Chapter 6: Metaclasses, Descriptors and Metaprogramming →](./ch06-metaclasses-descriptors-and-metaprogramming.md)

---

## 1. Introduction

Python is a **multi-paradigm** language: you can write procedural scripts, object-oriented class hierarchies, or **functional** data-transformation pipelines—often inside the same project. Understanding functional patterns gives you a cleaner way to transform data without hidden bugs from shared mutable state.

At the same time, real-world Python programs do not live in a pure mathematical bubble—they open files, hold database connections, acquire thread locks, and talk to networks. Whenever you open something, you must guarantee it gets closed, *even if an exception crashes your code halfway through*. That is the job of **context managers** and the `with` statement.

In this chapter, you will learn:
- How to write predictable, bug-resistant code using **pure functions**, **immutability**, `functools`, `operator`, function composition, currying, memoization, and callable objects.
- When *not* to force functional style in Python (and why Python favors comprehensions and generators over heavy functional chains).
- How the **`with` statement** and the context-manager protocol (`__enter__` / `__exit__`) guarantee safe resource cleanup, and how `contextlib` (`@contextmanager`, `ExitStack`, `suppress`, `closing`, `redirect_stdout`) plus `async with` make resource management effortless.

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **Functions, closures, and decorators** (Phase 2, Chapter 7) — `def`, `*args`, `**kwargs`, closures, and decorator syntax (`@my_decorator`).
- **The Python Data Model** (Phase 2, Chapter 3) — dunder methods like `__call__` and `__eq__`/`__lt__`.
- **Iterables and Generators** ([Chapter 1](./ch01-iterables-and-iterators.md) & [Chapter 2](./ch02-generators.md)) — lazy evaluation, `yield`, and generator expressions.
- **Comprehensions** ([Chapter 3](./ch03-comprehensions-unpacking-and-idioms.md)) — list/set/dict comprehensions as Python's idiomatic alternative to `map`/`filter`.

---

## 3. Simple Point-by-Point Explanations

### 3.1 Pure Functions

**Everyday Analogy:** Think of a **pocket calculator**. If you type `2 + 3`, it always displays `5`. It does not change the temperature in the room, it does not remember what you typed yesterday, and it does not secretly send a message over Wi-Fi. Same input, same output, zero side effects.

**Technical Definition (Python 3.13 / 3.14):** A **pure function** obeys two strict rules:
1. **Deterministic:** Given the exact same arguments, it always returns the exact same result (it does not depend on global variables, system time, random numbers, or file contents).
2. **No side effects:** It does not mutate its input arguments, modify global state, print to stdout, write to disk, or make network calls.

```python
# IMPURE: mutates the input list AND reads a global variable
tax_rate = 0.08

def add_tax_impure(prices: list[float]) -> list[float]:
    for i in range(len(prices)):
        prices[i] *= (1 + tax_rate)  # side effect + external dependency!
    return prices

# PURE: depends only on arguments, returns a new list without mutating inputs
def add_tax_pure(prices: tuple[float, ...], rate: float) -> tuple[float, ...]:
    return tuple(p * (1 + rate) for p in prices)
```

Pure functions are trivial to unit test (no mocking needed), safe to run concurrently across threads, and safe to cache/memoize.

---

### 3.2 Immutability: `tuple`, `frozenset`, and Frozen `dataclass`

**Everyday Analogy:** Writing on a **stone tablet** instead of a whiteboard. Once carved, nobody can accidentally erase or scribble over your data while you are reading it. If you need an updated version, you carve a new tablet.

**Technical Definition (Python 3.13 / 3.14):** Python's core immutable containers and record types prevent accidental in-place mutation and are **hashable** (so they can serve as dictionary keys or set elements, provided their contents are also hashable):

| Type | What It Is | How to "Update" It |
| :--- | :--- | :--- |
| `tuple` | Immutable ordered sequence. | Slice/concatenate or unpack: `(*t, new_item)` |
| `frozenset` | Immutable unordered collection of unique hashable items. | Set operations return new frozensets: `fs | {"new"}` |
| `@dataclass(frozen=True)` | Immutable structured record; attempting `obj.x = 1` raises `FrozenInstanceError` (a subclass of `AttributeError`). | `dataclasses.replace(obj, field=new_val)` |

```python
from dataclasses import dataclass, replace

@dataclass(frozen=True, slots=True)
class Point:
    x: float
    y: float

p1 = Point(1.0, 2.0)
# p1.x = 5.0  # FrozenInstanceError: cannot assign to field 'x'
p2 = replace(p1, x=5.0)  # Point(x=5.0, y=2.0)

tags = frozenset({"python", "backend"})
more_tags = tags | {"async"}  # original `tags` is untouched
```

*(Note: `slots=True` saves memory by disabling per-instance `__dict__`.)*

> **Note:** A `tuple` is *shallowly* immutable—if a tuple contains a `list` (`([1, 2], 3)`), the tuple cannot swap out the list for another object, but the list *itself* can still be mutated (`t[0].append(99)`). True immutability requires immutable elements all the way down.

---

### 3.3 `map`, `filter`, and `functools.reduce`

**Everyday Analogy:** Picture a **factory conveyor belt**:
- **`map`** puts every item through a stamping machine (transforms each item 1-to-1).
- **`filter`** runs items past an inspector who removes defective ones (keeps only items matching a condition).
- **`reduce`** feeds all items into a compactor, combining them two at a time into a single final block (like summing a list into one total).

**Technical Definition (Python 3.13 / 3.14):**
- `map(func, *iterables)` returns a **lazy iterator** yielding `func(item)` for each item.
- `filter(predicate, iterable)` returns a **lazy iterator** yielding items where `predicate(item)` is truthy (if `predicate` is `None`, it filters out falsy items).
- `functools.reduce(func, iterable[, initial])` eagerly folds an iterable from left to right using a two-argument function `func(accumulator, item)` and returns a single value.

```python
from functools import reduce

nums = [1, 2, 3, 4, 5]

# Lazy iterators — nothing runs until consumed by list(), sum(), or a for loop
doubled = list(map(lambda x: x * 2, nums))        # [2, 4, 6, 8, 10]
evens = list(filter(lambda x: x % 2 == 0, nums))  # [2, 4]

# Eager fold: ((((1 * 2) * 3) * 4) * 5) = 120
product = reduce(lambda acc, x: acc * x, nums, 1)
```

> **Pythonic Tip:** In idiomatic Python, `[x * 2 for x in nums if x % 2 == 0]` is almost always preferred over `list(map(..., filter(...)))`, and `sum(nums)` / `math.prod(nums)` are clearer and faster than `reduce`.

---

### 3.4 `functools` Power Tools (`partial`, `lru_cache`, `cache`, `singledispatch`, `wraps`, `total_ordering`)

**Everyday Analogy:** `functools` is your **function workshop**: it has clamps to lock in knobs (`partial`), a sticky-note pad to remember previous answers (`cache` / `lru_cache`), a smart receptionist who routes visitors by badge type (`singledispatch`), a label-preserver for gift-wrapped functions (`wraps`), and an auto-completer for comparison operators (`total_ordering`).

**Technical Definition (Python 3.13 / 3.14):**

1. **`functools.partial(func, /, *args, **keywords)`:** Freezes some positional or keyword arguments of `func` and returns a new callable expecting only the remaining arguments.

```python
from functools import partial

base2 = partial(int, base=2)
print(base2("1010"))  # 10
```

2. **`functools.lru_cache(maxsize=128, typed=False)` & `functools.cache`:** Memoization decorators that cache return values keyed by arguments (arguments must be **hashable**).
   - `@cache` (added in Python 3.9) is an unbounded cache—equivalent to `@lru_cache(maxsize=None)`, and slightly faster because it skips eviction bookkeeping.
   - `@lru_cache(maxsize=128)` keeps at most 128 recent entries, evicting the **Least Recently Used** entry when full. Both expose `.cache_info()` and `.cache_clear()`.

3. **`functools.singledispatch`:** Turns a function into a **generic function** that dispatches to different implementations based on the **type of the first argument** (single-argument polymorphism without modifying existing classes).

```python
from functools import singledispatch

@singledispatch
def serialize(value) -> str:
    return str(value)

@serialize.register(list)
def _(value: list) -> str:
    return "[" + ", ".join(serialize(v) for v in value) + "]"

@serialize.register(dict)
def _(value: dict) -> str:
    return "{" + ", ".join(f"{k}: {serialize(v)}" for k, v in value.items()) + "}"
```

   *(For methods inside a class, use `@functools.singledispatchmethod`.)*

4. **`functools.wraps(wrapped)`:** A decorator used inside custom decorators on the inner `wrapper` function. It copies `__name__`, `__doc__`, `__qualname__`, `__annotations__`, `__module__`, and sets `__wrapped__ = wrapped` so introspection (`help()`, `inspect.signature()`, pytest) sees the original function instead of `"wrapper"`.

5. **`functools.total_ordering`:** Class decorator that fills in all missing rich comparison methods (`__lt__`, `__le__`, `__gt__`, `__ge__`) as long as the class defines `__eq__` and **at least one** ordering method (e.g., `__lt__`). *(Slightly slower than hand-writing all four, but great for rapid prototyping.)*

---

### 3.5 Function Composition and Pipelines

**Everyday Analogy:** An **assembly line** or **Unix shell pipe** (`cat log.txt | grep ERROR | wc -l`). Raw material enters one end, passes through small, single-purpose stations in order, and exits at the other end transformed.

**Technical Definition (Python 3.13 / 3.14):** Python has no built-in composition operator (`f . g`), because nested calls `f(g(h(x)))` read inside-out. You can build a clean `pipe()` or `compose()` helper:
- **`pipe(value, f1, f2, f3)`** applies functions **left-to-right**: `f3(f2(f1(value)))`.
- **`compose(f3, f2, f1)`** applies functions **right-to-left** (matching math notation $(f_3 \circ f_2 \circ f_1)(x)$).

```python
from functools import reduce
from typing import Any, Callable

def pipe(value: Any, *funcs: Callable[[Any], Any]) -> Any:
    return reduce(lambda acc, fn: fn(acc), funcs, value)

clean = pipe(
    "  Hello, World!  ",
    str.strip,
    str.lower,
    lambda s: s.replace("world", "python"),
)
# 'hello, python!'
```

---

### 3.6 Currying and Partial Application

**Everyday Analogy:** Ordering a custom coffee in stages:
- **Partial application** is pre-filling half an order form ("always make it Oat Milk") so next time you only fill in the size and flavor.
- **Currying** is turning a 3-question form into 3 separate 1-question booths: Booth 1 asks size and hands you a ticket to Booth 2, Booth 2 asks milk and hands you a ticket to Booth 3, Booth 3 asks syrup and gives you the coffee.

**Technical Definition (Python 3.13 / 3.14):**
- **Partial application:** Fixing $k$ arguments of an $n$-argument function to produce an $(n - k)$-argument function (`functools.partial`).
- **Currying:** Transforming a multi-argument function $f(a, b, c)$ into a chain of single-argument functions $f(a)(b)(c)$.

```python
# Curried function: each call takes ONE argument and returns the next function
def make_multiplier(factor: int):
    def multiply(number: int) -> int:
        return factor * number
    return multiply

double = make_multiplier(2)
print(double(7))               # 14
print(make_multiplier(3)(7))   # 21
```

---

### 3.7 `operator.itemgetter`, `attrgetter`, and `methodcaller`

**Everyday Analogy:** Instead of writing a custom sticky-note `lambda` every time you want to sort a shelf of boxes by their `"price"` tag or `.weight` attribute, the `operator` module gives you **pre-built C-speed grabber claws**.

**Technical Definition (Python 3.13 / 3.14):** The `operator` module exports fast C-implemented callables for Python's built-in operators and lookups:
- `operator.itemgetter(key_or_index, *more)`: Returns a callable that fetches `obj[key]` (or a tuple of values if multiple keys are given). Works on dicts, lists, and tuples.
- `operator.attrgetter(attr, *more)`: Returns a callable that fetches `obj.attr` (supports dotted paths like `"address.city"`).
- `operator.methodcaller(name, /, *args, **kwargs)`: Returns a callable that calls `obj.name(*args, **kwargs)`.

```python
from operator import itemgetter, attrgetter, methodcaller

users = [{"name": "Bob", "age": 30}, {"name": "Alice", "age": 25}]
sorted_by_age = sorted(users, key=itemgetter("age"))  # [{'name': 'Alice', ...}, ...]

words = ["  alpha ", "  beta  "]
cleaned = list(map(methodcaller("strip"), words))     # ['alpha', 'beta']
```

---

### 3.8 Memoization

**Everyday Analogy:** Doing a hard math problem on scratch paper and writing the answer on a **sticky note** on your monitor. Next time someone asks the exact same problem, you read the sticky note in 1 millisecond instead of recalculating for 10 minutes.

**Technical Definition (Python 3.13 / 3.14):** **Memoization** is an optimization technique where a pure function caches its return value keyed by its input arguments. In Python, you can either use `@functools.cache` / `@functools.lru_cache` or write a custom dictionary-backed decorator:

```python
from functools import cache

@cache
def fib(n: int) -> int:
    if n < 2:
        return n
    return fib(n - 1) + fib(n - 2)

print(fib(100))  # Instant! Without memoization, O(2^n) would hang forever.
```

> **Watch Out:** Memoization only works safely on **pure functions** with **hashable arguments** (e.g., `int`, `str`, `tuple`). Passing a `list` or `dict` raises `TypeError: unhashable type`.

---

### 3.9 Retry and Timing Wrapper Decorators

**Everyday Analogy:**
- A **timing decorator** is a **stopwatch** clicked right before a runner starts and clicked again the moment they cross the finish line.
- A **retry decorator** is a **redial button** on a phone: if the line is busy (transient network error), wait a moment and try again up to $N$ times before giving up.

**Technical Definition (Python 3.13 / 3.14):** Both are classic higher-order decorator patterns using `@functools.wraps` and `time.perf_counter()` (monotonic, high-resolution timer—never use `time.time()` for elapsed durations!). *(In the type annotations below, `ParamSpec("P")`, `TypeVar("R")`, and `TypeVar("T")` are placeholder type variables for decorators and generic functions — covered fully in Phase 5.)*

```python
import time
from functools import wraps
from typing import Callable, TypeVar, ParamSpec

P = ParamSpec("P")
R = TypeVar("R")

def timed(func: Callable[P, R]) -> Callable[P, R]:
    @wraps(func)
    def wrapper(*args: P.args, **kwargs: P.kwargs) -> R:
        start = time.perf_counter()
        try:
            return func(*args, **kwargs)
        finally:
            elapsed = time.perf_counter() - start
            print(f"{func.__name__} took {elapsed:.4f}s")
    return wrapper

def retry(max_attempts: int = 3, delay: float = 0.5, exceptions=(Exception,)):
    def decorator(func: Callable[P, R]) -> Callable[P, R]:
        @wraps(func)
        def wrapper(*args: P.args, **kwargs: P.kwargs) -> R:
            for attempt in range(1, max_attempts + 1):
                try:
                    return func(*args, **kwargs)
                except exceptions:
                    if attempt == max_attempts:
                        raise
                    time.sleep(delay * (2 ** (attempt - 1)))  # exponential backoff
            raise RuntimeError("Unreachable")
        return wrapper
    return decorator
```

---

### 3.10 Callable Objects

**Everyday Analogy:** A **vending machine** with a single big button on the front. Even though it is a full machine (an object with internal state like coin count and inventory), you can interact with it just by "pressing" it like a function: `machine()`.

**Technical Definition (Python 3.13 / 3.14):** Any class that implements `__call__(self, *args, **kwargs)` produces **callable instances**. Calling `obj(x)` translates to `type(obj).__call__(obj, x)`. Built-in `callable(obj)` returns `True` for functions, lambdas, classes, bound methods, and any instance whose class defines `__call__`.

```python
class RateLimiter:
    def __init__(self, max_calls: int) -> None:
        self.max_calls = max_calls
        self.calls = 0

    def __call__(self, action: str) -> str:
        if self.calls >= self.max_calls:
            raise RuntimeError("Rate limit exceeded")
        self.calls += 1
        return f"Executed: {action} ({self.calls}/{self.max_calls})"

limiter = RateLimiter(max_calls=2)
print(limiter("fetch"))   # Executed: fetch (1/2)
print(callable(limiter))  # True
```

Callable objects are ideal when you need a function-like interface *plus* inspectable, mutable state or helper methods (something a plain closure hides).

---

### 3.11 The `with` Statement and the Context-Manager Protocol (`__enter__`, `__exit__`)

**Everyday Analogy:** Think of a **self-locking hotel room door** (or an automatic fridge door). When you walk in (`__enter__`), you get the room key/resource. When you walk out—whether calmly at checkout or running out during a fire alarm (an exception)—the door **automatically clicks shut and locks behind you** (`__exit__`). You never have to remember to lock it manually.

**Technical Definition (Python 3.13 / 3.14):** The `with` statement manages setup and guaranteed teardown around a block of code using the **context-manager protocol**:
- `__enter__(self)`: Runs when entering the `with` block. Its return value is bound to the `as <var>` target (if present).
- `__exit__(self, exc_type, exc_val, exc_tb)`: **Always** runs when leaving the `with` block—whether the block finished normally, hit `return`/`break`, or raised an exception.
  - If no exception occurred, all three arguments are `None`.
  - If an exception occurred, `exc_type` is the exception class, `exc_val` is the exception instance, and `exc_tb` is the traceback object.

```python
class ManagedConnection:
    def __init__(self, dsn: str) -> None:
        self.dsn = dsn

    def __enter__(self) -> "ManagedConnection":
        print(f"Opening {self.dsn}")
        return self

    def __exit__(self, exc_type, exc_val, exc_tb) -> bool:
        print(f"Closing {self.dsn}")
        return False  # Do NOT suppress exceptions
```

---

### 3.12 `contextlib`: `contextmanager`, `closing`, `suppress`, `ExitStack`, `redirect_stdout`

**Everyday Analogy:** Instead of building a whole custom class with `__enter__` and `__exit__` every time, `contextlib` is a **Swiss Army knife** of ready-made context managers:
- `@contextmanager`: Write a single generator function with `yield` in the middle—code before `yield` is `__enter__`, code after `yield` (in `try...finally`) is `__exit__`.
- `closing(thing)`: Wraps any object that has a `.close()` method (like an older library socket or `urllib` response) so it closes on exit.
- `suppress(*exceptions)`: Cleanly ignores specific expected exceptions (replaces `try: ... except FileNotFoundError: pass`).
- `ExitStack`: A **coat check** for a *dynamic* number of context managers—register as many resources as you need at runtime (in a loop or conditionally), and `ExitStack` unwinds all of them in reverse (LIFO) order on exit.
- `redirect_stdout(new_target)`: Temporarily points `sys.stdout` to a buffer (like `io.StringIO`) inside the `with` block, then restores it.

```python
import io
from contextlib import contextmanager, suppress, ExitStack, redirect_stdout
from pathlib import Path

@contextmanager
def timer(label: str):
    import time
    start = time.perf_counter()
    try:
        yield  # control passes to the `with` body here
    finally:
        print(f"{label}: {time.perf_counter() - start:.4f}s")

# Suppress FileNotFoundError cleanly
with suppress(FileNotFoundError):
    Path("temp_cache.json").unlink()

# Capture stdout
buf = io.StringIO()
with redirect_stdout(buf):
    print("Captured!")
assert buf.getvalue() == "Captured!\n"

# Dynamic number of files with ExitStack
def read_all(paths: list[Path]) -> list[str]:
    with ExitStack() as stack:
        files = [stack.enter_context(p.open()) for p in paths]
        return [f.read() for f in files]
```

---

### 3.13 Exception Handling Inside `__exit__`

**Everyday Analogy:** A security guard at the exit door. When an alarm (exception) goes off inside the room, the guard sees it (`exc_type`, `exc_val`, `exc_tb`). The guard can either **silence the alarm and let the program continue** (`return True`), or **log the incident and let the alarm keep ringing** (`return False` or `return None`).

**Technical Definition (Python 3.13 / 3.14):**
- Returning a **truthy** value (`True`) from `__exit__` **suppresses** the exception—execution resumes right after the `with` block as if nothing went wrong.
- Returning **`False` or `None`** (the default if there is no `return` statement) lets the exception **propagate** normally after cleanup finishes.
- **Never** re-raise `exc_val` manually inside `__exit__` unless you want to replace it—simply return `False`/`None`.
- In `@contextmanager` generators, if the `with` body raises an exception, Python injects that exception at the `yield` line! That is why cleanup **must** be wrapped in `try: yield ... finally: cleanup()`.

---

### 3.14 Parenthesized Multi-Item `with` Statements

**Everyday Analogy:** Walking through **multiple security doors** in one smooth motion, neatly listed on separate lines so it is easy to read.

**Technical Definition (Python 3.13 / 3.14):** Since **Python 3.10**, you can group multiple context managers inside parentheses across multiple lines (instead of ugly backslashes `\` or nested `with` blocks). They are entered left-to-right and exited right-to-left (LIFO):

```python
with (
    open("input.txt", "r", encoding="utf-8") as src,
    open("output.txt", "w", encoding="utf-8") as dst,
):
    dst.write(src.read().upper())
```

---

### 3.15 Async Context Managers Preview (`async with`)

**Everyday Analogy:** Checking into a hotel where unlocking the door or locking it behind you requires waiting for a remote server (an `await`-able network call, like opening/closing an `aiohttp` session or `asyncpg` database pool).

**Technical Definition (Python 3.13 / 3.14):** Asynchronous context managers implement `__aenter__` and `__aexit__` (both `async def` coroutines) and are used with `async with` inside `async def` functions. `contextlib` provides `@asynccontextmanager` and `AsyncExitStack` as async counterparts. *(We will explore `asyncio` in depth in Phase 4.)*

```python
from contextlib import asynccontextmanager

@asynccontextmanager
async def async_session():
    print("await connect()")
    try:
        yield "session"
    finally:
        print("await close()")

# Inside an async def function:
# async with async_session() as s:
#     ...
```

---

### 3.16 Resource-Cleanup Patterns

1. **Always prefer `with` over manual `open()`/`close()`:** Even if you write `try...finally`, `with` is shorter, impossible to forget, and handles multiple resources cleanly.
2. **Use `ExitStack` for dynamic or conditional resources:** Don't open 5 files with nested `try...finally` blocks; push each `stack.enter_context(...)` as you go. If opening the 3rd file fails, `ExitStack` automatically closes the 1st and 2nd.
3. **Never rely on `__del__` (garbage collection) for closing files/sockets/locks:** `__del__` timing is unpredictable (especially with reference cycles or alternative Python runtimes). Context managers give **deterministic** cleanup.

---

### 3.17 When Not to Be Functional in Python

Python is **not** Haskell. Pushing pure functional style too far in Python causes real problems:
1. **No Tail-Call Optimization (TCO):** Python does not optimize tail recursion. Deep recursion hits `RecursionError` (default limit `1000`). Use `for`/`while` loops or `collections.deque` instead.
2. **Readability of `map`/`filter`/`reduce`:** Nested `map(lambda ..., filter(lambda ..., ...))` is harder to read than a list/generator comprehension or a clear `for` loop.
3. **Mutation for Performance:** Rebuilding a million-element dictionary or list on every step to stay "immutable" wastes memory and CPU. Mutating a local list inside a function (that nobody outside can see) is still **externally pure** and far faster.

---

## 4. How It Works Under the Hood

### 4.1 The `with` Statement Execution Lifecycle

Under the hood, Python translates a `with` block into a `try...finally`-like bytecode sequence (`BEFORE_WITH`, `WITH_EXCEPT_START`, etc. in Python 3.11–3.14). Notice how `__exit__` is guaranteed to run on **both** the normal path and the exception path:

```mermaid
flowchart TD
    A["Evaluate context expression: cm = expr"] --> B["Call cm.__enter__()"]
    B --> C["Bind return value to 'as target'"]
    C --> D["Execute body of 'with' block"]
    D -->|"Normal completion (or return/break)"| E["Call cm.__exit__(None, None, None)"]
    D -->|"Exception raised"| F["Call cm.__exit__(exc_type, exc_val, exc_tb)"]
    E --> G["Continue after 'with' block"]
    F -->|"Returns truthy (True)"| G
    F -->|"Returns falsy (False / None)"| H["Re-raise exception"]
```

### 4.2 Why `try: yield` Is Required in `@contextmanager`

> **Deep Dive (Optional / Skim for Now):**
> `@contextlib.contextmanager` wraps your generator function in `_GeneratorContextManager`.
> - `__enter__()` calls `next(self.gen)`, running code up to `yield` and returning the yielded value.
> - On normal exit, `__exit__(None, None, None)` calls `next(self.gen)` again, expecting `StopIteration`.
> - On exception, `__exit__(typ, val, tb)` calls `self.gen.throw(val)`—which injects the exception **at the `yield` line** inside your generator! If you did not wrap `yield` in `try...finally`, your cleanup code after `yield` would be skipped.

---

## 5. Step-by-Step Code Examples

### Example 1: Functional Data Pipeline with `dataclass(frozen=True)`, `partial`, and `pipe`

```python
from dataclasses import dataclass
from functools import partial, reduce
from operator import attrgetter
from typing import Callable, TypeVar

T = TypeVar("T")

@dataclass(frozen=True, slots=True)
class Order:
    id: int
    customer: str
    total: float
    paid: bool

def pipe(data: T, *steps: Callable) -> T:
    return reduce(lambda acc, fn: fn(acc), steps, data)

def min_total(threshold: float, orders: tuple[Order, ...]) -> tuple[Order, ...]:
    return tuple(o for o in orders if o.total >= threshold)

def only_paid(orders: tuple[Order, ...]) -> tuple[Order, ...]:
    return tuple(o for o in orders if o.paid)

orders = (
    Order(1, "Alice", 120.0, True),
    Order(2, "Bob", 35.0, True),
    Order(3, "Carol", 200.0, False),
    Order(4, "Dave", 90.0, True),
)

high_value_paid = pipe(
    orders,
    only_paid,
    partial(min_total, 50.0),
    lambda seq: sorted(seq, key=attrgetter("total"), reverse=True),
)

print([o.customer for o in high_value_paid])  # ['Alice', 'Dave']
```

### Example 2: Custom Context Manager for Transactional State Rollback

```python
class Transaction:
    """In-memory dict transaction: commits on success, rolls back on error."""

    def __init__(self, store: dict) -> None:
        self._store = store
        self._snapshot: dict = {}

    def __enter__(self) -> dict:
        self._snapshot = self._store.copy()
        return self._store

    def __exit__(self, exc_type, exc_val, exc_tb) -> bool:
        if exc_type is not None:
            self._store.clear()
            self._store.update(self._snapshot)
            print(f"Rolled back due to {exc_type.__name__}: {exc_val}")
        return False  # propagate exception if one occurred

db = {"balance": 100}
try:
    with Transaction(db) as tx:
        tx["balance"] -= 40
        raise ValueError("Network timeout!")
except ValueError:
    pass

print(db)  # {'balance': 100} — cleanly rolled back!
```

---

## 6. Common Beginner Mistakes

1. **Forgetting `@wraps(func)` in decorators:**
   - *Symptom:* `my_func.__name__` becomes `"wrapper"` and docstrings disappear, breaking FastAPI/Click/pytest introspection.
   - *Fix:* Always decorate the inner function with `@wraps(func)`.

2. **Passing mutable arguments to `@lru_cache` / `@cache`:**
   - *Symptom:* `TypeError: unhashable type: 'list'`.
   - *Fix:* Convert `list` to `tuple` or `dict` to `frozenset(d.items())` before calling the cached function.

3. **Returning `True` from `__exit__` by accident:**
   - *Symptom:* Real bugs and `ZeroDivisionError`s inside the `with` block silently vanish!
   - *Fix:* Only return `True` when you *intentionally* want to suppress a specific exception. Otherwise return `False` (or omit `return`).

4. **Forgetting `try...finally` around `yield` in `@contextmanager`:**
   - *Symptom:* Cleanup code after `yield` is skipped whenever an exception happens inside the `with` block.
   - *Fix:* Always write `try: yield resource` followed by `finally: cleanup(resource)`.

5. **Exhausting `map` / `filter` iterators twice:**
   - *Symptom:* `list(m)` works the first time, then returns `[]` the second time because `map` and `filter` return one-shot iterators.
   - *Fix:* Materialize into a `tuple`/`list` if you need multiple passes, or use a comprehension.

---

## 7. Real-World Usage

- **Web Frameworks & ORMs:** SQLAlchemy `with Session(engine) as session:` and `with session.begin():` use context managers to commit or roll back database transactions automatically.
- **Testing (`pytest`):** `with pytest.raises(ValueError):` is a context manager whose `__exit__` checks that the expected exception occurred and returns `True` to suppress it!
- **Caching & Dispatch:** `@functools.cache` is heavily used for config loaders (e.g., FastAPI `get_settings()`), and `@singledispatch` powers custom JSON serializers.
- **Observability:** Timing and retry decorators (`tenacity` library) wrap external API calls in production backends.

---

## 8. Quick Cheat Sheet

| Tool / Concept | Purpose | Key Detail |
| :--- | :--- | :--- |
| `tuple` / `frozenset` / `dataclass(frozen=True)` | Immutable data | Safe from accidental mutation; hashable |
| `map` / `filter` / `functools.reduce` | Transform / filter / fold | `map` & `filter` are lazy; `reduce` is eager |
| `functools.partial` | Pre-fill arguments | Returns a new callable |
| `functools.cache` / `lru_cache` | Memoization | Needs hashable args & pure function |
| `functools.singledispatch` | Type-based dispatch | Dispatches on 1st argument's type |
| `functools.wraps` | Preserve metadata | Always put on decorator's `wrapper` |
| `functools.total_ordering` | Auto-generate comparisons | Define `__eq__` + one of `__lt__`/`__le__`/`__gt__`/`__ge__` |
| `operator.itemgetter` / `attrgetter` / `methodcaller` | Fast key/attr/method access | Cleaner & faster than `lambda` for `sorted()`/`map()` |
| `__call__` | Callable objects | `obj()` invokes `type(obj).__call__(obj)` |
| `__enter__` / `__exit__` | Context-manager protocol | `__exit__` returning `True` suppresses exception |
| `@contextmanager` | Generator-based CM | Wrap `yield` in `try...finally` |
| `ExitStack` | Dynamic CM stack | Unwinds registered CMs in LIFO order |
| `suppress` / `closing` / `redirect_stdout` | Built-in `contextlib` helpers | Ignore specific errors / call `.close()` / capture stdout |
| `async with` | Async context managers | Uses `__aenter__` / `__aexit__` (`@asynccontextmanager`) |

---

## 9. Practice Exercises

1. **Pure Refactoring:** Take a function that mutates a `list[dict]` in-place to add a `"discounted_price"` key and rewrite it as a pure function returning a `tuple` of frozen `dataclass` instances.
2. **Custom `timed` + `retry` Stack:** Write a `@retry(max_attempts=3)` decorator and a `@timed` decorator, stack them on a flaky function that fails twice before succeeding, and verify `func.__name__` and `func.__doc__` are preserved.
3. **Directory-Switcher Context Manager:** Using `@contextlib.contextmanager`, write `working_directory(path: Path)` that saves `Path.cwd()`, calls `os.chdir(path)`, yields, and **always** restores the original working directory in `finally`.
4. **Dynamic File Merger with `ExitStack`:** Write a function `merge_files(sources: list[Path], dest: Path)` that opens all `sources` dynamically using `ExitStack` and writes their contents to `dest`.

---

## 10. Mastery Checkpoint

Before moving on, verify you can answer "yes" to every item:
- [ ] I can explain the two rules of a **pure function** and why immutability (`tuple`, `frozenset`, `frozen=True` dataclasses) prevents shared-state bugs.
- [ ] I know when to use `functools.partial`, `cache`/`lru_cache`, `singledispatch`, `wraps`, and `total_ordering`.
- [ ] I can use `operator.itemgetter`, `attrgetter`, and `methodcaller` instead of verbose lambdas.
- [ ] I understand how `with` calls `__enter__` and `__exit__`, and what returning `True` vs `False`/`None` from `__exit__` does to exceptions.
- [ ] I can use `contextlib` tools (`@contextmanager` with `try...finally`, `ExitStack`, `suppress`, `closing`, `redirect_stdout`) and parenthesized multi-item `with` statements.
- [ ] I know when *not* to force functional programming in Python (e.g., deep recursion without TCO, unreadable `map`/`filter` chains).

---

> **Next:** [Chapter 6: Metaclasses, Descriptors and Metaprogramming →](./ch06-metaclasses-descriptors-and-metaprogramming.md)
