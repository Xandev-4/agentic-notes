# Chapter 2: File System and Paths

> **Navigation:** [← Chapter 1: Python Runtime Architecture](./ch01-python-runtime-architecture.md) | [Phase 8 Home](./README.md) | [Chapter 3: Bytes, Encodings and Binary Data →](./ch03-bytes-encodings-and-binary-data.md)

---

## 1. Introduction

Every backend service eventually touches the disk: reading configuration files, saving uploaded user avatars, writing rotating logs, streaming multi-gigabyte exports, or watching source files during local development.

On the surface, `open("data.txt")` looks effortless. In real-world backends, however, naive file code causes subtle production bugs:
- **Corrupted JSON/config files** when a server crashes mid-write.
- **Unicode crashes (`UnicodeDecodeError`)** on Windows because `open()` defaulted to `cp1252` instead of `utf-8`.
- **Out-of-memory (OOM) kills** when a handler calls `.read()` on a 4 GB file.
- **Blocked `asyncio` event loops** in FastAPI when synchronous disk reads stall hundreds of concurrent requests.
- **Broken paths** when code glues strings with `"\\"` or `"/"` instead of using `pathlib.Path`.

By the end of this chapter, you will clearly understand:
- **How `open()` works** (modes, `encoding="utf-8"`, and `newline=`).
- **Modern path handling** with `pathlib.Path` vs. `os`, `os.path`, `shutil`, `glob`, `fnmatch`, and `os.scandir`.
- **Reading, writing, and chunked streaming** for small and huge files (iteration and `mmap`).
- **OS-level file primitives:** file descriptors, `os.open`, `stat` metadata, permissions, and `umask`.
- **Safe writes & temp storage:** `tempfile` and **atomic writes** with `os.replace()`.
- **Directory walking** (`os.walk`, `Path.rglob`), **file watching** (`watchfiles` in Uvicorn `--reload`, `watchdog`), **file locking**, **`aiofiles`** (and why `asyncio` file I/O uses threads), and **cross-platform pitfalls**.

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **Context managers (`with` statements) and exception handling** (Phase 1 & Phase 2).
- **Basic `asyncio` concepts (`async def`, `await`, event loop vs. thread pool)** (Phase 4).
- All core examples use Python 3.13/3.14's standard library (`pathlib`, `os`, `shutil`, `glob`, `fnmatch`, `stat`, `tempfile`, `mmap`). Optional third-party libraries mentioned for FastAPI/Uvicorn workflows: `watchfiles` and `aiofiles` (`pip install watchfiles aiofiles`).

---

## 3. Simple Point-by-Point Explanations

### 3.1 `open()`, Modes, `encoding=`, and `newline=`

**Everyday Analogy: Opening a Notebook with the Right Pen and Language**
Before writing in a notebook, you decide: am I only reading it (`"r"`), starting a fresh page (`"w"`), or adding notes to the end (`"a"`)? Are we writing human text in UTF-8, or pasting raw binary stickers (`"rb"` / `"wb"`)?

**Exact Definition:**
Python's built-in `open(file, mode="r", buffering=-1, encoding=None, errors=None, newline=None)` returns a file object wrapped around an OS file handle.
- **Modes (combine access + text/binary):**
  - `"r"` (read, default; fails with `FileNotFoundError` if missing).
  - `"w"` (write; creates file or **truncates existing contents to zero bytes**).
  - `"a"` (append; creates file or writes at the end).
  - `"x"` (exclusive create; fails with `FileExistsError` if it already exists).
  - `"+"` (read + write, e.g., `"r+"`, `"w+"`).
  - `"t"` (text mode, default — decodes bytes to `str`) vs. `"b"` (binary mode — returns raw `bytes`, e.g., `"rb"`, `"wb"`).
