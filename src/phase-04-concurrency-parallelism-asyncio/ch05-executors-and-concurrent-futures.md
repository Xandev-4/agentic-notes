# Chapter 5: Executors and `concurrent.futures`

> **Navigation:** [← Chapter 4: Multiprocessing and Process Pools](./ch04-multiprocessing-and-process-pools.md) | [Phase 4 Home](./README.md) | [Chapter 6: Coroutines and `asyncio` Fundamentals →](./ch06-coroutines-and-asyncio-fundamentals.md)

---

## 1. Introduction

In Chapters 2, 3, and 4, you worked directly with low-level building blocks: `threading.Thread`, `Lock`, `Queue`, `multiprocessing.Process`, and `Pool`. Those tools give you fine-grained control, but in everyday backend work you rarely want to manually spawn threads, wire up result queues, catch exceptions inside worker functions, and join every worker by hand.

What you usually want is much simpler: **"Here is a pool of workers and a bunch of jobs. Run them, give me a receipt for each job, let me collect results as they finish, and clean up the pool when I'm done."**

That is exactly what Python's `concurrent.futures` module provides. It wraps both thread pools and process pools (and in Python 3.14, subinterpreter pools) behind **one unified, high-level API**.

In this chapter, you will learn:
- How the `Executor` abstraction unifies `ThreadPoolExecutor`, `ProcessPoolExecutor`, and Python 3.14's `InterpreterPoolExecutor`.
- How `Future` objects act as receipts for work that hasn't finished yet.
- When to use `submit()`, `map()`, `as_completed()`, and `wait()`.
- How exceptions, timeouts, and cancellation behave (including what `cancel()` *cannot* do).
- How to size pools properly, shut them down safely, propagate `contextvars` into worker threads, avoid nested-pool deadlocks, and bridge pools into `asyncio`.

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **Threads and the GIL** ([Chapter 2](./ch02-threads-and-the-gil.md)) — why threads help I/O-bound code but hit the GIL on CPU-bound Python code.
- **Thread safety** ([Chapter 3](./ch03-thread-synchronisation-and-thread-safe-design.md)) — race conditions, locks, and deadlocks.
- **Multiprocessing** ([Chapter 4](./ch04-multiprocessing-and-process-pools.md)) — process startup (`spawn` vs. `fork`), pickling, and the `if __name__ == "__main__":` guard.
- **Context managers (`with`)** (Phase 2) — how `__enter__` and `__exit__` guarantee cleanup.

---

## 3. Simple Point-by-Point Explanations

### 3.1 The `concurrent.futures` API

**Everyday Analogy:** Imagine a **delivery dispatch desk**. Whether your packages are delivered by **bicycles** (threads—fast to start, share the same building, great for quick errands) or **cargo trucks** (processes—heavier to start, completely separate vehicles, great for heavy loads), you hand your package to the same dispatch window and get the same tracking slip back.

**Technical Definition (Python 3.13 / 3.14):**
`concurrent.futures` defines an abstract base class `Executor` with three core methods:
- `submit(fn, /, *args, **kwargs) -> Future`: schedules one callable to run asynchronously and returns a `Future`.
- `map(fn, *iterables, timeout=None, chunksize=1, buffersize=None) -> Iterator`: applies `fn` to items concurrently and yields results in **input order** (`buffersize` was added in Python 3.14 to bound memory when mapping over large/infinite iterables).
- `shutdown(wait=True, *, cancel_futures=False)`: stops accepting new work and cleans up worker resources.

All concrete executors inherit from `Executor`, so switching between threads, processes, or subinterpreters often requires changing only one class name:

| Executor Class | Underlying Workers | Best For | Memory Model |
| :--- | :--- | :--- | :--- |
| `ThreadPoolExecutor` | OS threads in one process | I/O-bound tasks (HTTP calls, DB queries, file I/O) | Shared memory (fast, needs thread-safety) |
| `ProcessPoolExecutor` | Separate OS processes | CPU-bound tasks (image/video, parsing, ML math) | Isolated memory (requires pickling) |
| `InterpreterPoolExecutor` *(3.14+)* | Subinterpreters in one process | CPU-bound pure-Python tasks with lower overhead | Isolated interpreters, per-interpreter GIL |

