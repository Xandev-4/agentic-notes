# Chapter 4: Streams, I/O and Streaming Pipelines

> **Navigation:** [← Chapter 3: Bytes, Encodings and Binary Data](./ch03-bytes-encodings-and-binary-data.md) | [Phase 8 Home](./README.md) | [Chapter 5: Signals, Events and Hooks →](./ch05-signals-events-and-hooks.md)

---

## 1. Introduction

Imagine you need to process a **10 GB server log file**, download a **2 GB model checkpoint**, or export **5 million database rows** as CSV from a FastAPI endpoint. If you call `f.read()` or `response.content` or `list(rows)`, your program tries to load all gigabytes into RAM at once — and the operating system's Out-Of-Memory (OOM) killer immediately terminates your process.

**Streaming** solves this by treating data like water flowing through a pipe instead of a swimming pool you have to fill before taking a sip. You process one small chunk or one line at a time, keep memory usage flat (a few kilobytes instead of gigabytes), and start producing results immediately without waiting for the entire file or network transfer to finish.

In this chapter, you will learn how Python's file iterators, `io` layers, lazy generator pipelines, `csv` streaming, `asyncio.StreamReader`/`StreamWriter` with `drain()` backpressure, `httpx` streaming, FastAPI `UploadFile`/`StreamingResponse` previews, archive streaming (`zipfile`/`tarfile`), Unix `sys.stdin` pipes, and JSON Lines (`.jsonl`) work together.

---

## 2. Prerequisites

Before starting this chapter, you should be familiar with:

- Generators (`yield`) and iterators (`__iter__`, `__next__`).
- `async def`, `await`, and `async for` from Phase 4.
- `bytes`, `str`, and `io` buffering layers from [Chapter 3: Bytes, Encodings and Binary Data](./ch03-bytes-encodings-and-binary-data.md).

---

## 3. Simple Point-by-Point Explanations

### 3.1 Why Streaming Exists

Think of **moving bricks** vs **a bucket brigade**:

- **Batch / Load-all (`f.read()`)**: Load all 10,000 bricks onto one giant truck before moving a single brick. High memory, high latency (nothing happens until the truck is full), and if the truck is too small, it collapses (OOM crash).
- **Streaming**: Pass one brick (or one small box of 64 KB) at a time down a line of workers. Memory stays constant (`O(1)`), the first result arrives immediately, and you can process files larger than your entire RAM.

### 3.2 File Objects as Iterators

In Python, an open file object is already a **lazy line-by-line iterator**:

```python
# Memory-safe even for a 50 GB file:
with open("server.log", "r", encoding="utf-8") as f:
    for line in f:
        if "ERROR" in line:
            print(line.rstrip("\n"))
```

Never write `for line in f.readlines():` — `.readlines()` loads **every line into a Python `list` in RAM** before the loop even starts!

### 3.3 The `io` Module Layers

As we saw in Chapter 3, Python's `io` module stacks three layers so streaming is both ergonomic and fast:

- **`RawIOBase` (`io.FileIO`)**: Unbuffered OS file descriptor calls (`read`/`write`).
- **`BufferedIOBase` (`BufferedReader` / `BufferedWriter`)**: Reads/writes in 8 KiB blocks so calling `f.read(1)` or iterating lines does not make thousands of slow OS syscalls.
- **`TextIOWrapper`**: Decodes buffered bytes into `str` and splits/normalizes lines on the fly as you iterate.

For custom binary streams, `io.BufferedReader` also exposes `.peek(n)` and `.readinto(bytearray_or_memoryview)` so you can read directly into pre-allocated buffers without allocating new `bytes` objects on every chunk.

### 3.4 Generators for Streaming Pipelines

A **generator function** (`yield`) pauses after producing each item and resumes only when the next stage asks for one. You can chain generators together like Unix pipes (`cat | grep | wc`) in pure Python, keeping memory usage near zero:

```python
from collections.abc import Iterator


def read_lines(path: str) -> Iterator[str]:
    with open(path, "r", encoding="utf-8") as f:
        for line in f:
            yield line.rstrip("\n")


def filter_errors(lines: Iterator[str]) -> Iterator[str]:
    for line in lines:
        if "[ERROR]" in line:
            yield line


def extract_messages(lines: Iterator[str]) -> Iterator[str]:
    for line in lines:
        yield line.split("] ", maxsplit=1)[-1]
```

