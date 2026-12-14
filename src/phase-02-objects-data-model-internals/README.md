# Phase 2: Objects, the Data Model, and CPython Internals

**Goal:** Understand Python’s object model, name binding, memory behavior, and execution internals — starting with simple everyday analogies and building up to how CPython actually runs your code under the hood.

> **New to OOP or internals?** Every chapter starts with plain-English analogies before diving into Python's official rules. Heavy C-level sections are marked **Deep Dive** so you can skim them on a first read and revisit anytime.

---

## Chapters

| # | Chapter | What You'll Learn | Notes |
| :---: | :--- | :--- | :--- |
| 1 | [OOP Fundamentals](./ch01-oop-fundamentals.md) | Classes, instances, `self`, `__init__`/`__new__`, `@property`, `@classmethod`, `__slots__`, `dataclass`, `Enum` | [Read Chapter 1](./ch01-oop-fundamentals.md) |
| 2 | [OOP Principles in Python](./ch02-oop-principles-in-python.md) | Encapsulation, abstraction, inheritance, `super()`, MRO & C3, mixins, `ABC`, `Protocol`, composition | [Read Chapter 2](./ch02-oop-principles-in-python.md) |
| 3 | [The Python Data Model](./ch03-the-python-data-model.md) | Dunder methods, attribute lookup algorithm, descriptors (`__get__`/`__set__`), bound methods, `__call__` | [Read Chapter 3](./ch03-the-python-data-model.md) |
| 4 | [Namespaces, Scope and Name Binding](./ch04-namespaces-scope-and-name-binding.md) | LEGB rule, `global`/`nonlocal`, class/comprehension scope, fast locals, late binding, `PEP 649`/`749` | [Read Chapter 4](./ch04-namespaces-scope-and-name-binding.md) |
| 5 | [Python Memory Management](./ch05-python-memory-management.md) | `PyObject`, refcounting, cyclic `gc`, `pymalloc`, PEP 683 immortals, `weakref`, leaks, `tracemalloc` | [Read Chapter 5](./ch05-python-memory-management.md) |
| 6 | [Python Execution Internals](./ch06-python-execution-internals.md) | Code objects, frames, `dis`, stack machine, PEP 659 specialization, JIT, GIL, subinterpreters, PEP 703 | [Read Chapter 6](./ch06-python-execution-internals.md) |
| 7 | [Closures, Decorators and Function Objects](./ch07-closures-decorators-and-function-objects.md) | Function attributes, closure `cell`s, `functools.wraps`, parameterized decorators, `cache`, `partial`, `singledispatch` | [Read Chapter 7](./ch07-closures-decorators-and-function-objects.md) |

---

## Capstone Project

- [Phase 2 Capstone: OOP System & Internals Lab](./capstone-project.md)
