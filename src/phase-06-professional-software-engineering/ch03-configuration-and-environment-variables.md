# Chapter 3: Configuration and Environment Variables

> **Navigation:** [← Chapter 2: Dependency Management and Packaging](./ch02-dependency-management-and-packaging.md) | [Phase 6 Home](./README.md) | [Chapter 4: Logging and Debugging →](./ch04-logging-and-debugging.md)

---

## 1. Introduction

Imagine writing a backend service where the database password, the server port, and the "debug mode" toggle are typed directly into your Python source code. What happens when you deploy that code from your laptop to a staging server, and then to production? You would have to edit your Python files for every single environment—and worse, anyone who reads your Git repository would immediately see your production database password!

**Configuration** is everything that is likely to vary between environments (your laptop, CI, staging, production) without changing the application's logic.

By the end of this chapter, you will understand how to:
- Choose between **configuration files** (**TOML**, **YAML**, **JSON**, **INI**) and read/write TOML with **`tomllib`** and **`tomli_w`**.
- Read **environment variables** safely using **`os.environ`** and **`os.getenv`**.
- Use **`.env` files** and **`python-dotenv`** for local development without committing secrets.
- Validate and type-check configuration at startup with **`pydantic-settings`**.
- Apply **The Twelve-Factor App** principles to separate **development vs. production configuration**.
- Design **configuration precedence layering** (defaults → file → environment → CLI).
- Manage **secrets**, **secret managers**, **secret scanning**, and **secure configuration practices**.
- Roll out features safely with **feature flags**.

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **Python dictionaries, dataclasses, and `pathlib.Path`** (Phases 1–2).
- **Type hints and Pydantic `BaseModel`** (Phase 5, Chapter 7).
- **Basic Git concepts** (`.gitignore`, commits) and **virtual environments** (`uv` / `pip`).

---

## 3. Simple Point-by-Point Explanations

### 3.1 Configuration Precedence Layering (The "Layered Clothing" Analogy)

Think about getting dressed on a cold morning:
1. **Base layer (Defaults):** You always start with a T-shirt—sensible built-in defaults in your code (e.g., `port = 8000`, `timeout = 30`).
2. **Sweater (Config file):** If it's chilly, you put on a sweater—a `config.toml` or `pyproject.toml` file overrides some defaults for your project.
3. **Windbreaker (Environment variables / `.env`):** If it's windy outside, you add a windbreaker—environment variables override both defaults and config files for a specific machine (like staging vs. production).
4. **Heavy coat (CLI flags):** If you step into a snowstorm for one quick errand, you throw on a heavy coat—a CLI flag like `--port 9000` overrides everything else for that single run.

The outer layer always wins! In software engineering, this is called **configuration precedence layering**:

```mermaid
flowchart LR
    A["1. Code Defaults (Lowest Priority)"] --> B["2. Config File (TOML / YAML)"]
    B --> C["3. Environment Variables (.env / OS)"]
    C --> D["4. CLI Arguments (Highest Priority)"]
```

---

### 3.2 Configuration Files (TOML, YAML, JSON, INI)

When you have structured, non-secret settings (like feature defaults, retry counts, or allowed file extensions), a **configuration file** keeps them tidy and readable. Here is how the four common formats compare in Python:

| Format | Readability | Comments? | Data Types | Python Stdlib Support | Best Used For |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **TOML** | Very high | Yes (`#`) | Strings, ints, floats, bools, dates, arrays, tables | `tomllib` (read-only, 3.11+) | Modern Python config (`pyproject.toml`, app settings) |
| **YAML** | High (watch indentation!) | Yes (`#`) | Rich types (beware `on`/`off` -> bool gotchas) | None (use `PyYAML`) | Kubernetes, Docker Compose, GitHub Actions |
| **JSON** | Medium | **No** | Strings, numbers, bools, null, arrays, objects | `json` | Machine-generated config, API payloads, VS Code |
| **INI** | Medium | Yes (`#` / `;`) | **Strings only** (must parse ints/bools yourself) | `configparser` | Legacy Python tools (`setup.cfg`, `alembic.ini`) |

**Rule of thumb for Python 3.13/3.14:** Prefer **TOML** for human-edited Python configuration files because it is unambiguous, supports comments, and is built into Python's standard library.

---

### 3.3 `tomllib` and TOML Writing (`tomli_w`)

