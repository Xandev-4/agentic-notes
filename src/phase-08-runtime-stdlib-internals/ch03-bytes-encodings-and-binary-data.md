# Chapter 3: Bytes, Encodings and Binary Data

> **Navigation:** [← Chapter 2: File System and Paths](./ch02-file-system-and-paths.md) | [Phase 8 Home](./README.md) | [Chapter 4: Streams, I/O and Streaming Pipelines →](./ch04-streams-io-and-streaming-pipelines.md)

---

## 1. Introduction

Every file on your disk, every packet crossing the network, and every image, audio clip, or JSON payload is ultimately just a sequence of numbers from `0` to `255` — **bytes**. Python gives you high-level `str` objects for human-readable text, `int` objects for math, and `dict` objects for structured data, so it is easy to forget that computers only speak in bytes.

When you build real backend systems (like **FastAPI** services, binary protocol parsers, file upload handlers, or compressed cache pipelines), you constantly cross the border between human text (`str`) and raw machine bytes (`bytes`). Getting that boundary wrong causes `UnicodeDecodeError` crashes, silent data corruption, huge memory spikes from accidental copies, or security vulnerabilities when parsing untrusted uploads.

In this chapter, you will learn how Python 3.13 and 3.14 represent binary data, how text encodings turn characters into bytes and back, how to pack and unpack binary protocols without copying memory, how Python's `io` buffering layers work, and how to compress data using both classic modules (`zlib`, `gzip`, `bz2`, `lzma`) and Python 3.14's new built-in **Zstandard** support (`compression.zstd`, PEP 784).

---

## 2. Prerequisites

Before diving into this chapter, make sure you are comfortable with:

- Basic Python types (`str`, `int`, `list`, slicing like `data[1:4]`).
- Context managers (`with open(...) as f:`).
- Basic file reading and writing from [Chapter 2: File System and Paths](./ch02-file-system-and-paths.md).
- Hexadecimal notation (`0xFF` = `255`) at a basic level.

---

## 3. Simple Point-by-Point Explanations

### 3.1 `bytes`, `bytearray`, and `memoryview`

Think of binary data in Python like handling a printed photograph:

- **`bytes`** is a **laminated photograph** — you can look at it and copy it, but you cannot draw on it or change a single pixel. It is **immutable** (unchangeable), hashable (usable as a `dict` key), and represents a fixed sequence of integers from `0` to `255`.
- **`bytearray`** is a **whiteboard** — you can erase, overwrite, append, or modify bytes in place without creating a whole new object. It is **mutable**, so it cannot be a `dict` key.
- **`memoryview`** is a **magnifying glass / window frame** held over an existing `bytes`, `bytearray`, or binary buffer. Moving the window or zooming into a slice does **not** photocopy the underlying data — it lets you inspect (and if backed by `bytearray`, modify) the exact same memory with **zero copying**.

```python
raw = b"Hello"              # immutable bytes (each item is an int 0..255)
buf = bytearray(b"Hello")   # mutable bytearray
buf[0] = 74                 # 74 is ASCII 'J' -> bytearray(b"Jello")

view = memoryview(buf)      # zero-copy window onto buf
sub_view = view[1:4]        # still zero-copy: views b"ell"
print(bytes(sub_view))      # b'ell'
```

### 3.2 Encodings: UTF-8, ASCII, Latin-1, and `errors=` Handlers

A computer cannot store the letter `"A"` or the emoji `"🚀"` directly — it can only store numbers. An **encoding** is the agreed-upon codebook (dictionary) that maps characters (`str`) to bytes (`bytes`) and back:

- **ASCII**: The original 1960s codebook. Uses 7 bits (values `0`–`127`) for English letters, digits, and basic punctuation. Any character outside `0`–`127` fails in ASCII.
- **Latin-1 (`iso-8859-1`)**: Uses all 8 bits (`0`–`255`) in a single byte per character. Every byte `0x00`–`0xFF` maps 1-to-1 to Unicode **code points** (Unicode's unique integer ID for a character, written `U+XXXX`) `U+0000`–`U+00FF`. It never raises `UnicodeDecodeError` when decoding arbitrary bytes, which makes it handy for legacy protocols — **but** it cannot represent characters above `255` (like `"€"` or `"🚀"`).
- **UTF-8**: The universal web and Python default. Variable-length: ASCII characters take **1 byte**, European accented characters take **2 bytes**, most other scripts take **3 bytes**, and emojis take **4 bytes**. Every valid Unicode character can be encoded in UTF-8.

When encoding (`str.encode`) or decoding (`bytes.decode`) hits an invalid byte or unencodable character, the `errors=` parameter controls what happens:

- `errors="strict"` (default): Raises `UnicodeDecodeError` or `UnicodeEncodeError`.
- `errors="ignore"`: Drops the problematic byte/character silently (dangerous for security/data integrity, use rarely).
- `errors="replace"`: Substitutes the Unicode replacement character `` (`U+FFFD`) on decode, or `?` on encode.
- `errors="backslashreplace"`: Replaces bad bytes with `\xNN` escape sequences (great for logging raw untrusted input safely!).
- `errors="surrogateescape"`: Preserves undecodable bytes as special surrogate characters so they can round-trip back to the exact original bytes later (used internally by Python for OS filenames).

```python
text = "Café 🚀"
utf8_bytes = text.encode("utf-8")
print(utf8_bytes)  # b'Caf\xc3\xa9 \xf0\x9f\x9a\x80'

bad_bytes = b"hello \xff world"
print(bad_bytes.decode("utf-8", errors="replace"))           # 'hello  world'
print(bad_bytes.decode("utf-8", errors="backslashreplace"))  # 'hello \\xff world'
```

### 3.3 `struct` and Binary Protocols

Text formats like JSON are easy to read, but sending `{"x": 42, "y": 100}` as text takes 19 bytes. Binary protocols (like TCP headers, PNG files, or game packets) pack numbers directly into fixed-size byte slots.

The `struct` module is a **cookie cutter** for raw bytes: you give it a format string describing the layout (for example, `>HH` for two big-endian 2-byte unsigned integers), and it packs Python values into `bytes` or unpacks `bytes` back into Python tuples.

Common format characters:
- `B` / `b`: unsigned / signed 1-byte integer (`0..255` / `-128..127`)
- `H` / `h`: unsigned / signed 2-byte integer
- `I` / `i`: unsigned / signed 4-byte integer
- `Q` / `q`: unsigned / signed 8-byte integer
- `f` / `d`: 4-byte float / 8-byte double
- `s`: fixed-length byte string (e.g., `4s` for 4 bytes)

```python
import struct

# Pack: network byte order (>), 1-byte version (B), 2-byte length (H), 4-byte magic (4s)
packet = struct.pack(">BH4s", 1, 256, b"DATA")
print(packet)  # b'\x01\x01\x00DATA'

version, length, tag = struct.unpack(">BH4s", packet)
print(version, length, tag)  # 1 256 b'DATA'
```

### 3.4 Endianness

Suppose you want to write the 2-byte number `0x1234` (`4660` in decimal) into memory. Which byte goes first? It is just like writing dates as `YYYY-MM-DD` (largest unit first) vs. `DD-MM-YYYY` (smallest unit first):

- **Big-endian (`>`)**: Most significant byte first (`0x12`, then `0x34`). Like reading English numbers left-to-right ("one thousand two hundred..."). Network protocols (TCP/IP, HTTP/2) use big-endian, so `struct` also offers `!` as an alias for `>` ("network byte order").
- **Little-endian (`<`)**: Least significant byte first (`0x34`, then `0x12`). Almost all modern CPUs (x86-64, ARM64) store numbers in little-endian internally.
- **Native (`@` or `=`)**: Matches your current CPU's byte order (`@` also adds C struct alignment padding; `=` uses standard sizes with no padding).

Always specify `<` or `>` explicitly when reading/writing files or network packets so your code behaves identically on every CPU!

### 3.5 `int.to_bytes` and `int.from_bytes`

When you only need to convert a single integer (even a huge 128-bit or 256-bit cryptographic integer that `struct` cannot handle), `int` has built-in methods:

```python
num = 0x1234
raw = num.to_bytes(2, byteorder="big")   # b'\x124' (0x34 is ASCII '4')
restored = int.from_bytes(raw, byteorder="big")
print(raw.hex(), restored)  # 1234 4660

# Signed integers work too:
neg = (-5).to_bytes(2, byteorder="big", signed=True)
print(int.from_bytes(neg, byteorder="big", signed=True))  # -5
```

In Python 3.11+, `byteorder` defaults to `"big"` and `length` defaults to `1` in `to_bytes()`, though passing both explicitly makes your intent unmistakable.

### 3.6 `io.BytesIO` and the Buffering Layers (`RawIOBase`, `BufferedIOBase`, `TextIOWrapper`)

Think of Python's `io` stack like a **three-story restaurant kitchen**:

1. **Raw I/O (`RawIOBase`, e.g., `io.FileIO`)**: The loading dock. Every `.read(1)` or `.write(b"x")` talks directly to the operating system kernel via a system call. Making a system call for 1 byte at a time is painfully slow.
2. **Buffered I/O (`BufferedIOBase`, e.g., `BufferedReader`, `BufferedWriter`, `BufferedRandom`)**: The prep counter. It reads/writes large chunks (typically **8 KiB**, `io.DEFAULT_BUFFER_SIZE`) from the OS in one trip, and hands you small slices from memory.
3. **Text I/O (`TextIOWrapper`)**: The translator at the pass. It sits on top of a `BufferedIOBase` stream, decodes bytes into `str` using an encoding (like UTF-8), and normalizes newlines (`\r\n` ↔ `\n`).

And **`io.BytesIO`** is a **fake file in RAM**! It implements `BufferedIOBase` using an in-memory `bytearray`-like buffer instead of a disk file. This is super useful when an API expects a file-like object (with `.read()`, `.write()`, `.seek()`), such as building a ZIP archive in memory before returning it from a FastAPI endpoint.

```mermaid
flowchart TB
    App["Your Python Code (str or bytes)"]
    Text["TextIOWrapper (Encoding + Newline Translation)"]
    Buf["BufferedIOBase (8 KiB In-Memory Buffer)"]
    Raw["RawIOBase / FileIO (OS Syscalls: read/write)"]
    OS["OS Kernel / Disk / Pipe"]

    App -->|"open(..., 'r')"| Text
    Text -->|"Bytes"| Buf
    App -->|"open(..., 'rb')"| Buf
    Buf -->|"Large Chunks"| Raw
    Raw -->|"Syscalls"| OS
```

### 3.7 `base64` and `binascii`

Some channels (JSON payloads, email bodies, URLs, environment variables) only allow safe ASCII text characters — raw binary bytes like `0x00` or `0xFF` would break them.

- **`base64`**: Encodes arbitrary binary bytes into 64 safe ASCII characters (`A-Z`, `a-z`, `0-9`, `+`, `/`, plus `=` padding). Note that Base64 increases data size by about **33%** (every 3 bytes become 4 ASCII characters). Use `base64.urlsafe_b64encode()` when putting tokens in URLs (replaces `+` and `/` with `-` and `_`).
- **`binascii`**: Low-level fast C conversions between binary and ASCII representations, such as `binascii.hexlify()` (or the simpler `bytes.hex()` / `bytes.fromhex()`) and `binascii.crc32()`.

```python
import base64

secret = b"\x00\xff\x10\x20"
b64 = base64.b64encode(secret)
print(b64)                           # b'AP8QIA=='
print(base64.b64decode(b64))         # b'\x00\xff\x10 '  (0x20 is ASCII space ' ')
print(secret.hex())                  # '00ff1020'
print(bytes.fromhex("00ff1020"))     # b'\x00\xff\x10 '  (0x20 is ASCII space ' ')
```

### 3.8 Compression: `zlib`, `gzip`, `bz2`, `lzma`, and Zstandard (`compression.zstd` in Python 3.14)

Compression shrinks repetitive byte patterns so files take less disk space and less network bandwidth. Python's standard library provides several algorithms with different speed-vs-size trade-offs:

| Module | Algorithm | Speed | Compression Ratio | Common Use Case |
| :--- | :--- | :--- | :--- | :--- |
| `zlib` | DEFLATE (raw/zlib header) | Fast | Good | HTTP payloads, PNG chunks, custom protocols |
| `gzip` | DEFLATE + `.gz` file header | Fast | Good | `.gz` log files, HTTP `Content-Encoding: gzip` |
| `bz2` | Burrows-Wheeler | Slower | Better than gzip | `.bz2` archives |
| `lzma` | LZMA2 (`.xz`) | Slowest (esp. compress) | Best of classic four | Software distribution archives (`.tar.xz`) |
| `compression.zstd` *(Python 3.14, PEP 784)* | **Zstandard (Zstd)** | **Very fast** (faster than zlib) | **Better than gzip** (approaching lzma) | Modern APIs, databases, backups, HTTP `zstd` |

> **Python 3.14 Note (PEP 784):** Historically, developers had to install third-party packages like `zstandard` or `pyzstd` from PyPI. Starting in **Python 3.14**, Zstandard is built straight into the standard library under the new `compression` namespace (`import compression.zstd` or `from compression import zstd`), alongside re-exports `compression.zlib`, `compression.gzip`, `compression.bz2`, and `compression.lzma`.

```python
import gzip
import zlib

payload = b"fastapi-log-entry " * 100
compressed = zlib.compress(payload)
print(f"Original: {len(payload)} bytes -> zlib: {len(compressed)} bytes")
assert zlib.decompress(compressed) == payload

gz_data = gzip.compress(payload)
assert gzip.decompress(gz_data) == payload
```

And in **Python 3.14+** (PEP 784):

```python
# Python 3.14+ only:
# from compression import zstd
# compressed = zstd.compress(payload, level=3)
# original = zstd.decompress(compressed)
```

### 3.9 Zero-Copy Slicing with `memoryview`

When you slice a `bytes` or `bytearray` object like `chunk = data[1000:100000]`, Python **allocates new memory and copies 99,000 bytes**. If you do this inside a loop over a 500 MB file or high-throughput network stream, your CPU and memory allocator spend most of their time copying bytes!

`memoryview` solves this with **zero-copy slicing**:

```mermaid
flowchart LR
    subgraph Memory["Underlying Buffer (bytearray / bytes)"]
        B0["0..999 (Header)"]
        B1["1000..4999 (Payload)"]
        B2["5000..9999 (Footer)"]
    end

    MV["memoryview(buf)"] -->|"Points directly to"| Memory
    Slice["mv[1000:5000] (Zero-Copy View)"] -->|"Points directly to"| B1
```

Because `mv[1000:5000]` simply creates a tiny metadata wrapper pointing to offset `1000` in the existing buffer, slicing takes **nanoseconds** and **0 extra payload bytes**, regardless of whether the slice is 10 bytes or 100 megabytes.

### 3.10 The Buffer Protocol

Why does `memoryview` work not only on `bytes` and `bytearray`, but also on `array.array`, `mmap.mmap`, `io.BytesIO.getbuffer()`, NumPy arrays, and Pillow images?

Because all of those types implement CPython's **Buffer Protocol** — a C-level contract (`PyBufferProcs`) that lets an object expose its raw contiguous memory pointer, length, and item format directly to other objects without converting to Python `bytes` first.

> **Deep Dive (Optional / Skim for Now): The Buffer Protocol & `ctypes` Structures**
>
> At the C level, an object supporting the buffer protocol fills out a `Py_buffer` struct containing `buf` (the raw `void *` pointer—an untyped C memory address), `len` (total bytes), `readonly` (whether mutation is allowed), and `format` (a `struct`-style format code like `"B"` or `"d"`). When you call `mv.cast("i")` on a `memoryview`, you are reinterpreting the exact same raw memory pointer as C 32-bit integers without copying a single byte.
>
> Similarly, Python's **`ctypes`** module lets you define C-compatible structs (`class Header(ctypes.Structure): _fields_ = [...]`) that map directly onto raw bytes in memory (e.g., via `Header.from_buffer(bytearray_or_mmap)`). You will rarely write `ctypes` in everyday FastAPI code, because `struct` and `memoryview` are safer and more Pythonic, **but** knowing `ctypes.Structure` exists is invaluable when interfacing with `.so`/`.dll` C libraries or inspecting OS kernel structs. Always remember: `ctypes` does not protect you from C memory layout **alignment padding** (unused gap bytes inserted by the C compiler so fields line up on 4- or 8-byte CPU boundaries; `_pack_ = 1` disables padding) or out-of-bounds pointers.

### 3.11 Parsing Binary File Formats

Real binary files (like PNG images, ZIP headers, or custom telemetry logs) almost always follow a **Magic Bytes + Header + Length-Prefixed Records** pattern:

1. **Magic bytes**: A fixed signature at byte `0` (e.g., PNG starts with `b"\x89PNG\r\n\x1a\n"`) to verify the file type immediately.
2. **Fixed header**: Metadata like format version, flags, and record count, unpacked with `struct`.
3. **Records / Chunks**: Often `[length][type][payload][crc32]` so a parser can jump over unknown chunks or verify integrity (where **CRC32** is a fast 4-byte checksum for detecting accidental corruption, not cryptographic security).

### 3.12 Security: Untrusted Binary Input

Never trust sizes, offsets, or counts read from an untrusted binary file or network packet:

- **Decompression bombs ("zip bombs")**: A 42 KB `.gz` or `.zlib` file can decompress into 10+ GB of zeros and crash your server with Out-Of-Memory (OOM). Always decompress in bounded chunks (`decompressobj().decompress(chunk, max_length=...)`) and track total output bytes.
- **Length-field OOM / integer overflow**: If an untrusted header claims `payload_length = 4_000_000_000`, never blindly call `stream.read(payload_length)`. Enforce a strict maximum allowed size first.
- **Truncated / malformed `struct` data**: Always check `len(data) >= struct.calcsize(fmt)` or catch `struct.error` and return a clean `400 Bad Request` rather than crashing.
- **Never use `pickle`** on untrusted bytes: `pickle.loads()` executes arbitrary Python code during deserialization.

---

## 4. How It Works Under the Hood

1. **`bytes` vs `bytearray` in CPython**:
   - `bytes` (`PyBytesObject`) allocates a single contiguous C memory block storing the Python object header, length, cached hash, and the raw bytes inline (`ob_sval[]`). Because it is immutable, CPython can safely cache its hash and intern empty/1-byte `bytes` objects.
   - `bytearray` (`PyByteArrayObject`) stores a pointer to a separate resizable heap buffer (`ob_bytes`), allowing `O(1)` amortized `.append()` and in-place slice assignment.
   - While a `memoryview` is exported on a `bytearray`, CPython **locks** resizing of that `bytearray` (`BufferError: Existing exports of data: object cannot be re-sized`) until you call `mv.release()` or the `memoryview` is garbage-collected. That prevents **dangling pointers** (pointers left referencing freed or reallocated memory)!

2. **UTF-8 in Python 3 `str`**:
   - Python 3's `str` (`PyUnicodeObject`, PEP 393) does **not** store UTF-8 internally — it stores fixed-width 1-byte (Latin-1), 2-byte (UCS-2), or 4-byte (UCS-4) code points depending on the largest character in the string, so `s[i]` indexing is always `O(1)`. Calling `.encode("utf-8")` converts that internal array to a UTF-8 `bytes` object.

3. **Zero-copy `io.BytesIO.getbuffer()`**:
   - `buf.getvalue()` returns a **new `bytes` copy** of the `BytesIO` contents.
   - `buf.getbuffer()` returns a **`memoryview`** directly onto the internal buffer with **zero copy** (remember to release it before writing more data that might resize the buffer).

---

## 5. Step-by-Step Code Examples

### Example 1: Zero-Copy Binary Protocol Parser with `struct` and `memoryview`

Let's build and parse a custom binary message format:
- Magic: `b"PY"` (2 bytes)
- Version: `uint8` (`B`, 1 byte)
- Payload length: `uint32` big-endian (`>I`, 4 bytes)
- Payload: UTF-8 bytes
- Checksum: `uint32` CRC32 big-endian (`>I`, 4 bytes)

```python
import struct
import zlib

HEADER_FMT = ">2sBI"
HEADER_SIZE = struct.calcsize(HEADER_FMT)
CRC_FMT = ">I"
CRC_SIZE = struct.calcsize(CRC_FMT)
MAX_PAYLOAD_BYTES = 1_048_576  # 1 MiB safety cap


def encode_frame(version: int, payload: bytes) -> bytes:
    """Pack a binary frame with magic bytes, length prefix, and CRC32."""
    header = struct.pack(HEADER_FMT, b"PY", version, len(payload))
    crc = zlib.crc32(header + payload) & 0xFFFFFFFF
    return header + payload + struct.pack(CRC_FMT, crc)


def decode_frame(raw: bytes | bytearray | memoryview) -> tuple[int, memoryview]:
    """Validate and parse a binary frame using zero-copy memoryview slicing."""
    view = memoryview(raw)
    if len(view) < HEADER_SIZE + CRC_SIZE:
        raise ValueError("Frame too short")

    magic, version, payload_len = struct.unpack_from(HEADER_FMT, view, 0)
    if magic != b"PY":
        raise ValueError(f"Invalid magic bytes: {magic!r}")
    if payload_len > MAX_PAYLOAD_BYTES:
        raise ValueError(f"Payload too large: {payload_len} bytes")

    expected_total = HEADER_SIZE + payload_len + CRC_SIZE
    if len(view) != expected_total:
        raise ValueError(f"Expected {expected_total} bytes, got {len(view)}")

    payload_view = view[HEADER_SIZE : HEADER_SIZE + payload_len]
    (expected_crc,) = struct.unpack_from(CRC_FMT, view, HEADER_SIZE + payload_len)
    actual_crc = zlib.crc32(view[: HEADER_SIZE + payload_len]) & 0xFFFFFFFF
    if actual_crc != expected_crc:
        raise ValueError("CRC32 mismatch: data corrupted")

    return version, payload_view


frame = encode_frame(1, b'{"event": "login"}')
ver, payload_mv = decode_frame(frame)
print("Version:", ver)
print("Payload:", bytes(payload_mv).decode("utf-8"))
```

Notice `struct.unpack_from(HEADER_FMT, view, 0)` and `zlib.crc32(view[...])` — both accept `memoryview` directly without copying a single byte of the payload!

### Example 2: Safe Bounded Decompression (Preventing Zip Bombs)

Never call `zlib.decompress(untrusted)` without a limit. Use `zlib.decompressobj()` with `max_length`:

```python
import zlib


def safe_zlib_decompress(compressed: bytes, max_output_bytes: int = 1_048_576) -> bytes:
    """Decompress zlib data while enforcing a strict maximum output size."""
    decompressor = zlib.decompressobj()
    output = decompressor.decompress(compressed, max_length=max_output_bytes)
    if decompressor.unconsumed_tail:
        raise ValueError(f"Decompressed output exceeds {max_output_bytes} bytes")
    output += decompressor.flush()
    if len(output) > max_output_bytes:
        raise ValueError(f"Decompressed output exceeds {max_output_bytes} bytes")
    return output


bomb_like = zlib.compress(b"A" * 5_000_000)
try:
    safe_zlib_decompress(bomb_like, max_output_bytes=100_000)
except ValueError as exc:
    print("Blocked decompression bomb:", exc)
```

### Example 3: Exploring `io` Buffering Layers and `BytesIO`

```python
import io

# In-memory binary stream
mem_stream = io.BytesIO()
mem_stream.write(b"Line 1\nLine 2\n")
mem_stream.seek(0)

# Wrap binary stream in TextIOWrapper to read decoded text
text_stream = io.TextIOWrapper(mem_stream, encoding="utf-8", newline="\n")
for line in text_stream:
    print("Read line:", repr(line))

# Detach TextIOWrapper so closing it doesn't close mem_stream
raw_back = text_stream.detach()
print("Still open?", not raw_back.closed)
raw_back.close()
```

### Example 4: `ctypes.Structure` Awareness (Optional / Skim for Now)

```python
import ctypes


class PacketHeader(ctypes.BigEndianStructure):
    _pack_ = 1
    _fields_ = [
        ("magic", ctypes.c_char * 2),
        ("version", ctypes.c_uint8),
        ("length", ctypes.c_uint32),
    ]


raw = bytearray(b"PY\x02\x00\x00\x00\x10")
hdr = PacketHeader.from_buffer(raw)
print(hdr.magic, hdr.version, hdr.length)  # b'PY' 2 16
```

---

## 6. Common Beginner Mistakes

1. **Mixing `str` and `bytes`**: Writing `b"hello" + " world"` raises `TypeError`. Always decode `bytes` to `str` at the input boundary and encode `str` to `bytes` at the output boundary.
2. **Assuming `len(text) == len(text.encode("utf-8"))`**: `"🚀"` has `len("🚀") == 1`, but `len("🚀".encode("utf-8")) == 4`. Never slice UTF-8 `bytes` at an arbitrary byte index and expect valid UTF-8 — you might split a multi-byte character in half.
3. **Forgetting endianness in `struct`**: Using `struct.pack("I", 42)` without `<` or `>` uses your machine's native endianness and C padding. Always write `>I` or `<I` for protocols and files.
4. **Resizing a `bytearray` while a `memoryview` is active**: Calling `buf.append(1)` while `mv = memoryview(buf)` is still alive raises `BufferError`. Call `mv.release()` (or use `with memoryview(buf) as mv:`) first.
5. **Using `errors="ignore"` blindly**: Silently dropping bad bytes can corrupt identifiers or hide encoding bugs. Prefer `errors="strict"` for validation or `errors="backslashreplace"` for logging.

---

## 7. Real-World Usage

- **FastAPI / Starlette / Uvicorn**: HTTP bodies arrive over TCP sockets as raw `bytes`. Uvicorn parses HTTP headers (ASCII/Latin-1), passes body chunks as `bytes` to Starlette's `Request.stream()`, and encodes JSON responses via `orjson.dumps()` (which returns `bytes` directly, skipping an extra encode step!).
- **Compression Middleware**: `GZipMiddleware` in Starlette/FastAPI compresses responses using `gzip` / `zlib`, and modern reverse proxies (Nginx, Caddy, Cloudflare) increasingly negotiate **Zstandard (`zstd`)** — which Python 3.14 now supports natively via `compression.zstd`.
- **Signed Tokens & Webhooks**: JWTs and webhook signatures use `base64.urlsafe_b64encode` and `hmac` over raw UTF-8 `bytes`.

---

## 8. Quick Cheat Sheet

| Task | Tool / Idiom |
| :--- | :--- |
| Text ↔ Bytes | `s.encode("utf-8")` / `b.decode("utf-8", errors="replace")` |
| Immutable vs Mutable bytes | `bytes` (immutable) vs `bytearray` (mutable) |
| Zero-copy slice | `mv = memoryview(buf); sub = mv[10:20]` |
| Binary struct pack/unpack | `struct.pack(">BH", 1, 500)` / `struct.unpack_from(">BH", mv, 0)` |
| Single int ↔ bytes | `n.to_bytes(4, "big")` / `int.from_bytes(b, "big")` |
| In-memory binary file | `io.BytesIO()` |
| Hex & Base64 | `b.hex()` / `bytes.fromhex(s)` / `base64.urlsafe_b64encode(b)` |
| Compression | `zlib`, `gzip`, `bz2`, `lzma`, Python 3.14 `compression.zstd` |

---

## 9. Practice Exercises

1. **PNG Signature Checker**: Write a function `is_png(path: Path) -> bool` that opens a file in `"rb"` mode, reads only the first 8 bytes, and checks whether they match `b"\x89PNG\r\n\x1a\n"`.
2. **Endianness Converter**: Take a 4-byte little-endian unsigned integer `b"\x01\x02\x03\x04"`, unpack it with `struct.unpack("<I", ...)`, and repack it as big-endian `">I"`. Verify the hex output is `"04030201"`.
3. **Zero-Copy Frame Scanner**: Modify `decode_frame()` from Example 1 to accept a `bytearray` containing 3 concatenated frames in a single buffer, and parse all 3 frames using `memoryview` offsets without slicing/copying `bytes`.
4. **Compression Benchmark**: Generate a 1 MB repetitive JSON-like `bytes` payload and compare compressed size and round-trip speed across `zlib`, `gzip`, `bz2`, and `lzma` (and `compression.zstd` if you are running Python 3.14+).

---

## 10. Mastery Checkpoint

Before moving on, make sure you can answer:

- Why does `memoryview(b"abc" * 1_000_000)[100:500]` use almost no extra RAM?
- What is the difference between `RawIOBase`, `BufferedIOBase`, and `TextIOWrapper`?
- Why should you always specify `<` or `>` in `struct` format strings?
- How do you prevent a decompression bomb when accepting compressed uploads from users?
- What does Python 3.14 PEP 784 add to the standard library?

---

> **Next:** [Chapter 4: Streams, I/O and Streaming Pipelines →](./ch04-streams-io-and-streaming-pipelines.md)
