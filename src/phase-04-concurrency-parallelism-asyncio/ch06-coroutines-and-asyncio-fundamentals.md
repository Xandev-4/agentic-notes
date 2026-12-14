# Chapter 6: Coroutines and `asyncio` Fundamentals

> **Navigation:** [← Chapter 5: Executors and `concurrent.futures`](./ch05-executors-and-concurrent-futures.md) | [Phase 4 Home](./README.md) | [Chapter 7: The `asyncio` Event Loop Internals →](./ch07-the-asyncio-event-loop-internals.md)

---

## 1. Introduction

Threads let you wait on multiple I/O operations at once, but each OS thread carries memory overhead (typically megabytes of stack space) and forces the OS to preemptively switch between threads. If your backend needs to handle **10,000 concurrent HTTP requests, WebSockets, or LLM API streams**, spawning 10,000 OS threads is slow and wasteful.

Python's answer is **`asyncio`**: single-threaded, cooperative concurrency powered by **coroutines** and an **event loop**. Instead of hiring 10,000 workers, you have **one** ultra-fast coordinator who switches tasks only at explicit `await` points—the exact moments a task is waiting on the network or a timer.

In this chapter, you will learn:
- What coroutines are (coroutine functions vs. coroutine objects) and how `async def` and `await` work.
- The three awaitable types: coroutines, `Task`s, and `Future`s.
- How `asyncio.run()`, `asyncio.create_task()`, `asyncio.gather()`, and `asyncio.TaskGroup` run tasks concurrently.
- Why `await a(); await b()` is sequential, why `time.sleep()` freezes the entire event loop, and what "coroutine was never awaited" means.
- How to write `async for`, `async with`, async comprehensions, and async generators.
- The function-colouring problem, mixing sync and async code, debug mode (`PYTHONASYNCIODEBUG` / `-X dev`), and **structured concurrency**.

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **Execution models** ([Chapter 1](./ch01-execution-models.md)) — the difference between concurrency (overlapping waits) and parallelism (simultaneous CPU execution).
- **Iterators and generators** (Phase 3, [Chapter 1](../phase-03-advanced-python/ch01-iterables-and-iterators.md) & [Chapter 2](../phase-03-advanced-python/ch02-generators.md)) — `yield`, `StopIteration`, and functions that pause and resume.
- **Executors & `asyncio.to_thread`** ([Chapter 5](./ch05-executors-and-concurrent-futures.md)) — offloading blocking sync work to a thread pool.

---

## 3. Simple Point-by-Point Explanations

### 3.1 What Is a Coroutine? Coroutine Functions vs. Coroutine Objects

**Everyday Analogy:** Think of a **cooking recipe** versus **an active cooking session**.
- Writing `async def make_pasta(): ...` writes the **recipe** (a **coroutine function**). Nothing is boiling yet.
- Calling `coro = make_pasta()` prints out a **personal checklist** (a **coroutine object**) ready to be cooked, *still without turning on the stove*.
- Handing that checklist to the kitchen (`await coro` or `asyncio.run(coro)`) actually **cooks** the pasta, pausing whenever the recipe says "wait 8 minutes for water to boil" (`await`).

**Technical Definition (Python 3.13 / 3.14):**
- A **coroutine function** is defined with `async def`. Inspecting it with `inspect.iscoroutinefunction(fn)` returns `True`.
- Calling a coroutine function **does not execute its body**. Instead, it returns a **coroutine object** (`inspect.iscoroutine(obj)` is `True`).
- A coroutine object only runs when driven by an event loop (via `await`, `asyncio.create_task()`, or `asyncio.run()`).

```python
import asyncio
import inspect

async def greet(name: str) -> str:
    return f"Hello, {name}!"

print(inspect.iscoroutinefunction(greet))  # True

coro = greet("Ada")  # Does NOT run greet() yet!
print(inspect.iscoroutine(coro))           # True

result = asyncio.run(coro)                 # Now it runs
print(result)                              # Hello, Ada!
```

---

### 3.2 `async def` and `await`

**Everyday Analogy:** Imagine a **chess grandmaster playing 20 amateurs at once** (simultaneous exhibition).
The grandmaster does *not* stand at Board #1 staring into space for 3 minutes while Amateur #1 thinks. Instead:
1. The grandmaster makes a move on Board #1.
2. Amateur #1 starts thinking (**I/O wait**).
3. The grandmaster says *"I'll wait here (`await`)"* and immediately walks to Board #2, makes a move, then Board #3, and so on.
4. Whenever an amateur finishes thinking and raises their hand, the grandmaster comes back to that board.

