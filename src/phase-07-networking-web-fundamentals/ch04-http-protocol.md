# Chapter 4: HTTP Protocol

> **Navigation:** [← Chapter 3: TCP and UDP](./ch03-tcp-and-udp.md) | [Phase 7 Home](./README.md) | [Chapter 5: HTTPS and TLS →](./ch05-https-and-tls.md)

---

## 1. Introduction

In Chapter 3, you saw how **TCP** gives two programs a reliable pipe of raw bytes. But raw bytes alone don't tell a server *what* you want ("fetch user #42", "create an order", "stream live prices") or *how* the server should format its answer (HTML, JSON, an image, or an error).

**HTTP** (**Hypertext Transfer Protocol**) is the shared language spoken over that pipe.

Think of HTTP like a **restaurant waiter's order slip**:
- **You (the Client)** fill out a clear slip: *what action you want* ("GET me the menu" or "POST this new order"), *special instructions* (**headers**, like "no peanuts" or "JSON please"), and optionally *ingredients/details* (the **request body**).
- **The Kitchen (the Server)** reads the slip, prepares the result, and sends back a tray with a **status code** (`200 OK` — here is your food; `404 Not Found` — not on the menu; `500 Internal Server Error` — the oven broke), **headers** (what kind of food is on the tray), and the **response body** (the food itself).
- **Statelessness:** The waiter has total amnesia between trips. Every new slip must include everything needed to identify you (like a **cookie** or **auth token**).

By the end of this chapter, you will understand every core piece of HTTP—from raw wire text, methods, status codes, cookies, keep-alive, HTTP/1.1 vs. HTTP/2 vs. HTTP/3, CORS, SSE, and WebSockets—and know when to use `urllib`, `requests`, `httpx`, and `aiohttp` in Python.

---

## 2. Prerequisites

Before starting this chapter, you should be comfortable with:
- TCP connections and sockets from [Chapter 3](./ch03-tcp-and-udp.md).
- URLs and DNS resolution from [Chapter 2](./ch02-dns.md).
- Python dictionaries, `json.dumps()` / `json.loads()`, context managers (`with` / `async with`), and `asyncio` basics.

---

## 3. Simple Point-by-Point Explanations

### 3.1 HTTP Fundamentals

- **Plain-English Idea:** HTTP is an **application-layer** request–response protocol. The client always speaks first (sends a request), and the server replies (sends a response).
- **Technical Definition (RFC 9110):** HTTP is a stateless, application-layer protocol for distributed, collaborative, hypermedia information systems. In HTTP/1.1, messages are human-readable UTF-8/ASCII text headers followed by an optional binary or text body, carried over TCP (port `80` for HTTP, port `443` for HTTPS).

### 3.2 Requests and Responses

Every HTTP/1.1 message has **three parts**:
1. **Start line** (Request line or Status line)
2. **Headers** (`Key: Value` pairs, ending with a blank line `\r\n\r\n`)
3. **Optional body** (e.g., JSON payload, form data, HTML, or binary bytes)

**Example Raw HTTP/1.1 Request:**
```http
POST /api/users HTTP/1.1
Host: api.example.com
Content-Type: application/json
Content-Length: 27

{"name": "Ada", "role": "dev"}
```

**Example Raw HTTP/1.1 Response:**
```http
HTTP/1.1 201 Created
Content-Type: application/json
Content-Length: 36

{"id": 42, "name": "Ada", "role": "dev"}
```

```mermaid
sequenceDiagram
    participant Client as "Client (Browser / Python)"
    participant Server as "Server (API / Web App)"

    Note over Client,Server: Standard HTTP Request-Response
    Client->>Server: "POST /api/users (Headers + JSON Body)"
    Server-->>Client: "201 Created (Headers + JSON Body)"
```

### 3.3 Request Methods (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `HEAD`, `OPTIONS`)

HTTP **methods** (verbs) tell the server what action the client wants to perform on a resource:

| Method | Plain-English Meaning | Has Body? | Safe? | Idempotent? |
| :--- | :--- | :--- | :--- | :--- |
| **`GET`** | Read/fetch a resource | No (conventionally) | Yes | Yes |
| **`POST`** | Create a new resource or trigger an action | Yes | No | No |
| **`PUT`** | Replace an entire resource at a known URL | Yes | No | Yes |
| **`PATCH`** | Partially update specific fields of a resource | Yes | No | Usually (depends on design) |
| **`DELETE`** | Remove a resource | Optional | No | Yes |
| **`HEAD`** | Same as `GET`, but return **headers only** (no body) | No | Yes | Yes |
| **`OPTIONS`** | Ask the server what methods/CORS rules are allowed | No | Yes | Yes |

- **Safe** means the request does not modify server state (read-only).
- **Idempotent** means sending the exact same request multiple times produces the same final server state as sending it once (e.g., `DELETE /users/5` twice leaves user 5 deleted; `POST /orders` twice creates two orders).

### 3.4 Status Codes (`1xx`–`5xx`)

The 3-digit **status code** in the response start line tells the client what happened at a glance:

- **`1xx` (Informational):** Request received, continuing process.
  - `101 Switching Protocols` (used to upgrade HTTP to WebSocket).
- **`2xx` (Success):** Everything worked.
  - `200 OK` (standard success), `201 Created` (new resource created), `204 No Content` (success with empty body, common for `DELETE`).
- **`3xx` (Redirection):** Look somewhere else.
  - `301 Moved Permanently`, `302 Found` (temporary redirect), `304 Not Modified` (use your cached copy).
- **`4xx` (Client Error):** *You* sent something wrong.
  - `400 Bad Request` (malformed JSON/input), `401 Unauthorized` (missing/invalid login), `403 Forbidden` (logged in, but not allowed), `404 Not Found`, `405 Method Not Allowed`, `422 Unprocessable Content` (validation error), `429 Too Many Requests` (rate limited).
- **`5xx` (Server Error):** *The server* broke while trying to fulfill a valid request.
  - `500 Internal Server Error`, `502 Bad Gateway` (upstream server sent invalid reply), `503 Service Unavailable` (overloaded/maintenance), `504 Gateway Timeout`.

### 3.5 Headers

- **Plain-English Idea:** Sticky notes on the outside of an envelope describing who sent it, what format is inside, how big it is, and how long it can be cached.
- **Technical Definition:** Case-insensitive `Name: Value` metadata lines. Key examples:
  - `Host`: Target domain name (required in HTTP/1.1 so one IP can host many websites).
  - `Content-Type`: Format of the body (`application/json`, `text/html; charset=utf-8`).
  - `Content-Length`: Exact byte length of the body (so the receiver knows when the body ends on a TCP stream).
  - `Accept`: Formats the client prefers back (`application/json`).
  - `Authorization`: Credentials like `Bearer <token>`.
  - `Cache-Control`: Caching rules (`no-store`, `max-age=3600`).

### 3.6 Request and Response Bodies

