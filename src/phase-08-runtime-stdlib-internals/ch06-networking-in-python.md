# Chapter 6: Networking in Python

> **Navigation:** [← Chapter 5: Signals, Events and Hooks](./ch05-signals-events-and-hooks.md) | [Phase 8 Home](./README.md) | [Chapter 7: Process and OS Interaction →](./ch07-process-and-os-interaction.md)

---

## 1. Introduction

Every backend service lives on the network. Your FastAPI app accepts incoming TCP connections on port `8000` (or a Unix domain socket), upgrades some connections to WebSockets, calls downstream REST/HTTP2 APIs with `httpx.AsyncClient`, enforces strict timeouts, and retries transient failures.

If you only ever use high-level HTTP clients without knowing what happens underneath, production network bugs feel like magic: *"Why did my server fail with `Address already in use` on restart?"*, *"Why did `httpx` exhaust all file descriptors under load?"*, or *"Why did a single hung upstream API freeze my entire FastAPI worker?"*

In this chapter, you will build a mental model from the bottom up: raw TCP `socket`s, non-blocking `selectors`, `socketserver`/`http.server`, TLS with `ssl`, stdlib `http.client`/`urllib.request`, modern clients (`requests`, `httpx`, `aiohttp`), connection pooling and keep-alive, 4-part timeouts (`httpx.Timeout`), UDP, WebSockets (`websockets`, `wsproto`), `SO_REUSEADDR` and `TIME_WAIT`, proxies and `urllib3.Retry`, Unix domain sockets (`uvicorn --uds`), and HTTP/2 multiplexing.

---

## 2. Prerequisites

Before starting this chapter, you should be familiar with:

- Basic `bytes` encoding/decoding from [Chapter 3: Bytes, Encodings and Binary Data](./ch03-bytes-encodings-and-binary-data.md).
- `asyncio` (`async def`, `await`, `StreamReader`/`StreamWriter`) from Phase 4 and [Chapter 4](./ch04-streams-io-and-streaming-pipelines.md).
- Basic HTTP concepts (methods, headers, status codes, TLS/HTTPS) from Phase 1.

---

## 3. Simple Point-by-Point Explanations

### 3.1 The `socket` Module: TCP Servers and Clients

Think of a **TCP socket** like a **telephone call**:

- **Server**: Buys a phone (`socket()`), plugs it into a specific phone number/extension (`bind((host, port))`), turns on the ringer (`listen()`), and picks up incoming calls (`accept()`), which gives it a dedicated handset (`conn`) for that one caller.
- **Client**: Dials the server's number (`connect((host, port))`).
- Once connected, both sides can talk (`sendall(bytes)`) and listen (`recv(4096)`), and hang up (`close()`).

Two critical TCP rules:

1. **TCP is a byte stream, not a message protocol**: `sock.recv(4096)` may return **fewer** than 4,096 bytes (e.g., 12 bytes if the network packet was split). Never assume one `send()` equals one `recv()`.
2. **Use `sendall()`, not `send()`**: `sock.send()` might only transmit part of your buffer if the OS send buffer is full; `sock.sendall()` loops until every byte is handed to the OS.

### 3.2 `selectors` and Non-Blocking Sockets

If a restaurant has 1,000 tables and 1 waiter stands frozen at Table 1 waiting for them to decide (`blocking recv()`), the other 999 tables starve.

Instead, a **non-blocking socket** (`sock.setblocking(False)`) says *"If there is no data right now, raise `BlockingIOError` immediately instead of freezing."*

Python's **`selectors`** module is the **restaurant host watching all 1,000 tables at once**:

- `selectors.DefaultSelector()` automatically picks the fastest OS multiplexer (`epoll` on Linux, `kqueue` on macOS, `select` on Windows).
- You register sockets for `selectors.EVENT_READ` or `selectors.EVENT_WRITE`, then call `selector.select()` to sleep until *at least one* socket is ready.
- **This is literally how `asyncio` and Uvicorn handle thousands of concurrent connections on a single thread!**

