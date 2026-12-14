# Phase 0, Chapter 6: Packages, Virtual Environments, and Package Managers

## 1. Introduction

Imagine building a house from scratch: you would not chop down trees to make your own nails, smelt iron for pipes, or invent glass from sand. Instead, you buy pre-made doors, plumbing fixtures, and electrical outlets made by specialists.

In Python, those pre-made building blocks are called **modules** and **packages**. Python comes with a great built-in toolkit ("batteries included"), but its real superpower is the **Python Package Index (PyPI)**—hundreds of thousands of free, community-built tools for web servers, databases, AI, testing, and more.

However, installing tools globally on one computer quickly creates chaos when Project A needs version 1.0 of a tool and Project B needs version 2.0. That is why **virtual environments** and **modern package managers** exist. This chapter teaches you how Python organizes, installs, isolates, and secures third-party code.

---

## 2. Prerequisites

Before starting this chapter, you should have:
- Completed Chapters 1–5 of Phase 0.
- Comfort opening a terminal, navigating directories (`cd`, `ls`, `pwd`), and running `python3` scripts.
- Python 3.10+ installed on your machine.

---

## 3. Simple Point-by-Point Explanations

### 3.1 What Is a Module? A Package? A Library?

**Everyday Analogy:**
- A **module** is a **single recipe card** (one `.py` file).
- A **package** is a **recipe binder** (a folder containing multiple recipe cards and subfolders).
- A **library** is a **whole cookbook** (a general term for reusable code you import to solve a problem, whether it is one module or many packages).

**Technical Definitions (from official Python documentation):**
- **Module**: A single file containing Python definitions and statements (e.g., `math.py` or `utils.py`). You use it with `import utils`.
- **Package**: A directory of Python modules (often containing an `__init__.py` file, or a **namespace package** without one—a folder that groups sub-packages across directories) that structures Python's module namespace using dotted names like `email.mime.text`.
- **Library**: An informal, umbrella term for a collection of related modules and packages (for example, the "Python Standard Library" or the "Requests library").

---

### 3.2 Distribution Package vs Import Package

This is one of the most confusing distinctions in Python, and understanding it saves hours of debugging:

**Everyday Analogy:**
You buy a box at the store labeled **"Build-a-Bear Deluxe Kit"** (that is the **distribution package**—what you ship, buy, and install). When you open the box, the instructions tell you to play with the **`bear`** toy inside (that is the **import package**—the name you actually use in your code).

**Technical Definition (Python Packaging User Guide):**
- **Distribution Package**: The versioned archive file (like a `.whl` pre-built wheel or `.tar.gz` compressed source archive—explained in Section 3.13) that you download and install from PyPI using `pip install <distribution-name>`.
- **Import Package**: The Python module/folder name you actually write after `import <import-name>` in your `.py` file.

Often they have the same name (`requests` -> `import requests`), **but not always!**
| `pip install ...` (Distribution Name) | `import ...` (Import Name) |
| :--- | :--- |
| `Pillow` | `import PIL` |
| `beautifulsoup4` | `import bs4` |
| `scikit-learn` | `import sklearn` |
| `python-dotenv` | `import dotenv` |

---

### 3.3 What Is PyPI (Index and Registry)?

**Everyday Analogy:**
PyPI is the **App Store** (or Google Play Store) for Python code. Instead of searching random websites and downloading sketchy zip files, developers publish their packages to one central catalog, and your package manager downloads them automatically.

