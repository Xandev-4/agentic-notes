# Chapter 9: Choosing the Right Execution Model

> **Navigation:** [← Chapter 8: Advanced Async Patterns](./ch08-advanced-async-patterns.md) | [Phase 4 Home](./README.md) | [Phase 4 Capstone →](./capstone-project.md)

---

## 1. Introduction

Over the past eight chapters, you learned every major concurrency and parallelism tool in Python: **threads**, **processes**, **subinterpreters**, **free-threaded Python**, **executors**, and **`asyncio`**.

Now comes the hardest—and most valuable—skill in backend and AI engineering: **knowing which one to pick for a given problem**.

Pick the wrong model and things break in surprising ways:
- Using `asyncio` for heavy CPU math freezes the entire web server for every user.
- Using `multiprocessing` for 5,000 tiny HTTP calls wastes gigabytes of RAM spawning Python interpreters that sit idle waiting on the network.
- Running a 30-second PDF-parsing or video-transcoding job inside a web request handler causes client timeouts and starves your API workers—even when the code itself is "async."

This chapter gives you a practical mental model, a visual decision tree, workload-by-workload recommendations (HTTP, databases, files, CPU, LLMs, embeddings, images, streaming), `gunicorn`/`uvicorn` server sizing rules, and a concrete benchmarking methodology so you can **measure instead of guess**.

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **Execution models & Amdahl's Law** ([Chapter 1](./ch01-execution-models.md)) — concurrency vs. parallelism, I/O-bound vs. CPU-bound.
- **Threads, the GIL, and Python 3.13/3.14 options** ([Chapter 2](./ch02-threads-and-the-gil.md)) — GIL release on I/O, PEP 703 (free-threaded), PEP 734 (subinterpreters).
- **Multiprocessing & `concurrent.futures`** ([Chapter 4](./ch04-multiprocessing-and-process-pools.md), [Chapter 5](./ch05-executors-and-concurrent-futures.md)) — `ThreadPoolExecutor`, `ProcessPoolExecutor`, `asyncio.to_thread`.
- **`asyncio` fundamentals & advanced patterns** ([Chapter 6](./ch06-coroutines-and-asyncio-fundamentals.md), [Chapter 7](./ch07-the-asyncio-event-loop-internals.md), [Chapter 8](./ch08-advanced-async-patterns.md)) — `TaskGroup`, `Semaphore`, timeouts, and backpressure.

---

## 3. Simple Point-by-Point Explanations

### 3.1 The Master Decision Tree

Before diving into each execution model and workload, use this decision tree as your first-pass filter whenever you design a new feature or service.

```mermaid
flowchart TD
    Start["What kind of task is this?"] --> Durability{"Must it survive a server restart, retry later, or take >5-30s?"}
    Durability -- "Yes (emails, reports, video, batch jobs)" --> Worker["Pick Background Worker + External Queue (Celery / Arq / Dramatiq)"]
    Durability -- "No (handle inside request / live pipeline)" --> Bottleneck{"What is the main bottleneck?"}

    Bottleneck -- "Waiting on network / DB / APIs (I/O-bound)" --> AsyncSupport{"Do your libraries support async natively?"}
    AsyncSupport -- "Yes (httpx, asyncpg, LLM SDKs)" --> Asyncio["Pick asyncio (Event Loop + Semaphore)"]
    AsyncSupport -- "No (sync-only SDK, legacy DB driver)" --> Threads["Pick Threads (ThreadPoolExecutor / asyncio.to_thread)"]

    Bottleneck -- "Crunching numbers / parsing / ML (CPU-bound)" --> GILRelease{"Does a native library release the GIL? (NumPy, PyTorch, Rust/PyO3, Cython)"}
    GILRelease -- "Yes" --> ThreadsOrDirect["Pick Threads (or direct call if already parallel in C/Rust)"]
    GILRelease -- "No (pure Python CPU work)" --> RuntimeCheck{"Need isolated memory or standard CPython?"}
    RuntimeCheck -- "Standard CPython / strong isolation" --> Processes["Pick Processes (ProcessPoolExecutor) or Subinterpreters (3.13/3.14)"]
    RuntimeCheck -- "Python 3.13t/3.14t free-threaded build" --> FreeThreaded["Pick Threads on Free-Threaded Python"]
```

