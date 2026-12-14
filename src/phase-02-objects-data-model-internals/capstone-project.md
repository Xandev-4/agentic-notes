# Phase 2 Capstone Project: OOP System & Python Internals Lab

## Goal
Build a real OOP application **and** run hands-on experiments that let you *observe* Python's data model, memory management, bytecode, and decorators in action — instead of merely reading about them.

## Requirements Checklist
- [ ] **Project 1:** Library Management System using OOP (`dataclasses`, ABCs, properties, enums)
- [ ] **Project 2:** Data Model Experiments (re-implement `property`, a simple `Enum`, and `isinstance` behaviour with descriptors and metaclass hooks)
- [ ] **Project 3:** Memory Behavior Experiments (create, diagnose, and fix a leak with `tracemalloc` and `objgraph`; demonstrate a reference cycle collected by `gc`)
- [ ] **Project 4:** Bytecode Inspection Exercises (compare `dis` output for equivalent code, observe adaptive specialization)
- [ ] **Project 5:** A Decorator Toolkit (`timing`, `retry`, `cache`, `call-counting`) with full `pytest` tests

---

## 1. Library Management System (`library_system/`)
**Skills practiced:** `dataclass(frozen=True, slots=True)`, `StrEnum`/`Enum`, `abc.ABC`, computed `@property` or `__post_init__` validation.
- Create `BookStatus(StrEnum)` (`AVAILABLE`, `BORROWED`, `RESERVED`).
- Create a `LibraryItem(ABC)` base class with an abstract `checkout()` method.
- Create `Book` and `Member` dataclasses with computed `@property` or `__post_init__` validation checks (e.g., ISBN or max borrowed books; note that `@property` setters on `frozen=True` dataclasses raise `FrozenInstanceError` if assigning to `self`).

## 2. Data Model Experiments (`experiments/data_model.py`)
- **`MyProperty`:** Build your own descriptor class using `__get__`, `__set__`, `__delete__`, and `__set_name__` that mimics `@property`.
- **`SimpleEnum`:** Build a minimal enum-like base using `__init_subclass__` or a metaclass. *Hint:* `__init_subclass__(cls)` runs automatically when a subclass is defined, letting you inspect `cls.__dict__` or attach class attributes without a custom metaclass.
- **Custom `isinstance`:** Implement `__instancecheck__` on a metaclass to customize `isinstance(obj, MyProtocolLike)`. *Hint:* define `class ProtocolMeta(type): def __instancecheck__(cls, instance): ...` and pass `metaclass=ProtocolMeta` on `MyProtocolLike`.

## 3. Memory Behavior Experiments (`experiments/memory_lab.py`)
- Create a deliberate memory leak (e.g., an unbounded module-level list or cache), snapshot before/after with `tracemalloc.take_snapshot()`, print `top_stats('lineno')`, and fix it.
- Create a reference cycle (`a.other = b; b.other = a`), delete `a` and `b`, and show `gc.collect()` reclaiming them (and use `objgraph` — requires `pip install objgraph` — or `weakref.ref` to confirm they are gone).

## 4. Bytecode Inspection Exercises (`experiments/bytecode_lab.py`)
- Compare `dis.dis(...)` for a `for`-loop vs. a list comprehension, and for local vs. global variable lookups (`LOAD_FAST` vs. `LOAD_GLOBAL`).
- Run a hot function 10+ times and inspect `dis.dis(fn, adaptive=True)` to observe PEP 659 specialized opcodes (such as `BINARY_OP_ADD_INT`).

## 5. Decorator Toolkit (`toolkit/decorators.py` + `tests/test_decorators.py`)
- Implement `@timer`, `@retry(max_attempts=3)`, `@memoize`, and `@count_calls` using `functools.wraps`.
- Write a `pytest` suite verifying return values, preserved `__name__`/`__doc__`, retry behavior on exceptions, and call counts.
