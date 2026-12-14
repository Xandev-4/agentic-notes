# Phase 0 Capstone Project: Your First Professional Python Project

## Goal
Build a clean, modern Python CLI (Command-Line Interface) project from scratch using everything you learned in Phase 0.

## Requirements Checklist
- [ ] A `src`-layout project structure with `src/` and `tests/` directories.
- [ ] A complete `pyproject.toml` file (metadata, `requires-python`, dependencies, `[project.scripts]`).
- [ ] At least two external dependencies (for example, `rich` for pretty terminal output and `httpx` or `typer`).
- [ ] Entry points or scripts for `start` and `dev`.
- [ ] A runnable Python application (CLI).
- [ ] A `README.md` explaining what the app does and how to install & run it.
- [ ] Written explanation (in your own words) of the entire execution and dependency installation process.

---

## Step-by-Step Walkthrough (Beginner Friendly)

### Step 1: Create the Folder Structure
Open your terminal and run:

**macOS / Linux (Bash/Zsh):**
```bash
mkdir my-first-cli
cd my-first-cli
mkdir -p src/my_first_cli tests
touch README.md pyproject.toml .python-version .gitignore Makefile
touch src/my_first_cli/__init__.py src/my_first_cli/cli.py
touch tests/test_cli.py
```

**Windows (PowerShell):**
```powershell
mkdir my-first-cli
cd my-first-cli
mkdir src\my_first_cli, tests
New-Item -ItemType File README.md, pyproject.toml, .python-version, .gitignore, Makefile
New-Item -ItemType File src\my_first_cli\__init__.py, src\my_first_cli\cli.py, tests\test_cli.py
```

Your folder should look like this:
```text
my-first-cli/
├── .gitignore
├── .python-version
├── Makefile
├── README.md
├── pyproject.toml
├── src/
│   └── my_first_cli/
│       ├── __init__.py
│       └── cli.py
└── tests/
    └── test_cli.py
```

### Step 2: Pin Your Python Version (`.python-version`) and Add `.gitignore`
Write `3.13` into `.python-version` so tools like `uv` and `pyenv` know which Python version to use:

- **macOS / Linux:** `echo "3.13" > .python-version`
- **Windows (PowerShell):** `Set-Content .python-version "3.13"`
- *(Or open `.python-version` in your editor and type `3.13` on the first line.)*

Populate **`.gitignore`** so you never commit your virtual environment, caches, or secrets:
```gitignore
.venv/
__pycache__/
*.py[cod]
.env
.pytest_cache/
.ruff_cache/
build/
dist/
*.egg-info/
```

### Step 3: Write `pyproject.toml`
```toml
[project]
name = "my-first-cli"
version = "0.1.0"
description = "My first modern Python CLI project"
readme = "README.md"
requires-python = ">=3.13"
dependencies = [
    "rich>=13.9.0",
    "typer>=0.15.0",
]

[project.scripts]
start = "my_first_cli.cli:app"

[dependency-groups]
dev = [
    "pytest>=8.3.0",
    "ruff>=0.8.0",
]

[build-system]
requires = ["hatchling"]
build-backend = "hatchling.build"

[tool.hatch.build.targets.wheel]
packages = ["src/my_first_cli"]
```

### Step 4: Write the CLI Application (`src/my_first_cli/cli.py`)
```python
import typer
from rich.console import Console

app = typer.Typer()
console = Console()


@app.command()
def greet(name: str = "World") -> None:
    """Print a friendly, colorful greeting."""
    console.print(f"[bold green]Hello, {name}![/bold green] Welcome to Python.")


if __name__ == "__main__":
    app()
```

> **Beginner Note:** `@app.command()` is a *decorator* that registers `greet` as a terminal command with Typer (we will cover decorators in detail in Phase 2). `-> None` is a *type hint* meaning this function prints output and does not return a value.

### Step 5: Add a Test (`tests/test_cli.py`) and Task Runner (`Makefile`)

**`tests/test_cli.py`**:
```python
from typer.testing import CliRunner

from my_first_cli.cli import app

runner = CliRunner()


def test_greet_default() -> None:
    result = runner.invoke(app, [])
    assert result.exit_code == 0
    assert "Hello, World!" in result.stdout


def test_greet_custom_name() -> None:
    result = runner.invoke(app, ["--name", "Abhi"])
    assert result.exit_code == 0
    assert "Hello, Abhi!" in result.stdout
```

**`Makefile`** (provides your `start` and `dev` task scripts — remember to indent each command line with a real **Tab** character, not spaces!):
```makefile
.PHONY: start dev test lint

start:
	uv run start --name "World"

dev:
	uv run ruff check .
	uv run pytest

test:
	uv run pytest

lint:
	uv run ruff check .
```

### Step 6: Install Dependencies, Run the CLI, and Run Tests
Using `uv`:
```bash
uv sync
uv run start --name "Abhi"
uv run pytest
```
*(If you have `make` installed, you can also run `make start` or `make dev`.)*

Using standard `venv` + `pip`:
- **macOS / Linux (Bash/Zsh):**
  ```bash
  python3 -m venv .venv
  source .venv/bin/activate
  python -m pip install -e . --group dev
  start --name "Abhi"
  pytest
  ```
- **Windows (PowerShell):**
  ```powershell
  python -m venv .venv
  .venv\Scripts\Activate.ps1
  python -m pip install -e . --group dev
  start --name "Abhi"
  pytest
  ```
*(Note: `--group dev` requires `pip >= 25.1`. On older `pip`, run `python -m pip install -e . pytest ruff` instead.)*

### Step 7: Explain the Process in Your `README.md`
In your own words, answer:
1. Where does Python live when you run `uv run start` or `start`?
2. What does `pyproject.toml` do?
3. Why did we put the code inside `src/my_first_cli/` instead of the root folder?
4. What happens step by step from typing the command to seeing `"Hello, Abhi!"` on screen?