### 3.3 `socketserver` and `http.server`

Python's standard library includes quick-and-dirty server scaffolding:

- **`socketserver`**: Wraps raw `socket` accept loops into classes (`TCPServer`, `ThreadingTCPServer`).
- **`http.server`**: Built on top of `socketserver`; powers `python -m http.server 8000` for serving static files locally.
- **Warning**: `http.server` is **not** a production web server (limited concurrency, minimal security hardening). In production, always use **Uvicorn** / **Gunicorn** behind a reverse proxy like Nginx or Caddy.

### 3.4 `ssl`-Wrapped Sockets

Plain TCP sends bytes in the clear — anyone on the network can read or tamper with them. **TLS (Transport Layer Security)** puts your TCP stream inside a **tamper-proof, encrypted envelope**.

In Python's `ssl` module:

- Always start with `ctx = ssl.create_default_context()` — it loads your OS/certifi trusted Certificate Authorities (CAs), enables hostname verification, and disables weak TLS versions.
- Wrap a TCP socket with `ctx.wrap_socket(sock, server_hostname=host)`. Setting `server_hostname` sends **SNI (Server Name Indication)** so CDNs and load balancers serving many domains on one IP know which certificate to present.

### 3.5 `http.client` and `urllib.request`

The standard library includes two built-in HTTP/1.1 clients:

- **`http.client`**: Low-level HTTP/1.1 protocol client (`HTTPConnection`, `HTTPSConnection`). No automatic redirects, no connection pooling across hosts, no JSON helpers.
- **`urllib.request`**: Higher-level stdlib wrapper (`urlopen`) that handles redirects and basic auth, but has a clunky API and no connection pooling or async support.

When should you use them? **Only when zero third-party dependencies are allowed** (e.g., a tiny Docker `HEALTHCHECK` one-liner or a bootstrap script). For everything else, use `httpx` or `requests`.

### 3.6 `requests`, `httpx` (Sync & Async), and `aiohttp`

| Library | Sync / Async | HTTP/2 | Connection Pooling | Best For |
| :--- | :--- | :--- | :--- | :--- |
| **`requests`** | Sync only | No (HTTP/1.1) | Via `requests.Session()` | Legacy sync scripts, simple CLIs |
| **`httpx`** | **Both** (`Client` & `AsyncClient`) | **Yes** (`http2=True`) | Built-in (`Client` / `AsyncClient`) | **FastAPI backends**, modern sync/async apps, `TestClient` |
| **`aiohttp`** | Async only | No (HTTP/1.1) | Via `aiohttp.ClientSession()` | High-throughput async clients & custom async servers |

