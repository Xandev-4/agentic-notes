# Chapter 3: TCP and UDP

> **Navigation:** [← Chapter 2: DNS](./ch02-dns.md) | [Phase 7 Home](./README.md) | [Chapter 4: HTTP Protocol →](./ch04-http-protocol.md)

---

## 1. Introduction

In Chapter 1 and Chapter 2, you saw how **IP** moves packets from one machine to another and how **DNS** translates human-friendly names like `api.example.com` into IP addresses.

But IP has a major limitation: **IP only delivers packets to a machine, not to a specific program**, and IP makes **no promises** about whether packets arrive, arrive in order, or arrive uncorrupted. If your browser downloads a web page while your music app streams audio and your terminal runs `git pull` on the same computer, something must:

1. Deliver each stream of data to the **right application** (using port numbers).
2. Decide **how reliable** the delivery needs to be.

That job belongs to the **Transport Layer** (Layer 4 of the OSI model / Transport layer of TCP/IP), and its two workhorse protocols are **TCP** (Transmission Control Protocol) and **UDP** (User Datagram Protocol).

Think of the difference with an everyday analogy:
- **TCP is like certified, tracked parcel mail with a signature receipt.** You call the recipient first to confirm they are home and ready ("three-way handshake"). Every box is numbered ("sequence numbers"). The recipient signs for each box ("acknowledgments"). If a box goes missing, you re-send it ("retransmission"). If the recipient's hallway is full, they tell you to slow down ("flow control").
- **UDP is like throwing postcards over a fence.** You write the address and port on a postcard and toss it. You don't call ahead, you don't wait for a signature, and if the wind blows one away or two arrive out of order, you don't re-send them. It is fast, lightweight, and ideal when speed matters more than perfection (like live voice calls, video games, or DNS lookups).

By the end of this chapter, you will understand how TCP and UDP work under the hood and how to use Python's `socket`, `selectors`, `socketserver`, and `asyncio` streams to build real network programs.

---

## 2. Prerequisites

Before starting this chapter, you should be comfortable with:
- Basic networking concepts from [Chapter 1](./ch01-computer-networking-foundations.md): IP addresses, ports, client-server model, and packets.
- Domain resolution (`socket.getaddrinfo`) from [Chapter 2](./ch02-dns.md).
- Python basics: functions, `with` context managers, `bytes` vs. `str` encoding (`.encode("utf-8")` / `.decode("utf-8")`), and basic `async`/`await` syntax.

---

## 3. Simple Point-by-Point Explanations

### 3.1 The Transport Layer

- **Plain-English Idea:** IP gets a letter to the right apartment building (the host IP address). The **transport layer** delivers it to the right apartment number (the **port**) and decides whether to ask for a signature.
- **Technical Definition (RFC 1122 / TCP/IP):** The transport layer provides **end-to-end communication services** for applications running on different hosts. It multiplexes multiple application streams over a single IP network using **16-bit port numbers** (`0`–`65535`) and offers either connection-oriented, reliable byte streams (**TCP**) or connectionless, best-effort datagrams (**UDP**).
- **Why it matters:** Every backend framework (FastAPI, Django, PostgreSQL drivers, Redis clients) sits on top of the transport layer. Understanding it explains why connections hang, why `ConnectionResetError` happens, and why servers use event loops or threads.

### 3.2 TCP Connections

- **Plain-English Idea:** Before two people talk on the phone, one dials, the other picks up and says "Hello?", and the first says "Hi, I hear you." Only then does the actual conversation begin.
- **Technical Definition (RFC 9293):** TCP is a **connection-oriented**, **full-duplex**, **reliable byte-stream** protocol.
  - **Connection-oriented:** Both endpoints allocate state (buffers, sequence numbers, window sizes) before exchanging application data.
  - **Full-duplex:** Both client and server can send and receive data simultaneously.
  - **Byte-stream (not message-framed):** TCP treats data as a continuous stream of bytes, not separate "messages." If you call `send(b"Hello")` and `send(b"World")`, the receiver might get `b"HelloWorld"` in one `recv()` call or `b"Hel"` and `b"loWorld"` in two calls. Your application protocol (like HTTP or newline-delimited JSON) must define message boundaries.
