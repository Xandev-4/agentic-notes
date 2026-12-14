# Chapter 4: Multiprocessing and Process Pools

> **Navigation:** [← Chapter 3: Thread Synchronisation and Thread-Safe Design](./ch03-thread-synchronisation-and-thread-safe-design.md) | [Phase 4 Home](./README.md) | [Chapter 5: Executors and concurrent.futures →](./ch05-executors-and-concurrent-futures.md)

---

## 1. Introduction

In Chapters 2 and 3, you saw that standard Python threads share one memory space and one **Global Interpreter Lock (GIL)**. That makes threads great for waiting on I/O, but useless for speeding up heavy CPU math on multiple cores (unless you use a free-threaded build or C extensions that release the GIL).

**Multiprocessing** solves this by launching **separate Python processes**. Each process has its own OS memory space, its own Python interpreter, and **its own GIL**—meaning 8 processes can genuinely burn 8 CPU cores at 100% in parallel.

In this chapter, you will learn:
- How `multiprocessing.Process` works and why processes are **isolated** from each other.
- The three start methods (`fork`, `spawn`, `forkserver`), and why **Python 3.14** changed the POSIX default away from `fork` to `forkserver`.
- How to fan out work with `multiprocessing.Pool` (`map`, `imap_unordered`, `starmap`).
- How processes talk to each other using `Queue`, `Pipe`, `shared_memory`, `Value`/`Array`, and `Manager`.
- Pickling limits, the `if __name__ == "__main__":` guard, fork safety, and zombie processes.
- How to run external programs safely with `subprocess`, and how process workers power `gunicorn`, Joblib, Dask, and Ray.

---

## 2. Prerequisites

- [Chapter 1: Execution Models](./ch01-execution-models.md) — CPU-bound vs. I/O-bound, processes vs. threads.
- [Chapter 2: Threads and the GIL](./ch02-threads-and-the-gil.md) — why the GIL blocks multi-core CPU parallelism in standard threads.
- [Chapter 3: Thread Synchronisation and Thread-Safe Design](./ch03-thread-synchronisation-and-thread-safe-design.md) — `Queue` and producer-consumer concepts.

---

## 3. Simple Point-by-Point Explanations

### 3.1 `multiprocessing.Process`

**Analogy:** Threads are **chefs sharing one kitchen**—they can grab each other's bowls, but they bump into each other at the stove (the GIL). Processes are **separate food trucks** parked side by side—each truck has its own stove, its own fridge, and its own ingredients. No bumping, true parallelism, but handing an ingredient from one truck to another requires passing it out the window!

**Exact Definition:** `multiprocessing.Process` spawns a brand-new OS process with its own Python interpreter and isolated virtual memory.
- If a child process modifies a global list or variable, the parent process **does not see the change**.
- API mirrors `threading.Thread`: `p = Process(target=fn, args=(...,))`, `p.start()`, `p.join()`, `p.pid`, `p.exitcode`.

---

### 3.2 Start Methods: `fork`, `spawn`, and `forkserver`

How does the OS create that new Python process? Python supports three **start methods** (configured via `multiprocessing.set_start_method(...)` or `multiprocessing.get_context(...)`):

| Start Method | Everyday Analogy | How It Works | Speed & Safety |
| :--- | :--- | :--- | :--- |
| **`fork`** | **Photocopying** a chef's entire kitchen mid-recipe | Copies the parent process's memory (Copy-on-Write) without re-importing modules. | **Fastest**, POSIX-only, **unsafe if the parent has active threads**. |
| **`spawn`** | Building a **brand-new food truck** from scratch | Starts a fresh Python interpreter, imports your module, and runs only what's needed. | **Slowest startup**, works everywhere (Windows, macOS, Linux), **safest**. |
| **`forkserver`** | A **clean template truck** parked at the start of the day | Starts one clean, single-threaded server process early; new workers `fork` from that clean server. | **Fast startup + fork-safe**, POSIX-only. |

