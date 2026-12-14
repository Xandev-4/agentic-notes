# Python → Backend → GenAI → Agentic AI

**Master Curriculum Syllabus & Topic Checklist**  
*A Complete 17-Phase Technical Roadmap*  
*158 Chapters, Core Subtopics, Capstone Specifications, and Learning Objectives*

> Official Study Guide and Topic Checklist.  
> Covers Foundations, CPython and Interpreter Internals, the GIL and `asyncio`, Type Hints and Pydantic, Python Runtime and Standard Library, Databases, FastAPI/Django/Flask Architecture, Transformers, Vector Search (RAG), and Multi-Agent Loops.

---

## Curriculum Overview and Execution Blueprint

### Executive Summary

The Python → Backend → GenAI → Agentic AI curriculum is a comprehensive, 17-phase engineering track designed to take a developer from foundational concepts to Senior AI Backend Engineer. It spans 158 modular chapters, 17 capstone software deliverables, CPython and interpreter internals, the GIL and the `asyncio` event loop, a full type-hint and Pydantic layer, distributed backend systems, Transformer architectures, vector retrieval pipelines, autonomous multi-agent loops, and enterprise production operations. Because Python is the native language of the AI ecosystem, the whole path stays on one language from the first `print()` call to the last deployed agent platform.

### Master Status Matrix Across All 17 Phases

- [ ] **Phase 0**: Python Environment Foundations (7 chapters) — `CPython, venv, pip, uv`
- [ ] **Phase 1**: Python Programming Fundamentals (12 chapters) — `Types, Coercion, Collections, Functions`
- [ ] **Phase 2**: Objects and CPython Internals (7 chapters) — `Data Model, Descriptors, GC, Closures`
- [ ] **Phase 3**: Advanced Python (9 chapters) — `Iterators, Generators, Imports, Metaprogramming`
- [ ] **Phase 4**: Concurrency and asyncio (9 chapters) — `Threads, GIL, Processes, Event Loop`
- [ ] **Phase 5**: Type Hints and Pydantic (8 chapters) — `Typing, Generics, Protocols, Pydantic`
- [ ] **Phase 6**: Professional Software Engineering (8 chapters) — `Architecture, pytest, Ruff, Git, CI`
- [ ] **Phase 7**: Networking and Web Protocols (8 chapters) — `TCP/IP, DNS, HTTP, TLS, Auth`
- [ ] **Phase 8**: Runtime and Stdlib Internals (9 chapters) — `CPython, I/O, Subprocess, Profiling`
- [ ] **Phase 9**: SQL, MongoDB and Redis (11 chapters) — `PostgreSQL, SQLAlchemy, MongoDB, Redis`
- [ ] **Phase 10**: Backend Frameworks (12 chapters) — `FastAPI, Django, Flask, Auth`
- [ ] **Phase 11**: Advanced Backend and Production (10 chapters) — `Celery, WebSockets, Docker, OTel`
- [ ] **Phase 12**: AI Foundations and LLM Internals (10 chapters) — `NumPy, PyTorch, Tokens, Attention, Sampling`
- [ ] **Phase 13**: LLM Application Engineering (9 chapters) — `SDKs, Streaming, Tools, Structured Output`
- [ ] **Phase 14**: RAG and Knowledge Retrieval (9 chapters) — `Chunking, pgvector, Hybrid Search`
- [ ] **Phase 15**: Agentic AI Engineering (12 chapters) — `ReAct, LangGraph, MCP, Memory`
- [ ] **Phase 16**: Production AI Systems (8 chapters) — `Gateways, Workers, Evals, Multi-Tenancy`

### The 10-Point Pedagogical Framework

Every chapter in this curriculum is meant to be studied against the Master Instruction 10-Point Standard:

1. **Introduction**: High-level context, historical motivation, and the architectural problem statement.
2. **Prerequisites**: Explicit conceptual dependencies required before reading.
3. **Conceptual Explanation**: Progression from intuitive real-world analogies to technical precision.
4. **Internal Working**: CPython object layouts, bytecode, the GIL, `asyncio` loop mechanics, and algorithms.
5. **Practical Implementation**: Full runnable, tested code with line-by-line explanation.
6. **Common Mistakes**: Pitfalls, antipatterns, edge cases, and debugging strategies.
7. **Real-World Applications**: Enterprise backend, microservice, and AI production context.
8. **Revision Material**: Concise summaries, comparison tables, and quick-reference cheat sheets.
9. **Practice Exercises**: Conceptual reasoning, predict-the-output tests, and coding assignments.
10. **Mastery Checkpoint**: Self-assessment verification criteria before progressing.

---

## Phase 0: Python Environment and Development Foundations

**Status:** UPCOMING  
**Curriculum Goal:** Understand Python, its interpreters and implementations, and how to establish a professional development workflow.

### Chapter 1: Introduction to Python
- [ ] What is programming?
- [ ] What is a programming language?
- [ ] What is Python?
- [ ] Why was Python created (Guido van Rossum, 1991)?
- [ ] Python’s design philosophy (the Zen of Python, `import this`).
- [ ] Readability, "batteries included", and one obvious way to do it.
- [ ] Python vs JavaScript vs Java vs C++.
- [ ] Python Enhancement Proposals and the PEP process (PEP 1, PEP 8, PEP 20).
- [ ] Governance: the Python Software Foundation and the Steering Council.
- [ ] The Python 2 to Python 3 transition and why it mattered.
- [ ] The annual release cycle and support windows.
- [ ] Interpreted vs compiled vs bytecode-compiled languages.
- [ ] Dynamically typed vs statically typed languages.
- [ ] Strong vs weak typing (why Python is strongly and dynamically typed).
- [ ] Python use cases (backend, data, AI/ML, automation, scripting, DevOps, education).

### Chapter 2: Interpreters, Implementations and Runtimes
- [ ] Language specification vs implementation.
- [ ] CPython as the reference implementation.
- [ ] PyPy and tracing JIT compilation.
- [ ] MicroPython and CircuitPython for embedded devices.
- [ ] GraalPy, Jython, IronPython overview.
- [ ] Pyodide and Python on WebAssembly.
- [ ] Free-threaded CPython builds (PEP 703) overview.
- [ ] The experimental CPython JIT (PEP 744) overview.
- [ ] Standard library vs third-party packages.
- [ ] Language features vs implementation-specific behaviour (`sys.implementation`).
- [ ] Platform differences: Linux, macOS, Windows, WSL.
- [ ] Choosing an implementation.

### Chapter 3: Installing and Configuring Python
- [ ] Python release lines (feature, bugfix, security-only, end-of-life).
- [ ] Installing with python.org installers, `uv python install`, `pyenv`, system packages, or `conda`.
- [ ] Why you must not build projects on the OS system Python.
- [ ] `python` vs `python3` vs the `py` launcher on Windows.
- [ ] Understanding the `python` executable and `sys.executable`.
- [ ] `PATH` and environment variables.
- [ ] Checking versions (`python --version`, `sys.version_info`).
- [ ] Running code with `python file.py`, `python -m module`, and `python -c`.
- [ ] The REPL and the modern interactive REPL.
- [ ] IPython and Jupyter, and when not to use notebooks.
- [ ] Interactive vs script execution and `if __name__ == "__main__"`.
- [ ] Useful interpreter flags (`-i`, `-u`, `-O`, `-X dev`, `-W error`, `-X importtime`).
- [ ] Choosing an editor (VS Code with Python extension, PyCharm, Neovim awareness).

### Chapter 4: Understanding the Python Interpreter
- [ ] What happens when you run `python script.py`?
- [ ] Source code, encoding, and UTF-8 by default.
- [ ] Tokenization and the PEG parser (PEP 617).
- [ ] Abstract Syntax Tree introduction (the `ast` module).
- [ ] Compilation to bytecode and code objects.
- [ ] `.pyc` files and `__pycache__`.
- [ ] The `dis` module and reading bytecode.
- [ ] The CPython evaluation loop and the stack-machine model.
- [ ] The specializing adaptive interpreter (PEP 659) introduction.
- [ ] Experimental JIT introduction.
- [ ] Call stack, frames, and the heap introduction.
- [ ] Syntax errors vs runtime errors vs exceptions.
- [ ] Reading tracebacks line by line.
- [ ] Inspecting the interpreter with `-X` options and `sys` introspection (introduction).

### Chapter 5: Terminal Fundamentals
- [ ] What is a shell?
- [ ] Shell vs terminal.
- [ ] `bash`, `zsh`, `fish`, and PowerShell overview.
- [ ] Commands and arguments.
- [ ] Current working directory.
- [ ] Absolute vs relative paths.
- [ ] Creating and navigating directories.
- [ ] File operations.
- [ ] Running Python scripts from the terminal.
- [ ] Exit codes (`$?` and `sys.exit`).
- [ ] Standard input, output, and error.
- [ ] Environment variables in the shell.
- [ ] Pipes and redirection.
- [ ] `which`, `type`, and finding what actually runs.
- [ ] Windows Terminal and WSL basics.

### Chapter 6: Packages, Virtual Environments and Package Managers
- [ ] What is a module? A package? A library?
- [ ] Distribution package vs import package.
- [ ] What is PyPI (index and registry)?
- [ ] `pip` basics: `install`, `uninstall`, `list`, `show`, `freeze`.
- [ ] Why virtual environments exist (dependency isolation).
- [ ] `venv`, activation, and `site-packages`.
- [ ] `python -m pip` vs bare `pip`.
- [ ] `requirements.txt` and constraints files.
- [ ] `pyproject.toml` (PEP 518 and PEP 621).
- [ ] Modern tools: `uv`, Poetry, PDM, Hatch (`pipenv` and `conda` awareness).
- [ ] Lock files, hashes, and reproducibility.
- [ ] Version specifiers (PEP 440: `==`, `>=`, `~=`).
- [ ] Wheels vs source distributions and build backends.
- [ ] `pipx` and `uvx` for isolated command-line tools.
- [ ] Dependency conflicts and resolvers.
- [ ] Optional dependencies, extras, and dependency groups (PEP 735).
- [ ] Supply-chain security basics (`pip-audit`, hash checking, typosquatting).

### Chapter 7: Modern Python Project Setup
- [ ] Project directory structure: `src` layout vs flat layout.
- [ ] `pyproject.toml` metadata: `name`, `version`, `requires-python`, `dependencies`.
- [ ] Entry points and `[project.scripts]`.
- [ ] Python version pinning (`.python-version`, `requires-python`).
- [ ] Lock files and reproducibility.
- [ ] `.gitignore` for Python projects.
- [ ] Environment configuration (`.env`, `python-dotenv`, `pydantic-settings` introduction).
- [ ] EditorConfig.
- [ ] Ruff (lint and format) introduction.
- [ ] `pre-commit` introduction.
- [ ] Task runners (`Makefile`, `just`, `nox`, `uv run`).
- [ ] Editable installs (`pip install -e`, `uv sync`).

### Phase 0 Practical Milestone & Capstone Deliverables
Create a clean Python project with:
- [ ] A `src`-layout project structure with `src` and `tests` directories.
- [ ] A complete `pyproject.toml`.
- [ ] At least two external dependencies.
- [ ] Entry points or scripts for `start` and `dev`.
- [ ] A runnable Python application (CLI).
- [ ] A `README`.
- [ ] Explain the entire execution and dependency installation process.

---

## Phase 1: Python Programming Fundamentals

**Status:** UPCOMING  
**Curriculum Goal:** Build strong Python fundamentals without leaving conceptual gaps.

### Chapter 1: Variables, Names and Assignment
- [ ] What is a variable? Names bound to objects, not boxes holding values.
- [ ] The assignment statement and name binding.
- [ ] Dynamic typing.
- [ ] Naming conventions (PEP 8: `snake_case`, `UPPER_CASE`, `PascalCase`).
- [ ] Reserved keywords and soft keywords (`match`, `case`, `type`).
- [ ] Multiple assignment and tuple unpacking.
- [ ] Chained assignment.
- [ ] Extended unpacking (`a, *rest = items`).
- [ ] The walrus operator (`:=`).
- [ ] Swapping variables.
- [ ] Identity vs equality (`is` vs `==`).
- [ ] `id()` and object identity.
- [ ] Mutability vs immutability; rebinding vs mutation.
- [ ] Aliasing and shared references.
- [ ] `type()` and `isinstance()`.
- [ ] Constants by convention and `typing.Final` introduction.

### Chapter 2: Built-in Scalar Types and Values
- [ ] `int` and arbitrary-precision integers.
- [ ] `float` and IEEE 754 doubles.
- [ ] Floating-point precision problems.
- [ ] `decimal.Decimal` and `fractions.Fraction`.
- [ ] `math.isclose` and safe float comparison.
- [ ] `complex` numbers.
- [ ] `nan` and `inf`.
- [ ] `sys.maxsize` and `sys.float_info`.
- [ ] `bool` as a subclass of `int`.
- [ ] `None` and `NoneType`.
- [ ] `str` and `bytes` overview.
- [ ] Small-integer caching and string interning.
- [ ] Truthy and falsy values.
- [ ] Immutability of scalars.
- [ ] The numeric tower (`numbers` ABCs) introduction.
- [ ] Integer-to-string conversion limits (security).

### Chapter 3: Type Conversion and Coercion
- [ ] Explicit conversion (`int()`, `float()`, `str()`, `bool()`, `list()`, `tuple()`, `set()`).
- [ ] Implicit numeric promotion.
- [ ] No implicit `str`/`int` coercion and `TypeError`.
- [ ] Truthiness protocol: `__bool__` and `__len__`.
- [ ] `__str__` vs `__repr__`.
- [ ] `__int__`, `__float__`, and `__index__`.
- [ ] Parsing numbers from strings and handling `ValueError`.
- [ ] Rounding: `round()` with banker’s rounding, `floor`, `ceil`, `trunc`.
- [ ] Comparing across types.
- [ ] Coercion puzzles (`True + True`, `0.1 + 0.2`, `"5" * 3`).
- [ ] LBYL vs EAFP for conversions.
- [ ] Best practices for avoiding conversion bugs.

### Chapter 4: Operators
- [ ] Arithmetic operators.
- [ ] True division `/`, floor division `//`, modulo `%`, and `divmod`.
- [ ] Floor division and modulo semantics with negative numbers.
- [ ] Exponentiation `**` and three-argument `pow()`.
- [ ] Comparison operators and chained comparisons.
- [ ] Logical operators `and`, `or`, `not` (they return operands).
- [ ] Short-circuit evaluation.
- [ ] Membership operators `in` and `not in`.
- [ ] Identity operators `is` and `is not`.
- [ ] Augmented assignment and in-place semantics (`+=` on lists vs tuples).
- [ ] Bitwise operators.
- [ ] Matrix multiplication operator `@`.
- [ ] Conditional expressions (ternary).
- [ ] Operator precedence and associativity.
- [ ] The `operator` module.
- [ ] Operator overloading preview.

### Chapter 5: Strings and Text
- [ ] String creation: quotes, triple quotes, raw strings.
- [ ] Indexing, slicing, negative indices, and step slicing.
- [ ] Immutability.
- [ ] Concatenation and `str.join`.
- [ ] f-strings, the format-spec mini-language, and the `=` specifier.
- [ ] `str.format` and `%` formatting.
- [ ] Template strings (t-strings, PEP 750) awareness.
- [ ] String methods (`split`, `strip`, `replace`, `startswith`, `find`, `partition`, `casefold`).
- [ ] Unicode and code points (`ord`, `chr`).
- [ ] `str` vs `bytes`; `encode` and `decode`.
- [ ] UTF-8 and error handlers (`errors="replace"`).
- [ ] Normalization (`unicodedata`).
- [ ] Code points vs grapheme clusters.
- [ ] Escape sequences and multi-line text (`textwrap`).
- [ ] Performance of repeated string building.

