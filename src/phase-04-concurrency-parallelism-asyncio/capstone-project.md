# Phase 4 Capstone Project: Async HTTP Client, Crawler & Benchmark Suite

> **Navigation:** [← Chapter 9: Choosing the Right Execution Model](./ch09-choosing-the-right-execution-model.md) | [Phase 4 Home](./README.md)

## Goal
Build an **asynchronous HTTP client and crawler** using `asyncio` and `httpx` with concurrency limits, retries, timeouts, and structured cancellation — then benchmark it against sequential, threaded, and multiprocessing implementations.

## Requirements Checklist
- [ ] **Concurrency limiter:** Bounded parallelism using `asyncio.Semaphore` (e.g., max 10 in-flight requests).
- [ ] **Retry with exponential backoff and jitter:** Retry transient errors (5xx, timeouts, 429) safely.
- [ ] **Per-request timeouts:** Enforce timeouts cleanly with `asyncio.timeout(...)`.
- [ ] **Cancellation:** Structured concurrency with `asyncio.TaskGroup` and graceful cancellation handling (never swallowing `CancelledError`).
- [ ] **Benchmark report:** Compare sequential, `ThreadPoolExecutor`, `ProcessPoolExecutor`, and `asyncio` implementations (include free-threaded Python `3.13t`/`3.14t` results if available).

---

## Suggested Project Layout
```text
async-crawler/
├── pyproject.toml
├── README.md
├── src/
│   └── async_crawler/
│       ├── __init__.py
│       ├── client.py       # Async HTTP client with Semaphore, timeout, backoff + jitter
│       ├── crawler.py      # TaskGroup-based URL crawler
│       └── benchmark.py    # Sequential vs ThreadPool vs ProcessPool vs asyncio runner
└── tests/
    └── test_crawler.py     # pytest + pytest-asyncio + respx/mock tests
```

## Key Implementation Hints
- **Local Test Target:** Spin up a tiny local test server (or mock server with `asyncio.start_server` / `uvicorn` with an artificial `await asyncio.sleep(0.05)` delay) so your benchmarks measure real I/O concurrency without hammering external websites. For unit tests, **`respx`** (an `httpx` mocking library for unit tests) lets you stub responses, timeouts, and `429`/`5xx` retries deterministically.
- **CPU vs I/O Comparison:** Also include a small CPU-bound task (e.g., hashing responses or parsing HTML) to observe where `ThreadPoolExecutor` vs `ProcessPoolExecutor` vs `asyncio` shines.

---

> **Next Phase:** [Phase 5: Type Hints and Runtime Validation →](../phase-05-type-hints-runtime-validation/README.md)
