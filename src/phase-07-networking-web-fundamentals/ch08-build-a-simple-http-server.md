# Chapter 8: Build a Simple HTTP Server

> **Navigation:** [← Chapter 7: Authentication and Authorization](./ch07-authentication-and-authorization.md) | [Phase 7 Home](./README.md) | [Capstone Project →](./capstone-project.md)

---

## 1. Introduction

Up to this point, we have treated web servers as magic boxes that receive HTTP requests and return JSON. In this chapter, we open the box and build an HTTP server **from the ground up** in four progressive layers:

1. **Raw `socket`:** Listening on a TCP port, reading raw bytes, parsing HTTP text, routing, and managing connection reuse.
2. **`http.server`:** Python's built-in standard-library HTTP parser and `ThreadingHTTPServer`.
3. **WSGI (`wsgiref`):** Python's classic synchronous web-server-to-framework interface (`environ`, `start_response`).
4. **ASGI:** Python's modern asynchronous interface (`scope`, `receive`, `send`) that powers FastAPI and Starlette.

Think of this progression like a **receptionist taking phone orders** for a restaurant:
- **Raw `socket`:** You wire the phone jack yourself, answer the ring, listen to raw speech byte-by-byte, figure out where the order ends, hand-write the receipt, and decide whether to hang up or stay on the line for another order.
- **`http.server`:** Someone installs a basic phone switchboard that transcribes the caller's words into a neat order slip (`self.path`, `self.headers`) for you.
- **WSGI (`wsgiref`):** The restaurant industry agrees on a **universal synchronous order ticket** (`environ` + `start_response`). Now *any* receptionist (Gunicorn, `wsgiref`) can pass orders to *any* synchronous kitchen (Django, Flask) — though each receptionist handles one caller at a time per thread.
- **ASGI:** An **async receptionist** using three standardized channels (`scope`, `receive`, `send`). They can put a caller on hold while waiting for the database, stream updates back piece-by-piece, and handle thousands of concurrent callers (and WebSockets) in one event loop.

---

## 2. Prerequisites

Before starting this chapter, you should be comfortable with:
- TCP sockets (`socket.socket`, `bind`, `listen`, `accept`, `recv`, `sendall`) from [Chapter 3](./ch03-tcp-and-udp.md).
- HTTP/1.1 request/response wire format, `Content-Length`, and `Connection: keep-alive` from [Chapter 4](./ch04-http-protocol.md).
- `asyncio` coroutines (`async def`, `await`) and `bytes` vs. `str` encoding (`utf-8` / `latin-1`).

---

## 3. Simple Point-by-Point Explanations

### 3.1 How a Server Listens on a Port

A server cannot receive connections until it claims a local IP address and TCP port with the OS kernel:
1. **`socket(AF_INET, SOCK_STREAM)`:** Creates an IPv4 TCP socket.
2. **`setsockopt(SOL_SOCKET, SO_REUSEADDR, 1)`:** Allows immediate restart on the same port even if old connections are in `TIME_WAIT`.
3. **`bind(("127.0.0.1", 8080))`:** Reserves port `8080` on localhost (`0.0.0.0` binds all network interfaces).
4. **`listen(128)`:** Marks the socket as a **passive listening socket** with a kernel queue (backlog) for incoming TCP handshakes.

---

### 3.2 How a Client Connects

When a client (`curl`, browser, `httpx`) connects to `127.0.0.1:8080`:
- The OS kernel completes the TCP 3-way handshake and places the ready connection in the `listen()` queue.
- Your server calls **`conn, addr = server_sock.accept()`**, which blocks until a client arrives and returns:
  - `conn`: A **brand-new socket** dedicated exclusively to talking to *that one client*.
  - `addr`: The client's `(ip, port)` tuple.
- The original `server_sock` stays open to accept the *next* client.

---

### 3.3 How Request Bytes Arrive

TCP is a **byte stream**, not a message queue. A single `conn.recv(4096)` call might return:
- Half of the HTTP headers,
- All headers plus part of the body, or
- Two pipelined requests glued together.

Therefore, a real HTTP server **loops `recv()` into a buffer**:
1. Keep reading until the header terminator **`b"\r\n\r\n"`** appears in the buffer.
2. Parse the headers to check **`Content-Length`** (if present).
3. Keep reading until `len(body_bytes) >= content_length`.

---

### 3.4 How HTTP Requests Are Parsed