- **Connection teardown:** When finished, TCP closes gracefully with a 4-step `FIN` / `ACK` exchange (or abruptly with `RST` — Reset — which causes `ConnectionResetError` in Python).

### 3.3 The Three-Way Handshake (`SYN`, `SYN-ACK`, `ACK`)

- **Plain-English Idea:** Before sending data, the client and server verify that both can hear each other and agree on starting page numbers for their conversation.
- **Step-by-step:**
  1. **`SYN` (Synchronize):** The client sends a segment with the `SYN` flag set and picks a random **Initial Sequence Number (ISN)**, say `seq = 1000`.
  2. **`SYN-ACK` (Synchronize-Acknowledge):** The server replies with both `SYN` and `ACK` flags set. It picks its own random ISN (`seq = 5000`) and sets `ack = 1001` (meaning: "I received your `SYN` at 1000; next I expect byte 1001").
  3. **`ACK` (Acknowledge):** The client replies with `ACK` set and `ack = 5001` ("I received your `SYN` at 5000; next I expect byte 5001").
- **Why 3 steps instead of 2?** Both sides must confirm that they can **send and receive** and must exchange their own starting sequence numbers. After step 3, the connection state is `ESTABLISHED`, and data can flow.

```mermaid
sequenceDiagram
    participant Client
    participant Server

    Note over Client,Server: Connection Setup (3-Way Handshake)
    Client->>Server: SYN (seq=1000)
    Server->>Client: SYN-ACK (seq=5000, ack=1001)
    Client->>Server: ACK (seq=1001, ack=5001)
    Note over Client,Server: State: ESTABLISHED — Data Can Flow

    Client->>Server: PSH, ACK (seq=1001, ack=5001, 12 bytes)
    Server->>Client: ACK (seq=5001, ack=1013)
```

> **Note on `PSH`:** The **Push (`PSH`)** flag tells the receiver's TCP stack to deliver buffered data to the application immediately instead of waiting for more bytes.

### 3.4 Sequence Numbers

- **Plain-English Idea:** Imagine tearing a 300-page book into 10-page packets and mailing them separately. Numbering the pages lets the receiver put them back in the exact right order even if packet #2 arrives before packet #1.
- **Technical Definition:** Every byte sent over a TCP connection has a 32-bit **sequence number (`SEQ`)**. If the client's ISN was `1000` (the `SYN` consumes 1 virtual sequence number, so data starts at `1001`) and it sends 12 bytes (`b"GET / HTTP/1"`), the segment carries `seq = 1001`. The next segment of data will start at `seq = 1013` (`1001 + 12`).
- **Why random ISNs?** Starting at a random number (instead of `0`) prevents attackers from easily guessing sequence numbers to inject fake packets, and prevents old delayed packets from a previous connection on the same port from being mistaken for new ones.

### 3.5 Acknowledgments

- **Plain-English Idea:** "Got pages 1 through 12! Send page 13 next."
- **Technical Definition:** A TCP **acknowledgment number (`ACK`)** is **cumulative**: it tells the sender the **next byte number the receiver expects to receive**.
  - If the server receives bytes `1001`–`1012`, it sends `ack = 1013`.
  - If byte `1013`–`1020` arrives out of order before `1001`–`1012`, the server holds `1013`–`1020` in its receive buffer and keeps sending `ack = 1001` (called a **duplicate ACK**) until the missing bytes arrive.
- **Piggybacking:** If the server also has data to send back to the client, it can attach the `ACK` flag and number onto its own outgoing data segment instead of sending an empty `ACK` packet.

### 3.6 Reliability and Retransmission

- **Plain-English Idea:** If you mail a tracked parcel and don't get a delivery receipt within a reasonable time, you assume it got lost and mail a copy.
- **How TCP guarantees delivery:**
  1. **Checksums:** Every TCP segment includes a checksum. Corrupted segments are silently dropped by the receiver (so they are never ACKed).
  2. **Retransmission Timeout (RTO):** When the sender transmits a segment, it starts a timer. If no `ACK` arrives before the timer expires, TCP **retransmits** the segment.
  3. **Fast Retransmit:** Waiting for a timeout can be slow. If the sender receives **3 duplicate ACKs** for the same sequence number (meaning later segments arrived, so a gap exists), TCP immediately retransmits the missing segment without waiting for the timer.
  4. **Deduplication:** If an `ACK` was lost and the sender retransmits a segment the receiver already has, the receiver checks the sequence number, discards the duplicate bytes, and re-sends the `ACK`.

