# Chapter 8: Advanced Async Patterns

> **Navigation:** [← Chapter 7: The `asyncio` Event Loop Internals](./ch07-the-asyncio-event-loop-internals.md) | [Phase 4 Home](./README.md) | [Chapter 9: Choosing the Right Execution Model →](./ch09-choosing-the-right-execution-model.md)

---

## 1. Introduction

Knowing `async def` and `await` gets you started, just like knowing how to press the gas pedal lets you drive in an empty parking lot. Real-world backend systems—LLM gateways, web crawlers, data ingestion pipelines, and microservices—are busy highways. They fail in subtle ways when you omit:
- **Structured concurrency** (`TaskGroup`, `ExceptionGroup`) so background tasks never leak or fail silently.
- **Timeouts and cancellation** (`asyncio.timeout`, `CancelledError`, shielding) so slow dependencies don't pile up.
- **Flow control** (`Semaphore`, bounded `asyncio.Queue`, backpressure, rate limiters) so you don't DDoS your own database or run out of RAM.
- **Clean shutdown** (OS signal handlers, draining queues) and **solid testing** (`pytest-asyncio`, `anyio`).

This chapter gives you the production-grade async toolkit for Python 3.13/3.14.

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **`Task`s and `asyncio.gather`** ([Chapter 6](./ch06-coroutines-and-asyncio-fundamentals.md)).
- **Event loop ticks and `await` suspension** ([Chapter 7](./ch07-the-asyncio-event-loop-internals.md)).
- **Thread synchronization concepts** ([Chapter 3](./ch03-thread-synchronisation-and-thread-safe-design.md)) — `Lock`, `Semaphore`, `Event`, `Condition`, `Barrier`, and producer-consumer queues.

---

## 3. Simple Point-by-Point Explanations

### 3.1 `asyncio.TaskGroup`, `ExceptionGroup`, and Error Aggregation

**Analogy:** Imagine a **project manager** who assigns 3 subcontractors to build parts of a house. With old `asyncio.gather()`, if one subcontractor quits and walks off the site, the others might keep working unsupervised—or if you cancel, cleanup gets messy. With **`asyncio.TaskGroup`** (Python 3.11+), the manager refuses to leave the site until *all* subcontractors finish; if **any** subcontractor raises an error, the manager immediately tells the rest to stop (`cancel()`), waits for them to pack up, and hands you a single folder containing **every** error that happened (**`ExceptionGroup`**).

```python
import asyncio


async def fetch_service(name: str, fail: bool = False) -> str:
    await asyncio.sleep(0.05)
    if fail:
        raise ValueError(f"{name} failed")
    return f"{name}:ok"


async def main() -> None:
    try:
        async with asyncio.TaskGroup() as tg:
            t1 = tg.create_task(fetch_service("auth"))
            t2 = tg.create_task(fetch_service("billing", fail=True))
            t3 = tg.create_task(fetch_service("inventory", fail=True))
        print(t1.result(), t2.result(), t3.result())
    except* ValueError as eg:
        # `except*` catches matching exceptions inside an ExceptionGroup!
        for exc in eg.exceptions:
            print("Caught from group:", exc)


asyncio.run(main())
```

**Error aggregation comparison:**
- `asyncio.TaskGroup`: Cancels siblings on first failure and raises `ExceptionGroup` (handle with `except*`). Best default for structured concurrency.
- `asyncio.gather(*coros, return_exceptions=True)`: Waits for **all** tasks to finish even if some fail, returning exception objects inline in the result list—useful when partial results are acceptable and you do *not* want sibling cancellation.

---

### 3.2 `asyncio.timeout` and `asyncio.wait_for`

**Analogy:** `asyncio.wait_for(coro, timeout)` puts a **single stopwatch** on one function call. **`asyncio.timeout(seconds)`** (Python 3.11+) puts a **kitchen timer on an entire block of code**—covering multiple `await`s, loops, or cleanup steps at once.

