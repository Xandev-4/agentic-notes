# Chapter 2: Dependency Management and Packaging

> **Navigation:** [← Chapter 1: Project Architecture](./ch01-project-architecture.md) | [Phase 6 Home](./README.md) | [Chapter 3: Configuration and Environment Variables →](./ch03-configuration-and-environment-variables.md)

---

## 1. Introduction

Imagine baking a cake from a recipe card that says: *"Add flour, sugar, and eggs."* If you give that vague card to ten different bakers, one uses almond flour, another uses brown sugar, and a third uses duck eggs—and every cake tastes different. Now imagine instead you ship a **sealed meal kit** with exact brand-name, gram-weighed ingredients, a tamper-evident lock, and step-by-step instructions. Every kitchen produces the exact same cake.

In Python, **"works on my machine"** happens when projects rely on vague `pip install requests` commands without pinned versions, lock files, or a clean package definition. Modern Python solves this with **`pyproject.toml`**, **lock files**, **wheels**, and fast unified tools like **`uv`**.

By the end of this chapter, you will clearly understand:
- **`pip`, `uv`, Poetry, PDM, and Hatch** compared—and when to choose which.
- **`pyproject.toml` in depth** (`[project]`, `[build-system]`, tool configs).
- **Lock files and reproducible installs** (`uv sync --frozen`, `uv.lock`, `pip-compile`).
- **Version specifiers (PEP 440)**, **Semantic Versioning (SemVer)** vs. **Calendar Versioning (CalVer)**.
- **Optional dependencies** (`[project.optional-dependencies]`) and **dependency groups** (`[dependency-groups]`, PEP 735).
- **Workspaces (`uv` workspaces)** and **monorepos** for multi-package projects.
- **Dependency conflicts and resolvers** (how PubGrub/backtracking solves version graphs).
- **Security scanning** with **`pip-audit`**, **Dependabot**, and **Renovate**.
- **Build backends**, **wheels (`.whl`) vs. source distributions (sdists `.tar.gz`)**.
- **Building and publishing** (`uv build`, `twine`, and **PyPI Trusted Publishing** via OIDC).
- **Private package indexes** (AWS CodeArtifact, GCP Artifact Registry, DevPI, `--extra-index-url` pitfalls).
- **Namespace packages** (PEP 420) for splitting a brand namespace across multiple distributions.
- **Versioning and changelogs** (`CHANGELOG.md`, Keep a Changelog, automated releases).
- **Entry points and plugins** (`[project.scripts]` and `[project.entry-points]`).

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **Virtual environments and `uv` basics** (Phase 0) — creating a `.venv`, activating it, and running `uv run`.
- **`src/` project layout and `__init__.py`** (Chapter 1) — knowing how packages are structured on disk.
- **Basic Git/GitHub workflow** — understanding commits, tags, and CI pipelines at a high level.

---

## 3. Simple Point-by-Point Explanations

### 3.1 `pip`, `uv`, Poetry, PDM, and Hatch Compared

**Everyday Analogy: Hand Tools vs. A Modern All-in-One Workshop**
- **`pip` + `venv`** is like owning a separate hammer and screwdriver: built into Python, universal, and reliable, but it does not manage Python versions, lock files, or project scaffolding on its own.
- **`uv`** (written in Rust by Astral) is like a **high-speed electric multi-tool**: 10–100x faster than `pip`, manages Python versions, virtualenvs, `uv.lock` lock files, workspaces, builds, and publishing in one single binary.
- **Poetry** is an early pioneer that popularized `pyproject.toml` + `poetry.lock` + publishing, though it historically used custom `[tool.poetry]` metadata before adopting PEP 621.
- **PDM** pioneered PEP 621 (`[project]`) and lock files, staying close to Python standards (it also experimented with PEP 582, which was later rejected in favor of standard `.venv`).
- **Hatch** (the PyPA-backed manager) shines at managing multiple test environments/matrices and uses `hatchling` as a clean build backend.

