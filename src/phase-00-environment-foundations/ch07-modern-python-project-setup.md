# Chapter 7: Modern Python Project Setup

> **Phase 0 — Python Environment and Development Foundations**
> *From a messy folder of loose scripts to a clean, reproducible, industry-standard Python project.*

---

## 1. Introduction

Imagine you decide to cook a quick meal for yourself. You might toss a cutting board on the counter, leave the spice jars open, and eyeball the salt. That works fine when you are cooking once for yourself.

Now imagine you are opening a restaurant where five chefs share the same kitchen, health inspectors visit weekly, and every dish must taste identical whether it is cooked in New York or Tokyo. Suddenly, you need labeled shelves, a written recipe book, a standard list of ingredients, and a cleanup checklist before anyone leaves the kitchen.

A professional Python project is that restaurant kitchen. Up until now, you may have written single `.py` files in a folder. In real-world software engineering, a project needs a predictable folder layout, a central configuration file (`pyproject.toml`), locked dependency versions so code works identically on every machine, safe handling of passwords and API keys, automated code formatting, and one-command shortcuts for testing.

In this chapter, you will learn how modern Python projects are structured and configured from scratch using today's community standards (PEPs, the **PyPA** — *Python Packaging Authority* — Packaging User Guide, `uv`, Ruff, and `pre-commit`).

---

## 2. Prerequisites

Before diving into this chapter, you should be comfortable with:
- **Basic terminal navigation** (`cd`, `mkdir`, `ls`, `pwd`) — covered in [Chapter 5: Terminal Fundamentals](./ch05-terminal-fundamentals.md).
- **Virtual environments and package managers** (`venv`, `pip`, `uv`, PyPI) — covered in [Chapter 6: Packages, Virtual Environments and Package Managers](./ch06-packages-virtual-environments-package-managers.md).
- **What a Python module and package are** (`.py` files, folders with `__init__.py`, `import` statements).

---

## 3. Simple Point-by-Point Explanations

### 3.1 Project Directory Structure: `src` Layout vs Flat Layout

**Everyday Analogy:**
Think of organizing your house. A **flat layout** is like putting your clothes, shoes, tax documents, and groceries all on the living room table. Everything is right there when you walk in, which feels convenient at first — until you trip over your shoes while looking for a fork. A **`src` layout** is like keeping your living room table clean (for bills, keys, and manuals) while storing your actual clothes neatly inside a closet labeled `src/`.