### Chapter 6: Control Flow
- [ ] `if`, `elif`, `else`.
- [ ] Nested conditions.
- [ ] Truthiness-based conditions.
- [ ] Conditional expressions.
- [ ] Structural pattern matching with `match` and `case` (PEP 634).
- [ ] Pattern types: literal, capture, sequence, mapping, class, OR, guards.
- [ ] Guard clauses and early returns.
- [ ] Dispatch dictionaries as an alternative to long chains.
- [ ] `pass` and `...` (Ellipsis).
- [ ] Common logical mistakes.
- [ ] Indentation rules and `IndentationError`.

### Chapter 7: Loops and Iteration
- [ ] `for` loops and `range()`.
- [ ] `while` loops.
- [ ] `break`, `continue`, and the `else` clause on loops.
- [ ] `enumerate`, `zip` (with `strict=True`), `reversed`, `sorted`.
- [ ] Iterating strings, lists, dicts, sets, and files.
- [ ] Modifying a collection while iterating (pitfalls).
- [ ] Infinite loops and `while True`.
- [ ] Nested loops and `itertools.product`.
- [ ] Comprehensions introduction (list, dict, set).
- [ ] Generator expressions introduction.
- [ ] Loop complexity and Big-O.
- [ ] The iterator protocol preview.
- [ ] Loop variable scope leakage.
- [ ] `itertools` overview (`chain`, `islice`, `groupby`, `batched`, `pairwise`).

### Chapter 8: Lists and Tuples
- [ ] Creating lists.
- [ ] Indexing, slicing, and length.
- [ ] Mutating methods (`append`, `extend`, `insert`, `pop`, `remove`, `sort`, `reverse`, `clear`).
- [ ] Non-mutating alternatives (`sorted`, `reversed`, slicing, concatenation).
- [ ] Searching (`index`, `count`, `in`) and its cost.
- [ ] Sorting: `key=`, `reverse=`, stability, `functools.cmp_to_key`.
- [ ] Slice assignment and deletion.
- [ ] List comprehensions and nested comprehensions.
- [ ] Shallow vs deep copies (`copy.copy`, `copy.deepcopy`).
- [ ] Aliasing traps (`[[0] * 3] * 3`).
- [ ] Tuples: immutability, packing, and unpacking.
- [ ] Named tuples (`collections.namedtuple`, `typing.NamedTuple`).
- [ ] Lists as stacks and `collections.deque` as queues.
- [ ] `bisect` and `heapq`.
- [ ] The `array` module and when to use it.
- [ ] Dynamic array growth and amortised O(1) append.

### Chapter 9: Dictionaries and Sets
- [ ] Dict literals and `dict()`.
- [ ] Key access, `get`, `setdefault`, and `KeyError`.
- [ ] Hashability and the `__hash__` / `__eq__` contract.
- [ ] Insertion-order guarantee.
- [ ] Iterating keys, values, and items.
- [ ] Dict comprehensions.
- [ ] Merging (`|`, `|=`, `**` unpacking, `update`).
- [ ] `collections.defaultdict`, `Counter`, `OrderedDict`, `ChainMap`.
- [ ] Sets, uniqueness, and set algebra.
- [ ] `frozenset` and set comprehensions.
- [ ] Hash table internals preview.
- [ ] JSON with `json.dumps` and `json.loads`.
- [ ] Nested data structures.
- [ ] Read-only views with `types.MappingProxyType`.
- [ ] Shallow vs deep copies of nested dicts.
- [ ] Dictionary view objects.

### Chapter 10: Functions
- [ ] Why functions exist.
- [ ] `def`, `return`, and the implicit `None`.
- [ ] Parameters vs arguments.
- [ ] Positional, keyword, and default arguments.
- [ ] The mutable default argument trap.
- [ ] `*args` and `**kwargs`.
- [ ] Keyword-only (`*`) and positional-only (`/`) parameters.
- [ ] Argument unpacking in calls.
- [ ] Returning multiple values (tuples).
- [ ] Pure functions and side effects.
- [ ] The LEGB scope rule, `global`, and `nonlocal`.
- [ ] First-class functions.
- [ ] Higher-order functions (`map`, `filter`, `sorted(key=...)`).
- [ ] Lambda expressions and their limits.
- [ ] Docstrings (PEP 257) and `help()`.
- [ ] Closures introduction.
- [ ] Recursion, the recursion limit, and `sys.setrecursionlimit`.
- [ ] Function annotations introduction.
- [ ] Nested functions.
- [ ] Decorators introduction.

### Chapter 11: Error Handling
- [ ] What is an exception?
- [ ] Syntax errors vs exceptions.
- [ ] The exception hierarchy (`BaseException`, `Exception`, `OSError`, `LookupError`, `ArithmeticError`).
- [ ] Built-in types (`TypeError`, `ValueError`, `KeyError`, `IndexError`, `AttributeError`, `ImportError`).
- [ ] `try`, `except`, `else`, `finally`.
- [ ] Raising exceptions and bare `raise` for re-raising.
- [ ] Custom exception classes and hierarchies.
- [ ] Exception chaining (`raise ... from ...`, `__cause__`, `__context__`).
- [ ] Tracebacks and the `traceback` module.
- [ ] `ExceptionGroup` and `except*` (PEP 654).
- [ ] Exception notes (`add_note`).
- [ ] Context managers for cleanup preview.
- [ ] EAFP vs LBYL.
- [ ] `assert` and when not to use it.
- [ ] Why bare `except:` and swallowed exceptions are dangerous.
- [ ] The `warnings` module.
- [ ] Best practices.

### Chapter 12: Built-in Functions and Standard Library Introduction
- [ ] Core built-ins (`len`, `range`, `sum`, `min`, `max`, `any`, `all`, `abs`, `round`, `sorted`, `zip`, `enumerate`).
- [ ] Introspection built-ins (`dir`, `vars`, `help`, `type`, `isinstance`, `callable`, `getattr`).
- [ ] `math`, `random`, `statistics`, and `secrets`.
- [ ] `datetime`, `zoneinfo`, and `time`.
- [ ] `pathlib` vs `os.path`.
- [ ] `os`, `sys`, `shutil`, and a first look at `subprocess`.
- [ ] `json`, `csv`, and `tomllib`.
- [ ] `collections`, `itertools`, and `functools`.
- [ ] `argparse` and CLI basics (Typer and Click awareness).
- [ ] `logging` basics.
- [ ] `urllib` and `http` overview.
- [ ] File I/O: `open`, modes, encoding, and context managers.
- [ ] `typing` preview.
- [ ] Reading the standard library documentation and source.

### Phase 1 Practical Milestone & Capstone Deliverables
Include a progression from simple exercises to independent project implementation:
- [ ] CLI calculator.
- [ ] Expense tracker using a JSON file.
- [ ] Contact management CLI application.
- [ ] Text file analyzer (word frequency, line stats, encoding detection).
- [ ] Add `pytest` tests to at least two of the projects.

---

## Phase 2: Objects, the Data Model, and CPython Internals

**Status:** UPCOMING  
**Curriculum Goal:** Understand Python’s object model, name binding, memory behavior, and execution internals.

### Chapter 1: OOP Fundamentals
- [ ] Procedural vs object-oriented programming.
- [ ] Classes and instances; the `class` statement.
- [ ] `__init__` and `__new__`.
- [ ] Instance attributes vs class attributes.
- [ ] Methods and `self`.
- [ ] `@classmethod` and `@staticmethod`.
- [ ] Properties (`@property`, setters, deleters).
- [ ] `__repr__` and `__str__`.
- [ ] Encapsulation by convention: `_protected` and `__mangled` names.
- [ ] `__slots__`.
- [ ] Dataclasses (`field`, `frozen`, `slots`, `kw_only`, `__post_init__`).
- [ ] `attrs` awareness.
- [ ] Classes are objects; `type` as the default metaclass.
- [ ] Enums (`Enum`, `IntEnum`, `StrEnum`, `Flag`, `auto`).

### Chapter 2: OOP Principles in Python
- [ ] Encapsulation.
- [ ] Abstraction.
- [ ] Inheritance and `super()`.
- [ ] Method overriding.
- [ ] Polymorphism and duck typing.
- [ ] Multiple inheritance.
- [ ] The Method Resolution Order and C3 linearization.
- [ ] Cooperative multiple inheritance.
- [ ] Mixins.
- [ ] Abstract base classes (`abc.ABC`, `abstractmethod`).
- [ ] Protocols and structural subtyping introduction.
- [ ] Composition vs inheritance.
- [ ] Aggregation and association.
- [ ] Operator overloading through dunder methods in practice.
- [ ] Liskov substitution awareness.
- [ ] Interfaces by convention.

### Chapter 3: The Python Data Model
- [ ] Everything is an object: identity, type, and value.
- [ ] Special (dunder) methods overview.
- [ ] Object lifecycle: `__new__`, `__init__`, `__del__`.
- [ ] Attribute access: `__getattribute__`, `__getattr__`, `__setattr__`, `__delattr__`.
- [ ] The attribute lookup algorithm.
- [ ] Instance `__dict__` vs class `__dict__`.
- [ ] Descriptors: `__get__`, `__set__`, `__set_name__`.
- [ ] Data vs non-data descriptors.
- [ ] How plain functions become bound methods.
- [ ] `property`, `classmethod`, and `staticmethod` as descriptors.
- [ ] Container protocols: `__len__`, `__getitem__`, `__contains__`, `__iter__`.
- [ ] Callable objects with `__call__`.
- [ ] Comparison methods and `functools.total_ordering`.
- [ ] Hashing and equality.
- [ ] Numeric emulation and reflected operators (`__radd__`).
- [ ] The context-manager protocol.
- [ ] Introspection with `dir`, `vars`, and `inspect`.
- [ ] `__class_getitem__`.

### Chapter 4: Namespaces, Scope and Name Binding
- [ ] What is a namespace?
- [ ] Built-in, global, enclosing, and local namespaces.
- [ ] The LEGB rule.
- [ ] `global` and `nonlocal`.
- [ ] Names are bound at runtime, scopes are decided at compile time.
- [ ] Class body scope and its quirks.
- [ ] Comprehension scope.
- [ ] `locals()`, `globals()`, and `vars()`.
- [ ] Fast locals and why local lookups are quicker.
- [ ] `UnboundLocalError`.
- [ ] Late binding in closures (loops and lambdas).
- [ ] `import` as name binding.
- [ ] Module namespaces, `__name__`, and `__main__`.
- [ ] Explicit `self` and how bound methods carry it.
- [ ] `functools.partial` and method binding.
- [ ] `del` semantics.
- [ ] Deferred evaluation of annotations (PEP 649 and PEP 749).

### Chapter 5: Python Memory Management
- [ ] Memory allocation overview.
- [ ] Stack frames vs heap objects.
- [ ] Everything lives on the heap: the `PyObject` layout (refcount and type pointer).
- [ ] `sys.getsizeof` and its limits.
- [ ] Reference counting.
- [ ] `sys.getrefcount`.
- [ ] Reference cycles and the cyclic garbage collector.
- [ ] Generational collection, the `gc` module, thresholds, and `gc.collect`.
- [ ] `pymalloc`: arenas, pools, and blocks.
- [ ] Small-object allocator vs system `malloc`.
- [ ] Interning and the small-integer cache.
- [ ] Immortal objects (PEP 683).
- [ ] Weak references (`weakref`, `WeakValueDictionary`, `WeakSet`).
- [ ] Memory leaks in Python (globals, caches, closures, cycles with finalizers, C extensions).
- [ ] `__slots__` for memory savings.
- [ ] `tracemalloc` and snapshot diffs.
- [ ] `objgraph`, `pympler`, and `memray` awareness.
- [ ] The `resource` module and memory limits.
- [ ] Object lifetime and finalization.

### Chapter 6: Python Execution Internals
- [ ] Code objects (`co_code`, `co_consts`, `co_names`, `co_varnames`).
- [ ] Frames and the call stack.
- [ ] `dis` in depth.
- [ ] The evaluation loop and opcodes.
- [ ] The stack-machine model.
- [ ] The specializing adaptive interpreter and inline caches.
- [ ] Quickening and specialization of hot bytecode.
- [ ] The experimental JIT.
- [ ] Key-sharing dictionaries and inline attribute values.
- [ ] Zero-cost exceptions implementation.
- [ ] Recursion limit and `RecursionError`.
- [ ] The import system at run time: `sys.modules`, finders, loaders.
- [ ] `exec`, `eval`, and `compile`.
- [ ] AST exploration with the `ast` module.
- [ ] The GIL: what it protects.
- [ ] Subinterpreters (PEP 684 and PEP 734).
- [ ] Free-threaded build internals awareness (PEP 703).
- [ ] Debugging flags (`-X dev`, `-X showrefcount`).
- [ ] Reading the CPython source tree (`Objects`, `Python`, `Include`).

### Chapter 7: Closures, Decorators and Function Objects
- [ ] Function objects (`__name__`, `__doc__`, `__defaults__`, `__code__`, `__closure__`, `__wrapped__`).
- [ ] How closures work internally (cell objects).
- [ ] Free variables and `nonlocal`.
- [ ] Closure lifetime and memory.
- [ ] Late binding in loops.
- [ ] The decorator pattern.
- [ ] Writing decorators and `functools.wraps`.
- [ ] Decorators with arguments.
- [ ] Class-based decorators.
- [ ] Stacking decorators and evaluation order.
- [ ] Decorating methods and classes.
- [ ] Memoization: `functools.cache`, `lru_cache`, `cached_property`.
- [ ] Currying and `functools.partial`.
- [ ] `functools.singledispatch`.
- [ ] Function call overhead.
- [ ] Tail calls and why CPython does not eliminate them.

### Phase 2 Practical Milestone & Capstone Deliverables
Include experiments that let you observe Python internals instead of merely reading about them:
- [ ] Library management system using OOP (`dataclasses`, ABCs, properties, enums).
- [ ] Data model experiments (re-implement `property`, a simple `Enum`, and `isinstance` behaviour with descriptors and metaclass hooks).
- [ ] Memory behavior experiments (create, diagnose, and fix a leak with `tracemalloc` and `objgraph`; demonstrate a reference cycle collected by `gc`).
- [ ] Bytecode inspection exercises (compare `dis` output for equivalent code, observe adaptive specialization).
- [ ] A decorator toolkit (timing, retry, cache, call-counting) with full tests.

---

## Phase 3: Advanced Python Programming

**Status:** UPCOMING  
**Curriculum Goal:** Become comfortable writing idiomatic, maintainable, and professional Python.

### Chapter 1: Iterables and Iterators
- [ ] Iterable vs iterator.
- [ ] The iteration protocol: `__iter__` and `__next__`.
- [ ] `StopIteration`.
- [ ] `iter()` with a sentinel and `next()` with a default.
- [ ] Custom iterators.
- [ ] Lazy iteration.
- [ ] Built-in iterables.
- [ ] Unpacking and `*` with iterables.
- [ ] Iterator exhaustion pitfalls.
- [ ] `itertools` in depth (`tee`, `chain.from_iterable`, `accumulate`, `groupby`, `islice`, `count`, `cycle`, `batched`, `pairwise`).
- [ ] The legacy sequence protocol via `__getitem__`.
- [ ] `collections.abc`: `Iterable`, `Iterator`, `Sequence`.
- [ ] Iterator vs generator.

