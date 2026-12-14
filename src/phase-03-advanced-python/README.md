# Phase 3: Advanced Python Programming

**Goal:** Become comfortable writing idiomatic, maintainable, and professional Python — from iterators, generators, and context managers to metaprogramming, data structures, regex, and utilities.

> **How to read this phase:** Every chapter opens with everyday analogies before exact Python 3.13/3.14 rules, includes visual **Mermaid diagrams**, and marks heavy sections as **Deep Dive (Optional / Skim for Now)** so you never feel stuck.

---

## Chapters

| # | Chapter | What You'll Learn | Notes |
| :---: | :--- | :--- | :--- |
| 1 | [Iterables and Iterators](./ch01-iterables-and-iterators.md) | Iteration protocol (`__iter__`/`__next__`), `StopIteration`, lazy iteration, `itertools`, `collections.abc` | [Read Chapter 1](./ch01-iterables-and-iterators.md) |
| 2 | [Generators](./ch02-generators.md) | `yield`, frame suspension, `send()`/`yield from`/`throw()`/`close()`, lazy pipelines, state machines, async generators | [Read Chapter 2](./ch02-generators.md) |
| 3 | [Comprehensions, Unpacking and Pythonic Idioms](./ch03-comprehensions-unpacking-and-idioms.md) | Comprehensions, walrus `:=`, `*rest`/`**`, dict merging, `match`/`case` destructuring, Zen of Python, anti-patterns | [Read Chapter 3](./ch03-comprehensions-unpacking-and-idioms.md) |
| 4 | [Modules, Packages and the Import System](./ch04-modules-packages-and-import-system.md) | Packages, `__init__.py`, namespace packages, `sys.path`, `sys.meta_path`, `sys.modules`, circular imports, `PEP 810` | [Read Chapter 4](./ch04-modules-packages-and-import-system.md) |
| 5 | [Functional Patterns and Context Managers](./ch05-functional-patterns-and-context-managers.md) | Pure functions, `functools`, `operator`, `with` (`__enter__`/`__exit__`), `contextlib` (`ExitStack`), async CM | [Read Chapter 5](./ch05-functional-patterns-and-context-managers.md) |
| 6 | [Metaclasses, Descriptors and Metaprogramming](./ch06-metaclasses-descriptors-and-metaprogramming.md) | `type(name, bases, ns)`, `__prepare__`/`__new__`/`__call__`, `__init_subclass__`, `ABCMeta`, `ast`, Django/Pydantic | [Read Chapter 6](./ch06-metaclasses-descriptors-and-metaprogramming.md) |
| 7 | [Collections, Data Structures and Binary Data](./ch07-collections-data-structures-and-binary-data.md) | `deque`/`Counter`/`ChainMap`, `heapq`/`bisect`, `memoryview`, `struct`, endianness, `TopologicalSorter`, `pickle` risks | [Read Chapter 7](./ch07-collections-data-structures-and-binary-data.md) |
| 8 | [Regular Expressions](./ch08-regular-expressions.md) | `re` module, quantifiers, named groups, lookarounds, flags, ReDoS & atomic groups, `regex`, when not to use regex | [Read Chapter 8](./ch08-regular-expressions.md) |
| 9 | [Date, Time, Internationalisation and Utilities](./ch09-date-time-i18n-and-utilities.md) | `datetime`, naive vs aware, `zoneinfo`, ISO 8601, `monotonic`/`perf_counter`, DST pitfalls, `Decimal`, `uuid`, `secrets` | [Read Chapter 9](./ch09-date-time-i18n-and-utilities.md) |

---

## Capstone Project

- [Phase 3 Capstone: Reusable Python Utility Library (Published Wheel & Sdist)](./capstone-project.md)