Once you split the raw header block on `b"\r\n\r\n"`, decode the header section using `latin-1` (RFC 9112 restricts HTTP/1.1 headers to ISO-8859-1 / `latin-1`, a 1-byte-per-character encoding that preserves raw wire bytes, whereas JSON bodies use `utf-8` to support all Unicode characters) and split lines by `\r\n`:
1. **Request Line (line 0):** `METHOD TARGET VERSION` (e.g., `GET /users/42 HTTP/1.1`). Split into `method`, `raw_path` (which may include `?query=1`), and `version`.
2. **Headers (remaining lines):** Each line has `Name: Value`. Split on the **first** `:` (`line.split(":", 1)`), strip whitespace, and lowercase the header name (HTTP header names are case-insensitive).
3. **Body:** The exact `Content-Length` bytes immediately following `\r\n\r\n`.

---

### 3.5 How Routing Works

**Routing** maps an incoming `(method, path)` to a Python handler function:
- **Exact routes:** A dictionary like `{("GET", "/"): home_handler, ("GET", "/health"): health_handler}`.
- **Dynamic routes:** Matching path segments or regexes (e.g., `/users/42` extracts `user_id="42"`).
- **Standard error responses:**
  - If the path doesn't exist at all → **`404 Not Found`**.
  - If the path exists for `GET` but the client sent `DELETE` → **`405 Method Not Allowed`**.

---

### 3.6 How Responses Are Generated

To reply, your server formats valid HTTP/1.1 bytes and sends them with `conn.sendall(...)`:

```text
HTTP/1.1 200 OK\r\n
Content-Type: application/json; charset=utf-8\r\n
Content-Length: 12\r\n
Connection: close\r\n
\r\n
{"ok": true}
```

**Important:** `Content-Length` must equal `len(body_bytes)` (in **bytes**, not `len(str)` characters — multi-byte UTF-8 characters like emojis have more bytes than characters!).

---

### 3.7 How the Connection Is Closed or Reused

- **HTTP/1.0 default (`Connection: close`):** Handle one request, send the response, and call `conn.close()`. Simple, but pays a full TCP (and TLS) handshake on every request.
- **HTTP/1.1 default (`Connection: keep-alive`):** Wrap the request-read/route/respond cycle in a `while True:` loop on `conn`.
  - Keep reusing `conn` until:
    1. The client sends `Connection: close`,
    2. `recv()` returns `b""` (client closed the TCP socket), or
    3. An idle timeout (`conn.settimeout(5.0)`) expires.

---

### 3.8 Building on `socket` vs. `http.server`

- **Raw `socket`:** Total control; teaches you every byte on the wire. You must handle framing, parsing, threading/`asyncio`, and edge cases yourself.
- **`http.server` (`BaseHTTPRequestHandler` + `ThreadingHTTPServer`):** Built into Python's standard library. It parses the request line and headers for you and calls `do_GET()`, `do_POST()`, etc. Great for quick local tools or mocks, **never recommended for production** (lacks hardened timeouts, worker management, and HTTP/2).

---

### 3.9 Minimal WSGI Application (`wsgiref`)

**WSGI (PEP 3333 — Web Server Gateway Interface)** decouples Python web frameworks from web servers. A WSGI app is simply **any synchronous callable** with two arguments:

```python
from collections.abc import Callable
from typing import Any

def app(environ: dict, start_response: Callable[..., Any]) -> list[bytes]:
    ...
```

- `environ`: A `dict` containing **CGI-style (Common Gateway Interface)** keys (`REQUEST_METHOD`, `PATH_INFO`, `QUERY_STRING`, `wsgi.input` stream, `HTTP_*` headers).
- `start_response(status, headers)`: A callback you call *before* returning the body, e.g. `start_response("200 OK", [("Content-Type", "text/plain")])`.
- **Return value:** An iterable of `bytes` chunks (e.g., `[b"Hello, WSGI!"]`).

Python includes **`wsgiref.simple_server.make_server`** in the standard library so you can run any WSGI app immediately.

---

### 3.10 Minimal ASGI Application by Hand

**ASGI (Asynchronous Server Gateway Interface)** is the async successor to WSGI. Instead of blocking a thread per request, an ASGI app is an **`async def`** function with three arguments:

```python
from collections.abc import Awaitable, Callable

async def app(
    scope: dict,
    receive: Callable[[], Awaitable[dict]],
    send: Callable[[dict], Awaitable[None]],
) -> None:
    ...
```

