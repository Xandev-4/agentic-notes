# Chapter 8: Typing Tooling and Configuration

> **Navigation:** [← Chapter 7: Runtime Validation with Pydantic](./ch07-runtime-validation-with-pydantic.md) | [Phase 5 Home](./README.md) | [Capstone Project →](./capstone-project.md)

---

## 1. Introduction

Writing type hints in a single toy file is easy. Keeping type hints **consistent, fast, and enforced across a real team codebase**—with legacy modules, third-party libraries, CI pipelines, and multiple developers using different editors—requires **tooling and configuration**.

Without automated checks, type hints silently rot: someone adds `# type: ignore` and forgets it, another developer skips return annotations, and soon your type checker reports 400 errors that nobody reads.

In this final chapter of Phase 5, you will learn how to configure **`mypy`**, **`pyright` / Pylance**, and **Ruff** inside `pyproject.toml`, adopt strict typing incrementally in existing projects, write **type-level tests**, ship **`py.typed` packages**, and enforce everything automatically in **CI**.

By the end of this chapter, you will know how to:
- Configure **`mypy`** (`strict = true`, `plugins`, and `[[tool.mypy.overrides]]`).
- Configure **`pyright`** and **VS Code Pylance** (`standard` vs. `strict` mode).
- Centralize all typing settings in **`pyproject.toml`**.
- Enforce **Ruff typing rules** (`ANN`, `TCH`/`TC`, `UP`).
- Roll out type checking **incrementally** on a legacy codebase and handle **monorepos**.
- Debug tricky inferred types with **`reveal_type()`** and write **type tests** with **`assert_type()`**.
- Ship **`py.typed`** markers (PEP 561) and **`-stubs`** packages.
- Understand when to use runtime type checkers like **`beartype`** and **`typeguard`**.

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **Chapters 1–7 of Phase 5** — `mypy` vs. `pyright` basics, `TYPE_CHECKING`, generics, `Protocol`, and Pydantic v2.
- **`pyproject.toml` and virtual environments** (`uv` or `pip`).
- **Basic GitHub Actions / CI workflows** (YAML steps).

---

## 3. Simple Point-by-Point Explanations

### 3.1 `mypy` Configuration (`strict`, Per-Module Overrides)

**Everyday Analogy: Building Codes with Grandfathered Neighborhoods**
When a city updates its building code to require earthquake-proof steel frames (`strict = true`), it does not immediately demolish every 1920s brick house. Instead, **new construction** must pass the strict code, while **older neighborhoods** get temporary exemptions (`[[tool.mypy.overrides]]`) until they are renovated.

**Exact `mypy` Rules:**
In `mypy`, `strict = true` turns on a bundle of strict flags all at once (`disallow_untyped_defs`, `no_implicit_optional`, `warn_return_any`, `warn_unused_ignores`, `strict_equality`, and more). If you use Pydantic v2, also enable `pydantic.mypy` so `mypy` understands `BaseModel` fields and `Field(default=...)`.

```toml
[tool.mypy]
python_version = "3.13"
strict = true
warn_unused_ignores = true
warn_redundant_casts = true
plugins = ["pydantic.mypy"]

# Legacy module: allow untyped defs temporarily while migrating
[[tool.mypy.overrides]]
module = ["app.legacy.*"]
disallow_untyped_defs = false
check_untyped_defs = true

# Third-party package without type stubs
[[tool.mypy.overrides]]
module = ["some_untyped_sdk.*"]
ignore_missing_imports = true
```

> **Tip:** `warn_unused_ignores = true` is your best friend—whenever a `# type: ignore[...]` becomes unnecessary after a fix, `mypy` reminds you to delete it.

---

### 3.2 `pyright` and Pylance Configuration

**Everyday Analogy: Two Siblings—One in the Terminal, One in Your Editor**
**Pyright** is Microsoft's fast TypeScript/Node-based static type checker for Python. **Pylance** is the VS Code language server powered by Pyright's engine—giving you red squiggles, hover types, and autocomplete while you type.

