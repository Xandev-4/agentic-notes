# Chapter 9: Performance and Profiling in Python

> **Navigation:** [← Chapter 8: CPython Internals Deep Dive](./ch08-cpython-internals-deep-dive.md) | [Phase 8 Home](./README.md) | [Capstone Project →](./capstone-project.md)

---

## 1. Introduction

Imagine trying to make a race car faster by replacing the steering wheel with carbon fiber—without ever timing a lap or checking if the engine is misfiring. You would spend hours tweaking something that saves milliseconds while ignoring a flat tire that costs minutes.

In software, guessing where your code is slow is almost always wrong. **Measurement and profiling** are your stopwatch and thermal camera: they show you *exactly* which function, memory allocation, or I/O wait is burning your time before you change a single line of code.

In this chapter, you will learn how to measure and optimize Python 3.13 / 3.14 applications—from micro-benchmarks and flame graphs to memory leak hunting, `asyncio` event loop lag, FastAPI JSON serialization (`ORJSONResponse`, `msgspec`), HTTP load testing (`locust`, `k6`, `wrk`, `oha`), native accelerators (Cython, Numba, `mypyc`, PyO3/maturin), free-threading, and startup-time tuning.

---

## 2. Prerequisites

Before starting this chapter, you should be familiar with:

- Basic CPython execution, GIL, and free-threading concepts from [Chapter 1: Python Runtime Architecture](./ch01-python-runtime-architecture.md) and [Chapter 8: CPython Internals Deep Dive](./ch08-cpython-internals-deep-dive.md).
- Python `asyncio` basics (`async def`, `await`, event loop) and process/worker models from [Chapter 6](./ch06-networking-in-python.md) and [Chapter 7](./ch07-process-and-os-interaction.md).
- Basic familiarity with FastAPI and Uvicorn.

---

## 3. Simple Point-by-Point Explanations

### 3.1 Measure First: `timeit`, `perf_counter`, and `pyperf`

Before optimizing anything, put a **stopwatch** on it:

- **`time.perf_counter()`**: The highest-resolution monotonic clock in Python's standard library. Use it for timing blocks of code or measuring request latency. Never use `time.time()` for benchmarking—wall clocks can jump backward due to **NTP** (*Network Time Protocol*) sync!
- **`timeit`**: Runs a small snippet thousands or millions of times with garbage collection temporarily disabled, taking the minimum/best runs to reduce OS jitter. Great for quick micro-benchmarks (`python -m timeit "..."`).
- **`pyperf`**: A dedicated benchmarking library (`pip install pyperf`) that spawns multiple worker processes, warms up caches, measures distributions (mean ± std dev), and warns you if your benchmark is noisy (e.g., CPU frequency scaling).

### 3.2 Deterministic Profiling: `cProfile` and `pstats`

If `perf_counter` is a **stopwatch** for the whole race, **`cProfile`** is a **lap-by-lap logbook** that records every single function call, how many times it ran (`ncalls`), how much time it spent inside itself (`tottime`), and how much time it spent including sub-calls (`cumtime`).

- **`cProfile`** is built into the standard library (`python -m cProfile -o out.prof app.py`) and hooks into CPython's call events.
- **`pstats`** (`python -m pstats out.prof` or `pstats.Stats("out.prof")`) reads, sorts (by `cumtime` or `tottime`), and filters `.prof` files.
- **Trade-off**: Because `cProfile` intercepts every Python call, it adds noticeable overhead and slightly distorts timings for tiny functions.

### 3.3 Sampling Profilers & Flame Graphs: `py-spy`, `scalene`, `pyinstrument`, `austin`

> **Deep Dive (Optional / Skim for Now):** Sampling profilers do *not* hook every function call. Instead, like a **security camera snapping a photo 100 times per second**, they pause or inspect the call stack on a timer (e.g., every 10 ms) and count which functions appear most often. Functions that run longer appear in more snapshots. Because overhead is tiny (often 1–3%), sampling profilers are safe to attach to live production servers!

A **Flame Graph** visualizes those stack snapshots as stacked horizontal bars:
- **X-axis**: Total sampled time (wider bar = more time spent there—*not* chronological order!).
- **Y-axis**: Call stack depth (bottom = entry point like `uvicorn.run`, top = leaf function doing the actual work).