### Chapter 2: Generators
- [ ] What is a generator?
- [ ] Generator functions and `yield`.
- [ ] Suspension and resumption; frame state preserved.
- [ ] Generator expressions.
- [ ] Two-way communication with `send()`.
- [ ] Delegation with `yield from`.
- [ ] `throw()`, `close()`, and `GeneratorExit`.
- [ ] Return values from generators.
- [ ] Infinite sequences.
- [ ] Lazy pipelines.
- [ ] Memory efficiency.
- [ ] Generators as state machines.
- [ ] Generators as the historical basis of coroutines.
- [ ] Async generators introduction.
- [ ] Typing generators.

### Chapter 3: Comprehensions, Unpacking and Pythonic Idioms
- [ ] List, dict, and set comprehensions.
- [ ] Nested comprehensions and readability limits.
- [ ] Conditional clauses and the walrus operator in comprehensions.
- [ ] Generator expressions vs list comprehensions.
- [ ] Sequence unpacking and nested unpacking.
- [ ] Extended unpacking with `*rest`.
- [ ] `**` dict unpacking.
- [ ] `*` in function calls and literals.
- [ ] Unpacking in `for` loops.
- [ ] Dict merging idioms.
- [ ] Parameter patterns for clean APIs.
- [ ] Structural pattern matching as destructuring.
- [ ] Idiomatic (Pythonic) code and `import this`.
- [ ] Anti-patterns and code smells.

### Chapter 4: Modules, Packages and the Import System
- [ ] Why modules exist.
- [ ] `import`, `from ... import`, and aliases.
- [ ] Modules as objects: `__name__`, `__file__`, `__spec__`.
- [ ] Packages, `__init__.py`, and namespace packages.
- [ ] Absolute vs relative imports.
- [ ] `sys.path`, `PYTHONPATH`, and `site`.
- [ ] Module search and `importlib`.
- [ ] Finders, loaders, and `sys.meta_path`.
- [ ] Module caching with `sys.modules`.
- [ ] Circular imports and how to fix them.
- [ ] `__all__`.
- [ ] Import side effects and the `__main__` guard.
- [ ] `python -m` and `__main__.py`.
- [ ] `importlib.resources` and package data.
- [ ] `importlib.metadata` and entry points.
- [ ] Dynamic imports (`importlib.import_module`).
- [ ] Lazy imports (PEP 810) awareness and import time (`-X importtime`).
- [ ] Plugin architectures.
- [ ] Project layout and common import errors.

### Chapter 5: Functional Patterns and Context Managers
- [ ] Pure functions.
- [ ] Immutability: tuples, frozensets, frozen dataclasses.
- [ ] `map`, `filter`, and `functools.reduce`.
- [ ] `functools`: `partial`, `lru_cache`, `cache`, `singledispatch`, `wraps`, `total_ordering`.
- [ ] Function composition and pipelines.
- [ ] Currying and partial application.
- [ ] `operator.itemgetter`, `attrgetter`, `methodcaller`.
- [ ] Memoization.
- [ ] Retry and timing wrapper decorators.
- [ ] Callable objects.
- [ ] The `with` statement and the context-manager protocol (`__enter__`, `__exit__`).
- [ ] `contextlib`: `contextmanager`, `closing`, `suppress`, `ExitStack`, `redirect_stdout`.
- [ ] Exception handling inside `__exit__`.
- [ ] Parenthesized multi-item `with` statements.
- [ ] Async context managers preview.
- [ ] Resource-cleanup patterns.
- [ ] When not to be functional in Python.

### Chapter 6: Metaclasses, Descriptors and Metaprogramming
- [ ] Classes are objects created by `type`.
- [ ] `type(name, bases, namespace)`.
- [ ] Metaclasses: `__prepare__`, `__new__`, `__call__`.
- [ ] `__init_subclass__`.
- [ ] `__set_name__`.
- [ ] Descriptors revisited.
- [ ] Class decorators vs metaclasses.
- [ ] `__getattr__`-based proxies.
- [ ] `ABCMeta` internals, `__subclasshook__`, `__instancecheck__`.
- [ ] `inspect` and `typing.get_type_hints`.
- [ ] Dynamic attribute and class creation.
- [ ] Monkey patching and its dangers.
- [ ] `ast` manipulation and code generation.
- [ ] Case studies: Django models, SQLAlchemy, Pydantic.
- [ ] When to avoid metaprogramming.

### Chapter 7: Collections, Data Structures and Binary Data
- [ ] `collections`: `deque`, `defaultdict`, `Counter`, `OrderedDict`, `ChainMap`, `UserDict`.
- [ ] `heapq`, `bisect`, and the `queue` module.
- [ ] `array` and `memoryview`.
- [ ] `bytes` and `bytearray`.
- [ ] `struct` for binary packing.
- [ ] Endianness.
- [ ] `int.from_bytes` and `int.to_bytes`.
- [ ] `base64`, `binascii`, `hashlib`, `hmac`.
- [ ] `io.BytesIO` and `io.StringIO`.
- [ ] Implementing stacks, queues, linked lists, heaps, tries, and graphs.
- [ ] `graphlib.TopologicalSorter`.
- [ ] `sortedcontainers` awareness.
- [ ] Big-O of built-in structures.
- [ ] `copy`, `pickle` (and its security risks), `marshal`, `shelve`.
- [ ] `mmap` introduction.
- [ ] Advanced `enum` usage.

### Chapter 8: Regular Expressions
- [ ] Pattern matching.
- [ ] The `re` module: `match`, `search`, `fullmatch`, `findall`, `finditer`, `sub`, `split`, `compile`.
- [ ] Character classes.
- [ ] Quantifiers: greedy vs lazy.
- [ ] Groups and capturing; named groups `(?P<name>...)`.
- [ ] Backreferences.
- [ ] Lookahead and lookbehind.
- [ ] Flags (`re.I`, `re.M`, `re.S`, `re.X`, `re.A`).
- [ ] Raw strings for patterns.
- [ ] Match objects.
- [ ] `re.sub` with a callable replacement.
- [ ] Unicode and regex.
- [ ] Catastrophic backtracking and ReDoS.
- [ ] Possessive quantifiers and atomic groups.
- [ ] The third-party `regex` module awareness.
- [ ] Practical validation examples.
- [ ] When not to use regex (use `json`, `html.parser`, or a real parser).

### Chapter 9: Date, Time, Internationalisation and Utilities
- [ ] `datetime`: `date`, `time`, `datetime`, `timedelta`.
- [ ] Naive vs aware datetimes.
- [ ] UTC vs local time.
- [ ] `zoneinfo` and the IANA time zone database.
- [ ] ISO 8601 and `fromisoformat`.
- [ ] `time.time` vs `time.monotonic` vs `time.perf_counter`.
- [ ] `strftime` and `strptime`.
- [ ] Daylight saving time pitfalls.
- [ ] `dateutil`, `arrow`, and `pendulum` awareness.
- [ ] `locale`, `gettext`, and `Babel` awareness.
- [ ] `decimal` for money.
- [ ] `uuid` (including time-ordered UUIDs).
- [ ] `secrets` vs `random`.
- [ ] `hashlib`.
- [ ] `textwrap`, `string.Template`, `shlex`.

### Phase 3 Practical Milestone & Capstone Deliverables
Build a reusable Python utility library with:
- [ ] A `src` layout and a publish-ready `pyproject.toml`.
- [ ] Docstrings and type hints throughout.
- [ ] Higher-order wrappers (retry, memoize, debounce, throttle).
- [ ] Generators and custom iterators.
- [ ] Context managers (timer, temporary directory, resource guard).
- [ ] Configuration management.
- [ ] Unit tests with `pytest` and coverage.
- [ ] Package documentation.
- [ ] A built wheel and source distribution.

---
## Phase 4: Concurrency, Parallelism, and `asyncio`

**Status:** UPCOMING  
**Curriculum Goal:** Understand concurrent execution (threads, processes, the GIL, and the `asyncio` event loop) deeply enough to build efficient Python services and AI workloads.

### Chapter 1: Execution Models
- [ ] Sequential execution.
- [ ] Synchronous execution.
- [ ] Asynchronous execution.
- [ ] Concurrency vs parallelism.
- [ ] CPU-bound tasks.
- [ ] I/O-bound tasks.
- [ ] Blocking operations.
- [ ] Non-blocking operations.
- [ ] Latency vs throughput.
- [ ] Amdahl’s law and the limits of parallel speedup.
- [ ] Why concurrency bugs are hard (races, deadlocks).
- [ ] Python’s concurrency options at a glance: threads, processes, `asyncio`.

### Chapter 2: Threads and the Global Interpreter Lock
- [ ] `threading.Thread`, `start`, `join`, and daemon threads.
- [ ] What is the GIL and why does it exist?
- [ ] What the GIL protects (reference counts and interpreter state).
- [ ] The GIL switch interval (`sys.setswitchinterval`).
- [ ] GIL release during I/O and inside C extensions (NumPy, hashing, compression).
- [ ] Why threads help I/O-bound code but not CPU-bound pure Python.
- [ ] Thread-local storage (`threading.local`).
- [ ] Thread lifecycle, names, and exceptions in threads (`threading.excepthook`).
- [ ] Thread creation overhead.
- [ ] Free-threaded CPython (PEP 703) and its current status.
- [ ] Per-interpreter GIL (PEP 684) and `concurrent.interpreters` (PEP 734).
- [ ] Benchmark: CPU-bound work with threads vs processes.

### Chapter 3: Thread Synchronisation and Thread-Safe Design
- [ ] Race conditions.
- [ ] Atomicity in Python (why `counter += 1` is not atomic).
- [ ] `Lock` and `RLock`.
- [ ] `Semaphore` and `BoundedSemaphore`.
- [ ] `Event`, `Condition`, and `Barrier`.
- [ ] `queue.Queue`, `LifoQueue`, `PriorityQueue`.
- [ ] The producer-consumer pattern.
- [ ] Deadlocks, lock ordering, and livelock.
- [ ] Starvation.
- [ ] Lock timeouts.
- [ ] Thread-safe data structures.
- [ ] Immutability and message passing as alternatives to locks.
- [ ] Debugging hangs with `faulthandler` and `py-spy dump`.
- [ ] Thread safety expectations in free-threaded builds.

### Chapter 4: Multiprocessing and Process Pools
- [ ] `multiprocessing.Process`.
- [ ] Start methods: `fork`, `spawn`, `forkserver` (and platform defaults).
- [ ] `Pool`: `map`, `imap_unordered`, `starmap`.
- [ ] Inter-process communication: `Queue` and `Pipe`.
- [ ] Shared memory (`shared_memory`, `Value`, `Array`).
- [ ] `Manager` objects.
- [ ] The pickling requirement and its limits.
- [ ] The `if __name__ == "__main__"` guard.
- [ ] Process vs thread overhead.
- [ ] Fork safety and threads.
- [ ] Zombie processes and cleanup.
- [ ] The `subprocess` module: `run`, `Popen`, pipes, timeouts, and `shell=True` risks.
- [ ] Joblib, Dask, and Ray awareness.
- [ ] Process-based workers in services (`gunicorn`).

### Chapter 5: Executors and `concurrent.futures`
- [ ] The `concurrent.futures` API.
- [ ] `ThreadPoolExecutor`.
- [ ] `ProcessPoolExecutor`.
- [ ] `Future` objects.
- [ ] `submit`, `map`, `as_completed`, and `wait`.
- [ ] Exception propagation.
- [ ] Cancellation limits.
- [ ] Pool sizing.
- [ ] `executor.shutdown` and context-manager use.
- [ ] Bridging to `asyncio` (`run_in_executor`, `asyncio.to_thread`).
- [ ] Context propagation into worker threads.
- [ ] Pitfalls: nested pools and deadlocks.
- [ ] `InterpreterPoolExecutor` awareness.

### Chapter 6: Coroutines and `asyncio` Fundamentals
- [ ] What is a coroutine? Coroutine functions vs coroutine objects.
- [ ] `async def` and `await`.
- [ ] Awaitables: coroutines, `Task`s, and `Future`s.
- [ ] `asyncio.run`.
- [ ] Tasks and `asyncio.create_task`.
- [ ] `asyncio.gather` vs `TaskGroup`.
- [ ] Sequential vs concurrent awaiting.
- [ ] `asyncio.sleep` vs `time.sleep` (the blocking trap).
- [ ] Forgetting to `await` (the never-awaited warning).
- [ ] Async iterators and `async for`.
- [ ] Async context managers and `async with`.
- [ ] Async comprehensions.
- [ ] Async generators.
- [ ] The function-colouring problem.
- [ ] Debug mode (`PYTHONASYNCIODEBUG`, `-X dev`).
- [ ] Mixing sync and async code.
- [ ] Structured concurrency introduction.

### Chapter 7: The `asyncio` Event Loop Internals
- [ ] What is an event loop?
- [ ] Selector-based loops: `select`, `epoll`, `kqueue`, and IOCP (Proactor on Windows).
- [ ] The ready queue and scheduled timers (`call_soon`, `call_later`).
- [ ] How `await` suspends: coroutine `send`, `Future` callbacks, and `Task` stepping.
- [ ] Transports and protocols vs the streams API.
- [ ] Streams: `open_connection` and `start_server`.
- [ ] The loop thread and thread safety (`call_soon_threadsafe`).
- [ ] Blocking the event loop and slow-callback warnings.
- [ ] Measuring event loop lag.
- [ ] `uvloop` and event loop policies.
- [ ] The default executor for blocking calls.
- [ ] `asyncio.Runner` and multiple loops.
- [ ] Eager task execution.
- [ ] Comparison with the Node.js and libuv event loop.

### Chapter 8: Advanced Async Patterns
- [ ] `asyncio.TaskGroup` and `ExceptionGroup`.
- [ ] `asyncio.timeout` and `wait_for`.
- [ ] Cancellation: `CancelledError`, `task.cancel`, and shielding.
- [ ] Handling cancellation correctly (never swallow it).
- [ ] Retries with exponential backoff and jitter (`tenacity`, `backoff`).
- [ ] Concurrency limits with `Semaphore`.
- [ ] `asyncio.Lock`, `Event`, `Condition`, `Barrier`.
- [ ] `asyncio.Queue` and worker pools.
- [ ] Producer-consumer pipelines.
- [ ] Rate limiting (token bucket, `aiolimiter`).
- [ ] Async generator pipelines.
- [ ] Race conditions in async code (check-then-act across `await`s).
- [ ] `contextvars` and request-scoped context.
- [ ] Graceful shutdown with signal handlers.
- [ ] Backpressure with bounded queues.
- [ ] `anyio` and `trio` structured-concurrency awareness.
- [ ] Testing async code (`pytest-asyncio`, `anyio`).
- [ ] Error aggregation.

### Chapter 9: Choosing the Right Execution Model
- [ ] Async I/O with `asyncio`.
- [ ] Threads.
- [ ] Processes.
- [ ] Subinterpreters.
- [ ] Free-threaded Python.
- [ ] Native extensions that release the GIL (NumPy, Cython, Rust via PyO3).
- [ ] Background workers (Celery, Arq, Dramatiq).
- [ ] External job queues.
- [ ] HTTP requests.
- [ ] Database access.
- [ ] File processing.
- [ ] CPU-intensive computation.
- [ ] LLM API calls.
- [ ] Embedding generation.
- [ ] Image processing.
- [ ] Streaming data.
- [ ] `gunicorn` and `uvicorn` worker models.
- [ ] Decision matrix and benchmarking methodology.

