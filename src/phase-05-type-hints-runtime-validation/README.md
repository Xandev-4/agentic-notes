# Phase 5: Type Hints and Runtime Validation

**Goal:** Master Python’s type system as the type layer of a professional Python codebase — and use **Pydantic v2** to validate untrusted data at runtime boundaries.

> **How to read this phase:** Every chapter opens with everyday analogies before exact Python 3.13/3.14 & PEP rules, includes visual **Mermaid diagrams**, and marks heavy type-theory topics (variance, `ParamSpec`, `dataclass_transform`) as **Deep Dive (Optional / Skim for Now)** so you build intuition first.

---

## Chapters

| # | Chapter | What You'll Learn | Notes |
| :---: | :--- | :--- | :--- |
| 1 | [Why Type Hints](./ch01-why-type-hints.md) | Static vs. dynamic checking, gradual typing, `mypy`/`pyright`, `py.typed`, `.pyi` stubs, `PEP 649` | [Read Chapter 1](./ch01-why-type-hints.md) |
| 2 | [Type System Basics](./ch02-type-system-basics.md) | Built-in generics, `Any`/`object`/`Never`, `X \| None`, `Literal`, `Final`, `PEP 695` `type`, `Callable`, `Annotated` | [Read Chapter 2](./ch02-type-system-basics.md) |
| 3 | [Functions, Type Narrowing and Protocols](./ch03-functions-type-narrowing-and-protocols.md) | `@overload`, `TypeGuard`/`TypeIs`, `assert_never`, discriminated unions, `Protocol`, `Self`, `@override` | [Read Chapter 3](./ch03-functions-type-narrowing-and-protocols.md) |
| 4 | [Generics](./ch04-generics.md) | `TypeVar` & `PEP 695` `def f[T]`, bounds, `ParamSpec`/`Concatenate`, `TypeVarTuple`, variance, `PEP 696` defaults | [Read Chapter 4](./ch04-generics.md) |
| 5 | [Advanced Typing](./ch05-advanced-typing.md) | `TypedDict`, `dataclass_transform`, `NewType`, `LiteralString`, recursive types, `stubgen`, `typing_extensions` | [Read Chapter 5](./ch05-advanced-typing.md) |
| 6 | [Classes, Dataclasses and Typed OOP](./ch06-classes-dataclasses-and-typed-oop.md) | Class attrs, `__slots__`, `dataclass` options, `attrs`/`msgspec`, `Enum` typing, ABCs vs. Protocols, descriptors | [Read Chapter 6](./ch06-classes-dataclasses-and-typed-oop.md) |
| 7 | [Runtime Validation with Pydantic](./ch07-runtime-validation-with-pydantic.md) | System boundaries, Pydantic v2 `BaseModel`, `Field`, validators, `TypeAdapter`, `pydantic-settings`, `pydantic-core` | [Read Chapter 7](./ch07-runtime-validation-with-pydantic.md) |
| 8 | [Typing Tooling and Configuration](./ch08-typing-tooling-and-configuration.md) | `mypy` strict, `pyright`, `pyproject.toml`, CI, Ruff `ANN`/`TCH`/`UP`, `reveal_type`, `beartype`/`typeguard` | [Read Chapter 8](./ch08-typing-tooling-and-configuration.md) |

---

## Capstone Project

- [Phase 5 Capstone: Fully Typed & Pydantic-Validated Utility Library](./capstone-project.md)
