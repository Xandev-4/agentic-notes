# Chapter 7: Process and OS Interaction

> **Navigation:** [← Chapter 6: Networking in Python](./ch06-networking-in-python.md) | [Phase 8 Home](./README.md) | [Chapter 8: CPython Internals Deep Dive →](./ch08-cpython-internals-deep-dive.md)

---

## 1. Introduction

Your Python program never runs in a vacuum. The moment you type `python app.py` or launch `uvicorn main:app`, the **operating system (OS)** creates a **process** — an isolated container with its own memory space, file descriptors, environment variables, CPU budget, and exit status.

When you build real backend services, CLIs, and deployment scripts, your Python code constantly talks to the OS:

- Reading command-line flags (`argparse`, Click, **Typer**) and environment variables (`os.environ`) for configuration.
- Spawning external tools (`ffmpeg`, `git`, `pg_dump`) safely without opening **command injection** holes.
- Responding to `SIGTERM` from Kubernetes or `systemd` so **FastAPI / Uvicorn** finishes in-flight HTTP requests before exiting cleanly.
- Inspecting CPU cores (`os.process_cpu_count()`, `psutil`), enforcing memory/file-descriptor limits (`resource`), and running non-blocking subprocesses in `asyncio`.

In this chapter, you will learn how Python interacts with processes, signals, pipes, and OS resources from the ground up.

---

## 2. Prerequisites

Before starting this chapter, you should be familiar with:

- Basic Python functions, exceptions, and context managers (`with`).
- Streams and pipes from [Chapter 4: Streams, I/O and Streaming Pipelines](./ch04-streams-io-and-streaming-pipelines.md).
- Signal basics (`SIGINT`, `SIGTERM`, `sys.excepthook`) from [Chapter 5: Signals, Events and Hooks](./ch05-signals-events-and-hooks.md).
- `async def` / `await` from Phase 4.

---

## 3. Simple Point-by-Point Explanations

### 3.1 Command-Line Arguments: `sys.argv`, `argparse`, Click, and Typer

Think of a **restaurant order slip**: when you start a Python script from the terminal, the OS hands your script the exact words you typed on the command line as a list of strings called `sys.argv`.

- **`sys.argv`**: Raw list of strings. `sys.argv[0]` is always the script name (or `"-c"`), and `sys.argv[1:]` are the arguments. Great for tiny 5-line scripts, painful for flags, types, and `--help`.
- **`argparse`** (stdlib): Built into Python. Defines positional arguments, `--flags`, default values, types (`int`, `Path`), and auto-generates `--help`. Zero external dependencies.
- **Click**: Popular third-party library using decorators (`@click.command()`, `@click.option()`). Powers Flask's CLI and many DevOps tools.
- **Typer**: Built by **Sebastián Ramírez (`tiangolo`) — the creator of FastAPI**! Just as FastAPI uses Python type hints (`int`, `str`, `Annotated`) to validate HTTP requests and generate OpenAPI docs, **Typer** uses type hints to validate CLI arguments and generate rich `--help` output.

### 3.2 Environment Variables: `os.environ`

Think of `os.environ` as a **sticky note pinned to the process's office door** when it starts. Every process receives a copy of its parent's environment variables (like `DATABASE_URL`, `PATH`, `PORT`, `LOG_LEVEL`).

- `os.environ` behaves like a dictionary, **but keys and values must always be `str`** (assigning an `int` raises `TypeError`).
- `os.environ["PORT"]` raises `KeyError` if missing; `os.environ.get("PORT", "8000")` or `os.getenv("PORT", "8000")` safely returns a default.
- Changes to `os.environ` inside Python **only affect the current process and any child processes it spawns later** — they never leak upward to your shell (`bash`/`zsh`).

### 3.3 Exit Codes and `sys.exit`

When a process finishes, it hands the OS a single integer from `0` to `255` called an **exit code** (like a thumbs-up or an error code on a receipt):

- `0`: **Success** (everything worked).
- `1`: General error (unhandled exception, failed check).
- `2`: Command-line usage/syntax error (used by `argparse` and Click/Typer).
- `128 + N`: Terminated by signal `N` (for example, `137` = `128 + 9` for `SIGKILL`; `143` = `128 + 15` for `SIGTERM`).