### Phase 4 Practical Milestone & Capstone Deliverables
Build an asynchronous HTTP client and crawler with concurrency limits, retries, timeouts, cancellation, and performance comparisons against sequential, threaded, multiprocessing, and `asyncio` implementations:
- [ ] Concurrency limiter.
- [ ] Retry with exponential backoff and jitter.
- [ ] Per-request timeouts.
- [ ] Cancellation with `TaskGroup` and `asyncio.timeout`.
- [ ] Benchmark report (include free-threaded results if the build is available).

---

## Phase 5: Type Hints and Runtime Validation

**Status:** UPCOMING  
**Curriculum Goal:** Master Python’s type system as the type layer of a professional Python codebase.

### Chapter 1: Why Type Hints
- [ ] Static vs dynamic type checking.
- [ ] Gradual typing.
- [ ] Type hints are not enforced at runtime.
- [ ] PEP 484 and the family of typing PEPs.
- [ ] Benefits: tooling, refactoring, documentation.
- [ ] Type checkers: `mypy`, `pyright`, and newer Rust-based checkers.
- [ ] `py.typed` and PEP 561.
- [ ] Stub files (`.pyi`) and `typeshed`.
- [ ] Running a type checker and strictness flags.
- [ ] Annotations at runtime (`__annotations__`, `get_type_hints`).
- [ ] Deferred annotation evaluation (`from __future__ import annotations`, PEP 649).
- [ ] Trade-offs of typed Python.

### Chapter 2: Type System Basics
- [ ] Annotating variables and functions.
- [ ] Type inference.
- [ ] Built-in generics: `list[int]`, `dict[str, int]`, `tuple[int, ...]`.
- [ ] `Any`, `object`, `Never`, `NoReturn`, and `None`.
- [ ] Optional and union syntax (`X | None`).
- [ ] `Literal`.
- [ ] `Final` and `ClassVar`.
- [ ] `TypeAlias` and the `type` statement (PEP 695).
- [ ] `Callable`.
- [ ] `Annotated`.
- [ ] `cast` and `TYPE_CHECKING`.
- [ ] `# type: ignore` and its cost.
- [ ] Abstract types in signatures: `Sequence`, `Mapping`, `Iterable`.

### Chapter 3: Functions, Type Narrowing and Protocols
- [ ] Function signatures with defaults, `*args`, and `**kwargs`.
- [ ] `Unpack` with `TypedDict` for keyword arguments.
- [ ] Overloads with `@overload`.
- [ ] Narrowing: `isinstance`, `is None`, truthiness, `in`, `callable`.
- [ ] `TypeGuard` and `TypeIs`.
- [ ] `assert_never` and exhaustiveness checking.
- [ ] Discriminated unions with `Literal` tags.
- [ ] Narrowing with `match`.
- [ ] Control-flow analysis.
- [ ] Structural typing with `Protocol` and `runtime_checkable`.
- [ ] Nominal vs structural typing.
- [ ] The `Self` type.
- [ ] `@final` and `@override`.

### Chapter 4: Generics
- [ ] Why generics exist.
- [ ] `TypeVar` and the PEP 695 syntax (`def f[T](x: T) -> T`).
- [ ] Generic classes.
- [ ] Bounds and constraints.
- [ ] `ParamSpec` and `Concatenate` for typing decorators.
- [ ] `TypeVarTuple`.
- [ ] Variance: covariant, contravariant, invariant.
- [ ] Default type parameters (PEP 696).
- [ ] Generic protocols.
- [ ] Generic type aliases.
- [ ] Inference pitfalls.
- [ ] Typing common decorator patterns.

### Chapter 5: Advanced Typing
- [ ] `TypedDict` (`Required`, `NotRequired`, `ReadOnly`).
- [ ] `NamedTuple` and `dataclass` typing.
- [ ] `dataclass_transform`.
- [ ] `NewType`.
- [ ] Nominal-style (branded) patterns.
- [ ] `LiteralString`.
- [ ] Recursive types.
- [ ] Typing `__getattr__` and dynamic attributes.
- [ ] Stub generation (`stubgen`).
- [ ] `typing_extensions`.
- [ ] Gradual migration strategies for untyped codebases.
- [ ] Typing third-party libraries and `types-*` packages.
- [ ] Type checker plugin awareness.
- [ ] Limits of the type system.

### Chapter 6: Classes, Dataclasses and Typed OOP
- [ ] Typing class attributes.
- [ ] `__slots__` and typing.
- [ ] Dataclasses: `field`, `frozen`, `slots`, `kw_only`, `InitVar`, `__post_init__`.
- [ ] Dataclass ordering and hashing.
- [ ] `attrs` and `msgspec` awareness.
- [ ] Enum typing.
- [ ] ABCs vs Protocols.
- [ ] Generic base classes.
- [ ] Typed properties and descriptors.
- [ ] `typing.NamedTuple`.
- [ ] Mixins and typing.
- [ ] Typed `__init_subclass__`.
- [ ] Structural subtyping in practice.

### Chapter 7: Runtime Validation with Pydantic
- [ ] Why type hints are not enforced at runtime.
- [ ] Why runtime validation is necessary at system boundaries.
- [ ] Pydantic v2 `BaseModel`.
- [ ] Fields, defaults, and `Field()` constraints.
- [ ] Validation vs parsing and coercion; strict mode.
- [ ] Validators (`field_validator`, `model_validator`).
- [ ] `TypeAdapter`.
- [ ] Serialization: `model_dump`, `model_dump_json`, aliases, computed fields.
- [ ] Discriminated unions.
- [ ] Generic models.
- [ ] Settings management with `pydantic-settings`.
- [ ] Error handling and `ValidationError` formatting.
- [ ] JSON Schema generation.
- [ ] Performance and the Rust core (`pydantic-core`).
- [ ] Alternatives: `msgspec`, `attrs` with `cattrs`, plain `dataclasses`.
- [ ] Typed HTTP client wrappers.
- [ ] Environment variable validation.

### Chapter 8: Typing Tooling and Configuration
- [ ] `mypy` configuration (`strict`, per-module overrides).
- [ ] `pyright` and Pylance configuration.
- [ ] Typing configuration in `pyproject.toml`.
- [ ] Type checking in CI.
- [ ] Ruff rules for typing (`ANN`, `TCH`, `UP`).
- [ ] Incremental adoption.
- [ ] Monorepo typing basics.
- [ ] Type checking tests.
- [ ] Shipping `py.typed` and stub packages.
- [ ] Debugging type errors with `reveal_type`.
- [ ] Editor integration.
- [ ] Runtime type checking awareness (`beartype`, `typeguard`).

### Phase 5 Practical Milestone & Capstone Deliverables
Add full type hints to the Phase 3 utility library and harden it with runtime validation:
- [ ] Strict `mypy` or `pyright` configuration.
- [ ] Generics, `Protocol`, and `ParamSpec` for the decorators.
- [ ] Discriminated unions for result and error types.
- [ ] Pydantic-based runtime validation for configuration.
- [ ] A shipped `py.typed` marker.
- [ ] Tests, including type-level tests.
- [ ] Type checking in CI.

---

## Phase 6: Professional Python Software Engineering

**Status:** UPCOMING  
**Curriculum Goal:** Learn how production-quality Python projects are organized, tested, maintained, and distributed.

### Chapter 1: Project Architecture
- [ ] Single-file vs multi-module applications.
- [ ] Separation of concerns.
- [ ] Layered architecture introduction.
- [ ] Domain logic.
- [ ] Infrastructure logic.
- [ ] Configuration boundaries.
- [ ] Project directory design (`src` layout).
- [ ] Avoiding tightly coupled code.
- [ ] Dependency inversion introduction.
- [ ] Avoiding circular imports through architecture.
- [ ] `__init__.py` re-exports and their trade-offs.
- [ ] Package vs module granularity.
- [ ] Ports and adapters awareness.

### Chapter 2: Dependency Management and Packaging
- [ ] `pip`, `uv`, Poetry, PDM, and Hatch compared.
- [ ] `pyproject.toml` in depth.
- [ ] Lock files and reproducible installs (`uv sync --frozen`, `pip-compile`).
- [ ] Version specifiers (PEP 440), semantic versioning vs calendar versioning.
- [ ] Optional dependencies and dependency groups.
- [ ] Workspaces (`uv` workspaces) and monorepos.
- [ ] Dependency conflicts and resolvers.
- [ ] `pip-audit`, vulnerability scanning, Dependabot, and Renovate.
- [ ] Build backends: wheels vs sdists.
- [ ] Building and publishing (`uv build`, `twine`, PyPI trusted publishing).
- [ ] Private package indexes.
- [ ] Namespace packages.
- [ ] Versioning and changelogs.
- [ ] Entry points and plugins.

### Chapter 3: Configuration and Environment Variables
- [ ] Configuration files (TOML, YAML, JSON, INI).
- [ ] Environment variables (`os.environ`).
- [ ] Secrets and secret managers.
- [ ] `.env` files and `python-dotenv`.
- [ ] `pydantic-settings` and validation.
- [ ] Development vs production configuration.
- [ ] The twelve-factor app.
- [ ] Secure configuration practices.
- [ ] Configuration precedence layering (defaults, file, environment, CLI).
- [ ] Feature flags.
- [ ] Never commit secrets; secret scanning.
- [ ] `tomllib` and TOML writing.

### Chapter 4: Logging and Debugging
- [ ] `logging` vs `print`.
- [ ] Loggers, handlers, formatters, levels, and propagation.
- [ ] `logging.config.dictConfig`.
- [ ] Structured logging (`structlog`, JSON formatters, `loguru` awareness).
- [ ] Correlation IDs with `contextvars`.
- [ ] Tracebacks and `logging.exception`.
- [ ] `pdb`, `breakpoint()`, and `PYTHONBREAKPOINT`.
- [ ] The VS Code and PyCharm debuggers.
- [ ] `faulthandler`.
- [ ] Remote debugging (`debugpy` and attach-to-process awareness).
- [ ] CPU profiling: `cProfile`, `pstats`, `snakeviz`, `py-spy`, `pyinstrument`, `scalene`.
- [ ] Memory profiling: `tracemalloc` and `memray`.
- [ ] Debugging workflows.
- [ ] `warnings` and `-W error`.
- [ ] Logging pitfalls (eager formatting, logging secrets).

### Chapter 5: Testing
- [ ] Why testing matters.
- [ ] Unit, integration, and end-to-end testing.
- [ ] `unittest` basics and `unittest.mock`.
- [ ] `pytest`: discovery, plain asserts, and assertion introspection.
- [ ] Fixtures (scope, `conftest.py`, `yield` fixtures).
- [ ] Parametrization.
- [ ] Markers, skipping, and expected failures.
- [ ] Mocking with `monkeypatch`, `unittest.mock`, and `pytest-mock`.
- [ ] Spies and stubs.
- [ ] Time control (`freezegun`, `time-machine`).
- [ ] Test isolation and `tmp_path`.
- [ ] Coverage (`coverage.py`, `pytest-cov`).
- [ ] Testing async code (`pytest-asyncio`, `anyio`).
- [ ] Property-based testing with Hypothesis.
- [ ] Snapshot testing awareness.
- [ ] Mutation testing awareness.
- [ ] `doctest`.
- [ ] Flaky tests and the testing pyramid.
- [ ] Matrix testing with `tox` and `nox`.

### Chapter 6: Code Quality
- [ ] Readability and PEP 8; docstrings and PEP 257.
- [ ] Ruff for linting and formatting.
- [ ] Black, isort, and flake8 awareness.
- [ ] Type checking in the pipeline.
- [ ] `pre-commit` hooks.
- [ ] Docstring styles (Google, NumPy, Sphinx) and docs with MkDocs or Sphinx.
- [ ] Refactoring.
- [ ] Maintainability and cyclomatic complexity (`radon`).
- [ ] Code reviews.
- [ ] Conventional Commits.
- [ ] Dead-code detection (`vulture`).
- [ ] Security linting (`bandit`, `semgrep`).
- [ ] Managing technical debt.

### Chapter 7: Git and GitHub
- [ ] Version control.
- [ ] Repositories.
- [ ] Commits.
- [ ] Branches.
- [ ] Merging.
- [ ] Rebasing.
- [ ] Pull requests.
- [ ] Conflict resolution.
- [ ] `.gitignore` for Python.
- [ ] Professional Git workflow (trunk-based vs Git Flow).
- [ ] GitHub Actions introduction (matrix across Python versions, dependency caching).
- [ ] Automated releases.
- [ ] `git bisect` for finding regressions.
- [ ] Signed commits.

### Chapter 8: Design Patterns in Python
- [ ] Modules as singletons.
- [ ] Factory and abstract factory.
- [ ] Builder.
- [ ] Singleton and the module cache.
- [ ] Observer and signals.
- [ ] Strategy (first-class functions).
- [ ] Adapter.
- [ ] The decorator pattern vs Python decorators.
- [ ] Dependency injection (manual, containers, FastAPI `Depends`).
- [ ] Repository and unit of work.
- [ ] Command, State, and Template Method.
- [ ] Middleware and chain of responsibility.
- [ ] Result types vs exceptions.
- [ ] Plugin architectures.
- [ ] Pythonic alternatives to classic GoF patterns.
- [ ] Avoiding overengineering.

### Phase 6 Practical Milestone & Capstone Deliverables
Create a professionally structured Python application (CLI or small service) with:
- [ ] Configuration, logging, and structured error handling.
- [ ] Linting and formatting with Ruff.
- [ ] Strict type checking.
- [ ] Automated testing with `pytest` and coverage thresholds.
- [ ] Documentation (README plus API docs).
- [ ] CI through GitHub Actions across multiple Python versions.
- [ ] Packaging (wheel build and tagged release).

---

## Phase 7: Computer Networking and Web Fundamentals

**Status:** UPCOMING  
**Curriculum Goal:** Understand how applications communicate over networks and how web APIs work internally before using FastAPI, Django, or Flask.

### Chapter 1: Computer Networking Foundations
- [ ] What is a network?
- [ ] Client-server architecture.
- [ ] IP addresses.
- [ ] IPv4 and IPv6.
- [ ] MAC addresses.
- [ ] Ports.
- [ ] Routers.
- [ ] Switches.
- [ ] Firewalls.
- [ ] LAN and WAN.
- [ ] The OSI model.
- [ ] The TCP/IP model.
- [ ] Inspecting the network from Python (`socket`, `ipaddress`, `psutil`).

### Chapter 2: DNS
- [ ] What is DNS?
- [ ] Domain names.
- [ ] DNS resolution.
- [ ] Recursive and authoritative DNS servers.
- [ ] DNS records (A, AAAA, CNAME, MX, TXT).
- [ ] DNS caching.
- [ ] TTL.
- [ ] Resolving names from Python (`socket.getaddrinfo`, `dnspython`).
- [ ] Blocking DNS in async code and how `asyncio` handles it.
- [ ] What happens after you enter a URL in a browser?

