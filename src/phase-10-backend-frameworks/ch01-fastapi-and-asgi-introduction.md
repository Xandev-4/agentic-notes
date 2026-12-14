# Chapter 1: FastAPI & ASGI Introduction

> **Navigation:** [← Phase 9 Capstone](../phase-09-sql-database-engineering/capstone-project.md) | [Phase 10 Home](./README.md) | [Chapter 2: FastAPI Routing and Requests →](./ch02-fastapi-routing-and-requests.md)

---

## 1. Introduction

In Phase 7, you saw what happens at the lowest level of networking: raw TCP sockets, HTTP bytes, headers, and status lines. Writing a web server directly on top of `socket` or Python's built-in `http.server` works for learning, but building a real backend that way is exhausting—you would have to manually parse URL paths, decode JSON bodies, validate types, handle errors, generate API docs, and manage concurrency yourself.

**FastAPI** is a modern, high-performance Python web framework built on top of **ASGI (Asynchronous Server Gateway Interface)**, **Starlette** (for routing, middleware, and WebSockets), and **Pydantic v2** (for data validation and serialization). It lets you write clean, type-annotated Python functions and automatically turns them into fast, validated, self-documenting HTTP APIs.

By the end of this chapter, you will clearly understand:
- **Why web frameworks exist** (and what FastAPI + Starlette + Pydantic do for you automatically).
- **The evolution from raw `socket` and `http.server` to ASGI 3.0** (with a brief note on legacy sync WSGI).
- **Application servers** (`uvicorn`, `gunicorn` with `uvicorn-worker`, Hypercorn, and Granian) and why you need one to run FastAPI.
- **How to install FastAPI** using `uv` (`uv add "fastapi[standard]"` vs. `uv add fastapi`).
- **Your first FastAPI application** and how to run it with `fastapi dev`, `uvicorn --reload`, and `uv run`.
- **Project bootstrapping** with a clean `src/` layout.
- **Sync (`def`) vs. async (`async def`) handlers** in FastAPI.

---

## 2. Prerequisites

Before starting this chapter, you should be comfortable with:
- Python functions, type hints (`int`, `str`, `dict`), and decorators from Phases 1–5.
- Basic `async` / `await` and the `asyncio` event loop from Phase 4.
- HTTP methods (`GET`, `POST`), status codes (`200`, `404`), and raw sockets from Phase 7.
- Using `uv` for virtual environments and packages from Phase 0.

---

## 3. Simple Point-by-Point Explanations

### 3.1 Why Web Frameworks Exist

**Everyday analogy:** Imagine you want to open a restaurant. You *could* build your own brick oven, wire the electricity, manufacture your own plates, and print menus by hand. Or you could rent a commercial kitchen that already has ovens, plumbing, gas lines, and health-inspection checklists—so you can focus 100% on cooking great food.

Writing raw `socket` or `http.server` code is building the brick oven yourself. Every HTTP request arrives as raw bytes like:

```text
GET /users/42?active=true HTTP/1.1\r\nHost: localhost:8000\r\n\r\n
```

Without a framework, *your* code has to:
1. Split the request line into method (`GET`), path (`/users/42`), and query string (`active=true`).
2. Match `/users/42` against a route pattern and extract `42` as an integer (and return `400` or `422` if someone sends `/users/abc`).
3. Read `Content-Length` bytes from the socket, parse JSON, and check every field type.
4. Catch unhandled Python exceptions so one bug doesn't crash the whole server.
5. Format an HTTP response with `Content-Type: application/json`, status codes, and headers.

**FastAPI** handles all of that plumbing for you, plus automatically generates interactive **OpenAPI / Swagger UI** documentation from your Python type hints.

---

### 3.2 From `socket` and `http.server` to ASGI 3.0

**Everyday analogy:** Think of a universal power outlet. Your laptop charger doesn't care if the electricity comes from solar panels, hydro, or wind—as long as the wall outlet follows the standard plug shape, everything works.

In Python, web servers (which talk TCP/HTTP to the outside world) and web frameworks (like FastAPI, where your business logic lives) need a standard "plug" between them:

1. **Raw `socket` / `http.server`:** Python's standard-library `http.server` is single-process, synchronous, and explicitly warns in the Python docs that it is **not for production use**.
2. **WSGI (Web Server Gateway Interface, PEP 333 / 3333):** The classic 2003 standard for **synchronous** Python web apps (`def app(environ, start_response)`). Because WSGI is strictly synchronous—one request blocks one thread/worker until finished—it cannot natively handle `async`/`await`, WebSockets, or thousands of concurrent idle connections (like SSE AI streaming).
3. **ASGI 3.0 (Asynchronous Server Gateway Interface):** The modern successor to WSGI. An ASGI app is a single `async` callable with three parameters:

```python
async def app(scope, receive, send):
    ...
```

- **`scope`:** A `dict` describing the connection (e.g., `"type": "http"` or `"websocket"`, `"method": "GET"`, `"path": "/items"`).
- **`receive`:** An `async` function your app awaits to read incoming events (like HTTP request body chunks or WebSocket messages).
- **`send`:** An `async` function your app awaits to send outgoing events (like HTTP response headers and body chunks).

Because ASGI 3.0 is built on `async`/`await`, a single process can juggle thousands of concurrent HTTP requests, WebSockets, and Server-Sent Events (SSE) without blocking. **FastAPI is an ASGI 3.0 application** (via Starlette).

> **Deep Dive (Optional / Skim for Now):** ASGI 2.0 used a two-step callable (`app(scope)` returning `async def instance(receive, send)`). ASGI 3.0 simplified this to a single `async def app(scope, receive, send)` signature, which is what FastAPI, Starlette, and Uvicorn use today.

---

### 3.3 Application Servers: `uvicorn`, `gunicorn`, Hypercorn, and Granian

**Everyday analogy:** FastAPI is the **engine** of a car, and an ASGI server like Uvicorn is the **chassis, wheels, and steering** that actually put the engine on the road. Your `FastAPI()` object is just a Python object in memory—it does not open a TCP port on its own.

To accept real HTTP traffic on port `8000` (or `80`/`443`), you run FastAPI inside an **ASGI application server**:

| Server | Language / Core | Strengths & When to Use |
| :--- | :--- | :--- |
| **`uvicorn`** | Python + C (`uvloop` & `httptools`) | The **default, official recommendation** for FastAPI. Extremely fast, simple CLI, great `--reload` dev mode. |
| **`gunicorn` + `uvicorn-worker`** | Python process manager + Uvicorn workers | Classic Linux production pattern: Gunicorn manages multiple worker OS processes (one per CPU core) and restarts crashed workers, while each worker runs Uvicorn's ASGI event loop. |
| **`hypercorn`** | Python (`h11`, `h2`, `wsproto`) | Supports HTTP/1.1, **HTTP/2**, and **HTTP/3** (QUIC) out of the box, plus Trio event loops. |
| **`granian`** | **Rust** (Hyper + Tokio) | Modern high-throughput Rust-based ASGI/WSGI/RSGI server for Python; lower memory overhead and strong multi-worker HTTP/2 performance without needing Gunicorn. |

> **Deep Dive (Optional / Skim for Now):** In `gunicorn`, the modern worker package is `uvicorn-worker` (`gunicorn main:app -k uvicorn_worker.UvicornWorker -w 4`), which replaced the older `uvicorn.workers.UvicornWorker` import path. Alternatively, FastAPI's own CLI (`fastapi run --workers 4`) or `uvicorn main:app --workers 4` can spawn multiple worker processes directly.

---

### 3.4 Installing FastAPI (`uv add "fastapi[standard]"` vs. `fastapi`)

In Phase 0, you learned to manage projects with **`uv`**. FastAPI offers two main installation modes:

- **`uv add "fastapi[standard]"`** (Recommended for most projects & local development):
  Installs `fastapi` **plus** essential extras:
  - `uvicorn[standard]` (the ASGI server with `uvloop` and `httptools`)
  - `fastapi-cli` (gives you the `fastapi dev` and `fastapi run` commands)
  - `httpx` (needed by `TestClient` for testing)
  - `email-validator`, `python-multipart` (form/file uploads), `jinja2` (templates)