Key tools in Python:
- **`py-spy`**: Written in Rust; attaches to a running Python process by PID (`py-spy top --pid 12345` or `py-spy record -o profile.svg --pid 12345`) by reading `/proc/<pid>/mem` directly on Linux (or using Mach VM APIs on macOS)—zero code changes required! Ideal for profiling a live **FastAPI / Uvicorn** worker.
- **`pyinstrument`**: Statistical profiler with clean, color-coded terminal/HTML call trees that hide framework noise.
- **`scalene`**: Profiles **CPU (Python vs. C time), GPU, and memory** line-by-line, distinguishing time spent in Python bytecode from time spent in C extensions like NumPy.
- **`austin`**: Ultra-fast C-based frame-stack sampler for CPython with low overhead and flame graph export.

### 3.4 Memory Profiling: `tracemalloc` and `memray`

CPU isn't the only bottleneck—sometimes your service slows down or crashes (OOMKilled) because it allocates too many objects or leaks memory.

- **`tracemalloc`** (stdlib): Tracks Python heap allocations (`malloc` calls inside CPython) and records the exact file and line number where each object was allocated. Great for comparing two memory snapshots (`snap2.compare_to(snap1, "lineno")`) to spot leaks in pure Python code.
- **`memray`** (by Bloomberg): A native profiler that tracks **both Python allocations and C/C++ extension allocations** (NumPy, PyTorch, `cryptography`, `orjson`), generates interactive flame graphs of peak memory and leaked memory, and supports live tracking (`memray run --live app.py`).

### 3.5 Event Loop Lag in `asyncio`

Imagine a **single-lane tollbooth** handling 1,000 cars per second. As long as each car taps its card (`await`ing non-blocking I/O), traffic flies. If one driver parks in the booth for 500 ms to count coins (a synchronous `time.sleep(0.5)`, heavy CPU loop, or blocking `requests.get()`), *all 1,000 cars behind them freeze*.

That delay between when a scheduled coroutine *should* have woken up and when the event loop *actually* ran it is **event loop lag**:
- In **FastAPI** / `asyncio`, a single blocked handler stalls *every concurrent request* on that worker!
- You can measure loop lag with a tiny background probe that does `await asyncio.sleep(0.1)` and checks how much longer than `0.1s` elapsed via `loop.time()`.
- **Fix**: Never block the loop—use `async` libraries (`httpx.AsyncClient`, `asyncpg`) or offload unavoidable sync/CPU work with `await asyncio.to_thread(...)` or a process pool.

### 3.6 Algorithmic Optimization and Data-Structure Choice

No C compiler can rescue an $O(n^2)$ algorithm when $n$ grows to 100,000:
- Membership tests (`x in container`): `list` is $O(n)$ (scans every item); `set` and `dict` are $O(1)$ average hash lookups.
- Queue pops from the front: `list.pop(0)` shifts every remaining element ($O(n)$); `collections.deque.popleft()` is $O(1)$.
- Sorting + top-K: Full `sorted(items)[:5]` is $O(n \log n)$; `heapq.nsmallest(5, items)` is $O(n \log k)$.
- Lookup tables / deduplication: Prefer `dict` / `set` over nested loops.

### 3.7 Vectorization with NumPy

A Python `for` loop over 1,000,000 numbers executes 1,000,000 bytecode iterations, **unboxing** (extracting raw C numbers) and **boxing** (wrapping results back into heap-allocated `PyLongObject` / `PyFloatObject` structs) on each step.

**Vectorization** replaces the Python loop with a single **NumPy** operation (`a * 2 + b`) that runs a tight, **SIMD**-accelerated (*Single Instruction, Multiple Data* — one CPU instruction processing multiple numbers at once) C loop over contiguous raw memory (`float64` / `int64` arrays)—often **20x–100x faster** with a fraction of the RAM.

### 3.8 Caching with `functools.cache`

If a pure function (same inputs always produce the same output) is called repeatedly with identical arguments—like parsing a config, computing a Fibonacci/DP subproblem, or compiling a regex—use **`@functools.cache`** (unbounded) or **`@functools.lru_cache(maxsize=1024)`** (bounded, evicts least-recently-used entries).

- **Warning**: Never use unbounded `@functools.cache` on functions that take arbitrary user input (like request IDs or search queries) in a long-running FastAPI server—that is a guaranteed memory leak! Use `lru_cache(maxsize=...)` instead.

### 3.9 Common Slow Patterns in Python

Three classic micro-patterns quietly burn CPU inside hot loops:

