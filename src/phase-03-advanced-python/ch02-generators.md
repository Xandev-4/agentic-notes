# Chapter 2: Generators

> **Navigation:** [← Chapter 1: Iterables and Iterators](./ch01-iterables-and-iterators.md) | [Phase 3 Home](./README.md) | [Chapter 3: Comprehensions, Unpacking and Pythonic Idioms →](./ch03-comprehensions-unpacking-and-idioms.md)

---

## 1. Introduction

In [Chapter 1](./ch01-iterables-and-iterators.md), you saw that writing a custom iterator class requires boilerplate: a class, `__init__`, `__iter__`, `__next__`, manual state attributes, and `raise StopIteration`.

**Generators** let you write the exact same lazy, stateful iterator using a plain Python function and a single keyword: `yield`. Instead of computing every result upfront and returning a giant list, a generator produces one value at a time, **pauses** right where it is, and **resumes** from that exact line when the caller asks for the next value.

Beyond simple lazy loops, generators are one of Python's deepest building blocks:
- They power **streaming data pipelines** that process gigabytes in kilobytes of RAM.
- They support **two-way communication** (`send()`, `throw()`, `close()`, `yield from`).
- They were the **historical foundation** for `async`/`await` coroutines in Python, and their async cousins (`async def ... yield`) power modern LLM token streaming and FastAPI streaming responses.

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **Iterables and iterators** ([Chapter 1](./ch01-iterables-and-iterators.md)) — `__iter__`, `__next__`, `StopIteration`, and lazy iteration.
- **Stack frames and execution internals** (Phase 2, [Chapter 6](../phase-02-objects-data-model-internals/ch06-python-execution-internals.md)) — how Python executes a function inside a frame object.
- **Type hints basics** (Phase 1) — `list[int]`, `str | None`.

---

## 3. Simple Point-by-Point Explanations

### 3.1 What Is a Generator?

**Everyday Analogy:** A normal function is like a **chef who cooks an entire 10-course banquet**, puts all 10 plates on the table at once (`return`), and goes home. A **generator** is like a **sushi chef at a counter**: they make *one* piece, hand it to you (`yield`), pause while you eat it, and only make the next piece when you ask for it.

**Technical Definition (Python 3.13 / 3.14):**
A **generator** is a special kind of iterator created either by:
1. Calling a **generator function** (any function containing `yield`), or
2. Evaluating a **generator expression** (`(x * 2 for x in items)`).

Every generator object automatically implements `__iter__()` (returning `self`) and `__next__()`, so `isinstance(gen, collections.abc.Iterator)` is always `True`.

---

### 3.2 Generator Functions and `yield`

**Everyday Analogy:** `return` is **hanging up the phone**—the call is over and everything on the desk is cleared away. `yield` is **putting the caller on hold**—you hand over one answer, keep all your notes on the desk, and wait for them to come back on the line.

**Technical Definition (Python 3.13 / 3.14):**
When a `def` body contains the `yield` keyword anywhere inside it, Python compiles it as a generator function (`CO_GENERATOR` flag on `__code__`). Calling a generator function **does not run its body yet**—it immediately returns a `generator` object.

```python
def countdown(n: int):
    print("Starting countdown!")
    while n > 0:
        yield n
        n -= 1
    print("Liftoff!")


gen = countdown(3)   # Nothing printed yet! Body has NOT started.
print(next(gen))     # Prints "Starting countdown!", then returns 3
print(next(gen))     # Resumes after yield, n=2 -> returns 2
print(next(gen))     # Resumes after yield, n=1 -> returns 1
# next(gen)          # Prints "Liftoff!", then raises StopIteration
```

---

### 3.3 Suspension and Resumption; Frame State Preserved

**Everyday Analogy:** Think of `yield` like a **video game save-state / pause button**. When you hit pause, the game freezes your exact character position, health bar, score, and level on the heap. When you hit play (`next()`), you pick up on the exact next instruction as if no time passed.

**Technical Definition (Python 3.13 / 3.14):**
Normally, when a Python function returns, its stack frame (local variables, instruction pointer `f_lasti`, evaluation stack) is destroyed. For a generator, Python keeps its **frame object (`gi_frame`) alive on the heap** between `yield`s:
- `gen.gi_frame.f_locals` holds the current local variables.
- `gen.gi_frame.f_lasti` (or `gi_suspended`) tracks the exact bytecode instruction where it paused.
- When `next(gen)` is called, the frame is pushed back onto the call stack and resumes at the instruction right after `yield`.