- **`uv add fastapi`** (Minimal / slim production containers):
  Installs *only* FastAPI, Starlette, and Pydantic. You then explicitly add only what you need (e.g., `uv add uvicorn` or `uv add granian`), keeping Docker images as small as possible.

---

### 3.5 Your First FastAPI Application

Creating a FastAPI API takes three steps:
1. Import `FastAPI`.
2. Create an `app = FastAPI()` instance.
3. Attach a Python function to a URL path using a decorator like `@app.get("/")`.

When you return a Python `dict` (or list, or Pydantic model), FastAPI automatically serializes it to JSON and sets `Content-Type: application/json` with HTTP status `200 OK`.

FastAPI also inspects your route functions and automatically serves two interactive API documentation pages:
- **`/docs`** — Swagger UI (lets you test endpoints right in your browser).
- **`/redoc`** — ReDoc (clean, readable API reference).
- **`/openapi.json`** — The raw OpenAPI 3.1 schema JSON.

---

### 3.6 Development Tooling (`fastapi dev`, `uvicorn --reload`, `uv run`)

Once your file is saved (for example as `main.py` with `app = FastAPI()`), you have three common ways to run it during development:

1. **`uv run fastapi dev main.py`**
   - Provided by `fastapi[standard]`.
   - Auto-discovers `app`, turns on auto-reload when files change, binds to `127.0.0.1:8000` (localhost only for safety), and prints pretty development logs.
   - For production, use `uv run fastapi run main.py` (disables reload, binds `0.0.0.0:8000`).
2. **`uv run uvicorn main:app --reload`**
   - Runs Uvicorn directly. The format `main:app` means: look in `main.py` for the variable named `app`.
   - `--reload` watches your `.py` files and restarts the server whenever you save.
3. **`uv run ...`**
   - Prefixing any command with `uv run` guarantees it executes inside your project's `.venv` without needing to manually run `source .venv/bin/activate`.

---

### 3.7 Project Bootstrapping

Putting everything in a single `main.py` is great for learning, but real projects quickly grow. A clean starter layout looks like this:

```text
my-fastapi-app/
├── pyproject.toml
├── uv.lock
├── .python-version
└── src/
    └── my_app/
        ├── __init__.py
        ├── main.py          # FastAPI() creation & router wiring
        ├── core/
        │   └── config.py    # Settings (pydantic-settings)
        └── api/
            └── routes.py    # APIRouter endpoints
```

When using a `src/` layout, run the server with the module path:

```bash
uv run fastapi dev src/my_app/main.py
# or
uv run uvicorn my_app.main:app --reload --app-dir src
```

---

### 3.8 Sync (`def`) vs. Async (`async def`) Handlers in FastAPI

**Everyday analogy:** Imagine a coffee shop with one barista (the `asyncio` event loop):
- **`async def` (Non-blocking):** The barista starts the espresso machine, and while the coffee brews (`await db.fetch(...)`), the barista immediately takes the next customer's order. One barista serves dozens of customers smoothly.
- **`def` (Synchronous):** If a task requires standing still and stirring a pot for 3 seconds without letting go (blocking I/O like `requests.get()` or a sync database driver), FastAPI does **not** make the main barista stand there and freeze the whole shop! Instead, FastAPI hands that `def` function to a **worker threadpool** (powered by `anyio`) so the main event loop stays free.

Here is the golden rule in FastAPI:
- Use **`async def`** when your handler calls `await` (async DB drivers like `asyncpg`/`SQLAlchemy AsyncSession`, `httpx.AsyncClient`, Redis async).
- Use plain **`def`** when your handler uses synchronous/blocking libraries (`sqlite3`, `requests`, CPU-heavy image processing, or `time.sleep`).
- **Never** call blocking functions (like `time.sleep(5)` or `requests.get()`) inside an `async def` handler—that freezes the entire event loop for *all* users! (We will examine the `anyio` threadpool in detail in Chapter 2.)