1. **Repeated string concatenation (`s += chunk`)**: Because `str` is immutable, `s += chunk` inside a loop can allocate new strings repeatedly. Collect pieces in a `list` and call `"".join(parts)` once at the end.
2. **Global lookups inside tight loops**: Reading a global name (`len`, `math.sqrt`, or module-level constants) emits `LOAD_GLOBAL`, which checks module and builtin dicts. Binding a hot function to a local variable (`local_sqrt = math.sqrt`) turns it into a fast array-indexed `LOAD_FAST`! (Python 3.11+ adaptive inline caches speed up `LOAD_GLOBAL` too, though `LOAD_FAST` remains fastest.)
3. **Repeated attribute access (`obj.a.b.c`)**: Evaluating `self.config.thresholds.max_retries` on every iteration resolves three attribute lookups per step. Hoist invariant lookups into a local variable before the loop.

### 3.10 Faster JSON: `orjson` and `msgspec`

Python's built-in `json` module is decent, but in JSON-heavy APIs (like **FastAPI**), serialization and validation often become the #1 CPU hotspot.

- **`orjson`**: A Rust-powered JSON library (`pip install orjson`) that serializes dataclasses, `datetime`, `UUID`, and NumPy arrays natively, outputs `bytes` directly (avoiding extra UTF-8 encode/decode steps), and is typically **5x–10x faster** than stdlib `json`.
- **`msgspec`**: A C-accelerated serialization + schema validation library (`pip install msgspec`) supporting JSON, MessagePack, YAML, and TOML. Using `msgspec.Struct` instead of heavy runtime validation can be **10x–50x faster** than naive Python dict/object parsing.
- **FastAPI tip**: Switch FastAPI's default response class to `ORJSONResponse` (`from fastapi.responses import ORJSONResponse`) or return a `Response(content=msgspec.json.encode(data), media_type="application/json")` on hot endpoints!

### 3.11 HTTP Load Testing: `locust`, `k6`, `wrk`, `oha`

You cannot tune an API by hitting `curl` once in your terminal. Load testing simulates hundreds or thousands of concurrent users and reports **throughput (RPS)** and **tail latency (`p95`, `p99` — the slowest 5% and 1% of requests)**:

- **`oha`**: A fast Rust CLI load tester (`oha -n 10000 -c 100 http://127.0.0.1:8000/items`) with a live terminal TUI and latency histograms.
- **`wrk`**: A classic, lightweight C/Lua HTTP benchmarking tool (`wrk -t4 -c100 -d30s http://127.0.0.1:8000/items`).
- **`k6`**: Scriptable in JavaScript (`k6 run script.js`), great for CI/CD performance thresholds and multi-step API flows.
- **`locust`**: Written in Python (`locustfile.py`), lets you define realistic user journeys in Python code with a live web dashboard.

### 3.12 Speeding Up Code: PyPy, Cython, Numba, `mypyc`, and Rust (`PyO3` / `maturin`)

When algorithmic fixes and stdlib tuning aren't enough for CPU-bound hotspots, you have five main accelerators:

| Tool | How It Works | Best For |
| :--- | :--- | :--- |
| **PyPy** | Alternative Python runtime with a **tracing JIT** compiler | Long-running pure-Python services (less ideal if you rely heavily on C-API extensions) |
| **Cython** | Compiles `.pyx` / typed Python into C extensions (`.so`/`.pyd`) | Wrapping C libraries or speeding up typed numeric/loop code |
| **Numba** | `@njit` decorator compiles Python + NumPy subsets to LLVM machine code | Scientific / array-heavy numerical kernels |
| **`mypyc`** | Compiles **type-annotated Python** directly into C extensions | Pure-Python libraries already using strict type hints (e.g., `mypy` itself) |
| **Rust (`PyO3` + `maturin`)** | Write safe, zero-cost native Rust modules exposed to Python | High-throughput parsers, crypto, serializers (`orjson`, `pydantic-core`, `ruff`) |

> **Deep Dive (Optional / Skim for Now):** **PyO3** provides Rust bindings for the CPython C API (`#[pyfunction]`, `#[pymodule]`), letting you release the GIL (`py.allow_threads(...)`) during heavy Rust computation so other Python threads keep running. **`maturin`** is the build tool (`maturin develop` / `maturin build`) that compiles your Rust crate into a `.so`/`.pyd` wheel and installs it into your active virtualenv in one command.

