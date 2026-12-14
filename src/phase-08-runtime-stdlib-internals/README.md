# Phase 8: Python Runtime and Standard Library Internals

**Goal:** Understand how Python works beneath frameworks (like **FastAPI**, Uvicorn, and Starlette) so every abstraction above it becomes predictable, debuggable, and fast.

> **How to read this phase:** Every chapter opens with everyday analogies before exact CPython 3.13/3.14 & stdlib internals, includes visual **Mermaid diagrams**, and marks deep C/OS-level details as **Deep Dive (Optional / Skim for Now)**. Where relevant, we highlight how these internals power **FastAPI** backends (`uvicorn`, `httpx`, `orjson`/`msgspec`, `watchfiles`, graceful `SIGTERM` shutdown, and `py-spy` profiling).

---

## Chapters

| # | Chapter | What You'll Learn | Notes |
| :---: | :--- | :--- | :--- |
| 1 | [Python Runtime Architecture](./ch01-python-runtime-architecture.md) | CPython startup (`site`, `sys.path`), `builtins`, `sys`, `.so`/`.pyd`, C API & Stable ABI, PyO3/Cython, baseline process+thread model | [Read Chapter 1](./ch01-python-runtime-architecture.md) |
| 2 | [File System and Paths](./ch02-file-system-and-paths.md) | `open()`, `pathlib.Path`, `shutil`/`scandir`, FDs, `stat`, `os.replace` atomic writes, `tempfile`, `mmap`, `watchfiles`, `aiofiles` | [Read Chapter 2](./ch02-file-system-and-paths.md) |
| 3 | [Bytes, Encodings and Binary Data](./ch03-bytes-encodings-and-binary-data.md) | `bytes`/`bytearray`/`memoryview`, UTF-8 & `errors=`, `struct`, endianness, `io` layers, `base64`, `zlib`/Zstd, buffer protocol | [Read Chapter 3](./ch03-bytes-encodings-and-binary-data.md) |
| 4 | [Streams, I/O and Streaming Pipelines](./ch04-streams-io-and-streaming-pipelines.md) | File iterators, generator pipelines, `csv`, `StreamReader`/`StreamWriter`, `drain()` backpressure, `httpx` streaming, JSONL | [Read Chapter 4](./ch04-streams-io-and-streaming-pipelines.md) |
| 5 | [Signals, Events and Hooks](./ch05-signals-events-and-hooks.md) | Observer pattern, `Event`, `SIGINT`/`SIGTERM`, `atexit`, `excepthook`, PEP 578 audit hooks, PEP 669 `sys.monitoring`, pub/sub | [Read Chapter 5](./ch05-signals-events-and-hooks.md) |
| 6 | [Networking in Python](./ch06-networking-in-python.md) | `socket`, `selectors`, `ssl`, `http.client`, `requests`/`httpx`/`aiohttp`, pooling, timeouts, UDP, WebSockets, Unix sockets, HTTP/2 | [Read Chapter 6](./ch06-networking-in-python.md) |
| 7 | [Process and OS Interaction](./ch07-process-and-os-interaction.md) | `argparse`/Typer, `os.environ`, exit codes, `SIGTERM`, `subprocess`, `shlex`, `fork`/`exec`, `psutil`, `systemd`, `resource`, async subprocess | [Read Chapter 7](./ch07-process-and-os-interaction.md) |
| 8 | [CPython Internals Deep Dive](./ch08-cpython-internals-deep-dive.md) | `PyObject`/`PyTypeObject`, `Py_INCREF`/`DECREF`, compile & eval loop, inline caches, `pymalloc`/`mimalloc`, compact dicts, copy-and-patch JIT | [Read Chapter 8](./ch08-cpython-internals-deep-dive.md) |
| 9 | [Performance and Profiling in Python](./ch09-performance-and-profiling-in-python.md) | `timeit`/`pyperf`, `cProfile`, `py-spy`/`scalene`, `tracemalloc`/`memray`, loop lag, NumPy, `orjson`/`msgspec`, `locust`/`k6`/`oha`, PyO3 | [Read Chapter 9](./ch09-performance-and-profiling-in-python.md) |

---

## Capstone Project

- [Phase 8 Capstone: Streaming CLI, TCP Chat, Graceful HTTP Server & Flame Graph Report](./capstone-project.md)