Nothing executes until you iterate over `extract_messages(filter_errors(read_lines("app.log")))`. Each line flows through all three stages one at a time.

### 3.5 Chunked Processing

Text files have lines (`\n`), but binary files (images, videos, ZIPs, encrypted blobs) do **not** have lines. For binary streams, read fixed-size chunks (commonly **64 KiB** = `65_536` bytes) in a loop using `iter(lambda: f.read(65_536), b"")` or `while chunk := f.read(65_536):`:

```python
import hashlib


def sha256_file(path: str, chunk_size: int = 65_536) -> str:
    """Hash a file of any size using constant memory."""
    digest = hashlib.sha256()
    with open(path, "rb") as f:
        while chunk := f.read(chunk_size):
            digest.update(chunk)
    return digest.hexdigest()
```

### 3.6 The `csv` Module for Large Files

Python's built-in `csv.reader` and `csv.DictReader` are **streaming iterators**! They pull one row at a time from the underlying file object instead of loading the whole CSV into memory (unlike `pandas.read_csv()` without `chunksize`). Always pass `newline=""` when opening CSV files so Python's `csv` module handles embedded newlines inside quoted fields properly:

```python
import csv


def count_high_value_orders(csv_path: str, threshold: float = 100.0) -> int:
    total = 0
    with open(csv_path, "r", encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            if float(row["amount"]) >= threshold:
                total += 1
    return total
```

### 3.7 `asyncio.StreamReader` and `StreamWriter`

When building async network servers or clients with `asyncio`, you do not call blocking `socket.recv()` / `socket.send()`. Instead, `asyncio.open_connection()` and `asyncio.start_server()` give you a pair of stream objects:

- **`asyncio.StreamReader`**: Async buffer you read from with `await reader.read(n)`, `await reader.readline()`, `await reader.readexactly(n)`, or `async for line in reader:`.
- **`asyncio.StreamWriter`**: Non-blocking write buffer. `writer.write(data)` is **synchronous** — it queues `data` into an internal buffer and returns immediately. To actually let the event loop flush that buffer to the OS socket (and wait if the network is slow), you call `await writer.drain()`.

### 3.8 Backpressure with `drain()` and Flow Control

Imagine a **fast water pump** (your server generating 1 GB/s) connected to a **narrow garden hose** (a slow mobile client downloading at 1 MB/s). If the pump never slows down, the hose bursts — your server's RAM fills up with queued, unsent `bytes` until it crashes!

**Backpressure** is the signal from the slow consumer telling the fast producer: *"Hold on, my buffer is full — pause sending until I catch up."*

In `asyncio`:
1. `writer.write(chunk)` appends `chunk` to the transport's write buffer.
2. If the buffer exceeds the **high-water mark** (default 64 KiB), `asyncio` pauses the writer's `await writer.drain()` coroutine.
3. Once the OS socket drains the buffer below the **low-water mark**, `await writer.drain()` resumes, allowing your loop to produce the next chunk!

```mermaid
flowchart LR
    Prod["Fast Producer (Generator / DB Cursor)"] -->|"chunk = next()"| Write["writer.write(chunk)"]
    Write -->|"Buffer < High-Water Mark"| DrainOK["await writer.drain() returns immediately"]
    Write -->|"Buffer >= High-Water Mark"| Pause["await writer.drain() PAUSES producer"]
    Pause -->|"OS Socket flushes below Low-Water Mark"| Resume["Producer resumes"]
    DrainOK --> Next["Next chunk"]
    Resume --> Next
```

> **Deep Dive (Optional / Skim for Now): How `drain()` Flow Control Works Internally**
>
> Under the hood, `asyncio.StreamWriter` wraps an `asyncio.Transport` and a `StreamReaderProtocol`. When you call `writer.write(data)`, the transport copies `data` into a `collections.deque` and tries `socket.send()`. If the OS kernel's TCP send buffer is full (`BlockingIOError` / `EAGAIN`, the OS error meaning "try again later, buffer is full"), the transport keeps the remainder in its Python buffer. Once `transport.get_write_buffer_size()` hits `high` (default `65536` bytes), the protocol calls `pause_writing()`, setting an internal paused flag. Calling `await writer.drain()` checks that flag: if paused, it creates an `asyncio.Future` and awaits it. When the event loop (`epoll`/`kqueue`) signals the socket is writable again and the buffer drops below `low` (`high // 4`), `resume_writing()` resolves the `Future`, waking up your producer! You can tune the watermarks with `writer.transport.set_write_buffer_limits(high=..., low=...)`.