**One person (one thread)** finishes 20 games in the time of ~1 game, because they never sit idle waiting for someone else!

**Technical Definition (Python 3.13 / 3.14):**
- `async def` marks a function as asynchronous so it can pause and resume.
- `await expr` pauses the *current* coroutine until `expr` finishes, **yielding control back to the event loop** so other tasks can run on the same thread in the meantime.
- You can only use `await` inside an `async def` function (or top-level REPL with `python -m asyncio`).

---

### 3.3 Awaitables: Coroutines, `Task`s, and `Future`s

An object is **awaitable** if it can be used in an `await` expression (technically, it implements `__await__()` or is a `collections.abc.Awaitable`). There are three main awaitable types in `asyncio`:

1. **Coroutine objects:** Returned by calling `async def` functions. Lazily wait until awaited; awaiting a coroutine directly runs it *within the current task* (sequentially).
2. **`asyncio.Task`:** A wrapper around a coroutine that **schedules it on the event loop immediately** so it can run concurrently alongside other tasks. Created via `asyncio.create_task(coro)` or `TaskGroup.create_task(coro)`.
3. **`asyncio.Future`:** A low-level promise-like object representing an eventual result (similar in concept to `concurrent.futures.Future`, but single-threaded and awaitable). Application code rarely creates `asyncio.Future` directly—library internals and `loop.run_in_executor()` return them.

---

### 3.4 `asyncio.run`

**Everyday Analogy:** `asyncio.run(main())` is the **venue manager** who unlocks the chess hall, sets up the clock, lets the grandmaster play until the main tournament finishes, tidies up any leftover boards, and locks the doors on the way out.

**Technical Definition (Python 3.13 / 3.14):**
`asyncio.run(coro, *, debug=None, loop_factory=None)`:
1. Creates a brand-new event loop (using `loop_factory` if provided).
2. Runs `coro` until it completes and returns its result (or raises its exception).
3. Cancels any remaining tasks, shuts down async generators (`aclose`), and shuts down the default thread executor.
4. Closes the event loop.

**Rule of thumb:** Call `asyncio.run()` **once** at the top-level entry point of your program (e.g., inside `if __name__ == "__main__":`). Never call `asyncio.run()` from inside an already-running `async def` function—that raises `RuntimeError: asyncio.run() cannot be called from a running event loop`.

---

### 3.5 Tasks and `asyncio.create_task`

**Everyday Analogy:** Simply writing `await make_coffee(); await toast_bread()` means you stand watching the coffee machine until it's done *before* you even put bread in the toaster. Wrapping them in **`asyncio.create_task(...)`** is like pressing **Start** on both appliances right now, and then collecting both results.

**Technical Definition (Python 3.13 / 3.14):**
`task = asyncio.create_task(coro, *, name=None, context=None)` schedules `coro` to run on the current event loop on the next tick.

```python
import asyncio

async def fetch(name: str, delay: float) -> str:
    await asyncio.sleep(delay)
    return f"{name} done"

async def main() -> None:
    # Both tasks are scheduled immediately!
    t1 = asyncio.create_task(fetch("users", 0.3), name="fetch-users")
    t2 = asyncio.create_task(fetch("orders", 0.3), name="fetch-orders")

    res1 = await t1
    res2 = await t2
    print(res1, "|", res2)

asyncio.run(main())  # Takes ~0.3s total, not 0.6s!
```

> **Important GC Gotcha:** The event loop only keeps a *weak* reference to tasks! If you write `asyncio.create_task(bg_job())` without saving the returned `Task` object in a variable or set, Python's garbage collector can destroy it mid-flight. Always keep a strong reference (or use `TaskGroup`).

---

### 3.6 Sequential vs. Concurrent Awaiting

A very common beginner mistake is thinking `async`/`await` automatically makes lines run in parallel. It does **not**—`await` means *"pause right here until this finishes."*

```mermaid
sequenceDiagram
    participant M as "main()"
    participant L as "Event Loop"

    Note over M,L: "Sequential: await fetch(A); await fetch(B) -> 0.6s"
    M->>L: "await fetch(A) (0.3s)"
    L-->>M: "A done"
    M->>L: "await fetch(B) (0.3s)"
    L-->>M: "B done"

    Note over M,L: "Concurrent: TaskGroup / gather -> 0.3s"
    M->>L: "schedule fetch(A) & fetch(B) together"
    L-->>M: "both A and B finish at ~0.3s"
```

