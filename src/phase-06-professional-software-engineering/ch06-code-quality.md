# Chapter 6: Code Quality

> **Navigation:** [← Chapter 5: Testing](./ch05-testing.md) | [Phase 6 Home](./README.md) | [Chapter 7: Git and GitHub →](./ch07-git-and-github.md)

---

## 1. Introduction

Code is read **far more often than it is written**. A script you write in 20 minutes might be read, debugged, and extended by teammates (or your future self six months later) dozens of times. If every developer on a team formats files differently, leaves unused variables lying around, skips type annotations, and writes 200-line tangled functions, the codebase quickly becomes a maze nobody wants to touch.

Professional teams don't rely on willpower or manual nitpicking to keep code clean. Instead, they build an **automated quality gate**—linters, formatters, type checkers, security scanners, and `pre-commit` hooks—that catches style, bug, and security issues *before* code ever reaches the main branch.

By the end of this chapter, you will know how to:
- Follow Python's readability standards (**PEP 8**) and docstring conventions (**PEP 257**).
- Use **Ruff** as an all-in-one ultra-fast **linter and formatter** (and recognize legacy tools: **Black, isort, flake8**).
- Wire **type checking (`mypy` / `pyright`)**, **dead-code detection (`vulture`)**, and **security linting (`bandit`, `semgrep`)** into **`pre-commit` hooks** and CI.
- Write **Google, NumPy, or Sphinx docstrings** and generate documentation sites with **MkDocs** or **Sphinx**.
- Measure complexity with **`radon`**, practice **safe refactoring**, run constructive **code reviews**, write **Conventional Commits**, and manage **technical debt**.

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **Type hints** (`int`, `str`, `list[...]`, `-> None`, Phase 3).
- **`pyproject.toml` and virtual environments** (Phase 6 Chapter 2).
- **Automated testing (`pytest`)** so you can refactor safely (Phase 6 Chapter 5).

---

## 3. Simple Point-by-Point Explanations

### 3.1 Readability, PEP 8, and Docstrings (PEP 257)

- **PEP 8** is Python's official style guide for readable code:
  - **4 spaces** per indentation level (never tabs).
  - **Naming conventions:** `snake_case` for functions/variables/modules, `PascalCase` for classes, `UPPER_SNAKE_CASE` for constants.
  - **Blank lines:** 2 blank lines around top-level functions/classes; 1 blank line between methods inside a class.
  - **Line length:** Historically 79 characters; modern teams commonly use **88** (Black/Ruff default) or **100**.
  - **Imports:** Grouped into standard library, third-party, and local imports—sorted alphabetically at the top of the file.
- **PEP 257** is Python's official convention for **docstrings** (`"""..."""` placed as the first statement in a module, class, or function):
  - Use **triple double quotes** (`"""`).
  - **One-line docstrings** fit on a single line as an imperative command: `"""Return the user's full name."""`
  - **Multi-line docstrings** start with a one-line summary, followed by a blank line, then details (arguments, return values, raised exceptions).

---

### 3.2 Ruff for Linting and Formatting (The "Restaurant Health Inspector" Analogy)

Think of **Ruff** and **`pre-commit`** like a **restaurant health inspector and kitchen checklist**:
- Without an automated checklist, every chef plates dishes differently and occasionally forgets to label allergens.
- A **formatter** (`ruff format`) is the **plating machine**: it automatically arranges indentation, quotes, and line wrapping so every file looks identical—ending formatting arguments forever.
- A **linter** (`ruff check`) is the **health inspector**: it scans your code *without running it* (static analysis) and flags real hazards—unused imports (`F401`), undefined variables (`F821`), mutable default arguments (`B006`), or forgotten `breakpoint()` calls (`T100`).

**Ruff** (written in Rust) is 10–100x faster than older Python tools and replaces a whole drawer of separate tools in one binary configured inside `pyproject.toml`:

```toml
[tool.ruff]
line-length = 88
target-version = "py313"

[tool.ruff.lint]
select = ["E", "F", "I", "UP", "B", "SIM"]
```

**Rule prefix legend:** `E`/`F` (pycodestyle/pyflakes style & bugs), `I` (isort import sorting), `UP` (pyupgrade modern syntax), `B` (flake8-bugbear common pitfalls), `SIM` (flake8-simplify), `S` (bandit security), and `C901` (McCabe complexity).

- `ruff check .` — lint the project (`--fix` auto-fixes safe issues like unused imports or unsorted imports).
- `ruff format .` — format all files deterministically.

---

### 3.3 Black, isort, and flake8 Awareness