### 3.7 Flow Control

- **Plain-English Idea:** Imagine pouring water into a funnel. Even if your pitcher is huge, if you pour faster than the funnel drains, water spills everywhere. The person holding the funnel tells you: "I only have room for 2 more cups right now."
- **Technical Definition:** **Flow control** protects the **receiver** from being overwhelmed by a fast sender.
  - Every TCP header has a **Receive Window (`rwnd`)** field.
  - The receiver advertises how many free bytes remain in its kernel receive buffer.
  - The sender is forbidden from having more unacknowledged bytes in flight than `rwnd`.
  - If the Python application stops calling `sock.recv()`, the kernel buffer fills up, `rwnd` drops to `0` (**Zero Window**), and the sender pauses until the application reads data and frees space.

### 3.8 Congestion Control

> **Deep Dive (Optional / Skim for Now):** Flow control is about *one receiver's buffer*. **Congestion control** is about *the entire network path* (routers and links in between). You do not configure congestion control manually in Python, so feel free to skim the algorithm names on a first read and focus on the intuition.

- **Plain-English Idea:** Even if your friend's mailbox is empty (plenty of flow-control space), the highway between your cities might be jammed. If every driver floors the gas at once, traffic gridlocks. Instead, drivers start slowly, speed up while roads are clear, and immediately tap the brakes at the first sign of a jam.
- **Technical Definition:** The sender maintains a **Congestion Window (`cwnd`)** alongside the receiver's `rwnd`, and sends at most `min(cwnd, rwnd)` unacknowledged bytes at a time.
- **Classic Phases (RFC 5681):**
  1. **Slow Start:** Begins with a small `cwnd` (commonly 10 segments, ~14 KB) and doubles `cwnd` every round-trip (`RTT`) until it hits a threshold (`ssthresh`) or detects packet loss.
  2. **Congestion Avoidance:** Grows `cwnd` linearly (gently probing for more bandwidth).
  3. **Packet Loss Response:** If a timeout or 3 duplicate ACKs occur, TCP assumes the network is congested and cuts `cwnd` sharply (multiplicative decrease). Modern Linux servers often use **CUBIC** or **BBR** algorithms for higher throughput.

### 3.9 UDP

- **Plain-English Idea:** Throwing postcards over a fence. No handshake, no tracking numbers, no delivery receipts, no waiting if one is dropped.
- **Technical Definition (RFC 768):** **UDP** (User Datagram Protocol) is a **connectionless**, **message-oriented** (datagram) transport protocol.
  - **Minimal header:** Only **8 bytes** (Source Port, Destination Port, Length, Checksum) compared to TCP's minimum **20 bytes**.
  - **Preserves message boundaries:** One `sendto()` call produces one `recvfrom()` datagram (as long as it fits within the buffer and **MTU** — *Maximum Transmission Unit*, the largest packet size a network link can carry, typically 1,500 bytes on Ethernet).
  - **No reliability guarantees:** Datagrams can be lost, duplicated, or arrive out of order.
  - **No head-of-line blocking:** A lost packet never stalls later packets.
- **When UDP shines:** DNS queries, VoIP/video conferencing (Zoom, WebRTC), online multiplayer games, metrics/logging (StatsD), and **QUIC / HTTP/3** (which builds its own reliability on top of UDP).

### 3.10 TCP vs. UDP

| Feature | TCP | UDP |
| :--- | :--- | :--- |
| **Connection model** | Connection-oriented (3-way handshake) | Connectionless (send immediately) |
| **Data model** | Continuous byte stream | Discrete datagrams (messages) |
| **Reliability** | Guaranteed delivery, ordered, deduplicated | Best-effort (may drop, reorder, duplicate) |
| **Header size** | 20–60 bytes | 8 bytes |
| **Flow & congestion control** | Built-in (`rwnd`, `cwnd`) | None (app must handle if needed) |
| **Latency overhead** | Higher (handshake + retransmission wait) | Lower (no handshake, no head-of-line wait) |
| **Typical uses** | HTTP/1.1, HTTP/2, SSH, PostgreSQL, Redis, SMTP | DNS, video/audio streaming, gaming, DHCP, HTTP/3 (QUIC) |

