# Chapter 1: Python Runtime Architecture

> **Navigation:** [← Phase 7 Capstone](../phase-07-networking-web-fundamentals/capstone-project.md) | [Phase 8 Home](./README.md) | [Chapter 2: File System and Paths →](./ch02-file-system-and-paths.md)

---

## 1. Introduction

When you type `python app.py` or `uvicorn main:app --reload` in your terminal, Python feels like a single magic box that reads your `.py` file and runs it.

Underneath that single command, however, **CPython** (the standard Python runtime written in C) runs a carefully ordered pipeline:
- It boots the C runtime, initializes memory allocators, and sets up interpreter and thread state.
- It discovers your virtual environment (`site`), builds `sys.path`, and loads `builtins`.
- It parses your source code into an Abstract Syntax Tree (AST), compiles it into **bytecode**, and executes that bytecode inside the **evaluation loop**.
- It resolves `import` statements across pure-Python `.py` files, bytecode caches (`__pycache__/*.pyc`), and compiled native extensions (`.so` on Linux/macOS, `.pyd` on Windows).

Understanding this runtime architecture turns mysterious backend errors—like `ModuleNotFoundError`, `ImportError: ... undefined symbol`, `GIL` CPU bottlenecks, or why `pydantic-core` and `orjson` are so fast—into predictable, debuggable mechanics.

By the end of this chapter, you will clearly understand:
- **CPython's four-stage architecture:** parser, compiler, interpreter, and runtime.
- **The interpreter startup sequence** (`site`, `sys.path`, and `__main__`).
- **Core runtime modules:** `builtins`, `sys` (`argv`, `path`, `modules`, `flags`, `implementation`), and `__main__`.
- **The module import resolution algorithm** (`sys.modules`, finders, loaders, and `__pycache__`).
- **Standard library layout and C extensions** (`.so`, `.pyd`, `Python.h`, Stable ABI, and Limited API).
- **GIL, thread state, and interpreter state** (including Python 3.13/3.14 free-threaded awareness).
- **Native extension routes** (`Cython`, `cffi`, `ctypes`, `PyO3`, `pybind11`, `nanobind`) and **the baseline one-process-plus-threads execution model**.

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **Basic Python syntax, functions, classes, and modules** (Phase 1 & Phase 2).
- **Virtual environments (`venv`) and `pip`** (Phase 0).
- **Basic concurrency concepts: processes vs. threads vs. `asyncio`** (Phase 4).
- All code examples in this chapter use Python 3.13/3.14's built-in standard library (`sys`, `builtins`, `importlib`, `sysconfig`, `dis`, `ctypes`, `threading`)—no third-party installations required.

---

## 3. Simple Point-by-Point Explanations

### 3.1 CPython Architecture: Parser, Compiler, Interpreter, Runtime