- **Plain-English Idea:** The actual cargo inside the envelope—the JSON object, HTML page, uploaded image, or form fields.
- **How HTTP knows where a body ends:** Since TCP is a continuous byte stream (Chapter 3), HTTP uses either:
  1. `Content-Length: <bytes>` — read exactly N bytes, OR
  2. `Transfer-Encoding: chunked` — send the body in small length-prefixed chunks ending with a `0`-length chunk (great when the server streams data and doesn't know total size up front).

### 3.7 Content Types

- **Plain-English Idea:** A label telling the receiver which parser to use so it doesn't try to read a PNG image as JSON text.
- **Common MIME Types (`Content-Type` header):**
  - `application/json` — Structured API data.
  - `text/plain; charset=utf-8` — Plain text.
  - `text/html; charset=utf-8` — Web pages.
  - `application/x-www-form-urlencoded` — Classic HTML form (`name=Ada&role=dev`).
  - `multipart/form-data` — File uploads + form fields.
  - `application/octet-stream` — Arbitrary binary bytes.

### 3.8 JSON

- **Plain-English Idea:** A lightweight, human-readable text format for nested key-value data and lists that almost every programming language understands natively.
- **Technical Definition (RFC 8259):** **JavaScript Object Notation** (`application/json`). In Python, `json.loads()` parses a JSON string into `dict`/`list`/`str`/`int`/`float`/`bool`/`None`, and `json.dumps()` serializes Python objects back to JSON text.
- **Gotcha:** JSON keys must be double-quoted strings, and JSON has no native `datetime`, `UUID`, or `bytes` types—you convert those to ISO-8601 strings or Base64.

### 3.9 Cookies

- **Plain-English Idea:** A **coat-check ticket** or **theme-park wristband**. The server hands you a small piece of text (`Set-Cookie`) on your first visit, and your browser automatically brings that ticket back (`Cookie`) on every future visit to the same site.
- **Technical Definition (RFC 6265):**
  - Server sends: `Set-Cookie: session_id=abc123; HttpOnly; Secure; SameSite=Lax; Path=/`
  - Client sends on subsequent requests: `Cookie: session_id=abc123`
  - **Security flags you must know:**
    - `HttpOnly`: JavaScript (`document.cookie`) cannot read it (protects against **XSS** — *Cross-Site Scripting*, where injected JS tries to steal tokens).
    - `Secure`: Browser only sends it over HTTPS.
    - `SameSite=Lax` / `Strict`: Controls whether the cookie is sent on cross-site requests (helps prevent **CSRF** — *Cross-Site Request Forgery*, where a malicious site tricks your browser into making unwanted requests).

### 3.10 Sessions

- **Plain-English Idea:** The cookie is just the *ticket number* (`abc123`). The **session** is the actual *coat* hanging behind the counter—the server-side record (in Redis, PostgreSQL, or memory) storing `{"user_id": 42, "cart": [...]}` linked to that ID.
- **How it works:** When a request arrives with `Cookie: session_id=abc123`, the server looks up `abc123` in its session store to remember who you are and what you were doing.

### 3.11 Statelessness

- **Plain-English Idea:** Every HTTP request stands completely on its own—like walking up to a clerk who has zero memory of 10 seconds ago.
- **Why HTTP is stateless by design:** If Server A handles your first request and Server B (behind a load balancer) handles your second request, Server B doesn't need in-memory state from Server A—as long as your request carries its own identity (via a `Cookie` backed by a shared Redis/DB session, or a stateless `Authorization: Bearer <JWT>` token). Statelessness makes horizontal scaling simple.

### 3.12 Persistent Connections and Keep-Alive

- **Plain-English Idea:** Instead of hanging up the phone after every single sentence and re-dialing (paying the 3-way TCP handshake + TLS handshake cost every time), you keep the line open for multiple requests.
- **Technical Definition:** In HTTP/1.0, each request opened and closed a brand-new TCP connection. In **HTTP/1.1**, **persistent connections (`Connection: keep-alive`) are the default**: one TCP connection is reused for sequential requests and responses until either side sends `Connection: close` or an idle timeout expires.

### 3.13 HTTP/1.1, HTTP/2, and HTTP/3

> **Deep Dive (Optional / Skim for Now):** As a backend developer, you write the same Python route handlers regardless of HTTP version (your reverse proxy like Nginx, Caddy, or Cloudflare usually handles HTTP/2 and HTTP/3 for you). Skim the protocol internals below to understand *why* newer versions are faster.

| Version | Transport | Format | Key Innovation |
| :--- | :--- | :--- | :--- |
| **HTTP/1.1** (1997) | TCP | Plain text | Persistent `keep-alive` connections, `Host` header, chunked transfer. Suffers from **HTTP head-of-line (HOL) blocking** (only 1 request/response at a time per TCP connection, so browsers open ~6 parallel TCP connections). |
| **HTTP/2** (2015) | TCP (usually + TLS) | Binary frames | **Multiplexing:** Hundreds of parallel requests/responses share **one TCP connection** as interleaved binary streams, plus **HPACK** header compression. Still suffers from *TCP-level* HOL blocking if a single TCP packet is lost. |
| **HTTP/3** (2022) | **UDP (QUIC)** | Binary frames | Replaces TCP with **QUIC** (built over UDP with TLS 1.3 baked in). Independent streams mean a lost UDP packet only stalls *that* stream, not all streams, plus faster 0-RTT/1-RTT (*Round-Trip Time*, the time for a packet to travel to the server and back) connection setup. |

> **Plain-English Analogy for Head-of-Line (HOL) Blocking:** Think of a **single grocery checkout lane**—if the customer at the front needs a slow price check, every shopper behind them is stuck waiting, even if they only have one item. HTTP/2's multiplexing opens multiple virtual lanes, and HTTP/3's QUIC ensures a hiccup in one lane doesn't freeze the others.

```mermaid
flowchart LR
    subgraph H1["HTTP/1.1 (1 Request at a time per TCP conn)"]
        direction LR
        R1["Req 1"] --> Res1["Res 1"] --> R2["Req 2 (waits!)"] --> Res2["Res 2"]
    end
    subgraph H2["HTTP/2 (Multiplexed Streams on 1 TCP conn)"]
        direction LR
        C["Client"] <--> S1["Stream 1: Req/Res"]
        C <--> S2["Stream 2: Req/Res"]
        C <--> S3["Stream 3: Req/Res"]
        S1 <--> TCP["Single TCP Connection"]
        S2 <--> TCP
        S3 <--> TCP
        TCP <--> Srv["Server"]
    end
```

### 3.14 CORS (Cross-Origin Resource Sharing)

- **Plain-English Idea:** A **browser security guard** (the Same-Origin Policy) stops random websites like `evil.com` from silently using your browser's cookies to call `bank.com/api/transfer`. **CORS** is how `api.myapp.com` tells the browser: *"It's okay, `https://app.myapp.com` is on my guest list."*
- **Important:** **CORS is enforced by web browsers, NOT by `curl` or Python scripts.**
- **How it works:**
  1. An **origin** is `(scheme, host, port)` — e.g. `https://app.example.com:443`.
  2. For simple `GET`/`POST` requests, the browser sends `Origin: https://app.example.com` and checks if the server replies with `Access-Control-Allow-Origin: https://app.example.com` (or `*`).
  3. For non-simple requests (like `PUT`, `DELETE`, or `Content-Type: application/json` with custom headers like `Authorization`), the browser first sends a **preflight `OPTIONS` request** asking permission before sending the real request.

### 3.15 Server-Sent Events (SSE)

- **Plain-English Idea:** A **one-way live radio broadcast** from server to client over plain HTTP. Great for AI token streaming (ChatGPT-style typing), live dashboards, or notifications.
- **Technical Definition:** The server responds with `Content-Type: text/event-stream` and keeps the HTTP response open, pushing UTF-8 text blocks separated by `\n\n`:
  ```text
  event: message
  data: {"token": "Hello"}

  ```
- **Pros:** Works over standard HTTP/1.1 & HTTP/2, auto-reconnects in browsers (`EventSource` API), no extra protocol needed. **Limitation:** Server-to-client only.

### 3.16 The WebSocket Upgrade

- **Plain-English Idea:** You walk into a building using the normal HTTP front door, ask the guard to switch to **two-way walkie-talkies**, and once the guard agrees (`101 Switching Protocols`), that exact same TCP connection becomes a **full-duplex WebSocket** where both client and server can push messages anytime.
- **Technical Definition (RFC 6455):**
  1. Client sends an HTTP `GET` request with `Upgrade: websocket`, `Connection: Upgrade`, and `Sec-WebSocket-Key`.
  2. Server replies `HTTP/1.1 101 Switching Protocols` with `Upgrade: websocket`, `Connection: Upgrade`, and `Sec-WebSocket-Accept`.
  3. HTTP framing ends; both sides now exchange lightweight binary/text **WebSocket frames** bidirectionally over the open TCP socket.

```mermaid
sequenceDiagram
    participant Client
    participant Server

    Note over Client,Server: SSE (One-Way Stream over HTTP)
    Client->>Server: "GET /events (Accept: text/event-stream)"
    Server-->>Client: "200 OK (Content-Type: text/event-stream)"
    Server-->>Client: "data: event 1"
    Server-->>Client: "data: event 2"

    Note over Client,Server: WebSocket (Upgrade to Full-Duplex)
    Client->>Server: "GET /ws (Upgrade: websocket, Connection: Upgrade)"
    Server-->>Client: "101 Switching Protocols"
    Client->>Server: "WS Frame: hello"
    Server->>Client: "WS Frame: world"
    Server->>Client: "WS Frame: push update anytime!"
```

### 3.17 Python HTTP Clients: `urllib`, `requests`, `httpx`, `aiohttp`

| Library | Built-in? | Sync / Async | HTTP/2? | Best For |
| :--- | :--- | :--- | :--- | :--- |
| **`urllib.request`** | Yes (Stdlib) | Sync only | No | Zero-dependency scripts, tiny containers |
| **`requests`** | No (`pip install`) | Sync only | No | Classic synchronous scripts, huge ecosystem |
| **`httpx`** | No (`pip install`) | **Both Sync & Async** | Yes (`http2=True`) | Modern Python backends, FastAPI testing (`TestClient`), async services |
| **`aiohttp`** | No (`pip install`) | Async only | No | High-throughput async clients & built-in async web server/WebSockets |

---

## 4. How It Works Under the Hood

When you call `httpx.get("http://api.example.com/users?role=dev")`:
1. **URL Parsing:** `httpx` splits the URL into scheme (`http`), host (`api.example.com`), port (`80`), path (`/users`), and query (`role=dev`).
2. **Connection Pool Lookup:** Instead of opening a new TCP socket every time, `httpx.Client` / `requests.Session` checks its **connection pool** for an idle `keep-alive` TCP socket to `(api.example.com, 80)`.
3. **DNS + TCP (if pool miss):** Calls `socket.getaddrinfo()`, opens a TCP socket (3-way handshake), and stores it in the pool.
4. **Serialize & Send:** Formats the HTTP start line + headers + body into bytes and calls `sock.sendall()`.
5. **Parse Response:** Reads until `\r\n\r\n` to parse the status line and headers, then reads the body according to `Content-Length` or `Transfer-Encoding: chunked` (or decompresses `Content-Encoding: gzip` automatically).
6. **Return Socket to Pool:** Unless `Connection: close` was received, the TCP socket stays open in the pool for the next request.

---

## 5. Step-by-Step Code Examples

### Example 1: Zero-Dependency HTTP with `urllib.request` (Stdlib)

```python
import json
import urllib.error
import urllib.request


def fetch_json_stdlib(url: str) -> dict:
    req = urllib.request.Request(
        url,
        headers={"Accept": "application/json", "User-Agent": "PythonStudy/1.0"},
        method="GET",
    )
    try:
        with urllib.request.urlopen(req, timeout=5.0) as resp:
            print("Status:", resp.status)
            raw_bytes = resp.read()
            return json.loads(raw_bytes.decode("utf-8"))
    except urllib.error.HTTPError as exc:
        # 4xx or 5xx responses raise HTTPError in urllib
        print(f"HTTP error {exc.code}: {exc.reason}")
        raise


if __name__ == "__main__":
    print(fetch_json_stdlib("https://httpbin.org/get"))
```

### Example 2: Synchronous HTTP with `requests` (Session & Keep-Alive)

Always use `requests.Session()` instead of bare `requests.get()` in loops so TCP connections are reused via `keep-alive`.

```python
import requests


def post_order_requests(base_url: str, item: str, qty: int) -> dict:
    # Session reuses TCP connections (keep-alive) and shares default headers/cookies
    with requests.Session() as session:
        session.headers.update({"Accept": "application/json"})
        response = session.post(
            f"{base_url}/orders",
            json={"item": item, "quantity": qty},  # Sets Content-Type: application/json
            timeout=5.0,
        )
        response.raise_for_status()  # Raises HTTPError on 4xx/5xx
        return response.json()


if __name__ == "__main__":
    print(post_order_requests("https://httpbin.org/anything", "book", 2))
```

### Example 3: Modern Sync & Async HTTP with `httpx` (and HTTP/2)

`httpx` mirrors `requests`'s friendly API while adding `async`/`await`, strict default timeouts, and optional HTTP/2 support (`pip install httpx[http2]`).

```python
import asyncio
import httpx


async def fetch_many_async(urls: list[str]) -> list[int]:
    # AsyncClient pools keep-alive connections across concurrent tasks
    async with httpx.AsyncClient(timeout=5.0, http2=True) as client:
        tasks = [client.get(url) for url in urls]
        responses = await asyncio.gather(*tasks)
        for r in responses:
            r.raise_for_status()
        return [r.status_code for r in responses]


if __name__ == "__main__":
    print(asyncio.run(fetch_many_async(["https://httpbin.org/get"])))
```

### Example 4: High-Concurrency Async HTTP & WebSockets with `aiohttp`

```python
import aiohttp


async def fetch_with_aiohttp(url: str) -> str:
    timeout = aiohttp.ClientTimeout(total=5.0)
    async with aiohttp.ClientSession(timeout=timeout) as session:
        async with session.get(url) as resp:
            resp.raise_for_status()
            return await resp.text()


if __name__ == "__main__":
    import asyncio

    print(asyncio.run(fetch_with_aiohttp("https://httpbin.org/get")))
```

### Example 5: Parsing a Raw HTTP/1.1 Request by Hand (Seeing the Wire Format)

This pure-stdlib snippet shows what an HTTP server actually sees on the TCP socket.

```python
def parse_http_request(raw: bytes) -> tuple[str, str, dict[str, str], bytes]:
    head, _, body = raw.partition(b"\r\n\r\n")
    lines = head.decode("utf-8").split("\r\n")
    method, path, _version = lines[0].split(" ", 2)

    headers: dict[str, str] = {}
    for line in lines[1:]:
        name, value = line.split(":", 1)
        headers[name.strip().lower()] = value.strip()

    return method, path, headers, body


sample = (
    b"POST /items HTTP/1.1\r\n"
    b"Host: localhost:8000\r\n"
    b"Content-Type: application/json\r\n"
    b"Content-Length: 12\r\n"
    b"\r\n"
    b'{"ok": true}'
)
print(parse_http_request(sample))
```

---

## 6. Common Beginner Mistakes

1. **Calling `requests.get()` inside a loop without a `Session()`:**
   - *Mistake:* Opening and closing a fresh TCP (+ TLS) handshake for every single API call, making your script 5–10x slower.
   - *Fix:* Reuse `requests.Session()` or `httpx.Client()` / `httpx.AsyncClient()`.
2. **Forgetting `timeout=` on `requests`:**
   - *Mistake:* `requests.get(url)` has **no timeout by default** (`timeout=None`), so a hung server freezes your worker forever. (`httpx` defaults to 5 seconds, which is much safer.)
   - *Fix:* Always pass `timeout=5.0` (or `(connect_timeout, read_timeout)`).
3. **Ignoring `response.status_code`:**
   - *Mistake:* Calling `data = resp.json()` on a `502 Bad Gateway` HTML error page and crashing with `JSONDecodeError`.
   - *Fix:* Call `resp.raise_for_status()` before parsing the body.
4. **Debugging CORS in `curl` or Python:**
   - *Mistake:* "My `curl` test works, why is React failing with a CORS error?"
   - *Fix:* Remember that only **browsers** enforce CORS. Check the browser DevTools Network tab for the preflight `OPTIONS` response and `Access-Control-Allow-*` headers.
5. **Using `GET` for state-changing actions:**
   - *Mistake:* Making `/delete-account?id=5` a `GET` endpoint. Link prefetchers, crawlers, or browser retries can accidentally trigger it!
   - *Fix:* Use `POST`, `PUT`, `PATCH`, or `DELETE` for anything that mutates state.

---

## 7. Real-World Usage

- **REST & Microservice APIs:** Services talk to each other over HTTP/1.1 or HTTP/2 with `application/json` bodies, `Authorization: Bearer ...` headers, and `httpx.AsyncClient` connection pools.
- **Browser Frontends (SPAs):** React/Vue apps talk to backend APIs across origins (requiring **CORS** headers) and authenticate via `HttpOnly`, `Secure`, `SameSite` **cookies** or bearer tokens.
- **AI Chatbots & Live Dashboards:** Stream responses token-by-token using **Server-Sent Events (SSE)** (`text/event-stream`), or use **WebSockets** for collaborative editors and multiplayer apps where both client and server send frequent updates.
- **Reverse Proxies (Nginx, Caddy, Envoy, Cloudflare):** Terminate HTTP/2 and HTTP/3 from users at the edge and speak simple persistent HTTP/1.1 `keep-alive` to your Python backend (Uvicorn/Gunicorn).

---

## 8. Quick Cheat Sheet

| Concept | Key Takeaway |
| :--- | :--- |
| **Methods** | `GET` (read), `POST` (create), `PUT` (replace), `PATCH` (partial update), `DELETE` (remove), `HEAD` (headers only), `OPTIONS` (capabilities/CORS) |
| **Status Codes** | `1xx` Info, `2xx` Success (`200`, `201`, `204`), `3xx` Redirect (`301`, `304`), `4xx` Client Error (`400`, `401`, `403`, `404`, `422`, `429`), `5xx` Server Error (`500`, `502`, `503`) |
| **Cookies & Sessions** | `Set-Cookie` / `Cookie` carries an ID; server stores session data in Redis/DB |
| **Statelessness** | Each request carries all context needed to authenticate/process it |
| **Keep-Alive** | Reuses TCP connections across multiple HTTP requests (default in HTTP/1.1) |
| **HTTP/1.1 vs 2 vs 3** | 1.1 = text, 1 req/conn; 2 = binary multiplexed over TCP; 3 = QUIC over UDP |
| **CORS** | Browser-enforced cross-origin permission via `Origin` + `Access-Control-Allow-*` |
| **SSE vs WebSocket** | SSE = 1-way server->client over HTTP; WebSocket = 2-way after `101` upgrade |
| **Python Clients** | `urllib` (stdlib), `requests` (sync), `httpx` (sync+async+HTTP/2), `aiohttp` (async) |

---

## 9. Practice Exercises

1. **Method & Idempotency Classification:** Without looking at the table, classify `GET`, `POST`, `PUT`, `PATCH`, and `DELETE` by whether each is *safe* and *idempotent*, and explain why `POST` is not idempotent.
2. **Raw HTTP Inspector:** Extend Example 5 (`parse_http_request`) to also build a valid raw HTTP/1.1 `200 OK` response `bytes` object with `Content-Type: application/json` and accurate `Content-Length`.
3. **Concurrent `httpx` Fetcher:** Write an `async` function using `httpx.AsyncClient` that fetches 5 URLs concurrently with `asyncio.gather`, uses a `3.0` second timeout, and handles `httpx.HTTPStatusError` cleanly without crashing the other requests.

---

## 10. Mastery Checkpoint

Check yourself without looking back:
- [ ] Can you explain the 3 parts of an HTTP/1.1 request and response?
- [ ] Do you know the difference between `401 Unauthorized` and `403 Forbidden`, and between `PUT` and `PATCH`?
- [ ] Can you explain how **cookies**, **sessions**, and **statelessness** work together?
- [ ] Why does **HTTP/2** still suffer from TCP head-of-line blocking, and how does **HTTP/3 (QUIC)** solve it?
- [ ] When should you use **SSE** vs. **WebSockets**, and why do CORS errors only happen in browsers?

> **Next:** [Chapter 5: HTTPS and TLS →](./ch05-https-and-tls.md)