### 3.9 Async Iteration over Streams

`asyncio.StreamReader` implements `__aiter__` and `__anext__`, which simply calls `await self.readline()` in a loop until EOF (`b""`). That means you can stream lines cleanly with `async for`:

```python
async def handle_client(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
    try:
        async for raw_line in reader:
            message = raw_line.decode("utf-8").rstrip("\r\n")
            if message == "QUIT":
                break
            writer.write(f"ECHO: {message}\n".encode("utf-8"))
            await writer.drain()
    finally:
        writer.close()
        await writer.wait_closed()
```

### 3.10 Streaming Responses with `httpx`

When calling external APIs (like downloading a large file or streaming LLM tokens via *Server-Sent Events* [SSE]), never do `response = await client.get(url)` if the body is huge — that buffers the entire response in RAM. Instead, use `client.stream(...)`:

```python
import httpx


async def download_large_file(url: str, dest_path: str) -> int:
    total_bytes = 0
    async with httpx.AsyncClient() as client:
        async with client.stream("GET", url, timeout=30.0) as response:
            response.raise_for_status()
            with open(dest_path, "wb") as out:
                async for chunk in response.aiter_bytes(chunk_size=65_536):
                    out.write(chunk)
                    total_bytes += len(chunk)
    return total_bytes
```

For text or line-by-line APIs (like SSE / NDJSON [*Newline-Delimited JSON*]), `httpx` also provides `response.aiter_text()` and `response.aiter_lines()`.

### 3.11 Streaming Uploads and Downloads (FastAPI Preview)

In real backend APIs (covered deeply in Phase 10):

- **Streaming Downloads (`StreamingResponse`)**: FastAPI's `StreamingResponse(async_generator(), media_type="text/csv")` pulls chunks lazily from your generator and writes them to the HTTP socket with backpressure — so exporting 1 million rows uses ~1 MB of RAM instead of 500 MB.
- **Streaming Uploads (`UploadFile`)**: FastAPI's `UploadFile` wraps a `SpooledTemporaryFile`. Small uploads (< 1 MB) stay in RAM; larger uploads automatically spill to a temporary file on disk, and you read them in chunks via `while chunk := await file.read(65_536):` instead of `await file.read()`.
- **Streaming Client Uploads (`httpx`)**: Pass an async generator (`async def file_chunks(): ...`) as `content=file_chunks()` to `client.post(url, content=...)` to stream an upload without loading the file into RAM.

### 3.12 `zipfile` and `tarfile` Streaming

You can read and write compressed archives without extracting the whole archive to disk:

- **`zipfile`**: `with zf.open("big_file.csv") as member:` returns a streaming file-like object (`ZipExtFile`) that decompresses on the fly as you iterate lines or read chunks.
- **`tarfile`**: Standard `tarfile.open("archive.tar.gz", "r:gz")` allows seeking, whereas **`"r|gz"`** (pipe mode) streams sequentially from a network socket or `sys.stdin` in a single pass with zero seeking!

```python
import tarfile


def list_tar_stream(fileobj) -> list[str]:
    """Stream a .tar.gz from a non-seekable pipe using 'r|gz' mode."""
    names = []
    with tarfile.open(fileobj=fileobj, mode="r|gz") as tar:
        for member in tar:
            names.append(member.name)
    return names
```

### 3.13 Error Handling in Streams

Because a stream yields data **over time**, headers (`200 OK`) are often already sent before an error happens halfway through!

- **Producer-side cleanup**: Always wrap file/network/DB resources inside the generator with `try ... finally:` (or `with` / `async with`) so if the consumer stops early (`break` or client disconnect), the generator's `GeneratorExit` / `finally` block still closes the resource.
- **Consumer-side partial failures**: Always call `response.raise_for_status()` before streaming, write downloads to a temporary file and atomically rename (`os.replace`) only after success, and handle `httpx.StreamError` / `ConnectionResetError` cleanly.

### 3.14 Reading `sys.stdin` and Pipes

Unix command-line tools compose via standard input (`sys.stdin`) and standard output (`sys.stdout`). Both are `TextIOWrapper` objects (and `sys.stdin.buffer` / `sys.stdout.buffer` give you the underlying `BufferedReader`/`BufferedWriter` for raw `bytes`).