### Chapter 3: TCP and UDP
- [ ] The transport layer.
- [ ] TCP connections.
- [ ] The three-way handshake.
- [ ] Sequence numbers.
- [ ] Acknowledgments.
- [ ] Reliability and retransmission.
- [ ] Flow control.
- [ ] Congestion control.
- [ ] UDP.
- [ ] TCP vs UDP.
- [ ] Sockets.
- [ ] The `socket`, `selectors`, and `socketserver` modules.
- [ ] Non-blocking sockets and `asyncio` streams.

### Chapter 4: HTTP Protocol
- [ ] HTTP fundamentals.
- [ ] Requests and responses.
- [ ] Request methods.
- [ ] Status codes.
- [ ] Headers.
- [ ] Request and response bodies.
- [ ] Content types.
- [ ] JSON.
- [ ] Cookies.
- [ ] Sessions.
- [ ] Statelessness.
- [ ] Persistent connections and keep-alive.
- [ ] HTTP/1.1, HTTP/2, and HTTP/3.
- [ ] CORS.
- [ ] Server-Sent Events.
- [ ] The WebSocket upgrade.
- [ ] Python HTTP clients: `urllib`, `requests`, `httpx`, `aiohttp`.

### Chapter 5: HTTPS and TLS
- [ ] Why HTTPS exists.
- [ ] Encryption.
- [ ] Symmetric and asymmetric cryptography.
- [ ] Digital certificates.
- [ ] Certificate authorities.
- [ ] The TLS handshake.
- [ ] Public and private keys.
- [ ] Certificate validation.
- [ ] The `ssl` module and `certifi`.
- [ ] The `cryptography` library awareness.

### Chapter 6: REST API Design
- [ ] What is an API?
- [ ] REST principles.
- [ ] Resources and endpoints.
- [ ] HTTP methods.
- [ ] Idempotency.
- [ ] Pagination (offset vs cursor).
- [ ] Filtering and sorting.
- [ ] Versioning.
- [ ] Error response design.
- [ ] OpenAPI introduction.
- [ ] GraphQL and gRPC awareness.

### Chapter 7: Authentication and Authorization
- [ ] Authentication vs authorization.
- [ ] Password hashing.
- [ ] Salting.
- [ ] `bcrypt`.
- [ ] Argon2 (`argon2-cffi`).
- [ ] Sessions and cookies.
- [ ] JWT (`PyJWT`, `joserfc`).
- [ ] Access and refresh tokens.
- [ ] OAuth 2.0 (Authlib).
- [ ] OpenID Connect.
- [ ] RBAC.
- [ ] Permission systems.
- [ ] `secrets`, `hmac`, and constant-time comparison.

### Chapter 8: Build a Simple HTTP Server
- [ ] How a server listens on a port.
- [ ] How a client connects.
- [ ] How request bytes arrive.
- [ ] How HTTP requests are parsed.
- [ ] How routing works.
- [ ] How responses are generated.
- [ ] How the connection is closed or reused.
- [ ] Building it on `socket`, then on `http.server`.
- [ ] Building a minimal WSGI application with `wsgiref`.
- [ ] Building a minimal ASGI application by hand.

### Phase 7 Practical Milestone & Capstone Deliverables
Build a simple HTTP server and a client that communicates with it, then design a small REST API without using a web framework:
- [ ] Raw socket server with request parsing and routing.
- [ ] A client using `socket`, then `httpx`.
- [ ] A bare WSGI and a bare ASGI version of the same API.
- [ ] Tests that exercise all three implementations.

---

## Phase 8: Python Runtime and Standard Library Internals

**Status:** UPCOMING  
**Curriculum Goal:** Understand how Python works beneath frameworks so every abstraction above it becomes predictable.

### Chapter 1: Python Runtime Architecture
- [ ] CPython architecture: parser, compiler, interpreter, runtime.
- [ ] The interpreter startup sequence (`site`, `sys.path`, `__main__`).
- [ ] The `builtins` module.
- [ ] The `sys` module: `argv`, `path`, `modules`, `flags`, `implementation`.
- [ ] The `__main__` module.
- [ ] The module import resolution algorithm.
- [ ] Standard library layout and C extension modules (`.so` and `.pyd`).
- [ ] The C API and `Python.h` awareness.
- [ ] The stable ABI and limited API.
- [ ] GIL, thread state, and interpreter state.
- [ ] Native extension routes: Cython, cffi, ctypes, PyO3, pybind11, nanobind awareness.
- [ ] One process plus threads: the baseline execution model.

### Chapter 2: File System and Paths
- [ ] `open`, modes, `encoding=`, and `newline=`.
- [ ] The `pathlib.Path` API.
- [ ] `os`, `os.path`, `shutil`, `glob`, `fnmatch`, `os.scandir`.
- [ ] Reading and writing files; chunked reads.
- [ ] File descriptors and `os.open`.
- [ ] `stat` and metadata.
- [ ] Directory walking (`os.walk`, `Path.rglob`).
- [ ] Permissions and umask.
- [ ] Atomic writes (`os.replace`, `tempfile`).
- [ ] Temporary files and directories.
- [ ] Handling large files (iteration and `mmap`).
- [ ] File watching (`watchfiles`, `watchdog`).
- [ ] File locking awareness.
- [ ] `aiofiles` and why file I/O in `asyncio` uses threads.
- [ ] Cross-platform pitfalls.

### Chapter 3: Bytes, Encodings and Binary Data
- [ ] `bytes`, `bytearray`, and `memoryview`.
- [ ] Encodings: UTF-8, ASCII, Latin-1, and `errors=` handlers.
- [ ] `struct` and binary protocols.
- [ ] Endianness.
- [ ] `int.to_bytes` and `int.from_bytes`.
- [ ] `io.BytesIO` and the buffering layers (`RawIOBase`, `BufferedIOBase`, `TextIOWrapper`).
- [ ] `base64` and `binascii`.
- [ ] Compression: `zlib`, `gzip`, `bz2`, `lzma`, and Zstandard support.
- [ ] Zero-copy slicing with `memoryview`.
- [ ] The buffer protocol.
- [ ] Parsing binary file formats.
- [ ] Security: untrusted binary input.
- [ ] `ctypes` structures awareness.

### Chapter 4: Streams, I/O and Streaming Pipelines
- [ ] Why streaming exists.
- [ ] File objects as iterators.
- [ ] The `io` module layers.
- [ ] Generators for streaming pipelines.
- [ ] Chunked processing.
- [ ] The `csv` module for large files.
- [ ] `asyncio.StreamReader` and `StreamWriter`.
- [ ] Backpressure with `drain()` and flow control.
- [ ] Async iteration over streams.
- [ ] Streaming responses with `httpx`.
- [ ] Streaming uploads and downloads.
- [ ] `zipfile` and `tarfile` streaming.
- [ ] Error handling in streams.
- [ ] Reading `sys.stdin` and pipes.
- [ ] JSON Lines and incremental JSON parsing.

### Chapter 5: Signals, Events and Hooks
- [ ] The observer pattern.
- [ ] Callbacks and callable registries.
- [ ] `threading.Event` vs `asyncio.Event`.
- [ ] Signals: the `signal` module (`SIGINT`, `SIGTERM`).
- [ ] `atexit`.
- [ ] `sys.excepthook` and `threading.excepthook`.
- [ ] Audit hooks (`sys.addaudithook`, PEP 578).
- [ ] `sys.monitoring` (PEP 669).
- [ ] Event libraries (`blinker`, `pyee`).
- [ ] Django and Flask signals awareness.
- [ ] In-process pub/sub.
- [ ] Async event handling.
- [ ] Emitters vs callbacks vs async queues.
- [ ] Listener leaks: strong vs weak references.

### Chapter 6: Networking in Python
- [ ] The `socket` module: TCP servers and clients.
- [ ] `selectors` and non-blocking sockets.
- [ ] `socketserver` and `http.server`.
- [ ] `ssl`-wrapped sockets.
- [ ] `http.client` and `urllib.request`.
- [ ] `requests`, `httpx` (sync and async), and `aiohttp`.
- [ ] Connection pooling and keep-alive (`httpx.Client`, `requests.Session`).
- [ ] Timeouts: connect, read, write, and pool.
- [ ] UDP.
- [ ] WebSockets (`websockets`, `wsproto`).
- [ ] Socket lifecycle and `SO_REUSEADDR`.
- [ ] Proxies and retries (`urllib3.Retry`).
- [ ] Unix domain sockets.
- [ ] HTTP/2 with `httpx`.

### Chapter 7: Process and OS Interaction
- [ ] `sys.argv`, `argparse`, Click, and Typer.
- [ ] `os.environ`.
- [ ] Exit codes and `sys.exit`.
- [ ] Signals and graceful shutdown.
- [ ] `subprocess`: `run`, `Popen`, `check_output`, pipes, `communicate`, timeouts.
- [ ] Command injection and `shlex`.
- [ ] `os.fork`, `os.exec*`, `os.kill`, `os.wait`.
- [ ] `multiprocessing` revisited.
- [ ] `platform`, `os.cpu_count`, and `psutil`.
- [ ] Daemons and services (`systemd`).
- [ ] Pipes between processes.
- [ ] Handling uncaught exceptions at the top level.
- [ ] The `resource` module and limits.
- [ ] `asyncio.create_subprocess_exec`.

### Chapter 8: CPython Internals Deep Dive
- [ ] The object model in C: `PyObject` and `PyTypeObject`.
- [ ] Reference counting in C (`Py_INCREF` and `Py_DECREF`).
- [ ] The compile pipeline in detail.
- [ ] Bytecode and opcodes (`dis`, `opcode`).
- [ ] The eval loop and frames.
- [ ] Specialization and inline caches.
- [ ] Memory allocators: `pymalloc` and `mimalloc`.
- [ ] `dict`, `list`, and `str` implementations (compact dicts, key sharing, flexible string representation).
- [ ] Garbage collector internals.
- [ ] Import machinery internals.
- [ ] Anatomy of a C extension.
- [ ] Free-threading design (biased and deferred reference counting).
- [ ] The copy-and-patch JIT overview.
- [ ] Subinterpreters.
- [ ] `sys.monitoring` and PEP 669.
- [ ] Reading `Lib/` and `Tools/` in the CPython repository.
- [ ] Building CPython from source and debug builds.
- [ ] Startup time and `-X importtime`.

### Chapter 9: Performance and Profiling in Python
- [ ] Measure first: `timeit`, `perf_counter`, `pyperf`.
- [ ] `cProfile` and `pstats`.
- [ ] Flame graphs (`py-spy`, `scalene`, `pyinstrument`, `austin`).
- [ ] Memory profiling: `tracemalloc` and `memray`.
- [ ] Event loop lag in `asyncio`.
- [ ] Algorithmic optimization and data-structure choice.
- [ ] Vectorization with NumPy.
- [ ] Caching with `functools.cache`.
- [ ] Common slow patterns (string concatenation, global lookups, repeated attribute access).
- [ ] Faster JSON: `orjson`, `msgspec`.
- [ ] HTTP load testing (`locust`, `k6`, `wrk`, `oha`).
- [ ] Speeding up code: PyPy, Cython, Numba, `mypyc`, and Rust extensions (PyO3 and maturin).
- [ ] Scaling with processes, workers, and free-threading.
- [ ] Startup-time optimization.
- [ ] Serialization costs: `pickle` vs MessagePack vs Protobuf.

### Phase 8 Practical Milestone & Capstone Deliverables
Build the following without using any web framework:
- [ ] A CLI tool and a generator-based streaming pipeline that processes a large CSV or log file in constant memory.
- [ ] A TCP chat server using `asyncio` streams (and a second version using `socket` and `selectors`).
- [ ] A graceful-shutdown-aware HTTP server.
- [ ] A profiling report with a flame graph and findings.

---
## Phase 9: SQL and Database Engineering

**Status:** UPCOMING  
**Curriculum Goal:** Develop strong relational and document database knowledge, understand how PostgreSQL, MongoDB, and Redis work internally, and use them confidently from Python.

### Chapter 1: Database Fundamentals
- [ ] What is a database?
- [ ] DBMS vs RDBMS.
- [ ] The relational model.
- [ ] Tables, rows, and columns.
- [ ] Data types.
- [ ] Schemas.
- [ ] Constraints.
- [ ] Primary keys.
- [ ] Foreign keys.
- [ ] Unique constraints.
- [ ] SQLite from Python (`sqlite3`) as a learning sandbox.

### Chapter 2: SQL Fundamentals
- [ ] `SELECT`.
- [ ] `INSERT`.
- [ ] `UPDATE`.
- [ ] `DELETE`.
- [ ] `WHERE`.
- [ ] `ORDER BY`.
- [ ] `LIMIT`.
- [ ] `DISTINCT`.
- [ ] `GROUP BY`.
- [ ] `HAVING`.
- [ ] Aggregate functions.
- [ ] `NULL` behavior.

### Chapter 3: Joins
- [ ] `INNER JOIN`.
- [ ] `LEFT JOIN`.
- [ ] `RIGHT JOIN`.
- [ ] `FULL OUTER JOIN`.
- [ ] `CROSS JOIN`.
- [ ] Self joins.
- [ ] Join execution concepts (nested loop, hash, merge).
- [ ] Practical relationship modeling.

### Chapter 4: Advanced SQL
- [ ] Subqueries.
- [ ] CTEs.
- [ ] Recursive CTEs.
- [ ] Window functions.
- [ ] `CASE`.
- [ ] Views.
- [ ] Materialized views.
- [ ] `JSONB` querying in PostgreSQL.
- [ ] Common SQL patterns (upsert, pagination, top-N per group).

### Chapter 5: Database Design
- [ ] Entity relationship modeling.
- [ ] One-to-one, one-to-many, and many-to-many relationships.
- [ ] Normalization.
- [ ] First, second, and third normal forms.
- [ ] Denormalization.
- [ ] Schema design.
- [ ] Data integrity.
- [ ] Choosing keys: serial, UUID, and time-ordered identifiers.

### Chapter 6: PostgreSQL Internals
- [ ] PostgreSQL architecture.
- [ ] The client-server process model.
- [ ] Connections.
- [ ] Backend processes.
- [ ] Shared buffers.
- [ ] WAL.
- [ ] Data pages.
- [ ] Heap storage.
- [ ] TOAST introduction.
- [ ] Vacuum.
- [ ] Autovacuum.

### Chapter 7: Indexing and Query Execution
- [ ] Why indexes exist.
- [ ] B-tree indexes.
- [ ] Hash indexes.
- [ ] GIN and GiST indexes awareness.
- [ ] Composite indexes.
- [ ] Partial indexes.
- [ ] Index-only scans.
- [ ] Sequential scans.
- [ ] The query planner and optimizer.
- [ ] Statistics.
- [ ] `EXPLAIN`.
- [ ] `EXPLAIN ANALYZE`.
- [ ] Query performance.

### Chapter 8: Transactions and Concurrency
- [ ] ACID.
- [ ] `BEGIN`, `COMMIT`, `ROLLBACK`.
- [ ] Isolation levels.
- [ ] Dirty reads.
- [ ] Non-repeatable reads.
- [ ] Phantom reads.
- [ ] MVCC.
- [ ] Locks.
- [ ] Deadlocks.
- [ ] Transaction conflicts and retry strategies.

