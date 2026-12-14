# Chapter 4: Logging and Debugging

> **Navigation:** [← Chapter 3: Configuration and Environment Variables](./ch03-configuration-and-environment-variables.md) | [Phase 6 Home](./README.md) | [Chapter 5: Testing →](./ch05-testing.md)

---

## 1. Introduction

When your Python script breaks on your laptop, you can stare at the terminal and add a quick `print(x)`. When your web API crashes at 3:00 AM on a cloud server handling 500 requests per second—with no terminal attached—`print()` is useless. You need a **flight data recorder** that records what happened, when it happened, which user request triggered it, and how severe it was, *without* slowing down your app or leaking passwords.

And when a bug *is* tricky—whether it's a subtle logic error, a deadlocked thread, a 10x CPU slowdown, or a slow memory leak—professional engineers don't guess randomly. They use systematic **debugging** and **profiling** tools.

By the end of this chapter, you will know how to:
- Replace `print()` with Python's **`logging`** module (**loggers, handlers, formatters, levels, filters, and propagation**).
- Configure logging cleanly with **`logging.config.dictConfig`**.
- Emit machine-parseable **structured logs** (**JSON**, **`structlog`**, and **`loguru`** awareness) and attach **correlation IDs** using **`contextvars`**.
- Capture full stack traces with **`logging.exception`** and avoid common **logging pitfalls** (eager f-string formatting, logging secrets).
- Step through code interactively with **`pdb`**, **`breakpoint()`**, **`PYTHONBREAKPOINT`**, **VS Code / PyCharm debuggers**, and **`debugpy`**.
- Diagnose crashes and deprecation notices using **`faulthandler`** and **`warnings` / `-W error`**.
- Hunt down bottlenecks and memory leaks with **CPU profilers** (`cProfile`, `pstats`, `snakeviz`, `py-spy`, `pyinstrument`, `scalene`) and **memory profilers** (`tracemalloc`, `memray`).

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **Exceptions and `try/except`** (Phase 1–2).
- **Asyncio basics** (helpful for `contextvars`, Phase 4).
- **Virtual environments and CLI tools** (`uv` / `pip`, Phase 6 Chapter 2).

---

## 3. Simple Point-by-Point Explanations

### 3.1 `logging` vs. `print` (The "Flight Data Recorder" Analogy)

Using **`print()`** in production is like **shouting out the window**: once the sound fades, it's gone, you can't tell *which* room shouted, you can't turn down "noise" without editing your code, and you can't easily route urgent alarms to a separate file.

Python's **`logging`** module is an airplane's **flight data recorder (black box)**:
- Every event has a **timestamp**, a **source name** (which module emitted it), and a **severity level** (`DEBUG`, `INFO`, `WARNING`, `ERROR`, `CRITICAL`).
- You can turn `DEBUG` messages off in production with **one config change**—zero code edits.
- You can send logs simultaneously to the **console**, a **rotating file**, or a **centralized log collector** (Datadog, Grafana Loki, CloudWatch).
- **`print()`** belongs in **CLI tools** meant for human terminal output—never in libraries or backend services.

---

### 3.2 Loggers, Handlers, Formatters, Levels, and Propagation

Python's `logging` architecture separates **creating** a log message from **deciding where and how it is written**:

1. **Logger (`logging.getLogger(__name__)`):** The entry point your code calls (e.g., `logger.info(...)`). Using `__name__` creates a dot-separated hierarchy matching your package structure (`myapp.api.orders` is a child of `myapp.api`, which is a child of `myapp`, which is a child of the `root` logger).
2. **Level:** Severity threshold (`DEBUG=10 < INFO=20 < WARNING=30 < ERROR=40 < CRITICAL=50`). Messages below the logger's or handler's level are dropped immediately.
3. **Filter (optional):** Fine-grained gate that can inspect, drop, or enrich a `LogRecord` (for example, adding a `request_id` or redacting tokens).
4. **Handler:** Decides *where* the log goes (`StreamHandler` for stderr/stdout, `RotatingFileHandler` for disk files, `NullHandler` for libraries). One logger can have multiple handlers.
5. **Formatter:** Controls *how* the log looks (plain text vs. JSON, timestamp format, module name).
6. **Propagation:** By default (`propagate = True`), after a child logger handles a record, it **passes the record upward** to its parent loggers all the way to the `root` logger. That's why you usually attach handlers *only* to the `root` (or top-level app) logger—attaching handlers to both a child and the root prints every log twice!