**Technical Definition:**
In Python packaging (see the [PyPA Packaging User Guide](https://packaging.python.org/en/latest/discussions/src-layout-vs-flat-layout/)), there are two common ways to organize a project's folders:

1. **Flat Layout:** Your package folder sits directly in the project root alongside `README.md`, `pyproject.toml`, and `tests/`.
   ```text
   my-project/
   ├── pyproject.toml
   ├── README.md
   ├── my_app/
   │   ├── __init__.py
   │   └── main.py
   └── tests/
       └── test_main.py
   ```

2. **`src` Layout (Recommended for Modern Projects):** Your package folder lives inside a dedicated `src/` directory. Notice that `src/` itself does **not** have an `__init__.py` file — it is just a container folder, not a Python package.
   ```text
   my-project/
   ├── pyproject.toml
   ├── README.md
   ├── src/
   │   └── my_app/
   │       ├── __init__.py
   │       └── main.py
   └── tests/
       └── test_main.py
   ```

**Why is the `src` layout recommended?**
How Python populates `sys.path` (the list of folders Python searches for imports) depends on how you launch it:
- **`python` (interactive REPL) or `python -m <module>`:** Python prepends `""` (your current working directory, CWD) to `sys.path` unless `-P` or `PYTHONSAFEPATH=1` is set.
- **`python script.py`:** Python prepends the *script's directory* (not CWD) to `sys.path`.
- **`pytest`:** Manages `sys.path` itself, defaulting to `--import-mode=prepend` (which prepends test/root paths as needed).

Because of this:
- With a **flat layout**, running `python` or `pytest` from the project root lets Python see `my_app/` directly on disk and import it — **even if you forgot to install your package or broke your `pyproject.toml` packaging config**. Your tests pass locally, and then everything crashes when a user installs your package!
- With a **`src` layout**, `my_app/` is hidden inside `src/`, so Python **cannot** accidentally import it from the root directory. You are forced to install the package into your virtual environment (usually as an *editable install*, covered in Section 3.12). Your tests therefore test the *installed* package, catching packaging bugs early and keeping the project root clean.

```mermaid
flowchart LR
    subgraph Flat["Flat Layout (Risky)"]
        F1["pytest from root"] --> F2["sys.path includes CWD"]
        F2 --> F3["Imports local my_app/ directly"]
        F3 --> F4["Packaging bugs hidden"]
    end
    subgraph Src["src Layout (Recommended)"]
        S1["pytest from root"] --> S2["my_app/ hidden in src/"]
        S2 --> S3["Must install package in .venv"]
        S3 --> S4["Tests verify installed package"]
    end
```

---

### 3.2 `pyproject.toml` Metadata: `name`, `version`, `requires-python`, `dependencies`

**Everyday Analogy:**
`pyproject.toml` is your project's **passport and nutrition label** combined. Just as a food box lists the product name, batch version, allergy warnings, and exact ingredients on one standardized label, `pyproject.toml` tells every Python tool who your project is, which Python version it needs, and which libraries it depends on.

**Technical Definition:**
Introduced by **PEP 518** and expanded by **PEP 621**, `pyproject.toml` is the single, standardized configuration file for Python projects, written in **TOML** (*Tom's Obvious, Minimal Language* — a clean `key = value` format).

Inside the `[project]` table, four core metadata fields appear in almost every project:

```toml
[project]
name = "weather-cli"
version = "0.1.0"
requires-python = ">=3.12"
dependencies = [
    "httpx>=0.27.0",
    "rich>=13.9.0",
]
```

Let's break down each field:
- **`name`**: The **distribution name** of your project (how it would appear on PyPI or in `pip list`). Per PEP 503, names are case-insensitive and hyphens/underscores/dots are treated as equivalent (e.g., `weather-cli` is standard for the project name, while the Python folder you `import` uses underscores: `weather_cli`).
- **`version`**: The release version of your project, following **PEP 440** (most commonly **Semantic Versioning**: `MAJOR.MINOR.PATCH`, like `0.1.0`).
  - `MAJOR`: breaking changes
  - `MINOR`: new features that stay backwards-compatible
  - `PATCH`: backwards-compatible bug fixes
- **`requires-python`**: A version constraint telling `pip` or `uv` the minimum (or range of) Python interpreter versions your code supports (e.g., `">=3.12"`). If someone tries to install your project on Python 3.9, the installer refuses cleanly instead of crashing with syntax errors later.
- **`dependencies`**: A list of external packages your project **needs at runtime** to function, written using **PEP 508** dependency specifiers (e.g., `"rich>=13.9.0"` means version `13.9.0` or higher).

**Bonus sections you will see in `pyproject.toml`:**
- **`[build-system]`** (PEP 517 / PEP 518): Tells tools *which* builder packages your code (for example, `hatchling` or `setuptools`).
- **`[dependency-groups]`** (PEP 735): Lists tools developers need while working on the project (like `pytest` and `ruff`), without forcing end users to install them.

---

### 3.3 Entry Points and `[project.scripts]`

**Everyday Analogy:**
Imagine buying a new TV. You do not open the back panel and touch two copper wires together every time you want to turn it on — you press the **Power** button on the remote. An **entry point** is that remote-control button for your Python code.

**Technical Definition:**
Normally, to run a Python module, you might type `python -m weather_cli.cli`. With `[project.scripts]` in `pyproject.toml` (standardized by **PEP 621**), you can register friendly terminal commands that point directly to a Python function:

```toml
[project.scripts]
weather = "weather_cli.cli:main"
```

Read `"weather_cli.cli:main"` from left to right:
1. `weather_cli.cli` — the Python module (`src/weather_cli/cli.py`).
2. `:` — separates the module path from the function/object name.
3. `main` — the function inside `cli.py` to call when the user types `weather` in the terminal.

Once the package is installed, typing `weather` anywhere inside that virtual environment automatically runs `main()`.

---

### 3.4 Python Version Pinning (`.python-version`, `requires-python`)

**Everyday Analogy:**
Imagine hiring a chef.
- **`requires-python`** in `pyproject.toml` is the **job posting**: *"Must know how to cook with at least Oven Model 3.12 or newer."*
- **`.python-version`** is the **exact oven installed in your restaurant kitchen**: *"Today, this kitchen runs on Oven 3.13.2."*

**Technical Definition:**
- **`requires-python`** (in `pyproject.toml`): Declares the **compatible range** of Python versions for anyone who installs your library or app (e.g., `">=3.12"`).
- **`.python-version`**: A plain-text file at the root of your project containing a single line, such as:
  ```text
  3.13
  ```
  or a full patch version like `3.13.2`.

Tools like **`uv`**, **`pyenv`**, **`mise`**, and **`asdf`** automatically read `.python-version` when you enter the project directory. When a teammate clones your repository and runs `uv sync`, `uv` checks `.python-version`, downloads Python 3.13 if needed, and builds the virtual environment with that exact version — eliminating *"Well, it worked on my Python 3.13, why did it break on your Python 3.10?"*

---

### 3.5 Lock Files and Reproducibility

**Everyday Analogy:**
`pyproject.toml` is like a **grocery shopping list**: *"1 carton of milk, 1 loaf of bread."* If you send two friends to different stores on different days, one might buy almond milk and sourdough, while the other buys whole milk and rye.

A **lock file** (`uv.lock`, `poetry.lock`, `pdm.lock`, or the standardized **PEP 751** `pylock.toml`) is the **exact store receipt**: *"Brand X Whole Milk, 1 Gallon, Barcode #849201, Batch #44."* Every single ingredient — including ingredients inside other ingredients — is recorded down to its exact version and cryptographic fingerprint.

**Technical Definition:**
Suppose your `pyproject.toml` says `"httpx>=0.27.0"`. Today, `httpx` might be at `0.28.1`, and `httpx` itself depends on `anyio`, `certifi`, and `httpcore`. Next month, `httpcore` might release an update that subtly changes behavior.

A **lock file**:
1. Resolves your entire dependency tree (both **direct** dependencies you asked for and **transitive** dependencies that your dependencies asked for).
2. Records the **exact version** of every package (e.g., `0.28.1`, not `>=0.27.0`).
3. Stores **SHA-256 cryptographic hashes** for every wheel/source file to guarantee the downloaded file has not been tampered with.

**Golden Rule:**
- For **applications** (web backends, CLIs, data pipelines): **Always commit your lock file (`uv.lock`) to Git** so every developer, CI server, and production container installs the exact same bytes.

---

### 3.6 `.gitignore` for Python Projects

**Everyday Analogy:**
When you move to a new apartment, you pack your furniture and clothes, but you do **not** pack your trash can, yesterday's takeout boxes, or the keys to your old mailbox. `.gitignore` is your **"Do Not Pack" list** for Git.

**Technical Definition:**
`.gitignore` is a plain-text file at the root of your repository telling Git which files and folders should never be tracked or uploaded to GitHub/GitLab.

In Python projects, you **must ignore**:
- **Virtual environments** (`.venv/`, `venv/`): Huge folders containing thousands of files tied to your specific OS. Teammates recreate `.venv` from `pyproject.toml` and `uv.lock`.
- **Bytecode caches** (`__pycache__/`, `*.py[cod]`): Compiled `.pyc` files CPython generates automatically when running code.
- **Secrets and local config** (`.env`, `.env.local`): Passwords, API keys, and database URLs. **Never commit secrets to Git!**
- **Build & test artifacts** (`dist/`, `build/`, `*.egg-info/`, `.pytest_cache/`, `.ruff_cache/`, `.coverage`, `htmlcov/`): Generated outputs that can be rebuilt anytime.
- **OS & editor clutter** (`.DS_Store`, `Thumbs.db`): Files created by macOS or Windows Explorer.

---

### 3.7 Environment Configuration (`.env`, `python-dotenv`, `pydantic-settings`)

**Everyday Analogy:**
Imagine writing a public cookbook. You share the ingredients and cooking steps with the world, **but you never print your personal credit card PIN inside the cookbook**. Sensitive or machine-specific settings belong in a private envelope kept on your own desk.

**Technical Definition:**
Following the [Twelve-Factor App](https://12factor.net/config) methodology (a widely used set of 12 best practices for building reliable, portable apps and services), configuration that changes between environments (local laptop vs. staging vs. production) — especially **secrets** like `DATABASE_URL` or `OPENAI_API_KEY` — should live in **environment variables**, never hardcoded in `.py` files.

Three tools work together here:
1. **`.env` file (Local Development Only):**
   A simple `KEY=VALUE` file in your project root (listed in `.gitignore`!). You also commit a safe template called `.env.example` with fake placeholder values so teammates know which variables are required.
   ```ini
   # .env (NEVER commit this file!)
   APP_ENV=development
   DEBUG=true
   DATABASE_URL=postgresql://localhost:5432/mydb
   API_KEY=super-secret-key-123
   ```

2. **`python-dotenv` (Simple Loader):**
   Python does not read `.env` files automatically. The `python-dotenv` library reads `.env` and loads its values into `os.environ`:
   ```python
   import os
   from dotenv import load_dotenv

   load_dotenv()  # Reads .env into environment variables
   api_key = os.getenv("API_KEY")
   ```
   *Limitation:* Everything from `os.getenv()` comes back as a plain string (`"true"` instead of boolean `True`), and if you forget a variable, you might only notice when the app crashes 10 minutes later.

3. **`pydantic-settings` (Production-Grade, Type-Safe Config):**
   Built on top of Pydantic, `pydantic-settings` lets you define a Python class describing your expected configuration. It automatically reads environment variables *and* `.env` files, converts types (`"true"` → `True`, `"8000"` → `8000`), and **validates everything on startup** (failing fast with a clear error if `API_KEY` is missing).
   ```python
   from pydantic_settings import BaseSettings, SettingsConfigDict


   # Note: Classes and inheritance are covered in full in Phase 2 — just follow this pattern for now.
   class Settings(BaseSettings):
       model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8")

       app_env: str = "development"
       debug: bool = False
       port: int = 8000
       api_key: str  # Required! App refuses to start if missing.


   settings = Settings()
   ```

---

### 3.8 EditorConfig (`.editorconfig`)

**Everyday Analogy:**
If five authors co-write a book, you agree beforehand: *"Everyone uses 12-point font, single spacing, and starts each chapter on a new page."* Otherwise, the manuscript turns into an unreadable patchwork.

**Technical Definition:**
**EditorConfig** is an editor-agnostic standard (`.editorconfig` file at the project root) supported natively or via plugins by VS Code, PyCharm, Vim, Neovim, Zed, and Sublime Text.

It enforces basic text-file formatting rules *as you type and save*:
- Spaces vs. tabs (`indent_style = space`)
- Indent width (`indent_size = 4` for Python per PEP 8; `2` for TOML/YAML/JSON)
- Line endings (`end_of_line = lf` — prevents `CRLF` vs. `LF` conflicts in Git; Windows historically uses **CRLF** / Carriage Return + Line Feed `\r\n`, while macOS and Linux use **LF** / Line Feed `\n`)
- Character encoding (`charset = utf-8`)
- Clean file endings (`trim_trailing_whitespace = true`, `insert_final_newline = true`)

---

### 3.9 Ruff (Lint and Format) Introduction

**Everyday Analogy:**
Think of **Ruff** as an ultra-fast copyeditor and typesetter for your code:
- **Linting (`ruff check`)** is the **copyeditor**: It spots grammar mistakes, unused variables, forgotten imports, and subtle bugs (*"Hey, you imported `os` on line 1, but never used it!"*).
- **Formatting (`ruff format`)** is the **typesetter**: It makes every file look clean and uniform — consistent quotes, clean line wrapping, and proper spacing — so you never waste time arguing about style in code reviews.

**Technical Definition:**
**Ruff** (by Astral, the creators of `uv`) is an extremely fast Python linter and code formatter written in Rust. It replaces older, slower multi-tool setups (`flake8` + `isort` + `black` + `pyupgrade`) with a single tool configured in `pyproject.toml`:

```toml
[tool.ruff]
line-length = 88
target-version = "py313"

[tool.ruff.lint]
select = ["E", "F", "I", "UP", "B"]
```

What those Ruff rule codes mean:
- `E` — **pycodestyle** style errors (like bad indentation or spacing)
- `F` — **Pyflakes** logic checks (unused imports, undefined variables)
- `I` — **isort** import sorting (groups and alphabetizes `import` statements)
- `UP` — **pyupgrade** (modernizes older Python syntax automatically)
- `B` — **flake8-bugbear** (catches common bugs and design gotchas)

Key commands:
- `ruff check .` — Scan all files for lint issues.
- `ruff check --fix .` — Automatically fix safe lint issues (like sorting or removing unused imports).
- `ruff format .` — Format all Python files cleanly.
- `ruff format --check .` — Check formatting without modifying files (great for CI).

---

### 3.10 `pre-commit` Introduction

**Everyday Analogy:**
`pre-commit` is like **airport security before boarding a plane**. You cannot board the flight (`git commit`) until your bags pass through the scanner. If you accidentally left a water bottle in your bag (or unformatted code, or a secret key), security stops you *before* you take off.

**Technical Definition:**
**`pre-commit`** is a framework for managing Git **hook** scripts. You list checks in a `.pre-commit-config.yaml` file, and every time you run `git commit`, `pre-commit` automatically runs those checks on the files you are about to commit:
- Checking for trailing whitespace or broken TOML/YAML syntax
- Blocking accidentally large files or private keys
- Running `ruff check` and `ruff format`

If any hook fails (or auto-fixes a file), the commit is aborted so you can review the fix, `git add` the updated file, and commit cleanly.

> **Git & `pre-commit` in 60 Seconds:**
> 1. Initialize Git once per project: `git init`
> 2. Install the Git hook once per clone: `uv run pre-commit install`
> 3. Stage your files as usual: `git add .`
> 4. Commit: `git commit -m "feat: initial setup"` — `pre-commit` runs automatically! If it auto-fixes formatting, just run `git add .` and `git commit` again.

---

### 3.11 Task Runners (`Makefile`, `just`, `nox`, `uv run`)

**Everyday Analogy:**
Instead of dialing a 14-digit international phone number every time you call your friend, you save it as **Speed Dial #1**. Task runners give your project short, memorable commands (`make check` or `just test`) instead of forcing you to type long chains of flags.

**Technical Definition:**
Here are the four most common ways Python projects run tasks:

1. **`uv run` (Environment Runner):**
   Runs any command inside your project's managed `.venv` without needing to manually activate it first (`source .venv/bin/activate` on macOS/Linux, or `.venv\Scripts\Activate.ps1` in Windows PowerShell):
   ```bash
   uv run pytest
   uv run ruff check .
   ```

2. **`Makefile` (Classic Unix Task Runner):**
   Built into macOS and Linux (and available via WSL/Git Bash on Windows). Uses a file named `Makefile`.
   *Watch out:* `Makefile` recipes **must** be indented with a real **Tab** character, not spaces! Use `.PHONY` so `make` knows targets like `test` are commands, not filenames.

3. **`just` (`justfile` — Modern Alternative to `make`):**
   A cross-platform command runner written in Rust. Looks like `Makefile`, but fixes its quirks: works with spaces or tabs, needs no `.PHONY`, natively loads `.env` files, and lists available commands cleanly with `just --list`.

4. **`nox` (`noxfile.py` — Multi-Version Test Runner):**
   A Python-based automation tool written in pure Python (`noxfile.py`). Unlike `make` or `just`, `nox` specializes in creating fresh, isolated virtual environments to test your code across **multiple Python versions** (e.g., running `pytest` on both Python 3.12 and Python 3.13).

---

### 3.12 Editable Installs (`pip install -e`, `uv sync`)

**Everyday Analogy:**
Suppose you are writing a book.
- A **normal install** (`pip install .`) is like **printing a hardcover copy** and putting it on a shelf. If you fix a typo in your rough draft on your computer, the printed hardcover on the shelf still has the typo until you print a brand-new book.
- An **editable install** (`pip install -e .` or `uv sync`) is like putting a **live tablet link** on the shelf that points directly to your rough draft. Every time you edit a word in `src/`, the book on the shelf updates **instantly** with zero reprinting!

**Technical Definition:**
When you install a package normally, `pip` copies your code into `.venv/lib/pythonX.Y/site-packages/my_app/`. If you edit `src/my_app/cli.py`, Python ignores your edits because it is running the copy inside `site-packages/`.

An **editable install** (standardized by **PEP 660**) installs a tiny pointer/hook inside `site-packages/` that redirects imports straight to your `src/` folder:
- **With `pip` (`pip >= 25.1`):**
  ```bash
  python -m pip install -e . --group dev
  ```
  (The `-e` stands for *editable*, `.` means "the project in the current directory", and `--group dev` installs the `[dependency-groups]` `dev` tools.)
  - **Why `--group dev` instead of `".[dev]"`?** `".[dev]"` installs **optional runtime extras** defined under `[project.optional-dependencies]` (features end users can opt into, like `pip install mypkg[postgres]`). By contrast, `--group dev` installs **PEP 735 `[dependency-groups]`** (developer-only tools like `pytest` and `ruff`), which requires `pip >= 25.1`. On older `pip`, run `python -m pip install -e . pytest ruff` instead.
- **With `uv`:**
  ```bash
  uv sync
  ```
  `uv sync` automatically creates `.venv` if missing, installs all dependencies (including `[dependency-groups]` `dev`) from `uv.lock`, **and** installs your current project in editable mode by default!

---

## 4. How It Works Under the Hood

Let's trace what actually happens on your computer when you set up and run a modern `src`-layout Python project with `uv`:

```text
1. You run `uv sync` in `my-project/`
   ├── Reads `.python-version` ──▶ Picks/downloads Python 3.13
   ├── Reads `pyproject.toml`  ──▶ Sees name, dependencies, dev group, build-system
   ├── Reads/writes `uv.lock`  ──▶ Resolves exact versions + SHA-256 hashes
   ├── Creates `.venv/`        ──▶ Installs Python 3.13 + external packages into site-packages/
   ├── PEP 660 editable hook   ──▶ Drops `_weather_cli.pth` / finder in `.venv/.../site-packages/`
   │                               pointing back to `/path/to/my-project/src/`
   └── Entry point script      ──▶ Creates `.venv/bin/weather` wrapper calling `weather_cli.cli:main`

2. You run `uv run weather --city Tokyo`
   ├── `uv` activates `.venv/` in a subprocess
   ├── Shell executes `.venv/bin/weather`
   ├── Wrapper imports `weather_cli.cli` (resolved via PEP 660 hook -> `src/weather_cli/cli.py`!)
   ├── `pydantic-settings` reads `.env` + OS environment variables & validates types
   └── `main()` executes and prints the result!
```

Notice how **all twelve concepts** fit together into one seamless pipeline:
- `.python-version` + `uv.lock` guarantee identical environments.
- `src/` layout + PEP 660 editable install guarantee imports work cleanly without root-directory accidents.
- `[project.scripts]` wires your terminal command to your Python function.
- `.env` + `pydantic-settings` keep secrets out of Git (`.gitignore`) and validate config safely.
- `.editorconfig`, `ruff`, `pre-commit`, and `just`/`make` keep code clean before it ever reaches GitHub.

---

## 5. Step-by-Step Code Examples

Let's build a complete, real-world mini project called **`weather-cli`** using every single file and tool from this chapter.

### Step 1: Create the `src`-Layout Directory Structure

**macOS / Linux (Bash/Zsh):**
```bash
mkdir weather-cli
cd weather-cli
mkdir -p src/weather_cli tests
touch pyproject.toml .python-version .gitignore .editorconfig .env.example .pre-commit-config.yaml justfile README.md
touch src/weather_cli/__init__.py src/weather_cli/config.py src/weather_cli/cli.py
touch tests/test_cli.py
```

**Windows (PowerShell):**
```powershell
mkdir weather-cli
cd weather-cli
mkdir src\weather_cli, tests
New-Item -ItemType File pyproject.toml, .python-version, .gitignore, .editorconfig, .env.example, .pre-commit-config.yaml, justfile, README.md
New-Item -ItemType File src\weather_cli\__init__.py, src\weather_cli\config.py, src\weather_cli\cli.py, tests\test_cli.py
```

Your directory tree should look like this:

```text
weather-cli/
├── .editorconfig
├── .env.example
├── .gitignore
├── .pre-commit-config.yaml
├── .python-version
├── README.md
├── justfile
├── pyproject.toml
├── src/
│   └── weather_cli/
│       ├── __init__.py
│       ├── cli.py
│       └── config.py
└── tests/
    └── test_cli.py
```

### Step 2: Pin Python Version (`.python-version`)

```text
3.13
```

### Step 3: Write `pyproject.toml`

```toml
[project]
name = "weather-cli"
version = "0.1.0"
description = "A clean modern Python CLI example"
readme = "README.md"
requires-python = ">=3.12"
dependencies = [
    "pydantic-settings>=2.7.0",
    "rich>=13.9.0",
]

[project.scripts]
weather = "weather_cli.cli:main"

[dependency-groups]
dev = [
    "pre-commit>=4.0.0",
    "pytest>=8.3.0",
    "ruff>=0.9.0",
]

[build-system]
requires = ["hatchling"]
build-backend = "hatchling.build"

[tool.hatch.build.targets.wheel]
packages = ["src/weather_cli"]

[tool.ruff]
line-length = 88
target-version = "py312"

[tool.ruff.lint]
select = ["E", "F", "I", "UP", "B"]

[tool.pytest.ini_options]
testpaths = ["tests"]
```

### Step 4: Add `.gitignore` and `.editorconfig`

**`.gitignore`**:
```gitignore
# Virtual environments
.venv/
venv/

# Python bytecode & caches
__pycache__/
*.py[cod]
*$py.class
.pytest_cache/
.ruff_cache/
.mypy_cache/

# Environment variables & secrets
.env
.env.local
.env.*.local

# Build & distribution artifacts
build/
dist/
*.egg-info/

# Coverage & OS files
.coverage
htmlcov/
.DS_Store
Thumbs.db
```

**`.editorconfig`**:
```ini
root = true

[*]
charset = utf-8
end_of_line = lf
insert_final_newline = true
trim_trailing_whitespace = true
indent_style = space
indent_size = 4

[*.{toml,yml,yaml,json}]
indent_size = 2

[Makefile]
indent_style = tab
```

### Step 5: Configure Environment Variables (`.env.example` & `config.py`)

**`.env.example`** (safe to commit):
```ini
WEATHER_DEFAULT_CITY=London
WEATHER_UNITS=metric
WEATHER_API_KEY=replace-with-your-key
```

Create your local **`.env`** (ignored by Git):
```bash
cp .env.example .env
```

**`src/weather_cli/config.py`**:
```python
from pydantic_settings import BaseSettings, SettingsConfigDict


# Note: Classes and inheritance are covered in full in Phase 2 — just follow this pattern for now.
class Settings(BaseSettings):
    """Application settings loaded from environment variables and .env."""

    model_config = SettingsConfigDict(
        env_prefix="WEATHER_",
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    default_city: str = "London"
    units: str = "metric"
    api_key: str = "demo-key"
```

### Step 6: Write the CLI and a Test

**`src/weather_cli/cli.py`**:
```python
import sys
from rich.console import Console
from weather_cli.config import Settings

console = Console()


def main() -> None:
    """Entry point registered under [project.scripts]."""
    settings = Settings()
    city = sys.argv[1] if len(sys.argv) > 1 else settings.default_city
    console.print(
        f"[bold cyan]Checking weather for {city}[/bold cyan] "
        f"(units: {settings.units})"
    )
```

**`tests/test_cli.py`**:
```python
from weather_cli.config import Settings


def test_default_settings(monkeypatch) -> None:
    # Note: pytest and fixtures like `monkeypatch` are taught in full in Phases 1–6 — just follow the pattern for now.
    monkeypatch.setenv("WEATHER_DEFAULT_CITY", "Tokyo")
    settings = Settings(_env_file=None)
    assert settings.default_city == "Tokyo"
    assert settings.units == "metric"
```

### Step 7: Add `pre-commit` and a Task Runner (`justfile`)

**`.pre-commit-config.yaml`**:
```yaml
repos:
  - repo: https://github.com/pre-commit/pre-commit-hooks
    rev: v5.0.0
    hooks:
      - id: trailing-whitespace
      - id: end-of-file-fixer
      - id: check-toml
      - id: check-yaml
      - id: detect-private-key

  - repo: https://github.com/astral-sh/ruff-pre-commit
    rev: v0.9.0
    hooks:
      - id: ruff
        args: [--fix]
      - id: ruff-format
```

**`justfile`**:
```just
# List available commands
default:
    @just --list

# Sync dependencies and create/update .venv
sync:
    uv sync

# Run linter and formatter checks
lint:
    uv run ruff check .
    uv run ruff format --check .

# Auto-fix lint issues and format code
format:
    uv run ruff check --fix .
    uv run ruff format .

# Run test suite
test:
    uv run pytest

# Run all quality checks
check: lint test
```

### Step 8: Sync, Lock, and Run!

```bash
# 1. Create .venv, generate uv.lock, and perform an editable install
uv sync

# 2. Run your new CLI entry point
uv run weather Tokyo

# 3. Run tests and linting
uv run pytest
uv run ruff check .
uv run ruff format --check .
```

*(If you are using `venv` + `pip` instead of `uv`:)*
- **macOS / Linux:** `python3 -m venv .venv && source .venv/bin/activate && python -m pip install -e . --group dev`
- **Windows (PowerShell):** `python -m venv .venv; .venv\Scripts\Activate.ps1; python -m pip install -e . --group dev`
- *(Requires `pip >= 25.1` for `--group dev`; on older `pip`, run `python -m pip install -e . pre-commit pytest ruff`.) Then run `weather Tokyo`.*

---

## 6. Common Beginner Mistakes

1. **Putting `__init__.py` inside `src/`**
   - *Mistake:* Creating `src/__init__.py`.
   - *Why it breaks:* It turns `src` itself into a Python package, forcing ugly imports like `import src.weather_cli`. Only the folder *inside* `src/` (`src/weather_cli/`) should have `__init__.py`.

2. **Committing `.venv/` or `.env` to Git**
   - *Mistake:* Running `git add .` before creating `.gitignore`.
   - *Why it breaks:* `.venv/` bloats your repository with thousands of OS-specific files, and `.env` leaks your API keys and database passwords permanently into Git history!

3. **Forgetting to run `uv sync` or `pip install -e .` in a `src` layout**
   - *Mistake:* Running `pytest` immediately after creating `src/my_app/` and getting `ModuleNotFoundError: No module named 'my_app'`.
   - *Why it happens:* `src/` is not on `sys.path` until you install the project in editable mode.

4. **Confusing distribution `name` with import `package` name**
   - *Mistake:* Naming the project `my-app` in `pyproject.toml` and also naming the folder `src/my-app/`.
   - *Why it breaks:* Hyphens (`-`) are invalid in Python `import` statements (`import my-app` is a syntax error). Use hyphens for the project `name` (`my-app`) and underscores for the Python folder (`src/my_app/`).

5. **Using spaces instead of tabs in a `Makefile`**
   - *Mistake:* Indenting `Makefile` commands with 4 spaces.
   - *Why it breaks:* `make` strictly requires literal Tab characters and fails with `Makefile:4: *** missing separator. Stop.` (That is one reason many developers love `justfile`!).

6. **Forgetting to commit `uv.lock` for an application**
   - *Mistake:* Adding `uv.lock` to `.gitignore` in a backend/CLI app.
   - *Why it breaks:* Teammates and CI servers may pull newer, incompatible versions of transitive dependencies, breaking reproducibility.

---

## 7. Real-World Usage

How do real engineering teams use these tools day to day?

- **Onboarding a new teammate:** Instead of a 3-page wiki full of manual setup steps, the README simply says:
  ```bash
  git clone <repo>
  cd <repo>
  cp .env.example .env
  uv sync
  uv run pre-commit install
  just check
  ```
  In under 60 seconds, the new engineer has the exact Python version, exact locked dependencies, automated commit hooks, and passing tests.
- **CI/CD Pipelines (GitHub Actions):** Continuous Integration runs `uv sync --frozen` (which refuses to run if `uv.lock` is out of date with `pyproject.toml`), followed by `ruff check .`, `ruff format --check .`, and `pytest`.
- **Multi-version Library Testing (`nox`):** Open-source library maintainers use `noxfile.py` to test their package automatically against Python 3.11, 3.12, and 3.13 before publishing to PyPI.

---

## 8. Quick Cheat Sheet

| Concept / File | Purpose | Key Command or Example |
| :--- | :--- | :--- |
| **`src/` layout** | Isolates source code so tests test the installed package | `src/my_app/__init__.py` (no `src/__init__.py`) |
| **`pyproject.toml`** | Central project metadata, dependencies, & tool config | `[project]`, `[dependency-groups]`, `[tool.ruff]` |
| **`[project.scripts]`** | Creates terminal commands from Python functions | `weather = "weather_cli.cli:main"` |
| **`.python-version`** | Pins exact local Python version for `uv` / `pyenv` | `3.13` |
| **`requires-python`** | Declares supported Python range in `pyproject.toml` | `requires-python = ">=3.12"` |
| **Lock file (`uv.lock`)** | Pins exact direct + transitive versions & SHA-256 hashes | `uv lock` / `uv sync` (commit to Git for apps) |
| **`.gitignore`** | Prevents committing `.venv/`, `__pycache__/`, `.env`, caches | Always create before your first `git commit` |
| **`.env` + `python-dotenv`** | Loads local `KEY=VALUE` secrets into `os.environ` | `load_dotenv()` (never commit `.env`!) |
| **`pydantic-settings`** | Type-safe, validated config from env vars & `.env` | `class Settings(BaseSettings): ...` |
| **`.editorconfig`** | Unifies spaces/tabs, UTF-8, and LF line endings across IDEs | `indent_style = space`, `indent_size = 4` |
| **Ruff** | Ultra-fast Rust-based Python linter & formatter | `ruff check --fix .` & `ruff format .` |
| **`pre-commit`** | Runs automated checks on staged files before `git commit` | `pre-commit install` / `.pre-commit-config.yaml` |
| **Task Runners** | Short aliases for common project commands | `uv run`, `make`, `just`, `nox` |
| **Editable Install** | Links `.venv` directly to `src/` so edits apply immediately | `pip install -e .` or `uv sync` |

---

## 9. Practice Exercises

1. **Spot the Bug:**
   A beginner creates this structure and runs `pytest`, but gets `ImportError` or accidentally imports stale code:
   ```text
   my-tool/
   ├── pyproject.toml
   └── src/
       ├── __init__.py
       └── my_tool/
           └── core.py
   ```
   What two things are wrong or missing here?

2. **Write a `[project.scripts]` Entry:**
   You have a function `run_server()` inside `src/api_service/server.py`. Write the `[project.scripts]` section in `pyproject.toml` so typing `serve` in the terminal calls `run_server()`.

3. **Secret Safety Drill:**
   Your teammate sends you a `.env` file with `STRIPE_SECRET_KEY=sk_live_12345`.
   - Which file should hold the real key?
   - Which file should be committed to Git to document that `STRIPE_SECRET_KEY` is needed?
   - How do you make sure Git never tracks the real key?

4. **Upgrade `os.getenv` to `pydantic-settings`:**
   Convert this fragile code into a `pydantic-settings` `BaseSettings` class where `port` defaults to `8080` (as an integer) and `debug` defaults to `False`:
   ```python
   import os
   port = int(os.getenv("PORT", "8080"))
   debug = os.getenv("DEBUG", "false").lower() == "true"
   ```

5. **Build & Verify:**
   Follow Section 5 to create `weather-cli` in a practice directory, run `uv sync`, run `uv run weather`, and test `uv run ruff check .` and `uv run pytest`.

---

## 10. Mastery Checkpoint

Before moving on to Phase 1, check off every statement you can explain in your own words:

- [ ] I can explain why the `src` layout prevents accidental local imports compared to a flat layout.
- [ ] I know what `name`, `version`, `requires-python`, and `dependencies` do in `pyproject.toml`.
- [ ] I can wire a Python function to a terminal command using `[project.scripts]`.
- [ ] I understand the difference between `.python-version` (local pin) and `requires-python` (compatibility range).
- [ ] I understand why lock files (`uv.lock`) are essential for reproducible builds and why they should be committed for applications.
- [ ] I know which files belong in `.gitignore` (and why `.venv` and `.env` must never be committed).
- [ ] I can explain the progression from `.env` + `python-dotenv` to type-safe `pydantic-settings`.
- [ ] I know what `.editorconfig`, Ruff (`check` & `format`), and `pre-commit` each automate.
- [ ] I know when to use `uv run`, `Makefile`, `just`, and `nox`.
- [ ] I understand how editable installs (`pip install -e .` / `uv sync`) link `site-packages` to `src/` under PEP 660.