Calling `sys.exit(code)` does **not** immediately kill the interpreter at the C level — it raises `SystemExit(code)`. That means `finally:` blocks, `with` context managers, and `atexit` handlers still run cleanly! (If you pass a string like `sys.exit("bad config")`, Python prints it to `stderr` and exits with code `1`.)

### 3.4 Signals and Graceful Shutdown (Uvicorn / FastAPI)

Think of a **signal** as a tap on the shoulder from the OS or container orchestrator (Docker, Kubernetes, `systemd`):

| Signal | Number (Linux) | Meaning | Can Catch? |
| :--- | :---: | :--- | :---: |
| `SIGINT` | 2 | Interrupt from keyboard (`Ctrl+C`) | Yes |
| `SIGTERM` | 15 | Polite request to shut down gracefully | Yes |
| `SIGKILL` | 9 | Immediate, forced termination by the kernel | **No** |
| `SIGHUP` | 1 | Terminal closed / reload config convention | Yes |

In production, Kubernetes or `systemd` sends **`SIGTERM`** first, then waits a grace period (e.g., 30 seconds) before sending `SIGKILL`.

How **Uvicorn + FastAPI** handle `SIGTERM`:
1. Uvicorn catches `SIGTERM` (via `signal.signal` or `loop.add_signal_handler`).
2. It stops accepting *new* TCP connections on the listening socket.
3. It waits for in-flight HTTP requests to finish sending their responses.
4. It runs FastAPI's **`lifespan` shutdown** block (closing database connection pools, flushing metrics, closing `httpx.AsyncClient`).
5. It exits with code `0`.

### 3.5 `subprocess`: `run`, `Popen`, `check_output`, Pipes, `communicate`, Timeouts

When Python needs to run another program (like `git`, `ffmpeg`, or `pg_dump`), use the `subprocess` module:

- **`subprocess.run(args, ...)`**: The modern default for 90% of cases. Runs the command, waits for it to finish, and returns a `CompletedProcess` object (`.returncode`, `.stdout`, `.stderr`). Pass `check=True` to raise `CalledProcessError` on non-zero exit, `capture_output=True` to capture stdout/stderr, `text=True` to decode strings, and `timeout=10` to raise `TimeoutExpired`.
- **`subprocess.check_output(args, ...)`**: Shortcut that runs the command with `check=True` and returns just `stdout` bytes (or `str` if `text=True`).
- **`subprocess.Popen(args, ...)`**: Low-level handle that starts the process **without waiting** for it to finish. Use `Popen` when you want to stream stdout line-by-line while it runs, or connect two processes with pipes.
- **`proc.communicate(input=..., timeout=...)`**: Safely sends `stdin` data and reads **both** `stdout` and `stderr` until EOF without deadlocking on full OS pipe buffers.

### 3.6 Command Injection and `shlex`

Imagine a receptionist who passes whatever a visitor writes directly into a command prompt. If you run:

```python
# DANGEROUS: Never do this with untrusted input!
import subprocess
filename = "report.txt; rm -rf /"
subprocess.run(f"cat {filename}", shell=True)
```

With `shell=True`, `/bin/sh` interprets `;`, `|`, `&&`, `$()`, and backticks — executing arbitrary commands (**command injection**).

**The Fix:**
1. **Default to `shell=False` with a list of strings**: `subprocess.run(["cat", filename], check=True)`. The OS passes `filename` directly as a literal argument (`argv[1]`) to `cat`, never invoking a shell.
2. If you *must* parse a shell-like string into a list, use **`shlex.split(cmd_str)`**.
3. If you *must* build a shell command string for logging or SSH, escape every argument with **`shlex.quote(arg)`**.

### 3.7 `os.fork`, `os.exec*`, `os.kill`, `os.wait`

> **Deep Dive (Optional / Skim for Now):** Under POSIX (Linux/macOS), `subprocess` itself is built on top of `fork` + `exec` + `wait`.

Think of **`fork` + `exec`** like photocopying a chef and then handing the clone a brand-new recipe book:

- **`os.fork()`** (POSIX only): Duplicates the current process into a parent and child. Returns the child's PID (`> 0`) to the parent, and `0` to the child. Both share read-only memory pages via **Copy-on-Write (CoW)** (pages are shared until either process modifies them, triggering a copy).
- **`os.execvp(file, args)`** (and `execl`, `execve`, etc.): **Replaces** the current process's memory image with a completely new program (keeping the same PID and open file descriptors unless marked `CLOEXEC` — *close-on-exec*, which closes them automatically on `exec`).
- **`os.waitpid(pid, 0)` / `os.wait()`**: Parent waits for the child to finish and **reaps** its exit status. If a parent never waits, the finished child stays in the OS process table as a **zombie process** (`Z` state).
- **`os.kill(pid, sig)`**: Despite its scary name, `os.kill` simply **sends any signal** (e.g., `signal.SIGTERM` or `0` to check if PID exists) to a process.

### 3.8 `multiprocessing` Revisited

Because of the Global Interpreter Lock (GIL) in standard CPython, CPU-bound Python threads cannot run Python bytecode in parallel across cores. `multiprocessing` spawns **separate Python processes**, each with its own interpreter and memory.

Start methods matter hugely:
- **`fork`** (old Linux default): Fast, inherits parent memory via Copy-on-Write, **but unsafe if the parent already has threads or open DB/GPU locks** (deadlocks!). Deprecated for multithreaded processes in Python 3.12+, and **no longer the default in Python 3.14**, which changed the non-macOS POSIX default to `forkserver` (macOS and Windows remain `spawn`).
- **`spawn`** (Windows/macOS default, safest): Starts a fresh Python interpreter from scratch and imports only what's needed. Requires `if __name__ == "__main__":` guard.
- **`forkserver`**: A clean single-threaded helper process forks workers on demand — fast *and* thread-safe.

### 3.9 `platform`, `os.cpu_count`, `os.process_cpu_count()`, and `psutil`

When sizing worker pools (like Gunicorn/Uvicorn `--workers` or `ProcessPoolExecutor`), you need to know how many CPUs you actually have:

- **`platform`**: Reports OS and Python build details (`platform.system()`, `platform.machine()`, `platform.python_version()`).
- **`os.cpu_count()`**: Returns the **total logical CPUs on the host machine**. Beware in Docker/Kubernetes: if your container is throttled to 2 CPUs on a 64-core host, `os.cpu_count()` still says `64`!
- **`os.process_cpu_count()`** (added in **Python 3.13**): Returns the number of logical CPUs **usable by the current process** (respecting Linux CPU affinity / `sched_getaffinity` and **cgroup** — Linux control group used by Docker/K8s to enforce CPU/RAM limits — limits where exposed). Prefer `os.process_cpu_count()` in Python 3.13+!
- **`psutil`** (third-party): Cross-platform swiss-army knife for live process & system metrics: RAM (`psutil.virtual_memory()`), per-process **RSS** (*Resident Set Size* — actual physical RAM) memory (`psutil.Process().memory_info().rss`), open files, and CPU percent.

### 3.10 Daemons and Services (`systemd`)

In production Linux servers, you don't run `uvicorn` in an interactive SSH terminal that dies when you log out. You run it as a **service** managed by **`systemd`** (**PID 1**, the root init process that starts and reaps all other services).

A `systemd` unit file (e.g., `/etc/systemd/system/myapi.service`) defines:
- `[Unit]`: Description and startup ordering (`After=network.target`).
- `[Service]`: `User=www-data`, `WorkingDirectory=...`, `EnvironmentFile=...`, `ExecStart=/path/to/venv/bin/uvicorn main:app --host 0.0.0.0 --port 8000`, `Restart=always`, `RestartSec=5`.
- `[Install]`: `WantedBy=multi-user.target` (starts automatically on boot).