> **Deep Dive (Optional / Skim for Now): ASGI `scope`, `receive`, and `send`**
> - **`scope` (dict):** Connection metadata, created once per request/connection. For HTTP, `scope["type"] == "http"`, `scope["method"] == "GET"`, `scope["path"] == "/hello"`, `scope["headers"]` is a list of `(bytes, bytes)` pairs.
> - **`receive()` (async callable):** `await receive()` returns the next incoming event dict, e.g. `{"type": "http.request", "body": b"...", "more_body": False}`.
> - **`send(event)` (async callable):** Sends events back to the server in two steps:
>   1. `await send({"type": "http.response.start", "status": 200, "headers": [(b"content-type", b"application/json")]})`
>   2. `await send({"type": "http.response.body", "body": b'{"ok": true}', "more_body": False})`

Because ASGI is pure Python `async/await`, frameworks like **FastAPI** and **Starlette** are literally fancy ASGI callables running on an ASGI server like **Uvicorn** or **Hypercorn**!

---

## 4. How It Works Under the Hood

### Raw Socket vs. `http.server` vs. WSGI vs. ASGI Architecture

```mermaid
flowchart LR
    Client["Client (Browser / httpx / curl)"] -->|"Raw TCP Bytes"| Sock["Raw socket (accept + recv + parse)"]
    Sock -->|"Manual HTTP Parse"| App1["Your Handler Function"]

    Client -->|"Raw TCP Bytes"| HS["http.server (ThreadingHTTPServer)"]
    HS -->|"BaseHTTPRequestHandler"| App2["do_GET / do_POST"]

    Client -->|"Raw TCP Bytes"| WSGISrv["WSGI Server (wsgiref / Gunicorn)"]
    WSGISrv -->|"environ + start_response"| WSGIApp["Sync App (Flask / Django)"]

    Client -->|"Raw TCP Bytes"| ASGISrv["ASGI Server (Uvicorn / Hypercorn)"]
    ASGISrv -->|"async scope, receive, send"| ASGIApp["Async App (FastAPI / Starlette)"]
```

Notice how **every** layer still terminates in a TCP socket at the OS level — WSGI and ASGI simply standardize the Python boundary between the *server* (which speaks TCP + HTTP bytes) and your *application* (which speaks routes + JSON).

---

## 5. Step-by-Step Code Examples

### Example 1: Raw `socket` HTTP/1.1 Server with Parsing, Routing & Keep-Alive

```python
import json
import socket
import threading


def parse_http_request(raw_head: bytes) -> tuple[str, str, dict[str, str]]:
    """Parse HTTP/1.1 request line and headers into (method, path, headers)."""
    lines = raw_head.decode("latin-1").split("\r\n")
    method, path, _version = lines[0].split(" ", 2)
    headers: dict[str, str] = {}
    for line in lines[1:]:
        if ":" in line:
            name, value = line.split(":", 1)
            headers[name.strip().lower()] = value.strip()
    return method, path, headers


def build_response(status: str, body: dict, keep_alive: bool) -> bytes:
    """Build a valid HTTP/1.1 JSON response in bytes."""
    payload = json.dumps(body).encode("utf-8")
    conn_header = "keep-alive" if keep_alive else "close"
    headers = (
        f"HTTP/1.1 {status}\r\n"
        f"Content-Type: application/json; charset=utf-8\r\n"
        f"Content-Length: {len(payload)}\r\n"
        f"Connection: {conn_header}\r\n"
        f"\r\n"
    ).encode("latin-1")
    return headers + payload


def route_request(method: str, path: str, body: bytes) -> tuple[str, dict]:
    """Simple route table mapping (method, path) -> (status, json_dict)."""
    if method == "GET" and path == "/health":
        return "200 OK", {"status": "healthy"}
    if method == "POST" and path == "/echo":
        data = json.loads(body.decode("utf-8")) if body else {}
        return "200 OK", {"echo": data}
    return "404 Not Found", {"error": "not found", "path": path}


def handle_client(conn: socket.socket) -> None:
    """Serve one or more HTTP/1.1 requests on a single TCP connection."""
    conn.settimeout(5.0)
    buffer = b""
    try:
        while True:
            while b"\r\n\r\n" not in buffer:
                chunk = conn.recv(4096)
                if not chunk:
                    return
                buffer += chunk

            raw_head, buffer = buffer.split(b"\r\n\r\n", 1)
            method, path, headers = parse_http_request(raw_head)
            content_length = int(headers.get("content-length", "0"))

            while len(buffer) < content_length:
                chunk = conn.recv(4096)
                if not chunk:
                    return
                buffer += chunk

            req_body = buffer[:content_length]
            buffer = buffer[content_length:]

            keep_alive = headers.get("connection", "").lower() != "close"
            status, resp_dict = route_request(method, path, req_body)
            conn.sendall(build_response(status, resp_dict, keep_alive))

            if not keep_alive:
                return
    except TimeoutError:
        return
    finally:
        conn.close()


def run_raw_server(host: str = "127.0.0.1", port: int = 8080) -> None:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as srv:
        srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        srv.bind((host, port))
        srv.listen(128)
        print(f"Raw socket server listening on http://{host}:{port}")
        while True:
            conn, _addr = srv.accept()
            threading.Thread(target=handle_client, args=(conn,), daemon=True).start()
```