### 3.13 Scaling with Processes, Workers, and Free-Threading

- **Multiple processes / workers**: For I/O-bound and CPU-bound web servers, run multiple worker processes behind a socket listener—e.g. `uvicorn app:app --workers 4` (or Gunicorn managing Uvicorn workers). Each process has its own Python interpreter and its own GIL, so 4 workers can saturate 4 CPU cores.
- **Free-threading (PEP 703, Python 3.13t / 3.14t)**: Builds of CPython with the GIL disabled (`--disable-gil`). Threads can finally execute Python bytecode in parallel across cores within a *single* process—saving memory compared to multi-process workers when sharing large read-only models or caches, provided your C extensions opt into free-threading with `Py_MOD_GIL_NOT_USED`.

### 3.14 Startup-Time Optimization

Slow CLI startup or serverless cold starts usually come from **eager imports** at module top level (importing `pandas`, `torch`, or `boto3` when the user only ran `--help`):

- Measure import costs immediately with **`python -X importtime -c "import my_app"`** (or visualize it with `tuna`).
- **Lazy imports**: Move heavy `import` statements inside the functions or subcommands that actually need them.
- **Avoid heavy work at import time**: Don't open database pools, read large files, or compile huge regexes at module import time unless needed immediately.
- **`PYTHONOPTIMIZE=1` / `-O`** and `.pyc` bytecode caching: Ensure `__pycache__` is pre-compiled in Docker images (`python -m compileall .`) so containers don't re-compile `.py` files on every cold boot.

### 3.15 Serialization Costs: `pickle` vs MessagePack vs Protobuf

When sending data across processes, Redis caches, or microservices, serialization format matters:

| Format | Speed | Size | Cross-Language? | Safety & Notes |
| :--- | :--- | :--- | :--- | :--- |
| **`pickle`** | Fast for Python objects | Medium | No (Python-only) | **Unsafe on untrusted data** (arbitrary code execution on `loads`)! |
| **MessagePack** (`msgpack` / `msgspec`) | Very fast (binary JSON-like) | Compact | Yes | Schemaless binary; great drop-in replacement for JSON in Redis/IPC |
| **Protobuf** (`protobuf`) | Fast (generated C++/upb) | Very compact | Yes (strict `.proto` schema) | Best for typed gRPC microservices and backward/forward schema evolution |

---

## 4. How It Works Under the Hood

Optimization is a **closed feedback loop**, never a one-shot guess:

```mermaid
flowchart LR
    A["1. Baseline Load Test (oha / k6 / locust)"] --> B["2. Measure Bottleneck"]
    B --> C["CPU Hotspots (cProfile / py-spy)"]
    B --> D["Memory Growth (tracemalloc / memray)"]
    B --> E["Event Loop Lag (asyncio probe)"]
    C --> F["3. Fix Root Cause (Algorithm, Caching, orjson, PyO3)"]
    D --> F
    E --> F
    F --> G["4. Re-Measure and Compare (pyperf / oha)"]
    G -->|"Target met?"| H["Ship to Production"]
    G -->|"Still slow"| B
```

