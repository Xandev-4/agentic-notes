# Chapter 5: Signals, Events and Hooks

> **Navigation:** [← Chapter 4: Streams, I/O and Streaming Pipelines](./ch04-streams-io-and-streaming-pipelines.md) | [Phase 8 Home](./README.md) | [Chapter 6: Networking in Python →](./ch06-networking-in-python.md)

---

## 1. Introduction

In a real backend application, things happen that don't fit neatly into a single top-to-bottom function call:

- A user signs up, and three unrelated parts of the system need to react: send a welcome email, update analytics, and provision a starter workspace.
- Kubernetes sends a `SIGTERM` signal telling your FastAPI server to finish in-flight requests and shut down cleanly within 30 seconds.
- A background worker thread crashes with an unhandled exception, and you need a central hook to log structured JSON to Sentry before the thread disappears silently.
- Your security team wants an unbypassable audit log whenever any library calls `open()`, `subprocess`, or `socket.connect()`.

Instead of hardcoding every reaction directly inside the caller ("tight coupling"), Python and its ecosystem give you **signals, events, and hooks**: ways for code to announce *"something happened"* or *"something is about to happen"* while letting other parts of the program subscribe and react independently.

In this chapter, you will learn the observer pattern, callbacks and registries, `threading.Event` vs `asyncio.Event`, OS signals (`SIGINT`/`SIGTERM`), `atexit`, `sys.excepthook` and `threading.excepthook`, PEP 578 audit hooks, PEP 669 `sys.monitoring`, event libraries (`blinker`, `pyee`), Django/Flask signals vs FastAPI `lifespan`, in-process pub/sub, async event queues, and how to prevent memory leaks with `weakref.WeakSet`.

---

## 2. Prerequisites

Before starting this chapter, you should be familiar with:

- Functions as first-class objects, decorators, and closures.
- Basic `threading` and `asyncio` (`async def`, `await`, `asyncio.Queue`) from Phase 4.
- Python's runtime startup and `sys` module from [Chapter 1: Python Runtime Architecture](./ch01-python-runtime-architecture.md).

---

## 3. Simple Point-by-Point Explanations

### 3.1 The Observer Pattern

Think of a **YouTube channel and its subscribers**:

- The creator (the **Subject** or **Publisher**) uploads a new video and hits "Publish". The creator does not personally phone 10,000 people.
- Viewers (the **Observers** or **Subscribers**) click "Subscribe". Whenever a new video is published, YouTube notifies everyone on the subscriber list.
- If a viewer unsubscribes, the creator's upload workflow doesn't change at all.

In software, the **Observer Pattern** decouples the component that *produces* an event from the components that *react* to it. The producer holds a collection of callbacks (or observer objects) and calls each one when a state change occurs.

### 3.2 Callbacks and Callable Registries

The simplest Python implementation of the observer pattern is a **callable registry** — a list or dictionary mapping event names to lists of functions:

```python
from collections import defaultdict
from typing import Callable

listeners: dict[str, list[Callable[..., None]]] = defaultdict(list)

def on(event_name: str):
    """Decorator to register a callback for an event."""
    def decorator(fn: Callable[..., None]):
        listeners[event_name].append(fn)
        return fn
    return decorator

def emit(event_name: str, **payload: object) -> None:
    for fn in listeners[event_name]:
        fn(**payload)

@on("user.created")
def send_welcome_email(user_id: int, email: str) -> None:
    print(f"Sending welcome email to {email} (id={user_id})")

emit("user.created", user_id=42, email="ada@example.com")
```

This pattern powers CLI frameworks, plugin systems, and web middleware stacks.

### 3.3 `threading.Event` vs `asyncio.Event`

Think of an `Event` object as a **traffic light** (starts red, turns green when `.set()` is called):

- **`.is_set()`**: Check if the light is currently green (`True`) or red (`False`).
- **`.set()`**: Turn the light green — every waiter wakes up immediately.
- **`.clear()`**: Turn the light back to red.
- **`.wait()`**: Wait until the light turns green.