---

### 3.2 The Seven Execution Models Compared

#### 1. Async I/O with `asyncio`
- **Analogy:** One super-fast restaurant waiter taking orders from 500 tables. While the kitchen cooks Table 1's steak, the waiter pours water for Table 2 and takes Table 3's order—never standing idle.
- **Python 3.13/3.14 definition:** Cooperative multitasking on a **single thread** driven by an OS event loop (`epoll` on Linux, `kqueue` on macOS, IOCP on Windows). Tasks voluntarily yield control at `await`.
- **Best for:** High-concurrency network I/O (hundreds to tens of thousands of simultaneous HTTP calls, WebSockets, streaming responses, async DB queries, LLM API calls).
- **Watch out for:** A single blocking call (like `time.sleep()`, `requests.get()`, or a heavy `for` loop) freezes **every** coroutine on that event loop.

#### 2. Threads (`threading`, `ThreadPoolExecutor`, `asyncio.to_thread`)
- **Analogy:** A small team of chefs sharing the same kitchen counter. They can share ingredients easily, but only one chef can use the single "Python knife" (the GIL) at a time—unless a chef steps away to wait for the oven (I/O) or uses a specialized machine that doesn't need the knife (a C extension releasing the GIL).
- **Python 3.13/3.14 definition:** OS-level threads managed by the kernel inside one process, sharing memory. On standard CPython, the **Global Interpreter Lock (GIL)** allows only one thread to execute Python bytecode at a time, but the GIL is **released** during blocking I/O and inside GIL-releasing C/Rust extensions.
- **Best for:** Moderate I/O concurrency (10–200 concurrent tasks) with synchronous libraries (`requests`, `boto3`, `psycopg` sync mode, file I/O), or wrapping blocking calls inside an `asyncio` app via `asyncio.to_thread()`.
- **Watch out for:** Shared mutable state causes race conditions (needs locks/queues), and too many threads (thousands) waste memory (~8 MB stack reservation on Linux, plus OS context-switching overhead).

#### 3. Processes (`multiprocessing`, `ProcessPoolExecutor`)
- **Analogy:** Building separate, soundproof kitchens—each with its own chef, its own stove, and its own set of knives. Nobody fights over the knife, and if one kitchen catches fire, the others keep running. Passing dishes between kitchens requires packing them in boxes (pickling).
- **Python 3.13/3.14 definition:** Separate OS processes, each with its own Python interpreter, memory space, and GIL. Achieves true multi-core parallelism for pure-Python CPU work.
- **Best for:** CPU-bound pure-Python work (data parsing, compression, AST/HTML parsing, custom algorithms, PDF generation) that must run inside your service.
- **Watch out for:** High startup cost, high RAM usage (each process loads Python + imports), and serialization (`pickle`) overhead for inputs and outputs. On Python 3.14, Linux defaults to `forkserver` instead of `fork` (which was unsafe with threads).

#### 4. Subinterpreters (`concurrent.interpreters`, PEP 734)
- **Analogy:** Multiple independent workstations inside the same restaurant building. They share the building's roof (one OS process) so startup is lighter than building a whole new restaurant, yet each station has its own knife and ingredients.
- **Python 3.13/3.14 definition:** Multiple isolated Python interpreter instances running inside a **single OS process**. Introduced as a public stdlib module `concurrent.interpreters` (and `InterpreterPoolExecutor` in `concurrent.futures`) in **Python 3.14** (building on PEP 684 per-interpreter GIL in 3.12 and PEP 734). Each subinterpreter has its own GIL, allowing multi-core CPU parallelism within one process.
- **Best for:** CPU parallelism with lower memory footprint than full processes and strong isolation between tasks (e.g., running untrusted/plugin Python code or isolating workloads).
- **Watch out for:** Still maturing in third-party C extensions—many C extensions are not yet multi-phase-init / subinterpreter-safe.

