# Phase 8 Capstone Project: Framework-Free Runtime & Streaming Systems

> **Navigation:** [← Chapter 9: Performance and Profiling in Python](./ch09-performance-and-profiling-in-python.md) | [Phase 8 Home](./README.md)

## Goal
Build four production-minded systems **without using any web framework** (no FastAPI, Django, or Flask) so you master the exact runtime, I/O, signal, and profiling primitives that frameworks like FastAPI + Uvicorn rely on underneath.

## Requirements Checklist
- [ ] **Streaming CLI Pipeline:** A CLI tool (`argparse` or Typer) with a generator-based streaming pipeline that processes a large CSV or log file in constant memory.
- [ ] **TCP Chat Server (Two Versions):**
  - Version A using `asyncio` streams (`asyncio.start_server`, `StreamReader`/`StreamWriter`, `drain()`).
  - Version B using raw `socket` + `selectors` (`DefaultSelector`, non-blocking sockets).
- [ ] **Graceful-Shutdown-Aware HTTP Server:** Handles `SIGINT`/`SIGTERM`, stops accepting new connections, drains in-flight requests with a timeout, and closes sockets cleanly. (*Hint:* Pair `asyncio.start_server` returning a minimal HTTP/1.1 response with an `asyncio.Event` for shutdown and `asyncio.wait_for` to drain in-flight tasks.)
- [ ] **Profiling Report:** A Markdown report with a flame graph (e.g., via `py-spy record -o profile.svg -- ...` or `pyinstrument`) and concrete findings (before/after optimization numbers).

---

## Suggested Project Layout
```text
runtime-lab/
├── pyproject.toml
├── README.md
├── REPORT.md                # Profiling findings + flame graph SVG
├── src/
│   └── runtime_lab/
│       ├── __init__.py
│       ├── stream_cli.py    # Constant-memory CSV/log streaming CLI
│       ├── chat_asyncio.py  # asyncio TCP chat server
│       ├── chat_selectors.py# socket + selectors TCP chat server
│       └── graceful_http.py # SIGINT/SIGTERM graceful-shutdown HTTP server
└── tests/
    └── test_runtime_lab.py
```

---

> **Next Phase:** [Phase 9: SQL and Database Engineering →](../phase-09-sql-database-engineering/README.md)