```mermaid
flowchart TD
    A["logger.info('Order created')"] --> B{"Logger Level >= INFO?"}
    B -- No --> X["Drop Record"]
    B -- Yes --> C{"Logger Filters Pass?"}
    C -- No --> X
    C -- Yes --> D["Send to Logger's Handlers"]
    D --> E{"Handler Level & Filters Pass?"}
    E -- Yes --> F["Formatter formats LogRecord -> Output (Console / File)"]
    C --> G{"propagate == True?"}
    G -- Yes --> H["Pass to Parent Logger (up to Root)"]
```

---

### 3.3 `logging.config.dictConfig`

Configuring loggers, handlers, and formatters with dozens of imperative `.addHandler()` calls gets messy fast. **`logging.config.dictConfig`** lets you declare your entire logging setup in **one clean dictionary** (which can even be loaded from TOML/YAML/JSON):

```python
import logging
import logging.config

LOGGING_CONFIG = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {
        "standard": {
            "format": "%(asctime)s | %(levelname)-8s | %(name)s | %(message)s",
        },
    },
    "handlers": {
        "console": {
            "class": "logging.StreamHandler",
            "level": "INFO",
            "formatter": "standard",
        },
    },
    "root": {
        "level": "INFO",
        "handlers": ["console"],
    },
}

logging.config.dictConfig(LOGGING_CONFIG)
logger = logging.getLogger("myapp.startup")
logger.info("Configuration loaded successfully")
```

Notice **`"disable_existing_loggers": False`**—always set this so third-party libraries (like `uvicorn`, `sqlalchemy`, or `httpx`) that created loggers at import time aren't accidentally silenced!

---

### 3.4 Structured Logging (`structlog`, JSON Formatters, `loguru`)

Plain text logs like `"2026-12-11 10:00:01 User 42 paid $19.99"` are easy for humans to read, but painful for log search tools when you want to query *"show me all failed payments where `amount > 100`."*

**Structured logging** emits each log event as a **JSON object** with key-value fields:

```json
{"timestamp": "2026-12-11T10:00:01Z", "level": "info", "event": "payment_succeeded", "user_id": 42, "amount": 19.99}
```

Three common ways to do this in Python:
1. **Standard `logging` + JSON formatter** (e.g., `python-json-logger` or a custom `logging.Formatter` calling `json.dumps()`): Zero changes to existing `logger.info(...)` calls.
2. **`structlog`:** The gold standard for production Python backends. In development, it renders colorful, human-friendly console lines; in production, it renders clean JSON—using the exact same `log.info("payment_succeeded", user_id=42, amount=19.99)` call!
3. **`loguru`:** A popular third-party library offering a batteries-included, ergonomic `logger` (`from loguru import logger`) with built-in rotation, color, and `serialize=True` JSON output—great for scripts and apps, though libraries should still stick to stdlib `logging`.

---

### 3.5 Correlation IDs with `contextvars`

Imagine 200 users hitting your API at the exact same second. Their log lines are interleaved in your log stream:
- `INFO Checking inventory`
- `INFO Charging card`
- `ERROR Card declined`

*Which* user's card was declined? You need a **correlation ID** (or `request_id`) attached to every log line belonging to that request—without passing `request_id` as an extra parameter into every single helper function!

