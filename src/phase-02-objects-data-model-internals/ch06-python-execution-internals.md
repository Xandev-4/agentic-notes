# Chapter 6: Python Execution Internals

> **Navigation:** [← Phase 2 Home](./README.md) | [← Chapter 5](./ch05-python-memory-management.md) | [Chapter 7 →](./ch07-closures-decorators-and-function-objects.md)

---

## 1. Introduction

When you press Enter on `python app.py`, your `.py` text file doesn't run directly on your CPU like a compiled C binary. Instead, CPython acts like a **kitchen chef reading a recipe**: first it parses your English text into a structured plan (AST), compiles that plan into compact step-by-step instructions (bytecode inside a **code object**), and then executes those instructions one by one inside a fast **evaluation loop**.

For decades, CPython's execution engine was simple but relatively slow. Starting in Python 3.11 through 3.14, CPython underwent a massive internal revolution: lazy frame objects, zero-cost exceptions, an adaptive specializing interpreter (PEP 659), an experimental JIT compiler (PEP 744), per-interpreter GILs (PEP 684/734), and an optional free-threaded build without the GIL (PEP 703). This chapter demystifies how Python actually runs your code today.

---

## 2. Prerequisites

Before reading this chapter, you should be comfortable with:
- **Functions, call stacks, and closures** — covered in Phase 1, Chapter 10 and Phase 2, Chapter 4.
- **Dictionaries and attribute lookup (`__dict__`)** — covered in Phase 2, Chapters 1 and 3.
- **Stack frames vs. heap objects and `PyObject`** — covered in Phase 2, Chapter 5.

---

## 3. Simple Point-by-Point Explanations

### 3.1 Code Objects (`co_code`, `co_consts`, `co_names`, `co_varnames`)

Before a function can run, Python compiles its source code into an immutable **code object** (`__code__`). Think of a code object as the **printed sheet music** for a song—it is static, read-only, and can be performed many times.

Key attributes on `fn.__code__`:
- **`co_code`:** The raw bytes of bytecode instructions (each instruction is 2 bytes: 1-byte opcode + 1-byte argument, plus optional inline cache entries).
- **`co_consts`:** A tuple of constants used by the function (numbers, strings, `None`, nested code objects).
- **`co_names`:** A tuple of global/attribute names referenced (like `len`, `print`, `append`).
- **`co_varnames`:** A tuple of local variable and parameter names (looked up by fast integer index, not dict hashing!).

### 3.2 Frames and the Call Stack

If a code object is the **sheet music**, a **frame** is a **musician actively playing that sheet music right now**. Calling the same recursive function 5 times creates 1 shared code object, but 5 separate frames on the call stack—each with its own local variables and current instruction position.

> **Deep Dive (Optional / Skim for Now):**
> Historically, every Python function call allocated a heavy `PyFrameObject` on the heap. Since Python 3.11+, CPython allocates lightweight **`_PyInterpreterFrame`** structs directly in a contiguous, pre-allocated per-thread frame stack (super fast, no heap `malloc` per call!). A full Python-visible `PyFrameObject` is only created **lazily** if your code actually inspects it (e.g., via `sys._getframe()`, `inspect.currentframe()`, or when an exception traceback needs it).

### 3.3 `dis` in Depth

Python's built-in `dis` (disassembler) module translates raw `co_code` bytes into human-readable mnemonics so you can see exactly what CPython executes.

```python
import dis

def add_pair(a, b):
    return a + b

dis.dis(add_pair, show_offsets=True)
```

Sample output (Python 3.14):

```text
  3           0       RESUME                   0

  4           2       LOAD_FAST_BORROW_LOAD_FAST_BORROW 1 (a, b)
              4       BINARY_OP                0 (+)
             16       RETURN_VALUE
```

*(Notice the byte offsets `0, 2, 4, 16` on the left, the opcode names in the middle, and human-readable arguments on the right. In Python 3.13/3.14, you can also pass `adaptive=True` and `show_caches=True` to `dis.dis()` to see **specialized opcodes** and **inline cache slots** after a function has been called a few times!)*