- **`encoding=` (Text Mode Only):**
  - **Always pass `encoding="utf-8"` explicitly in text mode.** If omitted, Python uses the OS locale encoding (often `cp1252` on Windows, which crashes on emojis or non-ASCII characters). In Python 3.10+, `EncodingWarning` (`-X warn_default_encoding`) helps catch omitted encodings; `-X utf8` forces UTF-8 everywhere.
- **`newline=` (Text Mode Only):**
  - By default (`newline=None`), Python uses **universal newlines**: on read, `\r\n`, `\r`, and `\n` are all translated to `\n`; on write, `\n` is translated to `os.linesep` (`\r\n` on Windows, `\n` on Linux/macOS).
  - Pass `newline=""` when using Python's `csv` module so `csv` handles `\r\n` and embedded newlines itself without double-blank-line bugs on Windows. Pass `newline="\n"` to force Unix line endings on all OSes.

---

### 3.2 The `pathlib.Path` API

**Everyday Analogy: A Smart GPS Address Object vs. Scribbled Directions on Paper**
With raw strings (`"data/" + user_id + "/profile.json"`), you have to worry about double slashes, missing slashes, and Windows backslashes. `pathlib.Path` is a smart address object that already knows how paths work on your OS.

**Exact Definition:**
`pathlib.Path` (standard library, significantly enhanced in Python 3.12–3.14) represents filesystem paths as **immutable objects** rather than plain strings:
- **Joining paths cleanly with `/`:** `base = Path("uploads") / user_id / "avatar.png"`
- **Inspecting parts:** `.name` (`"avatar.png"`), `.stem` (`"avatar"`), `.suffix` (`".png"`), `.parent`, `.parts`, `.resolve()` (resolves symlinks and relative `..`).
- **Checking & creating:** `.exists()`, `.is_file()`, `.is_dir()`, `.mkdir(parents=True, exist_ok=True)`, `.unlink(missing_ok=True)`.
- **Quick I/O shortcuts for small files:** `.read_text(encoding="utf-8")`, `.write_text("...", encoding="utf-8")`, `.read_bytes()`, `.write_bytes(b"...")`.
- **Opening directly:** `with path.open("r", encoding="utf-8") as f:`.

---

### 3.3 `os`, `os.path`, `shutil`, `glob`, `fnmatch`, and `os.scandir`

While `pathlib.Path` is the modern default for path manipulation, Python's filesystem toolbox includes specialized standard-library modules:
- **`os`:** Low-level OS operations (`os.getcwd()`, `os.listdir()`, `os.replace()`, `os.remove()`, `os.chmod()`, `os.stat()`, `os.open()`).
- **`os.path`:** The older string-based path helper (`os.path.join()`, `os.path.dirname()`, `os.path.exists()`). Prefer `pathlib.Path` in new code, though you will still see `os.path` in older codebases.
- **`shutil` (Shell Utilities):** High-level file/tree operations that `Path` does not do alone: `shutil.copy2()` (copies file + metadata), `shutil.move()`, `shutil.rmtree()` (recursively deletes a directory tree), and `shutil.disk_usage()`.
- **`glob`:** Unix-style wildcard matching on disk (`glob.glob("logs/*.log")`, `Path("logs").glob("**/*.log")`).
- **`fnmatch`:** Pure in-memory wildcard matching against strings (`fnmatch.fnmatch("app.pyc", "*.pyc")`) without touching the disk.
- **`os.scandir()`:** High-performance directory iterator. Unlike `os.listdir()` (which returns only name strings and forces a separate `stat()` syscall per file), `os.scandir()` yields `DirEntry` objects that already cache file type (`entry.is_file()`, `entry.is_dir()`) from the OS directory listing—making it **much faster** on large directories.

---

### 3.4 Reading and Writing Files; Chunked Reads

**Everyday Analogy: Drinking from a Glass vs. Drinking from a Firehose**
A 5 KB config file fits easily in a glass (`path.read_text()`). A 5 GB video or CSV export is a firehose—if you try to swallow it all at once into RAM, your server crashes. You read it one cup (chunk) at a time.