```mermaid
sequenceDiagram
    participant Caller
    participant Gen as "Generator Frame (on Heap)"
    Caller->>Gen: "gen = countdown(3)"
    Note over Gen: "Frame created, paused at line 1"
    Caller->>Gen: "next(gen)"
    Gen-->>Caller: "yield 3 (frame suspended, n=3 saved)"
    Caller->>Gen: "next(gen)"
    Gen-->>Caller: "resume n-=1 -> yield 2 (n=2 saved)"
    Caller->>Gen: "next(gen)"
    Gen-->>Caller: "resume n-=1 -> yield 1 (n=1 saved)"
    Caller->>Gen: "next(gen)"
    Gen-->>Caller: "Exit function -> raise StopIteration"
```

---

### 3.4 Generator Expressions

**Everyday Analogy:** A list comprehension `[x * x for x in range(10)]` is like **printing all 10 photos before looking at any of them**. A generator expression `(x * x for x in range(10))` is like **a digital photo frame that loads the next photo only when you swipe**.

**Technical Definition (Python 3.13 / 3.14):**
A **generator expression** uses parentheses `(...)` instead of square brackets `[...]`. It creates a lazy generator object in $O(1)$ memory. When passed as the *sole* argument to a function like `sum()`, `any()`, `all()`, or `max()`, you can omit the extra parentheses:

```python
# Extra parentheses omitted inside sum()
total_squares = sum(x * x for x in range(1_000_000))

# Standalone generator expression
evens = (x for x in range(10) if x % 2 == 0)
print(list(evens))  # [0, 2, 4, 6, 8]
```

> **Note:** Like all generators, a generator expression is **single-use** and exhausts after one pass.

---

### 3.5 Two-Way Communication with `send()`

**Everyday Analogy:** `next(gen)` is a **one-way radio**: you say "next!" and the generator reports back. `gen.send(value)` is a **two-way walkie-talkie**: you hand the generator a new message *at the exact `yield` where it paused*, and it hands you back its next `yield`ed value.

**Technical Definition (Python 3.13 / 3.14):**
`yield` is actually an **expression**, not just a statement!
- `next(gen)` is equivalent to `gen.send(None)`.
- When `gen.send(val)` is called, `val` becomes the result of the `yield` expression inside the generator, and execution continues until the next `yield`.
- **Priming Rule:** A newly created generator is paused at the very start of its body (not at a `yield` yet), so you **must** advance it to the first `yield` with `next(gen)` or `gen.send(None)` before sending a non-`None` value—otherwise Python raises `TypeError: can't send non-None value to a just-started generator`.

```python
def running_average():
    total = 0.0
    count = 0
    avg = None
    while True:
        value = yield avg   # Sends avg out, receives value in!
        total += value
        count += 1
        avg = total / count


tracker = running_average()
next(tracker)               # Prime the generator (runs up to first yield)
print(tracker.send(10))     # 10.0
print(tracker.send(20))     # 15.0
print(tracker.send(30))     # 20.0
```

---

### 3.6 Delegation with `yield from`

**Everyday Analogy:** Imagine a **receptionist** (`outer_gen`) who hands the phone directly to a **specialist** (`inner_gen`). While the specialist is on the line, callers talk straight to the specialist (`next`, `send`, `throw`) without the receptionist manually relaying every single word.

**Technical Definition (Python 3.13 / 3.14):**
`yield from sub_iterable` delegates iteration (and `send()` / `throw()` / `close()` forwarding!) directly to `sub_iterable`, and evaluates to `sub_iterable`'s `return` value when it finishes.

```python
def flatten(nested):
    for item in nested:
        if isinstance(item, list):
            yield from flatten(item)   # Recursive delegation!
        else:
            yield item


print(list(flatten([1, [2, [3, 4]], 5])))  # [1, 2, 3, 4, 5]
```

Compare `yield from sub` vs `for x in sub: yield x`:
- `yield from` is faster and **forwards `.send()` and `.throw()`** straight into the sub-generator, which a manual `for` loop cannot do.

---

### 3.7 `throw()`, `close()`, and `GeneratorExit`

**Everyday Analogy:** Think of **tapping a paused worker on the shoulder**—either to hand them an emergency alert they can handle (`throw()`) or to tell them *"pack up and cancel the job"* (`close()`, which raises `GeneratorExit` so they can put away their tools).