Compare the two in code:
```python
# Sequential (~0.6s):
a = await fetch("A", 0.3)
b = await fetch("B", 0.3)

# Concurrent (~0.3s):
a, b = await asyncio.gather(fetch("A", 0.3), fetch("B", 0.3))
```

---

### 3.7 `asyncio.gather` vs. `TaskGroup`

**Everyday Analogy:**
- **`asyncio.gather`** is like sending 3 kids to buy groceries and saying *"Bring me all 3 bags."* If Kid #2 drops the eggs and runs home crying, Kids #1 and #3 might still be wandering around the store unsupervised.
- **`asyncio.TaskGroup`** *(Python 3.11+)* is a **field-trip chaperone**: all kids stay inside the `async with` group. If Kid #2 has an emergency, the chaperone immediately calls Kids #1 and #3 back (cancels sibling tasks), waits for everyone to return safely, and reports *all* errors together in an `ExceptionGroup`.

**Technical Comparison (Python 3.13 / 3.14):**

| Feature | `asyncio.gather(*aws, return_exceptions=False)` | `async with asyncio.TaskGroup() as tg:` *(3.11+)* |
| :--- | :--- | :--- |
| **On first exception** | Raises the 1st exception immediately, **leaving sibling tasks running as orphans** | Automatically **cancels all sibling tasks**, awaits their cleanup, then raises `ExceptionGroup` |
| **Multiple exceptions** | Only raises the first (unless `return_exceptions=True`) | Preserves all failures inside an `ExceptionGroup` (`except* ValueError:`) |
| **Dynamic task spawning** | Fixed list passed upfront | Call `tg.create_task(...)` dynamically inside the block |
| **Lifetime guarantee** | None if cancelled/errored early | **Guaranteed** all tasks are finished before `async with` exits |

```python
import asyncio

async def work(item: int) -> int:
    await asyncio.sleep(0.1)
    if item == 2:
        raise ValueError(f"Bad item: {item}")
    return item * 10

async def main() -> None:
    try:
        async with asyncio.TaskGroup() as tg:
            t1 = tg.create_task(work(1))
            t2 = tg.create_task(work(2))
            t3 = tg.create_task(work(3))
        print(t1.result(), t2.result(), t3.result())
    except* ValueError as eg:
        print("Caught errors from TaskGroup:", eg.exceptions)

asyncio.run(main())
```

**Recommendation for Python 3.11+ / 3.13 / 3.14:** Prefer `TaskGroup` over `asyncio.gather` for new code unless you specifically want `gather(..., return_exceptions=True)` to collect partial successes without cancelling siblings.

---

### 3.8 `asyncio.sleep` vs. `time.sleep` (The Blocking Trap)

**Everyday Analogy:** Remember our chess grandmaster?
- `await asyncio.sleep(2)` is the grandmaster saying *"I'll set a 2-second timer on this board and go play the other 19 boards."*
- `time.sleep(2)` is the grandmaster **sitting down on a chair and taking a 2-second nap**. *All 20 boards freeze.*

**Technical Definition (Python 3.13 / 3.14):**
`time.sleep()`, `requests.get()`, `open().read()`, and synchronous database drivers **block the OS thread**. Because `asyncio` runs all tasks on that single thread, any blocking call freezes the entire event loop—no timers fire, no sockets are read, and no other tasks make progress.

Always use async equivalents (`await asyncio.sleep(...)`, `httpx.AsyncClient`, `asyncpg`)—or offload unavoidable sync calls with `await asyncio.to_thread(...)`.

---

### 3.9 Forgetting to `await` (The Never-Awaited Warning)

If you call an `async def` function and forget `await`:
```python
async def save_record() -> None:
    print("Saved!")

async def main() -> None:
    save_record()  # BUG: forgot 'await'!
```
Python prints:
```text
RuntimeWarning: coroutine 'save_record' was never awaited
```
And `"Saved!"` is **never printed** because the coroutine object was created and immediately garbage-collected without ever running. If you assigned `res = save_record()`, `res` is a coroutine object, not the return value!

---

### 3.10 Async Iterators and `async for`

**Everyday Analogy:** A normal `for line in file:` reads from a local book where the next page is always ready instantly. An **`async for chunk in stream:`** is like reading a live chat transcript—between each message, you may have to `await` for the next packet to arrive over the network.