#### 5. Free-Threaded Python (PEP 703, `python3.13t` / `python3.14t`)
- **Analogy:** Giving every chef in the shared kitchen their own Python knife. Now 8 chefs can chop Python vegetables simultaneously at the same counter without waiting in line.
- **Python 3.13/3.14 definition:** Experimental/officially-supported no-GIL builds of CPython (`--disable-gil`, shipped as `python3.13t` and officially supported in `3.14t`). Threads execute Python bytecode in true parallel across CPU cores while sharing memory directly (no pickling).
- **Best for:** Multi-core CPU workloads that need shared in-memory data structures (large read-only dicts, graphs, caches) without process duplication or IPC serialization.
- **Watch out for:** Single-threaded execution is slightly slower (~5–10% overhead from biased reference counting and locking), and any C extension that hasn't opted into no-GIL support will automatically re-enable the GIL at import time! Also, thread-safety bugs that the GIL accidentally hid will surface.

#### 6. Native Extensions That Release the GIL (NumPy, Cython, Rust via PyO3)
- **Analogy:** Instead of chopping 10 million carrots by hand with a Python knife, you dump them into an industrial food processor. While the machine runs, your Python chef is free to coordinate other work.
- **Python 3.13/3.14 definition:** Compiled C, C++, or Rust code invoked from Python that calls `Py_BEGIN_ALLOW_THREADS` (C API), `with nogil:` (Cython), or `py.allow_threads(...)` (Rust PyO3) to drop the GIL while doing heavy math or buffer processing.
- **Best for:** Matrix math, linear algebra, image resizing, cryptography, JSON/Parquet parsing (`orjson`, `polars`, `pyarrow`), and custom hot loops.
- **Watch out for:** You only get the speedup if you pass **bulk data** (arrays, buffers) across the Python boundary. Calling a Rust/C function inside a million-iteration Python `for` loop still pays Python loop overhead.

#### 7. Background Workers & External Job Queues (Celery, Arq, Dramatiq)
- **Analogy:** A restaurant takeout ticket rail. The front-of-house cashier hands the customer a receipt ("Order #42 is being prepared!") and pins the ticket to the rail. Dedicated back-of-house cooks pull tickets at their own pace—even if the cashier reboots their register.
- **Python 3.13/3.14 definition:** Separate worker processes (often on separate machines) that pull serialized job payloads from an **external job queue** (Redis, RabbitMQ, Amazon SQS, or PostgreSQL-backed queues).
  - **Celery:** Battle-tested, feature-rich (routing, retries, chains/chords, beat scheduler), supports Redis/RabbitMQ. Heavyweight, sync-first.
  - **Arq:** Lightweight, `asyncio`-native job queue built on Redis (`redis.asyncio`). Great fit for FastAPI/async stacks doing I/O-heavy background jobs (sending emails, calling webhooks, LLM batching).
  - **Dramatiq:** Clean, fast, reliable alternative to Celery with simpler defaults, strong retry/middleware design, and Redis/RabbitMQ support.
- **Best for:** Any task that takes longer than a few seconds, needs guaranteed delivery/retries across server restarts, must be rate-limited globally, or needs independent horizontal scaling (e.g., GPU workers separate from API servers).

---

### 3.3 Workload-by-Workload Playbook

Every real backend or AI system is a mix of different workloads. Here is exactly what to pick for each one:

#### 1. HTTP Requests
- **Pick:** `asyncio` (`httpx.AsyncClient` or `aiohttp`) for high concurrency; `ThreadPoolExecutor` (`requests.Session` or sync `httpx.Client`) for simple scripts or small concurrency (<50).
- **Why:** HTTP requests spend 99% of their time waiting on DNS, TLS handshakes, and remote servers. `asyncio` can hold thousands of open sockets with minimal RAM.
- **Key rule:** Always reuse one client/session (connection pooling) and always bound concurrency with `asyncio.Semaphore` so you don't exhaust file descriptors or get rate-limited.

#### 2. Database Access
- **Pick:**
  - In an `asyncio` web app (FastAPI, Starlette): use a native async driver (`asyncpg` for Postgres, `psycopg` v3 async mode, `SQLAlchemy` async engine, `aiosqlite` for dev).
  - In a sync web app (Django sync, Flask): use sync drivers (`psycopg` v3 sync, `SQLAlchemy` sync) with a connection pool (`psycopg_pool` / SQLAlchemy `QueuePool`).