### 3.4 The Evaluation Loop and Opcodes

At the heart of CPython sits the **evaluation loop**: a giant loop that fetches the next bytecode instruction, executes it, and advances the instruction pointer. Each instruction has an **opcode** (e.g., `LOAD_FAST`, `BINARY_OP`, `CALL`, `RETURN_VALUE`) and a 1-byte **oparg** (argument).

> **Deep Dive (Optional / Skim for Now):**
> In CPython's C source (`Python/ceval.c`), the evaluation loop lives in `_PyEval_EvalFrameDefault` and uses a giant `switch` (or computed-goto dispatch table) for speed. In Python 3.13/3.14, CPython also fuses common back-to-back local loads into superinstructions like `LOAD_FAST_LOAD_FAST` (and `LOAD_FAST_BORROW_LOAD_FAST_BORROW` in 3.14) to cut dispatch overhead in half.

### 3.5 The Stack-Machine Model

CPython does not use CPU-style named registers (`R1`, `R2`) in its bytecode; it is a **stack machine**. Think of a **cafeteria tray dispenser**:
- `LOAD_FAST a` pushes `a` onto the top of the value stack.
- `LOAD_FAST b` pushes `b` on top of `a`.
- `BINARY_OP +` pops the top two values (`b` and `a`), adds them, and pushes the result back onto the top of the stack.
- `RETURN_VALUE` pops the top value and hands it back to the caller.

```mermaid
flowchart TD
    CodeObj["Code Object (co_code, co_consts, co_varnames)"] --> Frame["Interpreter Frame (_PyInterpreterFrame)"]
    Frame --> Fetch["Fetch Next Opcode + Oparg"]
    Fetch --> Dispatch["Eval Loop Dispatch (ceval.c)"]
    Dispatch -->|"Push / Pop Values"| Stack["Evaluation Value Stack"]
    Stack -->|"Next Instruction"| Fetch
    Dispatch -->|"RETURN_VALUE"| Caller["Return Result to Caller Frame"]
```

### 3.6 The Specializing Adaptive Interpreter and Inline Caches (PEP 659)

Python is dynamically typed—when Python sees `a + b`, `a` and `b` *could* be `int`s, `float`s, `str`s, or custom classes with `__add__`. Checking their types from scratch on every single loop iteration used to waste huge amounts of time.

**PEP 659 (Python 3.11+)** introduced the **Specializing Adaptive Interpreter**. Think of a **coffee barista who notices you order the same oat latte every morning** and starts having it ready the moment you walk in—while still checking it's actually you:
1. Every generic bytecode instruction (`BINARY_OP`, `LOAD_ATTR`, `CALL`) has **inline cache** entries right after it in memory.
2. After a function runs a few times ("warms up"), CPython **quickens** its bytecode and replaces generic instructions with **specialized** versions (e.g., `BINARY_OP_ADD_INT`, `LOAD_ATTR_INSTANCE_VALUE`).
3. Each specialized instruction runs a fast **guard check** (e.g., *"Are both operands still `int`s?"*). If yes, it skips generic dispatch and adds them directly. If a `float` suddenly arrives, it safely **de-optimizes** (falls back) to the generic instruction!

```mermaid
flowchart LR
    Generic["Generic Opcode (e.g. BINARY_OP +)"] -->|"Warm-up threshold reached"| Quicken["Quickening + Inline Cache"]
    Quicken -->|"Guard: both int?"| Spec["Specialized Opcode (BINARY_OP_ADD_INT)"]
    Spec -->|"Guard Passes"| Fast["Fast Path Execution"]
    Spec -->|"Guard Fails (e.g. float arrives)"| Fallback["De-optimize to Generic Opcode"]
```

### 3.7 Quickening and Specialization of Hot Bytecode

**Quickening** is the one-time preparation step where a function's bytecode is copied into a mutable warm/adaptive buffer so CPython can rewrite opcodes in-place and populate inline caches without mutating the original read-only `co_code` template. Hot loops specialize automatically in ~2–8 iterations with zero effort from the developer.