**Exact Definition:**
- **Small files:** `Path("config.json").read_text(encoding="utf-8")` or `f.read()`.
- **Line-by-line text streaming:** `for line in f:` reads lazily using internal buffering (very memory-efficient).
- **Fixed-size chunked binary reads:** Loop with `chunk = f.read(65536)` (64 KB) until `chunk` is `b""` (or use `iter(lambda: f.read(65536), b"")`). Ideal for computing SHA-256 hashes or streaming uploads/downloads in FastAPI `StreamingResponse`.

---

### 3.5 File Descriptors and `os.open`

> **Deep Dive (Optional / Skim for Now):** You will rarely call `os.open()` directly in application code, but understanding **file descriptors** explains `OSError: [Errno 24] Too many open files` in production servers!

**Everyday Analogy: A Coat-Check Claim Ticket**
When you hand your coat to the OS kernel, the kernel puts it on a rack and hands you back a small integer ticket—say, `7`. Every time you want to read or write that file, you show ticket `7`.

**Exact Definition:**
A **file descriptor (FD)** is a non-negative integer (`int`) assigned by the OS kernel to track an open file, socket, or pipe in a process:
- Every process starts with three standard FDs: `0` (`stdin`), `1` (`stdout`), `2` (`stderr`).
- Python's built-in `open()` calls the OS (`os.open()` under the hood), obtains an integer FD (`f.fileno()`), and wraps it in a buffered `io` object.
- **`os.open(path, flags, mode=0o777)`** is the raw POSIX wrapper (e.g., `os.O_RDONLY`, `os.O_WRONLY | os.O_CREAT | os.O_EXCL`). Unlike `open()`, it returns a raw `int` FD, has **no Python buffering**, and must be closed with `os.close(fd)` (or wrapped with `os.fdopen(fd)`).
- **Resource limits:** Each process has an OS limit on open FDs (`ulimit -n`). Forgetting `with open(...)` leaks FDs until your server hits `Too many open files` and can no longer open files *or* accept network sockets!

---

### 3.6 `stat` and Metadata

**Everyday Analogy: Reading the Shipping Label Without Opening the Box**
You can check a package's weight, arrival time, and fragility label without slicing open the tape.