- **Why:** Database queries are I/O-bound, but **connection pools are limited** (Postgres typically handles ~50–200 active connections well before context-switching hurts). Never spawn 1,000 concurrent DB queries without a pool limit; `asyncio` + a bounded pool (`min_size=5, max_size=20`) lets thousands of HTTP requests share 20 DB connections cleanly.
- **Trap:** Using a sync DB driver inside an `async def` route blocks the entire event loop! If you must use a sync ORM/driver in an async app, wrap it in `asyncio.to_thread` (with a bounded thread pool).

#### 3. File Processing (Disk I/O & Parsing)
- **Pick:** `ThreadPoolExecutor` / `asyncio.to_thread` for local disk reads/writes; `ProcessPoolExecutor` or Background Worker if parsing/transforming huge files (CSVs, PDFs, Parquet, ZIPs).
- **Important nuance (`aiofiles`):** Unlike sockets, local filesystem calls on Linux/macOS do **not** have universal non-blocking `epoll` support in standard Python. Libraries like `aiofiles` actually offload file operations to a **thread pool** behind the scenes!
- **Key rule:** Stream large files in chunks (e.g., 64 KB or line-by-line) rather than reading an entire 2 GB file into memory. For cloud object storage (S3, GCS), use `asyncio` (`aioboto3`) or `ThreadPoolExecutor` (`boto3`) because object storage is **network I/O**, not disk I/O.

#### 4. CPU-Intensive Computation
- **Pick:**
  1. First, check if a **GIL-releasing native library** exists (`NumPy`, `Polars`, `PyArrow`, `orjson`, `cryptography`). If yes, call it directly (or in threads if you want to overlap with other work).
  2. Otherwise, use **`ProcessPoolExecutor`** (or `InterpreterPoolExecutor` in Python 3.14 / threads on `python3.14t` free-threaded builds).
  3. If it takes >5–10 seconds per request, move it to a **Background Worker** (Celery/Dramatiq).
- **Why:** Pure-Python loops hold the GIL and starve `asyncio` or threads.

#### 5. LLM API Calls (OpenAI, Anthropic, Gemini, vLLM)
- **Pick:** `asyncio` with `asyncio.Semaphore` + `asyncio.timeout` + exponential backoff with jitter.
- **Why:** LLM API calls have **huge latency** (1–30+ seconds per call) and **almost zero local CPU**—you are just waiting on the model provider. An event loop can juggle 200+ concurrent LLM calls using a few megabytes of RAM, whereas 200 processes would crash a small container.
- **Key rule:** Providers enforce **RPM (requests/min)** and **TPM (tokens/min)** limits. Combine `asyncio.Semaphore` (to cap in-flight requests) with a token-bucket rate limiter and `429` retry handling.

#### 6. Embedding Generation
- **It depends on WHERE the embedding model runs:**
  - **Remote API** (OpenAI `text-embedding-3`, Cohere, Voyage): **Network I/O** → use `asyncio` + batching (send 100–2,000 texts per HTTP request) + `Semaphore`.
  - **Local GPU / CPU** (PyTorch, `sentence-transformers`, ONNX Runtime): **Compute-bound** → do **not** run inside `asyncio` directly! Batch inputs together (e.g., batch size 32–128) and run in a dedicated **Background Worker** (or `ProcessPoolExecutor` / dedicated model-serving microservice like **Triton** [NVIDIA Triton Inference Server] or **TEI** [Hugging Face Text Embeddings Inference]). PyTorch/ONNX C++ kernels release the GIL during tensor math, so batching gives massive throughput gains without spawning many competing processes that fight over GPU VRAM.

#### 7. Image Processing
- **Pick:**
  - Light resizing/thumbnails on small images in an API: `asyncio.to_thread` calling **Pillow** or **OpenCV** (both are C/C++ libraries—`libjpeg-turbo`, `libpng`, OpenCV—that release the GIL for heavy pixel operations).
  - Heavy pipelines (OCR, object detection, large batch resizing, PDF-to-image): **Background Worker** (Celery/Dramatiq) or `ProcessPoolExecutor`.
