# Phase 4: Concurrency, Parallelism, and `asyncio`

**Goal:** Understand concurrent execution (threads, processes, the GIL, and the `asyncio` event loop) deeply enough to build efficient Python services and AI workloads.

> **How to read this phase:** Every chapter starts with everyday analogies before exact Python 3.13/3.14 rules, includes visual **Mermaid diagrams**, and marks OS/C-level internals as **Deep Dive (Optional / Skim for Now)** so you can build intuition first.

---

## Chapters

| # | Chapter | What You'll Learn | Notes |
| :---: | :--- | :--- | :--- |
| 1 | [Execution Models](./ch01-execution-models.md) | Sequential vs. sync vs. async, concurrency vs. parallelism, CPU vs. I/O-bound, Amdahl's law, overview | [Read Chapter 1](./ch01-execution-models.md) |
| 2 | [Threads and the Global Interpreter Lock](./ch02-threads-and-the-gil.md) | `threading.Thread`, the GIL, `setswitchinterval`, GIL release on I/O, `threading.local`, PEP 703 & PEP 734 | [Read Chapter 2](./ch02-threads-and-the-gil.md) |
| 3 | [Thread Synchronisation and Thread-Safe Design](./ch03-thread-synchronisation-and-thread-safe-design.md) | Race conditions, atomicity, `Lock`/`RLock`/`Semaphore`/`Event`, `Queue`, deadlocks, `faulthandler` | [Read Chapter 3](./ch03-thread-synchronisation-and-thread-safe-design.md) |
| 4 | [Multiprocessing and Process Pools](./ch04-multiprocessing-and-process-pools.md) | `Process`, `fork`/`spawn`/`forkserver`, `Pool`, `Queue`/`Pipe`, `shared_memory`, pickling, `subprocess`, `gunicorn` | [Read Chapter 4](./ch04-multiprocessing-and-process-pools.md) |
| 5 | [Executors and `concurrent.futures`](./ch05-executors-and-concurrent-futures.md) | `ThreadPoolExecutor`, `ProcessPoolExecutor`, `Future`, `submit`/`map`/`as_completed`/`wait`, `to_thread` | [Read Chapter 5](./ch05-executors-and-concurrent-futures.md) |
| 6 | [Coroutines and `asyncio` Fundamentals](./ch06-coroutines-and-asyncio-fundamentals.md) | `async def`/`await`, `Task`s, `gather` vs. `TaskGroup`, blocking trap, `async for`/`with`, structured concurrency | [Read Chapter 6](./ch06-coroutines-and-asyncio-fundamentals.md) |
| 7 | [The `asyncio` Event Loop Internals](./ch07-the-asyncio-event-loop-internals.md) | Selectors (`epoll`/`kqueue`/IOCP), ready queue, `await` suspension, streams, `uvloop`, `Runner`, eager tasks | [Read Chapter 7](./ch07-the-asyncio-event-loop-internals.md) |
| 8 | [Advanced Async Patterns](./ch08-advanced-async-patterns.md) | `TaskGroup`/`ExceptionGroup`, `asyncio.timeout`, cancellation, retries, `Semaphore`, `Queue`, rate limits, `contextvars` | [Read Chapter 8](./ch08-advanced-async-patterns.md) |
| 9 | [Choosing the Right Execution Model](./ch09-choosing-the-right-execution-model.md) | Decision matrix for HTTP, DB, files, CPU, LLM APIs, embeddings, images, streaming, `uvicorn`/`gunicorn` | [Read Chapter 9](./ch09-choosing-the-right-execution-model.md) |

---

## Capstone Project

- [Phase 4 Capstone: Async HTTP Client & Crawler + Concurrency Benchmark](./capstone-project.md)