*(Fun fact: FastAPI's `TestClient` actually uses `httpx` under the hood to call your ASGI app directly in-memory without opening a real TCP port!)*

### 3.7 Connection Pooling and Keep-Alive

Opening a brand-new TCP + TLS connection for every HTTP request is expensive: TCP needs a 3-way handshake, and TLS needs another 1–2 round trips (easily 50–150 ms wasted per request!).

**HTTP Keep-Alive + Connection Pooling** keeps already-opened TCP+TLS sockets warm in a pool so subsequent requests reuse them immediately:

- **Sync**: `requests.Session()` or `httpx.Client()`.
- **Async (FastAPI)**: Create **one shared `httpx.AsyncClient`** inside FastAPI's `lifespan` context manager (stored on `app.state.http_client`) and close it on shutdown. **Never** create `async with httpx.AsyncClient() as client:` inside every route handler — that opens and destroys a new connection pool on every single request and can exhaust OS sockets under load!

```mermaid
flowchart LR
    Req["FastAPI Route Handler"] -->|"client.get(url)"| Pool["httpx.AsyncClient Connection Pool"]
    Pool -->|"Idle keep-alive socket available?"| Reuse["Reuse existing TCP+TLS socket (0ms handshake)"]
    Pool -->|"No idle socket & below max_connections"| New["Open new TCP+TLS socket"]
    Pool -->|"Pool full"| Wait["Wait up to pool timeout for free socket"]
    Reuse --> Resp["Return Response & return socket to pool"]
    New --> Resp
```

### 3.8 Timeouts: Connect, Read, Write, and Pool (`httpx.Timeout`)

Never make a network call without a timeout — a hung upstream server will tie up your connections forever. `httpx.Timeout` lets you set all four phases independently:

1. **`connect`**: Max time to establish the TCP + TLS handshake.
2. **`read`**: Max time waiting for the next chunk of response bytes from the server.
3. **`write`**: Max time waiting to send a chunk of request body bytes.
4. **`pool`**: Max time waiting for a free connection slot from your local `AsyncClient` pool.

```python
import httpx

timeout = httpx.Timeout(
    connect=3.0,   # Fast fail if host is unreachable
    read=10.0,     # Allow slow API response
    write=5.0,     # Request upload chunk timeout
    pool=2.0,      # Don't queue forever waiting on local pool
)
```

### 3.9 UDP (`SOCK_DGRAM`)

If TCP is a **phone call**, **UDP** is sending **postcards**:

- Connectionless: no `listen()`, no `accept()`, no `connect()` handshake required.
- Fast and tiny overhead, but **no delivery guarantee** and **no ordering guarantee** — packets can arrive out of order or vanish.
- Used for DNS lookups, real-time multiplayer games, video/voice streaming, and metrics agents (StatsD/DogStatsD).

### 3.10 WebSockets (`websockets`, `wsproto`)

Standard HTTP is request-response: the client asks, the server answers. **WebSockets** give you a **two-way, always-open walkie-talkie** over a single TCP connection:

1. The client sends a normal HTTP/1.1 request with `Upgrade: websocket`.
2. The server replies `101 Switching Protocols`.
3. From that moment on, both client and server can push text or binary frames at any time without HTTP headers on every message.

In Python:

- **`websockets`**: Full-featured async WebSocket client and server library.
- **`wsproto`**: Pure-Python **sans-I/O** (a pure protocol state machine with no socket I/O inside) WebSocket protocol state machine (used by **Uvicorn** and **Hypercorn** to power **FastAPI's `@app.websocket("/ws")` routes**).

### 3.11 Socket Lifecycle and `SO_REUSEADDR`

When a server closes a TCP connection first, the OS kernel does **not** immediately free that `(IP, port)` pair. It puts the socket into **`TIME_WAIT`** for ~30–120 seconds so any stray delayed packets from the old connection don't accidentally get delivered to a brand-new server process.

```mermaid
flowchart LR
    Listen["LISTENING (bind + listen)"] -->|"accept() / 3-way handshake"| Est["ESTABLISHED (send/recv)"]
    Est -->|"Server calls close() first"| TW["TIME_WAIT (30-120s OS hold)"]
    TW -->|"Timer expires"| Closed["CLOSED (port freed)"]
```

> **Deep Dive (Optional / Skim for Now): `SO_REUSEADDR` and `TIME_WAIT`**
>
> Without `SO_REUSEADDR`, restarting a Python server immediately after `Ctrl+C` often crashes with `OSError: [Errno 98] Address already in use` because old client sockets are still sitting in `TIME_WAIT`. Setting `sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)` **before** `sock.bind()` tells the OS kernel: *"Allow me to bind to this port even if old connections are in `TIME_WAIT`."* (Note: Uvicorn sets `SO_REUSEADDR` automatically; on Linux, `SO_REUSEPORT` also lets multiple worker processes bind to the same port.)

### 3.12 Proxies and Retries (`urllib3.Retry`)

Networks blip. A good HTTP client knows how to route through corporate proxies and retry *safe, idempotent* failures (requests that are safe to retry without duplicate side effects, such as `GET`, `HEAD`, `OPTIONS`, or `502`/`503`/`504` / connection resets):

- **Retries in `requests`**: Uses `urllib3.util.retry.Retry` mounted on an `HTTPAdapter` with exponential backoff (`backoff_factor=0.5` waits 0.5s, 1s, 2s...).
- **Retries in `httpx`**: Built-in transport retries handle connection errors (`httpx.HTTPTransport(retries=3)`), while status-code retries (`429`, `503`) are commonly layered with `tenacity`.
- **Proxies**: Both `requests` and `httpx` automatically read `HTTP_PROXY`, `HTTPS_PROXY`, and `NO_PROXY` environment variables (disable with `trust_env=False` if you don't want env proxies picked up).

### 3.13 Unix Domain Sockets (`uvicorn --uds`)

Think of a **Unix Domain Socket (UDS)** as an **intercom pipe between two apartments in the same building**, instead of mailing a letter out through the city post office (`127.0.0.1` TCP/IP):

- Uses `socket.AF_UNIX` and a filesystem path like `/tmp/uvicorn.sock` instead of `(host, port)`.
- Skips TCP/IP headers, checksums, and loopback routing — lower latency and higher throughput for local IPC.
- Supports standard Unix file permissions (`chmod`) for access control.
- **FastAPI / Uvicorn**: Run `uvicorn app:app --uds /tmp/uvicorn.sock` behind Nginx or Caddy on the same machine, or query a UDS directly with `httpx.AsyncClient(transport=httpx.AsyncHTTPTransport(uds="/tmp/uvicorn.sock"))`.

### 3.14 HTTP/2 with `httpx`

HTTP/1.1 can only handle **one active request at a time per TCP connection** (head-of-line blocking), so clients open 6+ parallel TCP connections.

**HTTP/2** fixes this with:

- **Multiplexing**: Dozens of concurrent requests and responses share **one** TCP+TLS connection simultaneously.
- **HPACK Header Compression**: Shrinks repetitive headers like `Authorization` and `User-Agent`.
- **Server & Client**: Negotiated automatically during the TLS handshake via **ALPN** (*Application-Layer Protocol Negotiation*, e.g. advertising `"h2"`).

In `httpx`, install `httpx[http2]` and pass `http2=True`:

```python
import httpx

async def fetch_h2() -> None:
    async with httpx.AsyncClient(http2=True) as client:
        r = await client.get("https://httpbin.org/get")
        print(r.http_version)  # "HTTP/2"
```

---

## 4. How It Works Under the Hood

1. **File Descriptors for Everything**: On POSIX (Linux/macOS), a `socket.socket()` is just an integer file descriptor pointing to a kernel socket buffer. If you forget to `.close()` sockets or recreate `httpx.AsyncClient()` on every request, you hit `ulimit -n` (`OSError: Too many open files`).
2. **`selectors` -> `asyncio`**: `asyncio`'s event loop literally wraps `selectors.DefaultSelector`. Every `await reader.read()` registers the socket's FD with `epoll`/`kqueue` and yields the coroutine until the kernel marks that FD readable.
3. **DNS & Happy Eyeballs**: When `httpx` connects to a hostname, it resolves both IPv6 (`AAAA`) and IPv4 (`A`) records and races them (RFC 8305 "Happy Eyeballs") so broken IPv6 doesn't stall your connection for 30 seconds.

---

## 5. Step-by-Step Code Examples

### Example 1: Raw TCP Echo Server (`socket` + `SO_REUSEADDR`) and Client

```python
import socket

def run_echo_server(host: str = "127.0.0.1", port: int = 9001) -> None:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as srv:
        srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        srv.bind((host, port))
        srv.listen(5)
        print(f"Listening on {host}:{port}")

        conn, addr = srv.accept()
        with conn:
            print(f"Connected by {addr}")
            while data := conn.recv(4096):
                conn.sendall(data)

def run_echo_client(host: str = "127.0.0.1", port: int = 9001) -> None:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as cli:
        cli.connect((host, port))
        cli.sendall(b"hello tcp")
        reply = cli.recv(4096)
        print("Echoed:", reply.decode("utf-8"))
```

### Example 2: TLS Socket Inspection with `ssl`

```python
import socket
import ssl

def inspect_tls(hostname: str = "example.com", port: int = 443) -> None:
    ctx = ssl.create_default_context()
    with socket.create_connection((hostname, port), timeout=5.0) as raw_sock:
        with ctx.wrap_socket(raw_sock, server_hostname=hostname) as tls_sock:
            print("TLS Version:", tls_sock.version())
            print("Cipher:", tls_sock.cipher())
            cert = tls_sock.getpeercert()
            print("Subject:", cert.get("subject"))
```

### Example 3: FastAPI `lifespan` + Shared `httpx.AsyncClient` with Timeouts

```python
from contextlib import asynccontextmanager
import httpx
from fastapi import FastAPI, Request

@asynccontextmanager
async def lifespan(app: FastAPI):
    timeout = httpx.Timeout(connect=3.0, read=10.0, write=5.0, pool=2.0)
    limits = httpx.Limits(max_connections=100, max_keepalive_connections=20)
    app.state.http = httpx.AsyncClient(
        timeout=timeout,
        limits=limits,
        http2=True,
    )
    try:
        yield
    finally:
        await app.state.http.aclose()

app = FastAPI(lifespan=lifespan)

@app.get("/proxy-ip")
async def proxy_ip(request: Request) -> dict:
    resp = await request.app.state.http.get("https://httpbin.org/ip")
    resp.raise_for_status()
    return resp.json()
```

### Example 4: `requests` Session with `urllib3.Retry` Exponential Backoff

```python
import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

def build_retrying_session() -> requests.Session:
    retry_policy = Retry(
        total=3,
        backoff_factor=0.5,  # 0.5s, 1.0s, 2.0s
        status_forcelist=[429, 500, 502, 503, 504],
        allowed_methods=["HEAD", "GET", "OPTIONS"],
    )
    adapter = HTTPAdapter(max_retries=retry_policy, pool_connections=10, pool_maxsize=20)
    session = requests.Session()
    session.mount("https://", adapter)
    session.mount("http://", adapter)
    return session
```

### Example 5: UDP Ping Sender & Receiver

```python
import socket

def udp_send(message: bytes, host: str = "127.0.0.1", port: int = 9999) -> None:
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
        sock.sendto(message, (host, port))

def udp_listen_once(host: str = "127.0.0.1", port: int = 9999) -> bytes:
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
        sock.bind((host, port))
        data, addr = sock.recvfrom(4096)
        print(f"Received {len(data)} bytes from {addr}")
        return data
```

### Example 6: Non-Blocking TCP Echo Server with `selectors`

```python
import selectors
import socket

def run_selectors_echo_server(host: str = "127.0.0.1", port: int = 9002) -> None:
    sel = selectors.DefaultSelector()
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as srv:
        srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        srv.bind((host, port))
        srv.listen(128)
        srv.setblocking(False)
        sel.register(srv, selectors.EVENT_READ, data=None)
        print(f"selectors echo server listening on {host}:{port}")

        try:
            while True:
                for key, _ in sel.select():
                    if key.data is None:
                        conn, addr = key.fileobj.accept()
                        conn.setblocking(False)
                        sel.register(conn, selectors.EVENT_READ, data=addr)
                    else:
                        conn = key.fileobj
                        data = conn.recv(4096)
                        if data:
                            conn.sendall(data)
                        else:
                            sel.unregister(conn)
                            conn.close()
        finally:
            sel.close()
```

---

## 6. Common Beginner Mistakes

1. **Creating `httpx.AsyncClient()` inside every FastAPI endpoint**: Destroys connection pooling and keep-alive, forces a fresh TCP+TLS handshake per request, and leaks/exhausts file descriptors under traffic spikes. Always share one client via `lifespan`.
2. **Omitting timeouts on HTTP/socket calls**: `requests.get(url)` has **no timeout by default** (`None` = wait forever!). Always pass `timeout=...` (`httpx` defaults to 5s, but explicit `httpx.Timeout(...)` is even clearer).
3. **Assuming `sock.recv(4096)` returns the full message**: TCP is a byte stream; a 2,000-byte JSON payload can arrive as two 1,000-byte `recv()` calls. Use length-prefix framing or delimiters (`\n`).
4. **Retrying non-idempotent `POST` requests blindly**: Retrying a timed-out `POST /charge-card` without an idempotency key can double-charge a user! Restrict automatic retries to `GET`/`HEAD` or idempotent endpoints.
5. **Running `python -m http.server` in production**: It is single/simple-threaded and not hardened against **slowloris** (an attack that holds connections open by sending bytes super slowly) or malformed requests. Always use Uvicorn/Gunicorn in production.

---

## 7. Real-World Usage

- **FastAPI Microservices**: Outbound service-to-service calls use a singleton `httpx.AsyncClient(http2=True, timeout=...)` initialized in `lifespan`, while Nginx/Caddy forwards incoming traffic to Uvicorn over a Unix domain socket (`uvicorn main:app --uds /run/app.sock`).
- **Real-Time Dashboards & AI Chat**: FastAPI `@app.websocket("/ws")` (powered by Uvicorn + `wsproto`) streams live updates or bidirectional chat frames without polling.
- **Observability & Metrics**: StatsD/OpenTelemetry agents send lightweight fire-and-forget UDP datagrams locally so metrics never block application request threads.

---

## 8. Quick Cheat Sheet

| Task | Idiom |
| :--- | :--- |
| Reuse port after restart | `sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)` |
| Send all TCP bytes | `sock.sendall(data)` |
| TLS socket wrapper | `ssl.create_default_context().wrap_socket(s, server_hostname=host)` |
| Shared async HTTP client | `httpx.AsyncClient(timeout=..., limits=..., http2=True)` in `lifespan` |
| 4-part timeout | `httpx.Timeout(connect=3.0, read=10.0, write=5.0, pool=2.0)` |
| `requests` retries | `HTTPAdapter(max_retries=Retry(total=3, backoff_factor=0.5, ...))` |
| UDP socket | `socket.socket(socket.AF_INET, socket.SOCK_DGRAM)` |
| Uvicorn Unix socket | `uvicorn app:app --uds /tmp/app.sock` |

---

## 9. Practice Exercises

1. **TCP Line Protocol**: Write a TCP server and client using `socket` where messages are newline-delimited (`\n`). Verify that sending `"ping\n"` and `"pong\n"` in a single `sendall(b"ping\npong\n")` is still parsed as two separate messages on the server.
2. **Non-Blocking `selectors` Server**: Build a single-threaded echo server using `selectors.DefaultSelector()` and `sock.setblocking(False)` that handles two concurrent `nc` / `telnet` clients at the same time.
3. **Pooled vs Unpooled Benchmark**: Write an async script that makes 20 `GET` requests to an HTTPS endpoint—first creating a new `httpx.AsyncClient()` inside the loop, then reusing one `httpx.AsyncClient` outside the loop—and compare total elapsed time.
4. **Uvicorn Unix Socket**: Run a tiny FastAPI app with `uvicorn main:app --uds /tmp/test.sock` and query it using `httpx.Client(transport=httpx.HTTPTransport(uds="/tmp/test.sock"))`.

---

## 10. Mastery Checkpoint

Before moving on, make sure you can answer:

- Why can `sock.recv(4096)` return fewer than 4,096 bytes, and why should you prefer `sendall()` over `send()`?
- How does `selectors.DefaultSelector()` enable a single thread to manage thousands of concurrent sockets?
- Why should you instantiate `httpx.AsyncClient` once in FastAPI's `lifespan` rather than inside each route handler?
- What are the four timeout components in `httpx.Timeout`, and what does `SO_REUSEADDR` solve regarding `TIME_WAIT`?
- When would you choose a Unix domain socket (`--uds`), UDP (`SOCK_DGRAM`), WebSockets, or HTTP/2?

---

> **Next:** [Chapter 7: Process and OS Interaction →](./ch07-process-and-os-interaction.md)