- **Why:** Even when Pillow releases the GIL, decoding/encoding a 24 MP image takes noticeable CPU and RAM. Running 50 of them simultaneously in threads will saturate all CPU cores and blow up memory. Bound it with a small pool or queue it.

#### 8. Streaming Data (SSE, WebSockets, Kafka, AI Token Streams)
- **Pick:** `asyncio` (`async for`, `asyncio.Queue`, `websockets`, FastAPI `StreamingResponse` / SSE).
- **Why:** Streaming connections stay open for seconds, minutes, or hours while sending small bursts of data. Threads/processes don't scale to 10,000 open WebSockets; `asyncio` handles them effortlessly.
- **Key rule:** Always design for **backpressure** (bounded `asyncio.Queue(maxsize=...)`) so a slow consumer doesn't cause unbounded memory growth in your server.

---

### 3.4 `gunicorn` and `uvicorn` Worker Models

When you deploy a Python web API to production, you don't run `python app.py`—you run an **application server** (`gunicorn` or `uvicorn`). Understanding how they combine processes, threads, and event loops ties this whole chapter together:

| Server / Stack | Concurrency Model | Best For | Typical Worker Formula |
| :--- | :--- | :--- | :--- |
| **`uvicorn app:app`** (single process) | 1 process, 1 `asyncio` event loop | Containers orchestrated by Kubernetes (1 pod = 1 process, K8s scales replicas) | `1` process per container |
| **`uvicorn app:app --workers N`** or **`gunicorn -k uvicorn_worker.UvicornWorker -w N`** *(older `uvicorn` used `uvicorn.workers.UvicornWorker`; newer releases split it into the `uvicorn-worker` package)* | `N` OS processes, each running its own `asyncio` event loop | FastAPI / Starlette / Litestar on a multi-core VM | `N = CPU cores` (or `cores + 1`) |
| **`gunicorn -w N --worker-class sync`** | `N` OS processes, 1 request at a time per process | Sync Django / Flask with fast DB queries | `2 * CPU cores + 1` |
| **`gunicorn -w N --worker-class gthread --threads M`** | `N` OS processes × `M` threads each | Sync Django / Flask calling external APIs (I/O-bound sync) | `N = CPU cores`, `M = 4–8` |

> **Why run multiple `uvicorn` workers on a multi-core VM?**
> A single `uvicorn` process has only **one** Python thread running the event loop. Even if your code is 100% async, JSON serialization, Pydantic validation, routing, and TLS still use some CPU. Running `N = CPU cores` worker processes lets your API use all cores while keeping each worker's event loop responsive.

---

## 4. How It Works Under the Hood

*(Deep Dive — Optional / Skim for Now)*

Why do different execution models have such dramatically different memory and latency profiles?

1. **Context Switching & Memory Per Unit:**
   - **Process:** ~20–80+ MB RAM per Python worker (interpreter + imported libraries like NumPy/FastAPI), ~microseconds-to-milliseconds to spawn, OS kernel switches page tables on context switch.
   - **OS Thread:** Shares process heap; reserves ~8 MB virtual stack (pages committed lazily), ~1–10 microseconds OS context switch.
   - **Coroutine (`asyncio.Task`):** ~1–3 KB Python object on the heap! Switching between two coroutines is just resuming a Python frame—nanoseconds to sub-microsecond, zero kernel involvement.

2. **Why `asyncio` + `ProcessPoolExecutor` + `ThreadPoolExecutor` Often Live Together:**
   A single production FastAPI service commonly uses **all three** at once:
   - The `uvicorn` **event loop** handles incoming HTTP/WebSockets, async Postgres (`asyncpg`), and outbound LLM API calls (`httpx`).
   - `asyncio.to_thread()` (a bounded `ThreadPoolExecutor`) handles occasional sync SDK calls (e.g., `boto3` S3 presigned URLs or reading a local config file).
   - A **Background Worker** (Arq/Celery) handles 60-second document ingestion jobs triggered by an HTTP endpoint that immediately returns `202 Accepted`.

---

## 5. Step-by-Step Code Examples

### Example 1: Hybrid `asyncio` + `ThreadPoolExecutor` + `ProcessPoolExecutor`

In real apps, you don't have to pick only one model for the whole program. You can route each step of a pipeline to the right executor:

```python
import asyncio
from concurrent.futures import ProcessPoolExecutor
import hashlib
import time


def heavy_cpu_hash(data: bytes) -> str:
    """Pure-Python/CPU-bound work: run in a ProcessPoolExecutor."""
    digest = data
    for _ in range(50_000):
        digest = hashlib.sha256(digest).digest()
    return digest.hex()


def sync_disk_read(path: str) -> bytes:
    """Blocking file I/O: run in a thread via asyncio.to_thread."""
    with open(path, "rb") as f:
        return f.read()


async def fetch_remote_metadata(item_id: int) -> dict:
    """Network I/O: run natively on the asyncio event loop."""
    await asyncio.sleep(0.05)  # Simulates httpx.AsyncClient.get(...)
    return {"id": item_id, "status": "ok"}


async def process_pipeline(cpu_pool: ProcessPoolExecutor, item_id: int) -> dict:
    loop = asyncio.get_running_loop()

    # 1. Network I/O on the event loop
    meta = await fetch_remote_metadata(item_id)

    # 2. Blocking sync I/O offloaded to a thread
    raw = await asyncio.to_thread(sync_disk_read, __file__)

    # 3. CPU-heavy work offloaded to a separate process
    checksum = await loop.run_in_executor(cpu_pool, heavy_cpu_hash, raw)

    return {**meta, "checksum": checksum[:12]}


async def main() -> None:
    start = time.perf_counter()
    with ProcessPoolExecutor(max_workers=2) as cpu_pool:
        async with asyncio.TaskGroup() as tg:
            tasks = [tg.create_task(process_pipeline(cpu_pool, i)) for i in range(4)]
    results = [t.result() for t in tasks]
    elapsed = time.perf_counter() - start
    print(f"Processed {len(results)} items in {elapsed:.3f}s: {results}")


if __name__ == "__main__":
    asyncio.run(main())
```

### Example 2: Benchmarking Methodology (Measuring Real Speedup Safely)

Never guess which model is faster—benchmark with **warmup**, **multiple runs**, **p50/p95 latency** (50th/median and 95th percentile—meaning 95% of requests finish within that time), and **throughput**. Here is a clean, reusable benchmarking harness:

```python
import asyncio
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
import statistics
import time


def io_task_sync(delay: float = 0.05) -> float:
    t0 = time.perf_counter()
    time.sleep(delay)
    return time.perf_counter() - t0


async def io_task_async(delay: float = 0.05) -> float:
    t0 = time.perf_counter()
    await asyncio.sleep(delay)
    return time.perf_counter() - t0


def summarize(name: str, total_s: float, latencies: list[float]) -> None:
    lat_sorted = sorted(latencies)
    p50 = statistics.median(lat_sorted) * 1000
    p95 = lat_sorted[int(0.95 * (len(lat_sorted) - 1))] * 1000
    throughput = len(latencies) / total_s
    print(
        f"{name:18} | total={total_s:6.3f}s | "
        f"throughput={throughput:7.1f} req/s | p50={p50:6.2f}ms | p95={p95:6.2f}ms"
    )


def run_benchmark(n_tasks: int = 100) -> None:
    # 1. Sequential baseline
    t0 = time.perf_counter()
    seq_lats = [io_task_sync() for _ in range(n_tasks)]
    summarize("Sequential", time.perf_counter() - t0, seq_lats)

    # 2. ThreadPoolExecutor (bounded to 20 workers)
    t0 = time.perf_counter()
    with ThreadPoolExecutor(max_workers=20) as pool:
        thr_lats = list(pool.map(io_task_sync, [0.05] * n_tasks))
    summarize("ThreadPool (20)", time.perf_counter() - t0, thr_lats)

    # 3. ProcessPoolExecutor (4 workers)
    t0 = time.perf_counter()
    with ProcessPoolExecutor(max_workers=4) as pool:
        proc_lats = list(pool.map(io_task_sync, [0.05] * n_tasks))
    summarize("ProcessPool (4)", time.perf_counter() - t0, proc_lats)

    # 4. asyncio (all 100 concurrent)
    async def _run_async() -> list[float]:
        async with asyncio.TaskGroup() as tg:
            tasks = [tg.create_task(io_task_async()) for _ in range(n_tasks)]
        return [t.result() for t in tasks]

    t0 = time.perf_counter()
    async_lats = asyncio.run(_run_async())
    summarize("asyncio (100)", time.perf_counter() - t0, async_lats)


if __name__ == "__main__":
    run_benchmark()
```