---

### 3.2 `ThreadPoolExecutor`

**Everyday Analogy:** A team of **office assistants sharing the same desk and filing cabinet**. They don't need to photocopy documents to hand them to each other (shared memory), and hiring one takes almost no time. However, if they all try to use the single company calculator (the GIL) at once, they still take turns—unless they are waiting on the phone (I/O), in which case they can all wait simultaneously.

**Technical Definition (Python 3.13 / 3.14):**
```python
from concurrent.futures import ThreadPoolExecutor
```
`ThreadPoolExecutor(max_workers=None, thread_name_prefix='', initializer=None, initargs=())`:
- `max_workers`: maximum number of worker threads.
- `thread_name_prefix`: helpful prefix for thread names in logs and debuggers (e.g., `"http-worker"` produces `http-worker_0`, `http-worker_1`, ...).
- `initializer` and `initargs`: a function called once in each worker thread when that thread is created (useful for setting up thread-local database connections or HTTP clients).

```python
import time
from concurrent.futures import ThreadPoolExecutor

def fetch_user(user_id: int) -> dict:
    time.sleep(0.2)  # Simulates network I/O (releases the GIL)
    return {"id": user_id, "name": f"User-{user_id}"}

with ThreadPoolExecutor(max_workers=4, thread_name_prefix="api") as pool:
    results = list(pool.map(fetch_user, [1, 2, 3, 4]))

print(results)
```

Because threads share memory, you can pass almost any Python object (lambdas, closures, open connections) to `ThreadPoolExecutor` without pickling—though you must still protect shared mutable state with locks or queues.

---

### 3.3 `ProcessPoolExecutor`

**Everyday Analogy:** A fleet of **independent food trucks**. Each truck has its own kitchen, its own ingredients, and its own chef (its own Python interpreter and GIL). Preparing a truck takes longer than calling an office assistant, and you have to pack ingredients into boxes (pickle) to send them over—but five trucks can chop vegetables at true 5x parallel speed.

**Technical Definition (Python 3.13 / 3.14):**
```python
from concurrent.futures import ProcessPoolExecutor
```
`ProcessPoolExecutor(max_workers=None, mp_context=None, initializer=None, initargs=(), max_tasks_per_child=None)`:
- `mp_context`: choose `"spawn"`, `"fork"`, or `"forkserver"` via `multiprocessing.get_context(...)`. (Recall from Chapter 4: Python 3.14 changed the default on POSIX away from `fork` to `forkserver` because `fork` in multithreaded programs can deadlock.)
- `max_tasks_per_child` *(added in Python 3.11)*: automatically recycles a worker process after it finishes `N` tasks—great for preventing slow memory leaks in long-running workers.
- **Pickling requirement:** Both the callable `fn`, its arguments, and its return value must be **picklable** (top-level `def` functions, not lambdas or local nested functions).
- **`__main__` guard:** Always wrap `ProcessPoolExecutor` usage inside `if __name__ == "__main__":` on `spawn`/`forkserver` platforms so child processes don't recursively re-execute your script.

```python
from concurrent.futures import ProcessPoolExecutor

def count_primes(limit: int) -> int:
    count = 0
    for n in range(2, limit):
        if all(n % d != 0 for d in range(2, int(n ** 0.5) + 1)):
            count += 1
    return count

if __name__ == "__main__":
    with ProcessPoolExecutor(max_workers=4) as pool:
        counts = list(pool.map(count_primes, [50_000, 60_000, 70_000, 80_000]))
    print("Prime counts:", counts)
```

---

### 3.4 `Future` Objects

**Everyday Analogy:** When you order food at a busy café, the cashier doesn't make you stand at the register until the sandwich is toasted. Instead, they hand you a **buzzing pizza/café pager (or order receipt)**—that pager is a **`Future`**. You don't have the sandwich yet, but the pager represents the *promise* of a sandwich (or an error message if they ran out of bread). You can check if it's ready, wait until it buzzes, or ask the counter to text you when it's done.