Since Python 3.11, **`tomllib`** is part of the standard library for **reading** TOML files. Note two important rules:
1. `tomllib.load(f)` requires the file to be opened in **binary mode (`"rb"`)** so `tomllib` can enforce UTF-8 decoding itself.
2. `tomllib` is **read-only**—the standard library intentionally excludes a TOML writer because formatting preferences (comments, key order, inline tables) vary. To **write** TOML programmatically, install the lightweight **`tomli-w`** package (`import tomli_w`).

```python
import tomllib
from pathlib import Path

# Reading from a TOML string
toml_text = """
[server]
host = "127.0.0.1"
port = 8000
workers = 4

[features]
enable_cache = true
"""
config = tomllib.loads(toml_text)
print(config["server"]["port"])  # 8000
```

When reading from disk, always open with `"rb"`:

```python
import tomllib
from pathlib import Path


def load_toml_config(path: Path) -> dict[str, object]:
    with path.open("rb") as f:
        return tomllib.load(f)
```

And if your tool needs to generate a TOML file, use `tomli_w.dump` (also in binary mode `"wb"`):

```python
from pathlib import Path
import tomli_w


def save_toml_config(path: Path, data: dict[str, object]) -> None:
    with path.open("wb") as f:
        tomli_w.dump(data, f)
```

---

### 3.4 Environment Variables (`os.environ`)

Think of **environment variables** as sticky notes stuck to the outside of the operating system process before Python even starts. Every running program can read them, and they are completely separate from your source code.

In Python, `os.environ` is a mapping (similar to a `dict`) of **`str` keys to `str` values**:
- **`os.environ["DATABASE_URL"]`**: Raises `KeyError` if missing. Use this for **required** variables when you want the app to crash loudly at startup rather than limp along broken.
- **`os.getenv("LOG_LEVEL", "INFO")`** (or `os.environ.get(...)`): Returns `"INFO"` if `LOG_LEVEL` is not set. Use this for **optional** variables with safe defaults.

**Crucial detail:** Every environment variable is a **string**! If you set `PORT=8000` or `DEBUG=false` in the shell:
- `os.getenv("PORT")` returns `"8000"` (a `str`, not an `int`).
- `bool(os.getenv("DEBUG"))` for `"false"` is **`True`** because `"false"` is a non-empty string! Always parse booleans and integers explicitly (or let `pydantic-settings` do it for you).

```python
import os

# Required variable — fail fast if missing
api_key = os.environ["API_KEY"]

# Optional variable with explicit type conversion
port = int(os.getenv("PORT", "8000"))
debug = os.getenv("DEBUG", "false").lower() in {"1", "true", "yes"}
```

---

### 3.5 `.env` Files and `python-dotenv`

Typing `export DATABASE_URL=...` in your terminal every morning gets old fast. A **`.env` file** is a simple local text file (`KEY=VALUE` per line) that stores your development environment variables in one place.

The **`python-dotenv`** library reads `.env` and loads those variables into `os.environ`:

```python
from dotenv import load_dotenv
import os

# Reads .env in the current directory (or parent directories)
# By default, override=False: real OS env vars still win!
load_dotenv()

db_url = os.getenv("DATABASE_URL")
```

**Two golden rules for `.env` files:**
1. **Never commit `.env` to Git!** Add `.env` (and `.env.*`) to `.gitignore` on day one.
2. **Do commit `.env.example`** with dummy placeholders (e.g., `DATABASE_URL=postgresql://user:pass@localhost:5432/mydb`) so teammates know which variables are required.

---

### 3.6 `pydantic-settings` and Validation

Reading raw `os.getenv()` calls scattered across 15 files is fragile: if someone misspells `DATABSE_URL`, your app might only crash 20 minutes later when a user hits a specific endpoint.

**`pydantic-settings`** (built on Pydantic v2) solves this by defining **one typed `BaseSettings` class** that:
1. Automatically reads environment variables (case-insensitively by default).
2. Automatically loads `.env` files if configured via `SettingsConfigDict`.
3. **Validates and converts types** (`int`, `bool`, `SecretStr`, `AnyUrl`, `list[str]`) **at startup**, failing immediately with a clear error message if anything is missing or invalid.

```python
from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "orders-api"
    environment: str = Field(default="development")
    port: int = Field(default=8000, ge=1, le=65535)
    debug: bool = False
    database_url: SecretStr
    allowed_origins: list[str] = ["http://localhost:3000"]
```