| Feature | `threading.Event` | `asyncio.Event` |
| :--- | :--- | :--- |
| **Where to use** | OS threads (`threading.Thread`) | `async def` coroutines on an event loop |
| **How waiting works** | `event.wait(timeout=5.0)` blocks the OS thread | `await event.wait()` yields control to the event loop |
| **Thread safety** | Fully thread-safe across threads | **Not** thread-safe! Only call from the event loop thread |
| **Cross-thread wakeup** | Direct `event.set()` from any thread | Use `loop.call_soon_threadsafe(async_event.set)` (safely enqueues the callback so another thread doesn't corrupt the event loop's internal queue) |

```python
import asyncio
import threading

# Threading: worker waits for stop_event
stop_thread_event = threading.Event()

# Asyncio: background task waits for shutdown_event
async def watcher(stop_event: asyncio.Event) -> None:
    await stop_event.wait()
    print("Shutdown signal received in coroutine!")
```

### 3.4 Signals: The `signal` Module (`SIGINT`, `SIGTERM`)

An **OS signal** is like a **fire alarm or tap on the shoulder** sent directly by the operating system kernel (or another process) to your Python process:

- **`SIGINT` (Interrupt)**: Sent when you press `Ctrl+C` in a terminal. By default, Python translates this into a `KeyboardInterrupt` exception.
- **`SIGTERM` (Terminate)**: Sent by Docker, Kubernetes, `systemd`, or `kill <pid>` to politely ask your process to finish its current work and exit.
- **`SIGKILL` (`kill -9`)**: Forceful immediate termination by the OS kernel. **Cannot be caught, ignored, or handled** by Python.

Key rules for `signal` in Python:

1. **Main thread only**: `signal.signal()` can only be called from the main thread of the main interpreter.
2. **Keep handlers tiny**: A signal handler can interrupt Python bytecode at almost any moment. Never acquire locks or do heavy I/O inside a raw `signal.signal()` handler — set a flag or `threading.Event` instead.
3. **In `asyncio`**: Prefer `loop.add_signal_handler(signal.SIGTERM, ...)` on Unix, which safely schedules your callback onto the event loop rather than interrupting arbitrary Python code.

```mermaid
flowchart LR
    K8s["Kubernetes / Docker"] -->|"Sends SIGTERM"| OS["OS Kernel"]
    OS -->|"Interrupts Main Thread"| Handler["Signal Handler / loop.add_signal_handler"]
    Handler -->|"Sets"| Flag["shutdown_event.set()"]
    Flag -->|"Wakes up"| Server["Server stops accepting new requests"]
    Server -->|"Finishes in-flight work"| Cleanup["atexit / lifespan cleanup & exit(0)"]
```

### 3.5 `atexit`

Think of `atexit` as a **closing checklist taped to the back of the front door**:

- You register cleanup functions with `atexit.register(fn, *args, **kwargs)` (or `@atexit.register`).
- Python runs them in **LIFO (Last-In, First-Out)** order — the last resource registered is cleaned up first.
- **Gotcha**: `atexit` runs on normal interpreter exit or an unhandled Python exception, **not** if the process is killed by `SIGKILL`, `os._exit()`, or an unhandled `SIGTERM` (unless your `SIGTERM` handler calls `sys.exit(0)`).

```python
import atexit

@atexit.register
def close_metrics_buffer() -> None:
    print("Flushing remaining metrics before exit...")
```

### 3.6 `sys.excepthook` and `threading.excepthook`

Normally, when an exception escapes all `try/except` blocks, Python prints a traceback to `sys.stderr`. You can override this last-resort handler to emit **structured JSON crash logs** or send alerts:

- **`sys.excepthook(exc_type, exc_value, exc_traceback)`**: Called for uncaught exceptions in the **main thread**.
- **`threading.excepthook(args)`**: Called for uncaught exceptions inside a **`threading.Thread`** (since Python 3.8). Without this, a background thread crash prints to stderr while your main program keeps running unaware.
- *(For `asyncio` tasks, use `loop.set_exception_handler(...)` for uncaught task exceptions that are never awaited.)*

```python
import sys
import threading

def log_main_crash(exc_type, exc_value, exc_tb) -> None:
    print(f"[FATAL MAIN] {exc_type.__name__}: {exc_value}", file=sys.stderr)

def log_thread_crash(args: threading.ExceptHookArgs) -> None:
    thread_name = args.thread.name if args.thread else "unknown"
    print(
        f"[FATAL THREAD {thread_name}] "
        f"{args.exc_type.__name__}: {args.exc_value}",
        file=sys.stderr,
    )

sys.excepthook = log_main_crash
threading.excepthook = log_thread_crash
```