> **Deep Dive (Optional / Skim for Now):** You rarely call `.throw()` or `.close()` directly in everyday code—`with` blocks and async frameworks use them under the hood for cleanup.

Generators have two lifecycle control methods besides `next()` and `send()`:

1. **`gen.throw(exc)`:** Injects an exception **at the exact `yield` line where the generator is paused**. If the generator catches it inside a `try/except`, it can recover and `yield` another value; otherwise, the exception propagates back to the caller.
2. **`gen.close()`:** Injects `GeneratorExit` (which inherits from `BaseException`, **not** `Exception`!) at the paused `yield`, allowing `finally:` blocks or `with` statements inside the generator to clean up resources (like closing files or DB connections).
   - **Rule:** When a generator catches `GeneratorExit` (or runs a `finally:` block during `close()`), it **must not `yield` another value**—doing so raises `RuntimeError: generator ignored GeneratorExit`.

```python
def stream_file(path):
    f = open(path, "r", encoding="utf-8")
    try:
        for line in f:
            yield line
    finally:
        f.close()
        print("File closed cleanly!")


gen = stream_file("notes.txt")
print(next(gen))
gen.close()   # Triggers GeneratorExit -> runs finally -> prints "File closed cleanly!"
```

---

### 3.8 Return Values from Generators

**Everyday Analogy:** A generator handing out items via `yield` is like a **cashier scanning groceries one by one**, and `return summary` at the end is **handing you the final receipt** when the conveyor belt stops.

**Technical Definition (Python 3.13 / 3.14):**
A generator can include `return value`. Returning does **not** yield `value` in a `for` loop; instead, Python raises `StopIteration(value)` where `exc.value == value`. You can capture that return value in two ways:
1. Catching `StopIteration as e` and reading `e.value`.
2. Using `result = yield from sub_gen()` inside a delegating generator!

```python
def accumulate_until_done():
    total = 0
    # ':=' (walrus operator) assigns the sent value to x and checks it in one expression
    while (x := (yield)) is not None:
        total += x
    return total


def driver():
    final_sum = yield from accumulate_until_done()
    print(f"Captured return value: {final_sum}")


g = accumulate_until_done()
next(g)       # Prime the generator to the first yield
g.send(10)    # Sends 10; g.send(None) later ends the loop and raises StopIteration(10)
```

---

### 3.9 Infinite Sequences

Because generators compute values lazily on demand, representing an **infinite sequence** takes constant memory:

```python
def fibonacci():
    a, b = 0, 1
    while True:
        yield a
        a, b = b, a + b


from itertools import islice
print(list(islice(fibonacci(), 8)))  # [0, 1, 1, 2, 3, 5, 8, 13]
```

Never pass an infinite generator to `list()` or `sum()` without bounding it first (e.g., via `islice` or an early `break`).

---

### 3.10 Lazy Pipelines

**Everyday Analogy:** A **factory assembly line**: Station 1 reads a raw item, hands it immediately to Station 2 to clean, which hands it to Station 3 to package. Only *one* item is on each station at a time—you never pile up 1,000,000 raw items on the floor before starting Station 2.

**Technical Definition (Python 3.13 / 3.14):**
Chaining generators together creates a **pull-based lazy pipeline**. Pulling one item at the sink (`for` loop) pulls one item through every upstream stage:

```mermaid
flowchart LR
    A["read_lines(file)"] --> B["strip_and_filter(lines)"]
    B --> C["parse_json(clean_lines)"]
    C --> D["Consumer: for record in ..."]
```

```python
import json


def read_lines(lines):
    for line in lines:
        yield line


def non_empty(lines):
    for line in lines:
        s = line.strip()
        if s:
            yield s


def parse_json(lines):
    for line in lines:
        yield json.loads(line)


raw = [' {"id": 1} \n', "\n", ' {"id": 2}\n']
pipeline = parse_json(non_empty(read_lines(raw)))
print(list(pipeline))  # [{'id': 1}, {'id': 2}]
```

---

### 3.11 Memory Efficiency

Compare building a list of 1,000,000 items versus a generator:

```python
import sys

list_comp = [x * 2 for x in range(1_000_000)]
gen_exp = (x * 2 for x in range(1_000_000))

print(sys.getsizeof(list_comp))  # ~8,448,728 bytes (~8.4 MB)
print(sys.getsizeof(gen_exp))    # ~200 bytes (constant O(1)!)
```