---

## 4. How It Works Under the Hood

When a client sends an HTTP request to your FastAPI service, it flows through four clear layers before your Python function runs:

```mermaid
flowchart LR
    C["Client (Browser / curl / Mobile)"] -->|"1. TCP + Raw HTTP Bytes"| U["Uvicorn (ASGI Server)"]
    U -->|"2. ASGI scope, receive, send"| F["FastAPI / Starlette App"]
    F -->|"3. Match URL & HTTP Method"| R["Router"]
    R -->|"4. Validate Params & Run Handler"| E["Endpoint Function (async def / def)"]
    E -->|"5. Return dict / Pydantic Model"| F
    F -->|"6. JSON Serialize + HTTP Response"| U
    U -->|"7. Raw HTTP Bytes"| C
```

1. **Uvicorn** accepts the TCP connection, parses the raw HTTP bytes (using `httptools` or `h11`), and builds the ASGI `scope`, `receive`, and `send` callables.
2. **FastAPI (Starlette)** receives the ASGI call, runs any middleware, and hands the request to its **Router**.
3. The **Router** finds the matching endpoint function for the HTTP method and path.
4. **FastAPI** parses and validates path/query/body inputs with **Pydantic v2**, calls your endpoint (`await`ing it if `async def`, or dispatching to the `anyio` threadpool if `def`), serializes the return value to JSON, and sends the response back through Uvicorn.

---

## 5. Step-by-Step Code Examples

### Example 1: Minimal Raw ASGI 3.0 App (Understanding What FastAPI Wraps)

Before writing FastAPI, look at how a raw ASGI 3.0 app works—you can even run this directly with `uvicorn raw_asgi:app`:

```python
from typing import Any, Awaitable, Callable

Scope = dict[str, Any]
Receive = Callable[[], Awaitable[dict[str, Any]]]
Send = Callable[[dict[str, Any]], Awaitable[None]]


async def app(scope: Scope, receive: Receive, send: Send) -> None:
    if scope["type"] != "http":
        return

    # 1. Send HTTP response start (status + headers as byte pairs)
    await send(
        {
            "type": "http.response.start",
            "status": 200,
            "headers": [
                (b"content-type", b"application/json"),
            ],
        }
    )

    # 2. Send HTTP response body as bytes
    await send(
        {
            "type": "http.response.body",
            "body": b'{"message": "Hello from raw ASGI!"}',
        }
    )
```

Notice how verbose raw ASGI is—you have to manually encode byte headers and JSON bytes! Now compare that to FastAPI.

### Example 2: Your First FastAPI App (`main.py`)

```python
import asyncio
import time
from fastapi import FastAPI

app = FastAPI(
    title="My First FastAPI Service",
    version="0.1.0",
)


@app.get("/")
async def read_root() -> dict[str, str]:
    return {"message": "Hello from FastAPI!"}


@app.get("/health")
def health_check() -> dict[str, str]:
    # Sync handler: FastAPI runs this safely in the AnyIO threadpool
    return {"status": "ok"}


@app.get("/async-demo")
async def async_demo() -> dict[str, str]:
    # Non-blocking async I/O: event loop stays free for other requests
    await asyncio.sleep(0.1)
    return {"mode": "async", "detail": "Did not block the event loop"}


@app.get("/sync-demo")
def sync_demo() -> dict[str, str]:
    # Blocking call inside `def`: safely offloaded to a worker thread
    time.sleep(0.1)
    return {"mode": "sync-threadpool", "detail": "Ran in AnyIO worker thread"}
```

Run it from your terminal:

```bash
uv init fastapi-intro
cd fastapi-intro
uv add "fastapi[standard]"
uv run fastapi dev main.py
```

Then open:
- `http://127.0.0.1:8000/` to see `{"message": "Hello from FastAPI!"}`
- `http://127.0.0.1:8000/docs` to explore the interactive Swagger UI.

---

## 6. Common Beginner Mistakes