Before Ruff existed, Python teams had to install and configure three separate tools:
- **Black:** "The uncompromising code formatter" (popularized 88-char lines and double quotes). `ruff format` is intentionally ~99% Black-compatible.
- **isort:** Sorted and grouped `import` statements. Replaced by Ruff's `I` rule (`select = ["I"]`).
- **flake8:** Checked PEP 8 style and basic bugs, often needing 10+ plugins. Replaced by Ruff's `E`, `F`, `B`, `UP`, etc.

You will still encounter `black`, `isort`, and `flake8` in older repositories, so knowing what each does helps you read legacy configs.

---

### 3.4 Type Checking in the Pipeline

Python ignores type hints (`def add(a: int, b: int) -> int:`) at runtime. To actually catch type bugs *before* production—like passing `None` where a `str` is expected—you run a **static type checker** such as **`mypy`** or **`pyright`** (or Ruff's companion/IDE checker Pylance):

```bash
mypy src/
# or
pyright
```

Running type checks in your **pre-commit hook and CI pipeline** turns subtle runtime `TypeError` and `AttributeError` crashes into instant build-time errors.

---

### 3.5 `pre-commit` Hooks & The Automated Code Quality Gate

Even the best developers forget to run `ruff format` or `mypy` before committing. **`pre-commit`** installs a Git hook that automatically runs checks on your **staged files** the moment you type `git commit`. If a check fails (or auto-formats a file), the commit is paused so you can stage the clean version.

Together, your **Editor**, **`pre-commit`**, and **CI Pipeline** form a three-stage **Automated Code Quality Gate**:

```mermaid
flowchart LR
    ED["Editor (Instant Red Squiggles & Format on Save)"] --> PC["pre-commit Hook (Runs Ruff, Type Check, Secret Scan on Staged Files)"]
    PC --> CI["CI Pipeline (Full Test Suite, Coverage, Bandit, Semgrep, Build)"]
```

Configure `.pre-commit-config.yaml` in your repo root and activate it once with `pre-commit install`:

```yaml
repos:
  - repo: https://github.com/astral-sh/ruff-pre-commit
    rev: v0.9.0
    hooks:
      - id: ruff
        args: [--fix]
      - id: ruff-format
  - repo: https://github.com/pre-commit/mirrors-mypy
    rev: v1.14.0
    hooks:
      - id: mypy
```

---

### 3.6 Docstring Styles (Google, NumPy, Sphinx) & Docs (MkDocs / Sphinx)

Teams pick one docstring style so documentation generators can parse parameters and return values into clean HTML websites:

1. **Google Style (Most Popular in Web/App Backends):** Clean, compact, uses `Args:`, `Returns:`, `Raises:`.
2. **NumPy Style (Popular in Data Science / ML):** Uses underlined section headers (`Parameters\n----------`)—great for long mathematical descriptions.
3. **Sphinx / reST Style (Classic Stdlib / Older Libraries):** Uses `:param x:` and `:returns:`.

```python
def calculate_discount(price: float, percent: float) -> float:
    """Apply a percentage discount to a price (Google style).

    Args:
        price: Original item price in USD.
        percent: Discount percentage between 0 and 100.

    Returns:
        Final price rounded to two decimal places.

    Raises:
        ValueError: If percent is outside 0..100.
    """
    if not 0 <= percent <= 100:
        raise ValueError("percent must be between 0 and 100")
    return round(price * (1 - percent / 100), 2)
```

To publish a documentation website directly from your Markdown files and docstrings:
- **MkDocs** (especially **Material for MkDocs** + `mkdocstrings`): Fast, Markdown-first, modern UI—the top choice for most new Python projects.
- **Sphinx:** Uses reStructuredText (`.rst`) or Markdown via `MyST`; deeply customizable and standard for large scientific/core libraries (NumPy, Django, Python docs themselves).

---

### 3.7 Refactoring

**Refactoring** means **improving the internal structure of code without changing its external behavior**.
- **Rule #1:** Never refactor and change features at the same time, and **never refactor without tests**! Run `pytest`, make a small structural improvement (e.g., extract a helper function, replace nested `if`s with early returns, rename a confusing variable), and re-run `pytest` immediately.
- Common high-value refactors:
  - **Extract Function:** Break a 60-line function into 3 clear, single-purpose helpers.
  - **Guard Clauses (Early Return):** Handle invalid cases at the top and return early instead of nesting 4 levels deep.
  - **Replace Magic Numbers with Named Constants:** `MAX_RETRY_ATTEMPTS = 3` instead of `3`.

---

### 3.8 Maintainability and Cyclomatic Complexity (`radon`)

> **Deep Dive (Optional / Skim for Now): Cyclomatic Complexity & `radon`**
>
> **Cyclomatic complexity** counts the number of independent execution paths through a function (roughly: `1` + each `if`, `elif`, `for`, `while`, `except`, `and`, `or`).
> - **1–5:** Simple, easy to test and read.
> - **6–10:** Moderate; watch closely.
> - **11+:** High risk—hard to understand and requires many test cases to cover every branch.
>
> The **`radon`** tool measures cyclomatic complexity (`radon cc src/ -a`) and Maintainability Index (`radon mi src/`), while Ruff's `C901` rule can automatically fail CI if any function exceeds a complexity threshold (e.g., `max-complexity = 10`).

---

### 3.9 Code Reviews

A **code review** (via a Pull Request on GitHub/GitLab) is where teammates read your changes before merging. Good reviews catch design flaws, missing edge cases, and unclear naming that automated tools cannot judge.

- **As an author:** Keep PRs small (< 300–400 lines), write a clear description explaining *why* the change exists, and review your own diff first.
- **As a reviewer:** Critique the **code, never the person**; ask questions ("Could this raise `KeyError` if `user` is missing?") instead of issuing commands; distinguish **blocking bugs** from **optional nitpicks** (`nit:`); and let Ruff handle formatting so humans don't waste time arguing about quotes.

---

### 3.10 Conventional Commits

**Conventional Commits** is a lightweight standard for Git commit messages:

```text
<type>(<optional scope>): <short imperative summary>
```

Common types:
- `feat:` A new feature (triggers a minor version bump in SemVer).
- `fix:` A bug fix (triggers a patch version bump).
- `docs:`, `refactor:`, `test:`, `chore:`, `ci:`.
- `feat!:` or `BREAKING CHANGE:` in the footer signals a breaking change (major version bump).

Example: `feat(auth): add JWT refresh token rotation`. Tools can then auto-generate `CHANGELOG.md` and release versions directly from your Git history!

---

### 3.11 Dead-Code Detection (`vulture`)

Unused functions, unreachable branches, and forgotten feature-flag helpers ("dead code") confuse new readers and still have to be maintained. **`vulture`** scans your codebase using AST analysis and reports functions, classes, variables, and imports that appear never to be used:

```bash
vulture src/ --min-confidence 80
```

*(Note: Frameworks like FastAPI or Pytest invoke decorated functions dynamically, so you may occasionally whitelist those in a `whitelist.py` file.)*

---

### 3.12 Security Linting (`bandit`, `semgrep`)

Standard linters check style and bugs; **security linters (SAST — Static Application Security Testing)** scan for common vulnerabilities:
- **`bandit`:** Python-specific security scanner that flags hardcoded passwords (`B105`), unsafe `yaml.load()` (`B506`), `pickle` deserialization (`B301`), `subprocess(..., shell=True)` (`B602`), and SQL string formatting (`B608`).
- **`semgrep`:** Fast, multi-language pattern-based scanner with rich community rulesets for OWASP Top 10 (*the 10 most common web security risks*) flaws, framework-specific mistakes (FastAPI/Django), and custom company rules.
- *(Bonus: Ruff also includes Bandit-inspired rules under the `"S"` prefix!)*

---

### 3.13 Managing Technical Debt

**Technical debt** is the extra future work created when you choose a quick shortcut today ("we'll hardcode this config for now and clean it up later") instead of the clean solution. Like financial debt:
- **Intentional, small debt** can be smart when shipping an urgent deadline—*if* you track it.
- **Unchecked debt** compounds interest: every new feature takes twice as long because the codebase is brittle.

Practical ways teams manage it:
1. **Leave code cleaner than you found it** (the "Boy Scout Rule") during normal feature work.
2. **Track real debt in your issue tracker** (not forgotten `# TODO` comments—or enforce `# TODO(username): ...` with Ruff).
3. **Budget regular cleanup time** (e.g., 10–20% of each sprint or dedicated refactor PRs separate from feature PRs).

---

## 4. How It Works Under the Hood

Static analysis tools (**Ruff**, **mypy**, **vulture**, **bandit**) do **not** execute your Python code (so they are safe to run on untrusted PRs!). Instead, they:
1. **Parse source text into an AST (Abstract Syntax Tree)**—a tree representation of every `def`, `if`, `import`, and function call.
2. **Walk the tree** checking rules:
   - *Ruff* matches AST patterns (like `except:` without a type, or unused imports) in Rust at ~100,000+ lines per second.
   - *mypy / pyright* build a **symbol table and type graph** across modules to verify every variable and return type is consistent.
   - *radon* counts branching AST nodes to compute cyclomatic complexity.
   - *bandit* looks for dangerous AST call nodes (e.g., `eval(...)` or `hashlib.md5(...)`).

---

## 5. Step-by-Step Code Examples

### Example 1: Refactoring Nested Conditionals with Guard Clauses

Before (deeply nested, high cyclomatic complexity):

```python
def process_order(order: dict | None) -> str:
    if order is not None:
        if order.get("paid"):
            if order.get("items"):
                return "shipped"
            else:
                return "empty"
        else:
            return "unpaid"
    else:
        return "missing"
```

After (flat, readable, easy to test):

```python
def process_order_clean(order: dict | None) -> str:
    """Determine shipment status using early-return guard clauses."""
    if order is None:
        return "missing"
    if not order.get("paid"):
        return "unpaid"
    if not order.get("items"):
        return "empty"
    return "shipped"
```

### Example 2: A Complete `pyproject.toml` Quality Configuration

```toml
[tool.ruff]
line-length = 88
target-version = "py313"

[tool.ruff.lint]
select = ["E", "F", "I", "UP", "B", "SIM", "S", "C901"]  # + S (bandit security), C901 (complexity)

[tool.ruff.lint.mccabe]
max-complexity = 10

[tool.mypy]
python_version = "3.13"
strict = true
```

---

## 6. Common Beginner Mistakes

1. **Disabling linters globally instead of fixing the root cause:** Adding `# noqa` everywhere hides real bugs. Only silence a specific rule with a reason (`# noqa: S603 - validated command`), never bare `# noqa`.
2. **Mixing formatting changes with logic changes in one PR:** Run `ruff format` in its own commit or before starting work so reviewers only see your actual logic diff.
3. **Treating `pre-commit` as a replacement for CI:** Developers can bypass local hooks with `git commit --no-verify`. Always run the same checks in CI as the final gate!
4. **Refactoring without tests:** Changing function signatures or control flow without tests to verify behavior almost always introduces subtle regressions.
5. **Writing docstrings that repeat the function name:** `"""Get user."""` adds noise. Explain *why*, units, edge cases, or return semantics.

---

## 7. Real-World Usage

In production Python teams:
- **`ruff check` + `ruff format --check` + `mypy` + `pytest`** run on every pull request in GitHub Actions in under 30 seconds.
- **`pre-commit`** catches formatting, trailing whitespace, large files, and accidental private keys before code even leaves a developer's laptop.
- **`bandit` / `semgrep`** run in CI to catch security regressions automatically.
- **MkDocs Material** builds and deploys internal/open-source API docs automatically whenever `main` is updated.

---

## 8. Quick Cheat Sheet

| Need | Tool / Command |
| :--- | :--- |
| Lint & auto-fix | `ruff check --fix .` |
| Format code | `ruff format .` |
| Static type check | `mypy src/` or `pyright` |
| Install git hooks | `pre-commit install` (run all: `pre-commit run --all-files`) |
| Complexity report | `radon cc src/ -a` |
| Find dead code | `vulture src/ --min-confidence 80` |
| Security scan | `bandit -r src/` or `semgrep --config auto` |
| Build docs site | `mkdocs serve` / `mkdocs build` |
| Commit format | `feat(scope): short imperative summary` |

---

## 9. Practice Exercises

1. **Ruff Audit:** Run `ruff check .` and `ruff format --check .` on an existing Python project (or your Phase 5 exercises) and fix every warning.
2. **Guard-Clause Refactor:** Take a nested `if/else` function you wrote earlier, write 3 `pytest` cases for it, and refactor it using early returns without breaking any test.
3. **Google Docstring + `doctest`:** Add a full Google-style docstring (with `Args:`, `Returns:`, `Raises:`, and a `>>>` example) to a utility function and verify it with `pytest --doctest-modules`.
4. **Security & Complexity Check:** Intentionally write a function with `subprocess.run("ls", shell=True)` and run `bandit` (or Ruff with `"S"` rules) to see the security warning it triggers.

---

## 10. Mastery Checkpoint

Before moving on to Chapter 7, make sure you can answer **yes** to every item:

- [ ] Can I explain **PEP 8** and **PEP 257**, and write clean **Google/NumPy/Sphinx docstrings**?
- [ ] Do I know how **Ruff** replaces **Black, isort, and flake8** for linting and formatting?
- [ ] Can I set up an **Automated Code Quality Gate** combining **Editor → `pre-commit` → CI Pipeline** (including **`mypy`/`pyright` type checking**)?
- [ ] Do I know how **MkDocs** and **Sphinx** turn docstrings and Markdown into documentation sites?
- [ ] Can I **refactor** safely with tests, measure complexity with **`radon`**, and spot dead code with **`vulture`**?
- [ ] Do I know how **`bandit`** and **`semgrep`** catch security issues, how to give constructive **code reviews**, how to write **Conventional Commits**, and how to manage **technical debt**?

---

> **Next:** [Chapter 7: Git and GitHub →](./ch07-git-and-github.md)