**Technical Definition (Python 3.13 / 3.14):**
A `concurrent.futures.Future` encapsulates the asynchronous execution of a callable. You never instantiate `Future` directly in normal code; `executor.submit(...)` creates and returns one for you.

Key `Future` methods:
- `future.done() -> bool`: `True` if the call was successfully cancelled or finished running (either with a result or an exception). Non-blocking.
- `future.running() -> bool`: `True` if currently executing and cannot be cancelled. Non-blocking.
- `future.cancelled() -> bool`: `True` if the call was successfully cancelled.
- `future.result(timeout=None)`: blocks until the call finishes and returns its return value—or **re-raises** the exception if the call failed. Raises `TimeoutError` if `timeout` seconds pass without completion, or `CancelledError` if cancelled.
- `future.exception(timeout=None)`: blocks until finished and returns the exception object (or `None` if no exception occurred), instead of raising it.
- `future.add_done_callback(fn)`: registers `fn(future)` to be called automatically when the `Future` finishes (or immediately if already done).

```python
from concurrent.futures import ThreadPoolExecutor

def double(x: int) -> int:
    return x * 2

with ThreadPoolExecutor(max_workers=2) as pool:
    fut = pool.submit(double, 21)
    fut.add_done_callback(lambda f: print("Callback saw:", f.result()))
    print("Done immediately?", fut.done())
    print("Result:", fut.result(timeout=2.0))
```

---

### 3.5 `submit`, `map`, `as_completed`, and `wait`

**Everyday Analogy:** Suppose you mail 5 lab samples to a clinic:
- **`submit` + `as_completed`:** You get 5 separate tracking numbers and process each report the **instant** it arrives back, fastest first.
- **`map`:** You send 5 samples in a numbered rack and wait for Report #1 before reading Report #2, even if #5 came back first.
- **`wait`:** You say, "Hold everything until *all* 5 are back—or until *at least one* comes back—and then hand me two piles: `done` and `not_done`."

Let's visualize the `submit` → `Future` → `as_completed` flow:

```mermaid
flowchart LR
    Main["Main Thread"] -->|"1. pool.submit(fn, item)"| Q["Executor Work Queue"]
    Main -.->|"returns immediately"| F["Future Receipt (pending)"]
    Q -->|"2. worker picks up task"| W["Worker Thread / Process"]
    W -->|"3. sets result or exception"| F
    F -->|"4. yields fastest-first"| AC["as_completed(futures)"]
    AC -->|"5. fut.result()"| Main
```

**Comparing the Four Patterns:**

| Tool | Input / Output | Order of Results | Best Used When |
| :--- | :--- | :--- | :--- |
| `pool.submit(fn, *args)` | One task → one `Future` | You control when/how you read each `Future` | Tasks have different functions, arguments, or need callbacks/cancellation |
| `pool.map(fn, *iters)` | Iterable → iterator of values | **Input order** (blocks on slowest item ahead) | Same function over many items, and you want results in original order |
| `as_completed(futures)` | Collection of `Future`s → iterator of `Future`s | **Completion order** (fastest first) | You want to stream/process results as soon as *any* worker finishes |
| `wait(futures, return_when=...)` | Collection of `Future`s → `(done, not_done)` | Sets of `Future`s | You want to race tasks (`FIRST_COMPLETED`), fail fast (`FIRST_EXCEPTION`), or batch-wait |

```python
import time
from concurrent.futures import ThreadPoolExecutor, as_completed, wait, FIRST_COMPLETED

def task(name: str, delay: float) -> str:
    time.sleep(delay)
    return f"{name} ({delay}s)"

with ThreadPoolExecutor(max_workers=3) as pool:
    # 1. submit + as_completed: fastest finishes first
    futures = [
        pool.submit(task, "slow", 0.3),
        pool.submit(task, "fast", 0.05),
        pool.submit(task, "medium", 0.15),
    ]
    for fut in as_completed(futures):
        print("as_completed:", fut.result())

    # 2. wait with FIRST_COMPLETED: race tasks
    futs = {pool.submit(task, "A", 0.3), pool.submit(task, "B", 0.05)}
    done, not_done = wait(futs, return_when=FIRST_COMPLETED)
    print("Winner:", next(iter(done)).result())
    for pending in not_done:
        pending.cancel()
```

