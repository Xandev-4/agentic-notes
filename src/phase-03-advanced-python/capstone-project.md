# Phase 3 Capstone Project: Reusable Python Utility Library

> **Navigation:** [← Chapter 9: Date, Time, Internationalisation and Utilities](./ch09-date-time-i18n-and-utilities.md) | [Phase 3 Home](./README.md)

---

## Goal
Build, document, test, and package a **reusable Python utility library** (e.g., `pytoolkit`) that brings together everything from Phase 3.

## Requirements Checklist
- [ ] A `src` layout and a publish-ready `pyproject.toml`.
- [ ] Docstrings and type hints throughout.
- [ ] Higher-order wrappers (`retry`, `memoize`, `debounce`, `throttle`).
- [ ] Generators and custom iterators (e.g., `chunked_stream`, `sliding_window`).
- [ ] Context managers (`timer`, `temp_dir`, `resource_guard`).
- [ ] Configuration management (e.g., loading TOML/env config cleanly).
- [ ] Unit tests with `pytest` and coverage (`pytest-cov`).
- [ ] Package documentation (`README.md` + API usage examples).
- [ ] A built wheel (`.whl`) and source distribution (`.tar.gz`).

> **Starter Hint (`debounce` vs `throttle`):** `debounce(wait)` delays invoking the wrapped function until `wait` seconds have elapsed since the *last* call (great for search-as-you-type). `throttle(interval)` ensures the wrapped function runs *at most once* every `interval` seconds (great for rate-limiting scroll/progress callbacks).

---

## Recommended Project Structure
```text
pytoolkit/
├── pyproject.toml
├── README.md
├── src/
│   └── pytoolkit/
│       ├── __init__.py
│       ├── config.py
│       ├── context.py
│       ├── decorators.py
│       └── iterutils.py
└── tests/
    ├── test_config.py
    ├── test_context.py
    ├── test_decorators.py
    └── test_iterutils.py
```

## Build & Verify Commands
```bash
# Run tests with coverage
uv run pytest --cov=pytoolkit --cov-report=term-missing

# Build wheel (.whl) and source distribution (.tar.gz)
uv build
```
*(Or with `pip` + `build`: `python -m build` inside your activated `.venv`.)*

---

> **Navigation:** [← Chapter 9: Date, Time, Internationalisation and Utilities](./ch09-date-time-i18n-and-utilities.md) | [Phase 3 Home](./README.md)