| Tool | Speed | Lock File | Standards (`[project]`) | Best For |
| :--- | :--- | :--- | :--- | :--- |
| **`pip` + `pip-tools`** | Moderate | `requirements.txt` (via `pip-compile`) | Reads `pyproject.toml` | Legacy repos, minimal environments |
| **`uv`** | Blazing fast (Rust) | `uv.lock` (universal, cross-platform) | Full PEP 621 / 735 | **Default choice** for new apps, libraries & monorepos |
| **Poetry** | Moderate | `poetry.lock` | Supported (Poetry 2.0+) | Existing Poetry teams & legacy workflows |
| **PDM** | Fast | `pdm.lock` | Full PEP 621 / 735 | Pure-Python standards-first workflows |
| **Hatch** | Fast | Optional (via plugins) | Full PEP 621 | Library authors needing multi-Python test matrices |

---

### 3.2 `pyproject.toml` in Depth

**Everyday Analogy: The Passport + Blueprint of Your Project**
Before `pyproject.toml` (PEP 518 & PEP 621), Python projects scattered metadata across `setup.py`, `setup.cfg`, `MANIFEST.in`, `requirements.txt`, `.flake8`, and `pytest.ini`. **`pyproject.toml`** unifies all of them into one readable TOML file:

```toml
[build-system]
requires = ["hatchling>=1.25"]
build-backend = "hatchling.build"

[project]
name = "acme-billing"
version = "0.4.0"
description = "Invoice and tax engine for Acme Corp"
readme = "README.md"
requires-python = ">=3.12"
license = "MIT"
authors = [{ name = "Ada Lovelace", email = "ada@example.com" }]
dependencies = [
    "httpx>=0.27,<1.0",
    "pydantic>=2.9,<3.0",
]

[project.optional-dependencies]
postgres = ["psycopg[binary]>=3.2"]

[project.scripts]
acme-bill = "acme_billing.cli:main"

[dependency-groups]
dev = [
    "pytest>=8.3",
    "ruff>=0.8",
    "mypy>=1.13",
]

[tool.pytest.ini_options]
testpaths = ["tests"]

[tool.ruff]
line-length = 100
```

Three core sections to recognize:
1. **`[build-system]` (PEP 517/518):** Tells tools *which* builder turns your code into a package (e.g., `hatchling`, `uv_build`, `setuptools`, `flit_core`).
2. **`[project]` (PEP 621):** Standard metadata—name, version, Python version floor, runtime `dependencies`, optional extras, and CLI scripts.
3. **`[tool.<name>]`:** Tool-specific settings (`[tool.ruff]`, `[tool.mypy]`, `[tool.pytest.ini_options]`, `[tool.uv]`).

---

### 3.3 Lock Files and Reproducible Installs (`uv sync --frozen`, `pip-compile`)

**Everyday Analogy: A Grocery List vs. A Timestamped Receipt**
- `pyproject.toml` says: *"I need `httpx>=0.27,<1.0`."* That is a **grocery list**—today it buys `0.27.2`, next month it might buy `0.28.1` (and silently pull a new sub-dependency `anyio 4.7`).
- A **lock file** (`uv.lock`, `poetry.lock`, or compiled `requirements.txt`) is the **exact itemized receipt**: *"Install `httpx==0.27.2` with SHA-256 hash `abc123...`, `anyio==4.6.2` with hash `def456...`."*

**Key commands:**
- **`uv lock` / `uv sync`:** Resolves `pyproject.toml`, writes `uv.lock`, and installs into `.venv`.
- **`uv sync --frozen` (CI & Docker):** Refuses to update `uv.lock`! If `pyproject.toml` and `uv.lock` disagree, it fails loudly instead of silently installing unreviewed versions.
- **`pip-compile` (from `pip-tools`):** For `pip`-only teams, compiles `pyproject.toml` or `requirements.in` into a pinned `requirements.txt` with hashes (`--generate-hashes`), installed via `pip install --require-hashes -r requirements.txt`.

