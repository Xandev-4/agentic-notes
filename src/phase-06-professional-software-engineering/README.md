# Phase 6: Professional Python Software Engineering

**Goal:** Learn how production-quality Python projects are organized, configured, logged, tested, version-controlled, packaged, and maintained.

> **How to read this phase:** Every chapter opens with everyday analogies before exact industry & Python 3.13/3.14 standards, includes visual **Mermaid diagrams**, and marks advanced patterns (ports & adapters, `memray`, mutation testing, `git bisect`) as **Deep Dive (Optional / Skim for Now)** so you build confidence step by step.

---

## Chapters

| # | Chapter | What You'll Learn | Notes |
| :---: | :--- | :--- | :--- |
| 1 | [Project Architecture](./ch01-project-architecture.md) | Separation of concerns, layered & domain/infra design, `src` layout, dependency inversion, ports & adapters | [Read Chapter 1](./ch01-project-architecture.md) |
| 2 | [Dependency Management and Packaging](./ch02-dependency-management-and-packaging.md) | `uv`/`pip`/Poetry/Hatch, `pyproject.toml`, lock files, PEP 440, workspaces, `pip-audit`, wheels, PyPI publishing | [Read Chapter 2](./ch02-dependency-management-and-packaging.md) |
| 3 | [Configuration and Environment Variables](./ch03-configuration-and-environment-variables.md) | TOML/YAML/JSON/INI, `os.environ`, `.env`, `pydantic-settings`, 12-factor app, precedence, feature flags, secrets | [Read Chapter 3](./ch03-configuration-and-environment-variables.md) |
| 4 | [Logging and Debugging](./ch04-logging-and-debugging.md) | `logging`, `dictConfig`, `structlog`, `contextvars` correlation IDs, `pdb`/`breakpoint()`, `cProfile`/`py-spy`/`memray` | [Read Chapter 4](./ch04-logging-and-debugging.md) |
| 5 | [Testing](./ch05-testing.md) | Unit/integration/E2E, `pytest`, fixtures, parametrization, mocking, `freezegun`, `pytest-cov`, `Hypothesis`, `tox`/`nox` | [Read Chapter 5](./ch05-testing.md) |
| 6 | [Code Quality](./ch06-code-quality.md) | PEP 8/257, Ruff, `pre-commit`, MkDocs/Sphinx, refactoring, `radon`, code reviews, Conventional Commits, `bandit` | [Read Chapter 6](./ch06-code-quality.md) |
| 7 | [Git and GitHub](./ch07-git-and-github.md) | Commits, branches, merge vs. rebase, PRs, conflicts, trunk-based vs. Git Flow, GitHub Actions CI, `git bisect` | [Read Chapter 7](./ch07-git-and-github.md) |
| 8 | [Design Patterns in Python](./ch08-design-patterns-in-python.md) | Modules as singletons, Factory, Builder, Observer, Strategy, Adapter, DI, Repository/UoW, Pythonic GoF alternatives | [Read Chapter 8](./ch08-design-patterns-in-python.md) |

---

## Capstone Project

- [Phase 6 Capstone: Production-Structured Python App with CI, Coverage & Release](./capstone-project.md)
