# Chapter 1: Why Type Hints

> **Navigation:** [← Phase 4 Capstone](../phase-04-concurrency-parallelism-asyncio/capstone-project.md) | [Phase 5 Home](./README.md) | [Chapter 2: Type System Basics →](./ch02-type-system-basics.md)

---

## 1. Introduction

Imagine you are helping a friend move apartments. Every cardboard box is sealed with tape and has **nothing written on the outside**. You only discover whether a box holds cast-iron skillets or fragile wine glasses when you pick it up—or drop it.

For its first 25 years, Python worked like those unlabeled boxes. A variable name like `user` or `payload` could hold a dictionary, a `None`, a string, or an integer, and Python only found out what was inside **when the code actually ran**. That flexibility makes Python fast to prototype in, but in a 100,000-line backend service with ten engineers, unlabeled boxes lead to `AttributeError: 'NoneType' object has no attribute 'email'` in production at 2:00 AM.

**Type hints** are the permanent marker labels on the outside of your moving boxes—or **airport baggage tags** that tell handlers where a bag is going before anyone unzips it. They let tools read your code *before it ever runs* and catch mismatches early, without changing how Python executes at runtime.

By the end of this chapter, you will clearly understand:
- **Static vs. dynamic type checking** and how Python combines both through **gradual typing**.
- Why **type hints are not enforced at runtime** (and what happens when you pass the wrong type anyway).
- **PEP 484** and the family of typing PEPs that shaped modern Python 3.13/3.14.
- Practical benefits: **IDE tooling, safe refactoring, and living documentation**.
- Static type checkers: **`mypy`**, **`pyright`**, and newer Rust-based checkers (**`ty`**, **`pyrefly`**).
- Sharing typed packages with **`py.typed` (PEP 561)**, **stub files (`.pyi`)**, and **`typeshed`**.
- Running type checkers and configuring **strictness flags**.
- Inspecting annotations at runtime (**`__annotations__`**, **`typing.get_type_hints()`**).
- **Deferred annotation evaluation** (`from __future__ import annotations`, **PEP 649**, and **PEP 749**).
- The **real-world trade-offs** of typed Python.

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **Variables, functions, and built-in types** (Phase 1) — understanding `int`, `str`, `list`, `dict`, and `None`.
- **Objects, classes, and attributes** (Phase 2) — knowing that every value in Python is an object with a runtime `type(obj)`.
- **Running CLI tools in a virtual environment** (Phase 0) — using `uv`, `pip`, or `python -m ...` in your terminal.

---

## 3. Simple Point-by-Point Explanations

### 3.1 Static vs. Dynamic Type Checking

**Everyday Analogy: Airport Security vs. Opening the Suitcase at Home**
- **Static type checking** is like an **X-ray scanner at the airport**: before your flight even leaves the gate, a scanner inspects the baggage tags and X-ray shapes to flag obvious problems ("You packed a bowling ball in an envelope labeled *Fragile Paper*").
- **Dynamic type checking** is **opening the suitcase when you arrive**: Python waits until the line of code actually executes, opens the box, and checks whether the object inside can actually perform the operation you asked for (like `.upper()` or `+ 1`).