> **Tip on `pool.map` with `buffersize` (Python 3.14):** Previously, `pool.map` eagerly consumed the entire input iterable into memory. Python 3.14 added `buffersize` so `map` only submits up to `buffersize` items ahead of what you have consumed, keeping memory bounded on huge streams.

---

### 3.6 Exception Propagation

**Everyday Analogy:** If a chef drops your sandwich on the floor, they don't sprint out into the dining room screaming. They quietly update your **pager (`Future`)** with an error slip. You only find out something went wrong when you bring your pager to the counter (`future.result()`).

**Technical Definition (Python 3.13 / 3.14):**
- With **`submit()`**: Exceptions raised inside the worker function are **caught by the executor** and stored inside the `Future`. If you never call `future.result()` or `future.exception()`, the exception is silently swallowed! Calling `future.result()` re-raises the original exception in the caller's thread (with traceback).
- With **`map()`**: The exception is raised when the iterator reaches the item that failed.

```python
from concurrent.futures import ThreadPoolExecutor

def divide(a: int, b: int) -> float:
    return a / b

with ThreadPoolExecutor(max_workers=2) as pool:
    bad_future = pool.submit(divide, 10, 0)
    # Nothing crashes here!

    # Check safely without raising:
    err = bad_future.exception()
    print("Caught via .exception():", repr(err))

    # Or let .result() re-raise:
    try:
        bad_future.result()
    except ZeroDivisionError as exc:
        print("Re-raised by .result():", exc)
```

---

### 3.7 Cancellation Limits

**Everyday Analogy:** You can cancel an online food order **while it is still sitting in the "queued" pile** before a chef picks it up. Once the chef has started frying your eggs, pressing "Cancel" in the app won't un-fry the eggs—the kitchen finishes what's already on the stove.

**Technical Definition (Python 3.13 / 3.14):**
`future.cancel() -> bool`:
- Returns **`True`** *only if* the task is still waiting in the executor's pending queue and has **not started running yet**.
- Returns **`False`** if the task is already running (`future.running() == True`) or already finished.
- **Crucial limit:** `concurrent.futures` **cannot** forcibly interrupt or kill a running thread or process via `future.cancel()`. Python threads have no safe external kill switch, and `ProcessPoolExecutor` does not terminate a busy worker on `cancel()`. If a task must be cancellable mid-flight, the worker function itself must periodically check a cooperative `threading.Event` (or `multiprocessing.Event`) and exit cleanly.

---

### 3.8 Pool Sizing

**Everyday Analogy:** Hiring 500 cashiers for a 2-register coffee shop doesn't make coffee faster—they just bump into each other. Conversely, hiring 1 cashier when 20 customers are waiting on slow espresso machines wastes everyone's time.

**Technical Definition (Python 3.13 / 3.14):**
If you omit `max_workers` (`max_workers=None`):
- **`ThreadPoolExecutor`:**
  - Python 3.8–3.12 defaulted to `min(32, (os.cpu_count() or 1) + 4)`.
  - Python 3.13+ defaults to `min(32, (os.process_cpu_count() or 1) + 4)`.
  - *Why `os.process_cpu_count()`?* Added in Python 3.13, `os.process_cpu_count()` respects container CPU limits (*cgroups / CPU affinity*—for example, Docker or Kubernetes CPU quotas and pinned CPU cores), whereas `os.cpu_count()` reports the host machine's total cores!
- **`ProcessPoolExecutor`:**
  - Defaults to `os.process_cpu_count() or 1` (in 3.13+; `os.cpu_count() or 1` in older versions).