```python
import asyncio


async def call_llm() -> str:
    await asyncio.sleep(2.0)
    return "response"


async def main() -> None:
    # 1. Block-level deadline (Python 3.11+): raises TimeoutError
    try:
        async with asyncio.timeout(0.1):
            await call_llm()
    except TimeoutError:
        print("Timed out via asyncio.timeout!")

    # 2. Absolute loop.time() deadline: asyncio.timeout_at(loop.time() + 0.1)

    # 3. Single-await wrapper (legacy/convenient for 1 call):
    try:
        await asyncio.wait_for(call_llm(), timeout=0.1)
    except TimeoutError:
        print("Timed out via wait_for!")


asyncio.run(main())
```

Note: Since Python 3.11, `asyncio.TimeoutError` is an alias for the built-in `TimeoutError`.

---

### 3.3 Cancellation: `CancelledError`, `task.cancel()`, and Shielding

**Analogy:** Calling `task.cancel("reason")` is like tapping a worker on the shoulder and saying *"wrap up and stop."* At the task's next `await`, Python injects **`asyncio.CancelledError`** (which inherits from `BaseException`, **not** `Exception`, since Python 3.8).

Sometimes a critical step—like committing a database audit log or closing a payment transaction—should **not** be interrupted mid-flight if the outer request is cancelled. **`asyncio.shield(coro)`** wraps the inner task in a protective bubble: the outer `await` still raises `CancelledError`, while the inner task keeps running to completion.

```python
import asyncio


async def critical_write() -> str:
    await asyncio.sleep(0.2)
    print("Critical write finished!")
    return "saved"


async def main() -> None:
    inner = asyncio.create_task(critical_write())
    shielded = asyncio.shield(inner)
    # If `main()` is cancelled here, `shielded` cancels, NOT `inner`.
    # Always keep a reference to `inner` so exceptions aren't lost!
    result = await shielded
    print(result)


asyncio.run(main())
```

---

### 3.4 Handling Cancellation Correctly (Never Swallow It!)

**Rule:** Never write `except asyncio.CancelledError: pass` or `except BaseException: pass`. Swallowing `CancelledError` breaks `asyncio.timeout`, `TaskGroup`, and server shutdown—the task becomes a zombie that refuses to stop.

If you need to clean up resources when cancelled, **clean up and re-raise**:

```python
import asyncio


async def worker() -> None:
    try:
        await asyncio.sleep(10)
    except asyncio.CancelledError:
        print("Cleaning up temp state before exiting...")
        raise  # ALWAYS re-raise CancelledError!
```

> **Deep Dive (Optional / Skim for Now):** `Task.uncancel()` and Cancellation Counting
>
> Internally, each `Task` tracks a cancellation count (`task.cancelling()`). When `asyncio.timeout` cancels a task, it calls `task.cancel()`, catches `CancelledError` on `__aexit__`, calls `task.uncancel()` to decrement the counter, and converts it into `TimeoutError`. If you swallow `CancelledError` without calling `uncancel()`, `TaskGroup` and `timeout` can get confused about whether the task is still being cancelled.

---

### 3.5 Retries with Exponential Backoff and Jitter (`tenacity`, `backoff`)

When an external API returns `429 Too Many Requests` or `503 Service Unavailable`, retrying immediately in a tight loop hammers the server. Instead:
- **Exponential backoff:** Double the wait time after each failure (`1s → 2s → 4s → 8s`).
- **Jitter:** Add randomness so 1,000 failed clients don't all wake up at the exact same millisecond (**thundering herd**).

```python
import asyncio
import random


async def retry_with_backoff(coro_fn, retries: int = 3, base_delay: float = 0.1):
    for attempt in range(retries + 1):
        try:
            return await coro_fn()
        except (TimeoutError, ConnectionError) as exc:
            if attempt == retries:
                raise
            delay = base_delay * (2 ** attempt)
            jitter = random.uniform(0, delay * 0.5)
            await asyncio.sleep(delay + jitter)
```

In production, libraries like **`tenacity`** (`@retry(wait=wait_random_exponential(...), stop=stop_after_attempt(4))`) and **`backoff`** handle async coroutines out of the box—and automatically avoid retrying `CancelledError`.

