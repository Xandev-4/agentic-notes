# Chapter 7: The `asyncio` Event Loop Internals

> **Navigation:** [← Chapter 6: Coroutines and `asyncio` Fundamentals](./ch06-coroutines-and-asyncio-fundamentals.md) | [Phase 4 Home](./README.md) | [Chapter 8: Advanced Async Patterns →](./ch08-advanced-async-patterns.md)

---

## 1. Introduction

In Chapter 6, you learned how to write `async def` functions, `await` coroutines, and run them with `asyncio.run()`. To most beginners, `asyncio.run()` feels like magic: you hand it a coroutine, and somehow dozens of network requests make progress at the same time on a **single thread**.

In this chapter, we pull back the curtain and look directly inside the engine that makes it all work: **the `asyncio` event loop**.

Understanding event loop internals transforms you from someone who *guesses* why async code hangs or slows down into someone who can:
- Diagnose why a single synchronous call freezes an entire FastAPI or aiohttp server.
- Measure **event loop lag** in production before users notice latency spikes.
- Choose between high-level **Streams** (`open_connection`, `start_server`) and low-level **Transports & Protocols**.
- Safely bridge threads and async code with `call_soon_threadsafe` and `run_in_executor`.
- Use modern Python 3.11–3.14 features like `asyncio.Runner`, `loop_factory` (for `uvloop`), and `asyncio.eager_task_factory`.

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **Coroutines, `await`, and `Task`s** ([Chapter 6](./ch06-coroutines-and-asyncio-fundamentals.md)) — how `async def` creates a coroutine object and how `Task`s schedule coroutines concurrently.
- **Generators and `send()`** ([Phase 3, Chapter 2](../phase-03-advanced-python/ch02-generators.md)) — understanding that a generator pauses at `yield` and resumes when `.send(value)` is called.
- **ThreadPoolExecutor** ([Chapter 5](./ch05-executors-and-concurrent-futures.md)) — how Python offloads blocking work to worker threads.

---

## 3. Simple Point-by-Point Explanations

### 3.1 What Is an Event Loop?

**Analogy:** Imagine an **air traffic controller** at a busy single-runway airport (or a **restaurant manager** seating guests and checking on tables). The controller does *not* fly the planes or cook the food. Instead, they run a continuous loop:
1. Check if any plane is ready to take off or land right now (**ready queue**).
2. Check the clock to see if any scheduled departure time has arrived (**timers**).
3. Ask the radar system which incoming planes have just entered airspace (**OS I/O selector**).
4. Dispatch the next quick action, then immediately come back to the loop.

If a pilot stops on the runway to refuel for 10 minutes (a **blocking call**), the entire airport gridlocks because there is only one controller and one runway.

**Exact Definition:** In Python's `asyncio`, the **event loop** (`asyncio.AbstractEventLoop`, typically `_UnixSelectorEventLoop` on Linux/macOS or `_WindowsProactorEventLoop` on Windows) is a single-threaded `while True` coordinator. On every iteration—called a **tick**—it runs ready callbacks, moves expired timers into the ready queue, asks the operating system which sockets/pipes are ready for I/O, and repeats until stopped.

---

### 3.2 Selector-Based Loops: `select`, `epoll`, `kqueue`, and IOCP

**Analogy:** Suppose you are waiting for 5,000 packages at a mailroom.
- **`select` / `poll`** is like walking up to the mailroom clerk and reading out a list of all 5,000 tracking numbers every single time: *"Is #1 here? Is #2 here? ... Is #5000 here?"* That takes $O(N)$ work per check (linear in the total number of connections) and breaks down at scale (`select` also caps file descriptors—`FDs`, the OS integer handles for open sockets/files—at 1,024 on many systems).
- **`epoll` (Linux) and `kqueue` (macOS/BSD)** are like giving the clerk your phone number once. When package #3,412 arrives, the clerk texts you: *"Only #3,412 is ready."* That is $O(1)$ (constant time) per ready event, no matter how many connections are open.
- **IOCP (Windows Proactor)** goes one step further: instead of telling you *"the socket is ready, come read the bytes yourself"* (readiness notification), Windows says *"I already read the bytes into your buffer—here is the completed result"* (completion notification).