**Technical Definition:**
**PyPI (Python Package Index)**, hosted at [pypi.org](https://pypi.org), is the official third-party software **index and registry** for the Python programming language. When you run `pip install fastapi`, `pip` queries PyPI's index, finds the latest compatible version of `fastapi` (and everything `fastapi` depends on), and downloads the package files.

---

### 3.4 `pip` Basics: `install`, `uninstall`, `list`, `show`, `freeze`

`pip` is Python's standard **package installer** (included with Python). Its core commands are:

| Command | What It Does | Example |
| :--- | :--- | :--- |
| `install` | Downloads and installs a package (and its dependencies) | `python -m pip install requests` |
| `uninstall` | Removes an installed package | `python -m pip uninstall requests` |
| `list` | Shows all installed packages in a human-readable table | `python -m pip list` |
| `show` | Displays metadata (version, location, dependencies) for one package | `python -m pip show requests` |
| `freeze` | Outputs installed packages in `name==version` format for `requirements.txt` | `python -m pip freeze > requirements.txt` |

---

### 3.5 Why Virtual Environments Exist (Dependency Isolation)

**Everyday Analogy:**
Imagine you are a chef working on two meals at the same time in one tiny kitchen: Meal A requires *only* sweet chili sauce, while Meal B requires *only* extra-hot chili sauce—and both sauces come in identical unmarked bottles labeled "Chili Sauce." If you keep them in the same pantry, one overwrites the other and ruins one of the meals. The solution? Give each meal its own **separate mini-kitchen**.

**Technical Definition:**
By default, Python installs packages into a single global folder. If Project A needs `django==4.2` and Project B needs `django==5.1`, installing one overwrites the other, breaking one project.

A **virtual environment** is an isolated, self-contained directory that holds its own Python interpreter link and its own private `site-packages` folder for installed libraries. Every Python project gets its own virtual environment so projects never collide.

```mermaid
flowchart TB
    subgraph Sys["System Python (Global)"]
        S1["python3"]
        S2["Global site-packages"]
    end
    subgraph ProjA["Project A (.venv)"]
        A1["python3 link"]
        A2["site-packages: FastAPI v1"]
    end
    subgraph ProjB["Project B (.venv)"]
        B1["python3 link"]
        B2["site-packages: FastAPI v2"]
    end
```

---

### 3.6 `venv`, Activation, and `site-packages`

Python includes a built-in module called **`venv`** to create virtual environments:

1. **Create** a virtual environment inside your project folder (conventionally named `.venv`):
   ```bash
   python3 -m venv .venv
   ```
2. **Activate** it so your shell's `PATH` points to `.venv`'s Python first:
   - **Linux / macOS (`bash`/`zsh`)**: `source .venv/bin/activate`
   - **Windows (PowerShell)**: `.venv\Scripts\Activate.ps1`
   - **Windows (`cmd.exe`)**: `.venv\Scripts\activate.bat`
   Once activated, your prompt usually shows `(.venv)` at the start.
3. **`site-packages`**: Inside `.venv/lib/python3.x/site-packages/` (or `.venv\Lib\site-packages\` on Windows) is the actual folder where `pip` puts third-party packages. Because each `.venv` has its own `site-packages`, nothing leaks between projects.
4. **Deactivate** when you are done:
   ```bash
   deactivate
   ```

> [!NOTE]
> **Git in 60 Seconds:** **Git** is a version-control tool that saves snapshots of your code history (often synced to GitHub). A **`.gitignore`** file is a plain text list of files and folders that Git should skip and never save or upload.

> [!TIP]
> Never commit `.venv/` to Git! Add `.venv/` to your `.gitignore` file. You share `pyproject.toml` or `requirements.txt` instead so teammates can recreate the environment on their own machines.

---

### 3.7 `python -m pip` vs Bare `pip`

**Everyday Analogy:**
Imagine shouting "Hey, delivery driver!" in an apartment building with three delivery drivers—you might accidentally hand your package to the wrong one. Saying "Hey, *Apartment 4B's* delivery driver!" guarantees the right person gets it.

**Technical Definition:**
If you have multiple Python installations (system Python, Homebrew Python, a `.venv`), running bare `pip install ...` uses whichever `pip` executable comes first in your `PATH`—which might belong to a *different* Python than the one you are running!

Running **`python -m pip install ...`** (or `python3 -m pip ...`) tells that **exact** `python` interpreter to run its own `pip` module. This guarantees packages land in the exact environment you intend.

---

### 3.8 `requirements.txt` and Constraints Files

- **`requirements.txt`**: A plain text file listing the packages a project needs, one per line. Teammates (or servers) install everything in one command:
  ```bash
  python -m pip install -r requirements.txt
  ```
  Example `requirements.txt`:
  ```text
  fastapi==0.115.0
  uvicorn>=0.30.0
  ```
- **Constraints file (`constraints.txt`)**: Looks similar to `requirements.txt`, *but* it does **not** install packages by itself. Instead, it acts as a rulebook ("if `urllib3` gets installed as a dependency of something else, it *must* stay below version `2.0`"):
  ```bash
  python -m pip install -r requirements.txt -c constraints.txt
  ```

---

### 3.9 `pyproject.toml` (PEP 518 and PEP 621)

Before `pyproject.toml`, Python projects were cluttered with `setup.py`, `setup.cfg`, `MANIFEST.in`, and `requirements.txt`. Today, **`pyproject.toml`** is the single, standardized configuration file for Python projects:

- **PEP 518** introduced `pyproject.toml` with a `[build-system]` table so tools know *how* to build the project (e.g., using `setuptools`, `hatchling`, or `flit_core`).
- **PEP 621** standardized the `[project]` table for project metadata (name, version, Python version requirement, and dependencies):

```toml
[build-system]
requires = ["hatchling"]
build-backend = "hatchling.build"

[project]
name = "my-backend-api"
version = "0.1.0"
description = "A simple backend API"
requires-python = ">=3.11"
dependencies = [
    "fastapi>=0.115.0",
    "httpx>=0.27.0",
]
```

---

### 3.10 Modern Tools: `uv`, Poetry, PDM, Hatch (`pipenv` and `conda` awareness)

While `venv` + `pip` works everywhere, modern Python projects often use all-in-one project managers that handle virtual environments, dependency resolution, lock files, and building automatically:

- **`uv`** (by Astral): Written in Rust, `uv` is dramatically faster (10–100x) than `pip`. It replaces `pip`, `venv`, `pipx`, and Python version management in one tool (`uv venv`, `uv pip install`, `uv add fastapi`, `uv run script.py`, `uv sync`). Rapidly becoming the modern industry favorite. *(If you skipped installing `uv` in Chapter 3: run `curl -LsSf https://astral.sh/uv/install.sh | sh` on macOS/Linux/WSL, or `powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"` on Windows PowerShell.)*
- **Poetry**: Popular all-in-one manager using `pyproject.toml` and `poetry.lock` for dependency resolution, virtualenvs, and publishing.
- **PDM**: Modern manager supporting PEP 621 `pyproject.toml` and `pdm.lock`.
- **Hatch**: Official PyPA-recommended project manager and build backend (`hatchling`), great for managing environments, scripts, and packaging.
- **Awareness of older/specialized tools**:
  - **`pipenv`**: An older tool combining `pip` and `venv` with `Pipfile`/`Pipfile.lock`; still seen in legacy projects, largely superseded by `uv`/Poetry.
  - **`conda`**: A language-agnostic package and environment manager popular in **data science and machine learning** because it can install non-Python system libraries (like CUDA or C/Fortran math libraries) alongside Python packages.

---

### 3.11 Lock Files, Hashes, and Reproducibility

**Everyday Analogy:**
A recipe that says "add some flour and any brand of chocolate chips" gives slightly different cookies every time. A **lock file** is a laboratory-grade formula: *"exactly 142.0g of Brand X flour, batch #991, verified by barcode."*

**Technical Definition:**
- In `pyproject.toml`, you usually write flexible ranges like `fastapi>=0.115.0`. If you install today and your server installs next month, a newer version (`0.118.0`) might break something.
- A **lock file** (like `uv.lock`, `poetry.lock`, or Python's standardized **PEP 751** `pylock.toml`) records the **exact resolved version** of every direct *and* transitive (sub-) dependency, plus **cryptographic hashes** (SHA-256—a tamper-proof digital fingerprint of the exact files downloaded).
- This guarantees **reproducibility**: every developer and every production server installs the exact same bytes.

---

### 3.12 Version Specifiers (PEP 440: `==`, `>=`, `~=`)

**PEP 440** defines how Python version numbers and version constraints are written (often following **Semantic Versioning**: `MAJOR.MINOR.PATCH`, e.g., `2.31.0`, where `MAJOR` = breaking changes, `MINOR` = new backwards-compatible features, and `PATCH` = bug fixes):

| Specifier | Meaning | Example | Matches |
| :--- | :--- | :--- | :--- |
| **`==`** | Exact match | `requests==2.31.0` | Only `2.31.0` |
| **`>=`** | Greater than or equal to | `requests>=2.31.0` | `2.31.0`, `2.32.0`, `3.0.0`, etc. |
| **`<` / `<=`** | Less than / or equal to | `requests>=2.31.0,<3.0.0` | Any `2.x` from `2.31.0` up, but not `3.0.0` |
| **`~=`** | **Compatible release** (allows patch/last-segment updates, blocks breaking bumps) | `requests~=2.31.0` | `>=2.31.0, ==2.31.*` (e.g., `2.31.1`, NOT `2.32.0`) |
| | | `requests~=2.31` | `>=2.31, ==2.*` (e.g., `2.32.0`, NOT `3.0.0`) |

---

### 3.13 Wheels vs Source Distributions and Build Backends

When you upload or download a package on PyPI, it comes in one of two formats:

1. **Wheel (`.whl`) — Built Distribution**:
   - **Analogy**: Pre-cooked, ready-to-eat frozen meal.
   - **Technical**: A pre-built ZIP archive containing ready-to-import Python files and any pre-compiled C/Rust extensions. `pip` just unzips it into `site-packages`—fast and requires no compiler.
2. **Source Distribution (`sdist`, `.tar.gz`)**:
   - **Analogy**: Raw ingredients + a recipe.
   - **Technical**: Raw source code that must be built (and possibly compiled with a C/C++ compiler) on your machine before installation.
3. **Build Backend**:
   - The tool declared in `[build-system]` of `pyproject.toml` (e.g., `setuptools`, `hatchling`, `flit_core`, `poetry-core`) that actually turns your source code into an `sdist` or `.whl`.

---

### 3.14 `pipx` and `uvx` for Isolated Command-Line Tools

Some Python packages are **command-line applications** you want available everywhere—like `ruff` (linter), `black` (formatter), or `httpie` (HTTP client)—not libraries imported inside a single project.

- Installing them globally clutters your system Python; installing them in every `.venv` is repetitive.
- **`pipx`** and **`uvx`** (part of `uv`) solve this by installing each CLI tool into its **own hidden, isolated virtual environment** and exposing just the command to your terminal:
  ```bash
  # Install ruff globally in isolation with pipx
  pipx install ruff

  # Or run a CLI tool temporarily/instantly with uvx without polluting your project
  uvx ruff check .
  ```

---

### 3.15 Dependency Conflicts and Resolvers

**Everyday Analogy:**
You invite two friends to dinner: Alice *refuses* to eat unless the pizza has mushrooms (`mushroom>=1`), and Bob *is allergic* to mushrooms (`mushroom==0`). No pizza can satisfy both rules!

**Technical Definition:**
Suppose Package A requires `pydantic>=2.0`, and Package B requires `pydantic<2.0`. The part of `pip` or `uv` that reads all version constraints and tries to find a combination that satisfies everyone is called the **dependency resolver**.

When no version satisfies all rules simultaneously, the resolver fails with a **dependency conflict** (e.g., `ResolutionImpossible`). Fixes include upgrading Package B, finding an alternative library, or isolating the tools into separate virtual environments.

---

### 3.16 Optional Dependencies, Extras, and Dependency Groups (PEP 735)

Not every user needs every feature, and production servers do not need testing tools like `pytest`. Python supports separating them:

1. **Optional Dependencies / Extras** (`[project.optional-dependencies]` in `pyproject.toml`):
   Published with the package so users can opt into extra features using square brackets:
   ```toml
   [project.optional-dependencies]
   postgres = ["psycopg[binary]>=3.1"]
   ```
   Installed with: `python -m pip install "my-package[postgres]"`
2. **Dependency Groups (PEP 735)** (`[dependency-groups]` in `pyproject.toml`):
   Standardized groups for **development-only** dependencies (tests, linters, docs) that are *not* part of the published package's runtime requirements:
   ```toml
   [dependency-groups]
   dev = [
       "pytest>=8.0",
       "ruff>=0.6",
   ]
   ```
   Supported by `uv` (`uv sync`), `pip` (`pip install --group dev`, which requires **`pip >= 25.1`**—if you have an older `pip`, upgrade first with `python -m pip install --upgrade pip`), and PDM.

---

### 3.17 Supply-Chain Security Basics (`pip-audit`, Hash Checking, Typosquatting)

Installing third-party code from the internet means trusting other people's code to run on your machine. Three essential habits protect you:

1. **Typosquatting**: Attackers upload malicious packages with names one letter off from popular ones (e.g., `reqeusts` instead of `requests`, or `python-dateutils` instead of `python-dateutil`). Always double-check spelling against official docs!
2. **`pip-audit`**: A tool that scans your environment or `requirements.txt` against known vulnerability databases (like PyPA's Advisory Database) and warns you if a package has a known security flaw:
   ```bash
   uvx pip-audit
   # or: pip install pip-audit && pip-audit
   ```
3. **Hash Checking**: `pip install --require-hashes -r requirements.txt` (or using a lock file like `uv.lock`) verifies the SHA-256 hash of every downloaded package so even if a file were tampered with in transit or on a mirror, installation aborts immediately.

---

## 4. How It Works Under the Hood

When you activate `.venv` and run `python -m pip install httpx`, here is what happens:

1. **Activation updates `PATH`**: `source .venv/bin/activate` (or `.venv\Scripts\Activate.ps1` on Windows PowerShell) prepends `/path/to/project/.venv/bin` (or `.venv\Scripts\`) to your shell's `$PATH` and sets `$VIRTUAL_ENV`.
2. **Python locates `site-packages`**: When `.venv/bin/python` starts, it checks for a `pyvenv.cfg` file one directory up. Seeing it, Python sets `sys.prefix` to `.venv` and points `sys.path` to `.venv/lib/python3.x/site-packages/` instead of the global system folder.
3. **Resolution & Download**: `pip` queries PyPI's Simple API (`https://pypi.org/simple/httpx/`), resolves `httpx`'s dependencies (`anyio`, `certifi`, `httpcore`, `idna`, `sniffio`), and prefers `.whl` files matching your OS and Python version.
4. **Unpacking**: `pip` extracts the `.whl` files into `.venv/lib/python3.x/site-packages/` and writes any CLI entry-point scripts into `.venv/bin/`.

---

## 5. Step-by-Step Code Examples

### Example 1: Standard `venv` + `pip` Workflow

```bash
# 1. Create and enter a project folder
mkdir -p ~/pkg-demo && cd ~/pkg-demo

# 2. Create a virtual environment
python3 -m venv .venv

# 3. Activate it (Linux/macOS; on Windows PowerShell use .venv\Scripts\Activate.ps1)
source .venv/bin/activate

# 4. Verify which python and pip are active
which python
python -m pip --version

# 5. Install a package and inspect it
python -m pip install httpx
python -m pip show httpx
python -m pip list

# 6. Export exact versions to requirements.txt
python -m pip freeze > requirements.txt
cat requirements.txt

# 7. Deactivate when finished
deactivate
```

### Example 2: Modern `uv` Workflow (Fast Alternative)

```bash
# Initialize a new project with pyproject.toml
uv init my-api && cd my-api

# Add a runtime dependency and a PEP 735 dev dependency
uv add httpx
uv add --group dev pytest

# Inspect generated pyproject.toml and uv.lock
ls -la
```

---

## 6. Common Beginner Mistakes

1. **Forgetting to activate `.venv` before running `pip install`**:
   - Packages get installed globally instead of in your project. Always check for `(.venv)` in your prompt or run `which python`.
2. **Committing `.venv/` to Git**:
   - `.venv/` contains thousands of files and OS-specific binaries. Always add `.venv/` to `.gitignore`.
3. **Assuming `pip install <name>` equals `import <name>`**:
   - Remember distribution name (`beautifulsoup4`, `Pillow`) vs import name (`bs4`, `PIL`).
4. **Using bare `pip` instead of `python -m pip`**:
   - Bare `pip` can silently install into a different Python version than the one you run.
5. **Pinning nothing in production**:
   - Deploying without a lock file or pinned versions means a surprise library update tomorrow can break your live server.

---

## 7. Real-World Usage

- **Team Onboarding**: A new backend engineer clones a repository, runs `uv sync` (or creates a `.venv` and runs `python -m pip install -r requirements.txt`), and has the exact same environment in seconds.
- **Docker & Cloud Deployments**: Production containers build from `pyproject.toml` + `uv.lock` (or `requirements.txt` with `--require-hashes`) so production matches staging byte-for-byte.
- **Automated Security Checks**: CI pipelines run `pip-audit` on every pull request to block deployments containing vulnerable dependencies.

---

## 8. Quick Cheat Sheet

| Concept / Task | Command / File | Notes |
| :--- | :--- | :--- |
| **Create venv** | `python3 -m venv .venv` | Creates isolated `.venv/` folder |
| **Activate (Unix)** | `source .venv/bin/activate` | Prepends `.venv/bin` to `PATH` |
| **Activate (Win PS)** | `.venv\Scripts\Activate.ps1` | PowerShell activation |
| **Install safely** | `python -m pip install <pkg>` | Uses active Python's `pip` |
| **List / Inspect** | `python -m pip list` / `show <pkg>` | View installed packages & metadata |
| **Export / Install reqs** | `pip freeze > requirements.txt` / `pip install -r requirements.txt` | Save / restore packages |
| **Project config** | `pyproject.toml` | PEP 518 (build) & PEP 621 (metadata) |
| **Dev deps (PEP 735)** | `[dependency-groups]` in `pyproject.toml` | Non-runtime tools (`pytest`, `ruff`) |
| **Isolated CLI tools** | `pipx install <tool>` / `uvx <tool>` | Run CLIs without polluting projects |
| **Version specifiers** | `==1.2.3`, `>=1.2`, `~=1.2.0` | Exact, minimum, compatible (PEP 440) |
| **Security audit** | `uvx pip-audit` (or `pip-audit`) | Check for known **CVEs** (known security bugs) |

---

## 9. Practice Exercises

1. **Isolation Test**: Create two folders (`proj-a` and `proj-b`), each with its own `.venv`. Install `requests==2.31.0` in `proj-a` and `requests==2.32.3` in `proj-b`. Run `python -m pip show requests` in each to prove they do not interfere.
2. **Distribution vs Import**: In a `.venv`, run `python -m pip install python-dotenv`, then write a 2-line Python script that imports `dotenv` (`import dotenv; print(dotenv.__file__)`) to see the `site-packages` path.
3. **Create a `pyproject.toml`**: Write a minimal `pyproject.toml` with `[build-system]` (PEP 518), `[project]` (PEP 621) depending on `httpx>=0.27.0`, and `[dependency-groups]` (PEP 735) with `pytest>=8.0`.
4. **Security Scan**: Inside one of your practice `.venv` environments, run `pip-audit` (or `uvx pip-audit`) and observe its output.

---

## 10. Mastery Checkpoint

Before moving to the next phase, verify you can answer "yes" to every item:
- [ ] I can explain the difference between a **module**, a **package**, a **library**, and **distribution package vs import package**.
- [ ] I know what **PyPI** is and how to use `pip install`, `uninstall`, `list`, `show`, and `freeze`.
- [ ] I can create, activate, and deactivate a **virtual environment** (`venv`), and explain what `site-packages` is.
- [ ] I know why `python -m pip` is safer than bare `pip`.
- [ ] I understand `requirements.txt`, constraints files, `pyproject.toml` (PEP 518 & 621), and PEP 735 dependency groups.
- [ ] I can read PEP 440 version specifiers (`==`, `>=`, `~=`) and explain **wheels vs sdists**, **lock files**, **resolvers**, and **pipx/uvx**.
- [ ] I know basic supply-chain protections: avoiding **typosquatting**, checking **hashes**, and running **`pip-audit`**.