Always **commit your lock file** to Git for applications/services. (For reusable libraries, you typically do *not* force lock files onto downstream users, though committing `uv.lock` for your own CI is great practice.)

---

### 3.4 Version Specifiers (PEP 440), Semantic Versioning vs. Calendar Versioning

**Everyday Analogy: Clothing Sizes vs. Release Dates**
When you specify dependencies, Python uses **PEP 440** version specifiers:

| Specifier | Meaning | Example |
| :--- | :--- | :--- |
| `==1.4.2` | Exact match | Only `1.4.2` |
| `>=1.4,<2.0` | Lower bound + upper bound | `1.4.0` through `1.99.x`, never `2.0.0` |
| `~=1.4.2` | Compatible release | Same as `>=1.4.2, ==1.4.*` (allows `1.4.3`, not `1.5.0`) |
| `~=1.4` | Compatible minor | Same as `>=1.4, ==1.*` (allows `1.9`, not `2.0`) |
| `!=1.4.5` | Exclude a buggy release | Any matching version except `1.4.5` |

Two major versioning philosophies:
- **Semantic Versioning (SemVer — `MAJOR.MINOR.PATCH`, e.g., `2.4.1`):**
  - `MAJOR`: Breaking API changes (`2.0.0` → `3.0.0`).
  - `MINOR`: New backwards-compatible features (`2.4.0` → `2.5.0`).
  - `PATCH`: Backwards-compatible bug fixes (`2.4.1` → `2.4.2`).
  - Best for **libraries and public APIs** where callers need to know if an upgrade might break their code.
- **Calendar Versioning (CalVer — `YYYY.MM.DD` or `YY.MM`, e.g., `2026.12.1` or `24.10`):**
  - Tells users *when* a release shipped (used by Ubuntu, `pip`, `certifi`, `tzdata`).
  - Best for **time-based apps, datasets, or rolling tools** where "breaking vs. feature" matters less than freshness.

---

### 3.5 Optional Dependencies and Dependency Groups

**Everyday Analogy: Car Base Model vs. Tow Package vs. Mechanic's Diagnostic Tools**
1. **Core `dependencies`:** The engine and wheels—every user needs them.
2. **Optional dependencies (`[project.optional-dependencies]`):** The **tow hitch** or **roof rack**—published to PyPI so end users can opt in via `pip install acme-billing[postgres]` or `uv add "acme-billing[postgres,redis]"`.
3. **Dependency groups (`[dependency-groups]`, PEP 735):** The **mechanic's lift and torque wrench**—tools like `pytest`, `ruff`, `mypy`, and `docs` builders that developers need in the repo, **not** published as runtime extras on PyPI!

Use `[project.optional-dependencies]` for **user-facing optional features**, and `[dependency-groups]` for **internal dev/test/lint/docs tools**.

---

### 3.6 Workspaces (`uv` Workspaces) and Monorepos

**Everyday Analogy: One Campus with Multiple Specialized Buildings**
Instead of putting `acme-core`, `acme-api`, and `acme-worker` in three separate Git repositories (where changing a shared schema requires 3 PRs and 3 releases), a **monorepo** keeps them in one repo.

**`uv` workspaces** let multiple packages share **one single `uv.lock`** and **one `.venv`**, so editing `acme-core` is immediately visible to `acme-api` in editable mode:

```toml
# Root pyproject.toml
[tool.uv.workspace]
members = ["packages/*"]
```

```text
acme-monorepo/
├── pyproject.toml          # Defines [tool.uv.workspace]
├── uv.lock                 # Single shared lock file for the whole repo
└── packages/
    ├── acme-core/
    │   └── pyproject.toml
    └── acme-api/
        └── pyproject.toml  # Depends on "acme-core"
```

---

### 3.7 Dependency Conflicts and Resolvers

**Everyday Analogy: Scheduling a Dinner Party with Dietary Restrictions**
Alice will only eat if Bob brings salad (`>=2.0`), while Charlie is allergic to anything Bob makes after version `1.9` (`<2.0`). No single menu satisfies everyone—that is a **dependency conflict**.