**Exact `pyright` / Pylance Rules:**
Pyright reads either `pyrightconfig.json` or `[tool.pyright]` inside `pyproject.toml`. Its main knob is `typeCheckingMode`:
- `"off"` — syntax/import errors only.
- `"basic"` — catches obvious type mismatches without forcing annotations everywhere.
- `"standard"` — balanced default for most modern projects.
- `"strict"` — enforces full annotations, no `Unknown` leaks, and strict checks everywhere.

```toml
[tool.pyright]
pythonVersion = "3.13"
typeCheckingMode = "strict"
include = ["src", "tests"]
exclude = ["**/__pycache__", ".venv", "build"]
reportMissingTypeStubs = false
```

In VS Code (`settings.json`), match your CI mode so your editor never lies to you:

```json
{
  "python.analysis.typeCheckingMode": "strict",
  "python.analysis.inlayHints.functionReturnTypes": true,
  "python.analysis.inlayHints.variableTypes": true
}
```

---

### 3.3 Typing Configuration in `pyproject.toml`

**Everyday Analogy: One Master Control Panel**
Instead of scattering `mypy.ini`, `.flake8`, `pyrightconfig.json`, and `setup.cfg` across your repo root, modern Python puts **all tool configuration inside `pyproject.toml`**.

A clean, production-ready `pyproject.toml` typing section looks like:
- `[tool.mypy]` + `[[tool.mypy.overrides]]`
- `[tool.pyright]`
- `[tool.ruff.lint]` (for annotation and import-style rules)
- `[tool.pytest.ini_options]`

One file means every developer and every CI job reads the exact same rules.

---

### 3.4 Type Checking in CI

**Everyday Analogy: Airport Security Before Boarding**
Local editor squiggles are helpful, but developers can ignore them or commit from a different editor. **CI (Continuous Integration)** is the automated security gate on pull requests: if Ruff, `mypy`/`pyright`, or `pytest` fails, the PR cannot be merged.

```mermaid
flowchart LR
    PR["Pull Request / Push"] --> Ruff["1. Ruff Lint and Format (ANN / TC / UP)"]
    Ruff -->|"Pass"| TC["2. Type Check (mypy --strict / pyright)"]
    TC -->|"Pass"| Test["3. Runtime and Type Tests (pytest)"]
    Test -->|"Pass"| Merge["Ready to Merge"]
    Ruff -->|"Fail"| Block["Blocked"]
    TC -->|"Fail"| Block
    Test -->|"Fail"| Block
```

Example `.github/workflows/ci.yml`:

```yaml
name: Quality Gate
on: [push, pull_request]

jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: astral-sh/setup-uv@v5
      - run: uv sync --frozen
      - run: uv run ruff check .
      - run: uv run mypy src tests
      - run: uv run pyright
      - run: uv run pytest
```

---

### 3.5 Ruff Rules for Typing (`ANN`, `TCH`, `UP`)

**Everyday Analogy: A Spelling & Style Editor Working Alongside the Type Checker**
`mypy` and `pyright` check whether your types are **logically sound**. **Ruff** checks whether your type syntax is **complete, modern, and import-safe**—in milliseconds.

Three Ruff rule groups matter most for typing:
1. **`ANN` (`flake8-annotations`):** Requires type annotations on function parameters and return types (skipping `self`/`cls` and optionally `-> None` on `__init__`).
2. **`TC` / `TCH` (`flake8-type-checking`):** Moves imports that are *only* used in type annotations inside `if TYPE_CHECKING:` blocks to speed up startup and break circular imports. (Newer Ruff versions use the `TC` prefix; `TCH` is still accepted as an alias.)
3. **`UP` (`pyupgrade`):** Automatically rewrites legacy typing syntax (`Optional[int]`, `List[str]`, `Union[A, B]`) into modern Python 3.10+ / 3.13+ syntax (`int | None`, `list[str]`, `A | B`).

```toml
[tool.ruff]
target-version = "py313"

[tool.ruff.lint]
select = ["E", "F", "I", "UP", "ANN", "TC"]

[tool.ruff.lint.flake8-annotations]
suppress-none-returning = true
```

---

### 3.6 Incremental Adoption (The Ratchet Strategy)

**Everyday Analogy: Painting One Room at a Time**
If you turn on `strict = true` on a 50,000-line untyped codebase on day one, you will get 3,000 errors and give up. Instead, use a **ratchet**: never let new code be untyped, and clean up old modules one by one.