**Exact Definition:**
`os.stat(path)` or `Path(path).stat()` queries the OS **inode** (the filesystem's internal metadata record for a file) without reading its contents, returning an `os.stat_result`:
- `st_size`: Size in bytes.
- `st_mtime`: Last modification time (Unix timestamp in seconds; `st_mtime_ns` for nanoseconds).
- `st_ctime`: Metadata change time on Unix / creation time on Windows (`st_birthtime` on macOS/Python 3.12+ where supported).
- `st_mode`: File type + permission bits (inspect with the `stat` module, e.g., `stat.S_ISREG(st.st_mode)`, `stat.S_IMODE(st.st_mode)`).
- Use `Path.lstat()` / `os.lstat()` to inspect a **symlink itself** rather than the target it points to.

---

### 3.7 Directory Walking (`os.walk`, `Path.rglob`)

**Everyday Analogy: Exploring Every Room on Every Floor of a Building**
Instead of manually opening each door and keeping a notebook of hallways, you use a systematic floor-by-floor tour guide.

**Exact Definition:**
- **`os.walk(top)`** (and Python 3.12+'s **`Path.walk()`**): Recursively yields `(dirpath, dirnames, filenames)` tuples top-down (or bottom-up). You can mutate `dirnames[:]` in place to **prune** directories you want to skip (like `.git`, `node_modules`, or `.venv`), saving huge amounts of time.
- **`Path.rglob(pattern)`** (e.g., `Path("src").rglob("*.py")`): Clean, readable recursive generator equivalent to `glob("**/*.py")`. Best when you want simple pattern matching without pruning subdirectories.

---

### 3.8 Permissions and `umask`

**Everyday Analogy: Default Locks on Newly Built Doors**
When a builder installs a new door, the building's policy (`umask`) decides which keys are **removed** by default—for instance, "never give strangers write access."

**Exact Definition:**
On POSIX systems (Linux/macOS), file permissions use 3 octal digits for **User (owner)**, **Group**, and **Others** (`r=4`, `w=2`, `x=1`):
- `0o755` (`rwxr-xr-x`): Standard for directories and executable scripts.
- `0o644` (`rw-r--r--`): Standard for regular files.
- `0o600` (`rw-------`): Private files (API keys, SSH keys, TLS private keys).
- **`umask` (User File-Creation Mask):** A bitmask of permissions **subtracted** from `0o666` (for files) or `0o777` (for directories) whenever a process creates a new file. With a typical `umask` of `0o022`, `0o666 & ~0o022 = 0o644` (in plain English: start with `rw-rw-rw-` and remove `w` for group/others, leaving `rw-r--r--`) and `0o777 & ~0o022 = 0o755`.
- Python's `os.chmod(path, 0o600)` or `Path.chmod(0o600)` sets permissions explicitly. (Windows has a different ACL model; `chmod` only toggles the read-only flag there.)

---

### 3.9 Atomic Writes (`os.replace`, `tempfile`)

**Everyday Analogy: Replacing a Billboard Poster Overnight**
If you peel off half of a billboard and glue half of the new poster while cars are driving by, drivers see a garbled mess. Instead, you assemble the new poster on a spare board off-site, then swap the entire board in one instant click.

**Exact Definition:**
If your backend writes directly to `config.json` with `open("config.json", "w")`, `"w"` **truncates the file to 0 bytes immediately**. If power fails, the process is killed (`SIGKILL`), or another reader reads mid-write, they see an empty or half-written corrupted file!

An **atomic write** prevents this in three steps:
1. Create a temporary file **in the same directory** as the target (using `tempfile.NamedTemporaryFile(dir=target.parent, delete=False)`). *Same directory* is critical so both files live on the same filesystem/mount.
2. Write all data, `f.flush()`, and `os.fsync(f.fileno())` so bytes are physically on disk.
3. Call **`os.replace(temp_path, target_path)`**. On POSIX (and modern Windows), `os.replace()` atomically swaps the directory entry—readers see **either** the complete old file **or** the complete new file, never a half-written file. (Unlike `os.rename()`, `os.replace()` overwrites an existing target cleanly on both Linux and Windows.)

```mermaid
flowchart LR
    Target["Existing target: config.json (v1)"]
    Tmp["1. Create temp file in SAME dir (.tmp_xyz)"] -->|"2. Write v2 + flush() + os.fsync()"| Ready["Temp file complete on disk"]
    Ready -->|"3. os.replace(tmp, target)"| Swapped["Atomic Swap: config.json is now complete v2"]
    Target -.->|"Readers always see complete v1 or complete v2"| Swapped
```

---

### 3.10 Temporary Files and Directories

**Everyday Analogy: Scratch Paper That Cleans Itself Up**
Instead of inventing `"temp123.txt"` in the current folder (which collides when two requests run at once and leaves junk behind), you grab a guaranteed-unique scratch pad that shreds itself when you are done.

**Exact Definition:**
Never hardcode `/tmp/my_file.txt` (security risk + race conditions). Always use **`tempfile`**:
- `tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", delete=True)`: Creates a uniquely named file with `0o600` permissions (private to your user) and deletes it on close.
- `tempfile.TemporaryDirectory()`: Context manager creating a unique temp folder and recursively deleting it on exit—ideal for unit tests (alongside `pytest`'s `tmp_path` fixture) or extracting uploaded `.zip` archives safely.
- `tempfile.gettempdir()`: Returns the OS temp directory (`/tmp` on Linux, `%TEMP%` on Windows).

---

### 3.11 Handling Large Files (Iteration and `mmap`)

When processing files larger than available RAM (logs, datasets, ML weights):
1. **Streaming Iteration:** Iterate line-by-line (`for line in f:`) or in fixed binary chunks (`f.read(65536)`). Memory usage stays constant (a few kilobytes) regardless of whether the file is 10 MB or 100 GB.
2. **Memory-Mapped Files (`mmap`):** Think of `mmap` like reading a massive reference book in a library without photocopying the whole thing onto your desk—you open the index, and the librarian fetches only the exact page you point to. Calling `mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ)` asks the OS kernel to map the file directly into your process's **virtual address space** (the private range of memory addresses the OS gives your process, backed lazily by RAM or disk pages).
   - You can slice and search (`mm.find(b"ERROR")`) as if it were a `bytes` buffer **without loading the entire file into RAM upfront**—the OS pages chunks in and out lazily.
   - Great for fast random-access lookups or searching multi-gigabyte read-only files.

---

### 3.12 File Watching (`watchfiles`, `watchdog`)

**Everyday Analogy: Security Motion Sensors vs. Walking the Hallway Every Second**
Instead of checking every room every second ("Did anything change? Did anything change?"), modern OSes provide kernel motion sensors (`inotify` on Linux, `FSEvents` on macOS, `ReadDirectoryChangesW` on Windows) that notify your program the instant a file is saved.

**Exact Definition:**
- **`watchfiles`:** A fast, modern file-watching library written in **Rust (via PyO3)** wrapping the Rust `notify` crate.
  - **FastAPI / Uvicorn Connection:** When you run `uvicorn main:app --reload`, Uvicorn uses **`watchfiles`** to detect `.py` edits with minimal CPU usage and cleanly restart the server worker.
- **`watchdog`:** A mature pure-Python/C cross-platform file-watching library with an event-handler class API (`FileSystemEventHandler`), widely used in CLI tools and desktop automation.

---

### 3.13 File Locking Awareness

> **Deep Dive (Optional / Skim for Now):** Multiple processes writing to the same file (like a SQLite database or a shared PID/lock file) need coordination.

- **Advisory Locks (`fcntl.flock` on POSIX, `msvcrt.locking` on Windows):** Processes voluntarily check/acquire a lock before writing. Because the API differs between Linux/macOS and Windows, cross-platform libraries like **`filelock`** wrap both behind one clean context manager (`with FileLock("job.lock"):`).
- **Important Caveat:** On Linux, `flock` is *advisory*—another program that ignores locks can still write to the file. For concurrent backend state, prefer a real database (PostgreSQL / SQLite in WAL [*Write-Ahead Logging*] mode) or Redis over flat-file locking.

---

### 3.14 `aiofiles` and Why File I/O in `asyncio` Uses Threads

**Everyday Analogy: Sending a Runner to the Filing Cabinet**
Your `asyncio` event loop is an air-traffic controller handling thousands of network sockets at once—it must never leave the control tower. Disk drives and OS filesystems do not have universal, simple non-blocking readiness APIs like network sockets do. So when an async FastAPI endpoint needs to read a file, it hands the job to a **worker thread** (`aiofiles` / `anyio.to_thread.run_sync`), keeps handling other HTTP requests, and wakes up when the thread returns the data.

**Exact Definition:**
- Regular `open()` and `f.read()` are **blocking** syscalls. Calling them directly inside `async def` freezes the entire `asyncio` event loop for all concurrent users until the disk responds.
- **`aiofiles`** provides an `async with aiofiles.open(...) as f:` API (`await f.read()`, `await f.write()`). Under the hood, it offloads each blocking file operation to `loop.run_in_executor(...)` (a `ThreadPoolExecutor` thread—where blocking I/O releases the GIL!).
- **FastAPI / Starlette Note:** FastAPI's `UploadFile` (`await file.read()`) and `anyio.Path` use this exact same thread-pool bridge pattern internally.

```mermaid
sequenceDiagram
    participant Client as "HTTP Clients"
    participant Loop as "Asyncio Event Loop (Main Thread)"
    participant Pool as "ThreadPoolExecutor (Worker Thread)"
    participant Disk as "OS Kernel & Disk"

    Client->>Loop: "GET /download (Request 1)"
    Loop->>Pool: "Offload aiofiles.open() + read() to worker thread"
    Note over Loop: "Loop stays FREE! Handles Request 2, 3, 4..."
    Pool->>Disk: "Blocking read() (releases GIL)"
    Disk-->>Pool: "Returns bytes"
    Pool-->>Loop: "Wakes Future with bytes"
    Loop-->>Client: "Sends HTTP Response 1"
```

---

### 3.15 Cross-Platform Pitfalls

1. **Path separators (`/` vs. `\`):** Never hardcode `"folder\\file.txt"` or `"folder/file.txt".split("/")`. Use `pathlib.Path`.
2. **Case sensitivity:** Linux (`ext4`) is **case-sensitive** (`User.py` ≠ `user.py`); Windows (`NTFS`) and macOS (`APFS` default) are **case-insensitive** (`User.py` == `user.py`). Code that works on macOS/Windows often fails with `FileNotFoundError` in Linux Docker containers!
3. **Default encoding:** Windows Python often defaults to `cp1252`, while Linux/macOS default to `utf-8`. Always pass `encoding="utf-8"`.
4. **Line endings (`\r\n` vs. `\n`):** Windows uses `\r\n`, Unix uses `\n`. Use `newline=""` for `csv` and `newline="\n"` if generating Unix config/shell scripts.
5. **Open-file deletion/replacement:** On Linux, you can `unlink()` an open file; on Windows, deleting or replacing a file still held open by another handle raises `PermissionError`. Always close files (`with` blocks) before deleting or replacing.

---

## 4. How It Works Under the Hood

When a FastAPI endpoint saves an uploaded file safely using an atomic write:

1. **Path Resolution:** `pathlib.Path` normalizes the destination directory (e.g., `Path("uploads") / f"{file_id}.bin"`), ensuring no raw string concatenation bugs.
2. **Threadpool Offload:** Because the endpoint is `async def`, writing chunks via `aiofiles` or `anyio.to_thread.run_sync` runs the blocking `write()` syscalls on a worker thread, keeping the `asyncio` event loop responsive.
3. **Temp File + Kernel FD:** `tempfile.NamedTemporaryFile` calls `os.open()` with `O_CREAT | O_EXCL | O_RDWR` and `0o600` permissions in the **same directory**, receiving a unique integer file descriptor.
4. **Flush & Sync:** After streaming 64 KB chunks, `flush()` pushes Python's `io.BufferedWriter` buffer to the OS kernel page cache, and `os.fsync(fd)` asks the kernel to flush dirty pages to physical storage.
5. **Atomic Swap:** `os.replace(tmp_path, final_path)` issues a single kernel `rename()` syscall, atomically pointing `final_path` to the new inode.

---

## 5. Step-by-Step Code Examples

### 5.1 Modern `pathlib.Path`, `os.scandir`, and `stat` Metadata

```python
import os
import stat
from pathlib import Path


def inspect_directory(target_dir: Path) -> None:
    print(f"Scanning directory: {target_dir.resolve()}")

    # os.scandir() avoids extra stat() calls just to check is_file / is_dir
    with os.scandir(target_dir) as entries:
        for entry in entries:
            kind = "DIR " if entry.is_dir(follow_symlinks=False) else "FILE"
            info = entry.stat(follow_symlinks=False)
            perms = stat.filemode(info.st_mode)
            print(f"  [{kind}] {perms} {info.st_size:>8} bytes  {entry.name}")


if __name__ == "__main__":
    inspect_directory(Path("."))
```

### 5.2 Atomic File Write with `tempfile` and `os.replace`

```python
import json
import os
import tempfile
from pathlib import Path


def atomic_write_json(target: Path, payload: dict[str, object]) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp_path: Path | None = None

    try:
        # Create temp file in the SAME directory so os.replace() is on the same filesystem
        with tempfile.NamedTemporaryFile(
            mode="w",
            encoding="utf-8",
            dir=target.parent,
            prefix=f".{target.name}.",
            suffix=".tmp",
            delete=False,
        ) as tmp_file:
            tmp_path = Path(tmp_file.name)
            json.dump(payload, tmp_file, indent=2)
            tmp_file.write("\n")
            tmp_file.flush()
            os.fsync(tmp_file.fileno())

        os.replace(tmp_path, target)
    except Exception:
        if tmp_path is not None:
            tmp_path.unlink(missing_ok=True)
        raise


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as sandbox:
        cfg = Path(sandbox) / "settings.json"
        atomic_write_json(cfg, {"env": "production", "workers": 4})
        print("Written atomically:", cfg.read_text(encoding="utf-8").strip())
```

### 5.3 Chunked Streaming & Memory-Mapped (`mmap`) Search for Large Files

```python
import hashlib
import mmap
import tempfile
from pathlib import Path


def sha256_chunked(path: Path, chunk_size: int = 65536) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as f:
        while chunk := f.read(chunk_size):
            digest.update(chunk)
    return digest.hexdigest()


def search_with_mmap(path: Path, needle: bytes) -> int:
    with path.open("rb") as f:
        if path.stat().st_size == 0:
            return -1
        with mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ) as mm:
            return mm.find(needle)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as sandbox:
        sample = Path(sandbox) / "large.log"
        sample.write_bytes(b"INFO boot\n" * 1000 + b"ERROR disk full\n")
        print("SHA-256:", sha256_chunked(sample)[:16] + "...")
        print("Offset of ERROR:", search_with_mmap(sample, b"ERROR"))
```

### 5.4 Directory Pruning with `os.walk` and Wildcards with `fnmatch`

```python
import fnmatch
import os
from pathlib import Path


def find_python_files(root: Path, skip_dirs: set[str]) -> list[Path]:
    matches: list[Path] = []
    for dirpath, dirnames, filenames in os.walk(root):
        # Prune in-place so os.walk does not descend into ignored directories
        dirnames[:] = [d for d in dirnames if d not in skip_dirs]
        for name in filenames:
            if fnmatch.fnmatch(name, "*.py"):
                matches.append(Path(dirpath) / name)
    return matches


if __name__ == "__main__":
    found = find_python_files(Path("."), skip_dirs={".git", ".venv", "__pycache__"})
    print(f"Found {len(found)} Python files")
```

---

## 6. Common Beginner Mistakes

1. **Forgetting `encoding="utf-8"` in `open()`:**
   - **Symptom:** Code works on your Linux/macOS laptop, then crashes with `UnicodeDecodeError: 'charmap' codec can't decode byte...` on a Windows machine.
   - **Fix:** Always pass `encoding="utf-8"` to `open()`, `Path.read_text()`, and `Path.write_text()`.

2. **Writing `open(path, "w")` directly to live config/state files:**
   - **Symptom:** A crash or concurrent read leaves a 0-byte or half-written corrupted JSON file.
   - **Fix:** Write to a `tempfile.NamedTemporaryFile` in the same directory, `flush()` + `os.fsync()`, and swap with `os.replace()`.

3. **Calling blocking `open().read()` inside an `async def` FastAPI route:**
   - **Symptom:** Downloading or hashing a large file freezes all other concurrent API requests until the disk read finishes.
   - **Fix:** Use `aiofiles.open(...)` or `await anyio.to_thread.run_sync(...)` so disk I/O runs on a worker thread.

4. **Using `os.path.join()` or string `+` with user-supplied filenames (Path Traversal!):**
   - **Symptom:** A user uploads `../../etc/passwd` and `Path("uploads") / filename` escapes the `uploads` directory!
   - **Fix:** Strip directory components with `Path(user_filename).name` and verify `resolved_target.is_relative_to(base_dir.resolve())`.

---

## 7. Real-World Usage

- **Uvicorn `--reload` (`watchfiles`):** In FastAPI development, `watchfiles` uses Rust's OS-native file-watching events (`inotify` / `FSEvents` / `ReadDirectoryChangesW`) to restart Uvicorn workers instantly when you save a file.
- **FastAPI File Uploads & Downloads:** `UploadFile` streams large uploads to a `SpooledTemporaryFile` (RAM first, then disk above a threshold) via async threadpool helpers, and `StreamingResponse` yields 64 KB chunks without spiking container memory.
- **Safe Deployments & Caches:** Package managers (`pip`, `uv`) and artifact caches use `tempfile` + `os.replace()` so interrupted downloads never corrupt the local cache.

---

## 8. Quick Cheat Sheet

| Tool / Concept | Use It When... | Key Detail |
| :--- | :--- | :--- |
| **`open(..., encoding="utf-8")`** | Reading/writing text or binary files | Always specify `encoding="utf-8"` for text; `newline=""` for `csv` |
| **`pathlib.Path`** | Any path construction or inspection | Use `/` to join; `.resolve()`, `.mkdir(parents=True, exist_ok=True)` |
| **`os.scandir()`** | Listing large directories fast | Yields `DirEntry` with cached `is_file()` / `is_dir()` |
| **`shutil`** | Copying/moving/deleting trees | `copy2()`, `move()`, `rmtree()`, `disk_usage()` |
| **`os.walk()` / `Path.rglob()`** | Recursive directory traversal | `os.walk` lets you prune `dirnames[:]` in place |
| **`os.stat()` / `Path.stat()`** | File size, mtime, permissions | Use `lstat()` to inspect symlinks without following |
| **`tempfile` + `os.replace()`** | Crash-safe atomic file updates | Temp file MUST be in the **same directory** as target |
| **`mmap`** | Searching/reading huge files fast | Maps file pages lazily into virtual memory |
| **`watchfiles` / `watchdog`** | Reacting to file edits | Uvicorn `--reload` uses Rust-backed `watchfiles` |
| **`aiofiles`** | Async file I/O in `asyncio` / FastAPI | Bridges blocking disk I/O to a `ThreadPoolExecutor` |

---

## 9. Practice Exercises

1. **Safe Config Updater:** Write a function `update_counter(path: Path) -> int` that reads a JSON counter (defaulting to `0` if missing), increments it, and saves it atomically using `tempfile` + `os.replace()`.
2. **Duplicate Finder by Size + Chunked Hash:** Walk a directory with `os.scandir()` / `os.walk()`, group files by `st_size` first (fast!), and only compute `sha256_chunked()` on files that share the same size to find exact duplicates.
3. **Path Traversal Guard:** Write `safe_resolve(base_dir: Path, user_input: str) -> Path` that raises `ValueError` if `user_input` attempts to escape `base_dir` (e.g., `"../../secret.txt"` or `"/etc/passwd"`).

---

## 10. Mastery Checkpoint

Before moving on to Chapter 3, make sure you can answer **yes** to every item:

- [ ] Do I always pass `encoding="utf-8"` (and `newline=""` for `csv`) when opening text files?
- [ ] Can I use `pathlib.Path` for joining, inspecting parts, creating directories, and checking `is_relative_to()`?
- [ ] Do I know when to use `os.scandir()`, `os.walk()`, `Path.rglob()`, `fnmatch`, and `shutil`?
- [ ] Can I explain what a **file descriptor** is and why leaking FDs crashes servers?
- [ ] Can I implement an **atomic write** with `tempfile.NamedTemporaryFile` (same directory) + `os.fsync()` + `os.replace()`?
- [ ] Do I know how to process multi-gigabyte files with **chunked reads** or **`mmap`** without exhausting RAM?
- [ ] Can I explain why **`aiofiles`** uses a **thread pool** under the hood in `asyncio` and what **`watchfiles`** powers in Uvicorn?

---

> **Next:** [Chapter 3: Bytes, Encodings and Binary Data →](./ch03-bytes-encodings-and-binary-data.md)
