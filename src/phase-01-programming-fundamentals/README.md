# Phase 1: Python Programming Fundamentals

**Goal:** Build strong Python fundamentals without leaving conceptual gaps — starting from your very first variable all the way to functions, error handling, and Python's standard library.

> **New to programming?** Every chapter here starts with everyday analogies before showing exact Python rules from the official documentation. You don't need any prior coding experience!
>
> Don't worry if terms like `walrus :=`, `LBYL vs EAFP`, `MappingProxyType`, or `ExceptionGroup` look unfamiliar right now—every advanced section is marked so you can skim it on your first pass!

---

## Chapters

| # | Chapter | What You'll Learn | Notes |
| :---: | :--- | :--- | :--- |
| 1 | [Variables, Names and Assignment](./ch01-variables-names-and-assignment.md) | How Python names point to objects, `is` vs `==`, mutability, unpacking, walrus `:=` | [Read Chapter 1](./ch01-variables-names-and-assignment.md) |
| 2 | [Built-in Scalar Types and Values](./ch02-built-in-scalar-types-and-values.md) | Numbers (`int`, `float`, `Decimal`, `Fraction`), `bool`, `None`, `str`, `bytes`, truthiness | [Read Chapter 2](./ch02-built-in-scalar-types-and-values.md) |
| 3 | [Type Conversion and Coercion](./ch03-type-conversion-and-coercion.md) | Converting between types, `round()`, `__str__` vs `__repr__`, `ValueError`, LBYL vs EAFP | [Read Chapter 3](./ch03-type-conversion-and-coercion.md) |
| 4 | [Operators](./ch04-operators.md) | Math (`/`, `//`, `%`), comparisons, `and`/`or`/`not`, short-circuiting, `in`, `is`, precedence | [Read Chapter 4](./ch04-operators.md) |
| 5 | [Strings and Text](./ch05-strings-and-text.md) | Indexing, slicing, f-strings, string methods, Unicode, UTF-8, `encode`/`decode` | [Read Chapter 5](./ch05-strings-and-text.md) |
| 6 | [Control Flow](./ch06-control-flow.md) | `if`/`elif`/`else`, `match`/`case` pattern matching, guard clauses, indentation | [Read Chapter 6](./ch06-control-flow.md) |
| 7 | [Loops and Iteration](./ch07-loops-and-iteration.md) | `for`, `while`, `range()`, `enumerate()`, `zip()`, comprehensions, `itertools` | [Read Chapter 7](./ch07-loops-and-iteration.md) |
| 8 | [Lists and Tuples](./ch08-lists-and-tuples.md) | Lists, sorting, shallow vs deep copy, tuples, named tuples, `deque`, `heapq` | [Read Chapter 8](./ch08-lists-and-tuples.md) |
| 9 | [Dictionaries and Sets](./ch09-dictionaries-and-sets.md) | Key-value lookup, hashability, `defaultdict`, `Counter`, sets, `json`, `MappingProxyType` | [Read Chapter 9](./ch09-dictionaries-and-sets.md) |
| 10 | [Functions](./ch10-functions.md) | `def`, `return`, `*args`/`**kwargs`, LEGB scope, `lambda`, closures, recursion, decorators preview | [Read Chapter 10](./ch10-functions.md) |
| 11 | [Error Handling](./ch11-error-handling.md) | Exceptions, `try`/`except`/`else`/`finally`, custom errors, `ExceptionGroup`, best practices | [Read Chapter 11](./ch11-error-handling.md) |
| 12 | [Built-in Functions and Standard Library](./ch12-built-in-functions-and-stdlib.md) | Core built-ins, `math`, `datetime`, `pathlib`, `json`, `csv`, `argparse`, `logging`, File I/O | [Read Chapter 12](./ch12-built-in-functions-and-stdlib.md) |

---

## Visual Memory Model Guide

- [How Memory Works in Python: A Visual Beginner’s Guide](./memory-model-visual-guide.md) — Diagrams and plain-English explanations of RAM, Stack vs. Heap, `PyObject`, rebinding vs. mutation, numbers, strings, lists, tuples, dicts/sets hash tables, and function call frames/closures.

---

## Capstone Projects

- [Phase 1 Capstone Projects: 4 Progressive CLI Apps + `pytest` Tests](./capstone-project.md)