> **Deep Dive (Optional / Skim for Now):** Modern resolvers (`pip`'s backtracking resolver and `uv`'s **PubGrub** resolver) treat dependency resolution as a constraint-satisfaction problem (SAT/CDCL-style — *boolean logic solver*). Instead of blindly downloading every version of every package, PubGrub tracks *incompatibilities* ("`libA 2.0` requires `pydantic >=2.9`, which conflicts with `libB 1.0` requiring `pydantic <2.0`") and backtracks smartly, producing human-readable conflict trees instead of hanging for 10 minutes.

When you hit a conflict:
1. Check if one package is outdated and has a newer compatible release.
2. Avoid overly tight upper bounds (`==`) in libraries—leave exact pins to lock files.

---

### 3.8 `pip-audit`, Vulnerability Scanning, Dependabot, and Renovate

**Everyday Analogy: Food Recall Alerts for Your Pantry**
Even if your recipe worked yesterday, a security researcher might discover a critical vulnerability (CVE — *Common Vulnerabilities and Exposures*) in `urllib3` or `cryptography` tomorrow.

- **`pip-audit`:** Scans your installed environment or lock file against the PyPA Advisory Database (OSV — *Open Source Vulnerabilities*) and flags known CVEs (`uvx pip-audit` or `pip-audit -r requirements.txt`).
- **Dependabot (GitHub built-in) & Renovate:** Automated bots that watch your `pyproject.toml` and `uv.lock` and open pull requests whenever a dependency has a security patch or new release.
- Running `pip-audit` in CI ensures a vulnerable package never ships silently to production.

---

### 3.9 Build Backends: Wheels vs. Sdists

**Everyday Analogy: Ready-to-Eat Frozen Pizza vs. Raw Flour, Yeast, and Tomatoes**
When you publish a Python package, `uv build` produces two files in `dist/`:
1. **Source Distribution (sdist — `.tar.gz`):** Raw source code (`src/`, `pyproject.toml`, `README.md`). If the package contains C/Rust extensions, the user's machine must have a compiler to build it from scratch!
2. **Wheel (`.whl` — PEP 427):** A pre-built ZIP archive ready to unpack directly into `site-packages` in milliseconds—no `setup.py` execution, no compiler needed.
   - Pure-Python wheel: `acme_billing-0.4.0-py3-none-any.whl` (works on any OS/Python 3).
   - Platform wheel: `pydantic_core-2.27.0-cp313-cp313-manylinux_2_17_x86_64.whl` (compiled for CPython 3.13 on Linux x86_64).

**Build backends** (`hatchling`, `uv_build`, `flit_core`, `setuptools`, `maturin` for Rust) read `[build-system]` and `[project]` to produce these `.whl` and `.tar.gz` files.

---

### 3.10 Building and Publishing (`uv build`, `twine`, PyPI Trusted Publishing)

```mermaid
flowchart LR
    Src["Source + pyproject.toml"] -->|"uv build"| Dist["dist/ (.whl and .tar.gz)"]
    Dist -->|"twine check"| Check["Verify Metadata & README"]
    Check -->|"GitHub Actions OIDC"| PyPI["PyPI Trusted Publishing"]
    Check -->|"uv publish / twine upload"| TestPyPI["TestPyPI or Private Index"]
```

- **Local build & check:**
  - `uv build` creates both `.whl` and `.tar.gz` in `dist/`.
  - `uvx twine check dist/*` validates README rendering and metadata before uploading.
  - `uv publish` (or `twine upload dist/*`) uploads artifacts.

> **Deep Dive (Optional / Skim for Now):** **PyPI Trusted Publishing (OIDC — *OpenID Connect*)** eliminates long-lived API tokens (`PYPI_API_TOKEN`) from GitHub Secrets. Instead, you register your GitHub repository + workflow filename on PyPI. When GitHub Actions runs a release workflow, GitHub mints a short-lived **OIDC identity token** that PyPI verifies cryptographically—zero static secrets to leak or rotate!

---

### 3.11 Private Package Indexes