---

## 6. Common Beginner Mistakes

1. **Using `asyncio` for CPU-bound work (and wondering why the server hangs):**
   - `async def` does **not** make Python run in parallel or on another core. A 2-second pure-Python loop inside `async def` blocks the entire event loop for 2 seconds.
2. **Spawning `ProcessPoolExecutor` per request:**
   - Creating a `ProcessPoolExecutor()` inside an HTTP handler spawns new OS processes on every request, destroying performance. Create pools **once at application startup** (e.g., FastAPI `lifespan`) and reuse them.
3. **Unbounded concurrency (`asyncio.gather(*10_000_tasks)`):**
   - Launching 10,000 HTTP or DB calls at once causes socket exhaustion (`OSError: Too many open files`), DB connection pool timeouts, and `429 Too Many Requests`. Always cap concurrency with `asyncio.Semaphore` or a bounded worker queue.
4. **Benchmarking with `time.time()` or without warmup:**
   - `time.time()` can jump backward on NTP sync; always use `time.perf_counter()`. Also, ProcessPool startup and JIT/import caching skew the first run—measure steady-state throughput separately from cold-start cost.
5. **Assuming `aiofiles` makes disk I/O non-blocking at the OS level:**
   - On standard Linux/macOS, `aiofiles` wraps synchronous disk I/O in a thread pool. It keeps your event loop unblocked, which is good, but it still consumes threads.
6. **Putting long, fragile jobs inside web requests:**
   - Even with `asyncio`, if a user closes their browser or the server restarts during a 45-second report generation, the work is lost. Use a **Background Worker** (Arq, Celery, Dramatiq) with an external queue.

---

## 7. Real-World Usage

### Benchmarking Methodology in Practice
When evaluating execution models for a real service, follow this 5-step checklist:
1. **Profile first, optimize second:** Use `cProfile` / `py-spy` (sampling profiler) to verify whether your bottleneck is actually Python CPU, C-extension CPU, lock contention, or waiting on network/DB I/O.
2. **Test realistic payloads and concurrency:** A micro-benchmark with `time.sleep(0.01)` won't reveal `pickle` serialization bottlenecks on 5 MB objects or Postgres connection-pool exhaustion.
3. **Measure tail latency (p95 / p99), not just averages:** `p50` is the median, while `p95` and `p99` capture the slowest 5% and 1% of requests—average latency hides event-loop stalls caused by occasional blocking calls.
4. **Check resource ceilings:** Watch **RSS memory** (*Resident Set Size*—actual physical RAM used by processes), open file descriptors (**`ulimit -n`**—the OS open-file/socket limit per process for `asyncio`), CPU utilization across all cores, and DB pool wait times.
5. **Remember Amdahl's Law:** If 20% of your request is sequential (e.g., waiting on a single lock or serializing a huge response), even infinite workers can never give more than a 5x speedup.

---

## 8. Quick Cheat Sheet

### Execution Model Decision Matrix

| Model | Concurrency / Parallelism | Memory Overhead | Startup Cost | Best Workload | Avoid For |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`asyncio`** | High concurrency (10,000+ tasks), single-core | Very low (~KB/task) | Instant | HTTP, LLMs, WebSockets, async DBs, streaming | CPU-bound pure Python, sync-only libraries |
| **Threads** | Moderate concurrency (10–200), parallel only on I/O or GIL-releasing C/Rust | Medium (~MB stack) | Low | Sync SDKs (`boto3`), local file I/O, NumPy/Pillow | Pure-Python CPU math (on standard CPython) |
| **Processes** | True multi-core parallelism | High (~20–80+ MB/proc) | High (ms) | Pure-Python CPU parsing, compression, isolation | High-concurrency network I/O, huge shared state |
| **Subinterpreters (3.14)** | True multi-core parallelism in 1 process | Medium (shared process) | Medium | Isolated CPU tasks with lower RAM than processes | C extensions not yet subinterpreter-safe |
| **Free-Threaded (`3.14t`)** | True multi-core threads, shared memory | Low–Medium | Low | CPU tasks sharing large in-memory data | Extensions that re-enable the GIL; un-audited shared state |
| **GIL-Releasing Native** | Multi-core inside C/C++/Rust | Low | N/A | NumPy, Polars, PyTorch, Pillow, PyO3/Cython | Tiny per-item calls inside a Python loop |
| **Background Workers** | Distributed across machines | Separate worker RAM | Queue latency | Jobs >5–30s, retries, scheduled/batch work | Sub-100ms interactive API responses |