A list allocates space for every pointer upfront, whereas a generator only stores its single suspended frame.

---

### 3.12 Generators as State Machines

**Everyday Analogy:** A **traffic light** remembers whether it is currently `"RED"`, `"GREEN"`, or `"YELLOW"`, and transitions cleanly to the next state on each tick—without you having to store `self.state = ...` in a class.

```python
def traffic_light():
    while True:
        cmd = yield "GREEN"
        if cmd == "emergency":
            yield "RED"
            continue
        yield "YELLOW"
        yield "RED"


light = traffic_light()
print(next(light))             # GREEN
print(light.send("normal"))    # YELLOW
print(next(light))             # RED
print(next(light))             # GREEN
print(light.send("emergency")) # RED (jumped straight to RED!)
```

> **Note:** `"emergency"` is checked right after `"GREEN"` in this loop, so sending `"emergency"` while paused at `"GREEN"` jumps straight to `"RED"`.

---

### 3.13 Generators as the Historical Basis of Coroutines

**Deep Dive (Optional / Skim for Now):**
Before Python 3.5 introduced `async def` and `await`, Python built cooperative multitasking on top of generators!
- **PEP 342 (Python 2.5):** Added `.send()`, `.throw()`, and `.close()`, turning generators into **coroutines** that could pause and receive values from an event loop scheduler.
- **PEP 380 (Python 3.3):** Added `yield from`, allowing coroutines to call sub-coroutines cleanly.
- **PEP 492 (Python 3.5):** Introduced native `async def` and `await` so coroutines had their own distinct type (`Coroutine`) instead of overloading generator `yield` for both iteration and async I/O.

Understanding `yield` suspension and `yield from` delegation means you already understand the exact mechanics of how `await` suspends an async task!

---

### 3.14 Async Generators Introduction

> **Note:** *Full `async` / `await` coverage is in Phase 4 — skim this as a preview.*

**Everyday Analogy:** A regular generator is a **sushi chef** handing you pieces one by one; an **async generator** is a **sushi chef who waits for fresh fish deliveries from a boat (`await`) between pieces (`yield`)** without blocking the rest of the kitchen.

**Technical Definition (Python 3.13 / 3.14):**
An `async def` function that contains `yield` is an **async generator** (`collections.abc.AsyncGenerator`). It cannot be used with `for`; it must be consumed with `async for` inside an `async def` function:

```python
import asyncio


async def stream_tokens(tokens: list[str]):
    for token in tokens:
        await asyncio.sleep(0.05)  # Non-blocking wait (e.g., network/LLM)
        yield token


async def main():
    async for tok in stream_tokens(["Hello", " ", "world", "!"]):
        print(tok, end="", flush=True)


asyncio.run(main())
```

---

### 3.15 Typing Generators

In Python 3.9+, import `Generator` and `AsyncGenerator` from `collections.abc` (no need for `typing.Generator`):

| Type Hint | Meaning | When to Use |
| :--- | :--- | :--- |
| `Generator[YieldType, SendType, ReturnType]` | Full 3-parameter generator type | When callers use `.send()` or capture `return` via `StopIteration.value`. |
| `Generator[int, None, None]` | Generator that only yields `int` | Standard yield-only generator. |
| `Iterator[int]` | Any iterator yielding `int` | **Preferred** return type when callers only loop over it (`for x in fn():`). |
| `AsyncGenerator[YieldType, SendType]` | Async generator (2 params—no `ReturnType`, since `return val` is illegal in async generators) | Streaming async endpoints / LLM token streams. |

```python
from collections.abc import AsyncGenerator, Generator, Iterator


def squares(n: int) -> Iterator[int]:
    for i in range(n):
        yield i * i


def accumulator() -> Generator[float, float, str]:
    total = 0.0
    while True:
        val = yield total
        if val < 0:
            return "stopped"
        total += val


async def token_stream() -> AsyncGenerator[str, None]:
    yield "hi"
```

---

## 4. Real-World Backend & AI Example: Streaming Chunked Responses

In LLM backends (like FastAPI `StreamingResponse`) or ETL pipelines, generators keep Time-To-First-Byte (TTFB) near zero and memory flat:

```python
from collections.abc import Iterator


def chunk_text(text: str, max_chars: int = 200) -> Iterator[str]:
    """Yield text in bounded chunks without slicing the whole list upfront."""
    for start in range(0, len(text), max_chars):
        yield text[start : start + max_chars]
```