`systemd` captures stdout/stderr into **`journald`** (Linux's structured system log daemon, viewable with `journalctl -u myapi -f`) and sends **`SIGTERM`** on `systemctl stop myapi`.

### 3.11 Pipes Between Processes

An **anonymous pipe** (`os.pipe()`) is a one-way byte stream in the OS kernel with two file descriptors: a **read end** (`r_fd`) and a **write end** (`w_fd`).

- Writing to `w_fd` buffers bytes in kernel memory (typically 64 KB on Linux).
- If the buffer fills, `write()` blocks until the reader reads from `r_fd` (natural **backpressure**).
- Closing `w_fd` sends **EOF** to the reader.
- Shell pipelines like `cat access.log | grep 500 | wc -l` simply connect process 1's `stdout` to process 2's `stdin` via `os.pipe()`.

### 3.12 Handling Uncaught Exceptions at the Top Level

If an exception escapes `main()`, Python prints a traceback to `stderr` and exits with code `1`. As seen in [Chapter 5](./ch05-signals-events-and-hooks.md), you can intercept uncaught exceptions globally for **structured JSON logging** or a clean user message instead of raw tracebacks:

- **`sys.excepthook(exc_type, exc_value, exc_tb)`**: Global hook called for any uncaught exception on the main thread.
- **`threading.excepthook(args)`**: Catches uncaught exceptions in background `threading.Thread`s (which otherwise only print to `stderr` without crashing the main thread!).
- **`loop.set_exception_handler(handler)`**: Catches unhandled exceptions inside `asyncio` background tasks (`asyncio.create_task`).

### 3.13 The `resource` Module and Limits

On POSIX systems, `resource` lets you inspect and tighten OS limits for your process (or a child process):

- **Soft limit**: Current enforced cap (a process can raise it up to the hard limit).
- **Hard limit**: Ceiling that only root (or a process with the `CAP_SYS_RESOURCE` Linux capability) can raise.
- Common limits:
  - `resource.RLIMIT_NOFILE`: Max open file descriptors (sockets + files). High-concurrency servers often need this raised from 1024 to 65536+.
  - `resource.RLIMIT_AS`: Max virtual memory address space (bytes).
  - `resource.RLIMIT_CPU`: Max CPU time in seconds (sends `SIGXCPU` when exceeded).
  - `resource.getrusage(resource.RUSAGE_SELF)`: Reports peak RSS (`ru_maxrss`), user/system CPU time.

### 3.14 `asyncio.create_subprocess_exec`

Never call blocking `subprocess.run()` inside an `async def` FastAPI endpoint — it freezes the entire event loop for all concurrent users!

Instead, use **`await asyncio.create_subprocess_exec(...)`**:
- Launches the subprocess asynchronously and returns an `asyncio.subprocess.Process`.
- `await proc.communicate()` reads stdout/stderr without blocking the event loop.
- `await asyncio.wait_for(proc.communicate(), timeout=5.0)` enforces async timeouts cleanly.

---

## 4. How It Works Under the Hood

### Subprocess `fork` + `exec` and Pipes

```mermaid
flowchart LR
    P["Parent Python Process (PID 100)"] -->|"1. os.pipe()"| PIPE["Kernel Pipe Buffer (64 KB)"]
    P -->|"2. fork() / posix_spawn()"| C["Child Process (PID 101)"]
    C -->|"3. dup2(w_fd, stdout) + execvp()"| CMD["External Program (e.g. git)"]
    CMD -->|"4. writes stdout"| PIPE
    PIPE -->|"5. proc.communicate() reads"| P
    CMD -->|"6. exits with code 0"| W["Parent waitpid() reaps child"]
```

### Graceful `SIGTERM` Shutdown in Uvicorn / FastAPI

```mermaid
sequenceDiagram
    participant K8s as "Orchestrator (K8s / systemd)"
    participant Uv as "Uvicorn Server"
    participant App as "FastAPI Lifespan & Routes"
    K8s->>Uv: "Send SIGTERM (15)"
    Uv->>Uv: "Stop accepting new connections"
    Uv->>App: "Finish in-flight HTTP requests"
    Uv->>App: "Run lifespan shutdown (after yield)"
    App->>App: "Close DB pools & httpx clients"
    Uv->>K8s: "Exit with code 0"
```

---

## 5. Step-by-Step Code Examples

### 5.1 `argparse` vs Typer CLI

```python
import argparse
import sys


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Check service health.")
    parser.add_argument("url", help="Target health endpoint URL")
    parser.add_argument("--timeout", type=float, default=2.0, help="Timeout in seconds")
    parser.add_argument("--verbose", action="store_true", help="Enable verbose output")
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    if args.verbose:
        print(f"Checking {args.url} (timeout={args.timeout}s)")
    return 0


if __name__ == "__main__":
    sys.exit(main(["https://api.example.com/health", "--timeout", "1.5"]))
```

With **Typer** (by FastAPI's creator, `pip install typer`), the same CLI uses type hints:

```python
# Requires: pip install typer
# import typer
#
# app = typer.Typer()
#
# @app.command()
# def check(url: str, timeout: float = 2.0, verbose: bool = False) -> None:
#     if verbose:
#         typer.echo(f"Checking {url} (timeout={timeout}s)")
#
# if __name__ == "__main__":
#     app()
```

### 5.2 Safe `subprocess.run`, `Popen` Pipe, and `shlex`

```python
import shlex
import subprocess
import sys


def run_safe_command() -> None:
    # Safe: shell=False (default) with argument list
    result = subprocess.run(
        [sys.executable, "-c", "print('hello from child')"],
        capture_output=True,
        text=True,
        timeout=5.0,
        check=True,
    )
    print("Captured:", result.stdout.strip())


def quote_for_logging(user_input: str) -> str:
    # Safely quote untrusted text if displaying or passing to a shell
    return f"ls -la {shlex.quote(user_input)}"


def pipe_two_processes() -> str:
    # Equivalent to: python -c "print('a\nb\nc')" | python -c "import sys; print(len(sys.stdin.readlines()))"
    p1 = subprocess.Popen(
        [sys.executable, "-c", "print('alpha\\nbeta\\ngamma')"],
        stdout=subprocess.PIPE,
    )
    p2 = subprocess.Popen(
        [sys.executable, "-c", "import sys; print(len(sys.stdin.readlines()))"],
        stdin=p1.stdout,
        stdout=subprocess.PIPE,
        text=True,
    )
    if p1.stdout is not None:
        p1.stdout.close()  # Allow p1 to receive SIGPIPE (broken-pipe signal) if p2 exits early
    out, _ = p2.communicate(timeout=5.0)
    p1.wait()
    return out.strip()
```

### 5.3 Graceful `SIGTERM` Handler in `asyncio`

```python
import asyncio
import signal


async def run_service() -> None:
    stop_event = asyncio.Event()
    loop = asyncio.get_running_loop()

    def handle_signal(sig_name: str) -> None:
        print(f"Received {sig_name}, starting graceful shutdown...")
        stop_event.set()

    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, handle_signal, sig.name)
        except NotImplementedError:
            # Fallback for Windows event loops
            signal.signal(sig, lambda s, _f: stop_event.set())

    print("Service running. Waiting for stop_event...")
    # In a real app: await stop_event.wait()
```

### 5.4 Inspecting CPUs, `resource` Limits, and Top-Level Exception Hooks

```python
import json
import os
import platform
import resource
import sys


def inspect_runtime_environment() -> None:
    print("OS:", platform.system(), platform.release())
    print("Host CPUs:", os.cpu_count())
    if hasattr(os, "process_cpu_count"):
        print("Process-usable CPUs:", os.process_cpu_count())

    soft_nofile, hard_nofile = resource.getrlimit(resource.RLIMIT_NOFILE)
    print(f"Open file limit: soft={soft_nofile}, hard={hard_nofile}")


def install_top_level_excepthook() -> None:
    def structured_hook(exc_type, exc_value, exc_tb) -> None:
        payload = json.dumps({
            "event": "unhandled_exception",
            "type": exc_type.__name__,
            "msg": str(exc_value),
        })
        print(payload, file=sys.stderr)

    sys.excepthook = structured_hook
```

### 5.5 Non-Blocking `asyncio.create_subprocess_exec`

```python
import asyncio
import sys


async def run_async_subprocess() -> str:
    proc = await asyncio.create_subprocess_exec(
        sys.executable,
        "-c",
        "import time; time.sleep(0.1); print('async done')",
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    stdout, stderr = await asyncio.wait_for(proc.communicate(), timeout=5.0)
    if proc.returncode != 0:
        raise RuntimeError(f"Subprocess failed: {stderr.decode()}")
    return stdout.decode().strip()
```

---

## 6. Common Beginner Mistakes

1. **Using `shell=True` with f-strings**: Opens your backend to instant **command injection**. Always pass a list of strings `[cmd, arg1, arg2]` with `shell=False`.
2. **Reading `proc.stdout.read()` before `proc.wait()`**: If the child writes more than 64 KB to `stderr`, it blocks waiting for you to read `stderr`, while you block waiting for `stdout` — classic **pipe deadlock**. Always use `proc.communicate()`.
3. **Calling `subprocess.run()` inside `async def` routes**: Blocks the entire `asyncio` event loop. Use `await asyncio.create_subprocess_exec()`.
4. **Assuming `os.cpu_count()` equals container CPU quota**: In Docker/K8s, `os.cpu_count()` reports host cores. Prefer `os.process_cpu_count()` (Python 3.13+) or read cgroup quotas.
5. **Forgetting `if __name__ == "__main__":` with `multiprocessing` `spawn`**: Causes infinite recursive process spawning on Windows, macOS, and Python 3.14+!

---

## 7. Real-World Usage

- **FastAPI / Uvicorn**: Uses `signal` handlers for graceful `SIGTERM` shutdown, `uvicorn --workers N` (via `multiprocessing` sockets) to scale across CPU cores, and `os.environ` (often via `pydantic-settings`) for 12-factor config.
- **Background CLI & DevOps Runners**: `typer` for developer CLIs, `subprocess.run(..., timeout=..., check=True)` for running migrations (`alembic upgrade head`) or `ffmpeg` media jobs, and `systemd` unit files to keep services alive on Linux VMs.

---

## 8. Quick Cheat Sheet

| Task | Tool / API | Key Gotcha |
| :--- | :--- | :--- |
| Parse CLI flags | `argparse` / `typer` | Never parse complex flags manually from `sys.argv` |
| Read env vars | `os.environ.get("KEY", "default")` | Values are always `str`; never leak upward to parent shell |
| Exit cleanly | `sys.exit(0)` / `sys.exit(1)` | Raises `SystemExit` so `finally:` blocks still run |
| Run external tool (sync) | `subprocess.run(list_args, check=True, timeout=10)` | Avoid `shell=True`; use `communicate()` for `Popen` |
| Run external tool (async) | `await asyncio.create_subprocess_exec(...)` | Never block the event loop with `subprocess.run` |
| Escape shell args | `shlex.quote(arg)` / `shlex.split(cmd)` | Only needed when interacting with a shell string |
| Usable CPU count | `os.process_cpu_count()` (3.13+) | `os.cpu_count()` ignores affinity/container limits |
| Check OS limits | `resource.getrlimit(resource.RLIMIT_NOFILE)` | POSIX only (`RLIMIT_NOFILE` caps open sockets + files) |

---

## 9. Practice Exercises

1. **Safe Subprocess Wrapper**: Write a function `git_status(repo_path: str) -> str` using `subprocess.run` with `shell=False`, `capture_output=True`, `text=True`, `timeout=5`, and `check=True`.
2. **Async Timeout Runner**: Write an `async def` function using `asyncio.create_subprocess_exec` that runs `sleep 10` with `asyncio.wait_for(..., timeout=1.0)`, catches `asyncio.TimeoutError`, calls `proc.kill()`, and awaits `proc.wait()`.
3. **Graceful Exit Counter**: Write a script that registers a `SIGINT` handler, prints `"Shutting down cleanly..."`, and exits with code `0` via `sys.exit(0)` while verifying a `finally:` block runs.
4. **Systemd Unit Draft**: Write a minimal `systemd` `.service` file for a FastAPI app running via `uvicorn app.main:app` with `Restart=always` and `EnvironmentFile=/etc/myapi/env`.

---

## 10. Mastery Checkpoint

Before moving on, make sure you can answer:

- Why is `subprocess.run(f"ls {user_input}", shell=True)` dangerous, and how do `shell=False` and `shlex` prevent it?
- What happens step-by-step when Kubernetes or `systemd` sends `SIGTERM` to a Uvicorn + FastAPI process?
- Why does `proc.communicate()` prevent pipe deadlocks compared to reading `proc.stdout` and `proc.stderr` manually?
- What is the difference between `os.cpu_count()` and `os.process_cpu_count()` (Python 3.13+)?
- Why is `fork` unsafe in multithreaded Python processes, and how do `spawn` and `forkserver` solve it?

---

> **Next:** [Chapter 8: CPython Internals Deep Dive →](./ch08-cpython-internals-deep-dive.md)