> **Deep Dive (Optional / Skim for Now):** Selector Internals (`select` vs. `epoll` vs. `kqueue` vs. IOCP)
>
> Python's `selectors` module wraps the OS kernel's I/O multiplexing APIs behind `selectors.DefaultSelector`:
> - **Linux (`selectors.EpollSelector`):** Uses `epoll_create1`, `epoll_ctl`, and `epoll_wait`. The kernel maintains a red-black tree of watched file descriptors (FDs) and a ready list, so `epoll_wait` returns only active FDs in $O(\text{ready})$ time.
> - **macOS / BSD (`selectors.KqueueSelector`):** Uses `kqueue()` and `kevent()`, supporting sockets, pipes, signals, and filesystem events uniformly.
> - **Windows (`asyncio.ProactorEventLoop` via IOCP):** Uses Windows **I/O Completion Ports** (`CreateIoCompletionPort`, `GetQueuedCompletionStatus`). Unlike `SelectorEventLoop` (which only supports sockets well on Windows), `ProactorEventLoop` natively supports both sockets and subprocesses/pipes on Windows, and has been Python's default on Windows since Python 3.8.
> - **Fallback (`selectors.SelectSelector` / `PollSelector`):** Used only on exotic platforms lacking `epoll`/`kqueue`.

---

### 3.3 The Ready Queue and Scheduled Timers (`call_soon`, `call_later`)

Inside every `BaseEventLoop`, there are two core data structures:
1. **The Ready Queue (`_ready`, a `collections.deque`):** Callbacks that should run **on the very next tick**, in FIFO order.
2. **The Scheduled Heap (`_scheduled`, a `heapq` min-heap):** Callbacks scheduled for a future monotonic timestamp (`loop.time()`), sorted by earliest deadline first.

```python
import asyncio


def greet(name: str) -> None:
    print(f"Hello, {name}!")


async def main() -> None:
    loop = asyncio.get_running_loop()

    # 1. Schedule on the ready queue (runs ASAP on next tick)
    loop.call_soon(greet, "Ready Queue")

    # 2. Schedule after a relative delay (seconds)
    handle = loop.call_later(0.2, greet, "Timer (0.2s)")

    # 3. Schedule at an absolute loop.time() timestamp
    loop.call_at(loop.time() + 0.1, greet, "Absolute (0.1s)")

    # You can cancel a scheduled callback before it fires:
    # handle.cancel()

    await asyncio.sleep(0.3)


asyncio.run(main())
```

**Important detail:** `call_later(0, fn)` does *not* bypass the timer heap, though it expires immediately; `call_soon(fn)` puts `fn` straight into `_ready`. Both return an `asyncio.Handle` (or `asyncio.TimerHandle`) whose `.cancel()` method marks the callback cancelled without removing it from the middle of the heap.

---

### 3.4 How `await` Suspends: Coroutine `send()`, `Future` Callbacks, and `Task` Stepping

**Analogy:** Think of a `Task` as a **relay runner** holding a baton (the coroutine). When the runner hits an `await` on a slow network socket, they hand a **pager** (a `Future`) to the event loop and step off the track. When the network bytes arrive, the event loop rings the pager (`future.set_result(data)`), which schedules the runner back onto the track.

Here is the conceptual chain of events when you run `result = await sock_read()`:
1. The `Task` advances the coroutine until it hits an `await` on an `asyncio.Future` (a placeholder for a pending result).
2. `await future` suspends the coroutine and hands that `Future` back to the `Task`.
3. The `Task` attaches a wakeup callback to the `Future` and returns control—freeing the event loop to run other tasks!
4. Later, when I/O completes, the event loop marks the `Future` done with its result (or exception).
5. Completing the `Future` schedules its wakeup callback onto the loop's **ready queue**.
6. On the next tick, the wakeup callback resumes the `Task`, passing the result (or raising the exception) back into your coroutine right after the `await`!