---

### 3.6 Concurrency Limits with `Semaphore`

**Analogy:** A **`Semaphore(N)`** is a **nightclub bouncer with a clicker** (or a **tollbooth with `N` lanes**). Only `N` tasks can be inside the `async with sem:` block at the same time; the `(N+1)`-th task waits politely at the door until someone exits.

```python
import asyncio

SEM = asyncio.Semaphore(5)  # At most 5 concurrent API calls


async def fetch_url(url: str) -> str:
    async with SEM:
        await asyncio.sleep(0.1)  # Simulated HTTP call
        return f"200 {url}"
```

Use **`asyncio.BoundedSemaphore(N)`** if you manually call `.acquire()` / `.release()` and want an error raised if `.release()` is ever called too many times.

---

### 3.7 `asyncio.Lock`, `Event`, `Condition`, and `Barrier`

| Primitive | Analogy | Use Case |
| :--- | :--- | :--- |
| `asyncio.Lock` | Bathroom key (1 holder) | Protect shared async state across `await`s |
| `asyncio.Event` | Starting pistol (stays green once set) | Broadcast *"config loaded"* or *"shutdown requested"* |
| `asyncio.Condition` | Waiting room + bell | Wait until a specific predicate becomes true |
| `asyncio.Barrier(n)` | Tour bus (waits for all `n` passengers) | Synchronize `n` tasks at a phase boundary (Python 3.11+) |

Remember: `asyncio` locks are **single-thread cooperative**—never use `threading.Lock` inside a coroutine (it blocks the whole event loop!).

---

### 3.8 `asyncio.Queue`, Producer-Consumer Pipelines, and Backpressure

**Analogy:** A **bounded `asyncio.Queue(maxsize=10)`** is a **conveyor belt with 10 slots** between a baker (producer) and 3 packers (consumers).
- If the packers are slow and all 10 slots fill up, `await queue.put(item)` **pauses the baker** automatically. That is **backpressure**—preventing memory from exploding when producers outpace consumers.

In **Python 3.13+**, `asyncio.Queue` added **`queue.shutdown()`** and **`asyncio.QueueShutDown`**, eliminating the need for sentinel `None` values in many pipelines!

```python
import asyncio


async def producer(queue: asyncio.Queue[int]) -> None:
    for i in range(10):
        await queue.put(i)  # Pauses if queue.full() -> backpressure!
    queue.shutdown()        # Python 3.13+: signals consumers no more items


async def worker(name: str, queue: asyncio.Queue[int]) -> None:
    while True:
        try:
            item = await queue.get()
        except asyncio.QueueShutDown:
            return
        try:
            await asyncio.sleep(0.05)  # Process item
            print(f"{name} processed {item}")
        finally:
            queue.task_done()


async def main() -> None:
    queue: asyncio.Queue[int] = asyncio.Queue(maxsize=4)
    async with asyncio.TaskGroup() as tg:
        tg.create_task(producer(queue))
        for w in range(3):
            tg.create_task(worker(f"W{w}", queue))


asyncio.run(main())
```

---

### 3.9 Rate Limiting (Token Bucket & `aiolimiter`)

A **`Semaphore(10)`** limits **how many requests are in flight at once** (concurrency). It does *not* limit **requests per second** (rate): if each request takes 10 ms, 10 concurrent slots can still fire 1,000 requests/second and trigger `429` errors!

For **rate limiting**, use a **Token Bucket**: imagine **arcade tokens refilling at a steady drip** into a bucket (up to `capacity`)—if there is a token, you spend one and pass through immediately; if the bucket is empty, you wait at the turnstile until the next token drips in. In Python, **`aiolimiter.AsyncLimiter(max_rate=10, time_period=1)`** implements this cleanly:

```python
# pip install aiolimiter
from aiolimiter import AsyncLimiter

limiter = AsyncLimiter(10, 1)  # Max 10 operations per 1 second

async def call_rate_limited_api(item: int) -> None:
    async with limiter:
        ...  # Guaranteed <= 10/sec
```