### 3.7 Audit Hooks (`sys.addaudithook`, PEP 578)

Imagine **security cameras in a bank vault** that cannot be turned off once installed.

Python 3.8 introduced **Audit Hooks** (PEP 578). CPython's stdlib and C runtime emit audit events whenever sensitive operations happen — such as `open()`, `import`, `os.system()`, `subprocess.Popen()`, or `socket.connect()`.

> **Deep Dive (Optional / Skim for Now): PEP 578 Audit Hooks**
>
> Audit hooks are **append-only**: once you register a hook via `sys.addaudithook(hook_fn)`, there is **no `removeaudithook()` API** in Python. Even C extensions call `PySys_Audit()`, which fires your Python hook. If the hook raises an exception (e.g., `PermissionError`), the sensitive operation is aborted before it executes. Note that registering an audit hook itself triggers the `"sys.addaudithook"` audit event, so an already-installed policy can even block new hooks from being added!

```python
import sys

def security_audit_hook(event: str, args: tuple) -> None:
    if event in {"subprocess.Popen", "os.system"}:
        print(f"[AUDIT] Blocked/logged {event} with args={args}")

sys.addaudithook(security_audit_hook)
```

### 3.8 `sys.monitoring` (PEP 669)

Previously, profilers and debuggers used `sys.settrace()`, which called a Python function on **every single line of code**, slowing programs down by 10x–50x.

Python 3.12 introduced **`sys.monitoring`** (PEP 669), and Python 3.13/3.14 build on it as the standard low-overhead instrumentation API. Think of it like **smart motion-sensor lights** instead of leaving a security guard staring at every hallway 24/7:

- You claim a **tool ID** (`0`–`5`, e.g., `sys.monitoring.PROFILER_ID` or `DEBUGGER_ID`).
- You enable only the specific events you care about (`PY_START`, `CALL`, `LINE`, `RAISE`).
- A callback can return `sys.monitoring.DISABLE` to tell CPython: *"Never fire this event at this exact code location again"*, achieving near-zero overhead for hot paths.

> **Deep Dive (Optional / Skim for Now): How PEP 669 Keeps Overhead Near Zero**
>
> In CPython 3.12+, bytecode instructions are dynamically instrumented per code object (`PyCodeObject`). When an event is disabled globally or at a specific bytecode offset (`sys.monitoring.DISABLE`), the interpreter's evaluation loop skips the callback check entirely—no Python frame is created and no arguments are boxed (wrapped from raw C values into heap-allocated Python objects) unless the specific event is active at that offset.

### 3.9 Event Libraries (`blinker`, `pyee`)

While a `dict[str, list[Callable]]` works for tiny scripts, mature libraries handle edge cases like weak references, named signals, temporary test overrides, and async emitters:

- **`blinker`**: Lightweight, fast, battle-tested signal library (used internally by **Flask**). Provides named `Signal` objects, `.connect()`, `.send()`, and `with sig.connected_to(mock_fn):` for clean unit tests.
- **`pyee`**: Brings Node.js-style `EventEmitter` to Python, with `EventEmitter` (sync), `AsyncIOEventEmitter` (awaits or schedules async handlers), and `ThreadPoolExecutor` variants.

### 3.10 Django and Flask Signals (and FastAPI's Approach)

If you read Django or Flask codebases, you will see signals everywhere:

- **Django signals** (`django.dispatch.Signal`, e.g., `post_save`, `request_finished`): Synchronous in-process hooks fired around ORM saves or request lifecycles.
- **Flask signals** (powered by `blinker`, e.g., `request_started`, `got_request_exception`): Let extensions hook into Flask's request flow.
- **FastAPI's approach**: FastAPI intentionally **avoids global signals** (which can make control flow hard to trace in async apps). Instead, FastAPI uses:
  1. **`lifespan` async context manager** for startup/shutdown hooks (DB pools, `httpx.AsyncClient`).
  2. **Middleware / Dependencies (`Depends`)** for per-request hooks (auth, logging, timing).
  3. **`BackgroundTasks`** (or `asyncio.Queue` / task workers) for post-response side effects.

### 3.11 In-Process Pub/Sub

**In-process pub/sub** (Publish/Subscribe) is an event bus inside a single Python process. Publishers emit typed events or topic strings (`"order.paid"`), and subscribers register handlers without knowing who published the event.