Python's **`contextvars.ContextVar`** works like a thread-local variable (*a variable whose value is isolated per thread—and for `asyncio`, per task*) that **also works seamlessly across `async`/`await` tasks**. You set `request_id_var.set("req-9f3a")` once in your web middleware, and any logger filter or `structlog` processor down the call stack can read `request_id_var.get()` automatically.

---

### 3.6 Tracebacks and `logging.exception`

When an exception occurs inside an `except` block, **`logger.error("Failed")` only logs the string `"Failed"`**—losing the entire stack trace!

Always use **`logger.exception("Failed while charging card")`** (which logs at `ERROR` level and automatically attaches `exc_info=True`, printing the full traceback), or pass `exc_info=True` to any level (`logger.critical("...", exc_info=True)`).

```python
import logging

logger = logging.getLogger(__name__)


def parse_count(raw: str) -> int | None:
    try:
        return int(raw)
    except ValueError:
        logger.exception("Invalid count received: %s", raw)
        return None
```

---

### 3.7 Logging Pitfalls (Eager Formatting & Logging Secrets)

1. **Eager f-string formatting:**
   - **Bad:** `logger.debug(f"Payload: {expensive_serialize(data)}")` — Python evaluates the f-string *before* checking if `DEBUG` is enabled, wasting CPU on every request!
   - **Good:** `logger.debug("Payload: %s", data)` — Lazy `%s` formatting only formats the string if the `DEBUG` level is actually active.
2. **Logging secrets / PII (*Personally Identifiable Information*):**
   - Never log raw `Authorization` headers, passwords, API keys, JWTs, or credit card numbers. Even `logger.exception()` can leak local variables if you use verbose tracebacks (`show_locals=True` in Rich/Loguru) in production—keep local-variable dumping **off** in production!

---

### 3.8 `pdb`, `breakpoint()`, and `PYTHONBREAKPOINT`

When logs aren't enough, pause execution and inspect live variables with Python's built-in debugger, **`pdb`**:
- Insert **`breakpoint()`** anywhere in your code (available since Python 3.7).
- Run your script normally. Execution pauses at `breakpoint()` and opens an interactive `(Pdb)` prompt.

Essential `pdb` commands:
- `n` (**next**): Run the current line and step *over* function calls.
- `s` (**step**): Step *into* the function called on the current line.
- `c` (**continue**): Resume running until the next breakpoint or crash.
- `l` (**list**): Show surrounding source lines.
- `p expr` (**print**): Evaluate and print any Python expression (`p user.email`).
- `w` (**where**): Print the current call stack.
- `q` (**quit**): Abort execution.

**`PYTHONBREAKPOINT` environment variable:**
- `PYTHONBREAKPOINT=0 python app.py` **disables all `breakpoint()` calls** without editing your code (great safety net in CI/production).
- `PYTHONBREAKPOINT=ipdb.set_trace python app.py` swaps `pdb` for a richer debugger like `ipdb` or `pudb`!

---

### 3.9 The VS Code and PyCharm Debuggers (and Remote `debugpy`)

