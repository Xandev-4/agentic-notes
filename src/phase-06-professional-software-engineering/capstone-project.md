# Phase 6 Capstone Project: Production-Structured Python Application

> **Navigation:** [← Chapter 8: Design Patterns in Python](./ch08-design-patterns-in-python.md) | [Phase 6 Home](./README.md)

## Goal
Create a professionally structured Python application (CLI or small service) with full configuration, structured logging, linting, strict type checking, automated testing with coverage thresholds, documentation, GitHub Actions CI, and a packaged release.

## Requirements Checklist
- [ ] **Configuration, logging, and structured error handling:** `pydantic-settings` + `structlog` (or `logging` JSON) + custom exception hierarchy.
- [ ] **Linting and formatting with Ruff:** `ruff check` and `ruff format --check` configured in `pyproject.toml`.
- [ ] **Strict type checking:** `mypy --strict` or `pyright` passing cleanly.
- [ ] **Automated testing with `pytest` and coverage thresholds:** e.g., `--cov=your_pkg --cov-fail-under=85`.
- [ ] **Documentation:** Clear `README.md` plus API docs (e.g., `mkdocs` or docstrings).
- [ ] **CI through GitHub Actions across multiple Python versions:** Matrix testing `3.12`, `3.13`, `3.14` with `uv` dependency caching.
- [ ] **Packaging:** Built wheel (`.whl`) and tagged Git release (`v0.1.0`).

---

## Suggested GitHub Actions Workflow (`.github/workflows/ci.yml`)
```yaml
name: CI
on: [push, pull_request]
jobs:
  test:
    runs-on: ubuntu-latest
    strategy:
      matrix:
        python-version: ["3.12", "3.13", "3.14"]
    steps:
      - uses: actions/checkout@v4
      - uses: astral-sh/setup-uv@v5
        with:
          python-version: ${{ matrix.python-version }}
          enable-cache: true
      - run: uv sync --frozen
      - run: uv run ruff check .
      - run: uv run ruff format --check .
      - run: uv run mypy src tests
      - run: uv run pytest --cov --cov-fail-under=85
```

---

> **Next Phase:** [Phase 7: Computer Networking and Web Fundamentals →](../phase-07-networking-web-fundamentals/README.md)