```mermaid
flowchart LR
    API["FastAPI Route / Service"] -->|"publish('order.paid', data)"| Bus["In-Process EventBus"]
    Bus -->|"fan-out"| S1["Subscriber 1: Send Receipt"]
    Bus -->|"fan-out"| S2["Subscriber 2: Update Inventory"]
    Bus -->|"fan-out"| S3["Subscriber 3: Record Metrics"]
```

*(Note: In-process pub/sub only works inside **one** worker process. If you run Uvicorn with `--workers 4` or multiple containers, use Redis Pub/Sub, RabbitMQ, or Kafka for cross-process events.)*

### 3.12 Async Event Handling

In `asyncio`, an event handler might need to `await` a database or HTTP call. You have two main patterns:

1. **`await` all subscribers directly** (using `asyncio.gather(..., return_exceptions=True)`): The publisher waits until all subscribers finish.
2. **Enqueue onto an `asyncio.Queue`**: The publisher `await queue.put(event)` in microseconds, and one or more background consumer tasks process events at their own pace with built-in backpressure (`maxsize`).

### 3.13 Emitters vs Callbacks vs Async Queues

| Pattern | Coupling | Backpressure | Execution Order | Best For |
| :--- | :--- | :--- | :--- | :--- |
| **Direct Callback** | Medium (caller holds fn) | Synchronous (blocks caller) | Immediate, deterministic | Simple plugins, hooks, UI/CLI actions |
| **Event Emitter (`blinker`/`pyee`)** | Low (topic/signal name) | None (runs all handlers) | Registration order | Decoupled domain events, framework hooks |
| **`asyncio.Queue`** | Very Low (producer/consumer) | **Yes** (`maxsize` slows producer) | FIFO queue order | High-throughput async pipelines, background workers |

### 3.14 Listener Leaks: Strong vs Weak References (`weakref.WeakSet`)

A classic bug in event systems is the **listener leak**:

1. A temporary object (like a per-request handler or UI widget) subscribes to a global `EventBus`.
2. The request finishes, and you expect Python's garbage collector to free the object.
3. **It never gets freed!** Because the global `EventBus` still holds a **strong reference** to the subscriber in its list. Over hours, RAM grows until the server crashes.

**Solution:** Use `weakref.WeakSet` (for objects) or `weakref.WeakMethod` (for bound methods like `self.on_event`). A weak reference lets the garbage collector reclaim the subscriber as soon as nothing else in your program uses it!

*(Important nuance: A plain `WeakSet` cannot hold a bound method like `obj.handle` directly in a useful way. Every time you evaluate `obj.handle`, Python creates a fresh temporary bound-method wrapper object tying `obj` to `handle`; if nothing else holds a strong reference to that wrapper, its reference count immediately drops to `0` and it is garbage-collected right away—removing it from the `WeakSet`! Use `weakref.WeakMethod(obj.handle)` for bound methods.)*

---

## 4. How It Works Under the Hood

1. **OS Signals (`SIGINT`/`SIGTERM`)**: When a signal arrives, the OS kernel interrupts the process and runs CPython's C-level signal handler (`signal_handler`). Because running arbitrary Python code inside a C signal handler is unsafe (it could corrupt the GIL or object refcounts), CPython simply sets a **pending-calls flag** on the main thread's interpreter state (`_Py_MakePendingCalls`) and writes a byte to a **wakeup file descriptor** if `signal.set_wakeup_fd()` is active (which `asyncio` uses to wake `epoll`/`kqueue`). On the next bytecode check in the eval loop, the main thread runs your Python signal handler.
2. **Audit Hooks**: `sys.addaudithook()` appends your callable to a linked list in the CPython interpreter state (`interp->audit_hooks`). Every instrumented stdlib/C function calls `PySys_Audit(event, format, ...)`, which walks that list synchronously before proceeding.
3. **`weakref.WeakSet`**: Stores `weakref.ref` wrappers in a `set`. When an object's reference count drops to `0`, CPython runs the weakref's internal removal callback, automatically deleting the dead entry from the `WeakSet` without you calling `.unsubscribe()`.

---

## 5. Step-by-Step Code Examples

### Example 1: Graceful Shutdown with `signal` + `asyncio.Event`