---

### 3.10 Async Generator Pipelines

Just like synchronous generators (`yield`) let you stream data lazily, **async generators** (`async def` + `yield`) let you stream data across `await` boundaries (e.g., paginated APIs or LLM token streams).

Always wrap async generators in **`contextlib.aclosing(...)`** if you might break out of `async for` early, so their `finally:` cleanup runs immediately instead of waiting for garbage collection:

```python
import asyncio
from collections.abc import AsyncIterator
from contextlib import aclosing


async def stream_pages() -> AsyncIterator[list[int]]:
    try:
        for page in range(1, 5):
            await asyncio.sleep(0.05)
            yield [page * 10, page * 10 + 1]
    finally:
        print("Closed stream_pages cleanly")


async def main() -> None:
    async with aclosing(stream_pages()) as pages:
        async for batch in pages:
            print("Got batch:", batch)
            if batch[0] == 20:
                break  # aclosing ensures `finally:` runs right here!


asyncio.run(main())
```

---

### 3.11 Race Conditions in Async Code (Check-Then-Act Across `await`s)

A common myth is: *"Asyncio is single-threaded, so there are no race conditions!"*
**False!** Any time you **read** shared state, hit an **`await`** (yielding control to other tasks), and then **write** based on what you read, another task can mutate that state in between.

```python
import asyncio

balance = 100
lock = asyncio.Lock()


async def withdraw_unsafe(amount: int) -> None:
    global balance
    if balance >= amount:              # 1. Check
        await asyncio.sleep(0.01)      # 2. Yield! Another task enters here!
        balance -= amount              # 3. Act -> balance goes negative!


async def withdraw_safe(amount: int) -> None:
    global balance
    async with lock:                   # Atomic check-then-act across await
        if balance >= amount:
            await asyncio.sleep(0.01)
            balance -= amount
```

---

### 3.12 `contextvars` and Request-Scoped Context

In threaded code, `threading.local()` stores per-thread data (like a `request_id` for logging). In `asyncio`, 500 concurrent requests share **one thread**, so `threading.local()` would mix up their IDs!

Python's **`contextvars.ContextVar`** automatically isolates values per `Task` (and preserves them across `await`s and `create_task()` calls). Calling `token = var.set(value)` updates the variable and returns a `Token` object recording its previous value; calling `var.reset(token)` in a `finally` block restores that prior value so request state never leaks if a task or middleware reuses the context:

```python
import asyncio
import contextvars

request_id_var: contextvars.ContextVar[str] = contextvars.ContextVar("request_id", default="-")


async def log_step(msg: str) -> None:
    await asyncio.sleep(0.01)
    print(f"[req={request_id_var.get()}] {msg}")


async def handle_request(req_id: str) -> None:
    token = request_id_var.set(req_id)
    try:
        await log_step("started")
        await log_step("finished")
    finally:
        request_id_var.reset(token)


async def main() -> None:
    await asyncio.gather(handle_request("A1"), handle_request("B2"))


asyncio.run(main())
```

---

### 3.13 Graceful Shutdown with Signal Handlers

When Kubernetes or `Ctrl+C` sends `SIGTERM` / `SIGINT`, a production worker should stop accepting new work, **drain** in-flight tasks, and close DB pools cleanly.

On Unix, register signal handlers on the running loop with `loop.add_signal_handler`:

```python
import asyncio
import signal


async def main() -> None:
    stop_event = asyncio.Event()
    loop = asyncio.get_running_loop()

    for sig in (signal.SIGINT, signal.SIGTERM):
        loop.add_signal_handler(sig, stop_event.set)

    print("Service running. Waiting for shutdown signal...")
    await stop_event.wait()
    print("Shutdown signal received: draining in-flight tasks...")
```

*(Note: On Windows, `loop.add_signal_handler` is not supported; use `signal.signal(...)` with `loop.call_soon_threadsafe(stop_event.set)` or `asyncio.Runner` `KeyboardInterrupt` handling.)*