Notice **`SecretStr`**: if you accidentally `print(settings)` or log `settings.model_dump()`, Pydantic masks `database_url` as `SecretStr('**********')` instead of leaking your password into logs! To read the real value when connecting to the database, you explicitly call `settings.database_url.get_secret_value()`.

---

### 3.7 The Twelve-Factor App

**The Twelve-Factor App** is a classic, widely adopted methodology for building modern, cloud-ready web applications. Its **Factor III ("Config")** states:

> **Store config in the environment.**

A simple litmus test from the Twelve-Factor App: *Could your codebase be made open-source right this second without compromising any credentials?* If the answer is "no," you still have secrets or environment-specific config hardcoded in your repository.

Key Twelve-Factor takeaways:
- **Strict separation of config from code:** The exact same code artifact (Docker image / wheel) should run in dev, staging, and production—only the environment variables change.
- **Avoid grouping config by named environments** like `if env == "prod": ... elif env == "staging": ...` scattered in code. Instead, configure individual capabilities (`LOG_LEVEL`, `DATABASE_URL`, `CACHE_ENABLED`) independently.

---

### 3.8 Development vs. Production Configuration

While your *code* shouldn't branch on `if env == "prod"` everywhere, the **values** you supply in development vs. production are very different:

| Setting | Development (Laptop) | Production (Cloud) |
| :--- | :--- | :--- |
| **`DEBUG` / Reload** | `True` (helpful tracebacks, auto-reload) | **`False`** (never expose stack traces to users!) |
| **`LOG_LEVEL`** | `DEBUG` (human-readable console format) | `INFO` or `WARNING` (structured JSON) |
| **`DATABASE_URL`** | Local SQLite or Docker Postgres | Managed cloud Postgres with TLS (*encrypted transport*, `sslmode=require`) |
| **Secrets source** | Local `.env` file | Cloud Secret Manager / injected runtime env vars |
| **CORS** (*which browser origins can call your API*) / **Allowed Hosts** | `localhost:3000` | Exact production domain (`https://app.example.com`) |

---

### 3.9 Secrets, Secret Managers, and Secret Scanning

A **secret** is any credential that grants access: database passwords, API keys, JWT (*JSON Web Token*) signing keys, TLS (*encrypted transport*) private keys, or OAuth client secrets.

#### Never Commit Secrets + Secret Scanning
Once a secret is pushed to Git—even if you delete it in the next commit—it lives forever in Git history. Assume any committed secret is **compromised immediately** and rotate (revoke and replace) it.

To catch mistakes *before* they reach your remote repository:
- **`.gitignore`:** Ignore `.env`, `*.pem`, `*.key`, `secrets.*`.
- **Local secret scanners:** Run **`gitleaks`**, **`trufflehog`**, or **`detect-secrets`** as a `pre-commit` hook so Git blocks commits containing accidental API keys.
- **Platform push protection:** Enable **GitHub Secret Scanning / Push Protection**, which rejects `git push` if it detects known token formats (AWS keys, GitHub PATs, Stripe keys).

> **Deep Dive (Optional / Skim for Now): Secret Managers**
>
> Storing production secrets in plain `.env` files on a server is risky if someone gains read access to the disk or backups. Production teams use dedicated **Secret Managers**:
> - **Cloud-native:** **AWS Secrets Manager** / Parameter Store, **GCP Secret Manager**, **Azure Key Vault**.
> - **Platform-agnostic:** **HashiCorp Vault**, **Infisical**, **Doppler**, or **1Password Secrets Automation**.
>
> Secret managers encrypt secrets at rest, audit every access ("who read `DB_PASS` and when?"), support **automatic key rotation**, and inject secrets into your container or app at runtime (either as environment variables or via an API SDK call at startup).

#### Secure Configuration Practices
1. **Fail fast on missing/invalid config** at startup using `pydantic-settings`.
2. **Use `SecretStr`** so secrets are never printed in `repr()`, tracebacks, or debug dumps.
3. **Least privilege:** Give your app's database user only the permissions it needs (e.g., `SELECT/INSERT/UPDATE`, not `DROP DATABASE`).
4. **Never log config blindly:** Redact keys matching `PASSWORD`, `SECRET`, `TOKEN`, `KEY`, `DSN` (*database connection URL*).

---

### 3.10 Feature Flags

A **feature flag** (or feature toggle) is a configuration switch that lets you turn a feature on or off **without deploying new code**.