```python
import asyncio
import signal

async def run_worker() -> None:
    stop_event = asyncio.Event()
    loop = asyncio.get_running_loop()

    def request_shutdown(sig_name: str) -> None:
        print(f"Received {sig_name}, shutting down gracefully...")
        stop_event.set()

    # Register Unix signal handlers safely on the event loop
    for sig in (signal.SIGINT, signal.SIGTERM):
        loop.add_signal_handler(sig, request_shutdown, sig.name)

    print("Worker running. Press Ctrl+C or send SIGTERM to stop.")
    while not stop_event.is_set():
        try:
            await asyncio.wait_for(stop_event.wait(), timeout=1.0)
        except TimeoutError:
            print("Processing batch...")

    print("Cleanup complete. Exiting cleanly.")

if __name__ == "__main__":
    asyncio.run(run_worker())
```

### Example 2: In-Process Async Event Bus with `asyncio.Queue`

```python
import asyncio
from collections import defaultdict
from typing import Awaitable, Callable

Handler = Callable[[dict], Awaitable[None]]

class AsyncEventBus:
    """Decoupled in-process pub/sub backed by an asyncio.Queue."""

    def __init__(self, maxsize: int = 100) -> None:
        self._subscribers: dict[str, list[Handler]] = defaultdict(list)
        self._queue: asyncio.Queue[tuple[str, dict]] = asyncio.Queue(maxsize=maxsize)

    def subscribe(self, topic: str, handler: Handler) -> None:
        self._subscribers[topic].append(handler)

    async def publish(self, topic: str, payload: dict) -> None:
        await self._queue.put((topic, payload))

    async def run_forever(self) -> None:
        while True:
            topic, payload = await self._queue.get()
            try:
                handlers = self._subscribers.get(topic, [])
                results = await asyncio.gather(
                    *(h(payload) for h in handlers),
                    return_exceptions=True,
                )
                for res in results:
                    if isinstance(res, Exception):
                        print(f"Subscriber error on {topic}: {res!r}")
            finally:
                self._queue.task_done()
```

### Example 3: Preventing Listener Leaks with `weakref.WeakSet`

```python
import gc
import weakref

class Listener:
    def __init__(self, name: str) -> None:
        self.name = name

    def notify(self, msg: str) -> None:
        print(f"{self.name} received: {msg}")

class WeakEventSource:
    def __init__(self) -> None:
        self._listeners: weakref.WeakSet[Listener] = weakref.WeakSet()

    def subscribe(self, listener: Listener) -> None:
        self._listeners.add(listener)

    def emit(self, msg: str) -> None:
        for listener in list(self._listeners):
            listener.notify(msg)

source = WeakEventSource()
temp_listener = Listener("TempRequestHandler")
source.subscribe(temp_listener)
print("Before del:", len(source._listeners))  # 1

del temp_listener
gc.collect()
print("After del:", len(source._listeners))   # 0 — no memory leak!
```

### Example 4: Low-Overhead Tracing with `sys.monitoring` (Python 3.12+)

```python
import sys

def demo_monitoring() -> None:
    tool_id = sys.monitoring.PROFILER_ID
    sys.monitoring.use_tool_id(tool_id, "mini-profiler")

    def on_py_start(code, instruction_offset):
        if code.co_name == "target_fn":
            print(f"[mon] Entered {code.co_name}")
        return sys.monitoring.DISABLE  # Fire once per call site, then disable

    sys.monitoring.register_callback(
        tool_id, sys.monitoring.events.PY_START, on_py_start
    )
    sys.monitoring.set_events(tool_id, sys.monitoring.events.PY_START)

    def target_fn() -> int:
        return 42

    target_fn()
    target_fn()  # Callback disabled at this site after first call!

    sys.monitoring.set_events(tool_id, sys.monitoring.events.NO_EVENTS)
    sys.monitoring.free_tool_id(tool_id)
```

---

## 6. Common Beginner Mistakes