```mermaid
flowchart LR
    App["Application Data"] --> Choice{"Need guaranteed\nin-order delivery?"}
    Choice -- "Yes (Web, DB, Files)" --> TCP["TCP: Handshake + SEQ/ACK + Flow/Congestion Control"]
    Choice -- "No (Live Audio, DNS, Games)" --> UDP["UDP: 8-byte Header + Fire-and-Forget Datagrams"]
    TCP --> IP["IP Layer (Packets to Host)"]
    UDP --> IP
```

### 3.11 Sockets

- **Plain-English Idea:** A **socket** is like an electrical wall outlet for your program. Your app doesn't wire cables into the street; it plugs into the OS's socket, and the OS handles TCP/UDP, IP, and Ethernet behind the wall.
- **Technical Definition:** A socket is an **OS-managed endpoint** for network communication, identified internally by a file descriptor (on Unix/Linux) and bound to a protocol (`SOCK_STREAM` for TCP, `SOCK_DGRAM` for UDP), an address family (`AF_INET` for IPv4, `AF_INET6` for IPv6), and an `(ip, port)` tuple.
- **Server vs. Client Socket Lifecycle (TCP):**
  - **Server:** `socket()` -> `bind((host, port))` -> `listen()` -> `accept()` (returns a *new* client socket per connection) -> `recv()` / `send()` -> `close()`.
  - **Client:** `socket()` -> `connect((host, port))` -> `send()` / `recv()` -> `close()`.

### 3.12 The `socket`, `selectors`, and `socketserver` Modules

Python's standard library gives you three synchronous layers for working with sockets:

1. **`socket` (Low-level):** Direct Python wrapper around OS sockets (`socket.socket`, `socket.create_connection`, `socket.getaddrinfo`). Gives full control, but handling many clients at once requires threads, processes, or multiplexing.
2. **`socketserver` (Thread/Process-per-connection framework):** Built on `socket`. Provides classes like `TCPServer`, `UDPServer`, `ThreadingTCPServer`, and `BaseRequestHandler`. Great for quick internal tools or learning, though spawning one OS thread per connection does not scale to tens of thousands of idle connections.
3. **`selectors` (I/O Multiplexing):**

> **Deep Dive (Optional / Skim for Now):** `selectors` is the low-level engine that event loops (including `asyncio`) use under the hood. Read this to understand *how* one thread can serve thousands of sockets without blocking; in everyday backend apps, you will usually use `asyncio` instead of calling `selectors` directly.

- **Plain-English Analogy:** Like a **receptionist watching 1,000 phone lines** on a switchboard and only picking up the lines that light up, instead of hiring 1,000 receptionists to stare at silent phones.
- **How `selectors` works:** Instead of blocking on `sock.recv()` for one client while 999 other clients wait, you register all sockets with `selectors.DefaultSelector()`. You call `sel.select()`, which asks the OS kernel (`epoll` on Linux, `kqueue` on macOS, `select` on Windows — *OS-specific mechanisms for watching many sockets at once*): *"Wake me up only when at least one of these sockets is ready to read or write."* One thread can then service thousands of connections efficiently.

### 3.13 Non-Blocking Sockets and `asyncio` Streams

- **Blocking vs. Non-Blocking Sockets:**
  - By default, `sock.recv(1024)` is **blocking**: your thread freezes until at least 1 byte arrives (or the connection closes).
  - Calling `sock.setblocking(False)` makes `recv()` return immediately. If no data is ready yet, it raises `BlockingIOError` (`EAGAIN` / `EWOULDBLOCK` — *OS/POSIX error codes meaning "no data ready right now, try again later"*). You pair non-blocking sockets with `selectors` or an event loop so you only call `recv()` when data is actually ready.
- **`asyncio` Streams (High-level async networking):**
  - Python's `asyncio` gives you clean `async`/`await` wrappers over non-blocking sockets and `selectors`:
    - **Client:** `reader, writer = await asyncio.open_connection(host, port)`
    - **Server:** `server = await asyncio.start_server(handle_client, host, port)`
  - `StreamReader` provides `await reader.read(n)`, `await reader.readline()`, and `await reader.readexactly(n)`.
  - `StreamWriter` provides `writer.write(data)`, `await writer.drain()` (which respects TCP backpressure/flow control!), and `writer.close()` / `await writer.wait_closed()`.