Think of a circuit breaker panel in a house: you can flip one room's power off without rewiring the whole house.

Common uses:
- **Safe rollouts / dark launches:** Deploy code to production with `ENABLE_NEW_CHECKOUT=false`, test it internally, then flip it to `true`.
- **Kill switches:** If a new third-party integration starts timing out, flip `USE_AI_SEARCH=false` to fall back to regular search instantly.
- **Gradual / percentage rollouts:** Enable a feature for 5% of users first (using tools like **LaunchDarkly**, **Unleash**, or **Flagsmith**).

For simple apps, boolean settings in `pydantic-settings` are enough:

```python
from pydantic_settings import BaseSettings


class FeatureFlags(BaseSettings):
    enable_new_dashboard: bool = False
    enable_beta_export: bool = False
```

---

## 4. How It Works Under the Hood

When a process starts on Linux/macOS/Windows, the operating system copies a block of `KEY=VALUE` strings into the process's memory—this is the **process environment**. Python reads that memory block once at startup to populate `os.environ` (an `os._Environ` mapping that also syncs updates back to the C-level `setenv`/`unsetenv` calls for child processes).

When **`pydantic-settings`** instantiates `Settings()`:
1. It checks **init keyword arguments** passed directly in Python (e.g., `Settings(port=9000)`—useful in tests!).
2. It checks **OS environment variables** (`os.environ`).
3. It checks **`.env` files** (without overwriting OS env vars).
4. It checks **secrets directories** (like Docker/Kubernetes mounted `/run/secrets/`).
5. It falls back to **default values** on the class fields.

Because Pydantic validates every field through its Rust-powered `pydantic-core` validator, type mismatches (like `PORT=abc`) raise a `ValidationError` before your web server ever binds to a port.

---

## 5. Step-by-Step Code Examples

### Example 1: Layered Configuration (Defaults → TOML File → Env Vars → CLI)

This complete pattern shows how a real CLI or backend service layers `tomllib`, `pydantic-settings`, and `argparse` so that CLI > Env > TOML > Defaults:

```python
import argparse
import os
import tomllib
from pathlib import Path
from dotenv import dotenv_values
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class AppSettings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="MYAPP_",
        env_file=".env",
        extra="ignore",
    )

    host: str = "127.0.0.1"
    port: int = Field(default=8000, ge=1, le=65535)
    log_level: str = "INFO"


def load_settings(config_path: Path | None, cli_port: int | None) -> AppSettings:
    # 1. Start with TOML file values (if provided and exists)
    file_values: dict[str, object] = {}
    if config_path is not None and config_path.exists():
        with config_path.open("rb") as f:
            raw = tomllib.load(f)
            file_values = raw.get("server", {})

    # 2. Let os.environ and .env override TOML: only pass TOML values not set in either
    env_keys = {k.upper() for k in os.environ} | {
        k.upper() for k in dotenv_values(".env")
    }
    merged: dict[str, object] = {
        k: v
        for k, v in file_values.items()
        if f"MYAPP_{k.upper()}" not in env_keys
    }

    # 3. CLI flag has highest priority
    if cli_port is not None:
        merged["port"] = cli_port

    return AppSettings(**merged)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--config", type=Path, default=Path("config.toml"))
    parser.add_argument("--port", type=int, default=None)
    args = parser.parse_args()

    settings = load_settings(args.config, args.port)
    print(f"Starting on {settings.host}:{settings.port} ({settings.log_level})")
```

### Example 2: Safe `.env` + `SecretStr` + `lru_cache` Singleton

In FastAPI or backend apps, caching `get_settings()` with `@functools.lru_cache` avoids re-reading `.env` on every request, while `get_settings.cache_clear()` makes testing easy:

```python
from functools import lru_cache
from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class ServiceConfig(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    environment: str = "development"
    api_token: SecretStr
    max_retries: int = 3


@lru_cache
def get_settings() -> ServiceConfig:
    return ServiceConfig()


def connect_client() -> str:
    cfg = get_settings()
    # Explicitly unwrap SecretStr only at the point of use
    token = cfg.api_token.get_secret_value()
    return f"Connected in {cfg.environment} with token length {len(token)}"
```

---

## 6. Common Beginner Mistakes