```python
import sys


def grep_stdin(pattern: str) -> None:
    """Filter lines from piped stdin without loading all input into RAM."""
    for line in sys.stdin:
        if pattern in line:
            sys.stdout.write(line)
```

Remember: `sys.stdin` is **not seekable** when piped (`cat huge.log | python filter.py`), so you can only read it forward in a single pass.

### 3.15 JSON Lines (`.jsonl`) and Incremental JSON Parsing

Standard JSON (`[{"id": 1}, {"id": 2}, ...]`) is terrible for streaming because the entire file is one giant array — `json.load(f)` must parse the whole file into a giant `list` in RAM.

**JSON Lines (`.jsonl` / NDJSON)** solves this by putting **one complete JSON object per line**:

```python
import json
from collections.abc import Iterator


def iter_jsonl(path: str) -> Iterator[dict]:
    """Stream-parse a JSON Lines file one record at a time."""
    with open(path, "r", encoding="utf-8") as f:
        for line_num, line in enumerate(f, start=1):
            stripped = line.strip()
            if not stripped:
                continue
            try:
                yield json.loads(stripped)
            except json.JSONDecodeError as exc:
                raise ValueError(f"Invalid JSON on line {line_num}: {exc}") from exc
```

If you are forced to parse a single giant multi-gigabyte JSON array (where you do not control the format), use an incremental/streaming parser like **`ijson`** (`ijson.items(f, "item")`), which reads tokens incrementally from a file stream without building the whole tree in RAM.

---

## 4. How It Works Under the Hood

1. **Generator State Machines**: When Python calls a generator function, it does not run the body. It returns a `generator` object holding the frame's local variables and instruction pointer (`gi_frame`). Each `next(gen)` resumes execution until the next `yield`, keeping only **one record** in memory at any instant.
2. **`yield` + `finally` on Early Exit**: If a consumer breaks out of a `for item in gen:` loop early and `gen` is garbage-collected, CPython calls `gen.close()`, which injects `GeneratorExit` at the `yield` point — guaranteeing your `with open(...)` context manager exits and closes the file descriptor!
3. **`asyncio` Transport/Protocol Backpressure**: TCP itself has kernel-level flow control (the TCP receive window). When a slow client stops reading, its TCP window shrinks to 0, the server's OS send buffer fills up, `socket.send()` returns `EAGAIN`, `asyncio`'s `WriteTransport` hits `high_water_mark`, and `await writer.drain()` suspends your coroutine until the client catches up.

---

## 5. Step-by-Step Code Examples

### Example 1: End-to-End Streaming ETL Pipeline (JSONL → Filter → Chunked Gzip Output)

This pipeline reads a `.jsonl` log stream, filters `ERROR` events, and writes them directly into a `.jsonl.gz` archive using constant memory:

```python
import gzip
import json
from collections.abc import Iterator


def stream_errors(jsonl_path: str) -> Iterator[dict]:
    """Yield only ERROR records from a JSON Lines file."""
    with open(jsonl_path, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            record = json.loads(line)
            if record.get("level") == "ERROR":
                yield record


def write_compressed_jsonl(records: Iterator[dict], out_gz_path: str) -> int:
    """Stream records into a gzip-compressed JSONL file."""
    count = 0
    with gzip.open(out_gz_path, "wt", encoding="utf-8") as gz:
        for rec in records:
            gz.write(json.dumps(rec) + "\n")
            count += 1
    return count
```

### Example 2: Async TCP Streaming Server with `drain()` Backpressure

```python
import asyncio


async def stream_numbers(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
    """Stream 10,000 lines to a TCP client while respecting backpressure."""
    try:
        for i in range(10_000):
            writer.write(f"item-{i}\n".encode("utf-8"))
            # Pause if the client is reading slower than we are writing
            if i % 64 == 0:
                await writer.drain()
        await writer.drain()
    except ConnectionResetError:
        pass
    finally:
        writer.close()
        await writer.wait_closed()


async def main() -> None:
    server = await asyncio.start_server(stream_numbers, "127.0.0.1", 0)
    port = server.sockets[0].getsockname()[1]

    reader, writer = await asyncio.open_connection("127.0.0.1", port)
    received = 0
    async for _line in reader:
        received += 1
    writer.close()
    await writer.wait_closed()

    server.close()
    await server.wait_closed()
    print(f"Streamed {received} lines cleanly with backpressure.")


if __name__ == "__main__":
    asyncio.run(main())
```

### Example 3: FastAPI-Style Streaming Generator Preview