---

## 5. Common Pitfalls & Anti-Patterns

1. **Forgetting to prime before `.send(val)`:** Calling `gen.send(42)` on a fresh generator raises `TypeError`. Call `next(gen)` first.
2. **Expecting a `return` value in a `for` loop:** `for x in gen():` only sees `yield`ed values; `return "done"` is hidden inside `StopIteration("done")`.
3. **Catching `Exception` around `yield` and missing `GeneratorExit`:** `GeneratorExit` inherits from `BaseException`, not `Exception`—which is good! Never catch `BaseException` and `yield` inside it.
4. **Creating a generator but never iterating over it:** Calling `my_gen()` does *not* execute the function body! If you put side effects (like DB writes) in a generator and forget to loop over it, nothing happens.
5. **Reusing an exhausted generator:** Generators cannot be rewound. Call the generator function again to get a fresh one.

---

## 6. Under the Hood: Generator Inspection Attributes

Every generator object exposes live state attributes you can inspect in a debugger:
- `gen.gi_frame`: The suspended frame object (`None` once exhausted or closed).
- `gen.gi_running`: `True` while currently executing inside `next()`/`send()`, `False` while paused.
- `gen.gi_suspended`: `True` if paused at a `yield` (Python 3.11+).
- `inspect.getgeneratorstate(gen)`: Returns `'GEN_CREATED'`, `'GEN_RUNNING'`, `'GEN_SUSPENDED'`, or `'GEN_CLOSED'`.

---

## 7. Quick Cheat Sheet

| Feature | Syntax / Method | Key Rule |
| :--- | :--- | :--- |
| **Generator function** | `def f(): yield x` | Calling `f()` returns a generator without running the body. |
| **Generator expression** | `(x for x in seq)` | Lazy, $O(1)$ memory, single-use. |
| **Send value in** | `val = yield out` + `g.send(x)` | Must prime with `next(g)` before sending non-`None`. |
| **Delegate** | `res = yield from sub()` | Forwards `next`/`send`/`throw`/`close` and captures `return`. |
| **Inject error / close** | `g.throw(Err)` / `g.close()` | `close()` raises `GeneratorExit` (`BaseException`); cannot `yield` after it. |
| **Return value** | `return final_val` | Raises `StopIteration(final_val)` when exhausted. |
| **Async generator** | `async def f(): ... yield x` | Consumed with `async for`; cannot `return value`. |
| **Type hints** | `Iterator[Y]` / `Generator[Y, S, R]` | Prefer `Iterator[Y]` unless `.send()` or `return` is used. |

---

## 8. Practice Exercises

1. **Inspect Generator States:** Write a simple generator `two_steps()` with two `yield`s. Print `inspect.getgeneratorstate(g)` before the first `next()`, after the first `next()`, and after exhaustion.
2. **Moving-Average Coroutine:** Write a generator `moving_avg(window_size)` using `collections.deque(maxlen=window_size)` and `val = yield current_avg` so callers can `.send()` numbers and get back the rolling average.
3. **Recursive `yield from`:** Write a generator `walk_dict(d)` that yields all `(key_path, value)` pairs from an arbitrarily nested dictionary using `yield from`.
4. **3-Stage Lazy Pipeline:** Build a pipeline of three generator functions: `generate_orders(n)` -> `filter_large(orders, min_total)` -> `format_receipt(orders)`, and verify with `sys.getsizeof` that the pipeline object stays tiny.

---

## 9. Mastery Checkpoint

Before moving on to Chapter 3, make sure you can answer **yes** to every item:

- [ ] Can I explain how `yield` suspends a function's stack frame on the heap and resumes it later?
- [ ] Do I know when to use a generator expression `(x for x in ...)` vs. a list comprehension `[x for x in ...]`?
- [ ] Can I use `send()` (including priming with `next()`) and explain what `yield from` delegates?
- [ ] Do I understand how `throw()`, `close()`, `GeneratorExit`, and `return` values work in generators?
- [ ] Can I build a multi-stage lazy pipeline and explain why it uses $O(1)$ memory?
- [ ] Do I know how `async def` + `yield` works and how to type generators using `collections.abc`?

---

> **Next:** [Chapter 3: Comprehensions, Unpacking and Pythonic Idioms →](./ch03-comprehensions-unpacking-and-idioms.md)
