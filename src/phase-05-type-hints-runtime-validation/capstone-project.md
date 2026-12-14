# Phase 5 Capstone Project: Hardening the Phase 3 Utility Library with Types & Pydantic

> **Navigation:** [← Chapter 8: Typing Tooling and Configuration](./ch08-typing-tooling-and-configuration.md) | [Phase 5 Home](./README.md)

## Goal
Take the reusable `pytoolkit` utility library from **Phase 3** and upgrade it to production-grade type safety and runtime validation.

## Requirements Checklist
- [ ] **Strict `mypy` or `pyright` configuration** in `pyproject.toml` (zero errors in `--strict` / `strict` mode).
- [ ] **Generics, `Protocol`, and `ParamSpec`** for higher-order decorators (`retry`, `memoize`, `debounce`, `throttle`) so wrapped functions keep their exact parameter & return types.
- [ ] **Discriminated unions** for result and error types (e.g., `Literal["ok"]` vs `Literal["error"]` with `assert_never` exhaustiveness).
- [ ] **Pydantic-based runtime validation** (`pydantic` + `pydantic-settings`) for library configuration.
- [ ] **A shipped `py.typed` marker** inside `src/pytoolkit/py.typed` (PEP 561).
- [ ] **Tests, including type-level tests** (using `typing.assert_type` verified by `mypy`/`pyright` in CI).
- [ ] **Type checking in CI** (GitHub Actions workflow running `mypy` / `pyright` + `ruff` + `pytest`).

---

## Key Implementation Hints
- **Decorators with `ParamSpec`:** Use Python 3.12+ PEP 695 syntax `def retry[**P, R](func: Callable[P, R]) -> Callable[P, R]:` (or `ParamSpec("P")` + `TypeVar("R")`).
- **Type-Level Tests:** Create `tests/test_types.py` with `from typing import assert_type` and run `mypy tests/test_types.py` in CI so any regression in inferred types fails the build!
- **Pydantic Boundary:** Validate external config dictionaries/files/env vars with `BaseSettings` or `BaseModel` at the entry point, then pass strongly typed objects internally.

---

> **Next Phase:** [Phase 6: Professional Python Software Engineering →](../phase-06-professional-software-engineering/README.md)