### 3.8 The Experimental JIT (PEP 744)

> **Deep Dive (Optional / Skim for Now):**
> Introduced experimentally in **Python 3.13** (and expanded in 3.14), **PEP 744** adds a **copy-and-patch Just-In-Time (JIT) compiler**.
>
> Think of copy-and-patch like **pre-printed LEGO machine-code stencils**:
> - Instead of building a massive compiler like LLVM into Python at runtime, CPython pre-compiles small native machine-code templates for each micro-op (uop) when CPython itself is built.
> - When a trace of specialized bytecode becomes very hot, the JIT stitches those machine-code stencils together, patches in the exact memory addresses/constants for your function, and runs native CPU instructions—removing the bytecode interpreter loop overhead altogether.
> - *(In standard 3.13/3.14 builds, the JIT is experimental and opt-in at build/runtime via `PYTHON_JIT=1`.)*

### 3.9 Key-Sharing Dictionaries and Inline Attribute Values

Normally, every instance of a class has its own `__dict__`. If you create 10,000 `User(name, age)` objects, all 10,000 dictionaries have the exact same keys (`"name"`, `"age"`).

CPython uses two optimizations to slash memory and speed up `self.name`:
1. **Key-sharing dictionaries (PEP 412):** The class stores **one shared keys table** (`"name"` is slot 0, `"age"` is slot 1), and each instance only stores a tiny array of values!
2. **Inline attribute values (Python 3.11+):** Even better—for normal instances, CPython embeds that values array **directly inside the `PyObject` allocation** (right after the object header) instead of allocating a separate `dict` object at all! A full `dict` is only materialized lazily if you actually access `obj.__dict__`.

### 3.10 Zero-Cost Exceptions Implementation

Before Python 3.11, entering a `try:` block executed setup/teardown opcodes on *every* pass, even when no exception was ever raised.

Today, CPython uses **zero-cost exceptions** (inspired by Java/C++):
- Entering a `try:` block executes **zero extra instructions** on the happy path!
- Instead, the compiler attaches a compact **exception table** (`co_exceptiontable`) to the code object, mapping bytecode offset ranges `[start..end]` to handler targets.
- Only when an exception is actually raised does CPython binary-search the exception table to find the matching `except` or `finally` block.

### 3.11 Recursion Limit and `RecursionError`

Unlike C—where infinite recursion overflows the OS C stack and crashes with a segfault—CPython protects you with a configurable recursion limit (`sys.getrecursionlimit()`, default `1000`).

Every Python function call increments a depth counter on the thread state. If it exceeds `sys.getrecursionlimit()`, Python raises a clean `RecursionError` so you can catch it or read a traceback. You can raise it with `sys.setrecursionlimit(n)`, though setting it too high risks overflowing the underlying OS C stack if C-level recursion occurs.

### 3.12 The Import System at Run Time: `sys.modules`, Finders, Loaders

When you run `import json`:
1. **`sys.modules` cache check:** Python first checks the `sys.modules` dictionary. If `"json"` is already there, it immediately returns the cached module object without touching the disk.
2. **Finders (`sys.meta_path`):** If not cached, Python asks a list of **finders** (built-in importer, frozen importer, `PathFinder` searching `sys.path`) to locate the module and return a **`ModuleSpec`**.
3. **Loaders:** The spec's **loader** creates an empty module object, inserts it into `sys.modules` (to prevent infinite loops on circular imports!), and executes the module's top-level code (from `.py` or cached `__pycache__/*.pyc`).

```mermaid
flowchart LR
    A["import math"] --> B["Check sys.modules cache"]
    B -->|"Cache hit"| C["Return cached module immediately"]
    B -->|"Cache miss"| D["Query sys.meta_path Finders"]
    D --> E["Loader executes module & caches in sys.modules"]
```

### 3.13 `exec`, `eval`, and `compile`