---

### 3.14 `anyio` and `trio` Structured-Concurrency Awareness

- **`trio`** pioneered Python's **structured concurrency** (`trio.open_nursery()`), which directly inspired `asyncio.TaskGroup` and `ExceptionGroup` in Python 3.11.
- **`anyio`** is a compatibility layer (used under the hood by **FastAPI**, **Starlette**, and **HTTPX**) that lets you write one async codebase (`anyio.create_task_group()`, `anyio.CapacityLimiter`, `anyio.to_thread.run_sync`) that runs identically on either `asyncio` or `trio`.

> **Deep Dive (Plain-English Mapping):** If you see `trio` or `anyio` in library source code, the concepts map directly to what you already know:
> - A **nursery** (`trio.open_nursery()` / `anyio.create_task_group()`) is the direct equivalent of `asyncio.TaskGroup`—all spawned tasks must finish before the `async with` block exits.
> - **`anyio.CapacityLimiter(N)`** is like `asyncio.Semaphore(N)`—it caps how many tasks can hold a slot at the same time.

---

### 3.15 Testing Async Code (`pytest-asyncio`, `anyio`)

Never test `async def` functions by forgetting `await`—pytest will pass the test without running the coroutine!

Use **`pytest-asyncio`** (or **`anyio`**'s pytest plugin):

```python
import asyncio
import pytest


@pytest.mark.asyncio
async def test_timeout_triggers() -> None:
    with pytest.raises(TimeoutError):
        async with asyncio.timeout(0.01):
            await asyncio.sleep(1.0)
```

With `pytest-asyncio`, set `asyncio_mode = "auto"` in `pyproject.toml` so every `async def test_*` runs automatically without needing `@pytest.mark.asyncio` on every function.

---

## 4. Visual Architecture: Bounded `asyncio.Queue` with Backpressure & `Semaphore`

```mermaid
flowchart LR
    P["Producer Task"] -->|"await queue.put(item)"| Q["Bounded asyncio.Queue (maxsize=4)"]
    Q -.->|"Queue Full -> Producer Pauses (Backpressure)"| P
    Q -->|"await queue.get()"| W1["Worker 1"]
    Q -->|"await queue.get()"| W2["Worker 2"]
    W1 -->|"async with Semaphore(N)"| API["External API / DB (Max N Concurrent)"]
    W2 -->|"async with Semaphore(N)"| API
```

---

## 5. Real-World Backend Example: Resilient Bounded Worker Pool

This pattern combines `TaskGroup`, bounded `asyncio.Queue`, `Semaphore`, `asyncio.timeout`, `contextvars`, and Python 3.13 `queue.shutdown()`:

```python
import asyncio
import contextvars

job_id_var: contextvars.ContextVar[str] = contextvars.ContextVar("job_id", default="none")


async def call_external_api(sem: asyncio.Semaphore, item: int) -> str:
    async with sem:  # Cap concurrent outbound requests
        async with asyncio.timeout(0.5):  # Per-request deadline
            await asyncio.sleep(0.05)
            return f"[{job_id_var.get()}] ok:{item}"


async def producer(queue: asyncio.Queue[int], total: int) -> None:
    for i in range(total):
        await queue.put(i)  # Backpressure when queue is full
    queue.shutdown()


async def consumer(queue: asyncio.Queue[int], sem: asyncio.Semaphore) -> None:
    while True:
        try:
            item = await queue.get()
        except asyncio.QueueShutDown:
            return
        token = job_id_var.set(f"job-{item}")
        try:
            res = await call_external_api(sem, item)
            print(res)
        finally:
            job_id_var.reset(token)
            queue.task_done()


async def main() -> None:
    queue: asyncio.Queue[int] = asyncio.Queue(maxsize=5)
    sem = asyncio.Semaphore(3)
    async with asyncio.TaskGroup() as tg:
        tg.create_task(producer(queue, total=8))
        for _ in range(4):
            tg.create_task(consumer(queue, sem))


asyncio.run(main())
```

---

## 6. Common Pitfalls & Anti-Patterns

- **Swallowing `CancelledError`:** Catching `CancelledError` (or bare `BaseException`) without re-raising breaks `TaskGroup`, `asyncio.timeout`, and shutdown.
- **Unbounded `asyncio.Queue()` (`maxsize=0`):** If producers are faster than consumers, memory grows without limit until the process is OOM-killed.
- **Using `Semaphore` as a rate limiter:** `Semaphore(10)` caps *concurrency*, not *requests per second*. Pair it with a token bucket (`aiolimiter`) for strict RPS limits.
- **Check-then-act across `await`:** Always wrap shared-state read-modify-write sequences that span an `await` inside `asyncio.Lock`.
- **Breaking out of `async for` without `aclosing()`:** Leaves async generator cleanup delayed until garbage collection.

---

## 7. Quick Cheat Sheet

| Pattern / Tool | Purpose | Key Detail |
| :--- | :--- | :--- |
| `asyncio.TaskGroup` + `except*` | Structured concurrency & error aggregation | Cancels siblings on first failure |
| `asyncio.timeout(sec)` | Block-level deadline | Raises `TimeoutError` (Python 3.11+) |
| `asyncio.shield(coro)` | Protect critical `await` from outer cancel | Keep reference to inner `Task` |
| `asyncio.Semaphore(N)` | Cap max concurrent tasks | Use `aiolimiter` for RPS rate limits |
| `asyncio.Queue(maxsize=N)` | Producer-consumer + backpressure | `queue.shutdown()` added in Python 3.13 |
| `contextvars.ContextVar` | Per-task request-scoped state | Safe replacement for `threading.local()` |
| `contextlib.aclosing(gen)` | Deterministic async generator cleanup | Always use when `break`ing early |
| `pytest-asyncio` / `anyio` | Unit testing `async def` functions | Set `asyncio_mode = "auto"` |

---

## 8. Practice Exercises

1. **`TaskGroup` & `except*`:** Launch 4 tasks in a `TaskGroup` where 2 raise `ValueError` and 1 raises `KeyError`. Catch each type with separate `except*` blocks and print their messages.
2. **Backpressure Observation:** Create a `producer` that puts 10 items into `asyncio.Queue(maxsize=2)` (printing `"produced X"`), and 1 slow `consumer` (`await asyncio.sleep(0.2)`). Verify the producer pauses after item 2 until the consumer drains items.
3. **Race Condition Fix:** Write two tasks that both increment a shared `counter` by reading it, `await asyncio.sleep(0.01)`, and writing `counter + 1`. Observe the lost update, then fix it with `asyncio.Lock`.
4. **Request-Scoped Logging:** Launch 3 concurrent tasks via `TaskGroup`, each setting a different `ContextVar` trace ID and calling a shared helper function across two `await`s. Confirm the trace IDs never bleed between tasks.

---

## 9. Mastery Checkpoint

Before moving on to Chapter 9, make sure you can answer **yes** to every item:

- [ ] Can I use `asyncio.TaskGroup` and `except*` to manage concurrent tasks and aggregate errors?
- [ ] Do I know the difference between `asyncio.timeout` and `asyncio.wait_for`?
- [ ] Can I handle `CancelledError` cleanly (cleanup + `raise`) and explain when `asyncio.shield` is appropriate?
- [ ] Do I know why exponential backoff needs **jitter**?
- [ ] Can I distinguish **concurrency limiting** (`Semaphore`) from **rate limiting** (token bucket / `aiolimiter`)?
- [ ] Can I build a bounded producer-consumer pipeline with backpressure using `asyncio.Queue`?
- [ ] Can I spot check-then-act race conditions across `await`s and fix them with `asyncio.Lock`?
- [ ] Do I know how `contextvars`, `aclosing`, signal handlers, `anyio`, and `pytest-asyncio` work in production async code?

---

> **Next:** [Chapter 9: Choosing the Right Execution Model →](./ch09-choosing-the-right-execution-model.md)