Recommended 4-step rollout:
1. **Baseline CI:** Enable `mypy` / `pyright` in CI with `check_untyped_defs = true` (checks bodies of functions even without annotations) and `ignore_missing_imports = true`.
2. **Require annotations on new modules:** Turn on `strict = true` globally, and add `[[tool.mypy.overrides]]` (or pyright `ignore` / `basic` execution environments) for legacy folders.
3. **Shrink the override list:** Every sprint, pick one legacy module, add annotations, remove it from `overrides`, and commit.
4. **Lock it down:** Enable `warn_unused_ignores = true` and `ANN` rules in Ruff so nobody slips backward.

---

### 3.7 Monorepo Typing Basics

> **Deep Dive (Optional / Skim for Now):** In a monorepo with multiple internal packages (e.g., `packages/core`, `packages/api`, `services/worker`), type checkers can get confused about where imports live or see the same file under two module names (`duplicate module named ...`).

**Everyday Analogy: A Multi-Building Campus with Shared Hallways**
Think of a monorepo as a university campus where each building (`packages/core`, `services/worker`) has its own classrooms, connected by shared hallways. Without a campus map, visitors (and type checkers) don't know which building an import belongs to.

Key rules for monorepo typing:
- **Use editable workspace installs** (`uv` workspaces or `pip install -e ./packages/core`)—links each local package directly into your environment without copying—so `mypy` and `pyright` resolve packages the exact same way Python does at runtime.
- **In `mypy`:** Set `explicit_package_bases = true` (tells `mypy` to resolve package names from explicit root folders instead of guessing from `__init__.py` files) and `mypy_path = "packages/core/src:packages/api/src"` if not using editable installs.
- **In `pyright`:** Use `extraPaths` (adds extra directories where `pyright` should look for imports) or `executionEnvironments` (lets you assign separate roots and Python settings per subproject) so each service sees its own root and dependencies.

---

### 3.8 Type Checking Tests (`assert_type`)

**Everyday Analogy: Unit Tests for Your Types**
Runtime `pytest` tests verify that `first([1, 2])` returns `1`. **Type-level tests** verify that `mypy` and `pyright` infer `int` (not `Any` or `object`) for `first([1, 2])`.

**Exact Python 3.11+ Rules:**
Use `typing.assert_type(expr, ExpectedType)`. At runtime, `assert_type` simply returns `expr` with zero overhead. When `mypy` or `pyright` runs on `tests/test_types.py`, it **fails** if the inferred type does not match `ExpectedType`!

```python
from typing import assert_type


def first[T](items: list[T]) -> T:
    return items[0]


def test_first_inferred_type() -> None:
    nums = [1, 2, 3]
    val = first(nums)
    assert_type(val, int)  # Passes in mypy/pyright; fails if return type becomes Any!
```

Run `mypy tests/test_types.py` (or `pyright tests/test_types.py`) in CI alongside `pytest`.

---

### 3.9 Shipping `py.typed` and Stub Packages

**Everyday Analogy: Putting a "Certified Organic" Seal on the Box**
Even if your library has 100% type annotations, `mypy` and `pyright` **ignore annotations inside third-party packages by default** (PEP 561) unless the package explicitly opts in by shipping a `py.typed` marker file.

**Exact PEP 561 Rules:**
1. Create an empty file named `py.typed` inside your package directory: `src/my_lib/py.typed`.
2. Ensure your build backend includes it in wheels:
   - **Hatchling / uv_build:** Includes `py.typed` automatically when inside `src/my_lib/`.
   - **Setuptools:** Add `[tool.setuptools.package-data]` → `my_lib = ["py.typed"]`.
3. **Stub packages (`<name>-stubs`):** If you are adding types for an *untyped* third-party library you don't own (like `boto3-stubs` or `types-requests`), you ship a separate package named `<lib>-stubs` containing `.pyi` files.

---

### 3.10 Debugging Type Errors with `reveal_type`

**Everyday Analogy: `print()` Debugging for Types**
When a complex generic or Pydantic validator produces a baffling type error, don't guess what `mypy` or `pyright` thinks a variable's type is—ask it directly with `reveal_type(x)`!

