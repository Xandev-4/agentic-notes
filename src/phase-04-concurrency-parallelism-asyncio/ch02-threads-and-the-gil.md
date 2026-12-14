# Chapter 2: Threads and the Global Interpreter Lock

> **Navigation:** [← Chapter 1: Execution Models](./ch01-execution-models.md) | [Phase 4 Home](./README.md) | [Chapter 3: Thread Synchronisation and Thread-Safe Design →](./ch03-thread-synchronisation-and-thread-safe-design.md)

---

## 1. Introduction

Python's `threading` module lets you run multiple OS-managed threads inside a **single process**, sharing the same memory space. In languages like C++, Java, or Go, spawning 4 threads on a 4-core CPU lets all 4 threads crunch numbers in parallel at 4× speed.

In standard CPython, however, there is a famous twist: **the Global Interpreter Lock (GIL)**. Because of the GIL, spinning up 4 threads for pure-Python math gives you **zero** speedup—and often makes your code slightly *slower*! Yet for network requests, database queries, and file I/O, Python threads work wonderfully.

Understanding *why* the GIL exists, *when* it is released, and how modern Python (**3.13t / 3.14t** free-threaded builds and **3.14** `concurrent.interpreters`) is evolving beyond it will save you from the most common performance mistake in Python backend engineering.

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **Execution models** ([Chapter 1](./ch01-execution-models.md)) — concurrency vs. parallelism, CPU-bound vs. I/O-bound, blocking operations.
- **Functions, classes, and exceptions** (Phase 1 & Phase 2) — passing `args`/`kwargs`, `try`/`except`.
- **Reference counting & object memory** (Phase 2) — knowing that Python objects live on the heap and are tracked by reference counts.

---

## 3. Simple Point-by-Point Explanations

### 3.1 `threading.Thread`, `start()`, `join()`, and Daemon Threads

An OS **thread** is an independent path of execution inside your program's process. All threads in the same process share the same memory (global variables, heap objects, open file descriptors—OS handles for open files and network sockets), while each thread has its own **call stack** and local variables.

```python
import threading
import time


def worker(name: str, seconds: float) -> None:
    print(f"[{name}] starting on {threading.current_thread().name}")
    time.sleep(seconds)
    print(f"[{name}] done!")


t1 = threading.Thread(target=worker, args=("job-1", 1.0), name="Worker-1")
t2 = threading.Thread(target=worker, kwargs={"name": "job-2", "seconds": 0.5}, name="Worker-2")

t1.start()  # Spawns the OS thread and calls worker() inside it
t2.start()

t1.join()   # Main thread waits here until t1 finishes
t2.join()   # Main thread waits here until t2 finishes
print("All workers finished!")
```

**Four essential rules for `threading.Thread`:**
1. **Always call `.start()`, NEVER `.run()` directly:** Calling `t1.run()` runs `worker()` synchronously on the *current* thread instead of launching a new OS thread.
2. **`.join(timeout=None)` waits for completion:** Without `.join()`, the main thread races ahead to `print("All workers finished!")` while `t1` and `t2` are still running in the background. Passing `timeout=2.0` returns after 2 seconds even if the thread is still alive (check `t1.is_alive()` afterward).
3. **Daemon vs. Non-Daemon Threads (`daemon=True` vs. `daemon=False`):**
   - **Non-daemon (`daemon=False`, the default):** Python **will not exit** until all non-daemon threads finish, even if the main thread reaches the end of the script.
   - **Daemon (`daemon=True`):** A background helper thread. When the main thread (and all non-daemon threads) finish, the Python process exits immediately and **abruptly kills** any remaining daemon threads without running `finally` blocks or flushing files!
   - *Rule of thumb:* Use `daemon=True` only for expendable background tasks (e.g., periodic heartbeat metrics) where abrupt termination is harmless; otherwise, use non-daemon threads and shut them down cleanly.

---

### 3.2 What Is the GIL and Why Does It Exist?