1. **Running `python main.py` and wondering why no server starts:** Calling `FastAPI()` only creates an object in memory. You must run it with an ASGI server like `uv run fastapi dev main.py` or `uv run uvicorn main:app --reload`.
2. **Putting blocking code (`time.sleep`, `requests.get`, sync DB calls) inside `async def`:** This freezes the single `asyncio` event loop, blocking *every* concurrent user until that call finishes. Use `def` for blocking code, or switch to async libraries (`asyncio.sleep`, `httpx.AsyncClient`).
3. **Confusing `main:app` module syntax:** In `uvicorn main:app`, the left side (`main`) is the Python module path (file without `.py`), and the right side (`app`) is the variable name of your `FastAPI()` instance.
4. **Using `--reload` in production:** `--reload` watches files for changes and consumes extra CPU/memory; never enable it in production containers.

---

## 7. Real-World Usage

- **Local development:** Engineers run `uv run fastapi dev` (or `uvicorn ... --reload`) with Swagger UI at `/docs` to iterate rapidly.
- **Production deployment:** FastAPI runs behind a reverse proxy (Nginx, Caddy, Traefik, or a cloud load balancer) using multiple worker processes via `fastapi run --workers 4`, `gunicorn -k uvicorn_worker.UvicornWorker`, or `granian --interface asgi --workers 4`.
- **AI & streaming backends:** ASGI's native async design is why FastAPI is the dominant Python framework for LLM APIs, RAG pipelines, and real-time token streaming.

---

## 8. Quick Cheat Sheet

| Command / Concept | Purpose |
| :--- | :--- |
| `uv add "fastapi[standard]"` | Install FastAPI + Uvicorn + CLI + `httpx` |
| `uv add fastapi` | Minimal FastAPI install (slim containers) |
| `uv run fastapi dev main.py` | Start dev server with auto-reload on `127.0.0.1:8000` |
| `uv run uvicorn main:app --reload` | Run Uvicorn directly with auto-reload |
| `uv run fastapi run main.py --workers 4` | Start production server with 4 workers |
| `async def endpoint():` | Non-blocking handler on the `asyncio` event loop |
| `def endpoint():` | Blocking/sync handler offloaded to `anyio` threadpool |
| `/docs` and `/redoc` | Auto-generated Swagger UI and ReDoc API docs |

---

## 9. Practice Exercises

1. **Bootstrap & Run:** Create a new project with `uv init`, install `"fastapi[standard]"`, and build a `main.py` with two endpoints: `GET /` returning `{"app": "ready"}` and `GET /info` returning your app name and version. Test both in `/docs`.
2. **Spot the Freeze:** Add an endpoint `GET /bad-async` using `async def` that calls `time.sleep(5)` and an endpoint `GET /good-sync` using `def` that calls `time.sleep(5)`. Open two browser tabs and hit `/bad-async` followed immediately by `/`, then repeat with `/good-sync` followed by `/`. Observe the difference!
3. **Raw ASGI Exploration:** Run Example 1 (`raw_asgi.py`) with `uv run uvicorn raw_asgi:app` and verify with `curl -i http://127.0.0.1:8000` that you receive `200 OK` and JSON.

---

## 10. Mastery Checkpoint

Before moving on to Chapter 2, make sure you can answer **yes** to every item:

- [ ] Can I explain what a web framework does that raw `socket` / `http.server` does not?
- [ ] Do I understand the difference between legacy sync **WSGI** and async **ASGI 3.0** (`scope`, `receive`, `send`)?
- [ ] Can I explain why FastAPI needs an ASGI server (`uvicorn`, `gunicorn` + `uvicorn-worker`, `hypercorn`, or `granian`)?
- [ ] Do I know when to use `uv add "fastapi[standard]"` vs. minimal `uv add fastapi`?
- [ ] Can I start a FastAPI app with `uv run fastapi dev` and `uv run uvicorn main:app --reload`?
- [ ] Do I know the golden rule for choosing `async def` vs. `def` in FastAPI endpoints?

---

> **Next:** [Chapter 2: FastAPI Routing and Requests →](./ch02-fastapi-routing-and-requests.md)