**Technical Definition (Python 3.13 / 3.14):**
- An **async iterable** implements `__aiter__(self)` returning an **async iterator**.
- An **async iterator** implements `__aiter__(self)` and `async def __anext__(self)` (which returns the next item or raises `StopAsyncIteration`).
- `async for item in obj:` awaits `__anext__()` on each iteration.

```python
import asyncio

class Countdown:
    def __init__(self, start: int) -> None:
        self.current = start

    def __aiter__(self):
        return self

    async def __anext__(self) -> int:
        if self.current <= 0:
            raise StopAsyncIteration
        await asyncio.sleep(0.05)
        val = self.current
        self.current -= 1
        return val

async def main() -> None:
    async for n in Countdown(3):
        print(n)

asyncio.run(main())
```

---

### 3.11 Async Context Managers and `async with`

When opening or closing a resource requires network I/O (like connecting to PostgreSQL, starting an `aiohttp`/`httpx.AsyncClient` session, or acquiring an `asyncio.Lock`), `__enter__` and `__exit__` can't `await`.

Instead, an **async context manager** implements `async def __aenter__(self)` and `async def __aexit__(self, exc_type, exc, tb)` (or uses `@contextlib.asynccontextmanager`):

```python
import asyncio
from contextlib import asynccontextmanager

@asynccontextmanager
async def db_connection(dsn: str):
    print(f"Connecting to {dsn}...")
    await asyncio.sleep(0.05)
    conn = {"dsn": dsn, "connected": True}
    try:
        yield conn
    finally:
        await asyncio.sleep(0.05)
        print("Closed connection.")

async def main() -> None:
    async with db_connection("postgres://localhost/app") as conn:
        print("Using:", conn)

asyncio.run(main())
```

---

### 3.12 Async Comprehensions

Python supports `async for` and `await` inside list, set, and dict comprehensions (inside an `async def` function):

```python
# Consuming an async iterator into a list:
items = [n async for n in Countdown(3)]

# Awaiting inside a comprehension (NOTE: runs SEQUENTIALLY, not concurrently!):
results = [await fetch(url, 0.1) for url in ["a", "b", "c"]]
```
> **Watch out:** `[await fetch(u) for u in urls]` awaits each item one-by-one! If you want them to run *concurrently*, use `await asyncio.gather(*(fetch(u) for u in urls))` or a `TaskGroup`.

---

### 3.13 Async Generators

Just as a regular generator uses `yield` inside `def`, an **async generator** uses `yield` inside `async def`—giving you both `await` and `yield` without writing `__aiter__`/`__anext__` classes by hand:

```python
import asyncio
from contextlib import aclosing

async def token_stream(prompt: str):
    for word in f"Response to {prompt}".split():
        await asyncio.sleep(0.05)
        yield word

async def main() -> None:
    # aclosing() guarantees cleanup if you break early!
    async with aclosing(token_stream("hello")) as stream:
        async for token in stream:
            print(token, end=" ", flush=True)

asyncio.run(main())
```

---

### 3.14 The Function-Colouring Problem

