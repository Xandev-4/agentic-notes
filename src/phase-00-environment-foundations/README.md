# Phase 0: Python Environment and Development Foundations

**Goal:** Understand Python, its interpreters and implementations, and how to establish a professional development workflow — starting from absolute zero.

> **Tip for Total Beginners:** Read Chapter 5 (Terminal Fundamentals) right after Chapter 1 if you've never used a terminal before!

---

## Chapters

| # | Chapter | What You'll Learn | Topics Covered | Notes |
| :---: | :--- | :--- | :--- | :--- |
| 1 | [Introduction to Python](./ch01-introduction-to-python.md) | What programming is, why Python is so readable, and how it runs your code | Programming basics, Python history, Zen of Python, PEPs, PSF, Python 2 vs 3, dynamic & strong typing | [Read Chapter 1](./ch01-introduction-to-python.md) |
| 2 | [Interpreters, Implementations and Runtimes](./ch02-interpreters-implementations-runtimes.md) | How different engines run Python on servers, tiny chips, and web browsers | CPython, PyPy, MicroPython, GraalPy, Pyodide, Free-threaded (PEP 703), JIT (PEP 744), `sys.implementation` | [Read Chapter 2](./ch02-interpreters-implementations-runtimes.md) |
| 3 | [Installing and Configuring Python](./ch03-installing-and-configuring-python.md) | How to safely install Python on your computer and pick a code editor | Release lines, `uv`, `pyenv`, system Python warning, `PATH`, REPL, IPython/Jupyter, flags, editors | [Read Chapter 3](./ch03-installing-and-configuring-python.md) |
| 4 | [Understanding the Python Interpreter](./ch04-understanding-the-python-interpreter.md) | A peek inside Python's brain: how text turns into actions and error messages | Source → Tokens → PEG Parser → AST → Bytecode → `.pyc` → `dis`, CPython stack machine, PEP 659, tracebacks | [Read Chapter 4](./ch04-understanding-the-python-interpreter.md) |
| 5 | [Terminal Fundamentals](./ch05-terminal-fundamentals.md) | How to navigate folders and run commands using text instead of clicking | Shell vs terminal, `bash`/`zsh`/`fish`/PowerShell, paths, file ops, exit codes, stdin/stdout/stderr, pipes | [Read Chapter 5](./ch05-terminal-fundamentals.md) |
| 6 | [Packages, Virtual Environments and Package Managers](./ch06-packages-virtual-environments-package-managers.md) | How to install outside tools safely without breaking your other projects | Modules/packages, PyPI, `pip`, `venv`, `pyproject.toml`, `uv`/Poetry/PDM/Hatch, lock files, wheels, `pipx`/`uvx`, security | [Read Chapter 6](./ch06-packages-virtual-environments-package-managers.md) |
| 7 | [Modern Python Project Setup](./ch07-modern-python-project-setup.md) | How real-world developers organize folders, settings, and code checks | `src` vs flat layout, `pyproject.toml`, entry points, `.python-version`, `.env`, Ruff, `pre-commit`, task runners | [Read Chapter 7](./ch07-modern-python-project-setup.md) |

---

## Capstone Project

- [Phase 0 Capstone: Clean `src`-Layout CLI Project](./capstone-project.md)