```python
from collections.abc import AsyncIterator
import asyncio


async def generate_csv_rows() -> AsyncIterator[bytes]:
    """Simulate an async streaming CSV export (usable in FastAPI StreamingResponse)."""
    yield b"id,status\n"
    for row_id in range(1, 6):
        await asyncio.sleep(0.01)  # simulates async DB cursor fetch
        yield f"{row_id},ok\n".encode("utf-8")
```

---

## 6. Common Beginner Mistakes

1. **Calling `f.readlines()` or `list(reader)` on large files**: Defeats streaming completely by loading every line into RAM. Always iterate `for line in f:` or `for row in csv.DictReader(f):`.
2. **Forgetting `await writer.drain()`**: Calling `writer.write(chunk)` in a tight loop without `await writer.drain()` buffers all chunks in RAM and can OOM-crash an async server.
3. **Forgetting `newline=""` with `csv`**: On Windows or with quoted multi-line fields, omitting `newline=""` causes extra blank rows or broken parsing.
4. **Using `json.load()` on gigabyte files**: Standard `json.load()` builds the entire object tree in RAM. Use JSON Lines (`.jsonl`) or a streaming parser (`ijson`) for huge datasets.
5. **Buffering an entire `httpx` response before streaming**: Calling `await client.get(url)` downloads the whole body into memory. Always use `async with client.stream("GET", url) as resp:`.

---

## 7. Real-World Usage

- **LLM Token Streaming (ChatGPT / Gemini APIs)**: AI APIs stream responses token-by-token over HTTP Server-Sent Events (SSE) using `httpx.stream()` + `aiter_lines()`, and FastAPI backends forward those tokens via `StreamingResponse`.
- **ETL & Log Pipelines**: Log shippers and data pipelines read compressed `.jsonl.gz` or `.tar.gz` archives line-by-line, transform records with generators, and stream batches into databases.
- **Large File Exports / Imports**: SaaS backends stream CSV/ZIP exports directly to the browser without creating huge temporary files on disk or spiking container memory.

---

## 8. Quick Cheat Sheet

| Task | Idiom |
| :--- | :--- |
| Lazy text file reading | `for line in f:` |
| Binary chunked reading | `while chunk := f.read(65_536):` |
| Streaming CSV | `with open(p, newline="") as f: for row in csv.DictReader(f):` |
| Async TCP backpressure | `writer.write(data); await writer.drain()` |
| Async HTTP streaming | `async with client.stream("GET", url) as r: async for c in r.aiter_bytes():` |
| Streaming tar pipe | `tarfile.open(fileobj=stream, mode="r|gz")` |
| Unix pipe stdin/stdout | `for line in sys.stdin: sys.stdout.write(...)` |
| Streaming JSON | One JSON object per line (`.jsonl`) + `json.loads(line)` |

---

## 9. Practice Exercises

1. **Log Filter Pipeline**: Write a generator pipeline (`read_lines` → `parse_jsonl` → `filter_status_500`) that reads a 10,000-line `.jsonl` file and counts 500 errors without storing a list of records.
2. **Streaming File Copier**: Write a function `copy_with_progress(src: str, dst: str, chunk_size: int = 65_536)` that copies a binary file in chunks and prints percentage progress using `os.path.getsize(src)`.
3. **Stdin Word Counter**: Write a CLI script that reads from `sys.stdin` line-by-line and prints total lines and total words to `sys.stdout`. Test it with `cat somefile.txt | python wc_stream.py`.
4. **Zip Member Line Counter**: Create a `.zip` file containing a multi-line text file, open it with `zipfile.ZipFile`, and count lines inside the zipped member using `zf.open(name)` without extracting it to disk.

---

## 10. Mastery Checkpoint

Before moving on, make sure you can answer:

- Why does `for line in open(path):` use `O(1)` memory while `for line in open(path).readlines():` uses `O(N)` memory?
- What problem does `await writer.drain()` solve in `asyncio`?
- Why is JSON Lines (`.jsonl`) preferred over a single JSON array for large streaming datasets?
- What is the difference between `tarfile.open(..., "r:gz")` and `tarfile.open(..., "r|gz")`?
- How do `httpx.AsyncClient.stream()` and FastAPI `StreamingResponse` / `UploadFile` keep server memory flat?

---

> **Next:** [Chapter 5: Signals, Events and Hooks →](./ch05-signals-events-and-hooks.md)