While `pdb` works everywhere over SSH, visual IDE debuggers in **VS Code** (via Microsoft's Python Debugger extension powered by **`debugpy`**) and **PyCharm** make complex debugging much faster:
- **Gutter breakpoints & conditional breakpoints:** Right-click a breakpoint to pause *only* when `user_id == 42` or on the 100th loop iteration.
- **Watch pane & Call Stack:** Click any frame in the call stack to inspect its local variables without typing `p ...`.
- **Exception breakpoints:** Automatically pause the instant an uncaught (or even caught) exception is raised.

> **Deep Dive (Optional / Skim for Now): Remote Debugging (`debugpy` & Attach-to-Process)**
>
> Sometimes a bug only reproduces inside a Docker container or remote VM. With **`debugpy`**, you can start your Python app listening on a debug port and attach VS Code remotely:
> ```python
> import debugpy
>
> debugpy.listen(("0.0.0.0", 5678))
> debugpy.wait_for_client()  # Optional: pause until IDE attaches
> ```
> You can also attach to an *already-running* Python process by PID (`python -m debugpy --listen 5678 --pid <PID>`), or attach **`gdb`** / **`py-spy`** on Linux if the process is completely frozen. **Never leave `debugpy` listening on `0.0.0.0` in production**—it grants full code execution to anyone who connects!

---

### 3.10 `faulthandler`

What if Python crashes with a **Segmentation Fault** (often inside a C extension like NumPy or a database driver) or **hangs forever** without printing a Python traceback?

Python's built-in **`faulthandler`** module dumps low-level tracebacks of *all* threads directly to `stderr`:
- Enable via CLI flag: **`python -X faulthandler app.py`** (or `PYTHONFAULTHANDLER=1`).
- Enable in code: `import faulthandler; faulthandler.enable()`.
- Dump stack traces if a task hangs for >10 seconds: `faulthandler.dump_traceback_later(10, repeat=True)`.

---

### 3.11 `warnings` and `-W error`

Python and third-party libraries use the **`warnings`** module to tell you about **upcoming breaking changes** (`DeprecationWarning`), unclosed files (`ResourceWarning`), or risky patterns—without crashing your app immediately.

By default, Python hides `DeprecationWarning` in normal runs. During development and CI, turn warnings into loud errors so you fix them before upgrading Python breaks your app:
- Run pytest or Python with **`-W error`** (e.g., `python -W error script.py` or `pytest -W error`).
- Emit your own deprecation warnings in library code:

```python
import warnings


def old_helper() -> None:
    warnings.warn(
        "old_helper() is deprecated and will be removed in v2.0; use new_helper().",
        DeprecationWarning,
        stacklevel=2,
    )
```

---

### 3.12 CPU Profiling (`cProfile`, `pstats`, `snakeviz`, `py-spy`, `pyinstrument`, `scalene`)

**Premature optimization is a trap—measure first!** CPU profilers tell you *which functions* actually consume your runtime (**deterministic** profilers record every call with exact counts and higher overhead; **sampling** profilers snapshot the call stack periodically with low overhead):

| Tool | Type | Overhead | Best For |
| :--- | :--- | :--- | :--- |
| **`cProfile` + `pstats`** | Deterministic (stdlib) | Medium | Quick function-level timing (`python -m cProfile -s tottime app.py`) |
| **`snakeviz`** | Visualizer for `cProfile` | None (post-run) | Interactive browser icicle/sunburst flamegraphs from `.prof` files |
| **`pyinstrument`** | Statistical (sampling) | Low | Clean, human-readable call-stack trees showing where wall-clock time went |
| **`py-spy`** | Sampling (external Rust tool) | **Near-zero** | Attaching to a **live production process** by PID without restarting it (`py-spy top --pid 1234`) |
| **`scalene`** | CPU + GPU + Memory profiler | Low | Separating **Python time vs. C/native time** and **line-by-line memory** allocations |

---

### 3.13 Memory Profiling (`tracemalloc` and `memray`)

When your backend's RAM usage climbs steadily until the OS kills it (`OOMKilled` — *Out-Of-Memory killed*), you need a memory profiler:

- **`tracemalloc` (stdlib):** Tracks Python memory allocations by file and line number. Great for comparing two snapshots in tests or scripts to spot leaking lists/caches.
- **`memray` (Bloomberg, Linux/macOS):** A powerful, low-overhead memory profiler that tracks **both Python and C/C++ allocations** (NumPy, Polars, PyTorch) and generates interactive HTML **flamegraphs** of peak memory and leaks.

> **Deep Dive (Optional / Skim for Now): `py-spy` and `memray` in Practice**
>
> - **Flamegraphs with `py-spy`:** `py-spy record -o profile.svg --pid <PID>` samples a live process for 30 seconds and writes an interactive SVG flamegraph—wide bars show functions burning the most CPU.
> - **Leak hunting with `memray`:** Run `memray run -o out.bin app.py`, then `memray flamegraph out.bin` to see the exact call stack holding onto memory.

---

### 3.14 Systematic Debugging Workflows

When faced with a stubborn bug, follow this 5-step loop instead of guessing:
1. **Reproduce:** Make the bug happen reliably with the smallest possible input or failing test.
2. **Isolate:** Narrow down *where* it breaks (binary search with logs, `git bisect`, or disabling half the pipeline).
3. **Inspect:** Look at actual values (`breakpoint()`, `logger.exception`, `faulthandler`, or profiler output)—never assume a variable holds what you think.
4. **Fix:** Address the root cause, not just the symptom.
5. **Prevent:** Write a **regression test** so the bug can never silently return.

---

## 4. How It Works Under the Hood

Every time you call `logger.info("User %s logged in", username)`, Python does **not** immediately write to disk:
1. First, `logger.isEnabledFor(logging.INFO)` checks the logger's effective level (walking up to parent loggers if `NOTSET`). If disabled, the call returns in nanoseconds—that is why lazy `%s` formatting is so fast!
2. If enabled, Python constructs a **`LogRecord`** object containing the message template, arguments, timestamp, filename, line number, thread/process IDs, and optional `exc_info`.
3. The record passes through any **Filters** on the logger, then through each **Handler** (which runs its own level check, filters, and **Formatter** to turn the `LogRecord` into a string/JSON), and finally **propagates** up to parent loggers' handlers.

For **`cProfile`** vs. **sampling profilers (`py-spy`, `pyinstrument`)**:
- `cProfile` hooks into Python's C-level function-call/return events (`sys.setprofile`), recording *every* call—accurate counts, but adds overhead to tight Python loops.
- `py-spy` runs *outside* the Python process and reads Python's memory (with `process_vm_readv` on Linux) 100 times per second, giving near-zero overhead even in production.

---

## 5. Step-by-Step Code Examples

### Example 1: Correlation IDs with `contextvars` + `logging.Filter`

This pattern automatically injects `request_id` into every log record in the current async task or thread:

```python
import contextvars
import logging

request_id_var: contextvars.ContextVar[str] = contextvars.ContextVar(
    "request_id", default="-"
)


class RequestIdFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        record.request_id = request_id_var.get()  # Attaches request_id onto LogRecord for %(request_id)s
        return True


handler = logging.StreamHandler()
handler.addFilter(RequestIdFilter())
handler.setFormatter(
    logging.Formatter("%(asctime)s | %(levelname)s | req=%(request_id)s | %(message)s")
)

logger = logging.getLogger("api")
logger.setLevel(logging.INFO)
logger.addHandler(handler)
logger.propagate = False


def handle_request(req_id: str) -> None:
    # Save token and reset in finally so request IDs never leak across reused tasks/threads
    token = request_id_var.set(req_id)
    try:
        logger.info("Processing order")
    finally:
        request_id_var.reset(token)


if __name__ == "__main__":
    handle_request("req-101")
```

### Example 2: Finding Top Memory Allocators with `tracemalloc`

```python
import tracemalloc

tracemalloc.start()

# Code suspected of high memory usage
big_list = [f"item-{i}" for i in range(100_000)]

snapshot = tracemalloc.take_snapshot()
top_stats = snapshot.statistics("lineno")

print("Top 3 memory allocations:")
for stat in top_stats[:3]:
    print(stat)
```

---

## 6. Common Beginner Mistakes

1. **Duplicate log lines:** Attaching a `StreamHandler` to a child logger *and* calling `logging.basicConfig()` (which attaches a handler to `root`). Fix: configure handlers in one place (`dictConfig` on `root`) or set `logger.propagate = False`.
2. **Using `f"..."` inside `logger.debug()`:** Evaluates the string even when `DEBUG` is off. Use `logger.debug("User %s", user_id)` (or `structlog` keyword args).
3. **Calling `logging.basicConfig()` inside a library:** Libraries should only do `logging.getLogger(__name__).addHandler(logging.NullHandler())` and let the application configure handlers.
4. **Swallowing tracebacks with `logger.error(str(e))`:** Always use `logger.exception("...")` inside `except` blocks so you don't lose the stack trace.
5. **Forgetting `breakpoint()` in committed code:** Always remove `breakpoint()` (Ruff rule `T100` catches it automatically!) before committing.

---

## 7. Real-World Usage

In production Python services:
- **FastAPI / Django / Celery** apps configure `logging.config.dictConfig` once at startup—human-readable in local dev, **JSON (`structlog` or `python-json-logger`)** in production.
- **Middleware** generates a UUID `request_id` (or reads `X-Request-ID` from the load balancer), stores it in a **`contextvars.ContextVar`**, and resets it in `finally`.
- **CI pipelines** run `pytest -W error` to catch deprecations early and Ruff `T201`/`T100` to ban stray `print()` and `breakpoint()` calls.
- **Performance issues** are triaged with **`py-spy`** or **`pyinstrument`** in staging/production before optimizing a single line of code.

---

## 8. Quick Cheat Sheet

| Need | Tool / Command |
| :--- | :--- |
| Module logger | `logger = logging.getLogger(__name__)` |
| Log with full traceback | `logger.exception("Context message")` |
| Declarative config | `logging.config.dictConfig(CONFIG)` |
| Request-scoped correlation ID | `contextvars.ContextVar("request_id")` |
| Interactive debugger | `breakpoint()` (disable with `PYTHONBREAKPOINT=0`) |
| Segfault / hang traceback | `python -X faulthandler app.py` |
| Turn warnings into errors | `python -W error app.py` or `pytest -W error` |
| Quick CPU profile | `python -m cProfile -s tottime app.py` |
| Live prod CPU profile | `py-spy top --pid <PID>` |
| Stdlib memory snapshot | `tracemalloc.start()` + `take_snapshot()` |

---

## 9. Practice Exercises

1. **Stop Duplicate Logs:** Write a small script with `dictConfig` that configures a `root` logger at `INFO` and a `myapp.db` logger at `DEBUG` without printing duplicate lines.
2. **Trace a Bug with `pdb`:** Write a function with a subtle off-by-one bug in a loop, place `breakpoint()` before the loop, and step through with `n`, `p`, and `c` to find it.
3. **Profile & Optimize:** Profile two implementations of string concatenation (`+=` in a loop vs. `"".join(...)` on 100,000 items) using `cProfile` and `pstats` to compare total time.
4. **Memory Snapshot:** Use `tracemalloc` to measure the memory difference between building a list of 100,000 numbers vs. iterating with a generator expression.

---

## 10. Mastery Checkpoint

Before moving on to Chapter 5, make sure you can answer **yes** to every item:

- [ ] Can I explain why **`logging`** replaces `print()` in backend apps, and trace a record through **Logger → Filter → Handler → Formatter → Propagation**?
- [ ] Can I configure logging cleanly with **`logging.config.dictConfig`** and **`"disable_existing_loggers": False`**?
- [ ] Do I know why **structured JSON logging** (`structlog` / `loguru`) and **`contextvars` correlation IDs** matter in production?
- [ ] Do I remember to use **`logger.exception()`** for tracebacks and lazy `%s` formatting instead of f-strings?
- [ ] Can I debug interactively with **`breakpoint()` / `pdb` / `PYTHONBREAKPOINT`**, IDE debuggers, **`faulthandler`**, and **`-W error`**?
- [ ] Do I know when to reach for **`cProfile` / `pyinstrument` / `py-spy` / `scalene`** (CPU) vs. **`tracemalloc` / `memray`** (memory)?

---

> **Next:** [Chapter 5: Testing →](./ch05-testing.md)