**Exact Python 3.11+ Rules:**
`typing.reveal_type` is part of the standard library (since Python 3.11). Type checkers also recognize bare `reveal_type(x)` without an import, printing a `note: Revealed type is "..."` line.

```python
from typing import reveal_type

data: dict[str, list[int]] = {"scores": [10, 20]}
reveal_type(data["scores"])  # mypy/pyright note: Revealed type is "builtins.list[builtins.int]"
```

Remember to remove temporary `reveal_type(...)` calls before committing (`mypy` exits non-zero on `reveal_type` notes, whereas Ruff only flags `F821` if `reveal_type` is unimported).

---

### 3.11 Editor Integration

Good editor integration turns type checking from a slow CI chore into instant feedback:
- **VS Code:** Install the **Pylance** extension (or **BasedPyright** / **Mypy Type Checker** extensions) and set `"python.analysis.typeCheckingMode": "strict"`. Enable inlay hints to see inferred return types inline.
- **PyCharm:** Has a built-in type checker; you can also install the **Mypy** plugin for exact CI parity.
- **Neovim / Zed / Helix:** Connect **`pyright-langserver`** (or **`basedpyright-langserver`**) + **`ruff server`** over LSP for sub-second diagnostics and auto-imports.

---

### 3.12 Runtime Type Checking Awareness (`beartype`, `typeguard`)