**Everyday Analogy: A Company Intranet Store vs. The Public App Store**
Companies do not publish internal proprietary libraries (`acme-auth-internal`) to public PyPI. Instead, they host a **private package index** (AWS CodeArtifact, Google Artifact Registry, JFrog Artifactory, Sonatype Nexus, or `devpi`).

**Security warning — Dependency Confusion:**
Never blindly combine `--extra-index-url` with public PyPI for private package names! If `pip` checks both indexes and sees `acme-auth-internal 99.0.0` uploaded by an attacker on public PyPI, `pip` may install the malicious public version. In `uv`, use explicit `[[tool.uv.index]]` with `explicit = true` and `[tool.uv.sources]` to pin private packages strictly to your private index.

---

### 3.12 Namespace Packages

**Everyday Analogy: One Brand Umbrella, Multiple Separate Boxes**
Companies like Google (`google-cloud-storage`, `google-cloud-pubsub`) or OpenTelemetry (`opentelemetry-api`, `opentelemetry-sdk`) ship **independent packages** that all import under one shared prefix:

```python
from google.cloud import storage
from google.cloud import pubsub_v1
```

In modern Python (PEP 420), **implicit namespace packages** work automatically when a parent directory (like `src/google/`) **intentionally omits `__init__.py`**. Python merges every installed `google/` folder across `site-packages` into a single virtual namespace!

---

### 3.13 Versioning and Changelogs