Python exposes its own compiler and evaluator at runtime:
- `compile(source, filename, mode)`: Turns a string (or AST) into a **code object**. Modes: `"eval"` (single expression), `"exec"` (statements/module), `"single"` (interactive).
- `eval(expr_or_code, globals, locals)`: Evaluates a single expression and returns its value.
- `exec(stmt_or_code, globals, locals)`: Executes arbitrary Python statements (returns `None`).

**Security rule:** Never pass untrusted user input to `eval()` or `exec()`—it runs with full Python privileges!

### 3.14 AST Exploration with the `ast` Module

Before Python turns your source code into bytecode, it parses your text into an **Abstract Syntax Tree (AST)**—a tree of nodes representing `FunctionDef`, `Assign`, `BinOp`, `Call`, etc.

You can inspect or even safely evaluate literals with the built-in `ast` module:
- `ast.parse("x = 1 + 2")`: Builds the AST.
- `ast.dump(tree, indent=2)`: Pretty-prints the tree structure.
- `ast.literal_eval(user_str)`: Safely parses Python literals (`[1, 2, {"a": 3}]`) **without** executing arbitrary code—the safe alternative to `eval()`.

### 3.15 The GIL: What It Protects

In standard CPython, the **Global Interpreter Lock (GIL)** is a single mutex (lock) that allows **only one thread at a time** to execute Python bytecode.

**Why does it exist?** It protects CPython's internal data structures—most importantly **reference counts (`ob_refcnt`)**, `pymalloc` pools, and container internals like `list`/`dict`—from **race conditions** (two threads corrupting shared data at the same time) when multiple OS threads run simultaneously.

- **I/O-bound code** (network requests, file reads, `time.sleep`): CPython **releases the GIL** while waiting on the OS, so Python threads give real concurrency for I/O!
- **CPU-bound Python code** (number crunching in pure Python loops): Threads take turns holding the GIL, so they don't speed up across multiple CPU cores—for CPU parallelism in standard CPython, you use `multiprocessing`, C extensions (NumPy releases the GIL), or subinterpreters.

### 3.16 Subinterpreters (PEP 684 and PEP 734)

A **subinterpreter** is an isolated Python interpreter running inside the *same* OS process—like having **multiple separate kitchens inside one restaurant building**.

- **PEP 684 (Python 3.12+):** Introduced a **per-interpreter GIL**. Each subinterpreter gets its own independent GIL, its own `sys.modules`, and its own `pymalloc` state—meaning multiple subinterpreters can run pure Python CPU-bound code **truly in parallel across CPU cores** inside one process!
- **PEP 734 (Python 3.14):** Added a clean Python-level `concurrent.interpreters` standard library module (alongside `concurrent.futures.InterpreterPoolExecutor`) so you don't have to write C code to use subinterpreters.

### 3.17 Free-Threaded Build Internals Awareness (PEP 703)

**PEP 703 (Python 3.13t / 3.14t)** introduces an experimental **free-threaded ("no-GIL") build** of CPython where the GIL is completely disabled.

> **Deep Dive (Optional / Skim for Now):**
> To stay thread-safe without a global lock, free-threaded CPython changes several internals:
> - **Biased reference counting:** Each object tracks a fast thread-local refcount for its owning thread and an atomic shared refcount for other threads.
> - **Stop-the-world GC & `mimalloc`:** Replaces `pymalloc` with thread-safe `mimalloc` and uses brief stop-the-world pauses for cyclic GC.
> - **Per-object locking & QSBR:** Critical sections lock individual `dict`/`list` objects rather than the whole interpreter, paired with **QSBR** (*Quiescent-State-Based Reclamation*) to safely free shared internal memory only after all threads reach a safe pause point.

### 3.18 Debugging Flags (`-X dev`, `-X showrefcount`)

CPython has built-in developer flags via `-X`:
- `python -X dev`: Enables **Python Development Mode**—turns on `ResourceWarning` / `DeprecationWarning`, enables `faulthandler` (prints C tracebacks on segfaults), and checks for unsafe async/memory usage.
- `python -X showrefcount`: Prints the total reference count and allocated block count when the interpreter exits (available in debug/certain builds).
- `python -X tracemalloc=5`: Starts `tracemalloc` automatically from interpreter startup with 5-frame tracebacks.