**Practical Sizing Rules:**
- **CPU-bound (`ProcessPoolExecutor`):** Set `max_workers` equal to `os.process_cpu_count()`. More processes than CPU cores only adds OS context-switching overhead and extra RAM usage.
- **I/O-bound (`ThreadPoolExecutor`):** Threads spend most of their time sleeping while waiting on sockets or disks, so `max_workers` can be higher than CPU count (e.g., 10–50), **bounded by downstream limits** (database connection pool size, API rate limits, file descriptor limits, and memory per thread).

---

### 3.9 `executor.shutdown` and Context-Manager Use

Always use `with ThreadPoolExecutor(...) as pool:` or `with ProcessPoolExecutor(...) as pool:`.

When the `with` block exits:
1. It calls `executor.shutdown(wait=True)`.
2. No new tasks can be submitted (`RuntimeError: cannot schedule new futures after shutdown`).
3. The main thread **waits for all queued and running tasks to finish** before leaving the `with` block, and then releases worker threads/processes.

If you need to abort quickly without waiting for queued tasks:
```python
pool.shutdown(wait=False, cancel_futures=True)
```
- `cancel_futures=True` cancels all *pending* (not-yet-started) futures in the queue. Running tasks still finish on their own unless your process exits (note: `ThreadPoolExecutor` worker threads are non-daemon in Python 3.9+, so a process won't exit until running tasks finish unless `shutdown(wait=False)` is paired with cooperative cancellation).

> **Broken Pools:** If a worker process crashes abruptly (e.g., `SIGKILL` / out-of-memory killer / `os._exit(1)`), `ProcessPoolExecutor` raises `BrokenProcessPool` (a subclass of `BrokenExecutor`) on pending futures and rejects new submissions.

---

### 3.10 Bridging to `asyncio` (`run_in_executor`, `asyncio.to_thread`)

In Chapter 6, you'll see that `asyncio` runs everything on a single event loop thread. If you call a blocking synchronous library (like `requests.get`, `sqlite3`, `Pillow`, or `pandas`) directly inside `async def`, you freeze the entire event loop!

`concurrent.futures` is the official bridge that offloads blocking work off the event loop:

1. **`asyncio.to_thread(fn, *args, **kwargs)`** *(Python 3.9+, recommended for blocking I/O)*:
   - Runs `fn(*args, **kwargs)` in the event loop's default `ThreadPoolExecutor` and returns an awaitable coroutine.
   - **Bonus:** Automatically copies the current `contextvars` context into the worker thread!
2. **`loop.run_in_executor(executor, fn, *args)`**:
   - Pass `None` as `executor` to use the default `ThreadPoolExecutor`, OR pass your own custom `ThreadPoolExecutor` (e.g., to isolate a slow dependency) or a **`ProcessPoolExecutor`** (for CPU-bound work!).
   - Note: `run_in_executor` does **not** accept `**kwargs` directly—use `functools.partial(fn, key=val)` if you need keyword arguments.

```python
import asyncio
import time
from concurrent.futures import ProcessPoolExecutor

def blocking_io(url: str) -> str:
    time.sleep(0.2)
    return f"Fetched {url}"

def cpu_heavy(n: int) -> int:
    return sum(i * i for i in range(n))

async def main() -> None:
    # Offload blocking I/O to default thread pool
    page = await asyncio.to_thread(blocking_io, "https://example.com")
    print(page)

    # Offload CPU work to a ProcessPoolExecutor
    loop = asyncio.get_running_loop()
    with ProcessPoolExecutor(max_workers=2) as cpu_pool:
        total = await loop.run_in_executor(cpu_pool, cpu_heavy, 1_000_000)
        print("CPU total:", total)

if __name__ == "__main__":
    asyncio.run(main())
```

---

### 3.11 Context Propagation into Worker Threads

**Everyday Analogy:** Imagine a hospital nurse wearing a **patient wristband** (`contextvars.ContextVar` holding `request_id="req-42"`). If the nurse hands a lab sample to a technician in another room (`ThreadPoolExecutor.submit`), the technician does **not** automatically wear that wristband—unless the nurse photocopies the wristband and pins it onto the technician's clipboard (`contextvars.copy_context().run(...)`).

**Technical Definition (Python 3.13 / 3.14):**
Unlike `asyncio.create_task()` and `asyncio.to_thread()`, **`ThreadPoolExecutor.submit()` does NOT automatically copy `contextvars` into worker threads.** Worker threads are reused across many unrelated tasks, so each starts with its own empty context.

If your backend stores `request_id`, `user_id`, or OpenTelemetry trace spans in a `ContextVar`, propagate it explicitly:

```python
import contextvars
from concurrent.futures import ThreadPoolExecutor

request_id: contextvars.ContextVar[str] = contextvars.ContextVar("request_id", default="none")

def log_step(step: str) -> str:
    return f"[{request_id.get()}] {step}"

def submit_with_context(pool: ThreadPoolExecutor, fn, *args, **kwargs):
    ctx = contextvars.copy_context()
    return pool.submit(ctx.run, fn, *args, **kwargs)

token = request_id.set("req-987")
try:
    with ThreadPoolExecutor(max_workers=2) as pool:
        f_bad = pool.submit(log_step, "without copy")
        f_good = submit_with_context(pool, log_step, "with copy")
        print(f_bad.result())   # [none] without copy
        print(f_good.result())  # [req-987] with copy
finally:
    request_id.reset(token)
```

- **`token = var.set(value)`:** Sets the `ContextVar` in the current context and returns a `Token` recording its previous value.
- **`var.reset(token)`:** Restores the `ContextVar` back to its previous value (always put this in a `finally:` block so values don't leak).
- **`ctx.run(fn, *args, **kwargs)`:** Runs `fn` inside the copied `Context` snapshot `ctx`. Always call `contextvars.copy_context()` *per task*—reusing the same `Context` object concurrently across multiple threads raises `RuntimeError: cannot enter context: ... is already entered`.

---

### 3.12 Pitfalls: Nested Pools and Deadlocks

**1. Self-Deadlock in a Fixed-Size Pool:**
Suppose a `ThreadPoolExecutor(max_workers=2)` has 2 tasks running inside it. Both of those tasks submit a child task *back into the same pool* and call `child_future.result()`.
- Both worker threads are now blocked waiting on `child_future.result()`.
- Both child tasks are sitting in the queue waiting for a free worker thread.
- **Result: Permanent deadlock.** Nobody can ever finish.

```python
# DEADLOCK EXAMPLE — DO NOT DO THIS
from concurrent.futures import ThreadPoolExecutor

def parent(pool: ThreadPoolExecutor) -> int:
    # Blocks the worker thread while waiting for a free worker in the SAME pool!
    return pool.submit(lambda: 42).result()

# With max_workers=1 (or N tasks with max_workers=N), this hangs forever:
# with ThreadPoolExecutor(max_workers=1) as pool:
#     pool.submit(parent, pool).result()
```
**Fix:** Never block a worker thread waiting on a future from the *same* pool. Either pass data instead of pools, use separate pools for outer vs. inner work, or use `asyncio` for nested fan-out.

**2. `fork` + Threads Deadlock:**
If your process already has background threads (e.g., logging, metrics, or a `ThreadPoolExecutor`) and you create a `ProcessPoolExecutor` using `fork`, the child process only copies the calling thread—any lock held by another thread at that instant stays locked forever in the child. Always use `"spawn"` or `"forkserver"` (the default on POSIX in Python 3.14+).

---

### 3.13 `InterpreterPoolExecutor` Awareness (Added in Python 3.14!)

> **Deep Dive (Optional / Skim for Now):** In Python 3.14 (PEP 734), Python gained `concurrent.futures.InterpreterPoolExecutor` alongside the new `concurrent.interpreters` standard library module.
>
> **Why does it exist?**
> - `ThreadPoolExecutor` shares one GIL (on standard GIL builds), so pure-Python CPU work doesn't scale across cores.
> - `ProcessPoolExecutor` bypasses the GIL by launching whole OS processes, which is heavier on RAM and startup time.
> - **`InterpreterPoolExecutor`** runs multiple **isolated subinterpreters inside the same OS process**. Since Python 3.12 (PEP 684), each subinterpreter can have its **own independent GIL**, giving you true multi-core parallelism for pure-Python CPU work with lower memory and faster startup than full OS processes!
>
> **Caveats to keep in mind:**
> - Like `ProcessPoolExecutor`, objects cannot be shared directly between subinterpreters (arguments/results are serialized or passed via shareable types).
> - Not all C extensions support multiple subinterpreters yet (`ImportError` / module compatibility checks apply).
> - Free-threaded Python (`3.13t` / `3.14t`, PEP 703) is another path where `ThreadPoolExecutor` itself scales across cores without the GIL.

---

## 4. Real-World Backend Example: Resilient Parallel Health Checker

Let's build a realistic backend utility that checks 6 microservice health endpoints concurrently using `ThreadPoolExecutor`, enforces per-request and overall timeouts, propagates a `request_id` `ContextVar` into worker threads, and streams results as they complete with `as_completed`.

```python
import contextvars
import random
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass

trace_id_var: contextvars.ContextVar[str] = contextvars.ContextVar("trace_id", default="unknown")

@dataclass(frozen=True)
class HealthResult:
    service: str
    ok: bool
    latency_ms: float
    trace_id: str
    error: str | None = None

def probe_service(service: str) -> HealthResult:
    start = time.perf_counter()
    trace_id = trace_id_var.get()

    # Simulate variable network latency & occasional failures
    delay = random.uniform(0.05, 0.35)
    time.sleep(delay)
    if service == "billing-svc":
        raise ConnectionError("Connection refused on port 8083")

    elapsed = (time.perf_counter() - start) * 1000
    return HealthResult(service=service, ok=True, latency_ms=round(elapsed, 1), trace_id=trace_id)

def check_all_services(services: list[str], max_workers: int = 4) -> list[HealthResult]:
    results: list[HealthResult] = []

    with ThreadPoolExecutor(max_workers=max_workers, thread_name_prefix="health") as pool:
        future_to_service = {
            # Each task needs its own copy_context(); sharing one Context across threads raises RuntimeError
            pool.submit(contextvars.copy_context().run, probe_service, svc): svc
            for svc in services
        }

        # An overall timeout raises TimeoutError from as_completed() outside the per-future try/except
        for future in as_completed(future_to_service, timeout=2.0):
            svc = future_to_service[future]
            try:
                results.append(future.result())
            except Exception as exc:
                results.append(
                    HealthResult(
                        service=svc,
                        ok=False,
                        latency_ms=0.0,
                        trace_id=trace_id_var.get(),
                        error=str(exc),
                    )
                )
    return results

if __name__ == "__main__":
    token = trace_id_var.set("trace-abc-123")
    try:
        services = ["auth-svc", "users-svc", "billing-svc", "search-svc", "notify-svc"]
        for res in check_all_services(services):
            print(res)
    finally:
        trace_id_var.reset(token)
```

---

## 5. Common Pitfalls & Anti-Patterns

1. **Ignoring `Future` exceptions:** Submitting tasks with `pool.submit(...)` and never calling `.result()` or `.exception()` hides failures completely.
2. **Expecting `future.cancel()` to kill a running task:** `cancel()` only removes *pending* tasks from the queue; running tasks cannot be killed externally.
3. **Using `ThreadPoolExecutor` for pure-Python CPU work (on GIL builds):** Threads contend on the GIL and run no faster (often slower) than sequential code. Use `ProcessPoolExecutor` (or `InterpreterPoolExecutor` in 3.14+).
4. **Submitting lambdas or nested functions to `ProcessPoolExecutor`:** Only top-level, importable functions can be pickled.
5. **Forgetting `if __name__ == "__main__":` with `ProcessPoolExecutor`:** Causes infinite process-spawning loops on `spawn`/`forkserver` platforms.
6. **Nested pools:** Submitting child tasks from inside a pool back into the *same* pool and blocking on `.result()` causes pool-starvation deadlocks.
7. **Assuming `contextvars` auto-propagate to `ThreadPoolExecutor`:** Unlike `asyncio.to_thread`, `ThreadPoolExecutor.submit` needs `contextvars.copy_context().run(...)`.

---

## 6. Quick Cheat Sheet

| Feature / Pattern | Purpose | Key Gotcha |
| :--- | :--- | :--- |
| `ThreadPoolExecutor(max_workers=N)` | Concurrent I/O-bound tasks | Shares memory & GIL; `contextvars` don't auto-copy |
| `ProcessPoolExecutor(max_workers=N)` | Parallel CPU-bound tasks | Needs pickling & `if __name__ == "__main__":` |
| `InterpreterPoolExecutor` *(3.14+)* | Subinterpreter parallelism in 1 process | Needs pickling/shareable types; C-ext support varies |
| `pool.submit(fn, *args)` | Schedule 1 task → returns `Future` | Exceptions stay hidden until `.result()` / `.exception()` |
| `pool.map(fn, it, buffersize=...)` | Map over items in **input order** | Blocks on slowest earlier item; `buffersize` is 3.14+ |
| `as_completed(futures)` | Iterate `Future`s **fastest-first** | Pass a dict `{fut: key}` to know which input finished |
| `wait(futures, return_when=...)` | Returns `(done, not_done)` sets | Supports `ALL_COMPLETED`, `FIRST_COMPLETED`, `FIRST_EXCEPTION` |
| `future.cancel()` | Cancel a **pending** task | Returns `False` if already running |
| `pool.shutdown(wait=True, cancel_futures=False)` | Clean up worker pool | Use `with` block so `shutdown(wait=True)` always runs |
| `asyncio.to_thread(fn, *args)` | Run blocking I/O from `async def` | Copies `contextvars` automatically; uses default thread pool |

---

## 7. Practice Exercises

1. **Fastest-First URL Timer:** Write a script that simulates fetching 5 URLs with random delays (`0.1s` to `0.6s`) using `ThreadPoolExecutor` + `as_completed`, printing each result the moment it finishes along with its elapsed time.
2. **Fail-Safe Batch Processor:** Modify Exercise 1 so one of the tasks raises `ValueError("bad payload")`. Ensure the other 4 tasks still complete and their results are collected without crashing the loop.
3. **CPU Pool vs. Thread Pool:** Write a CPU-bound function (e.g., summing squares or counting primes) and time it with `ThreadPoolExecutor(max_workers=4)` vs. `ProcessPoolExecutor(max_workers=4)` inside `if __name__ == "__main__":`. Observe the difference.
4. **Context Propagation Helper:** Write a `ContextThreadPoolExecutor` subclass (or wrapper function) that automatically captures `contextvars.copy_context()` on `submit()` so `ContextVar` values are always available inside worker threads.

---

## 8. Mastery Checkpoint

Before moving on to Chapter 6, make sure you can answer **yes** to every item:

- [ ] Can I explain why `ThreadPoolExecutor`, `ProcessPoolExecutor`, and `InterpreterPoolExecutor` share the same `Executor` API?
- [ ] Can I explain `Future` using the café pager analogy and use `.done()`, `.result()`, `.exception()`, and `.add_done_callback()`?
- [ ] Do I know when to choose `submit` + `as_completed` vs. `map` vs. `wait`?
- [ ] Do I understand why `future.cancel()` cannot stop a task that has already started?
- [ ] Can I size thread pools vs. process pools appropriately using `os.process_cpu_count()`?
- [ ] Do I know how `asyncio.to_thread` and `loop.run_in_executor` bridge sync pools into `asyncio`?
- [ ] Can I propagate `contextvars` into worker threads and spot nested-pool deadlocks?

---

> **Next:** [Chapter 6: Coroutines and `asyncio` Fundamentals →](./ch06-coroutines-and-asyncio-fundamentals.md)