In programming language terms:
- **Dynamic typing** (what Python's interpreter does): types are attached to **values (objects)** at runtime, not to variable names. A variable `x` can point to `42` on line 1 and `"hello"` on line 2. Errors like `"hello" + 5` only surface when that exact branch executes.
- **Static type checking** (what tools like `mypy` or `pyright` do): a separate analyzer reads your source code **without executing it** and verifies that the types flowing through variables, parameters, and return values are consistent.

Python is **dynamically typed at runtime**, and—when you add type hints and run a checker—**statically checked before runtime**.

```mermaid
flowchart LR
    Code["Python Source Code (with Type Hints)"] --> Static["Static Check Time (mypy / pyright / ty)"]
    Code --> Runtime["Runtime (CPython Interpreter)"]
    Static -->|"Reads annotations, checks mismatches"| Report["Type Errors Caught Before Running"]
    Runtime -->|"Ignores hints for execution speed"| Exec["Executes Objects Dynamically"]
```

---

### 3.2 Gradual Typing

**Everyday Analogy: Labeling One Room at a Time**
When you move into a new house, you do not have to label every single box on day one before you are allowed to unpack the coffee maker. You can label the kitchen boxes today, the bedroom boxes next week, and leave the miscellaneous garage box unlabeled until later.

**Gradual typing** means you can add type hints to a Python codebase **incrementally**:
- Unannotated functions are treated as accepting and returning `Any` (meaning "opt out of static checking here").
- Annotated functions are strictly checked against their declared types.
- Both typed and untyped code coexist in the same file and call each other seamlessly.

This is why massive legacy Python codebases (at Instagram, Dropbox, Stripe, and FastAPI shops) could adopt type hints module by module instead of rewriting everything from scratch.

---

### 3.3 Type Hints Are Not Enforced at Runtime

**Everyday Analogy: A "Milk" Sticker on a Juice Carton**
Sticking a label that says `Milk` onto an orange juice carton does **not** magically turn the orange juice into milk, and it does **not** stop someone from pouring orange juice out of it.

In Python, type hints are **metadata**, not runtime guards. When CPython runs your function, it **does not check** whether the arguments match the annotations:

```python
def add_tax(price: float, rate: float) -> float:
    return price * (1.0 + rate)

# A static type checker (mypy / pyright) flags this line as an error!
# Yet at runtime, Python executes it without raising TypeError from the hints:
result = add_tax("100", 2)  # "100" * 3 -> "100100100"
print(result)
```

Python only raises an error at runtime if the **actual operation inside the function fails** on the object you passed (for example, `"100" * 3.0` raises `TypeError: can't multiply sequence by non-int of type 'float'`). If you need *runtime* validation of untrusted JSON, HTTP bodies, or environment variables, you use a runtime validator like **Pydantic** (covered in [Chapter 7](./ch07-runtime-validation-with-pydantic.md)).

---

### 3.4 PEP 484 and the Family of Typing PEPs

Python's type system was not invented all at once. It evolved through a series of **PEPs** (Python Enhancement Proposals):

| PEP | Python Version | What It Added |
| :--- | :---: | :--- |
| **PEP 484** | 3.5 | Foundation of type hints, `typing` module, `Any`, `Union`, `Optional`, `Generic`, `.pyi` stubs |
| **PEP 526** | 3.6 | Variable annotations syntax (`count: int = 0`, `ClassVar`) |
| **PEP 544** | 3.8 | Structural subtyping via `Protocol` ("static duck typing") |
| **PEP 561** | 3.7+ | Packaging standard for distributing type info (`py.typed` marker, stub-only packages) |
| **PEP 563** | 3.7 | `from __future__ import annotations` (stores annotations as strings) |
| **PEP 585** | 3.9 | Built-in generics (`list[int]`, `dict[str, int]` instead of `typing.List`, `typing.Dict`) |
| **PEP 586** | 3.8 | `Literal` types (`Literal["GET", "POST"]`) |
| **PEP 593** | 3.9 | `Annotated[T, metadata]` for attaching runtime metadata (used heavily by FastAPI & Pydantic) |
| **PEP 604** | 3.10 | Union operator syntax (`int \| str`, `User \| None`) |
| **PEP 612** | 3.10 | `ParamSpec` and `Concatenate` for typing decorators |
| **PEP 647 / 742** | 3.10 / 3.13 | User-defined type narrowing (`TypeGuard` in 3.10, `TypeIs` in 3.13) |
| **PEP 649 / 749** | 3.14 | Deferred evaluation of annotations via `__annotate__` and `annotationlib` |
| **PEP 695** | 3.12 | Clean `type` alias statement and inline generics (`def f[T](x: T) -> T`) |

> **Deep Dive (Optional / Skim for Now):**
> Notice the trend across Python 3.9–3.14: early typing required importing capitalized wrappers (`List`, `Dict`, `Optional`, `Union`, `TypeVar`) from `typing`. Modern Python (3.12+) makes typing feel native with `list[int]`, `X | None`, `type Point = ...`, and `def first[T](items: list[T]) -> T`.

---

### 3.5 Benefits: Tooling, Refactoring, Documentation

Why do backend teams insist on type hints even though Python does not require them?

1. **Supercharged IDE Tooling:** Without type hints, your editor guesses what `user.` has. With `user: User`, your editor gives instant, accurate **autocomplete**, inline parameter docs, and red squiggles the moment you mistype `user.emial`.
2. **Fearless Refactoring:** Suppose you rename `User.full_name` to `User.display_name`, or add a required `tenant_id: str` parameter to `create_invoice()`. A static type checker immediately lists **every single call site** in the entire repository that needs updating—even in branches that rarely run.
3. **Machine-Verified Documentation:** Comments and docstrings rot; people update the function body and forget the docstring. Because CI runs the type checker on every pull request, type annotations stay **honest and up to date**.

---

### 3.6 Type Checkers: `mypy`, `pyright`, and Rust-Based Checkers

Python has **no single built-in type checker** in the CPython interpreter. Instead, you choose from external static analyzers:

- **`mypy`**: The original reference type checker (started by Jukka Lehtosalo and Guido van Rossum at Dropbox). Huge plugin ecosystem (e.g., `pydantic.mypy`, `django-stubs`), mature, battle-tested in CI.
- **`pyright`** (and **Pylance** in VS Code): Built by Microsoft in TypeScript/Node. Very fast, powers VS Code's Python IntelliSense, and has strong type narrowing and inference.
- **Newer Rust-based checkers (`ty`, `pyrefly`)**: Written in Rust for extreme speed on massive monorepos—checking hundreds of thousands of lines in milliseconds rather than tens of seconds:
  - **`ty`** (by Astral, the creators of `uv` and `ruff`).
  - **`pyrefly`** (by Meta, succeeding Pyre).

All of these tools read the **same standard PEP syntax** in your `.py` files, so writing standard type hints keeps your code portable across checkers.

---

### 3.7 `py.typed` and PEP 561

**Everyday Analogy: A Certified Nutrition Label**
If you buy a box of cereal from the store, how do you know whether the ingredients list was officially verified or just scribbled on by someone? You look for the official certification seal.

Suppose you publish a library called `acme-sdk` on PyPI. By default, type checkers **do not trust** third-party packages' inline type hints unless the package explicitly opts in—because older libraries sometimes had incomplete or broken annotations.

**PEP 561** solves this with a tiny, empty marker file named **`py.typed`** placed inside the package root:

```text
acme_sdk/
├── __init__.py
├── client.py
└── py.typed    <-- Empty file! Signals "this package's inline type hints are official."
```

When `mypy` or `pyright` sees `py.typed` inside an installed package, it reads that package's type hints directly. Without `py.typed` (and without external stubs), the checker treats imports from that package as `Any` or warns you about missing type stubs.

---

### 3.8 Stub Files (`.pyi`) and `typeshed`

**Everyday Analogy: A Restaurant Menu vs. the Kitchen**
A **`.pyi` stub file** is like a **restaurant menu**: it lists every dish's name, ingredients, and price (the function names, parameter types, and return types), without containing the actual recipes or cooking instructions (the implementation body).

A `.pyi` file sits alongside (or in a separate package from) a `.py` or C-extension file:

```python
# math_helpers.pyi (stub file — contains only signatures, bodies replaced with ...)
def clamp(value: float, low: float, high: float) -> float: ...
def normalize(items: list[float]) -> list[float]: ...
```

Why do `.pyi` files exist?
1. **C extensions & built-ins:** CPython's `math`, `json`, or `numpy` C internals are written in C, not Python. Stubs describe their types to static checkers.
2. **Untyped third-party libraries:** You can add types to a library you do not own (via packages like `types-requests` or `boto3-stubs`) without modifying its runtime `.py` files.
3. **Zero runtime overhead:** Python's interpreter never imports `.pyi` files at runtime; only type checkers and IDEs read them.

**`typeshed`** is the official, community-maintained repository of `.pyi` stub files for **Python's entire standard library** plus popular third-party packages. Every major type checker (`mypy`, `pyright`, `ty`, `pyrefly`) bundles a copy of `typeshed` so it immediately knows that `os.path.join` returns `str` and `json.loads` returns `Any`.

---

### 3.9 Running a Type Checker and Strictness Flags

Type checkers have a spectrum of strictness. Out of the box, default settings are gentle so legacy code doesn't explode with errors. For new backend projects, you turn on **strict mode**:

```text
# mypy
mypy src/
mypy --strict src/

# pyright (or via pyproject.toml with typeCheckingMode = "strict")
pyright src/
```

What does `--strict` in `mypy` actually enable? Key flags include:
- `--disallow-untyped-defs`: Every function must have parameter and return annotations.
- `--disallow-any-generics`: Writing bare `list` or `dict` without type arguments (like `list[str]`) is an error.
- `--warn-return-any`: Warns if a function declares `-> str` but actually returns an `Any` value.
- `--warn-unused-ignores`: Flags `# type: ignore` comments that are no longer needed.
- `--no-implicit-optional`: Prevents `x: int = None` (forces `x: int | None = None`).

> **Deep Dive (Optional / Skim for Now):**
> In real teams, you rarely pass 15 flags on the CLI. Instead, you store configuration in `pyproject.toml` under `[tool.mypy]` or `[tool.pyright]` so every developer's editor and CI pipeline enforce the exact same rules. We will configure these files in detail in [Chapter 8](./ch08-typing-tooling-and-configuration.md).

---

### 3.10 Annotations at Runtime (`__annotations__`, `get_type_hints`)

Even though Python does not *enforce* type hints at runtime, it **does store them** so frameworks like **FastAPI**, **Pydantic**, and **`dataclasses`** can inspect them.

1. **`__annotations__`**: Every module, class, and function stores its raw annotations in a dictionary attribute called `__annotations__`:

```python
def greet(name: str, times: int = 1) -> str:
    return (f"Hello, {name}! ") * times

print(greet.__annotations__)
# Output: {'name': <class 'str'>, 'times': <class 'int'>, 'return': <class 'str'>}
```

2. **`typing.get_type_hints()`**: Reading `__annotations__` directly can break if annotations are stored as strings (for example, with `from __future__ import annotations`) or if a class inherits annotations from a parent class. **`typing.get_type_hints(obj)`** resolves string annotations back into real Python type objects and merges inherited class annotations:

```python
from typing import get_type_hints

class User:
    user_id: int
    email: str

print(get_type_hints(User))
# Output: {'user_id': <class 'int'>, 'email': <class 'str'>}
```

---

### 3.11 Deferred Annotation Evaluation (`from __future__ import annotations`, PEP 649 / PEP 749)

Why did Python ever need *deferred* annotation evaluation? Consider a **self-referential class** (like a linked list node or a tree):

```python
class Node:
    def __init__(self, value: int, next_node: Node | None = None) -> None:
        self.value = value
        self.next_node = next_node
```

In standard Python 3.13 without deferral, Python evaluates `Node | None` **at the moment `class Node` is still being defined**—before the name `Node` even exists in the module! That raises `NameError: name 'Node' is not defined`.

Python tackled this in two eras:

1. **The Stringification Workaround — PEP 563 (`from __future__ import annotations`):**
   Adding `from __future__ import annotations` at the top of a file tells Python: *"Do not evaluate annotations when defining functions/classes. Just save them as plain strings!"*
   - Pros: Fixes forward references (`Node`) and avoids runtime import cost for type-only symbols.
   - Cons: Breaks runtime tools that inspect `__annotations__` expecting real types inside local function scopes, where `get_type_hints()` cannot easily see local variables.

2. **The Modern Solution — PEP 649 & PEP 749 (Python 3.14):**
   Instead of turning annotations into strings, Python 3.14 compiles annotations into a lazy **`__annotate__` function** and only evaluates them on demand when someone actually asks for `__annotations__` or calls the new **`annotationlib`** module (`annotationlib.get_annotations()`).
   - You get **both** fast startup/forward-reference support **and** real Python type objects at runtime!

---

### 3.12 Trade-offs of Typed Python

Type hints are a superpower, not a free lunch. Understanding the trade-offs makes you a pragmatic engineer:

| Benefit | Cost / Trade-off |
| :--- | :--- |
| Catches `None`, typo, and contract bugs before production | **Extra syntax & boilerplate** on function signatures and complex generics |
| Instant IDE autocomplete and safe multi-file refactoring | **Learning curve** for advanced concepts (`Protocol`, variance, `ParamSpec`) |
| Living, CI-checked documentation | **False sense of security**: static types cannot validate untrusted JSON/HTTP data at runtime |
| Faster onboarding for new teammates | **Untyped third-party libraries** sometimes require writing stubs or `cast()` (covered in Ch. 2) |

---

## 4. How It Works Under the Hood

Let's trace what happens inside CPython vs. a static type checker when you write a typed function:

1. **At Parse / Compile Time (CPython):**
   - CPython parses annotations (`: int`, `-> str`) into the AST.
   - In Python ≤ 3.13 (without `from __future__ import annotations`), CPython emits bytecode to evaluate those expressions immediately when `def` or `class` runs and stores the resulting objects in `__annotations__`.
   - With `from __future__ import annotations` (PEP 563), CPython skips evaluating the expressions and stores literal `str` objects in `__annotations__`.
   - In Python 3.14 (PEP 649/749), CPython stores an `__annotate__` closure that lazily evaluates annotations only if inspected.
   - **Crucially:** The function body's bytecode is **completely identical** whether type hints are present or absent. There is zero runtime type-check instruction inside `add_tax`.

2. **At Static Check Time (`mypy` / `pyright` / `ty`):**
   - The checker parses your `.py` files (and `.pyi` stubs from `typeshed` and `py.typed` packages) **without importing or executing your code**.
   - It builds a symbol table and control-flow graph, tracks the inferred type of every variable through `if`/`else` branches, and reports any mismatch.

---

## 5. Step-by-Step Code Examples

### Example 1: Static Errors vs. Runtime Behavior

Save this as `demo_static_vs_runtime.py` and run both `python` and `mypy`:

```python
def calculate_discount(price: float, percent: int) -> float:
    return price * (1 - percent / 100)

# Valid call
print("Valid:", calculate_discount(100.0, 20))

# Static type error: passing a string for `percent`
# mypy/pyright will catch this BEFORE the code runs.
# At runtime, Python only fails when `percent / 100` runs.
try:
    bad = calculate_discount(100.0, "20")  # type: ignore[arg-type]
except TypeError as exc:
    print("Runtime TypeError:", exc)
```

Notice two lessons here:
1. Without `# type: ignore[arg-type]`, `mypy` immediately flags `"20"` as `Argument 2 to "calculate_discount" has incompatible type "str"; expected "int"`.
2. Python did **not** reject `"20"` at the function boundary—it entered the function and crashed on `"20" / 100`.

### Example 2: Inspecting Annotations at Runtime

```python
from typing import get_type_hints

class Invoice:
    invoice_id: str
    amount_cents: int

    def mark_paid(self, reference: str) -> bool:
        return len(reference) > 0

print("Class __annotations__:", Invoice.__annotations__)
print("Method __annotations__:", Invoice.mark_paid.__annotations__)
print("Resolved hints:", get_type_hints(Invoice))
```

### Example 3: Forward References with `from __future__ import annotations`

```python
from __future__ import annotations
from typing import get_type_hints

class TreeNode:
    def __init__(self, value: int, left: TreeNode | None = None) -> None:
        self.value = value
        self.left = left

root = TreeNode(10, TreeNode(5))
print("Raw __annotations__:", TreeNode.__init__.__annotations__)
print("Resolved hints:", get_type_hints(TreeNode.__init__))
```

Notice that `TreeNode.__init__.__annotations__` contains **strings** (`'TreeNode | None'`), while `get_type_hints(TreeNode.__init__)` resolves them back to actual runtime types once `TreeNode` is defined.

---

## 6. Common Beginner Mistakes

1. **Thinking type hints validate user input at runtime:**
   Adding `age: int` to a function does **not** convert `"25"` to `25` or reject `"abc"` at runtime. Always validate external data (JSON, CLI, env vars) at system boundaries with Pydantic or explicit checks.
2. **Using legacy `typing.List` / `typing.Dict` / `typing.Optional` in new Python 3.10+ code:**
   Modern Python uses `list[int]`, `dict[str, int]`, and `int | None` directly—no `typing` import needed.
3. **Forgetting `py.typed` when publishing a library:**
   If you ship a typed package without an empty `py.typed` file, downstream users' `mypy`/`pyright` runs will ignore all your type hints.
4. **Running `mypy` with zero strictness flags and assuming "0 errors" means fully typed:**
   By default, `mypy` skips checking the body of any function that lacks annotations! Turn on `--strict` (or `disallow_untyped_defs = true`) for real protection.
5. **Using `from __future__ import annotations` blindly with runtime frameworks:**
   In Python ≤ 3.13, `from __future__ import annotations` turns annotations into strings, which can break runtime inspection inside local functions unless your framework supports it (Python 3.14's PEP 649/749 fixes this natively).

---

## 7. Real-World Usage

In a production Python backend (FastAPI + SQLAlchemy + Pydantic):
- **Static check time (CI):** `mypy --strict` or `pyright` runs on every pull request to verify that service functions, repository queries, and helper utilities agree on data shapes.
- **Runtime (Server):** FastAPI and Pydantic use `get_type_hints()` (and `Annotated` metadata) at startup to build JSON schemas, OpenAPI docs, and high-speed Rust validation pipelines (`pydantic-core`, covered in Ch. 7).
- **Third-party integrations:** You install `types-requests` or `boto3-stubs` (stub packages) for libraries that lack `py.typed`, and `typeshed` covers the Python standard library automatically.

---

## 8. Quick Cheat Sheet

| Concept | What It Means | Key Command / Syntax |
| :--- | :--- | :--- |
| **Static Type Checking** | Checking types without running code | `mypy --strict src/`, `pyright src/` |
| **Dynamic Type Checking** | Checking object capabilities at runtime | `type(x)`, `TypeError` on invalid op |
| **Gradual Typing** | Mix typed and untyped code safely | Untyped defaults to `Any` |
| **PEP 484 / 585 / 604** | Core hints / built-in generics / `X \| Y` | `list[int]`, `str \| None` |
| **PEP 561 (`py.typed`)** | Marker telling checkers a package is typed | Empty `py.typed` file in package |
| **`.pyi` & `typeshed`** | Signature-only stub files & stdlib stubs | `def f(x: int) -> str: ...` |
| **Runtime Inspection** | Reading hints as data in Python | `obj.__annotations__`, `get_type_hints(obj)` |
| **Deferred Evaluation** | Avoid evaluating hints until needed | `from __future__ import annotations`, PEP 649/749 |

---

## 9. Practice Exercises

1. **Predict Runtime vs. Static Behavior:** Look at the code below. What will `mypy --strict` say? What will `python3` print when you run it?

```python
def double_it(n: int) -> int:
    return n * 2

print(double_it("ha"))
```

2. **Inspect `__annotations__` vs. `get_type_hints`:** Write a small script with `from __future__ import annotations` and a function `def make_tag(name: str, count: int) -> dict[str, int]: ...`. Print both `make_tag.__annotations__` and `get_type_hints(make_tag)`, and observe the difference in types of the dictionary values.
3. **Spot the Missing `py.typed`:** You just published a library `fastmath` with complete PEP 585/604 type hints, but a colleague says `mypy` treats `fastmath.mean` as `Any` and complains `Cannot find implementation or library stub for module named "fastmath"`. What single file did you forget to include in the `fastmath/` package directory?

---

## 10. Mastery Checkpoint

Before moving on to Chapter 2, make sure you can answer **yes** to every item:

- [ ] Can I explain the difference between **static** and **dynamic** type checking using an everyday analogy?
- [ ] Do I understand why **gradual typing** lets typed and untyped Python coexist?
- [ ] Can I prove why **type hints are not enforced at runtime** by CPython?
- [ ] Do I know the roles of **PEP 484**, **PEP 585**, **PEP 604**, **PEP 649/749**, and **PEP 695**?
- [ ] Can I explain what **`mypy`**, **`pyright`**, **`ty`**, and **`pyrefly`** do, and why **`--strict`** matters?
- [ ] Do I know what **`py.typed` (PEP 561)**, **`.pyi` stub files**, and **`typeshed`** are for?
- [ ] Can I explain how **`__annotations__`**, **`get_type_hints()`**, and **deferred annotation evaluation** work?

---

> **Next:** [Chapter 2: Type System Basics →](./ch02-type-system-basics.md)