### Chapter 9: Python and PostgreSQL
- [ ] DB-API 2.0 (PEP 249).
- [ ] `psycopg` 3 (sync and async) and `asyncpg`.
- [ ] Connection pooling (`psycopg_pool`, PgBouncer).
- [ ] Parameterized queries and SQL injection.
- [ ] SQLAlchemy 2.0: Core vs ORM, engines, sessions, `select()`.
- [ ] Declarative mapping with `Mapped[]` and `mapped_column`.
- [ ] Async SQLAlchemy (`AsyncSession`).
- [ ] Relationships, lazy vs eager loading (`selectinload`, `joinedload`).
- [ ] The N+1 query problem.
- [ ] Transactions and the session lifecycle.
- [ ] Alembic migrations and autogenerate.
- [ ] Django ORM and migrations awareness.
- [ ] SQLModel, Tortoise ORM, and Peewee awareness.
- [ ] Raw SQL with `text()` and query builders.
- [ ] Testing against real databases (`pytest` fixtures, Testcontainers).
- [ ] Schema as code.

### Chapter 10: MongoDB
- [ ] Document model.
- [ ] BSON.
- [ ] Collections and documents.
- [ ] CRUD operations.
- [ ] Query operators.
- [ ] Indexes (single, compound, text, TTL).
- [ ] Aggregation pipeline.
- [ ] Schema design (embedding vs referencing).
- [ ] Transactions.
- [ ] Replica sets.
- [ ] Sharding introduction.
- [ ] Atlas Search and Vector Search awareness.
- [ ] PyMongo: sync and native async APIs (Motor as legacy).
- [ ] ODMs and Pydantic integration (Beanie, MongoEngine).
- [ ] Choosing MongoDB vs PostgreSQL.

### Chapter 11: Redis Fundamentals
- [ ] Redis architecture.
- [ ] Key-value model.
- [ ] Strings.
- [ ] Hashes.
- [ ] Lists.
- [ ] Sets.
- [ ] Sorted sets.
- [ ] Streams.
- [ ] TTL and expiration.
- [ ] Persistence (RDB and AOF).
- [ ] Caching.
- [ ] Cache invalidation.
- [ ] Pub/Sub.
- [ ] Transactions and Lua scripting.
- [ ] Distributed locking introduction.
- [ ] `redis-py` (sync and async), connection pools, and `hiredis`.
- [ ] Valkey awareness.

### Phase 9 Practical Milestone & Capstone Deliverables
Build a task management backend database with users, projects, tasks, memberships, permissions, indexes, transactions, migrations, and Redis caching:
- [ ] SQLAlchemy 2.0 models and Alembic migrations.
- [ ] Indexes justified with `EXPLAIN ANALYZE` output.
- [ ] Transactional operations with retry on serialization failure.
- [ ] Redis cache-aside layer with explicit invalidation.
- [ ] A repeatable seed script and a `pytest` suite against a real PostgreSQL container.

---

## Phase 10: Backend Frameworks: FastAPI, Django, and Flask

**Status:** UPCOMING  
**Curriculum Goal:** Master server-side Python frameworks and understand the request lifecycle and internal architecture.

### Chapter 1: Backend Framework Introduction
- [ ] Why frameworks exist.
- [ ] From `socket` and `http.server` to WSGI and ASGI.
- [ ] WSGI vs ASGI (PEP 3333 and the ASGI specification).
- [ ] FastAPI vs Django vs Flask vs Litestar vs Starlette.
- [ ] Application servers: `uvicorn`, `gunicorn`, Hypercorn, Granian.
- [ ] Micro-frameworks vs batteries-included frameworks.
- [ ] Installing FastAPI.
- [ ] First application.
- [ ] Development tooling (`fastapi dev`, `--reload`, `uv run`).
- [ ] Project bootstrapping.
- [ ] Sync vs async handlers.

### Chapter 2: FastAPI Routing and Requests
- [ ] The `FastAPI` application object.
- [ ] Path operation decorators.
- [ ] `GET`, `POST`, `PUT`, `PATCH`, `DELETE`.
- [ ] Path parameters with type validation.
- [ ] Query parameters.
- [ ] Request bodies with Pydantic models.
- [ ] Headers, cookies, and form fields.
- [ ] Response classes and status codes.
- [ ] `APIRouter`.
- [ ] API versioning.
- [ ] Static files.
- [ ] `async def` vs `def` handlers and the threadpool.
- [ ] `response_model` and response filtering.

### Chapter 3: Dependency Injection, Middleware and Lifecycle
- [ ] `Depends` and dependency injection.
- [ ] Sub-dependencies and dependency caching.
- [ ] `yield` dependencies for setup and cleanup.
- [ ] `Annotated` dependencies.
- [ ] The `lifespan` context manager.
- [ ] ASGI middleware and `BaseHTTPMiddleware` pitfalls.
- [ ] CORS.
- [ ] GZip and trusted-host middleware.
- [ ] Request logging.
- [ ] Request IDs.
- [ ] Rate limiting (`slowapi`, `fastapi-limiter`).
- [ ] Exception handlers.
- [ ] `BackgroundTasks`.
- [ ] Graceful shutdown.
- [ ] Application state.

### Chapter 4: Validation and Serialization
- [ ] Why validate at the boundary.
- [ ] Pydantic models in request and response.
- [ ] `Field`, `Query`, `Path`, and `Body`.
- [ ] Response models and filtering.
- [ ] DTO patterns.
- [ ] Custom validators.
- [ ] Serialization and `model_config`.
- [ ] Error format design (RFC 9457 problem details).
- [ ] Custom handlers for `RequestValidationError`.
- [ ] OpenAPI generation.
- [ ] Swagger UI and ReDoc.
- [ ] JSON Schema.
- [ ] Faster serialization (`orjson`, `msgspec`).

### Chapter 5: Request and Response Handling
- [ ] Headers.
- [ ] Cookies.
- [ ] JSON responses.
- [ ] Custom responses (`JSONResponse`, `ORJSONResponse`, `HTMLResponse`).
- [ ] File uploads (`UploadFile`, `python-multipart`).
- [ ] Streaming responses (`StreamingResponse`).
- [ ] Server-Sent Events.
- [ ] Form data.
- [ ] Content negotiation.
- [ ] Pagination implementation.
- [ ] ETag and caching headers.
- [ ] File downloads and presigned object-storage uploads.
- [ ] WebSocket endpoints introduction.
- [ ] Templating with Jinja2.

### Chapter 6: Authentication and Security
- [ ] Password hashing (Argon2, bcrypt).
- [ ] Sessions.
- [ ] JWT access and refresh tokens.
- [ ] Token rotation.
- [ ] OAuth2 flows in FastAPI (`OAuth2PasswordBearer`).
- [ ] OAuth 2.0 and OpenID Connect with Authlib.
- [ ] Auth libraries awareness (`fastapi-users`, `authx`).
- [ ] Authorization and RBAC.
- [ ] Permission checks as dependencies.
- [ ] API keys.
- [ ] CSRF.
- [ ] XSS.
- [ ] SQL and NoSQL injection.
- [ ] SSRF.
- [ ] Secure cookies.
- [ ] Rate limiting.
- [ ] CORS misconfiguration.
- [ ] OWASP Top 10.
- [ ] Secrets management and dependency vulnerabilities.

### Chapter 7: Django
- [ ] Why Django exists.
- [ ] Projects vs apps.
- [ ] The MTV architecture.
- [ ] Settings.
- [ ] URL routing.
- [ ] Views: function-based and class-based.
- [ ] Templates.
- [ ] The ORM: models, QuerySets, and migrations.
- [ ] The admin.
- [ ] Forms.
- [ ] The auth system.
- [ ] Middleware.
- [ ] Signals.
- [ ] Management commands.
- [ ] Django REST Framework: serializers, viewsets, routers, permissions.
- [ ] Django Ninja awareness.
- [ ] Async Django: ASGI, async views, and the async ORM.
- [ ] The caching framework.
- [ ] Django Channels awareness.
- [ ] Django vs FastAPI trade-offs.

### Chapter 8: Flask and the Micro-Framework Ecosystem
- [ ] Why Flask exists.
- [ ] A WSGI application with Flask.
- [ ] Routing.
- [ ] Context locals: `request`, `g`, `current_app`.
- [ ] The application factory pattern.
- [ ] Blueprints.
- [ ] Jinja2 templates.
- [ ] Extensions: Flask-SQLAlchemy, Flask-Login, Flask-Migrate.
- [ ] Error handlers.
- [ ] Request hooks (`before_request`, `after_request`).
- [ ] Async support in Flask and Quart awareness.
- [ ] Werkzeug internals.
- [ ] Litestar, Starlette, Sanic, Falcon, and `aiohttp` server awareness.
- [ ] Flask vs FastAPI trade-offs.

### Chapter 9: Database Integration
- [ ] The repository pattern.
- [ ] The service layer.
- [ ] Connection and session lifecycle.
- [ ] A session per request via `Depends`.
- [ ] Transactions per request.
- [ ] Async SQLAlchemy integration.
- [ ] Django ORM integration.
- [ ] Alembic migrations in application workflows.
- [ ] Pagination at the database level (keyset and cursor).
- [ ] Soft deletes.
- [ ] Unit of work.
- [ ] Database testing with rollback fixtures.
- [ ] Avoiding N+1 queries.
- [ ] MongoDB with Beanie.
- [ ] Redis caching in handlers.
- [ ] Connection pool sizing.

### Chapter 10: Framework Internals
- [ ] The ASGI specification: `scope`, `receive`, `send`.
- [ ] Starlette routing and middleware stack.
- [ ] How FastAPI builds on Starlette and Pydantic.
- [ ] The dependency resolution graph.
- [ ] The request lifecycle in FastAPI.
- [ ] WSGI internals.
- [ ] Flask context locals and `contextvars`.
- [ ] The Django request and response cycle and middleware chain.
- [ ] `uvicorn`, `h11`, and `httptools` parsing.
- [ ] The server-to-framework handoff.
- [ ] Body parsing internals.
- [ ] Error propagation.
- [ ] Sync endpoints in the threadpool (`anyio`).
- [ ] Async pitfalls: blocking calls inside `async def`.
- [ ] Worker models: `gunicorn` with `uvicorn` workers.

### Chapter 11: Testing Backend APIs
- [ ] `pytest` for APIs.
- [ ] `TestClient` and `httpx.AsyncClient` with `ASGITransport`.
- [ ] Dependency overrides.
- [ ] Django test client and `pytest-django`.
- [ ] Flask test client.
- [ ] Test databases with Testcontainers.
- [ ] Fixtures and factories (`factory_boy`, `polyfactory`, `faker`).
- [ ] Mocking external services (`respx`, `responses`, `pytest-httpx`, VCR).
- [ ] Authentication tests.
- [ ] Integration vs end-to-end tests.
- [ ] Contract testing (Schemathesis, Pact).
- [ ] Test isolation with transaction rollback.
- [ ] Coverage and CI.

### Chapter 12: Professional Application Architecture
- [ ] Modular applications.
- [ ] Routers, services, repositories.
- [ ] Models vs schemas.
- [ ] Dependency wiring.
- [ ] Core configuration.
- [ ] Database layer.
- [ ] Infrastructure layer.
- [ ] Separation of concerns.
- [ ] Clean Architecture introduction.
- [ ] Domain events.
- [ ] API versioning strategies.
- [ ] Project templates.
- [ ] Error-handling strategy.
- [ ] Avoiding overengineering.

### Phase 10 Practical Milestone & Capstone Deliverables
Build a production-style project management API with authentication, permissions, PostgreSQL, Redis, migrations, testing, logging, and documentation:
- [ ] FastAPI with SQLAlchemy 2.0 and Alembic (optionally re-implement the core in Django REST Framework for comparison).
- [ ] JWT authentication with refresh-token rotation and RBAC.
- [ ] Redis caching and rate limiting.
- [ ] Structured logging with request IDs.
- [ ] Auto-generated OpenAPI documentation.
- [ ] Full `pytest` suite running in CI.

---

## Phase 11: Advanced Backend and Production Engineering

**Status:** UPCOMING  
**Curriculum Goal:** Learn to build reliable, scalable, observable backend services.

### Chapter 1: Backend Architecture
- [ ] Monoliths.
- [ ] Modular monoliths.
- [ ] Microservices.
- [ ] Service boundaries.
- [ ] Layered architecture.
- [ ] Clean and hexagonal architecture.
- [ ] Domain-driven design fundamentals.
- [ ] CQRS awareness.
- [ ] API gateways and backends for frontends.
- [ ] Communication patterns.
- [ ] Architecture trade-offs.

### Chapter 2: Caching Engineering
- [ ] Caching fundamentals.
- [ ] Cache-aside.
- [ ] Read-through.
- [ ] Write-through.
- [ ] Write-behind.
- [ ] TTL.
- [ ] Invalidation.
- [ ] Cache stampedes.
- [ ] Cache consistency.
- [ ] Redis caching patterns with `redis-py`.
- [ ] In-process caches (`cachetools`, `functools.cache`) and their multi-worker pitfalls.
- [ ] HTTP caching and CDNs.

### Chapter 3: Background Jobs with Celery and Friends
- [ ] Why background processing exists.
- [ ] Task queues.
- [ ] Producers.
- [ ] Consumers.
- [ ] Workers.
- [ ] Message brokers.
- [ ] Celery: tasks, workers, brokers, result backends.
- [ ] Job lifecycle and `acks_late`.
- [ ] Retry policies and backoff.
- [ ] Dead-letter handling.
- [ ] Idempotency.
- [ ] Delayed and periodic jobs (Celery beat).
- [ ] Job flows: chains, groups, chords.
- [ ] Rate-limited queues.
- [ ] Monitoring with Flower.
- [ ] Lighter alternatives: Arq, Dramatiq, RQ, Huey, Taskiq.
- [ ] Durable workflow engines awareness (Temporal).
- [ ] `BackgroundTasks` vs real queues.

### Chapter 4: Real-Time Systems
- [ ] WebSockets (`websockets`, Starlette WebSockets).
- [ ] Socket.IO with `python-socketio`.
- [ ] Django Channels.
- [ ] Rooms and namespaces.
- [ ] Acknowledgements.
- [ ] Authentication on sockets.
- [ ] Redis pub/sub as a backplane and horizontal scaling.
- [ ] Sticky sessions.
- [ ] Heartbeats and reconnection.
- [ ] Presence tracking.
- [ ] Server-Sent Events.
- [ ] Backpressure in real-time streams.

### Chapter 5: Messaging Systems
- [ ] Message queues.
- [ ] Pub/Sub.
- [ ] RabbitMQ fundamentals (`pika`, `aio-pika`, `kombu`).
- [ ] Kafka fundamentals (`confluent-kafka`, `aiokafka`).
- [ ] Event-driven architecture.
- [ ] Delivery guarantees.
- [ ] At-most-once.
- [ ] At-least-once.
- [ ] Exactly-once claims and practical limitations.
- [ ] The outbox pattern.
- [ ] Ordering.
- [ ] Consumer groups.
- [ ] Redis Streams and NATS awareness.
- [ ] Schema evolution with Avro and Protobuf.

### Chapter 6: Distributed Systems Fundamentals
- [ ] Distributed systems.
- [ ] Network failures.
- [ ] Partial failures.
- [ ] Latency.
- [ ] Consistency and availability.
- [ ] CAP theorem.
- [ ] Replication.
- [ ] Partitioning.
- [ ] Eventual consistency.
- [ ] Distributed locks.
- [ ] Idempotency.
- [ ] Retries and timeouts (`tenacity`).
- [ ] Circuit breakers (`pybreaker`).
- [ ] Bulkheads.