**Everyday Analogy: One Shared Kitchen Knife**
Imagine a kitchen with **4 chefs** (4 CPU threads) and **4 cutting boards** (4 CPU cores)—but there is only **one shared kitchen knife** (the **GIL**).
- Even though 4 chefs are standing ready, **only the chef currently holding the knife** can chop Python objects at any given instant.
- If Chef A needs to wait for the oven timer (blocking I/O), they put the knife down on the counter so Chef B can pick it up and chop.
- If all 4 chefs only want to chop carrots nonstop (pure-Python CPU work), they spend all their time passing one knife back and forth—they can never chop faster than 1 chef!

**Exact Definition:**
The **Global Interpreter Lock (GIL)** is a **mutex** (*mutual exclusion lock*) inside standard **CPython** (the reference implementation of Python) that allows **only one thread to execute Python bytecode at a time**, even on a multi-core CPU.

**Why did Guido van Rossum add it in 1992?**
- Early CPUs were single-core, and adding fine-grained locks to every Python object would have slowed down single-threaded Python significantly and caused deadlocks.
- A single global lock made **single-threaded Python fast** and made **C extensions** (like early wrappers around C libraries) dead-simple to write safely.

---

### 3.3 What the GIL Protects (Reference Counts and Interpreter State)

Why would two threads executing Python bytecode simultaneously crash CPython without a GIL?

1. **Reference Counting (`ob_refcnt`):** Every Python object in CPython has an integer reference count tracking how many variables point to it. When an object's refcount hits `0`, CPython immediately frees its memory.
   - Without the GIL, two threads running `Py_INCREF(obj)` / `Py_DECREF(obj)` at the same time would suffer a **race condition** on that integer—either leaking memory forever (refcount never reaches 0) or **freeing an object while the other thread is still using it** (use-after-free segfault!).
2. **Global Interpreter State:** CPython maintains shared internal structures—the garbage collector's tracked object lists, interned strings, `sys.modules`, type caches, and memory allocator arenas. The GIL keeps all of those internally consistent.

> **Crucial Warning:** The GIL protects **CPython's internal C memory**, **NOT your application logic**! A Python statement like `counter += 1` compiles into multiple bytecode instructions (`LOAD_GLOBAL`, `LOAD_CONST`, `BINARY_OP`, `STORE_GLOBAL`). The GIL can switch threads *between* those bytecode instructions, corrupting `counter`! You still need `threading.Lock` for shared mutable data (Chapter 3).

---

### 3.4 The GIL Switch Interval (`sys.setswitchinterval`)

If Thread A is running an infinite `while True:` pure-Python loop, how does Thread B ever get a turn?

CPython uses **cooperative/timed GIL yielding** controlled by a **switch interval**:
- Default interval: **`0.005` seconds (5 milliseconds)**, readable via `sys.getswitchinterval()`.
- When Thread A has held the GIL for `5 ms` *and* another thread is waiting for the GIL, CPython's bytecode evaluation loop triggers an "eval breaker" (a periodic flag checked between bytecode instructions), forcing Thread A to **drop the GIL**, signal waiting threads, and try to re-acquire it.
- You can tune it with `sys.setswitchinterval(seconds)`:
  - **Too small** (e.g., `0.0001`): Threads spend huge amounts of CPU time context-switching (saving one thread's CPU state and loading another's) and fighting over the GIL.
  - **Too large** (e.g., `0.5`): Background threads (like a UI or health-check thread) feel laggy waiting up to 500 ms for a turn.

```python
import sys

print("Default switch interval:", sys.getswitchinterval(), "seconds")  # 0.005
```

---

### 3.5 GIL Release During I/O and Inside C Extensions

The GIL does **not** stay locked during every operation! CPython explicitly **releases the GIL** whenever a thread is about to wait on the OS or run pure C computation that doesn't touch Python objects:

1. **Blocking I/O:** Network calls (`socket.recv`, `socket.send`), `time.sleep()`, file reads/writes (`os.read`, `os.write`), and `subprocess` waits all wrap the OS syscall in `Py_BEGIN_ALLOW_THREADS` ... `Py_END_ALLOW_THREADS` macros in C (CPython's C-API macros that temporarily release and re-acquire the GIL). While the OS waits for the disk or network, **other Python threads run freely**.
2. **C Extensions (NumPy, Hashing, Compression):** Libraries written in C/C++/Rust—such as **NumPy** (matrix math), **`hashlib`** (SHA-256/MD5 on large buffers), **`zlib`/`gzip`**, and **`cryptography`**—unpack the raw C data pointer, **release the GIL**, crunch the bytes in C across multiple threads simultaneously, and re-acquire the GIL only when returning the Python result object.

```mermaid
sequenceDiagram
    participant T1 as "Thread 1 (Python)"
    participant GIL as "GIL (Single Mutex)"
    participant OS as "OS / C Extension"
    participant T2 as "Thread 2 (Python)"

    T1->>GIL: "Acquire GIL"
    Note over T1: "Runs Python bytecode"
    T1->>GIL: "Release GIL before blocking I/O"
    T1->>OS: "socket.recv() or numpy.dot()"
    T2->>GIL: "Acquire GIL (runs immediately!)"
    Note over T2: "Runs Python bytecode while T1 waits"
    OS-->>T1: "Data ready / C math done"
    T2->>GIL: "Yields GIL (I/O or 5ms interval)"
    T1->>GIL: "Re-acquire GIL and resume"
```

---

### 3.6 Why Threads Help I/O-Bound Code but Not CPU-Bound Pure Python

Now the puzzle pieces click together:
- **I/O-Bound Code + Threads = Big Win:** Suppose 10 threads each call an LLM API that takes `1.0 s` to respond. Thread 1 sends its HTTP request and immediately **releases the GIL** while waiting for the socket. Threads 2–10 do the exact same thing within milliseconds. Total wall-clock time: **~1.0 s** instead of `10.0 s`.
- **CPU-Bound Pure Python + Threads = No Win (Often Slower!):** Suppose 4 threads each run a pure-Python `sum(i*i for i in range(10_000_000))` loop. None of them ever do I/O, so they **never release the GIL voluntarily**. Every `5 ms`, they fight over the GIL, pay OS context-switch costs, and run **one at a time**—taking *as long or longer* than 1 thread!

---

### 3.7 Thread-Local Storage (`threading.local`)

Sometimes you want a variable that looks global to your helper functions, **but holds a separate, private value for each thread** (e.g., a per-thread database connection, a current request's trace ID, or a non-thread-safe buffer).

`threading.local()` creates an object whose attributes are isolated per thread:

```python
import threading

request_ctx = threading.local()


def log(msg: str) -> None:
    # Reads the attribute belonging ONLY to the calling thread
    print(f"[req={request_ctx.trace_id}] {msg}")


def handle_request(trace_id: str) -> None:
    request_ctx.trace_id = trace_id
    log("processing")


t1 = threading.Thread(target=handle_request, args=("req-AAA",))
t2 = threading.Thread(target=handle_request, args=("req-BBB",))
t1.start(); t2.start()
t1.join(); t2.join()
```

*(Note: For `asyncio` coroutines running on the same thread, `threading.local()` is shared across all coroutines! Use `contextvars.ContextVar` for async-safe context—covered in Chapter 8.)*

---

### 3.8 Thread Lifecycle, Names, and Exceptions (`threading.excepthook`)

**Thread Lifecycle:**
1. **New:** `t = threading.Thread(...)` — object created in Python, no OS thread exists yet (`t.is_alive() == False`, `t.ident is None`).
2. **Runnable / Running:** After `t.start()`, the OS thread is alive (`t.is_alive() == True`, `t.ident` [Python's internal thread ID] and `t.native_id` [the OS kernel thread ID] are assigned).
3. **Blocked:** Waiting on I/O, `time.sleep()`, `Lock.acquire()`, or the GIL.
4. **Terminated:** `target` returns or raises an unhandled exception (`t.is_alive() == False`). **You cannot call `.start()` on the same `Thread` object twice**—doing so raises `RuntimeError`.

**Useful Inspection Helpers:**
- `threading.current_thread()` — returns the `Thread` object for the caller.
- `threading.main_thread()` — returns the main `Thread`.
- `threading.active_count()` and `threading.enumerate()` — count or list all currently alive `Thread` objects.
- `t.name` — human-readable name (always name your threads in production so logs and stack traces are readable!).

**Exceptions Inside Threads (`threading.excepthook`):**
If a worker thread raises an unhandled exception, **it does NOT crash the main thread** and cannot be caught by a `try/except` in the main thread! By default, Python prints the traceback to `sys.stderr` and the thread quietly dies.

Since Python 3.8, you can install a global **`threading.excepthook`** to log, alert, or record thread crashes cleanly:

```python
import threading


def handle_thread_exception(args: threading.ExceptHookArgs) -> None:
    thread_name = args.thread.name if args.thread else "<unknown>"
    print(
        f"ALERT: Thread {thread_name!r} crashed with "
        f"{args.exc_type.__name__}: {args.exc_value}"
    )


threading.excepthook = handle_thread_exception


def buggy_worker() -> None:
    raise ValueError("bad payload")


t = threading.Thread(target=buggy_worker, name="PayloadWorker")
t.start()
t.join()
```

---

### 3.9 Thread Creation Overhead

Threads are lighter than OS processes, **but they are not free**:
- Each OS thread allocates its own **call stack** (typically **1–8 MB** of virtual memory on Linux/macOS, configurable via `threading.stack_size()`), plus kernel scheduling structures.
- Spawning and destroying thousands of short-lived threads per second burns CPU in kernel syscalls and risks `RuntimeError: can't start new thread` or OOM (*Out of Memory*, causing the OS to kill the process) under heavy traffic.
- **Solution:** Reuse a bounded number of threads via `concurrent.futures.ThreadPoolExecutor` (Chapter 5), or use `asyncio` (Chapter 6) when you need 10,000+ concurrent I/O connections.

---

### 3.10 Free-Threaded CPython (PEP 703) and Its Current Status

> **Deep Dive (Optional / Skim for Now):** **Free-Threaded Python (`python3.13t` / `python3.14t`)**
>
> Historically, removing the GIL failed because reference counting wasn't thread-safe without massive single-threaded slowdowns. **PEP 703 ("Making the Global Interpreter Lock Optional in CPython")** solved this using **biased reference counting**, the **mimalloc** thread-safe allocator, immortal objects, and fine-grained per-object locks (critical sections).
>
> **Current Status (Python 3.13 & 3.14):**
> - **Python 3.13 (Oct 2024):** Introduced **experimental** free-threaded builds (`python3.13t` / `--disable-gil`). Great for testing, not yet recommended as the default production build.
> - **Python 3.14 (Oct 2025):** Promoted free-threaded Python (`python3.14t`) to **officially supported** (PEP 779, Phase II), though the standard GIL build remains the default download for now.
> - **Runtime control:** Check with `sys._is_gil_enabled()`. You can also toggle the GIL on a free-threaded build using `-X gil=0` / `-X gil=1` or the `PYTHON_GIL=0` / `PYTHON_GIL=1` environment variable.
> - **C-Extension Gotcha:** C extensions must explicitly opt in (`Py_MOD_GIL_NOT_USED`). If you `import` an older C extension that hasn't been updated for PEP 703, Python automatically **re-enables the GIL at runtime** and emits a `RuntimeWarning`!

---

### 3.11 Per-Interpreter GIL (PEP 684) and `concurrent.interpreters` (PEP 734)

> **Deep Dive (Optional / Skim for Now):** **Subinterpreters & Per-Interpreter GIL (Python 3.12–3.14)**
>
> Between heavy **OS processes** (slow startup, high RAM) and **threads** (shared memory, single GIL), Python introduced a third path: **multiple isolated Python interpreters inside one OS process**.
>
> - **PEP 684 (Python 3.12):** Gave each subinterpreter its **own independent GIL**. Two subinterpreters running on two threads in the same process can execute pure-Python bytecode **in true parallel on two CPU cores**, without sharing mutable Python objects.
> - **PEP 734 (Python 3.14):** Exposed subinterpreters to everyday Python code via the new standard-library **`concurrent.interpreters`** module (and **`InterpreterPoolExecutor`** in `concurrent.futures`).
> - Think of subinterpreters as lightweight, isolated sandboxes inside one process—faster to spawn and cheaper in RAM than `multiprocessing`, while still avoiding the single-GIL bottleneck even on standard (non-`t`) Python 3.14 builds!

---

## 4. Real-World Backend Example: Benchmark — CPU-Bound Work with Threads vs. Processes

Let's prove the GIL's effect with a real benchmark. We will run a pure-Python CPU-bound function (`count_primes_up_to`) across 4 chunks using:
1. **Sequential** (1 thread, 1 process)
2. **Threads** (`threading.Thread`, 4 threads)
3. **Processes** (`multiprocessing.Process`, 4 processes)

```python
import multiprocessing
import threading
import time


def count_primes(start: int, end: int) -> int:
    """Pure-Python CPU-bound prime counter (holds the GIL)."""
    count = 0
    for n in range(max(2, start), end):
        is_prime = True
        limit = int(n ** 0.5) + 1
        for d in range(2, limit):
            if n % d == 0:
                is_prime = False
                break
        if is_prime:
            count += 1
    return count


RANGES = [
    (2, 150_000),
    (150_000, 300_000),
    (300_000, 450_000),
    (450_000, 600_000),
]


def bench_sequential() -> float:
    t0 = time.perf_counter()
    results = [count_primes(a, b) for a, b in RANGES]
    dt = time.perf_counter() - t0
    print(f"Sequential:       {dt:.3f}s (total primes={sum(results)})")
    return dt


def bench_threads() -> float:
    results = [0] * len(RANGES)

    def worker(idx: int, a: int, b: int) -> None:
        results[idx] = count_primes(a, b)

    t0 = time.perf_counter()
    threads = [
        threading.Thread(target=worker, args=(i, a, b))
        for i, (a, b) in enumerate(RANGES)
    ]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    dt = time.perf_counter() - t0
    print(f"Threads (4x):     {dt:.3f}s (total primes={sum(results)})")
    return dt


def _proc_worker(idx: int, a: int, b: int, q: multiprocessing.Queue) -> None:
    q.put((idx, count_primes(a, b)))


def bench_processes() -> float:
    q: multiprocessing.Queue = multiprocessing.Queue()
    t0 = time.perf_counter()
    procs = [
        multiprocessing.Process(target=_proc_worker, args=(i, a, b, q))
        for i, (a, b) in enumerate(RANGES)
    ]
    for p in procs:
        p.start()
    for p in procs:
        p.join()
    results = [q.get()[1] for _ in RANGES]
    dt = time.perf_counter() - t0
    print(f"Processes (4x):   {dt:.3f}s (total primes={sum(results)})")
    return dt


if __name__ == "__main__":  # Required for multiprocessing — explained in Chapter 4
    seq_t = bench_sequential()
    thr_t = bench_threads()
    prc_t = bench_processes()
    print(f"\nThread speedup:  {seq_t / thr_t:.2f}x")
    print(f"Process speedup: {seq_t / prc_t:.2f}x")
```

**Typical Output (on a 4+ core machine with standard GIL Python):**
```text
Sequential:       1.420s (total primes=49098)
Threads (4x):     1.465s (total primes=49098)
Processes (4x):   0.410s (total primes=49098)

Thread speedup:  0.97x
Process speedup: 3.46x
```

**Takeaway:** Under the standard GIL, 4 threads achieved **0.97×** (slightly slower than 1 thread!), whereas 4 processes achieved **3.46×** true parallel speedup! *(Try running this exact script on `python3.14t` to see threads match processes!)*

---

## 5. Common Pitfalls & Anti-Patterns

1. **Calling `t.run()` instead of `t.start()`:** Runs the function on the main thread synchronously instead of spawning a new thread.
2. **Thinking the GIL makes your code thread-safe:** The GIL only protects CPython's internal memory. Multi-step operations like `balance += 1` or `if key not in d: d[key] = val` still have race conditions!
3. **Using threads for pure-Python CPU work (on standard GIL builds):** Wastes memory and adds GIL contention with zero speedup.
4. **Ignoring unhandled thread exceptions:** Without `threading.excepthook` (or `ThreadPoolExecutor` futures), a thread can crash silently in the background while your main app keeps running unaware.
5. **Leaving non-daemon threads hanging on shutdown:** If a worker thread blocks forever on `queue.get()` with `daemon=False`, pressing `Ctrl+C` or exiting `main()` may hang your process indefinitely.

---

## 6. Quick Cheat Sheet

| Feature / API | Purpose | Key Detail |
| :--- | :--- | :--- |
| `threading.Thread(target, args, name, daemon)` | Define an OS thread | Call `.start()`, never `.run()`. |
| `.join(timeout=None)` | Wait for thread to finish | Check `.is_alive()` if using a timeout. |
| `daemon=True` | Background thread killed on exit | Skips `finally` blocks on process exit. |
| `sys.getswitchinterval()` / `setswitchinterval(s)` | GIL yield timer | Default `0.005` s (5 ms). |
| `threading.local()` | Per-thread private attributes | Not coroutine-safe; use `contextvars` for `asyncio`. |
| `threading.excepthook` | Catch uncaught thread exceptions | Added in Python 3.8. |
| `sys._is_gil_enabled()` | Check if GIL is active | Available on **all** Python 3.13+ builds (`True` on standard builds; `False` on free-threaded `3.13t`/`3.14t`). |
| `concurrent.interpreters` | Subinterpreters with per-interpreter GIL | Added in Python 3.14 (PEP 734). |

---

## 7. Practice Exercises

1. **I/O Speedup with Threads:** Write a script that simulates fetching 8 URLs (using `time.sleep(0.4)`), first sequentially and then with 8 `threading.Thread` objects. Verify the speedup is roughly 8×.
2. **Thread Crash Monitor:** Install a custom `threading.excepthook` that appends `(thread_name, exc_type, exc_value)` to a list, spawn 3 threads where 1 raises `RuntimeError("boom")`, join them all, and assert that your monitor captured the crash.
3. **Thread-Local Request ID:** Create a `threading.local()` object `ctx` and launch 5 threads that each set `ctx.user_id` to a different value, `time.sleep(0.05)`, and then print `ctx.user_id`. Confirm no thread overwrites another thread's `user_id`.

---

## 8. Mastery Checkpoint

Before moving on to Chapter 3, make sure you can answer **yes** to every item:

- [ ] Can I create, start, name, join, and configure daemon `threading.Thread` objects?
- [ ] Can I explain what the GIL is (shared kitchen knife analogy), why it exists, and what it protects (`ob_refcnt` and interpreter state)?
- [ ] Do I know what `sys.setswitchinterval()` controls and why the GIL is released during I/O and C extensions?
- [ ] Can I explain why threads speed up I/O-bound Python but not CPU-bound pure Python?
- [ ] Can I use `threading.local()` and `threading.excepthook`, and explain thread creation overhead?
- [ ] Do I know the high-level status of free-threaded Python (PEP 703, `3.13t`/`3.14t`) and subinterpreters (PEP 684 & PEP 734 `concurrent.interpreters` in 3.14)?

---

> **Next:** [Chapter 3: Thread Synchronisation and Thread-Safe Design →](./ch03-thread-synchronisation-and-thread-safe-design.md)