**Everyday Analogy: Release Notes on a Software Update**
Bumping a version number without explaining *what changed* leaves teammates guessing whether upgrading is safe.
- Maintain a **`CHANGELOG.md`** (following [Keep a Changelog](https://keepachangelog.com/): `Added`, `Changed`, `Deprecated`, `Removed`, `Fixed`, `Security`).
- Combine **Conventional Commits** (`feat:`, `fix:`, `feat!:`) with tools like `release-please` or `python-semantic-release` to bump versions, update `CHANGELOG.md`, and tag Git releases automatically.

---

### 3.14 Entry Points and Plugins

**Everyday Analogy: Power Strip Outlets & Plug-and-Play Extensions**
How does `pytest` automatically discover `pytest-cov` or `pytest-asyncio` the moment you `pip install` them—without you editing `pytest`'s source code? **Entry points!**

In `pyproject.toml`, a package can advertise two kinds of entry points:
1. **Console scripts (`[project.scripts]`):** Creates an executable command in `.venv/bin/` pointing to `module:function`.
2. **Plugin entry points (`[project.entry-points."group.name"]`):** Registers a class or function under a named group that a host app discovers at runtime using `importlib.metadata.entry_points()`.

---

## 4. How It Works Under the Hood

1. **PEP 517 Isolated Builds:** When you run `uv build` or `python -m build`, the tool creates a temporary clean virtual environment, installs **only** the `[build-system].requires` backend (e.g., `hatchling`), and asks it to produce `.whl` and `.tar.gz`. This guarantees your local messy environment does not leak into the build.
2. **How `.whl` Installs Work:** A `.whl` is a standard ZIP archive containing your code plus a `<pkg>-<ver>.dist-info/` folder (`METADATA`, `WHEEL`, `RECORD`, `entry_points.txt`). Installing a wheel is literally unzipping files into `site-packages/` and generating tiny wrapper scripts in `.venv/bin/` for `[project.scripts]`.
3. **How `importlib.metadata` Discovers Plugins:** When Python starts, `importlib.metadata.entry_points(group="...")` scans every `*.dist-info/entry_points.txt` file in `site-packages`—no importing of plugins occurs until you call `.load()`!

---

## 5. Step-by-Step Code Examples

### Example 1: Reading Package Metadata & Entry Points at Runtime

You can inspect installed packages, versions, and plugins from Python's standard library (`importlib.metadata`)—no third-party tools needed:

```python
from importlib import metadata


def inspect_installed_distribution(dist_name: str) -> None:
    try:
        version = metadata.version(dist_name)
    except metadata.PackageNotFoundError:
        print(f"Distribution '{dist_name}' is not installed.")
        return

    meta = metadata.metadata(dist_name)
    print(f"Name: {meta['Name']}")
    print(f"Version: {version}")
    print(f"Summary: {meta.get('Summary', 'N/A')}")


def list_entry_points(group: str) -> list[str]:
    eps = metadata.entry_points(group=group)
    return [f"{ep.name} -> {ep.value}" for ep in eps]


inspect_installed_distribution("pip")
console_scripts = list_entry_points("console_scripts")
print(f"Found {len(console_scripts)} console scripts; first 3:", console_scripts[:3])
```

### Example 2: Designing a Mini Plugin Registry Using Entry Points

Here is how a real CLI or framework loads third-party plugins cleanly via `importlib.metadata`:

```python
from importlib import metadata
from typing import Protocol


class ExporterPlugin(Protocol):
    def export(self, data: dict[str, object]) -> str: ...


def load_exporter_plugins(group: str = "acme.exporters") -> dict[str, ExporterPlugin]:
    """Discover and load all registered exporter plugins from installed packages."""
    plugins: dict[str, ExporterPlugin] = {}
    for ep in metadata.entry_points(group=group):
        plugin_cls = ep.load()
        plugins[ep.name] = plugin_cls()
    return plugins


# In a plugin package's pyproject.toml, the author would write:
# [project.entry-points."acme.exporters"]
# csv = "acme_csv_plugin.exporter:CsvExporter"
discovered = load_exporter_plugins()
print("Discovered exporter plugins:", list(discovered.keys()))
```

### Example 3: Validating PEP 440 Version Strings Safely

If you build tooling or check library compatibility in Python, `packaging.version` (or simple tuple checks for demos) handles PEP 440 rules accurately. Here is a pure-stdlib check for `requires-python` compatibility:

```python
import sys


def check_min_python(major: int, minor: int) -> None:
    current = (sys.version_info.major, sys.version_info.minor)
    required = (major, minor)
    if current < required:
        raise RuntimeError(
            f"Python {major}.{minor}+ is required, but found {current[0]}.{current[1]}."
        )
    print(f"Python version OK: {current[0]}.{current[1]} >= {major}.{minor}")


check_min_python(3, 10)
```

---

## 6. Common Beginner Mistakes

1. **Using `pip freeze > requirements.txt` for everything:**
   `pip freeze` dumps **all** transitive and dev dependencies (`pytest`, `ruff`, `iniconfig`) into one flat list without separating direct dependencies from sub-dependencies. Use `pyproject.toml` + `uv.lock` (or `pip-compile`).
2. **Pinning exact `==` versions in a reusable library's `pyproject.toml`:**
   If your library sets `pydantic==2.9.1`, anyone whose app needs `pydantic==2.9.2` hits an immediate dependency conflict. Use compatible ranges (`>=2.9,<3.0`) in libraries, and pin exact versions in lock files.
3. **Forgetting `--frozen` in Docker / CI:**
   Running `uv sync` without `--frozen` in CI can silently resolve newer versions if `uv.lock` wasn't kept in sync, breaking reproducibility.
4. **Publishing dev tools inside `[project.dependencies]`:**
   Never put `pytest` or `ruff` in `[project.dependencies]`. Put them in `[dependency-groups]` (`dev`) so downstream users do not download your linter in production.
5. **Using `--extra-index-url` for private packages without scoping:**
   This exposes your builds to **dependency confusion** attacks from public PyPI. Use explicit index pinning (`[tool.uv.sources]`) or a single private proxy index.
6. **Uploading to PyPI with long-lived personal tokens in CI:**
   Prefer **PyPI Trusted Publishing (OIDC)** in GitHub Actions so no API token ever sits in repository secrets.

---

## 7. Real-World Usage

In a production Python team using `uv` and GitHub Actions:
- **Local development:** Engineers run `uv sync` to get the exact Python version and locked `.venv`, and `uv add httpx` / `uv add --group dev pytest` to update both `pyproject.toml` and `uv.lock`.
- **Pull Request CI:** Runs `uv sync --frozen`, `ruff check`, `mypy`, `pytest`, and `uvx pip-audit` to block broken or vulnerable dependencies before merge.
- **Release CI:** On a Git tag (`v1.2.0`), GitHub Actions runs `uv build`, verifies with `twine check dist/*`, and publishes directly to PyPI via **OIDC Trusted Publishing**—or to AWS CodeArtifact/GCP Artifact Registry for internal company packages.

---

## 8. Quick Cheat Sheet

| Task / Concept | Command / Config | Purpose |
| :--- | :--- | :--- |
| **Init & sync project** | `uv init`, `uv sync` | Create `pyproject.toml` + `.venv` + `uv.lock` |
| **Reproducible CI install** | `uv sync --frozen` | Install exact locked versions; fail if out of sync |
| **Legacy lock workflow** | `pip-compile pyproject.toml` | Generate pinned `requirements.txt` |
| **Add dev tool (PEP 735)** | `uv add --group dev pytest` | Saved in `[dependency-groups]`, not published |
| **Add optional extra** | `[project.optional-dependencies]` | Installed via `pkg[extra]` |
| **Workspace monorepo** | `[tool.uv.workspace]` | Share one `uv.lock` across `packages/*` |
| **Vulnerability scan** | `uvx pip-audit` | Check installed/locked packages for CVEs (*Common Vulnerabilities and Exposures*) |
| **Build `.whl` & `.tar.gz`** | `uv build` | Create wheel + sdist in `dist/` |
| **Check & publish** | `twine check dist/*`, `uv publish` | Validate metadata and upload to PyPI |
| **CLI & plugin hooks** | `[project.scripts]`, `[project.entry-points]` | Expose commands & extensible plugin groups |

---

## 9. Practice Exercises

1. **Read & Diagnose a `pyproject.toml`:** Spot 3 mistakes in this snippet:

```toml
[project]
name = "fast-mailer"
version = "1.0.0"
dependencies = [
    "httpx==0.27.2",
    "pytest>=8.3",
    "ruff>=0.8",
]
```

2. **Choose the Right Versioning & Specifier:**
   - You maintain a public SDK `acme-sdk` and add a new optional parameter `timeout` without breaking existing callers. Should you bump `1.2.0` → `1.2.1`, `1.3.0`, or `2.0.0`?
   - Write a PEP 440 specifier for `pydantic` that allows `2.9.0` and all `2.x` updates, but blocks `3.0.0`.
3. **Inspect Your Own Environment:** Run the `importlib.metadata` script from Section 5 in your terminal and list 5 `console_scripts` currently installed in your `.venv`.

---

## 10. Mastery Checkpoint

Before moving on to Chapter 3, make sure you can answer **yes** to every item:

- [ ] Can I compare **`pip`**, **`uv`**, **Poetry**, **PDM**, and **Hatch** and explain why `uv` is a strong default?
- [ ] Do I understand the three main sections of **`pyproject.toml`** (`[build-system]`, `[project]`, `[tool.*]`)?
- [ ] Can I explain why **lock files** (`uv.lock`, `uv sync --frozen`, `pip-compile`) guarantee reproducible builds?
- [ ] Do I know **PEP 440** specifiers and when to use **SemVer** vs. **CalVer**?
- [ ] Can I distinguish **`[project.optional-dependencies]`** from **`[dependency-groups]`**?
- [ ] Do I know how **`uv` workspaces**, **dependency resolvers**, and **private indexes** work?
- [ ] Can I explain **wheels (`.whl`) vs. sdists (`.tar.gz`)**, **`uv build`**, **`twine`**, and **PyPI Trusted Publishing**?
- [ ] Do I know how **`pip-audit`**, **Dependabot/Renovate**, **namespace packages (PEP 420)**, and **entry points** work?

---

> **Next:** [Chapter 3: Configuration and Environment Variables →](./ch03-configuration-and-environment-variables.md)