1. **Establish a baseline**: Record RPS, `p95`/`p99` latency, and memory under realistic load.
2. **Isolate the layer**: Is CPU pinned at 100% (`py-spy`), is RAM climbing (`memray`), or is CPU idle while requests stall (event loop lag or downstream DB wait)?
3. **Fix the biggest bottleneck first** (Amdahl's Law: speeding up a 5% step by 10x only improves total runtime by ~4.5%).
4. **Re-measure** with the exact same benchmark to prove the change helped—and didn't regress memory or tail latency.

---

## 5. Step-by-Step Code Examples

### Example 1: Measuring Properly with `time.perf_counter()` and `timeit`

```python
import time
import timeit


def sum_squares_loop(n: int) -> int:
    total = 0
    for i in range(n):
        total += i * i
    return total


def sum_squares_gen(n: int) -> int:
    return sum(i * i for i in range(n))


# 1. Stopwatch with perf_counter (monotonic, high-resolution)
start = time.perf_counter()
result = sum_squares_loop(100_000)
elapsed_ms = (time.perf_counter() - start) * 1000
print(f"Loop result={result}, elapsed={elapsed_ms:.3f} ms")

# 2. Micro-benchmark with timeit (repeats multiple times, GC disabled)
t_loop = timeit.timeit(lambda: sum_squares_loop(10_000), number=200)
t_gen = timeit.timeit(lambda: sum_squares_gen(10_000), number=200)
print(f"200 runs -> loop: {t_loop:.4f}s, genexpr: {t_gen:.4f}s")
```

### Example 2: Profiling with `cProfile` and `pstats`

```python
import cProfile
import io
import pstats


def slow_lookup(haystack: list[int], needles: list[int]) -> int:
    return sum(1 for x in needles if x in haystack)  # O(n * m)


def fast_lookup(haystack: list[int], needles: list[int]) -> int:
    haystack_set = set(haystack)  # O(m) build, O(1) per lookup
    return sum(1 for x in needles if x in haystack_set)


def workload() -> None:
    data = list(range(10_000))
    queries = list(range(5_000, 15_000))
    slow_lookup(data, queries)
    fast_lookup(data, queries)


profiler = cProfile.Profile()
profiler.enable()
workload()
profiler.disable()

stream = io.StringIO()
stats = pstats.Stats(profiler, stream=stream).sort_stats("cumtime")
stats.print_stats(10)
print(stream.getvalue())
```

### Example 3: Tracking Memory Allocations with `tracemalloc`

```python
import tracemalloc

tracemalloc.start()

snap1 = tracemalloc.take_snapshot()
leaked_list = [f"item-{i}" for i in range(50_000)]
snap2 = tracemalloc.take_snapshot()

top_diffs = snap2.compare_to(snap1, "lineno")
print("Top memory increases:")
for stat in top_diffs[:3]:
    print(" ", stat)

tracemalloc.stop()
```

### Example 4: Detecting `asyncio` Event Loop Lag

```python
import asyncio
import time


async def monitor_loop_lag(interval: float = 0.05, warn_ms: float = 20.0) -> None:
    loop = asyncio.get_running_loop()
    while True:
        expected = loop.time() + interval
        await asyncio.sleep(interval)
        lag_ms = (loop.time() - expected) * 1000
        if lag_ms > warn_ms:
            print(f"[ALERT] Event loop lag: {lag_ms:.1f} ms")


async def bad_blocking_handler() -> None:
    # Simulates blocking sync I/O (e.g., requests.get or time.sleep) on the loop!
    time.sleep(0.12)


async def main() -> None:
    monitor = asyncio.create_task(monitor_loop_lag())
    await asyncio.sleep(0.06)
    await bad_blocking_handler()
    await asyncio.sleep(0.06)
    monitor.cancel()


asyncio.run(main())
```

### Example 5: Caching, Local Variable Hoisting, and String Joining

```python
import functools
import math


@functools.lru_cache(maxsize=512)
def expensive_tax_rate(region_code: str) -> float:
    # Pretend this parses complex rules
    return 0.0825 if region_code == "US-TX" else 0.07


def compute_distances_fast(points: list[tuple[float, float]]) -> list[float]:
    # Hoist global/attribute lookup into a fast local variable (LOAD_FAST)
    local_hypot = math.hypot
    return [local_hypot(x, y) for x, y in points]


def build_csv_fast(rows: list[list[str]]) -> str:
    # Avoid O(n^2) repeated string concatenation; join once at the end
    return "\n".join(",".join(row) for row in rows)
```

### Example 6: FastAPI with `ORJSONResponse` and `msgspec`

```python
from fastapi import FastAPI, Response
from fastapi.responses import ORJSONResponse
import msgspec

# Use ORJSONResponse as the default for all endpoints
app = FastAPI(default_response_class=ORJSONResponse)


class Item(msgspec.Struct):
    id: int
    name: str
    price: float


@app.get("/items")
async def list_items() -> list[dict]:
    # Serialized by orjson (5-10x faster than stdlib json)
    return [{"id": 1, "name": "Widget", "price": 9.99}]


@app.get("/items-msgspec")
async def list_items_msgspec() -> Response:
    payload = [Item(id=1, name="Widget", price=9.99)]
    return Response(
        content=msgspec.json.encode(payload),
        media_type="application/json",
    )
```

---

## 6. Common Beginner Mistakes

1. **Optimizing without profiling first**: Spending hours micro-optimizing a helper function that accounts for 0.2% of total runtime while ignoring an unindexed SQL query or an $O(n^2)$ loop.
2. **Using `time.time()` for benchmarks**: Wall-clock time can jump backward or forward; always use `time.perf_counter()` or `pyperf`.
3. **Unbounded `@functools.cache` in web servers**: Caching by `user_id` or `query` without `maxsize` causes memory to grow forever until the container is OOMKilled.
4. **Blocking the `asyncio` event loop**: Calling `time.sleep()`, `requests.get()`, or CPU-heavy loops inside `async def` routes freezes *all* concurrent requests on that worker.
5. **Running a single Uvicorn worker in production**: `uvicorn app:app` uses 1 process by default; always size `--workers` (or use a process manager) for multi-core machines—and remember not to keep in-memory state across workers!

---

## 7. Real-World Usage

In a production **FastAPI + Uvicorn** backend, here is the practical performance playbook:

1. **Load test before deploying**: Run `oha -n 10000 -c 100 http://localhost:8000/endpoint` or `k6` / `locust` to find your saturation point (`p95`/`p99` latency and RPS).
2. **Profile a live worker without restarting it**:
   ```bash
   py-spy record -o flame.svg --pid $(pgrep -f uvicorn | head -n1) --duration 15
   ```
   Open `flame.svg` in a browser—wide plateaus at the top immediately reveal whether time is spent in Pydantic/JSON serialization, SQL drivers, or your business logic.
3. **Swap to `ORJSONResponse` / `msgspec`** for large JSON payloads.
4. **Check memory growth** on staging with `memray run -o out.bin -m uvicorn app:app` and inspect leaks with `memray flamegraph out.bin`.
5. **Measure startup time** with `python -X importtime -c "import app.main"` to keep container cold starts and CLI tools snappy.

---

## 8. Quick Cheat Sheet

| Goal | Tool / Technique | Command / Pattern |
| :--- | :--- | :--- |
| Micro-benchmark | `time.perf_counter()`, `timeit`, `pyperf` | `python -m timeit "..."` |
| Deterministic CPU profile | `cProfile`, `pstats` | `python -m cProfile -s cumtime app.py` |
| Live Flame Graph (zero restart) | `py-spy`, `pyinstrument`, `scalene`, `austin` | `py-spy record -o flame.svg --pid <PID>` |
| Memory leak / peak RAM | `tracemalloc`, `memray` | `memray run app.py && memray flamegraph` |
| Asyncio stalls | Event loop lag probe | Compare `loop.time()` before/after `await asyncio.sleep()` |
| Fast JSON in FastAPI | `orjson`, `msgspec` | `FastAPI(default_response_class=ORJSONResponse)` |
| HTTP load testing | `oha`, `wrk`, `k6`, `locust` | `oha -n 5000 -c 50 http://127.0.0.1:8000/` |
| Native speedup | Cython, Numba, `mypyc`, PyO3 + `maturin` | `maturin develop --release` |
| Startup-time profiling | `-X importtime` | `python -X importtime -c "import app"` |

---

## 9. Practice Exercises

1. **Spot the $O(n^2)$ Bug**: Write a script that checks 10,000 IDs against a list of 50,000 IDs, profile it with `cProfile`, then replace the `list` with a `set` and compare timings using `time.perf_counter()`.
2. **Build a Flame Graph**: Start a small FastAPI server with an intentionally slow CPU endpoint (e.g., summing `i * i` for `10_000_000`), hit it with `oha` or a loop of `curl` requests, and capture a flame graph with `py-spy record`.
3. **Hunt a Memory Leak**: Use `tracemalloc` snapshots to catch a function that appends to a module-level list on every call.
4. **Measure Import Time**: Run `python -X importtime` on a script that imports `json`, `pathlib`, and `asyncio`, and identify the three slowest imports.

---

## 10. Mastery Checkpoint

Before moving on to the Capstone Project, make sure you can answer:

- Why should you always profile before optimizing, and why is `time.perf_counter()` preferred over `time.time()`?
- What is the difference between a deterministic profiler (`cProfile`) and a sampling profiler (`py-spy`, `scalene`, `austin`)?
- How do you read a flame graph's X-axis and Y-axis?
- What causes `asyncio` event loop lag, and how does it affect FastAPI concurrency?
- When would you choose `ORJSONResponse` or `msgspec` over stdlib `json`, and `MessagePack`/`Protobuf` over `pickle`?
- When should you reach for algorithmic fixes vs. NumPy vectorization vs. Cython/Numba/PyO3?

---

> **Next:** [Capstone Project →](./capstone-project.md)