### 3.19 Reading the CPython Source Tree (`Objects`, `Python`, `Include`)

If you ever want to read CPython's actual C code on GitHub (`python/cpython`), knowing just three directories unlocks 90% of it:
- **`Include/`:** C header files defining `PyObject` (`object.h`), `PyListObject`, and internal structs (`Include/internal/`).
- **`Objects/`:** Implementations of all built-in types (`listobject.c`, `dictobject.c`, `longobject.c`, `unicodeobject.c`).
- **`Python/`:** The core runtime—`ceval.c` (the evaluation loop), `specialize.c` (PEP 659), `gc.c` (cyclic GC), `compile.c` (bytecode compiler), and `import.c`.

---

## 4. How It Works Under the Hood

Let's trace `eval("1 + 2")` end-to-end:
1. **Parse:** CPython's PEG parser turns `"1 + 2"` into an AST (`Module(body=[Expr(value=BinOp(1, Add, 2))])`).
2. **Compile:** The compiler emits a code object (`co_consts=(3,)` after constant folding! Or `LOAD_CONST 1`, `LOAD_CONST 2`, `BINARY_OP +` if dynamic).
3. **Frame & Eval Loop:** `_PyEval_EvalFrameDefault` pushes a lightweight `_PyInterpreterFrame` onto the thread's frame stack, runs the bytecode on the evaluation value stack, and returns `3`.

---

## 5. Step-by-Step Code Examples

### Example 1: Inspecting a Code Object and Bytecode with `dis`

```python
import dis

def greet(name):
    msg = "Hello, " + name
    return msg

code = greet.__code__
print("co_varnames:", code.co_varnames)
print("co_consts:  ", code.co_consts)
print("co_names:   ", code.co_names)
print("\nDisassembly:")
dis.dis(greet)
```

Sample output (Python 3.14):

```text
co_varnames: ('name', 'msg')
co_consts:   ('Hello, ',)
co_names:    ()

Disassembly:
 10           RESUME                   0

 11           LOAD_CONST               0 ('Hello, ')
              LOAD_FAST_BORROW         0 (name)
              BINARY_OP                0 (+)
              STORE_FAST               1 (msg)

 12           LOAD_FAST_BORROW         1 (msg)
              RETURN_VALUE
```

### Example 2: Watching PEP 659 Specialization in Action

```python
import dis

def square(x):
    return x * x

# Warm up the function with integers so PEP 659 specializes it
for i in range(20):
    square(i)

# Show adaptive/specialized bytecode (Python 3.11+)
dis.dis(square, adaptive=True)
```

Sample output (Python 3.14):

```text
 21           RESUME_CHECK             0

 22           LOAD_FAST_BORROW_LOAD_FAST_BORROW 0 (x, x)
              BINARY_OP_MULTIPLY_INT   5 (*)
              RETURN_VALUE
```

### Example 3: Exploring the AST Safely

```python
import ast

source = "total = price * quantity + 5"
tree = ast.parse(source)
print(ast.dump(tree, indent=2))

# Safe literal parsing (never runs arbitrary code)
data = ast.literal_eval("{'users': ['alice', 'bob'], 'count': 2}")
print("Parsed safely:", data)
```

### Example 4: `compile` + `exec` and `sys.modules`

```python
import sys

code_obj = compile("result = 6 * 7", "<dynamic>", "exec")
namespace = {}
exec(code_obj, namespace)
print("Dynamic result:", namespace["result"])

# Check sys.modules cache
import json
print("json cached in sys.modules:", "json" in sys.modules)
```

---

## 6. Common Beginner Mistakes