> **Deep Dive (Optional / Skim for Now):** `Task.__step()`, `self.__wakeup`, and `yield` Under the Hood (`__await__`)
>
> Under the hood, `Task.__step()` calls `coro.send(None)` to advance the coroutine until it yields a `Future`. `Task.__step()` attaches `future.add_done_callback(self.__wakeup)` and returns. When `future.set_result(value)` runs, it schedules `self.__wakeup` via `call_soon`; on the next tick, `self.__wakeup(future)` calls `Task.__step()`, which calls `coro.send(value)` (or `coro.throw(exc)` if the `Future` failed).
>
> In CPython, `async def` coroutines and generator-based coroutines share the same frame suspension machinery (`PyGenObject` / `PyCoroObject`). When you `await obj`, Python calls `obj.__await__()`, which must return an iterator. `Future.__await__` simply does:
> ```python
> def __await__(self):
>     if not self.done():
>         self._asyncio_future_blocking = True
>         yield self  # Suspends the outer Task and hands `self` to Task.__step
>     return self.result()
> ```
> Every `await` chain (`a()` → `b()` → `c()` → `Future`) passes that single `Future` straight up to the `Task` via `yield from`-like delegation in C (`YIELD_FROM` / `SEND`), with zero extra callbacks per intermediate coroutine!

---

### 3.5 Transports and Protocols vs. the Streams API

`asyncio` gives you two abstraction layers for networking:

| Feature | Transports & Protocols (Low-Level) | Streams API (High-Level) |
| :--- | :--- | :--- |
| **Style** | Callback-based (`data_received`, `connection_made`) | `async`/`await` (`await reader.read()`, `await writer.drain()`) |
| **Performance** | Highest throughput, zero coroutine overhead per chunk | Slight coroutine overhead, still very fast |
| **Backpressure** | Manual (`pause_writing()`, `resume_writing()`) | Built-in via `await writer.drain()` |
| **Best for** | Custom binary protocols, proxies, framework authors (`aiohttp`, `uvicorn`) | Everyday TCP clients, servers, Redis/HTTP-like clients |

- A **Transport** (`asyncio.Transport`) represents the *how* of sending bytes (TCP socket, UDP socket, SSL wrapper, pipe).
- A **Protocol** (`asyncio.Protocol`) is a class you write with callbacks (`connection_made`, `data_received`, `eof_received`, `connection_lost`) that the event loop invokes when events happen on the transport.

---

### 3.6 Streams: `open_connection` and `start_server`

For 95% of application code, **Streams** (`StreamReader` and `StreamWriter`) are far cleaner than Transports & Protocols because you can read and write using `await` instead of callbacks.

```python
import asyncio


async def handle_client(
    reader: asyncio.StreamReader,
    writer: asyncio.StreamWriter,
) -> None:
    addr = writer.get_extra_info("peername")
    try:
        while data := await reader.readline():
            writer.write(data)          # Buffers bytes synchronously
            await writer.drain()        # Waits if buffer exceeds high-water mark
    finally:
        writer.close()
        await writer.wait_closed()
        print(f"Closed connection from {addr}")


async def main() -> None:
    server = await asyncio.start_server(handle_client, "127.0.0.1", 8888)

    # Client connecting to our echo server
    reader, writer = await asyncio.open_connection("127.0.0.1", 8888)
    writer.write(b"ping\n")
    await writer.drain()
    reply = await reader.readline()
    print("Client received:", reply.decode().strip())

    writer.close()
    await writer.wait_closed()
    server.close()
    await server.wait_closed()


asyncio.run(main())
```