1. **Calling `asyncio.Event.set()` directly from another OS thread**: `asyncio.Event` is not thread-safe. Always use `loop.call_soon_threadsafe(event.set)` when waking an `asyncio` task from a worker thread so the worker thread doesn't corrupt the event loop's internal ready queue or fail to wake the I/O selector.
2. **Expecting `atexit` to run on `SIGTERM` or `SIGKILL`**: On Linux/macOS, an unhandled `SIGTERM` terminates the process *immediately* without running `atexit` callbacks. Register a `SIGTERM` handler that triggers graceful shutdown or calls `sys.exit(0)`.
3. **Doing blocking I/O or acquiring locks inside `signal.signal()`**: A raw signal handler can interrupt code that already holds a lock, causing a deadlock. Set a flag/event and return immediately.
4. **Holding strong references to temporary listeners in a global bus**: Causes slow, hard-to-debug memory leaks in long-running servers. Use `weakref.WeakSet` or explicit `unsubscribe()` in a `try/finally` or context manager.
5. **Forgetting `threading.excepthook`**: Background threads that raise unhandled exceptions die quietly without crashing the main process; always wire `threading.excepthook` (or `ThreadPoolExecutor` `.result()` checks) in production.

---

## 7. Real-World Usage

- **Uvicorn & FastAPI Graceful Shutdown**: Uvicorn installs `SIGINT`/`SIGTERM` handlers on the main thread, sets a shutdown flag, stops accepting new TCP connections, waits up to `--timeout-graceful-shutdown` for active requests, and runs FastAPI's `lifespan` teardown.
- **Flask Extensions & `blinker`**: Flask uses `blinker` signals (`template_rendered`, `request_finished`) so extensions like Flask-Login or Sentry can observe requests without modifying Flask core.
- **Security Sandboxes & Compliance**: Enterprise Python environments register `sys.addaudithook` in `sitecustomize.py` to log or block unauthorized `subprocess` spawns and network connections.
- **Modern Profilers**: Python 3.12–3.14 debuggers and coverage tools (`coverage.py`) use `sys.monitoring` instead of `sys.settrace` to slash profiling overhead.

---

## 8. Quick Cheat Sheet

| Concept | Key API / Idiom |
| :--- | :--- |
| Thread signaling | `ev = threading.Event(); ev.set(); ev.wait()` |
| Async signaling | `ev = asyncio.Event(); ev.set(); await ev.wait()` |
| OS signal (sync) | `signal.signal(signal.SIGTERM, handler)` (main thread only) |
| OS signal (asyncio) | `loop.add_signal_handler(signal.SIGTERM, cb)` |
| Exit cleanup | `@atexit.register` (LIFO order, normal exit only) |
| Crash hooks | `sys.excepthook` (main) & `threading.excepthook` (threads) |
| Security audit | `sys.addaudithook(fn)` (append-only, PEP 578) |
| Fast instrumentation | `sys.monitoring.use_tool_id(...)` (PEP 669, 3.12+) |
| Weak listener set | `weakref.WeakSet()` / `weakref.WeakMethod(obj.method)` |

---

## 9. Practice Exercises

1. **Graceful Shutdown Loop**: Write a script using `signal.signal(signal.SIGTERM, ...)` and `threading.Event` that prints `"tick"` every 0.5 seconds, and on `Ctrl+C` (`SIGINT`) prints `"Cleaning up..."` and exits with code `0`.
2. **Thread Crash Logger**: Spawn a `threading.Thread` that raises `RuntimeError("boom")` and verify that your custom `threading.excepthook` captures and formats the error into a JSON line.
3. **Audit Hook Guard**: Write a small script that installs a `sys.addaudithook` blocking any `open()` call whose path ends with `".secret"` by raising `PermissionError`.
4. **Leak-Free Pub/Sub**: Build a `PubSub` class using `weakref.WeakSet` (or `WeakMethod`) and verify with `gc.collect()` that deleting a subscriber automatically removes it from the bus.

---

## 10. Mastery Checkpoint

Before moving on, make sure you can answer:

- What is the key difference between `threading.Event.wait()` and `await asyncio.Event.wait()`?
- Why can't `signal.signal()` be registered inside a worker thread, and why should signal handlers avoid heavy work or locks?
- Why does `atexit` run after `sys.exit(0)` but *not* after an unhandled `SIGTERM` or `SIGKILL`?
- How do PEP 578 (`sys.addaudithook`) and PEP 669 (`sys.monitoring`) differ in purpose and design?
- Why does FastAPI prefer `lifespan`, `Depends`, and `BackgroundTasks` over global signals, and how does `weakref.WeakSet` prevent listener leaks?

---

> **Next:** [Chapter 6: Networking in Python →](./ch06-networking-in-python.md)