1. **Committing `.env` to Git:** Once pushed, `git rm .env` is *not* enough—the secret remains in Git history. Always add `.env` to `.gitignore` *before* creating it, and rotate leaked keys immediately.
2. **Checking `bool(os.getenv("DEBUG"))`:** In Python, `bool("false")` is `True`! Use `pydantic-settings` or compare `.lower() in {"true", "1", "yes"}`.
3. **Opening TOML files in text mode (`"r"`):** `tomllib.load(open("config.toml"))` raises `TypeError: File must be opened in binary mode`. Always use `"rb"`.
4. **Calling `load_dotenv()` in library code:** Reusable packages should **never** call `load_dotenv()`—let the application entrypoint decide where configuration comes from.
5. **Printing the whole settings object in logs:** Plain `str` fields for passwords will leak into log files. Always wrap credentials in `SecretStr`.

---

## 7. Real-World Usage

In production Python backends (FastAPI, Django, worker queues):
- **Static project/tool settings** (ruff, pytest, mypy, package metadata) live in **`pyproject.toml`**.
- **Runtime environment settings** (`DATABASE_URL`, `REDIS_URL`, `SENTRY_DSN`, `LOG_LEVEL`) live in a single **`config.py`** module powered by **`pydantic-settings`**.
- **Local development** uses a git-ignored **`.env`** file alongside a committed **`.env.example`** template.
- **CI/CD & Production** inject environment variables directly via GitHub Actions Secrets, Kubernetes Secrets, or a cloud Secret Manager—no `.env` file exists on production servers.
- **Pre-commit + GitHub Push Protection** block accidental secret commits automatically.

---

## 8. Quick Cheat Sheet

| Task | Tool / Pattern | Example |
| :--- | :--- | :--- |
| Read TOML (3.11+) | `tomllib` (stdlib) | `with p.open("rb") as f: data = tomllib.load(f)` |
| Write TOML | `tomli_w` | `with p.open("wb") as f: tomli_w.dump(data, f)` |
| Read required env var | `os.environ[...]` | `db = os.environ["DATABASE_URL"]` |
| Read optional env var | `os.getenv(...)` | `level = os.getenv("LOG_LEVEL", "INFO")` |
| Load local `.env` | `python-dotenv` | `from dotenv import load_dotenv; load_dotenv()` |
| Typed config + validation | `pydantic-settings` | `class Settings(BaseSettings): ...` |
| Mask secret in logs/repr | `pydantic.SecretStr` | `api_key: SecretStr` + `.get_secret_value()` |
| Scan repo for secrets | `gitleaks` / `detect-secrets` | Run in `pre-commit` and CI |

---

## 9. Practice Exercises

1. **TOML Round-Trip:** Write a small script that creates a dictionary of app settings (`name`, `port`, `tags`), writes it to `app.toml` using `tomli_w`, reads it back with `tomllib`, and asserts the two dictionaries are equal.
2. **Validated Settings:** Create a `Settings(BaseSettings)` class with `port: int` (1–65535), `debug: bool = False`, and `api_key: SecretStr`. Test it by setting `PORT=not_a_number` in your shell and confirming Pydantic fails fast with a `ValidationError`.
3. **Precedence Test:** Extend Exercise 2 so `Settings` reads defaults, overrides them from a `config.toml` file, and lets environment variables (`MYAPP_PORT=9090`) override the TOML file.
4. **`.env.example` Audit:** Create a `.gitignore` that ignores `.env`, add a `.env.example` with placeholder values, and verify with `git status` that `.env` is untracked and ignored.

---

## 10. Mastery Checkpoint

Before moving on to Chapter 4, make sure you can answer **yes** to every item:

- [ ] Can I explain why **TOML** is preferred over INI/JSON for human-edited Python config, and read/write it with **`tomllib`** and **`tomli_w`**?
- [ ] Do I know the difference between `os.environ["KEY"]` and `os.getenv("KEY", default)`, and why `bool(os.getenv("DEBUG"))` is a bug?
- [ ] Can I use **`.env`** + **`python-dotenv`** safely without ever committing `.env` to Git?
- [ ] Can I build a validated configuration class with **`pydantic-settings`** and **`SecretStr`**?
- [ ] Can I explain **The Twelve-Factor App** (Factor III) and **configuration precedence layering** (defaults → file → env → CLI)?
- [ ] Do I know how **feature flags**, **secret managers**, and **secret scanning** protect production systems?

---

> **Next:** [Chapter 4: Logging and Debugging →](./ch04-logging-and-debugging.md)