**Platform Defaults (Crucial Python 3.13 / 3.14 Change!):**
- **Windows & macOS:** Default is **`spawn`** (macOS switched from `fork` to `spawn` in Python 3.8 because Apple's system frameworks crash after `fork`).
- **Linux / POSIX:**
  - Through **Python 3.13**, the default was `fork` (with a `DeprecationWarning` when `fork` was called in a multi-threaded process).
  - **In Python 3.14, the POSIX default changed from `fork` to `forkserver`** (or `spawn` on platforms without `forkserver` support) to eliminate silent deadlocks in multi-threaded apps!

> **Best Practice:** Always use `ctx = multiprocessing.get_context("spawn")` (or `"forkserver"`) explicitly instead of relying on global defaults, especially inside libraries.

---

### 3.3 `Pool`: `map`, `imap_unordered`, `starmap`

Creating 10,000 processes for 10,000 tasks would crash your machine. Instead, create a **fixed pool** of worker processes (usually `os.process_cpu_count()` in Python 3.13+, or `os.cpu_count()` in older versions) and reuse them.

```python
from multiprocessing import Pool

def square(x: int) -> int:
    return x * x

if __name__ == "__main__":
    with Pool(processes=4) as pool:
        results = pool.map(square, [1, 2, 3, 4, 5])
```

Key `Pool` methods:
- **`pool.map(func, iterable, chunksize=None)`:** Splits `iterable` into chunks, sends them to workers, and blocks until **all** results are ready in the **original order**.
- **`pool.imap_unordered(func, iterable, chunksize=1)`:** Returns a **lazy iterator** that yields each result **the instant any worker finishes**, regardless of input order. Great for streaming progress bars and low memory usage when inputs have uneven runtimes!
- **`pool.starmap(func, iterable_of_tuples)`:** Like `map`, but unpacks each tuple as multiple arguments: `func(*args)` (e.g., `pool.starmap(pow, [(2, 3), (4, 2)])`).

> **Note on `chunksize`:** For 1,000,000 tiny items, `chunksize=1` (the default for `imap_unordered`) sends 1,000,000 separate IPC messages, making it slower than single-threaded Python! Set `chunksize=1000` (or let `map` auto-chunk) to batch work.

---

### 3.4 Inter-Process Communication: `Queue` and `Pipe`

Because processes cannot read each other's variables, they communicate over OS channels:

```mermaid
flowchart LR
    P1["Parent Process (Own Memory)"] -->|"put(msg) / send()"| IPC["OS Channel: Queue / Pipe"]
    IPC -->|"get() / recv()"| P2["Worker Process (Own Memory)"]
    P1 <-->|"Direct RAM read/write"| SHM["shared_memory / Value / Array"]
    P2 <-->|"Direct RAM read/write"| SHM
```

- **`multiprocessing.Queue`:** Just like `queue.Queue`, but safe across **processes**. Uses an underlying OS pipe plus a background feeder thread and process-safe locks. Great for **many producers / many consumers**.
- **`multiprocessing.Pipe(duplex=True)`:** Returns a pair `(conn1, conn2)` of connection objects for **point-to-point** communication between **two** processes. Faster and lighter than `Queue`, but not safe if multiple processes read/write the same end simultaneously.

---

### 3.5 Shared Memory (`shared_memory`, `Value`, `Array`)

Passing a 500 MB NumPy array through a `Queue` forces Python to **pickle, copy through OS pipes, and unpickle** 500 MB—wasting time and doubling RAM.

**Analogy:** Instead of mailing photocopies of a giant blueprint back and forth, both food trucks walk over to a **shared bulletin board** in the parking lot.

- **`multiprocessing.Value(typecode, val)` & `Array(typecode, seq)`:** Share simple C-typed numbers or arrays (e.g., `Value('i', 0)` for a C `int`, `Array('d', [1.0, 2.0])` for C `double`s). Includes a built-in `lock=True` by default (`with counter.get_lock(): counter.value += 1`).
- **`multiprocessing.shared_memory.SharedMemory` (Python 3.8+):** Allocates a raw named block of OS RAM that any process can attach to by name—ideal for **zero-copy** sharing of large binary buffers or NumPy arrays (`np.ndarray(..., buffer=shm.buf)`). Always call `shm.close()` in every process and `shm.unlink()` **once** when finished so the OS frees the RAM!

---

### 3.6 `Manager` Objects

**Analogy:** A **central concierge desk** running in its own dedicated process. Workers send requests (*"Hey concierge, set `status['job1'] = 'done'`"*), and the concierge updates its `dict` or `list`.

**Exact Definition:** `multiprocessing.Manager()` starts a background server process that holds real Python objects (`manager.dict()`, `manager.list()`, `manager.Lock()`) and hands out **proxy objects** to workers.
- **Pros:** Very convenient when you need a shared Python `dict` or `list` of arbitrary objects.
- **Cons:** Every read/write is a **network-style IPC round-trip** (pickled over a socket/pipe), so it is **orders of magnitude slower** than local memory or `SharedMemory`. Use it for small coordination metadata, never inside tight loops.

---

### 3.7 The Pickling Requirement and Its Limits

When you send a function or data to a `spawn`/`forkserver` worker—or through a `Queue`, `Pipe`, or `Pool`—Python serializes it into bytes using **`pickle`** and deserializes it in the other process.

**What CANNOT be pickled (common errors!):**
- `lambda` functions (`Can't pickle <function <lambda>>`).
- Nested / inner functions defined inside another function.
- Open file handles, network sockets, database connections, or `threading.Lock` objects.
- Unbound instance methods in older patterns or dynamically generated classes.

**Fix:** Define worker functions and dataclasses at the **top level** of a module, and pass **data** (like a file path or URL), not open resources (like an open file object).

---

### 3.8 The `if __name__ == "__main__":` Guard

With `spawn` (Windows, macOS) and `forkserver` (Python 3.14+ Linux), the child process **imports your script** to find the target function.
If your script has top-level code like `p = Process(target=work); p.start()` *outside* `if __name__ == "__main__":`, the child imports the script, tries to spawn *another* child, which imports the script, and so on—causing an infinite **fork/spawn bomb** (`RuntimeError: An attempt has been made to start a new process before the current process has finished its bootstrapping phase`).

**Always** guard process creation with `if __name__ == "__main__":`.

---

### 3.9 Process vs. Thread Overhead

| Dimension | Thread | Process |
| :--- | :--- | :--- |
| **Startup Time** | ~0.05 – 0.2 ms | ~5 – 50+ ms (`spawn` is slowest) |
| **Memory Footprint** | ~8 MB stack (virtual) + shared heap | Full Python interpreter (~15 – 40+ MB RAM each) |
| **Data Sharing** | Direct (same memory) | Explicit IPC (`Queue`, `Pipe`, `SharedMemory`) |
| **Crash Isolation** | One segfault kills the whole app | One worker crashing leaves parent/others alive |
| **Best For** | I/O-bound tasks (network, DB) | CPU-bound tasks (math, parsing, ML, images) |

---

### 3.10 Fork Safety and Threads

> **Deep Dive (Optional / Skim for Now):** Why did Python 3.14 finally abandon `fork` as the POSIX default?
>
> When `fork()` runs, the OS copies **only the calling thread** into the child process—all other threads in the parent simply **vanish** in the child! If one of those vanished threads happened to be holding an internal lock (for example, inside `malloc()`, `logging`, or a C library like OpenSSL/NumPy) at the exact microsecond `fork()` was called, that lock remains **permanently locked** in the child process, with no thread left to ever release it. The child hangs forever! That's why `fork` in a multi-threaded process is fundamentally unsafe, and `forkserver` / `spawn` exist.

---

### 3.11 Zombie Processes and Cleanup

**Analogy:** A child process finishes its shift and clocks out, but its **timecard** stays on the manager's desk until the manager reads the final status and files it away.

**Exact Definition:** When a child process exits, the OS keeps a tiny entry in the process table (holding its PID and exit code) until the parent calls `p.join()` (or `waitpid()`). Until then, the dead child is a **zombie process** (`Z` state in `ps`).
- Always call `p.join()` on every `Process`, and always use `with Pool() as pool:` (or `pool.close(); pool.join()`) so worker processes are cleanly reaped and never leak.

---

### 3.12 The `subprocess` Module: `run`, `Popen`, Pipes, Timeouts, and `shell=True` Risks

Use `multiprocessing` to run **Python functions** in parallel; use **`subprocess`** to run **external CLI programs** (like `ffmpeg`, `git`, `rg`, or `curl`).

- **`subprocess.run(args, ...)` (High-level, use 95% of the time):**
  Runs the command, waits for it to finish, and returns a `CompletedProcess`:

```python
import subprocess

res = subprocess.run(
    ["ls", "-la", "/tmp"],
    capture_output=True,
    text=True,
    timeout=5,
    check=True,  # Raises CalledProcessError on non-zero exit code
)
print(res.stdout)
```
- **`subprocess.Popen(args, ...)` (Low-level, non-blocking):**
  Use when you need to stream stdout line-by-line while the process runs, or pipe output from one command into another (`p1.stdout` → `p2.stdin`). Always call `p.wait()` or use `with subprocess.Popen(...) as p:`.
- **Timeouts:** Always pass `timeout=...` to `run()` or `p.communicate(timeout=...)` so a hung external command cannot freeze your backend forever (raises `subprocess.TimeoutExpired`).
- **Why `shell=True` is dangerous:** Passing a string with `shell=True` spawns `/bin/sh -c "..."`. If *any* part of that string comes from user input (e.g., a filename like `foo; rm -rf /`), an attacker gets **command injection**! Always pass a **list of strings** (`["cmd", arg1, arg2]`) with `shell=False` (the default).

---

### 3.13 Joblib, Dask, and Ray Awareness

Python's ecosystem builds higher-level tools on top of multiprocessing and distributed workers:
- **Joblib:** Drop-in parallel loops for data science (`Parallel(n_jobs=-1)(delayed(fn)(x) for x in items)`), with smart caching and `loky` (a rock-solid process pool backend).
- **Dask:** Scales NumPy/pandas-style computation across all cores on one machine or across a cluster using lazy task graphs.
- **Ray:** A distributed compute framework popular in AI/ML for running stateful actors and parallel tasks across multi-GPU / multi-node clusters.

---

### 3.14 Process-Based Workers in Services (`gunicorn`)

In production web backends (FastAPI, Django, Flask), a single Python process hits the GIL ceiling at 1 CPU core. Process managers like **`gunicorn`** solve this using the **pre-fork worker model**:
- A lightweight master process binds the listening port (e.g., `:8000`) and spawns `N` worker processes (e.g., `gunicorn -w 4 -k uvicorn.workers.UvicornWorker app:app`).
- Each worker has its own Python interpreter and GIL, allowing your API to saturate all 4 CPU cores while the master restarts any worker that crashes or leaks memory.

---

## 4. How It Works Under the Hood *(Deep Dive — Optional / Skim for Now)*

1. **Copy-on-Write (CoW) in `fork`:** On Linux, `fork()` does not immediately duplicate RAM. Both parent and child point to the same physical RAM pages marked read-only. Only when one process *writes* to a page does the OS copy that 4 KB page. (Python's reference counting increments `ob_refcnt` on reads, which unfortunately triggers CoW on shared objects over time!)
2. **`multiprocessing.Queue` feeder thread:** When you call `q.put(obj)`, `Queue` appends `obj` to an in-process `collections.deque` and a background **feeder thread** pickles and writes it into the OS pipe. That's why a child process won't exit until its feeder thread finishes flushing—or why forgetting `q.close()` / `q.join_thread()` (note: only `JoinableQueue` has `.join()`) can cause subtle hangs.

---

## 5. Step-by-Step Code Examples

### Example 1: CPU-Bound Parallelism with `Pool.imap_unordered`

```python
import multiprocessing as mp
import os

def is_prime(n: int) -> tuple[int, bool]:
    if n < 2:
        return (n, False)
    for i in range(2, int(n ** 0.5) + 1):
        if n % i == 0:
            return (n, False)
    return (n, True)

if __name__ == "__main__":
    numbers = [10_000_019, 10_000_079, 10_000_103, 10_000_121]
    ctx = mp.get_context("spawn")  # Explicit, safe on all OSes

    with ctx.Pool(processes=os.process_cpu_count()) as pool:  # Python 3.13+ (or os.cpu_count())
        for num, prime in pool.imap_unordered(is_prime, numbers, chunksize=1):
            print(f"{num}: prime={prime}")
```

### Example 2: Zero-Copy Buffer Sharing with `SharedMemory`

```python
from multiprocessing import Process, shared_memory

def worker(shm_name: str) -> None:
    existing = shared_memory.SharedMemory(name=shm_name)
    try:
        # Modify bytes directly in shared RAM (no pickling!)
        existing.buf[:5] = b"HELLO"
    finally:
        existing.close()  # Detach in worker (do NOT unlink here)

if __name__ == "__main__":
    shm = shared_memory.SharedMemory(create=True, size=64)
    try:
        p = Process(target=worker, args=(shm.name,))
        p.start()
        p.join()
        print("Read from shared RAM:", bytes(shm.buf[:5]))  # b'HELLO'
    finally:
        shm.close()
        shm.unlink()  # Free OS memory once
```

---

## 6. Common Beginner Mistakes

1. **Missing `if __name__ == "__main__":`:** Causes infinite recursive process spawning on Windows, macOS, and Python 3.14+ Linux (`forkserver`).
2. **Expecting global variables to update across processes:** Modifying `results.append(x)` inside a `Process` only modifies that child's private copy. Return values via `Pool` or send them over a `Queue`/`Pipe`.
3. **Passing `lambda` or open files to `Pool.map`:** Fails with `PicklingError` or `TypeError`. Use top-level functions and pass paths/IDs instead.
4. **Using `multiprocessing` for tiny/fast functions:** Spawning processes and pickling arguments takes milliseconds—for 100 tiny additions, multiprocessing is **100× slower** than a plain `for` loop.
5. **Using `subprocess.run(..., shell=True)` with untrusted strings:** Opens your service to shell command injection. Always pass a list of arguments.

---

## 7. Real-World Usage

- **Web Servers (`gunicorn`):** Running 4–8 worker processes per container to utilize multi-core CPUs.
- **Media & Document Processing:** Offloading PDF parsing, image resizing, or `ffmpeg` video transcoding via `Pool` or `subprocess.run(..., timeout=30)`.
- **ML Inference & Data Prep:** Parallelizing CPU-heavy tokenization, feature extraction, or batch preprocessing with `Pool` or `Joblib`.

---

## 8. Quick Cheat Sheet

| Tool / Concept | When to Use | Key Gotcha |
| :--- | :--- | :--- |
| `Process` | Long-lived custom worker process | Must `join()` to avoid zombies; guard with `__main__`. |
| `fork` / `spawn` / `forkserver` | Choosing how child processes start | **3.14 POSIX default is `forkserver`**; never `fork` with threads. |
| `Pool.map` / `starmap` | Batch CPU work, ordered results | Blocks until all items finish; set `chunksize` for large lists. |
| `Pool.imap_unordered` | Streaming results as workers finish | Yields out of order; low memory footprint. |
| `mp.Queue` / `mp.Pipe` | Sending messages between processes | Everything sent must be **picklable**. |
| `SharedMemory` / `Value` / `Array` | Zero-copy sharing of large buffers/numbers | Call `close()` everywhere and `unlink()` once. |
| `Manager` | Shared `dict`/`list` across processes | Slow (IPC per access); use only for small metadata. |
| `subprocess.run` | Running external CLI binaries | Use list args, `timeout=...`, and **avoid `shell=True`**. |

---

## 9. Practice Exercises

1. **Prime Counter Benchmark:** Write a script that counts primes up to `500_000` sequentially vs. using `Pool.map` with `chunksize=1000`. Measure the wall-clock speedup with `time.perf_counter()`.
2. **Safe `subprocess` Runner:** Write a function `run_git_status(repo_path: Path) -> str` using `subprocess.run(["git", "-C", str(repo_path), "status", "--short"], capture_output=True, text=True, timeout=5, check=True)` (no `shell=True`).
3. **Producer-Consumer Across Processes:** Use `multiprocessing.Queue` with 2 worker processes that compute `n ** 2` from an input queue and put `(n, result)` onto an output queue, using `None` as a shutdown sentinel.
4. **Shared Counter:** Use `multiprocessing.Value('i', 0)` and 4 `Process` workers incrementing it 10,000 times each *with* `with counter.get_lock():`—then remove the lock temporarily to observe the race condition across processes!

---

## 10. Mastery Checkpoint

Before moving on to Chapter 5, make sure you can answer **yes** to every item:

- [ ] Can I explain why processes bypass the GIL while threads share it?
- [ ] Do I know the difference between `fork`, `spawn`, and `forkserver` (and Python 3.14's new POSIX default)?
- [ ] Can I choose between `Pool.map`, `Pool.imap_unordered`, and `Pool.starmap`?
- [ ] Can I explain when to use `Queue`, `Pipe`, `SharedMemory`, and `Manager`?
- [ ] Do I know why the `if __name__ == "__main__":` guard and pickling rules exist?
- [ ] Can I run external commands safely with `subprocess.run` (timeouts, list args, no `shell=True`)?
- [ ] Do I understand how `gunicorn` uses process-based workers in production?

---

> **Next:** [Chapter 5: Executors and `concurrent.futures` →](./ch05-executors-and-concurrent-futures.md)