### Example 2: Built-in `http.server` (`ThreadingHTTPServer`)

```python
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json


class SimpleHandler(BaseHTTPRequestHandler):
    def _send_json(self, status_code: int, data: dict) -> None:
        payload = json.dumps(data).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self) -> None:
        if self.path == "/health":
            self._send_json(200, {"status": "ok"})
        else:
            self._send_json(404, {"error": "not found"})

    def do_POST(self) -> None:
        length = int(self.headers.get("Content-Length", "0"))
        raw_body = self.rfile.read(length)
        data = json.loads(raw_body.decode("utf-8")) if raw_body else {}
        self._send_json(201, {"received": data})


def run_stdlib_server(port: int = 8081) -> None:
    server = ThreadingHTTPServer(("127.0.0.1", port), SimpleHandler)
    print(f"ThreadingHTTPServer listening on http://127.0.0.1:{port}")
    server.serve_forever()
```

### Example 3: Minimal WSGI Application with `wsgiref`

```python
import json
from wsgiref.simple_server import make_server


def wsgi_app(environ: dict, start_response) -> list[bytes]:
    """Minimal PEP 3333 WSGI application."""
    method = environ["REQUEST_METHOD"]
    path = environ.get("PATH_INFO", "/")

    if method == "GET" and path == "/":
        body = json.dumps({"message": "Hello from WSGI!"}).encode("utf-8")
        status = "200 OK"
    elif method == "POST" and path == "/echo":
        length = int(environ.get("CONTENT_LENGTH") or "0")
        raw = environ["wsgi.input"].read(length)
        body = json.dumps({"echo": json.loads(raw.decode("utf-8"))}).encode("utf-8")
        status = "200 OK"
    else:
        body = json.dumps({"error": "not found"}).encode("utf-8")
        status = "404 Not Found"

    headers = [
        ("Content-Type", "application/json; charset=utf-8"),
        ("Content-Length", str(len(body))),
    ]
    start_response(status, headers)
    return [body]


def run_wsgi_server(port: int = 8082) -> None:
    with make_server("127.0.0.1", port, wsgi_app) as httpd:
        print(f"WSGI server listening on http://127.0.0.1:{port}")
        httpd.serve_forever()
```

### Example 4: Minimal ASGI Application by Hand (with a Pure-Stdlib Test Runner)

```python
import asyncio
import json


async def asgi_app(scope: dict, receive, send) -> None:
    """Minimal ASGI 3.0 HTTP application."""
    if scope["type"] != "http":
        return

    # 1. Read the full request body from receive()
    chunks: list[bytes] = []
    while True:
        event = await receive()
        if event["type"] == "http.request":
            chunks.append(event.get("body", b""))
            if not event.get("more_body", False):
                break
        elif event["type"] == "http.disconnect":
            return

    req_body = b"".join(chunks)
    method = scope["method"]
    path = scope["path"]

    if method == "GET" and path == "/":
        status = 200
        payload = json.dumps({"message": "Hello from ASGI!"}).encode("utf-8")
    elif method == "POST" and path == "/echo":
        status = 200
        data = json.loads(req_body.decode("utf-8")) if req_body else {}
        payload = json.dumps({"echo": data}).encode("utf-8")
    else:
        status = 404
        payload = json.dumps({"error": "not found"}).encode("utf-8")

    # 2. Send response start + response body
    await send(
        {
            "type": "http.response.start",
            "status": status,
            "headers": [
                (b"content-type", b"application/json; charset=utf-8"),
                (b"content-length", str(len(payload)).encode("latin-1")),
            ],
        }
    )
    await send(
        {
            "type": "http.response.body",
            "body": payload,
            "more_body": False,
        }
    )


async def test_asgi_locally() -> None:
    """Invoke our ASGI app directly without an external server."""
    sent_events: list[dict] = []

    async def fake_receive() -> dict:
        return {"type": "http.request", "body": b'{"hi": "asgi"}', "more_body": False}

    async def fake_send(event: dict) -> None:
        sent_events.append(event)

    scope = {"type": "http", "method": "POST", "path": "/echo", "headers": []}
    await asgi_app(scope, fake_receive, fake_send)
    print("ASGI start:", sent_events[0])
    print("ASGI body:", sent_events[1]["body"].decode("utf-8"))


asyncio.run(test_asgi_locally())
```