### Chapter 7: Docker and Containers
- [ ] Why containers exist.
- [ ] Virtual machines vs containers.
- [ ] Images and containers.
- [ ] Dockerfiles.
- [ ] Layers and layer caching for dependencies.
- [ ] Volumes.
- [ ] Networks.
- [ ] Docker Compose.
- [ ] Health checks.
- [ ] Multi-stage builds with `uv`.
- [ ] Python image best practices (slim vs Alpine and musl issues, non-root, `PYTHONUNBUFFERED`, PID 1 and signals).
- [ ] Environment configuration.
- [ ] Container security and image scanning.

### Chapter 8: Deployment and Infrastructure
- [ ] Linux server basics.
- [ ] Processes and system services.
- [ ] `systemd`.
- [ ] `gunicorn` and `uvicorn` worker configuration.
- [ ] Reverse proxies and Nginx.
- [ ] HTTPS and domains.
- [ ] Environment variables.
- [ ] AWS fundamentals.
- [ ] Object storage with `boto3`.
- [ ] Compute.
- [ ] Managed databases.
- [ ] CI/CD.
- [ ] Serverless awareness (Lambda, Cloud Run, Modal).
- [ ] Platform-as-a-service awareness (Render, Fly.io, Railway).
- [ ] Kubernetes awareness.

### Chapter 9: Observability and Reliability
- [ ] Logs (`structlog`).
- [ ] Metrics (`prometheus-client`).
- [ ] Traces.
- [ ] Distributed tracing.
- [ ] Correlation IDs.
- [ ] OpenTelemetry for Python and auto-instrumentation.
- [ ] Prometheus.
- [ ] Grafana.
- [ ] Health checks.
- [ ] Readiness and liveness.
- [ ] Error monitoring (Sentry).
- [ ] Service-level indicators.
- [ ] Service-level objectives.
- [ ] Production profiling with `py-spy` and continuous profilers.

### Chapter 10: Performance and Scaling
- [ ] Profiling.
- [ ] Load testing (Locust, k6).
- [ ] Latency.
- [ ] Throughput.
- [ ] Event loop lag.
- [ ] Concurrency limits.
- [ ] Connection pooling.
- [ ] Horizontal and vertical scaling.
- [ ] Load balancing.
- [ ] Choosing worker counts and the effect of the GIL.
- [ ] Bottleneck identification.
- [ ] Database optimization.
- [ ] Backpressure.
- [ ] Sync vs async throughput trade-offs.

### Phase 11 Practical Milestone & Capstone Deliverables
Deploy a containerized Python API with PostgreSQL, Redis, Celery workers, WebSocket real-time updates, automated tests, CI/CD, logging, metrics, and tracing:
- [ ] Multi-stage Dockerfile and Docker Compose stack.
- [ ] Celery workers with retries and idempotent tasks.
- [ ] WebSocket or SSE live status updates backed by Redis.
- [ ] GitHub Actions pipeline (test, build, push, deploy).
- [ ] Structured logs, Prometheus metrics, and OpenTelemetry traces.
- [ ] A load-test report identifying the first bottleneck.

---

## Phase 12: AI Foundations and LLM Architecture

**Status:** UPCOMING  
**Curriculum Goal:** Understand the AI concepts and LLM internals necessary to engineer LLM-powered applications without becoming an ML researcher.

### Chapter 1: AI Landscape
- [ ] Artificial intelligence.
- [ ] Machine learning.
- [ ] Deep learning.
- [ ] Neural networks.
- [ ] Natural language processing.
- [ ] Generative AI.
- [ ] Large language models.
- [ ] Differences and relationships.
- [ ] How these fields overlap.
- [ ] The Python AI ecosystem map: NumPy, pandas, scikit-learn, PyTorch, Hugging Face.

### Chapter 2: Essential ML Concepts
- [ ] Training vs inference.
- [ ] Supervised vs unsupervised learning.
- [ ] Model parameters.
- [ ] Weights and biases.
- [ ] Training, validation, and test datasets.
- [ ] Loss functions.
- [ ] Gradient descent.
- [ ] Overfitting and underfitting.
- [ ] Generalization.
- [ ] Evaluation metrics (accuracy, precision, recall, F1).
- [ ] Data leakage.
- [ ] Hyperparameters.
- [ ] A first scikit-learn pipeline end to end.

### Chapter 3: NumPy, Neural Networks and Math for LLMs
- [ ] NumPy arrays: `dtype`, `shape`, and `strides`.
- [ ] Broadcasting and vectorization.
- [ ] A pandas and Jupyter workflow for exploration.
- [ ] Scalars, vectors, and matrices.
- [ ] Dot products.
- [ ] Matrix multiplication.
- [ ] Vector similarity.
- [ ] Probability and distributions.
- [ ] Softmax.
- [ ] Basic calculus and gradients.
- [ ] Tensors and tensor shapes.
- [ ] Neurons and layers.
- [ ] Activation functions.
- [ ] Forward propagation.
- [ ] Backpropagation conceptually.
- [ ] Automatic differentiation and a micrograd-style engine from scratch.
- [ ] PyTorch tensors and `nn.Module`.
- [ ] The PyTorch training loop.
- [ ] CPU, CUDA, and Apple MPS devices.

### Chapter 4: NLP Foundations and Tokenization
- [ ] Text representation.
- [ ] Vocabulary.
- [ ] Word-level tokenization.
- [ ] Subword tokenization.
- [ ] BPE.
- [ ] SentencePiece.
- [ ] Token IDs.
- [ ] Special tokens.
- [ ] Chat templates.
- [ ] Counting tokens in Python (`tiktoken`, Hugging Face `tokenizers`).
- [ ] Why tokens drive cost and limits.

### Chapter 5: Embeddings
- [ ] What are embeddings?
- [ ] Why numerical representations are needed.
- [ ] Token embeddings.
- [ ] Vector dimensions.
- [ ] Semantic similarity.
- [ ] Cosine similarity.
- [ ] Dot product.
- [ ] Dense representations.
- [ ] Contextual embeddings.
- [ ] Generating embeddings from Python (hosted APIs and `sentence-transformers`).
- [ ] Batching and normalization.
- [ ] Vectorized similarity search with NumPy.

### Chapter 6: Attention Mechanism
- [ ] Why attention was introduced.
- [ ] Sequence relationships.
- [ ] Query, Key, and Value.
- [ ] Scaled dot-product attention.
- [ ] Attention scores.
- [ ] Softmax.
- [ ] Weighted value aggregation.
- [ ] Self-attention.
- [ ] Causal masking.
- [ ] Multi-head attention.
- [ ] Implementing attention in about 30 lines of PyTorch.

### Chapter 7: Transformer Architecture
- [ ] Transformer origins.
- [ ] Encoder and decoder.
- [ ] Decoder-only architecture.
- [ ] Embedding layer.
- [ ] Positional information (absolute, rotary).
- [ ] Self-attention layers.
- [ ] Feed-forward networks.
- [ ] Residual connections.
- [ ] Layer normalization.
- [ ] The transformer block.
- [ ] Full forward-pass flow.
- [ ] Efficiency variants awareness (grouped-query attention, mixture of experts).
- [ ] Reading a minimal GPT implementation (nanoGPT-style).

### Chapter 8: LLM Inference and Sampling
- [ ] What is inference?
- [ ] Next-token prediction.
- [ ] Logits.
- [ ] Probability distributions.
- [ ] Greedy decoding.
- [ ] Temperature.
- [ ] Top-k and top-p.
- [ ] Sampling.
- [ ] Autoregressive generation.
- [ ] Prefill vs decode.
- [ ] Stop sequences.
- [ ] Log probabilities from provider APIs.
- [ ] Constrained and speculative decoding awareness.

### Chapter 9: Performance Internals and Model Ecosystem
- [ ] Context windows.
- [ ] Token budgets.
- [ ] KV cache.
- [ ] Memory requirements.
- [ ] Model sizes.
- [ ] Quantization (GGUF, GPTQ, AWQ, bitsandbytes).
- [ ] Latency and throughput.
- [ ] Batch inference and continuous batching.
- [ ] GPU memory awareness.
- [ ] Inference cost.
- [ ] Open-weight vs proprietary models.
- [ ] Hosted vs local inference (Ollama, `llama.cpp`, vLLM).
- [ ] The Hugging Face Hub and `transformers` pipelines.
- [ ] Multimodal models.
- [ ] Reasoning models and test-time compute awareness.
- [ ] Fine-tuning awareness (LoRA, QLoRA, PEFT).
- [ ] Model selection.

### Chapter 10: LLM Limitations
- [ ] Hallucinations.
- [ ] Non-deterministic outputs.
- [ ] Knowledge limitations.
- [ ] Context limitations.
- [ ] Prompt sensitivity.
- [ ] Reasoning limitations.
- [ ] Bias.
- [ ] Prompt injection.
- [ ] Reliability limitations.

### Phase 12 Practical Milestone & Capstone Deliverables
Build a small Python experiment suite (scripts and notebooks) that makes the internals observable:
- [ ] A tokenizer playground showing token IDs and cost estimates.
- [ ] A cosine-similarity search over embeddings you generate, implemented with NumPy.
- [ ] A sampling visualizer for temperature, top-k, and top-p over real logprobs.
- [ ] A local-model comparison using Ollama or Hugging Face Transformers.
- [ ] Stretch goal: a tiny transformer block implemented from scratch in PyTorch.

---
## Phase 13: LLM Application Engineering

**Status:** UPCOMING  
**Curriculum Goal:** Learn to integrate LLMs into professional Python applications and services.

### Chapter 1: LLM API Fundamentals
- [ ] Model providers.
- [ ] API endpoints.
- [ ] API keys.
- [ ] Authentication.
- [ ] Request payloads.
- [ ] Message roles.
- [ ] System instructions.
- [ ] User messages.
- [ ] Assistant responses.
- [ ] Model parameters.
- [ ] Token usage.
- [ ] Rate limits.
- [ ] Error handling.

### Chapter 2: Provider Integration
- [ ] OpenAI APIs (Responses and Chat Completions).
- [ ] Anthropic APIs (Messages).
- [ ] Gemini APIs.
- [ ] Official provider SDKs: sync and async clients.
- [ ] `httpx`-based direct integrations.
- [ ] OpenAI-compatible endpoints.
- [ ] LiteLLM and provider abstraction.
- [ ] Model configuration.
- [ ] Switching providers.
- [ ] Avoiding tight coupling.
- [ ] Cloud-hosted access awareness (Bedrock, Vertex AI, Azure).

### Chapter 3: Prompt Engineering
- [ ] Instructions.
- [ ] Context.
- [ ] Roles.
- [ ] Zero-shot prompting.
- [ ] Few-shot prompting.
- [ ] Structured prompts.
- [ ] Prompt templates (f-strings, Jinja2).
- [ ] Prompt versioning.
- [ ] Context construction.
- [ ] Prompt caching basics.
- [ ] Prompt injection.
- [ ] Prompt testing.
- [ ] DSPy and `promptfoo` awareness.

### Chapter 4: Structured Outputs
- [ ] Why structured outputs matter.
- [ ] JSON responses.
- [ ] JSON Schema.
- [ ] Schema-constrained generation.
- [ ] Pydantic integration (SDK parse helpers, Instructor).
- [ ] Validation.
- [ ] Invalid outputs.
- [ ] Retry and repair strategies.
- [ ] Typed application boundaries.
- [ ] Constrained decoding libraries awareness.

### Chapter 5: Function and Tool Calling
- [ ] Tool calling concepts.
- [ ] Tool definitions.
- [ ] Tool schemas generated from Pydantic models.
- [ ] Tool selection.
- [ ] Arguments.
- [ ] Tool execution.
- [ ] Tool results.
- [ ] Multi-turn tool calls.
- [ ] Parallel tool calls.
- [ ] Error handling.
- [ ] Permissions.
- [ ] Side effects.
- [ ] Security.

### Chapter 6: Streaming
- [ ] Streaming responses.
- [ ] Server-Sent Events.
- [ ] HTTP streaming.
- [ ] WebSockets.
- [ ] Token streaming.
- [ ] Async generators for streams.
- [ ] `StreamingResponse` in FastAPI.
- [ ] Client disconnection handling.
- [ ] Cancellation with `asyncio`.
- [ ] Partial output handling.
- [ ] Streaming structured output and tool-call deltas.
- [ ] Streaming events in provider SDKs.

### Chapter 7: Conversation Management
- [ ] Conversation IDs.
- [ ] Message history.
- [ ] Context windows.
- [ ] Conversation storage.
- [ ] Context summarization.
- [ ] Message truncation.
- [ ] Token budgeting.
- [ ] Long conversations.
- [ ] Database design.
- [ ] Server-managed vs client-managed conversation state.

### Chapter 8: Reliability and Cost
- [ ] Retries.
- [ ] Exponential backoff.
- [ ] Timeouts.
- [ ] Rate limiting.
- [ ] Handling 429 responses and `retry-after`.
- [ ] Concurrency control with semaphores.
- [ ] Caching (Redis, prompt caching).
- [ ] Fallback models.
- [ ] Token accounting.
- [ ] Cost estimation.
- [ ] Provider outages.
- [ ] Error classification.
- [ ] Batch APIs for offline work.

### Chapter 9: Backend Integration
- [ ] LLM service layer.
- [ ] Provider clients.
- [ ] Dependency injection.
- [ ] Async request handling.
- [ ] Streaming endpoints.
- [ ] Background processing with Celery or Arq.
- [ ] Database persistence.
- [ ] Authentication.
- [ ] Usage tracking.
- [ ] Testing LLM integrations (fake models, recorded cassettes, contract tests).

### Phase 13 Practical Milestone & Capstone Deliverables
Build a production-style AI assistant with:
- [ ] FastAPI (or Django).
- [ ] PostgreSQL.
- [ ] Conversation history.
- [ ] Token streaming over SSE.
- [ ] Structured responses validated with Pydantic.
- [ ] Tool calling.
- [ ] Token and cost tracking.
- [ ] Rate limiting.
- [ ] Automated tests.

---

## Phase 14: RAG and Knowledge Systems

**Status:** UPCOMING  
**Curriculum Goal:** Understand how to build reliable systems that retrieve external information and use it to generate grounded answers.

### Chapter 1: RAG Fundamentals
- [ ] What is RAG?
- [ ] Why RAG exists.
- [ ] LLM knowledge limitations.
- [ ] External knowledge.
- [ ] Retrieval and generation.
- [ ] RAG architecture.
- [ ] RAG vs fine-tuning.
- [ ] RAG limitations.

### Chapter 2: Embedding Models
- [ ] Embedding generation.
- [ ] Input and output dimensions.
- [ ] Dense embeddings.
- [ ] Sparse embeddings.
- [ ] Similarity.
- [ ] Cosine similarity.
- [ ] Dot product.
- [ ] Normalization.
- [ ] Embedding model selection (benchmarks such as MTEB).
- [ ] Embedding compatibility.
- [ ] Embedding costs.
- [ ] Local embedding with `sentence-transformers` and `fastembed`.
- [ ] Batching and async embedding calls.
- [ ] Matryoshka and multilingual embeddings awareness.

### Chapter 3: Document Ingestion
- [ ] Document sources.
- [ ] PDF processing (`pypdf`, `pdfplumber`, PyMuPDF, Docling, Unstructured).
- [ ] DOCX processing (`python-docx`).
- [ ] HTML extraction (`beautifulsoup4`, `trafilatura`).
- [ ] Text extraction.
- [ ] OCR awareness (Tesseract and vision-model extraction).
- [ ] Cleaning.
- [ ] Metadata extraction.
- [ ] Chunking: fixed, recursive, semantic, and structure-aware.
- [ ] Chunk overlap.
- [ ] Document identifiers.
- [ ] Deduplication (content hashing, MinHash awareness).