In Chapter 7, you learned **Pydantic** for validating **untrusted external data at system boundaries** (JSON, HTTP, env vars). What if you want to enforce Python type hints on **internal Python function calls** during tests or data-science pipelines (for example, checking that a NumPy/PyTorch tensor or internal helper wasn't passed the wrong type)?

That is where **runtime type checkers** like **`beartype`** and **`typeguard`** come in:
- **`beartype`:** Uses O(1) randomized sampling on large collections, making `@beartype` fast enough for internal functions and ML pipelines.
- **`typeguard`:** Offers `@typechecked` and `install_import_hook()` (great in `pytest` suites to catch type violations in dynamic code).

```python
# Conceptual example (requires `pip install beartype`):
# from beartype import beartype
#
# @beartype
# def add_points(a: int, b: int) -> int:
#     return a + b
```

**Rule of thumb:** Use **Pydantic** at I/O boundaries (JSON, APIs, config), **`mypy`/`pyright`** for static checks across your codebase, and **`beartype`/`typeguard`** only when you specifically need runtime enforcement on internal Python calls.

---

## 4. How It Works Under the Hood

Static type checkers (`mypy` and `pyright`) **never execute your Python code**. Instead:
1. They parse your `.py` and `.pyi` files into an **Abstract Syntax Tree (AST)**.
2. They build a **symbol table** resolving imports across your project, `.venv` packages with `py.typed`, and `typeshed` (the community stubs for Python's standard library).
3. They run **control-flow analysis** (narrowing `X | None` after `if x is not None:`) and **constraint solving** for generics (`[T]`).
4. `mypy` compiles this in Python/mypyc; `pyright` runs an incremental graph in TypeScript/Node, caching unchanged files so editor keystrokes stay under 50 ms.

---

## 5. Step-by-Step Code Examples

Here is a complete, copy-pasteable `pyproject.toml` template combining **`mypy`**, **`pyright`**, **`ruff`**, and **`pytest`** for a modern Python 3.13+ library or backend service:

```toml
[project]
name = "my-typed-service"
version = "0.1.0"
requires-python = ">=3.13"
dependencies = ["pydantic>=2.10", "pydantic-settings>=2.7"]

[tool.mypy]
python_version = "3.13"
strict = true
warn_unused_ignores = true
plugins = ["pydantic.mypy"]

[[tool.mypy.overrides]]
module = ["my_typed_service.legacy.*"]
disallow_untyped_defs = false
check_untyped_defs = true

[tool.pyright]
pythonVersion = "3.13"
typeCheckingMode = "strict"
include = ["src", "tests"]

[tool.ruff]
target-version = "py313"
line-length = 100

[tool.ruff.lint]
select = ["E", "F", "I", "UP", "ANN", "TC"]

[tool.ruff.lint.flake8-annotations]
suppress-none-returning = true
```

---

## 6. Common Beginner Mistakes

1. **Running `mypy` without `pydantic.mypy` plugin:** Without the plugin, `mypy` may complain about `Field(default=...)` or `BaseModel` constructor arguments.
2. **Ignoring editor vs. CI mismatch:** Your VS Code Pylance says "0 problems" (because it's on `"basic"`), while CI fails with 40 `mypy --strict` errors. Always align `typeCheckingMode` with CI.
3. **Forgetting `py.typed` in a shared library:** You publish an internal wheel, and every consuming service treats your library's types as `Any` because `py.typed` was missing.
4. **Using `# type: ignore` without an error code:** Always write `# type: ignore[arg-type]` instead of bare `# type: ignore` so you don't accidentally silence unrelated bugs on the same line.
5. **Confusing `beartype` with Pydantic:** `beartype` does not parse JSON, coerce `"42"` to `42`, or generate OpenAPI schemas—use Pydantic at system boundaries.

---

## 7. Real-World Usage

- **Open-Source Libraries (`httpx`, `pydantic`, `fastapi`):** Every major modern Python library ships `py.typed` and tests its public API with `mypy` and `pyright` in CI.
- **Backend Teams:** Teams use `ruff` (`ANN`, `TC`, `UP`) as a pre-commit hook and `mypy --strict` / `pyright` as a required GitHub status check before merging.

---

## 8. Quick Cheat Sheet

| Tool / Feature | Purpose | Config / Command |
| :--- | :--- | :--- |
| **`mypy` strict** | Strict static type checking | `[tool.mypy]` `strict = true` |
| **`mypy` overrides** | Incremental legacy migration | `[[tool.mypy.overrides]]` |
| **`pyright` / Pylance** | Fast checker & VS Code engine | `[tool.pyright]` `typeCheckingMode = "strict"` |
| **Ruff `ANN` / `TC` / `UP`** | Enforce annotations, `TYPE_CHECKING`, modern syntax | `[tool.ruff.lint]` `select = ["ANN", "TC", "UP"]` |
| **`reveal_type(x)`** | Print inferred type during debugging | `from typing import reveal_type` |
| **`assert_type(x, T)`** | Unit-test inferred types in CI | `from typing import assert_type` |
| **`py.typed`** | Opt library into PEP 561 typing | Empty file `src/<pkg>/py.typed` |
| **`beartype` / `typeguard`** | Runtime checks on internal calls | `@beartype` / `@typechecked` |

---

## 9. Practice Exercises

1. **Configure `pyproject.toml`:** Take an existing Python project (or create a small `src/` + `tests/` layout) and add `[tool.mypy]` (`strict = true`), `[tool.pyright]` (`typeCheckingMode = "strict"`), and `[tool.ruff.lint]` (`ANN`, `TC`, `UP`). Run all three commands and fix every reported issue.
2. **Type-Level Test Suite:** Create `tests/test_types.py` using `typing.assert_type` for a generic function and a Pydantic `BaseModel.model_validate` call. Verify that changing an annotation intentionally causes `mypy` / `pyright` to fail.
3. **PEP 561 Package Check:** Add an empty `py.typed` file to your package directory and build a wheel (`uv build` or `python -m build`), then inspect the `.whl` archive (`unzip -l dist/*.whl`) to confirm `py.typed` is included.

---

## 10. Mastery Checkpoint

Before moving on to the Phase 5 Capstone Project, make sure you can answer **yes** to every item:

- [ ] Can I configure `mypy` with `strict = true`, `plugins`, and `[[tool.mypy.overrides]]` in `pyproject.toml`?
- [ ] Can I configure `pyright` and VS Code Pylance in `"strict"` mode so my editor matches CI?
- [ ] Do I know what Ruff's `ANN`, `TC`/`TCH`, and `UP` rules enforce?
- [ ] Can I roll out strict typing incrementally on a legacy codebase without breaking everything at once?
- [ ] Can I debug type errors with `reveal_type()` and write type-level tests with `assert_type()`?
- [ ] Do I know how to ship a `py.typed` marker (PEP 561) and when to reach for `beartype` or `typeguard` vs. Pydantic?

---

> **Next:** [Phase 5 Capstone Project →](./capstone-project.md)