---

## 4. How It Works Under the Hood

When your Python server runs `server_sock.listen(128)` and `conn, addr = server_sock.accept()`, two kernel queues are working behind the scenes:

1. **SYN Queue (Incomplete Connections):** Holds clients that sent `SYN` and are waiting for the final `ACK` of the 3-way handshake.
2. **Accept Queue (Completed Connections):** Holds connections whose 3-way handshake finished and are waiting for your Python process to call `accept()`. The `backlog` argument in `listen(128)` caps how many completed connections can wait in this queue before new clients get dropped or refused.

Once `accept()` returns `conn`, every `conn.send(data)` **copies bytes into the kernel's send buffer**—it does *not* wait for the remote client to receive them! The OS kernel segments those bytes into **MSS** (*Maximum Segment Size*, the largest TCP payload per segment) chunks—typically ~1,460 bytes for an Ethernet **MTU** (*Maximum Transmission Unit*, 1,500 bytes) minus 20B IP and 20B TCP headers—attaches sequence numbers, manages timers, and responds to `ACK`s and `rwnd`/`cwnd` updates in kernel space.

Similarly, incoming segments land in the kernel's receive buffer, are reordered by sequence number, and wait there until Python calls `conn.recv(4096)`.

> **Important detail about `send()` vs `sendall()`:** `sock.send(data)` is allowed to send *fewer* bytes than you passed if the kernel send buffer is nearly full, returning the integer count actually queued. Always use `sock.sendall(data)` (or loop) in synchronous TCP code so Python ensures every byte is queued.

---

## 5. Step-by-Step Code Examples

### Example 1: Raw TCP Echo Server & Client (`socket`)

This example binds a TCP server on an OS-assigned ephemeral port (`port = 0`), sends a message from a client, and echoes it back cleanly using context managers.

```python
import socket
import threading


def run_tcp_echo_demo() -> None:
    # AF_INET = IPv4, SOCK_STREAM = TCP
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as server:
        server.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        server.bind(("127.0.0.1", 0))  # 0 asks OS for a free port
        server.listen(5)
        host, port = server.getsockname()
        print(f"TCP Server listening on {host}:{port}")

        def handle_one_client() -> None:
            conn, addr = server.accept()
            with conn:
                print(f"Accepted connection from {addr}")
                while True:
                    chunk = conn.recv(1024)
                    if not chunk:
                        # Empty bytes b"" means client closed its write side (FIN)
                        break
                    conn.sendall(b"ECHO: " + chunk)

        t = threading.Thread(target=handle_one_client, daemon=True)
        t.start()

        with socket.create_connection((host, port), timeout=5.0) as client:
            client.sendall(b"Hello TCP!")
            reply = client.recv(1024)
            print("Client received:", reply.decode("utf-8"))

        t.join(timeout=2.0)


if __name__ == "__main__":
    run_tcp_echo_demo()
```

### Example 2: UDP Ping Server & Client (`socket` with `SOCK_DGRAM`)

Notice there is no `listen()`, `accept()`, or `connect()` required—just `sendto()` and `recvfrom()`.

```python
import socket
import threading


def run_udp_demo() -> None:
    # AF_INET = IPv4, SOCK_DGRAM = UDP
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as server:
        server.bind(("127.0.0.1", 0))
        host, port = server.getsockname()
        print(f"UDP Server bound on {host}:{port}")

        def serve_one_datagram() -> None:
            data, client_addr = server.recvfrom(1024)
            print(f"UDP Server got {data!r} from {client_addr}")
            server.sendto(b"PONG: " + data, client_addr)

        t = threading.Thread(target=serve_one_datagram, daemon=True)
        t.start()

        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as client:
            client.settimeout(2.0)
            client.sendto(b"PING", (host, port))
            reply, server_addr = client.recvfrom(1024)
            print(f"Client got {reply!r} from {server_addr}")

        t.join(timeout=2.0)


if __name__ == "__main__":
    run_udp_demo()
```

### Example 3: Threaded Server with `socketserver`

`socketserver.ThreadingTCPServer` handles the accept loop and spawns a thread per client automatically.