**Everyday Analogy:** Imagine two kinds of functions: **Red** (`async def`) and **Blue** (`def`).
- Blue functions can call Blue functions freely.
- Red functions can call Red functions (with `await`) and Blue functions (as long as they don't block).
- **Blue functions CANNOT directly `await` Red functions!**

If you convert one deep helper function `get_user()` from `def` to `async def`, its caller must become `async def` to `await` it, and *that* caller's caller must become `async def` too—spreading "redness" all the way up the call stack.

**How to handle it cleanly:**
1. Keep pure business logic and CPU-only transformations **Blue (`def`)**—they are easier to test and reuse everywhere.
2. Keep I/O boundaries **Red (`async def`)** at the edges (HTTP handlers, DB clients, API calls).
3. Use `asyncio.run()` at the top entry point and `asyncio.to_thread()` when Red must call blocking Blue code.

---

### 3.15 Debug Mode (`PYTHONASYNCIODEBUG`, `-X dev`)

`asyncio` has a built-in debug mode you can enable in three ways:
- Environment variable: `PYTHONASYNCIODEBUG=1 python app.py`
- Python development mode flag: `python -X dev app.py`
- Code flag: `asyncio.run(main(), debug=True)`

**What Debug Mode catches for you:**
1. **Unawaited coroutines** with the *exact file and line number* where the coroutine was created.
2. **Slow callbacks / blocking calls:** logs a warning whenever any coroutine step or callback holds the event loop for longer than **100ms** (`Executing <Task ...> took 0.502 seconds`)—instantly catching accidental `time.sleep()` or `requests.get()` calls!
3. **Wrong-thread access:** raises an error if non-thread-safe `asyncio` APIs are called from another thread.

---

### 3.16 Mixing Sync and Async Code

| Direction | How to Bridge Safely | What NOT to Do |
| :--- | :--- | :--- |
| **Sync entry → Async** | `asyncio.run(main())` at top level | Don't call `asyncio.run()` inside an already-running loop |
| **Async → Blocking Sync I/O** | `await asyncio.to_thread(blocking_fn, *args)` | Don't call `time.sleep()` or `requests.get()` directly in `async def` |
| **Async → Heavy CPU Sync** | `await loop.run_in_executor(process_pool, cpu_fn, *args)` | Don't run heavy CPU loops directly on the event loop |
| **Background Thread → Running Loop** | `asyncio.run_coroutine_threadsafe(coro, loop)` | Don't call `loop.create_task()` from another thread |

- **`asyncio.run_coroutine_threadsafe(coro, loop)`:** Safely schedules `coro` onto a running event loop from another OS thread and returns a thread-safe `concurrent.futures.Future`, so the calling thread can wait on the result with `future.result(timeout=...)`.

---

### 3.17 Structured Concurrency Introduction

**Everyday Analogy:** Old-school concurrency (`create_task` without tracking, or `gather` when one task fails) is like launching fireworks—once lit, tasks fly off on their own, and if the parent function exits or crashes, orphaned tasks keep running in the background leaking connections or hiding errors.

**Structured concurrency** brings the same discipline to concurrent tasks that `if`/`for`/`with` brought to control flow:
1. **Scoped lifetimes:** Every child task is born inside a parent scope (`async with asyncio.TaskGroup() as tg:`) and **cannot outlive that scope**.
2. **Top-down cancellation:** Cancelling the parent scope cancels all remaining children.
3. **Bottom-up error propagation:** If any child fails, siblings are cancelled, the group waits for clean teardown, and errors surface cleanly via `ExceptionGroup`.

```mermaid
flowchart TD
    Parent["Parent Coroutine enters async with TaskGroup()"] --> T1["Child Task 1 (running)"]
    Parent --> T2["Child Task 2 (raises ValueError)"]
    Parent --> T3["Child Task 3 (running)"]
    T2 -->|"1. error triggers group abort"| Cancel["TaskGroup cancels T1 and T3"]
    Cancel --> Wait["TaskGroup awaits T1, T2, T3 cleanup"]
    Wait --> Exit["Exits async with and raises ExceptionGroup"]
```

---

## 4. Real-World Backend Example: Concurrent LLM / API Fan-Out with `TaskGroup`

Here is a clean backend service pattern that fetches a user profile, recent orders, and an async stream of recommendations concurrently using `TaskGroup`, while safely offloading a legacy synchronous audit logger via `asyncio.to_thread`.

```python
import asyncio
import time
from dataclasses import dataclass

@dataclass
class DashboardData:
    user: dict
    orders: list[str]
    recommendations: list[str]

async def fetch_user(user_id: int) -> dict:
    await asyncio.sleep(0.15)
    return {"id": user_id, "tier": "pro"}

async def fetch_orders(user_id: int) -> list[str]:
    await asyncio.sleep(0.20)
    return [f"order-{user_id}-A", f"order-{user_id}-B"]

async def stream_recommendations(user_id: int):
    for rec in ["item-1", "item-2", "item-3"]:
        await asyncio.sleep(0.05)
        yield f"{rec}-for-{user_id}"

def sync_write_audit_log(user_id: int) -> None:
    time.sleep(0.05)  # Simulates blocking disk/legacy SDK write

async def collect_recs(user_id: int) -> list[str]:
    return [item async for item in stream_recommendations(user_id)]

async def build_dashboard(user_id: int) -> DashboardData:
    async with asyncio.TaskGroup() as tg:
        user_task = tg.create_task(fetch_user(user_id))
        orders_task = tg.create_task(fetch_orders(user_id))
        recs_task = tg.create_task(collect_recs(user_id))
        tg.create_task(asyncio.to_thread(sync_write_audit_log, user_id))

    return DashboardData(
        user=user_task.result(),
        orders=orders_task.result(),
        recommendations=recs_task.result(),
    )

if __name__ == "__main__":
    start = time.perf_counter()
    data = asyncio.run(build_dashboard(42))
    elapsed = time.perf_counter() - start
    print(f"Built dashboard in {elapsed:.2f}s:", data)
```

---

## 5. Common Pitfalls & Anti-Patterns

1. **Calling `time.sleep()` or `requests.get()` inside `async def`:** Freezes the entire event loop. Use `asyncio.sleep()` / `httpx.AsyncClient` or `asyncio.to_thread()`.
2. **Awaiting sequentially in a loop or comprehension:** `[await fetch(u) for u in urls]` runs one at a time. Use `TaskGroup` or `gather` for concurrency.
3. **Forgetting `await`:** Produces `RuntimeWarning: coroutine '...' was never awaited` and skips execution.
4. **Fire-and-forget `asyncio.create_task(coro)` without storing a reference:** Python's garbage collector may destroy the running task prematurely.
5. **Calling `asyncio.run()` inside an async function:** Raises `RuntimeError: asyncio.run() cannot be called from a running event loop`.
6. **Using `gather` without handling sibling cleanup on error:** Prefer `asyncio.TaskGroup` so failures automatically cancel sibling tasks.

---

## 6. Quick Cheat Sheet

| Concept / Tool | What It Does | Key Gotcha |
| :--- | :--- | :--- |
| `async def` / `await` | Defines & pauses a coroutine | Calling `async def` returns a coroutine object; it doesn't run until awaited |
| `asyncio.run(main())` | Starts event loop, runs `main()`, closes loop | Call once at top level; never inside a running loop |
| `asyncio.create_task(coro)` | Schedules `coro` concurrently on loop | Keep a strong reference to the `Task` |
| `asyncio.TaskGroup()` *(3.11+)* | Structured concurrency scope | Auto-cancels siblings on error; raises `ExceptionGroup` |
| `asyncio.gather(*aws)` | Runs awaitables concurrently | Doesn't auto-cancel siblings if one raises |
| `asyncio.sleep(s)` | Non-blocking pause | Never use `time.sleep(s)` in `async def` |
| `async for` / `async with` | Async iteration & context management | Uses `__aiter__`/`__anext__` and `__aenter__`/`__aexit__` |
| `asyncio.to_thread(fn)` | Offloads blocking sync I/O to thread pool | Copies `contextvars` automatically |
| `PYTHONASYNCIODEBUG=1` / `-X dev` | Enables `asyncio` debug mode | Warns on >100ms blocking callbacks & unawaited coroutines |

---

## 7. Practice Exercises

1. **Sequential vs. Concurrent Timing:** Write two async functions that each `await asyncio.sleep(0.5)` and return a value. Measure total runtime with `time.perf_counter()` when awaiting them sequentially vs. inside `asyncio.TaskGroup()`.
2. **Spot the Blocking Bug:** Intentionally replace `asyncio.sleep(0.5)` with `time.sleep(0.5)` inside one of two concurrent tasks, run with `python -X dev`, and observe both the doubled total runtime and the slow-callback warning.
3. **Async Generator Pipeline:** Write an `async def` generator that yields numbers `1..5` with a `0.05s` `asyncio.sleep` between items, and consume it using `async for` and an async list comprehension.
4. **`TaskGroup` Error Handling:** Launch 3 tasks in a `TaskGroup` where Task #2 raises `ValueError` after `0.1s` and Task #3 sleeps for `1.0s`. Catch the `ExceptionGroup` with `except* ValueError:` and verify Task #3 was cancelled instead of waiting the full `1.0s`.

---

## 8. Mastery Checkpoint

Before moving on to Chapter 7, make sure you can answer **yes** to every item:

- [ ] Can I explain the difference between a **coroutine function** and a **coroutine object**?
- [ ] Can I explain `asyncio`'s single-threaded concurrency using the chess grandmaster analogy?
- [ ] Do I know the three awaitable types (coroutines, `Task`s, `Future`s)?
- [ ] Can I avoid sequential `await` traps and use `create_task`, `gather`, and `TaskGroup` appropriately?
- [ ] Do I know why `time.sleep()` breaks `asyncio` and how to use `asyncio.to_thread()` or `PYTHONASYNCIODEBUG=1` to fix/catch it?
- [ ] Can I write `async for`, `async with`, async comprehensions, and async generators?
- [ ] Do I understand the function-colouring problem and the core guarantees of structured concurrency?

---

> **Next:** [Chapter 7: The `asyncio` Event Loop Internals →](./ch07-the-asyncio-event-loop-internals.md)