### Workload Cheat Sheet

| Workload | Primary Pick | Key Guardrail |
| :--- | :--- | :--- |
| **HTTP Requests** | `asyncio` (`httpx` / `aiohttp`) | Reuse client + `asyncio.Semaphore` |
| **Database Access** | Async driver (`asyncpg`) in async apps; sync pool in sync apps | Bounded connection pool (`max_size`) |
| **File Processing** | `asyncio.to_thread` / `ThreadPoolExecutor` (disk); `ProcessPool` (heavy parse) | Stream chunks; don't load GBs into RAM |
| **CPU Computation** | Native lib (NumPy/Rust) → `ProcessPoolExecutor` / `3.14t` | Don't run on the event loop |
| **LLM API Calls** | `asyncio` + `Semaphore` + timeout + backoff | Respect RPM/TPM rate limits |
| **Embeddings** | `asyncio` (remote API) / batched GPU worker (local model) | Batch texts; never load model per request |
| **Image Processing** | `asyncio.to_thread` (Pillow/OpenCV) or Background Worker | Bound concurrency to protect RAM/CPU |
| **Streaming Data** | `asyncio` (`async for`, SSE, WebSockets) | Bounded `asyncio.Queue` for backpressure |

---

## 9. Practice Exercises

1. **Architecture Triage:** For each scenario, pick the best execution model (and explain why in 1–2 sentences):
   - A FastAPI endpoint that calls 3 LLM APIs in parallel and merges their JSON responses.
   - A nightly job that generates 50,000 PDF invoices and emails them with retries.
   - An image-resizing endpoint using Pillow that receives 10 requests/second.
   - A service computing cosine similarity across 500,000 NumPy vectors.
2. **Fix the Event Loop Stall:** Take an `async def` endpoint that calls `requests.get()` and `hashlib.pbkdf2_hmac(...)` directly, and refactor both calls so the event loop never blocks (using `httpx.AsyncClient` and `ProcessPoolExecutor`).
3. **Benchmark Comparison:** Extend Example 2 (`run_benchmark`) to compare `ThreadPoolExecutor` vs. `ProcessPoolExecutor` on a **CPU-bound** function (like `heavy_cpu_hash`) instead of `time.sleep`. Observe how `ThreadPoolExecutor` stops scaling on standard CPython while `ProcessPoolExecutor` scales with CPU cores.

---

## 10. Mastery Checkpoint

Before moving on to the Phase 4 Capstone, make sure you can answer **yes** to every item:

- [ ] Can I use the decision tree to pick between `asyncio`, threads, processes, subinterpreters, free-threaded Python, native extensions, and background workers?
- [ ] Do I know why `asyncio` excels at HTTP, LLM APIs, and streaming, while failing at pure-Python CPU work?
- [ ] Can I explain when to use `ThreadPoolExecutor` / `asyncio.to_thread` vs. `ProcessPoolExecutor` (including GIL-releasing extensions like NumPy, Pillow, Cython, and Rust/PyO3)?
- [ ] Do I know when a task belongs in an external job queue + background worker (Celery, Arq, Dramatiq) instead of an HTTP handler?
- [ ] Can I choose the right `gunicorn` / `uvicorn` worker configuration for sync vs. async web services?
- [ ] Can I benchmark two execution models accurately using `time.perf_counter()`, warmup, throughput, and p50/p95 latency?

---

> **Next:** Put everything from Phase 4 together in the [Phase 4 Capstone: Async HTTP Client, Crawler & Benchmark Suite →](./capstone-project.md)