```python
import socket
import socketserver
import threading


class UppercaseHandler(socketserver.BaseRequestHandler):
    def handle(self) -> None:
        while True:
            data = self.request.recv(1024)
            if not data:
                break
            self.request.sendall(data.upper())


def run_socketserver_demo() -> None:
    with socketserver.ThreadingTCPServer(("127.0.0.1", 0), UppercaseHandler) as srv:
        host, port = srv.server_address
        thread = threading.Thread(target=srv.serve_forever, daemon=True)
        thread.start()

        with socket.create_connection((host, port), timeout=5.0) as client:
            client.sendall(b"hello socketserver")
            print("Reply:", client.recv(1024).decode("utf-8"))

        srv.shutdown()


if __name__ == "__main__":
    run_socketserver_demo()
```

### Example 4: Single-Threaded Non-Blocking Multiplexing with `selectors`

Here, **one thread** handles both accepting new connections and reading from multiple clients using `selectors.DefaultSelector`.

```python
import selectors
import socket
import threading


def run_selectors_demo() -> None:
    sel = selectors.DefaultSelector()
    stop_event = threading.Event()

    server = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    server.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    server.bind(("127.0.0.1", 0))
    server.listen(100)
    server.setblocking(False)
    host, port = server.getsockname()

    def accept_client(sock: socket.socket) -> None:
        conn, addr = sock.accept()
        conn.setblocking(False)
        sel.register(conn, selectors.EVENT_READ, data=read_client)

    def read_client(conn: socket.socket) -> None:
        data = conn.recv(1024)
        if data:
            conn.sendall(b"MUX: " + data)
        else:
            sel.unregister(conn)
            conn.close()

    sel.register(server, selectors.EVENT_READ, data=accept_client)

    def event_loop() -> None:
        while not stop_event.is_set():
            events = sel.select(timeout=0.1)
            for key, _mask in events:
                callback = key.data     # Stores the callback function registered with the socket
                callback(key.fileobj)   # key.fileobj is the ready socket itself

    t = threading.Thread(target=event_loop, daemon=True)
    t.start()

    with socket.create_connection((host, port), timeout=5.0) as c1:
        c1.sendall(b"one")
        print(c1.recv(1024).decode("utf-8"))

    stop_event.set()
    t.join(timeout=2.0)
    sel.close()
    server.close()


if __name__ == "__main__":
    run_selectors_demo()
```

### Example 5: Modern Async TCP Server & Client with `asyncio` Streams

Notice how clean `asyncio.start_server` and `asyncio.open_connection` are compared to raw `selectors`.

```python
import asyncio


async def handle_client(
    reader: asyncio.StreamReader,
    writer: asyncio.StreamWriter,
) -> None:
    addr = writer.get_extra_info("peername")
    try:
        while True:
            line = await reader.readline()
            if not line:
                break
            writer.write(b"ASYNC: " + line)
            await writer.drain()  # Pauses if kernel send buffer is full
    finally:
        writer.close()
        await writer.wait_closed()
        print(f"Closed connection from {addr}")


async def run_asyncio_demo() -> None:
    server = await asyncio.start_server(handle_client, "127.0.0.1", 0)
    host, port = server.sockets[0].getsockname()
    print(f"Async server listening on {host}:{port}")

    async with server:
        reader, writer = await asyncio.open_connection(host, port)
        writer.write(b"hello asyncio\n")
        await writer.drain()

        response = await reader.readline()
        print("Client received:", response.decode("utf-8").strip())

        writer.close()
        await writer.wait_closed()


if __name__ == "__main__":
    asyncio.run(run_asyncio_demo())
```

---

## 6. Common Beginner Mistakes

1. **Assuming one `send()` equals one `recv()` in TCP:**
   - *Mistake:* Calling `data = conn.recv(1024)` once and expecting the entire JSON payload or HTTP body.
   - *Fix:* TCP is a byte stream. Loop until you read a delimiter (`\n`), a known `Content-Length`, or EOF (`b""`), or use `reader.readexactly(n)` / `reader.readline()` in `asyncio`.
2. **Forgetting `SO_REUSEADDR` on servers:**
   - *Mistake:* Restarting your server right after stopping it and getting `OSError: [Errno 98] Address already in use` (because the old socket is in `TIME_WAIT` state).
   - *Fix:* Set `server.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)` before `bind()`.