1. **Assuming bytecode is machine code:** `.pyc` files contain platform-independent CPython bytecode, *not* x86/ARM CPU instructions—they still require the CPython VM to run (and `.pyc` files are tied to a specific Python `X.Y` version).
2. **Using `eval()` on user input:** `eval("__import__('os').system('rm -rf /')")` is a critical security vulnerability. Use `json.loads()` or `ast.literal_eval()` for data.
3. **Thinking Python threads speed up pure-Python math:** Because of the GIL in standard CPython, 4 threads doing `sum(range(10**7))` will run at roughly the same speed (or slower) than 1 thread. Use `multiprocessing`, C extensions, or free-threaded/subinterpreter builds for CPU parallelism.
4. **Overriding `sys.setrecursionlimit(100000)` to "fix" infinite recursion:** Raising the limit only delays `RecursionError`—or worse, crashes the interpreter with a C stack overflow segmentation fault. Fix the base case or rewrite iteratively.

---

## 7. Real-World Usage

- **Performance tuning:** Engineers use `dis.dis(fn, adaptive=True)` to verify whether hot inner loops are hitting specialized opcodes (`BINARY_OP_ADD_INT`) or falling back to slow generic paths.
- **Linters, formatters, and ORMs:** Tools like `ruff`, `black`, `mypy`, and `pytest` (assertion rewriting) parse and transform Python code using ASTs.
- **Hot-reloading & plugin systems:** Frameworks inspect `sys.modules` and `importlib` finders/loaders to dynamically discover plugins or reload changed modules in development.

---

## 8. Quick Cheat Sheet

| Concept | Role in CPython | Where to Inspect |
| :--- | :--- | :--- |
| Code Object | Static compiled bytecode + constants | `fn.__code__` (`co_code`, `co_consts`) |
| Frame | Active execution state on call stack | `_PyInterpreterFrame` (lazy `PyFrameObject`) |
| `dis` | Disassembles bytecode instructions | `dis.dis(fn, adaptive=True)` |
| Stack Machine | Pushes/pops operands on value stack | `Python/ceval.c` |
| PEP 659 | Adaptive specializing interpreter + caches | `Python/specialize.c` |
| PEP 744 | Experimental copy-and-patch JIT | `PYTHON_JIT=1` (3.13+/3.14+) |
| Zero-Cost Exceptions | `co_exceptiontable` replaces try-setup opcodes | `fn.__code__.co_exceptiontable` |
| Import System | `sys.modules` → Finders → Loaders | `sys.meta_path`, `importlib` |
| AST | Syntax tree before bytecode | `ast.parse()`, `ast.literal_eval()` |
| GIL / PEP 684 / 703 | Thread lock / Per-interpreter GIL / No-GIL | `threading`, `concurrent.interpreters`, `python3.14t` |

---

## 9. Practice Exercises

1. **Bytecode Inspector:** Write a function `calc(a, b, c)` that returns `(a + b) * c`. Print its `co_varnames`, `co_consts`, and `dis.dis(calc)`. Trace the value stack step by step on paper.
2. **Specialization Watcher:** Call `calc(1, 2, 3)` 20 times, then run `dis.dis(calc, adaptive=True)`. Next, call `calc(1.5, 2.5, 3.5)` and disassemble again to see how the specialized opcodes adapt.
3. **AST Variable Finder:** Use `ast.parse()` and `ast.walk()` to write a tiny script that lists all function names (`ast.FunctionDef`) defined in a given string of Python code.
4. **Module Cache Probe:** Import `math`, check `"math" in sys.modules`, and print `sys.modules["math"].__spec__` to see which finder and loader loaded it.

---

## 10. Mastery Checkpoint

Before moving to Chapter 7, make sure you can answer these without peeking:
- [ ] What is the difference between a **code object** and a **frame**?
- [ ] How does CPython's **stack-machine** model evaluate `a + b`?
- [ ] What does **PEP 659** (the specializing adaptive interpreter) do when a function gets hot, and what happens if types change?
- [ ] What does the **GIL** protect, and how do **PEP 684/734 subinterpreters** and **PEP 703 free-threaded builds** approach CPU parallelism?
- [ ] Why is `ast.literal_eval()` safe for user-supplied strings while `eval()` is dangerous?

---

> **Next:** [Chapter 7: Closures, Decorators, and Function Objects →](./ch07-closures-decorators-and-function-objects.md)