### Chapter 4: Vector Databases
- [ ] Vector storage.
- [ ] Vector indexes.
- [ ] Similarity search.
- [ ] Exact vs approximate search.
- [ ] ANN.
- [ ] HNSW.
- [ ] IVF.
- [ ] Metadata filtering.
- [ ] PostgreSQL `pgvector` (`pgvector-python` with SQLAlchemy).
- [ ] MongoDB Atlas Vector Search.
- [ ] Qdrant.
- [ ] Chroma.
- [ ] FAISS.
- [ ] Weaviate, Milvus, and Pinecone awareness.
- [ ] Choosing a vector database.

### Chapter 5: Retrieval Engineering
- [ ] Query embeddings.
- [ ] Top-k retrieval.
- [ ] Similarity thresholds.
- [ ] Metadata filters.
- [ ] Hybrid retrieval.
- [ ] Keyword search.
- [ ] BM25 (`rank_bm25`, PostgreSQL full-text search, OpenSearch).
- [ ] Dense retrieval.
- [ ] Reciprocal rank fusion.
- [ ] Reranking (cross-encoders and hosted rerankers).
- [ ] Query rewriting.
- [ ] Query expansion and HyDE.

### Chapter 6: RAG Pipeline
- [ ] Document ingestion.
- [ ] Index creation.
- [ ] Query processing.
- [ ] Retrieval.
- [ ] Reranking.
- [ ] Context assembly.
- [ ] Prompt construction.
- [ ] LLM generation.
- [ ] Source attribution.
- [ ] Citation validation.
- [ ] Orchestration libraries awareness (LangChain, LlamaIndex, Haystack).
- [ ] Building the pipeline without a framework first.

### Chapter 7: Advanced RAG
- [ ] Parent-child retrieval.
- [ ] Multi-query RAG.
- [ ] Contextual retrieval.
- [ ] Multi-hop retrieval.
- [ ] Query decomposition.
- [ ] Agentic RAG.
- [ ] Graph RAG.
- [ ] Knowledge graph awareness.
- [ ] Multimodal RAG.

### Chapter 8: RAG Evaluation
- [ ] Retrieval precision.
- [ ] Retrieval recall.
- [ ] Context relevance.
- [ ] Faithfulness.
- [ ] Answer relevance.
- [ ] Citation correctness.
- [ ] Groundedness.
- [ ] Golden datasets.
- [ ] Evaluation pipelines (Ragas, DeepEval, TruLens awareness).
- [ ] LLM-as-judge and its biases.
- [ ] Regression testing with `pytest`.

### Chapter 9: Production RAG
- [ ] Ingestion workers.
- [ ] Incremental indexing.
- [ ] Re-indexing.
- [ ] Document updates.
- [ ] Deletion.
- [ ] Access control.
- [ ] Tenant isolation.
- [ ] Caching.
- [ ] Monitoring.
- [ ] Cost management.
- [ ] Failure handling.

### Phase 14 Practical Milestone & Capstone Deliverables
Build a document intelligence system with:
- [ ] PDF uploads.
- [ ] Document extraction.
- [ ] Chunking.
- [ ] Embeddings.
- [ ] PostgreSQL with `pgvector` (or MongoDB Atlas Vector Search or Qdrant).
- [ ] Semantic retrieval.
- [ ] Reranking.
- [ ] Source citations.
- [ ] Streaming answers.
- [ ] Evaluation tests.
- [ ] User-level document permissions.

---

## Phase 15: Agentic AI Engineering

**Status:** UPCOMING  
**Curriculum Goal:** Build AI agents that can plan, use tools, maintain state, and execute controlled multi-step workflows.

### Chapter 1: Agent Fundamentals
- [ ] What is an AI agent?
- [ ] Agent vs chatbot.
- [ ] Agent vs workflow.
- [ ] LLM-powered systems.
- [ ] Agent components.
- [ ] Autonomy.
- [ ] Control flow.
- [ ] Agent limitations.
- [ ] When agents are appropriate.
- [ ] When deterministic workflows are better.

### Chapter 2: Agent Execution Loop
- [ ] User goals.
- [ ] Context.
- [ ] Decision generation.
- [ ] Action selection.
- [ ] Tool execution.
- [ ] Observation.
- [ ] Feedback.
- [ ] Iteration.
- [ ] Completion.
- [ ] Stopping conditions.
- [ ] Maximum iterations.
- [ ] Failure handling.

### Chapter 3: Tool Engineering
- [ ] Tool definitions.
- [ ] Tool schemas.
- [ ] Function calling.
- [ ] Input validation with Pydantic.
- [ ] Execution.
- [ ] Output serialization.
- [ ] Tool registries.
- [ ] Permissions.
- [ ] Timeouts.
- [ ] Retries.
- [ ] Idempotency.
- [ ] Side-effect management.
- [ ] Tool security.

### Chapter 4: Agent Planning
- [ ] Goal decomposition.
- [ ] Task planning.
- [ ] ReAct.
- [ ] Plan-and-execute.
- [ ] Reflection.
- [ ] Self-correction.
- [ ] Task dependencies.
- [ ] Planning limitations.
- [ ] Deterministic planning boundaries.

### Chapter 5: Agent State and Memory
- [ ] What is agent state?
- [ ] Working memory.
- [ ] Conversation history.
- [ ] Episodic memory.
- [ ] Semantic memory.
- [ ] Long-term memory.
- [ ] State persistence.
- [ ] Checkpointing.
- [ ] Memory retrieval.
- [ ] Memory summarization.
- [ ] Memory limitations.

### Chapter 6: Agent Orchestration
- [ ] Sequential workflows.
- [ ] Conditional workflows.
- [ ] Graph-based execution.
- [ ] State machines.
- [ ] Nodes and edges.
- [ ] Conditional routing.
- [ ] Parallel execution.
- [ ] Branching.
- [ ] State transitions.
- [ ] Workflow recovery.

### Chapter 7: LangGraph
- [ ] Why LangGraph exists.
- [ ] Graph fundamentals and `StateGraph`.
- [ ] State schemas with `TypedDict` or Pydantic.
- [ ] Reducers (for example `add_messages`).
- [ ] Nodes.
- [ ] Edges.
- [ ] Conditional edges.
- [ ] `Command` and `Send` for routing and fan-out.
- [ ] State updates.
- [ ] Checkpointers (in-memory and PostgreSQL).
- [ ] Persistence and threads.
- [ ] Interrupts.
- [ ] Human-in-the-loop.
- [ ] Resuming execution and time travel.
- [ ] Streaming modes.
- [ ] Subgraphs.

### Chapter 8: Agent Framework Ecosystem
- [ ] LangGraph.
- [ ] OpenAI Agents SDK.
- [ ] Pydantic AI.
- [ ] Claude Agent SDK.
- [ ] Google Agent Development Kit.
- [ ] CrewAI.
- [ ] AutoGen and Microsoft Agent Framework awareness.
- [ ] `smolagents`.
- [ ] LlamaIndex agents.
- [ ] Durable execution for agents (Temporal awareness).
- [ ] Building a minimal agent without a framework.
- [ ] Framework selection criteria.

### Chapter 9: Multi-Agent Systems
- [ ] What is a multi-agent system?
- [ ] Why multiple agents?
- [ ] Supervisor architecture.
- [ ] Hierarchical agents.
- [ ] Collaborative agents.
- [ ] Agent delegation.
- [ ] Communication.
- [ ] Shared state.
- [ ] Coordination.
- [ ] Parallel agents.
- [ ] Failure propagation.
- [ ] Multi-agent limitations.

### Chapter 10: Model Context Protocol (MCP)
- [ ] Model Context Protocol.
- [ ] Why MCP exists.
- [ ] Clients.
- [ ] Servers.
- [ ] Tools.
- [ ] Resources.
- [ ] Prompts.
- [ ] Transports (`stdio` and Streamable HTTP).
- [ ] Tool discovery.
- [ ] Protocol lifecycle.
- [ ] Authentication (OAuth).
- [ ] Security.
- [ ] Building servers and clients with the Python SDK and FastMCP.
- [ ] Testing with MCP Inspector.
- [ ] MCP integration with agents.

### Chapter 11: Agent Security
- [ ] Prompt injection.
- [ ] Tool injection.
- [ ] Unauthorized actions.
- [ ] Permission boundaries.
- [ ] Least privilege.
- [ ] Sandboxing.
- [ ] Human approvals.
- [ ] Sensitive data.
- [ ] Tool output validation.
- [ ] Audit logs.
- [ ] Budget limits.
- [ ] Infinite-loop prevention.

### Chapter 12: Agent Evaluation
- [ ] Task success.
- [ ] Tool selection accuracy.
- [ ] Tool execution accuracy.
- [ ] Trajectory evaluation.
- [ ] Deterministic tests.
- [ ] Golden test cases.
- [ ] Human evaluation.
- [ ] Failure analysis.
- [ ] Regression testing.
- [ ] Agent observability.

### Phase 15 Practical Milestone & Capstone Deliverables
Build a research and execution agent that:
- [ ] Accepts a complex user goal.
- [ ] Decomposes it into subtasks.
- [ ] Searches external information.
- [ ] Uses controlled tools.
- [ ] Maintains persistent state.
- [ ] Generates reports.
- [ ] Validates its results.
- [ ] Requests human approval before sensitive operations.
- [ ] Recovers from failures.

---

## Phase 16: Production AI Systems and AI Backend Architecture

**Status:** UPCOMING  
**Curriculum Goal:** Combine backend engineering, LLM application development, RAG, and agentic AI into reliable production systems.

### Chapter 1: Production AI Architecture
- [ ] AI backend architecture.
- [ ] Model provider abstraction.
- [ ] LLM gateway concepts (LiteLLM proxy and custom gateways).
- [ ] Application service layer.
- [ ] Agent service layer.
- [ ] RAG service layer.
- [ ] Database architecture.
- [ ] Queue architecture.
- [ ] Storage architecture.
- [ ] Multi-tenant systems.

### Chapter 2: AI Workload Management
- [ ] Long-running AI tasks.
- [ ] Background workers.
- [ ] Queue-based execution.
- [ ] Task status tracking.
- [ ] Job persistence.
- [ ] Cancellation.
- [ ] Retries.
- [ ] Checkpointing.
- [ ] Resumption.
- [ ] Worker scaling.
- [ ] Concurrency control.
- [ ] Durable workflow engines (Temporal) awareness.

### Chapter 3: AI Observability
- [ ] Request tracing.
- [ ] Model call tracing.
- [ ] Prompt and response logging.
- [ ] Token usage.
- [ ] Cost tracking.
- [ ] Latency monitoring.
- [ ] Tool execution tracing.
- [ ] Agent trajectory logging.
- [ ] Error classification.
- [ ] Sensitive-data redaction.
- [ ] OpenTelemetry GenAI conventions and tools such as Langfuse, LangSmith, and Phoenix.

### Chapter 4: AI Evaluation Infrastructure
- [ ] Model evaluation.
- [ ] Prompt evaluation.
- [ ] RAG evaluation.
- [ ] Agent evaluation.
- [ ] Dataset creation.
- [ ] Golden datasets.
- [ ] Regression tests.
- [ ] Human review.
- [ ] Evaluation pipelines in CI.
- [ ] Model comparison.

### Chapter 5: Security and Governance
- [ ] API key protection.
- [ ] Data privacy.
- [ ] Tenant isolation.
- [ ] Prompt injection defense.
- [ ] Tool authorization.
- [ ] Data retention.
- [ ] PII handling (detection and redaction).
- [ ] Audit trails.
- [ ] Human approval.
- [ ] Secure file processing.
- [ ] Secure agent execution and sandboxing.

### Chapter 6: AI Performance Optimization
- [ ] Token optimization.
- [ ] Context compression.
- [ ] Prompt caching.
- [ ] Response caching.
- [ ] Semantic caching.
- [ ] Model routing.
- [ ] Small vs large models.
- [ ] Batching.
- [ ] Concurrency limits.
- [ ] Streaming.
- [ ] Cost-performance trade-offs.

### Chapter 7: Deployment and Scaling
- [ ] Dockerized AI applications.
- [ ] API deployment.
- [ ] Worker deployment.
- [ ] Database scaling.
- [ ] Redis deployment.
- [ ] Vector database deployment.
- [ ] Cloud object storage.
- [ ] AWS infrastructure.
- [ ] CI/CD.
- [ ] Monitoring.
- [ ] Autoscaling.
- [ ] Failure recovery.

### Chapter 8: Advanced AI System Design
- [ ] Designing a ChatGPT-like application.
- [ ] Designing a document intelligence platform.
- [ ] Designing an AI customer support system.
- [ ] Designing a long-running research agent.
- [ ] Designing an AI workflow automation platform.
- [ ] Designing a multi-tenant RAG service.
- [ ] Designing an agent execution platform.
- [ ] Gathering requirements.
- [ ] Estimating workload.
- [ ] Designing APIs and database schemas.
- [ ] Identifying components and data flows.
- [ ] Identifying bottlenecks.
- [ ] Discussing failures.
- [ ] Addressing security.
- [ ] Explaining scalability and trade-offs.

### Phase 16 Practical Milestone & Capstone Deliverables (Final Capstone)
Design and build an AI platform that includes:
- [ ] User authentication.
- [ ] Workspace and project management.
- [ ] LLM provider integration.
- [ ] Streaming responses.
- [ ] Tool calling.
- [ ] Document ingestion and RAG.
- [ ] Agent orchestration.
- [ ] Background execution.
- [ ] Persistent agent state.
- [ ] Human approval.
- [ ] Usage tracking and cost monitoring.
- [ ] Evaluation.
- [ ] Observability.
- [ ] Docker deployment.
- [ ] Automated tests.

---

## Appendix: Core Toolchain Reference

A compact map of the default tools this curriculum standardises on. Alternatives are introduced inside each phase.

| Layer | Default tools |
| :--- | :--- |
| **Interpreter and env** | CPython 3.13/3.14, `uv`, `venv`, `pyenv` awareness |
| **Lint, format, types** | Ruff, `mypy` or `pyright`, `pre-commit` |
| **Testing** | `pytest`, `pytest-asyncio`, Hypothesis, `coverage`, Testcontainers |
| **Web frameworks** | FastAPI + Starlette, Django + DRF, Flask |
| **Servers** | `uvicorn`, `gunicorn`, Granian, Nginx |
| **Validation and config** | Pydantic v2, `pydantic-settings` |
| **Databases** | PostgreSQL, SQLAlchemy 2.0, Alembic, MongoDB (PyMongo), Redis (`redis-py`) |
| **Background and messaging** | Celery, Arq, Dramatiq, RabbitMQ, Kafka, Temporal awareness |
| **Observability** | `structlog`, OpenTelemetry, Prometheus, Sentry, Langfuse |
| **Scientific stack** | NumPy, pandas, PyTorch, scikit-learn, Jupyter |
| **LLM layer** | OpenAI, Anthropic, Gemini SDKs, LiteLLM, Instructor, Pydantic AI |
| **Retrieval** | `pgvector`, Qdrant, FAISS, `sentence-transformers`, rerankers, Ragas |
| **Agents** | LangGraph, OpenAI Agents SDK, Claude Agent SDK, MCP Python SDK (FastMCP) |
| **Deployment** | Docker, Compose, GitHub Actions, AWS, Kubernetes awareness |