3. **Never setting timeouts on blocking sockets:**
   - *Mistake:* Leaving `socket.create_connection(...)` with no `timeout`, causing a worker thread to hang forever if the remote server drops packets.
   - *Fix:* Always pass `timeout=5.0` (or use `asyncio.wait_for(...)` in async code).
4. **Using `sock.send()` instead of `sock.sendall()`:**
   - *Mistake:* Sending a 5 MB payload with `sock.send(payload)` and silently sending only the first 64 KB.
   - *Fix:* Use `sock.sendall(payload)` in sync code, and `writer.write(payload); await writer.drain()` in `asyncio`.
5. **Forgetting `await writer.drain()` in `asyncio`:**
   - *Mistake:* Writing in a tight loop without `await writer.drain()`, buffering gigabytes in RAM instead of respecting TCP flow control.

---

## 7. Real-World Usage

- **Web Servers (Uvicorn, Gunicorn, Nginx):** Listen on TCP ports `80`/`443` using non-blocking sockets and OS event loops (`epoll`/`kqueue`, which `asyncio` and `uvloop` wrap) so a single worker can handle thousands of concurrent clients.
- **Databases & Caches (PostgreSQL, MySQL, Redis):** Maintain long-lived TCP connection pools so apps don't pay the 3-way handshake cost on every query.
- **DNS & Observability (CoreDNS, StatsD, OpenTelemetry):** Use UDP for tiny, high-frequency queries and metrics where occasional packet loss is preferable to blocking on TCP retransmissions.
- **HTTP/3 & Real-Time Media (WebRTC, QUIC):** Run over UDP and implement custom reliability, encryption, and congestion control in user space to avoid TCP's head-of-line blocking.

---

## 8. Quick Cheat Sheet

| Concept / Tool | One-Line Summary |
| :--- | :--- |
| **3-Way Handshake** | `SYN` -> `SYN-ACK` -> `ACK` establishes TCP state and random ISNs |
| **SEQ & ACK** | `SEQ` numbers every byte; `ACK` is cumulative (next expected byte) |
| **Retransmission** | Triggered by timeout (RTO) or 3 duplicate `ACK`s (Fast Retransmit) |
| **Flow Control** | Receiver's `rwnd` protects receiver's buffer from overflowing |
| **Congestion Control** | Sender's `cwnd` protects intermediate network routers from overload |
| **UDP** | Connectionless, 8-byte header, preserves message boundaries, no guarantees |
| **`socket`** | Low-level OS socket wrapper (`SOCK_STREAM` = TCP, `SOCK_DGRAM` = UDP) |
| **`socketserver`** | Thread/process-per-connection server helper (`ThreadingTCPServer`) |
| **`selectors`** | OS I/O multiplexing (`DefaultSelector`) for non-blocking sockets |
| **`asyncio` streams** | `start_server` & `open_connection` for clean async TCP networking |

---

## 9. Practice Exercises

1. **Line-Framed TCP Chat Echo:** Modify Example 1 so the client sends 3 separate messages (`b"one\n"`, `b"two\n"`, `b"three\n"`) in quick succession, and the server buffers incoming chunks and echoes complete `\n`-terminated lines even if two arrive in one `recv()`.
2. **UDP Timeout & Retry:** Modify Example 2 so the server randomly ignores 50% of incoming pings. Update the client to catch `socket.timeout` (`TimeoutError`) and retry up to 3 times before giving up.
3. **Async Key-Value Store:** Using `asyncio.start_server`, build a tiny TCP server that accepts `SET key value\n` and `GET key\n` commands (stored in an in-memory `dict`) and test it with two concurrent `asyncio.open_connection` clients.

---

## 10. Mastery Checkpoint

Check yourself without looking back:
- [ ] Can you draw and explain the three packets (`SYN`, `SYN-ACK`, `ACK`) of a TCP handshake and why random sequence numbers are used?
- [ ] Can you explain the difference between **flow control** (`rwnd`) and **congestion control** (`cwnd`)?
- [ ] Why does calling `conn.send(b"A")` then `conn.send(b"B")` in TCP sometimes arrive as a single `b"AB"` in `recv()`?
- [ ] When would you choose UDP over TCP, and what tradeoffs do you accept?
- [ ] Can you explain how `selectors` and `asyncio` streams avoid blocking a thread per client?

> **Next:** [Chapter 4: HTTP Protocol →](./ch04-http-protocol.md)