**Everyday Analogy: A Restaurant Kitchen Pipeline**
Imagine an order written on a paper ticket in English:
1. **Parser (Order Reader):** Checks that the handwriting and grammar make sense and organizes the ticket into a structured order tree.
2. **Compiler (Head Chef's Prep Plan):** Translates the structured order into a numbered list of simple kitchen steps ("1. Chop onions, 2. Heat pan, 3. Sear steak").
3. **Interpreter (Line Cook):** Walks down the numbered list one instruction at a time and executes each step.
4. **Runtime (The Kitchen Building):** Provides the stove, pantry, plates, electricity, and dishwashers (memory management, objects, OS threads, garbage collection) so the line cook can work.

**Exact Definition:**
**CPython** is the reference implementation of Python, written in C. Its execution pipeline consists of four cooperating layers:
1. **Parser:** Tokenizes `.py` source text and builds an **Abstract Syntax Tree (AST)** using CPython's **PEG (Parsing Expression Grammar) parser** (introduced in Python 3.9, replacing the older LL(1) parser). If your syntax is invalid, the parser raises `SyntaxError` before a single line runs.
2. **Compiler:** Traverses the AST, builds symbol tables (local vs. global vs. free variables—variables captured from an enclosing scope, covered in Ch 8), and emits **code objects** (`PyCodeObject`) containing **bytecode**—compact, platform-independent instructions for CPython's stack-based virtual machine. (It also writes `.pyc` files into `__pycache__/` so future runs can skip parsing and compiling.)
3. **Interpreter (Evaluation Loop):** The C function `_PyEval_EvalFrameDefault()` reads bytecode instructions one by one (`LOAD_FAST`, `CALL`, `RETURN_VALUE`, etc.) and manipulates a **value stack** inside each **frame** (`PyFrameObject`).
4. **Runtime:** The C-level foundation supporting everything: `PyObject` memory layout, reference counting + cyclic garbage collector, `pymalloc`/`mimalloc` small-object memory allocators (covered in Ch 8), the GIL (or free-threaded locks), built-in types (`int`, `str`, `dict`, `list`), and OS/C library bindings.

```mermaid
flowchart LR
    Src["Source Code (.py)"] -->|"1. Tokenize & Parse (PEG)"| AST["AST (Syntax Tree)"]
    AST -->|"2. Compile & Optimize"| BC["Bytecode (.pyc / Code Object)"]
    BC -->|"3. Execute Frame Stack"| Eval["Interpreter Loop (_PyEval_EvalFrameDefault)"]
    Eval <-->|"4. Allocate, GC, Locks, OS I/O"| RT["CPython Runtime (PyObject, Memory, GIL, C Stdlib)"]
```

---

### 3.2 The Interpreter Startup Sequence (`site`, `sys.path`, `__main__`)

**Everyday Analogy: Booting Up an Office Building**
Before the first employee can answer a phone call, the building must turn on the power, unlock the supply closet, check the employee directory, and open the front reception desk.

**Exact Definition:**
When you run `python script.py` (or `python -m uvicorn main:app`), CPython executes a strict startup sequence:
1. **Pre-initialization & Config:** Reads CLI flags (`-O` for optimize, `-u` for unbuffered stdout/stderr, `-I` for isolated mode, `-X` for implementation options), environment variables (`PYTHONPATH`, `PYTHONHOME`, `PYTHONUTF8`), and determines `sys.executable` and `sys.prefix`.
2. **Runtime & Main Interpreter Init:** Creates the process-wide `PyRuntimeState`, the main `PyInterpreterState`, and the main `PyThreadState`.
3. **Core Builtins & `sys` Init:** Initializes the `builtins` and `sys` modules and populates `sys.modules` with frozen/built-in modules (like `_io`, `marshal`, `posix`/`nt`).
4. **`importlib` Bootstrap:** Initializes Python's import machinery (`_frozen_importlib`) so `.py` files can be imported from disk.
5. **`site` Module Execution:** Unless `-S` is passed, Python automatically imports `site`. `site` inspects `pyvenv.cfg` (if inside a virtual environment), appends `site-packages` to `sys.path`, processes `.pth` path-configuration files (plain text files listing extra directories to add to `sys.path`, used by editable installs like `pip install -e .`), and adds helper builtins like `quit()`, `exit()`, and `help()`.
6. **Executing `__main__`:** Finally, Python runs your target script, `-m module`, `-c "code"`, or starts the interactive REPL inside the `__main__` module namespace.

```mermaid
flowchart TD
    Start["OS launches python executable"] --> InitRT["1. Init PyRuntime, PyInterpreterState, PyThreadState"]
    InitRT --> CoreMods["2. Init builtins, sys, frozen importlib"]
    CoreMods --> Site["3. Import site.py (unless -S): detect venv & add site-packages to sys.path"]
    Site --> Target{"4. What was passed on CLI?"}
    Target -->|"script.py"| RunFile["Run script.py as __main__"]
    Target -->|"-m pkg.mod"| RunMod["Resolve pkg.mod via importlib & run as __main__"]
    Target -->|"-c code"| RunStr["Compile & exec string in __main__"]
    Target -->|"no args"| REPL["Start Interactive REPL in __main__"]
```

---

### 3.3 The `builtins` Module

**Everyday Analogy: Tools Already Sitting on Your Workbench**
When you walk into a workshop, you do not have to walk to the supply warehouse to fetch a hammer or a measuring tape—they are already sitting on your workbench.

**Exact Definition:**
`builtins` is the module that holds Python's always-available functions, types, constants, and exceptions: `len`, `print`, `int`, `str`, `dict`, `list`, `True`, `False`, `None`, `ValueError`, `Exception`, `__import__`, and more.
- Every module's global namespace has a hidden `__builtins__` reference pointing to the `builtins` module (or its dict).
- When Python looks up a name using the **LEGB rule** (**L**ocal → **E**nclosing → **G**lobal → **B**uilt-in), `builtins` is the final **B** stop before raising `NameError`.
- **Important rule:** Never shadow built-in names with your own variables (for example, naming a variable `list = [1, 2]` or `id = 42` in a FastAPI handler hides the built-in `list()` or `id()` in that scope).

---

### 3.4 The `sys` Module: `argv`, `path`, `modules`, `flags`, `implementation`

**Everyday Analogy: The Pilot's Cockpit Instrument Panel**
`sys` gives your running Python program direct read/write access to the interpreter's own dashboard—where it was launched from, what arguments it received, where it searches for code, and what is currently loaded.

**Exact Definition:**
`sys` is a built-in C module exposing interpreter-level state and configuration:
- **`sys.argv`:** A `list[str]` of command-line arguments passed to the script. `sys.argv[0]` is the script path (or `"-c"` / `""` in REPL); `sys.argv[1:]` are the user arguments.
- **`sys.path`:** A `list[str]` of directory paths (and `.zip` files) that `import` searches in order. Index `0` is usually the directory containing the running script (or `""` for the current working directory in the REPL / `-m`).
- **`sys.modules`:** A `dict[str, ModuleType]` mapping module names to already-imported module objects. This is Python's **import cache**—if `"json"` is already in `sys.modules`, `import json` returns the cached object immediately without touching the disk again.
- **`sys.flags`:** A read-only struct sequence showing the CLI flags active on this interpreter (e.g., `sys.flags.optimize` for `-O`, `sys.flags.debug`, `sys.flags.isolated` for `-I`, `sys.flags.utf8_mode` for `-X utf8`).
- **`sys.implementation`:** Identifies the Python runtime itself—`name` (`"cpython"`, `"pypy"`), `version`, `hexversion`, and `cache_tag` (e.g., `"cpython-313"` used in `__pycache__/foo.cpython-313.pyc`).

---

### 3.5 The `__main__` Module

**Everyday Analogy: The "Front Door" of a Building**
A building has many rooms (modules), but only one room is designated as the **entrance** where visitors walk in first.

**Exact Definition:**
`__main__` is the name of the top-level environment where the program starts executing.
- If you run `python server.py`, Python executes `server.py` with `__name__ == "__main__"`.
- If another file runs `import server`, Python executes `server.py` with `__name__ == "server"`.
- That is why `if __name__ == "__main__":` works: it lets a file act **both** as an importable library module and as a runnable CLI script without triggering `uvicorn.run(...)` or test code on import.
- When you run a package with `python -m mypkg`, Python looks for `mypkg/__main__.py` and executes it as `__main__`. (That is how `python -m pip`, `python -m venv`, and `python -m uvicorn` work!)

---

### 3.6 The Module Import Resolution Algorithm

**Everyday Analogy: Checking Your Desk Before Going to the Library**
If you need a reference book, you first check if it is already open on your desk (`sys.modules`). If not, you ask a librarian (`sys.meta_path` finders) which shelf it lives on, then have them fetch and open it (loader).

**Exact Definition:**
When Python executes `import foo.bar`, `importlib._bootstrap` runs this exact algorithm:
1. **Check `sys.modules` cache:** If `"foo.bar"` is already a key in `sys.modules`, return that object immediately (if its value is `None`, raise `ModuleNotFoundError`).
2. **Ensure parent package is loaded:** For dotted imports (`foo.bar`), Python imports `"foo"` first so it knows `foo.__path__`.
3. **Query `sys.meta_path` finders:** Python asks each finder in `sys.meta_path` in order:
   - `BuiltinImporter` (modules compiled directly into the `python` binary, like `sys`, `builtins`, `time`).
   - `FrozenImporter` (frozen bytecode baked into the binary, like `importlib._bootstrap`).
   - `PathFinder` (searches `sys.path` or `parent.__path__` using `FileFinder` for `.py`, `.pyc`, or C extensions `.so`/`.pyd`).
4. **Create a `ModuleSpec`:** The first finder that locates `foo.bar` returns a `ModuleSpec` describing the module's name, origin file path, and **loader**.
5. **Create, Cache, and Execute:**
   - The loader creates an empty module object and **inserts it into `sys.modules["foo.bar"]` BEFORE executing its body** (this is why circular imports partially work—and why accessing an uninitialized attribute during a circular import raises `AttributeError`).
   - The loader executes the module's top-level code (or calls `PyInit_<name>()` for a C extension).
   - If execution raises an exception, Python removes the failed entry from `sys.modules` and propagates the error.

---

### 3.7 Standard Library Layout and C Extension Modules (`.so` and `.pyd`)

**Everyday Analogy: Pre-Fab Parts vs. Custom Machined Steel**
Most parts of a house can be built quickly from standard wood (pure Python `.py` files in the standard library). High-stress parts like engine pistons or door locks are machined out of solid steel (compiled C extensions).

**Exact Definition:**
CPython's standard library (`sysconfig.get_paths()["stdlib"]`) is a mix of:
- **Pure-Python `.py` modules:** e.g., `pathlib.py`, `json/__init__.py`, `asyncio/`, `http/`. You can open and read their source code directly on disk!
- **Built-in C modules:** Compiled directly into the `python` binary (`sys.builtin_module_names`), e.g., `sys`, `builtins`, `_io`, `itertools`, `time`.
- **Dynamically loaded C extension modules (`lib-dynload/` or `site-packages/`):** Shared libraries compiled from C/C++/Rust that Python loads at runtime via the OS dynamic library loaders `dlopen()` (POSIX) or `LoadLibrary()` (Windows):
  - **Linux / macOS:** `.so` files, often tagged with ABI (*Application Binary Interface*—the compiled binary layout of structs and function calls, as opposed to source-level API) and platform, e.g. `_ssl.cpython-313-x86_64-linux-gnu.so`.
  - **Windows:** `.pyd` files (which are standard Windows DLLs with a `.pyd` extension), e.g. `_ssl.cp313-win_amd64.pyd`.

---

### 3.8 The C API and `Python.h` Awareness

> **Deep Dive (Optional / Skim for Now):** You do not need to write C to build FastAPI backends, but knowing what `Python.h` is explains why `pip install` sometimes asks for a C compiler (`gcc` / `clang` / MSVC) and why wheels exist.

**Exact Definition:**
The **CPython C API** is the set of C functions, macros, and structs declared in `#include <Python.h>` that lets C/C++/Rust code:
- Create and inspect Python objects (`PyObject *`, `PyLong_FromLong()`, `PyUnicode_AsUTF8()`).
- Manage reference counts (`Py_INCREF()`, `Py_DECREF()`).
- Export a module entry point (`PyInit_mymodule(void)`) so Python can `import mymodule` from a `.so` or `.pyd` file.

---

### 3.9 The Stable ABI and Limited API

> **Deep Dive (Optional / Skim for Now):** This is why packages like `cryptography` or `pydantic-core` can ship fewer binary wheels across multiple Python 3.x releases.

**Everyday Analogy: A Universal USB-C Port vs. Soldering Wires to the Motherboard**
If you solder a device directly to one laptop's motherboard, it breaks when a new laptop model rearranges internal chips. If you plug into a standardized USB-C port, the same device works across generations.

**Exact Definition:**
Normally, C extensions compiled against Python 3.12's headers are tied to Python 3.12's exact internal struct layouts—you must recompile a separate wheel (`cp312`, `cp313`, `cp314`) for every Python minor version.
- **Limited API (`Py_LIMITED_API`):** A curated subset of `Python.h` that hides internal CPython struct details and exposes only opaque function calls.
- **Stable ABI (`abi3`):** The binary compatibility guarantee for extensions compiled against the Limited API. An `abi3` wheel (e.g., `mypkg-1.0-cp311-abi3-manylinux_2_17_x86_64.whl`) compiled once on Python 3.11 runs unmodified on Python 3.12, 3.13, 3.14, and future 3.x releases.

---

### 3.10 GIL, Thread State, and Interpreter State

**Everyday Analogy: A Kitchen with One Head Chef's Clipboard**
Even if five cooks stand in the kitchen (OS threads), only the cook holding the **clipboard** (the GIL) can update the shared order board (Python object reference counts) at any instant. While one cook waits on the oven (network/disk I/O), they hand the clipboard to another cook.

**Exact Definition:**
CPython organizes execution state in a three-level hierarchy:
1. **`PyRuntimeState` (Process-wide):** One per OS process. Holds global allocators, runtime flags, and the linked list of interpreters.
2. **`PyInterpreterState` (Per-interpreter):** Holds `sys.modules`, `builtins`, import state, and the GIL. Usually there is one per process, though **subinterpreters** (PEP 684, per-interpreter GIL; exposed in Python 3.12+ C API and `concurrent.interpreters` in 3.14 via PEP 734) allow multiple isolated interpreters inside one process.
3. **`PyThreadState` (Per-thread):** Every Python `threading.Thread` has its own `PyThreadState` storing its current call stack (`PyFrameObject` chain), active exception state, and recursion depth.

**The Global Interpreter Lock (GIL):**
- In standard CPython builds, the **GIL** is a mutex (a mutual-exclusion lock) inside `PyInterpreterState` ensuring only **one thread executes Python bytecode at a time** per interpreter. This protects non-atomic `Py_INCREF`/`Py_DECREF` reference counting and internal C structures from data races (concurrent, unsynchronized memory writes that corrupt state).
- **I/O releases the GIL:** When a thread calls blocking I/O (`socket.recv`, `file.read`, `time.sleep`) or well-behaved C/Rust extensions (`numpy`, `hashlib`, `orjson`), it explicitly releases the GIL so other Python threads can run.
- **Free-Threaded Python (PEP 703, Python 3.13t / 3.14t):** Python 3.13 introduced an optional experimental **free-threaded** build (`--disable-gil`, executable `python3.13t`) that replaces the global GIL with biased reference counting and fine-grained per-object locks (`sys._is_gil_enabled()`). Python 3.14 continues stabilizing this mode for true multi-core CPU parallelism across threads.

---

### 3.11 Native Extension Routes: `Cython`, `cffi`, `ctypes`, `PyO3`, `pybind11`, `nanobind`

When pure Python is too slow for CPU-heavy work (JSON parsing, schema validation, cryptography, linear algebra) or you need to call an existing C/C++/Rust library, Python ecosystems use six main native bridges:

| Tool / Bridge | Language | How It Works | Famous Real-World Users |
| :--- | :--- | :--- | :--- |
| **`ctypes`** | Pure Python → C | Built into stdlib; loads existing `.so`/`.dll` at runtime with no compiler needed. | Quick OS API calls, wrapping legacy C DLLs |
| **`cffi`** | Python + C ABI/API | Cleaner, faster C foreign function interface; supports ABI or compiled API mode. | `cryptography` (historically), `bcrypt` |
| **`Cython`** | Python-like `.pyx` → C | Compiles typed Python-like syntax into CPython C extensions. | `pandas`, `scikit-learn`, `uvloop` (wrappers), `lxml` |
| **`pybind11`** | C++11+ | Header-only C++ library exposing C++ classes/functions to Python cleanly. | `PyTorch`, `scipy` components |
| **`nanobind`** | C++17+ | Modern, ultra-lightweight successor to `pybind11` with tiny binaries and fast builds. | Modern C++ ML/graphics bindings |
| **`PyO3` / `pyo3-ffi`** | **Rust** | Safe, ergonomic Rust bindings (`PyO3`) or raw low-level FFI (`pyo3-ffi`) to CPython's C API (often built with `maturin`). | **`pydantic-core` (FastAPI!)** & **`watchfiles` (Uvicorn `--reload`!)** (`PyO3`), **`orjson`** (`pyo3-ffi`), `ruff`, `polars`, `cryptography` |

> **FastAPI Connection:** Every time FastAPI validates a request body with **Pydantic v2**, `pydantic-core` runs compiled **Rust via PyO3** under the hood. And when you run `uvicorn main:app --reload`, Uvicorn uses **`watchfiles`**—another Rust/PyO3 library—to watch your filesystem with near-zero CPU overhead!

---

### 3.12 One Process Plus Threads: The Baseline Execution Model

**Everyday Analogy: One Food Truck with One Driver and Several Prep Cooks**
One OS process is one food truck with its own isolated kitchen (memory space). Inside that truck, you can have one main event-loop thread or a small pool of worker threads sharing the same pantry. To scale across 4 CPU cores for CPU-bound Python work, you park 4 food trucks side by side (`uvicorn --workers 4`).

**Exact Definition:**
By default, running `python app.py` starts **one OS process** containing **one `PyInterpreterState`** and **one main `PyThreadState`** (plus optional helper threads like `asyncio`'s default `ThreadPoolExecutor` or background monitoring threads).
- **For I/O-bound web backends (FastAPI + Uvicorn):** A single process runs an `asyncio` event loop on the main thread (handling thousands of concurrent HTTP connections) plus a small thread pool for blocking sync endpoints (`def route():` instead of `async def route():`).
- **For multi-core scaling in production:** Because of the GIL in standard CPython, a single process cannot saturate 8 CPU cores with pure-Python bytecode. Production deployments run **multiple independent OS processes** behind a socket/load balancer (for example, `uvicorn main:app --workers 4` or Gunicorn with Uvicorn workers), each with its own memory space, `sys.modules`, and GIL.

---

## 4. How It Works Under the Hood

When you run `python -m uvicorn main:app --workers 1` in your project directory, here is the exact chain of runtime events:

1. **OS Process & CPython Boot:** The OS loads the `python` binary from your `.venv/bin/python` (which links to the system `libpython` or statically embeds it). `PyRuntimeState`, the main `PyInterpreterState`, and the main `PyThreadState` are initialized.
2. **`site` Discovers Your Virtualenv:** `site.py` sees `pyvenv.cfg` next to `sys.executable`, sets `sys.prefix` to `.venv`, and appends `.venv/lib/python3.13/site-packages` to `sys.path`.
3. **`__main__` Launches `uvicorn`:** Because you passed `-m uvicorn`, `importlib` finds `uvicorn/__main__.py` and executes it with `__name__ == "__main__"`. `sys.argv` holds `['.../uvicorn/__main__.py', 'main:app', '--workers', '1']`.
4. **Importing `main:app` & Native Extensions:** Uvicorn calls `importlib.import_module("main")`. When `main.py` imports `fastapi` and `pydantic`, `PathFinder` loads pure-Python `.py` files (compiling them to `__pycache__/*.pyc` if needed) AND loads compiled **PyO3 Rust extensions** (`_pydantic_core.*.so` or `.pyd`) via `dlopen()` / `LoadLibrary()`.
5. **Single Process + Event Loop + Thread Pool:** Your single CPython process starts an `asyncio` event loop on the main `PyThreadState`. Async endpoints (`async def`) run cooperatively on that thread, while sync endpoints (`def`) are dispatched to AnyIO's worker thread pool (where each thread has its own `PyThreadState` sharing the GIL).

---

## 5. Step-by-Step Code Examples

Let's inspect the live CPython runtime using standard library modules so every concept above becomes concrete.

### 5.1 Inspecting `sys`, `builtins`, and Startup State

```python
import builtins
import sys
import sysconfig


def inspect_runtime() -> None:
    print("=== Interpreter Implementation ===")
    print("Name:       ", sys.implementation.name)
    print("Version:    ", sys.version.splitlines()[0])
    print("Cache tag:  ", sys.implementation.cache_tag)
    print("Executable: ", sys.executable)
    print("Prefix:     ", sys.prefix)
    print("Base prefix:", sys.base_prefix)
    print("In venv?:   ", sys.prefix != sys.base_prefix)

    print("\n=== CLI & Flags ===")
    print("sys.argv:   ", sys.argv)
    print("Optimize:   ", sys.flags.optimize)
    print("UTF-8 mode: ", sys.flags.utf8_mode)

    print("\n=== Module Search Path (first 5) ===")
    for idx, entry in enumerate(sys.path[:5]):
        print(f"  [{idx}] {entry!r}")

    print("\n=== Runtime Counts ===")
    print("Loaded sys.modules count:", len(sys.modules))
    print("Built-in C modules count:", len(sys.builtin_module_names))
    print("Exports in builtins:     ", len(dir(builtins)))
    print("Stdlib directory:        ", sysconfig.get_paths()["stdlib"])


if __name__ == "__main__":
    inspect_runtime()
```

### 5.2 Watching Bytecode Compilation & Import Resolution

```python
import dis
import importlib.util
import sys


def add_numbers(a: int, b: int) -> int:
    return a + b


def inspect_bytecode_and_imports() -> None:
    print("=== Disassembled Bytecode for add_numbers ===")
    dis.dis(add_numbers)

    print("\n=== Import Resolution Specs ===")
    for mod_name in ("sys", "json", "pathlib", "math"):
        spec = importlib.util.find_spec(mod_name)
        if spec is not None:
            print(f"  {mod_name:8s} -> origin={spec.origin!r}, loader={type(spec.loader).__name__}")

    print("\n=== sys.meta_path Finders ===")
    for finder in sys.meta_path:
        print(" ", finder)


if __name__ == "__main__":
    inspect_bytecode_and_imports()
```

### 5.3 Calling a C Library with `ctypes` and Checking GIL / Thread State

```python
import ctypes
import sys
import threading


def inspect_threads_and_ctypes() -> None:
    current = threading.current_thread()
    print("Main thread name:", current.name)
    print("OS thread ID:    ", current.native_id)
    print("Active threads:  ", threading.active_count())

    gil_check = getattr(sys, "_is_gil_enabled", None)
    if callable(gil_check):
        print("GIL enabled?:    ", gil_check())
    else:
        print("GIL enabled?:     True (standard GIL build)")

    # Demonstrate calling the C standard library via ctypes (no compiler needed)
    if sys.platform.startswith("linux"):
        libc = ctypes.CDLL("libc.so.6")
        pid = libc.getpid()
        print("PID from libc.getpid() via ctypes:", pid)


if __name__ == "__main__":
    inspect_threads_and_ctypes()
```

---

## 6. Common Beginner Mistakes

1. **Expecting `sys.path` to stay the same between `python dir/app.py` and `python -m dir.app`:**
   - **Symptom:** `ModuleNotFoundError: No module named 'dir'` when running `python dir/app.py`, even though `python -m dir.app` works.
   - **Fix:** `python dir/app.py` puts `dir/` on `sys.path[0]`, whereas `python -m dir.app` puts the **current working directory** on `sys.path[0]`. Always run package modules with `python -m ...` from the project root.

2. **Shadowing standard library or built-in names:**
   - **Symptom:** Creating a file named `json.py`, `email.py`, or `asyncio.py` in your project root causes `AttributeError: partially initialized module 'json' has no attribute 'loads'`.
   - **Fix:** Because `sys.path[0]` comes *before* the standard library, your local file wins import resolution. Never name project files after stdlib modules.

3. **Assuming `threading.Thread` speeds up CPU-bound Python loops:**
   - **Symptom:** Spawning 8 threads to compute hashes or parse Python dicts runs at the same speed (or slower) than 1 thread.
   - **Fix:** In standard GIL CPython, only one thread executes Python bytecode at a time. Use `multiprocessing` / multiple worker processes (`uvicorn --workers N`), or offload CPU work to native extensions (`PyO3`, `Cython`, `numpy`) that release the GIL.

4. **Mutating `sys.modules` or relying on `reload()` in production:**
   - **Symptom:** Stale class references (`isinstance` returning `False` for the "same" class) after `importlib.reload()`.
   - **Fix:** `importlib.reload()` re-executes the module in place, creating new class objects while old instances still reference the old class. Only use auto-reload (`uvicorn --reload` / `watchfiles`) in local development, which restarts the worker process cleanly.

---

## 7. Real-World Usage

- **FastAPI + Pydantic v2 + Uvicorn:** FastAPI relies on `pydantic-core` (Rust + `PyO3`) for request/response validation, `orjson` (Rust + `pyo3-ffi`, low-level Rust FFI) for ultra-fast JSON serialization, and `watchfiles` (Rust + `PyO3`) for `--reload` in development.
- **Multi-Worker Production Deployments:** A typical FastAPI container runs `uvicorn main:app --workers 4` (or Gunicorn managing 4 Uvicorn processes) so each CPU core gets its own CPython process, `PyInterpreterState`, and GIL.
- **Wheel Distribution (`abi3`):** Libraries like `cryptography` ship `abi3` wheels using the **Limited API / Stable ABI** so one compiled binary works across Python 3.11, 3.12, 3.13, and 3.14 without requiring users to install a C compiler.

---

## 8. Quick Cheat Sheet

| Component | Role in CPython | Where to Inspect |
| :--- | :--- | :--- |
| **Parser & Compiler** | `.py` → PEG AST → Bytecode (`PyCodeObject`) | `ast`, `dis`, `__pycache__/*.pyc` |
| **Interpreter Loop** | Executes bytecode frames (`_PyEval_EvalFrameDefault`) | `sys._getframe()`, `traceback` |
| **`site` module** | Detects venv (`pyvenv.cfg`), adds `site-packages` to `sys.path` | `python -S` skips it; `python -m site` |
| **`builtins`** | Always-available functions/types (`len`, `dict`, `ValueError`) | `import builtins; dir(builtins)` |
| **`sys`** | Runtime dashboard (`argv`, `path`, `modules`, `flags`, `implementation`) | `import sys` |
| **`__main__`** | Entry-point module namespace (`__name__ == "__main__"`) | `if __name__ == "__main__":` |
| **C Extensions** | Compiled native modules loaded dynamically | `.so` (Linux/macOS), `.pyd` (Windows) |
| **Stable ABI (`abi3`)** | Cross-version binary compatibility via Limited API | `#define Py_LIMITED_API` |
| **GIL & States** | `PyRuntimeState` → `PyInterpreterState` (GIL) → `PyThreadState` | `threading`, `sys._is_gil_enabled()` |
| **Native Bridges** | Speed up Python or wrap C/C++/Rust | `PyO3` (Rust), `Cython`, `nanobind`, `pybind11`, `cffi`, `ctypes` |

---

## 9. Practice Exercises

1. **Venv & `sys.path` Detective:** Run `python -S -c "import sys; print(len(sys.path))"` and compare it with `python -c "import sys; print(len(sys.path))"`. Explain which paths `site` added.
2. **Import Cache Experiment:** Write a small script that imports `json`, prints `sys.modules["json"]`, deletes `sys.modules["json"]`, and imports `json` again—verify whether `id(json)` changed.
3. **Bytecode Explorer:** Write two functions—one using a `for` loop to build a list of squares, and one using a list comprehension—and compare their bytecode with `dis.dis()`.

---

## 10. Mastery Checkpoint

Before moving on to Chapter 2, make sure you can answer **yes** to every item:

- [ ] Can I trace a `.py` file through CPython's **parser**, **compiler**, **interpreter loop**, and **runtime**?
- [ ] Do I know what happens during **startup** (`site`, `sys.path`, `builtins`, `__main__`)?
- [ ] Can I explain what `sys.argv`, `sys.path`, `sys.modules`, `sys.flags`, and `sys.implementation` hold?
- [ ] Can I walk through the **module import resolution algorithm** (`sys.modules` → `sys.meta_path` → `ModuleSpec` → loader)?
- [ ] Do I know what `.so` and `.pyd` files are, and what **Limited API / Stable ABI (`abi3`)** solves?
- [ ] Can I explain how `PyInterpreterState`, `PyThreadState`, and the **GIL** relate to one process + threads?
- [ ] Can I name when you would use **PyO3**, **Cython**, **nanobind/pybind11**, **cffi**, or **ctypes**?

---

> **Next:** [Chapter 2: File System and Paths →](./ch02-file-system-and-paths.md)