Notice `writer.write()` is **not** `async`—it copies bytes into a buffer and returns immediately. Always follow it with `await writer.drain()` so your server pauses writing if a slow client cannot keep up (backpressure!).

---

### 3.7 The Loop Thread and Thread Safety (`call_soon_threadsafe`)

**Rule:** An `asyncio` event loop is **not thread-safe**. Every `Task`, `Future`, `Queue`, and `Lock` inside `asyncio` assumes it is only touched from the **single OS thread running the loop**.

If a background worker thread (e.g., from `threading.Thread` or a C library callback) needs to wake up the event loop or set a `Future`'s result, calling `loop.call_soon(...)` or `future.set_result(...)` directly from that other thread causes race conditions and missed wakeups.

Instead, use **`loop.call_soon_threadsafe(callback, *args)`** (or `asyncio.run_coroutine_threadsafe(coro, loop)`):
1. `call_soon_threadsafe` acquires a tiny internal lock, appends the callback to `_ready`, and **writes a byte to an internal self-pipe / `socketpair`** (a tiny OS pipe or local socket pair whose readable end is registered with the loop's selector).
2. That byte wakes up the OS selector (`epoll_wait` / `kqueue`) even if the loop thread is fast asleep waiting on I/O!

```python
import asyncio
import threading


def background_worker(loop: asyncio.AbstractEventLoop, event: asyncio.Event) -> None:
    # Pretend we did blocking work in another thread...
    loop.call_soon_threadsafe(event.set)


async def main() -> None:
    loop = asyncio.get_running_loop()
    done = asyncio.Event()

    t = threading.Thread(target=background_worker, args=(loop, done))
    t.start()

    await done.wait()
    print("Woken up safely from background thread!")
    t.join()


asyncio.run(main())
```

---

### 3.8 Blocking the Event Loop and Slow-Callback Warnings

Because one thread runs everything, **any synchronous callback or coroutine step that takes too long blocks the entire loop**—no timers fire, no sockets are read, and health-checks time out.

Python has a built-in detector for this: **Debug Mode**.
- Enable it via `asyncio.run(main(), debug=True)` or environment variable `PYTHONASYNCIODEBUG=1`.
- By default, any callback or task step taking longer than **`0.1` seconds (100 ms)** logs a warning:
  `Executing <Task ...> took 0.251 seconds`.
- You can tighten this threshold in production or staging:

```python
loop = asyncio.get_running_loop()
loop.slow_callback_duration = 0.05  # Warn if any step exceeds 50 ms
```

---

### 3.9 Measuring Event Loop Lag

**Event loop lag** is the difference between *when a callback was supposed to run* and *when it actually ran*. In production FastAPI/aiohttp services, loop lag is the #1 vital sign of CPU starvation or accidental blocking I/O.

```python
import asyncio
import time


async def monitor_loop_lag(interval: float = 1.0) -> None:
    """Measure how long the event loop takes beyond the expected sleep interval."""
    while True:
        start = time.perf_counter()
        await asyncio.sleep(interval)
        lag_ms = (time.perf_counter() - start - interval) * 1000
        if lag_ms > 20.0:
            print(f"[WARN] Event loop lag: {lag_ms:.2f} ms")
```

If `lag_ms` spikes to 200 ms, something on the event loop thread (a `requests.get()`, `time.sleep()`, heavy JSON parsing, or regex backtracking) held the thread hostage for ~200 ms.

---

### 3.10 `uvloop` and Event Loop Policies

**`uvloop`** is a drop-in replacement for Python's default pure-Python event loop, written in **Cython** (a Python-to-C compiler) on top of **libuv** (the C library powering Node.js). It typically makes `asyncio` networking **2×–4× faster**.

In older Python code, you switched loops using `asyncio.set_event_loop_policy(uvloop.EventLoopPolicy())`.
**Modern Python (3.12–3.14):** Event loop policies are deprecated in Python 3.14. Instead, pass `loop_factory` directly to `asyncio.run()` or `asyncio.Runner()`:

```python
import asyncio
import uvloop  # pip install uvloop (Linux/macOS; use winloop on Windows)

asyncio.run(main(), loop_factory=uvloop.new_event_loop)
```

---

### 3.11 The Default Executor for Blocking Calls

When you *must* call a blocking function (like `sqlite3`, `PIL.Image`, or a sync SDK) inside async code, you offload it to a thread pool so the event loop stays free:

```python
import asyncio
import time


def blocking_io(seconds: float) -> str:
    time.sleep(seconds)
    return "done"


async def main() -> None:
    # Modern, cleanest API (Python 3.9+):
    result = await asyncio.to_thread(blocking_io, 0.2)

    # Lower-level equivalent using the loop's default ThreadPoolExecutor:
    loop = asyncio.get_running_loop()
    result2 = await loop.run_in_executor(None, blocking_io, 0.2)
    print(result, result2)


asyncio.run(main())
```

**Important sizing detail:** Passing `None` to `run_in_executor` (or calling `asyncio.to_thread`) uses the loop's **default `ThreadPoolExecutor`**, whose max workers is `min(32, (os.process_cpu_count() or 1) + 4)` on Python 3.13+ (or `os.cpu_count()` on earlier versions). If you have high-concurrency blocking calls, create a dedicated `ThreadPoolExecutor(max_workers=64)` and pass it explicitly—or call `loop.set_default_executor(custom_pool)`.

---

### 3.12 `asyncio.Runner` and Multiple Loops

Every `asyncio.run(coro)` call **creates a brand-new event loop, runs the coroutine, closes the default executor, and destroys the loop**. If you call `asyncio.run()` 100 times in a CLI tool or test suite, you pay that setup/teardown cost 100 times and lose any loop-bound state between calls.

**`asyncio.Runner` (Python 3.11+)** lets you keep **one persistent event loop** across multiple synchronous-to-async calls:

```python
import asyncio


async def fetch_step(n: int) -> int:
    await asyncio.sleep(0.05)
    return n * 2


with asyncio.Runner() as runner:
    a = runner.run(fetch_step(10))
    b = runner.run(fetch_step(20))
    print(a + b)  # 60, both ran on the SAME loop!
```

**Multiple loops:** You can have **at most one running event loop per OS thread**, but different threads can each run their own independent event loop (e.g., via `asyncio.Runner` in each thread). Never share `asyncio` objects (`Queue`, `Lock`, `Task`) across different loops.

---

### 3.13 Eager Task Execution (`asyncio.eager_task_factory`)

Normally, `asyncio.create_task(coro)` puts the new `Task` on the **ready queue** and does *not* start running `coro` until the current task yields.

Often, a coroutine hits a cache and returns immediately *without ever awaiting I/O*. Creating a `Task`, queuing it, and context-switching later is wasted work.

**Python 3.12+** introduced **`asyncio.eager_task_factory`**: when you call `create_task(coro)`, it runs `coro` **synchronously right away** up to its first blocking `await` (or completion!). If `coro` finishes without suspending, it never even touches the ready queue.

```python
import asyncio


async def cached_lookup(key: str) -> str:
    return f"cached:{key}"  # No await! Finishes immediately.


async def main() -> None:
    loop = asyncio.get_running_loop()
    loop.set_task_factory(asyncio.eager_task_factory)

    task = asyncio.create_task(cached_lookup("user:1"))
    print("Already done immediately?", task.done())  # True!
    print(await task)


asyncio.run(main())
```

---

### 3.14 Comparison with the Node.js and `libuv` Event Loop

If you have used JavaScript / Node.js, here is how Python's `asyncio` compares:

| Aspect | Python `asyncio` | Node.js (`libuv`) |
| :--- | :--- | :--- |
| **Loop lifecycle** | Explicit (`asyncio.run()` / `Runner`) | Implicit (starts automatically on script launch) |
| **Loop phases** | 1 unified tick: ready queue + expired timers + selector I/O | 6 distinct phases (`timers` → `pending` → `idle` → `poll` → `check` → `close`), plus `nextTick` / microtask queues |
| **Async syntax** | `async`/`await` + explicit `Task`s | `async`/`await` + `Promise`s (always eager on creation!) |
| **Default task start** | Lazy (scheduled on ready queue unless `eager_task_factory`) | Eager (executor function in `new Promise(...)` runs immediately) |
| **Thread pool** | `ThreadPoolExecutor` (`to_thread` / `run_in_executor`) | `libuv` thread pool (`UV_THREADPOOL_SIZE`, default 4) for `fs`, DNS, crypto |
| **C acceleration** | Optional (`uvloop` wraps `libuv`) | Built-in (`libuv` is the default) |

---

## 4. Visual Architecture: One Tick of the `asyncio` Event Loop

```mermaid
flowchart TD
    Start["Start of Loop Tick"] --> MoveTimers["Move expired timers from Timer Heap to Ready Queue"]
    MoveTimers --> RunReady["Run all callbacks currently in Ready Queue (FIFO)"]
    RunReady --> CheckReady{"Are there new callbacks or stopping?"}
    CheckReady -- "Yes" --> PollZero["Selector poll with timeout = 0 (non-blocking)"]
    CheckReady -- "No" --> CalcTimeout["Compute timeout = next timer deadline (or None)"]
    CalcTimeout --> PollWait["OS Selector blocks until I/O ready or timeout (epoll / kqueue / IOCP)"]
    PollZero --> EnqueueIO["Enqueue I/O callbacks into Ready Queue"]
    PollWait --> EnqueueIO
    EnqueueIO --> Start
```

---

## 5. Real-World Backend Example: Thread-Safe Bridge + Loop Lag Monitor + `uvloop`

In production AI or web backends, you often run an async server (`FastAPI`/`uvicorn` or `aiohttp`), monitor loop lag, and occasionally receive callbacks from synchronous C/thread libraries.

```python
import asyncio
import time
from concurrent.futures import ThreadPoolExecutor


def legacy_cpu_or_sync_sdk(payload: str) -> str:
    """Simulates a blocking third-party SDK call."""
    time.sleep(0.05)
    return payload.upper()


async def lag_watchdog(threshold_ms: float = 25.0) -> None:
    """Continuously samples event loop lag."""
    interval = 0.5
    while True:
        t0 = time.perf_counter()
        await asyncio.sleep(interval)
        lag_ms = (time.perf_counter() - t0 - interval) * 1000
        if lag_ms > threshold_ms:
            print(f"[ALERT] Event loop lag spiked to {lag_ms:.1f} ms")


async def main() -> None:
    loop = asyncio.get_running_loop()
    loop.set_task_factory(asyncio.eager_task_factory)
    loop.slow_callback_duration = 0.05

    watchdog = asyncio.create_task(lag_watchdog())
    try:
        with ThreadPoolExecutor(max_workers=4) as pool:
            results = await asyncio.gather(
                loop.run_in_executor(pool, legacy_cpu_or_sync_sdk, "alpha"),
                loop.run_in_executor(pool, legacy_cpu_or_sync_sdk, "beta"),
            )
            print("Offloaded results:", results)
    finally:
        watchdog.cancel()
        await asyncio.gather(watchdog, return_exceptions=True)


if __name__ == "__main__":
    # On Linux/macOS with uvloop installed:
    # import uvloop; asyncio.run(main(), loop_factory=uvloop.new_event_loop)
    asyncio.run(main())
```

---

## 6. Common Pitfalls & Anti-Patterns

- **Calling `loop.call_soon` from another thread:** Always use `loop.call_soon_threadsafe(...)` or `asyncio.run_coroutine_threadsafe(...)`. Calling `call_soon` across threads will fail to wake a sleeping selector.
- **Forgetting `await writer.drain()` on streams:** Writing in a tight loop without `drain()` buffers gigabytes in RAM if the peer reads slowly.
- **Calling `asyncio.run()` inside an already-running loop:** Raises `RuntimeError: asyncio.run() cannot be called from a running event loop`. Use `await` directly, or offload to a worker thread if integrating sync code.
- **Sharing `asyncio` primitives across loops:** An `asyncio.Queue` or `asyncio.Lock` created on Loop A cannot be awaited on Loop B (raises `RuntimeError: ... is bound to a different event loop`).
- **Ignoring slow-callback warnings:** Turning off `PYTHONASYNCIODEBUG` without fixing the blocking call hides latency spikes that will hit all concurrent users under load.

---

## 7. Quick Cheat Sheet

| Concept / API | Purpose | Key Rule |
| :--- | :--- | :--- |
| `loop.call_soon(fn, *args)` | Run `fn` on next tick (ready queue) | Same thread only |
| `loop.call_later(delay, fn, *args)` | Run `fn` after `delay` seconds | Uses `loop.time()` monotonic clock |
| `loop.call_soon_threadsafe(fn, *args)` | Schedule `fn` from another thread | Wakes selector via self-pipe |
| `asyncio.open_connection` / `start_server` | High-level TCP streams | Always pair `writer.write()` with `await writer.drain()` |
| `asyncio.to_thread(fn, *args)` | Offload blocking call to thread pool | Python 3.9+; uses default `ThreadPoolExecutor` |
| `asyncio.Runner(loop_factory=...)` | Reuse one loop across multiple `.run()` calls | Python 3.11+ (including `loop_factory`); `asyncio.run(loop_factory=...)` in 3.12+ |
| `asyncio.eager_task_factory` | Run new `Task`s immediately until first suspend | Python 3.12+; reduces overhead for fast paths |
| `PYTHONASYNCIODEBUG=1` | Detect slow callbacks & unawaited coroutines | Default threshold: `0.1s` |

---

## 8. Practice Exercises

1. **Ready Queue vs. Timers:** Write a script using `loop.call_soon`, `loop.call_later(0, ...)`, and `loop.call_at(loop.time() + 0.05, ...)` and predict the exact print order before running it.
2. **Thread-to-Loop Bridge:** Spawn a `threading.Thread` that pushes 5 numbers into an `asyncio.Queue` using `loop.call_soon_threadsafe(queue.put_nowait, n)` and `None` as a sentinel, while an async consumer prints them.
3. **Lag Detector Test:** Run `lag_watchdog()` alongside a task that calls `time.sleep(0.3)` directly, then fix it using `asyncio.to_thread(time.sleep, 0.3)` and observe the lag drop to ~0 ms.
4. **TCP Line Echo:** Extend the `start_server` example so it counts how many lines each client sent and replies `"BYE <count>\n"` when the client sends `"QUIT\n"`.

---

## 9. Mastery Checkpoint

Before moving on to Chapter 8, make sure you can answer **yes** to every item:

- [ ] Can I explain what happens in one tick of the `asyncio` event loop (ready queue, timer heap, OS selector)?
- [ ] Do I know why `epoll` / `kqueue` / IOCP scale to tens of thousands of connections while `select` does not?
- [ ] Can I trace how `await future` suspends a `Task` via `send()`, attaches `add_done_callback`, and resumes on `set_result()`?
- [ ] Do I know when to use Streams (`open_connection`, `start_server`) vs. Transports & Protocols?
- [ ] Can I safely wake an event loop from another thread using `call_soon_threadsafe`?
- [ ] Can I detect blocking calls using `PYTHONASYNCIODEBUG=1`, `slow_callback_duration`, and a loop lag monitor?
- [ ] Do I know how to configure `uvloop` with `loop_factory`, reuse loops with `asyncio.Runner`, and enable `asyncio.eager_task_factory`?

---

> **Next:** [Chapter 8: Advanced Async Patterns →](./ch08-advanced-async-patterns.md)