---

## 6. Common Beginner Mistakes

1. **Assuming `conn.recv(4096)` reads an entire HTTP request:** TCP streams can split a request across multiple `recv()` calls or bundle two requests together. Always buffer until `\r\n\r\n` and then read `Content-Length` bytes.
2. **Computing `Content-Length` from `len(text)` instead of `len(text.encode("utf-8"))`:** Non-ASCII characters take 2–4 bytes in UTF-8; a wrong `Content-Length` causes clients to hang or truncate JSON.
3. **Forgetting `SO_REUSEADDR` on a raw server socket:** Restarting your server quickly fails with `OSError: [Errno 98] Address already in use` while old sockets sit in `TIME_WAIT`.
4. **Blocking the event loop in an ASGI app:** Calling `time.sleep()` or synchronous `requests.get()` inside `async def app(...)` freezes every concurrent connection in the server.
5. **Deploying `http.server` or `wsgiref.simple_server` to production:** Both are single-process development servers without production-grade security hardening, worker supervision, or **Slowloris** protection (an attack that holds connections open by sending bytes super slowly).

---

## 7. Real-World Usage

- **Production WSGI:** Gunicorn or uWSGI (or Waitress on Windows) running Django or Flask apps.
- **Production ASGI:** Uvicorn (often managed by Gunicorn's worker manager or Kubernetes pods) running FastAPI, Starlette, or Litestar.
- **Why you still learn raw `socket`:** When debugging reverse-proxy buffering, keep-alive connection drops, slowloris timeouts, or custom binary protocols, knowing how bytes actually enter `recv()` and leave `sendall()` makes you 10× faster at root-cause analysis.

---

## 8. Quick Cheat Sheet

| Layer | Concurrency Model | Key Interface | Stdlib / Popular Server |
| :--- | :--- | :--- | :--- |
| **Raw `socket`** | Manual (loop, threads, or `selectors`) | `bind`, `listen`, `accept`, `recv`, `sendall` | `socket` (stdlib) |
| **`http.server`** | Sync or threaded (`ThreadingHTTPServer`) | `BaseHTTPRequestHandler` (`do_GET`, `do_POST`) | `http.server` (stdlib) |
| **WSGI** | Synchronous (1 thread/process per request) | `app(environ, start_response) -> [bytes]` | `wsgiref` (stdlib), Gunicorn |
| **ASGI** | Asynchronous (`async/await` event loop) | `async def app(scope, receive, send)` | Uvicorn, Hypercorn |

---

## 9. Practice Exercises

1. **Query Parameter Parsing:** Extend `parse_http_request` in Example 1 to separate `/search?q=python&page=2` into `path = "/search"` and `query = {"q": "python", "page": "2"}` using `urllib.parse.urlsplit` and `parse_qs`.
2. **405 Method Not Allowed:** Update `route_request` in Example 1 so that sending `DELETE /health` returns `405 Method Not Allowed` instead of `404 Not Found`.
3. **WSGI Middleware:** Write a tiny WSGI middleware function `timing_middleware(app)` that wraps `wsgi_app`, measures how long `app(environ, start_response)` takes using `time.perf_counter()`, and prints the method, path, and elapsed milliseconds.

---

## 10. Mastery Checkpoint

Check yourself without looking back:
- [ ] Can you trace the exact 4 socket calls (`socket`, `bind`, `listen`, `accept`) that turn a Python process into a listening TCP server?
- [ ] Why do you need to loop `recv()` until `\r\n\r\n` and then read `Content-Length` bytes?
- [ ] How does `Connection: keep-alive` change the server's `handle_client` loop compared to `Connection: close`?
- [ ] What are the exact function signatures of a **WSGI** app and an **ASGI** app, and why does ASGI use `receive` and `send`?

> **Next:** [Phase 7 Capstone: Raw Socket, WSGI & ASGI HTTP Server + Client + Tests →](./capstone-project.md)
