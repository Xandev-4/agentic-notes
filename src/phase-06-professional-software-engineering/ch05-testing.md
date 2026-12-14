# Chapter 5: Testing

> **Navigation:** [← Chapter 4: Logging and Debugging](./ch04-logging-and-debugging.md) | [Phase 6 Home](./README.md) | [Chapter 6: Code Quality →](./ch06-code-quality.md)

---

## 1. Introduction

Imagine buying a brand-new car from a factory that never ran a single crash test, brake check, or emissions test—they just glanced at the blueprints, bolted the doors on, and handed you the keys. You would never trust that car on the highway.

Writing software without automated tests is the exact same gamble. Manually running your app and clicking around after every edit works when a project has 50 lines of code. Once it grows to 5,000 or 50,000 lines, manual checking becomes slow, boring, and unreliable—you fix a bug in checkout and accidentally break password resets without noticing until a customer complains.

Automated tests are your **crash-test facility** and **safety net**. They run in seconds, prove your code behaves as intended, and give you the confidence to refactor or ship new features on a Friday afternoon without fear.

By the end of this chapter, you will know how to:
- Explain **why testing matters** and balance **unit, integration, and end-to-end (E2E) tests** using the **testing pyramid**.
- Use Python's built-in **`unittest`** and **`unittest.mock`**, and understand why **`pytest`** is the modern industry standard.
- Write clean tests with **`pytest` discovery, plain `assert`s, assertion introspection, fixtures (`scope`, `conftest.py`, `yield`), and `@pytest.mark.parametrize`**.
- Control test execution with **markers (`skip`, `skipif`, `xfail`)**, **test isolation (`tmp_path`)**, and **time control (`freezegun`, `time-machine`)**.
- Isolate external dependencies using **stubs, spies, `monkeypatch`, `unittest.mock`, and `pytest-mock`**.
- Measure test thoroughness with **coverage (`coverage.py`, `pytest-cov`)**, test **async code (`pytest-asyncio`, `anyio`)**, and run **matrix tests across Python versions (`tox`, `nox`)**.
- Recognize advanced techniques: **property-based testing (`Hypothesis`)**, **snapshot testing**, **mutation testing**, **`doctest`**, and eliminating **flaky tests**.

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **Functions, classes, exceptions, and modules** (Phases 1–2).
- **Virtual environments and `pyproject.toml`** (Phase 6 Chapter 2).
- **Asyncio (`async def` / `await`)** (helpful for `pytest-asyncio` and `anyio`, Phase 4).

---

## 3. Simple Point-by-Point Explanations

### 3.1 Why Testing Matters (The "Car Crash Test" Analogy)

Think of testing like **automotive safety engineering**:
- **Manual testing** is taking the car around the block yourself. It catches obvious problems ("the steering wheel is missing"), but you cannot repeat 200 edge-case maneuvers after every bolt change.
- **Automated testing** is a robotic crash-test rig: you press one button, and within seconds it verifies braking distance, airbag deployment, seatbelt tension, and fuel shutoff—identically every single time.

Automated tests pay off in four concrete ways:
1. **Catch regressions early:** A regression is a bug where something that *used* to work breaks after a change. Tests catch it in seconds on your laptop, not in production.
2. **Fearless refactoring:** You can clean up ugly code knowing that if all tests stay green, behavior didn't change.
3. **Executable documentation:** New teammates read tests to see exactly how a function is supposed to behave on normal and edge-case inputs.
4. **Better design:** Code that is hard to test (tangled globals, hidden database calls) is usually poorly structured. Writing tests nudges you toward clean, modular architecture.

---

### 3.2 Unit, Integration, and End-to-End (E2E) Testing & The Testing Pyramid

Not all tests check the same thing. Just as a car factory tests individual parts, assembled subsystems, and the whole vehicle on a track, software uses three main test levels:

1. **Unit Tests:** Test **one small piece** (a single function or class) in complete isolation. External things like databases, HTTP APIs, or the clock are replaced with fast fakes. They run in **milliseconds**.
2. **Integration Tests:** Test **how multiple pieces work together**—for example, your FastAPI route talking to a real PostgreSQL test container, or your service reading a real file from disk. They take **tens or hundreds of milliseconds**.
3. **End-to-End (E2E) Tests:** Test the **entire system from the outside**, just like a real user (e.g., spinning up the web server, clicking through a browser with Playwright, or hitting live HTTP endpoints through the full stack). They take **seconds or minutes** and are more fragile.

The **Testing Pyramid** illustrates the healthy ratio: many fast unit tests at the base, a moderate number of integration tests in the middle, and a small number of critical E2E tests at the top.

```mermaid
flowchart BT
    UNIT["Unit Tests (Many, Fast, Isolated)"] --> INT["Integration Tests (Moderate, Real Boundaries)"]
    INT --> E2E["End-to-End Tests (Few, Slow, Full System)"]
```

*(Read bottom-up: a wide base of fast **Unit Tests** supports a smaller layer of **Integration Tests**, topped by a focused tip of **E2E Tests**.)*

---

### 3.3 `unittest` Basics and `unittest.mock`

Python includes **`unittest`** in the standard library (inspired by Java's JUnit). You will see it in older codebases and stdlib-only projects:
- Tests must live inside a class inheriting from `unittest.TestCase`.
- Test methods must start with `test_`.
- You use special assertion methods like `self.assertEqual(a, b)`, `self.assertTrue(x)`, and `self.assertRaises(ValueError)`.

```python
import unittest


def add(a: int, b: int) -> int:
    return a + b


class TestMath(unittest.TestCase):
    def test_add_positive_numbers(self) -> None:
        self.assertEqual(add(2, 3), 5)

    def test_divide_by_zero_raises(self) -> None:
        with self.assertRaises(ZeroDivisionError):
            _ = 10 / 0


if __name__ == "__main__":
    unittest.main()
```

Run it with `python -m unittest`. Even when teams switch to `pytest`, they still heavily use **`unittest.mock`** (`Mock`, `MagicMock`, `patch`) from the standard library to replace external dependencies during tests.

---

### 3.4 `pytest`: Discovery, Plain Asserts, and Assertion Introspection

**`pytest`** is the undisputed standard in modern Python because it removes `unittest`'s boilerplate.

- **Automatic test discovery:** Run `pytest` in your project root. It automatically finds:
  - Files named `test_*.py` or `*_test.py`
  - Functions named `test_*`
  - Classes named `Test*` (with no `__init__`) and their `test_*` methods
- **Plain `assert` statements:** No `self.assertEqual` or `self.assertIn` to memorize—just write Python's built-in `assert`!
- **Assertion introspection:** When `assert result == expected` fails, `pytest` rewrites the assertion behind the scenes and prints the exact values of both sides (and a line-by-line diff for lists, dicts, and strings).

```python
def normalize_email(email: str) -> str:
    return email.strip().lower()


def test_normalize_email() -> None:
    assert normalize_email("  Alice@Example.COM ") == "alice@example.com"
```

---

### 3.5 Fixtures (`scope`, `conftest.py`, `yield` Fixtures)

A **fixture** is a reusable setup function that prepares data, temporary directories, or fake connections for your tests. Instead of repeating setup code in every test, you declare a function with `@pytest.fixture` and ask for it **by parameter name** in your test.

- **Scope:** Controls how often a fixture runs:
  - `scope="function"` *(default)*: Fresh instance for every single test function. Best for isolation.
  - `scope="class"` / `scope="module"`: Shared across all tests in a class or file.
  - `scope="session"`: Created once for the entire `pytest` run (ideal for expensive setup like starting a test database).
- **`conftest.py`:** Put shared fixtures in a special file named `conftest.py` (in `tests/` or any subfolder). `pytest` discovers it automatically—**never import `conftest.py` manually**.
- **`yield` fixtures (setup + teardown):** Code *before* `yield` runs before the test; code *after* `yield` runs as cleanup after the test finishes (even if the test fails!).

```python
from collections.abc import Iterator
import pytest


class FakeDatabase:
    def __init__(self) -> None:
        self.connected = True
        self.items: list[str] = []

    def close(self) -> None:
        self.connected = False


@pytest.fixture(scope="function")
def db() -> Iterator[FakeDatabase]:
    database = FakeDatabase()  # Setup
    yield database             # Test runs here
    database.close()           # Teardown (always runs)


def test_insert_item(db: FakeDatabase) -> None:
    db.items.append("book")
    assert db.items == ["book"]
```

---

### 3.6 Parametrization (`@pytest.mark.parametrize`)

Never copy-paste the same test five times just to check five different inputs. **`@pytest.mark.parametrize`** runs one test function repeatedly with a table of inputs and expected outputs—and reports each case individually if one fails.

```python
import pytest


def is_valid_port(port: int) -> bool:
    return 1 <= port <= 65535


@pytest.mark.parametrize(
    ("port", "expected"),
    [
        (80, True),
        (443, True),
        (65535, True),
        (0, False),
        (-1, False),
        (70000, False),
    ],
)
def test_is_valid_port(port: int, expected: bool) -> None:
    assert is_valid_port(port) is expected
```

---

### 3.7 Markers, Skipping, and Expected Failures (`skip`, `skipif`, `xfail`)

**Markers** attach metadata to tests so you can categorize or control them:

- **Custom markers:** Tag slow or integration tests (e.g., `@pytest.mark.slow`) and register them in `pyproject.toml` under `[tool.pytest.ini_options].markers`. Run only fast tests with `pytest -m "not slow"`.
- **`@pytest.mark.skip(reason="...")`:** Unconditionally skip a test (e.g., feature not built yet).
- **`@pytest.mark.skipif(condition, reason="...")`:** Skip only when a condition is true (e.g., `sys.platform == "win32"`).
- **`@pytest.mark.xfail(reason="...")`:** Mark a test for a **known bug** you haven't fixed yet. If it fails, `pytest` reports `XFAIL` (expected failure) instead of breaking CI; if it suddenly passes, `pytest` reports `XPASS` so you know the bug is fixed.

```python
import sys
import pytest


@pytest.mark.skip(reason="Waiting for v2 billing API")
def test_v2_invoice() -> None:
    assert False


@pytest.mark.skipif(sys.platform == "win32", reason="POSIX permissions only")
def test_unix_chmod() -> None:
    assert True


@pytest.mark.xfail(reason="Known rounding issue #42")
def test_currency_rounding() -> None:
    assert round(2.675, 2) == 2.68
```

---

### 3.8 Mocking (`monkeypatch`, `unittest.mock`, `pytest-mock`)

Unit tests should **never** charge real credit cards, send real emails, or call live external APIs. **Mocking** swaps a real dependency for a controllable fake during a test:

1. **`monkeypatch` (built into `pytest`):** Simple, safe helper for changing attributes (`monkeypatch.setattr`), environment variables (`monkeypatch.setenv`), or dictionary keys (`monkeypatch.setitem`)—automatically restored after the test!
2. **`unittest.mock` (`Mock`, `MagicMock`, `patch`):** Standard library powerhouse for creating fake objects that record how they were called (`assert_called_once_with(...)`) or return canned values (`return_value`, `side_effect`).
3. **`pytest-mock` (`mocker` fixture):** A thin, cleaner `pytest` wrapper around `unittest.mock.patch` that cleans up automatically when the test ends (no nested `with patch(...)` pyramids).

**Golden Rule of `patch`:** Patch **where the object is looked up (imported)**, *not* where it is originally defined! If `orders.py` does `from payments import charge_card`, you must patch `"orders.charge_card"`, not `"payments.charge_card"`.

---

### 3.9 Spies and Stubs

People often say "mock" for everything, but engineers distinguish three flavors of **test doubles**:
- **Stub:** A fake that returns **canned (hardcoded) answers** so your test can proceed (e.g., a fake weather client that always returns `22.5`).
- **Mock:** A fake with **pre-programmed expectations** where you assert it was called in a specific way (e.g., `email_mock.send.assert_called_once_with("a@b.com")`).
- **Spy:** Wraps a **real** object or function so it still executes its real logic, while quietly **recording** every call and argument for later assertions (`mocker.spy(obj, "method")`).

```python
from pytest_mock import MockerFixture


def test_spy_example(mocker: MockerFixture) -> None:
    class Calculator:
        def multiply(self, a: int, b: int) -> int:
            return a * b

    calc = Calculator()
    spy = mocker.spy(calc, "multiply")

    assert calc.multiply(3, 4) == 12
    spy.assert_called_once_with(3, 4)
```

---

### 3.10 Time Control (`freezegun`, `time-machine`)

Code that checks `datetime.now()` ("is this coupon expired?") is notoriously painful to test because the real clock keeps ticking.

Libraries like **`freezegun`** and **`time-machine`** freeze or warp time inside a test:
- **`freezegun`** (`@freeze_time("2026-01-15 09:00:00")`): Pure Python, easy to read, widely used.
- **`time-machine`** (`@time_machine.travel("2026-01-15 09:00:00", tick=False)`): Uses C-level hooks, making it **much faster** on large test suites.

```python
from datetime import datetime, timezone
from freezegun import freeze_time


@freeze_time("2026-01-15 12:00:00")
def test_coupon_not_expired() -> None:
    expires_at = datetime(2026, 1, 20, tzinfo=timezone.utc)
    now = datetime.now(timezone.utc)
    assert now < expires_at
```

---

### 3.11 Test Isolation and `tmp_path`

Tests must be **independent**: running `test_b` before `test_a`, or running tests in parallel with `pytest -n auto` (`pytest-xdist`), must always produce the exact same result.

Never write test files to a hardcoded path like `"/tmp/test_output.txt"` or `"./data.json"`—tests will collide or leave garbage behind. Instead, use `pytest`'s built-in **`tmp_path`** fixture, which gives each test its own unique, empty `pathlib.Path` directory and cleans up old ones automatically.

```python
from pathlib import Path


def save_report(folder: Path, text: str) -> Path:
    target = folder / "report.txt"
    target.write_text(text, encoding="utf-8")
    return target


def test_save_report(tmp_path: Path) -> None:
    out = save_report(tmp_path, "OK")
    assert out.exists()
    assert out.read_text(encoding="utf-8") == "OK"
```

---

### 3.12 Coverage (`coverage.py`, `pytest-cov`)

**Code coverage** measures which lines (and branches) of your source code were executed during a test run.
- **`coverage.py`** is the underlying engine (`coverage run -m pytest`, `coverage report`).
- **`pytest-cov`** integrates it directly into `pytest`:

```bash
pytest --cov=myapp --cov-report=term-missing --cov-branch
```

- `--cov-report=term-missing` prints the exact line numbers your tests never touched.
- `--cov-branch` checks **branch coverage** (did you test *both* the `True` and `False` paths of an `if` statement?).
- **Warning:** 100% coverage does **not** guarantee bug-free code—it only proves lines ran, not that you asserted the right behavior! Aim for high coverage on core business logic (e.g., 85–95%) rather than chasing 100% on trivial boilerplate.

---

### 3.13 Testing Async Code (`pytest-asyncio`, `anyio`)

`pytest` does not run `async def test_...` functions out of the box because an event loop is required. Two popular plugins solve this:
- **`pytest-asyncio`:** Decorate async tests with `@pytest.mark.asyncio` (or set `asyncio_mode = "auto"` in `pyproject.toml`).
- **`anyio`:** Lets you test async code against **both `asyncio` and `trio`** using `@pytest.mark.anyio`—especially common in FastAPI / Starlette / HTTPX ecosystems.

```python
import asyncio
import pytest


async def fetch_value() -> int:
    await asyncio.sleep(0.01)
    return 42


@pytest.mark.asyncio
async def test_fetch_value() -> None:
    assert await fetch_value() == 42
```

---

### 3.14 Property-Based Testing with Hypothesis

> **Deep Dive (Optional / Skim for Now): Property-Based Testing (`Hypothesis`)**
>
> Traditional tests check **examples you thought of** (`add(2, 3) == 5`). **Property-based testing** checks **universal rules (invariants)** across **hundreds of automatically generated edge cases** (empty strings, negative numbers, weird Unicode, huge floats).
>
> If **`Hypothesis`** finds an input that breaks your rule, it **shrinks** that input down to the smallest possible failing example!

```python
from hypothesis import given, strategies as st


def encode_decode_roundtrip(text: str) -> str:
    return text.encode("utf-8").decode("utf-8")


@given(st.text())
def test_utf8_roundtrip(text: str) -> None:
    assert encode_decode_roundtrip(text) == text
```

---

### 3.15 Snapshot Testing & Mutation Testing Awareness

**Snapshot testing** (e.g., **`syrupy`** for `pytest`) saves a complex output (like a large JSON API response or rendered HTML) to a `.ambr` snapshot file on the first run. On future runs, it compares the new output against the saved snapshot and fails if anything changed unexpectedly. It's great for catching accidental schema changes, though you must review snapshot updates carefully during code review.

> **Deep Dive (Optional / Skim for Now): Mutation Testing (`mutmut`, `cosmic-ray`)**
>
> How do you test your *tests*? **Mutation testing** deliberately introduces tiny bugs ("mutants") into your source code—changing `+` to `-`, `>` to `>=`, or `True` to `False`—and re-runs your test suite.
> - If your tests **fail**, the mutant is **killed** (good!).
> - If your tests **still pass**, the mutant **survived**—meaning your tests have a blind spot!
> Mutation testing is slow, so teams run it periodically on critical modules rather than on every commit.

---

### 3.16 `doctest`

Python's built-in **`doctest`** module scans docstrings for interactive `>>>` examples, runs them, and verifies the output matches. It keeps your documentation honest!

```python
def square(n: int) -> int:
    """Return n squared.

    >>> square(4)
    16
    >>> square(-3)
    9
    """
    return n * n
```

Run `pytest --doctest-modules` (or `python -m doctest mymodule.py`) to verify all docstring examples automatically.

---

### 3.17 Flaky Tests

A **flaky test** passes sometimes and fails other times **with zero code changes**. Flaky tests destroy trust in CI—developers start ignoring red builds and hitting "Re-run."

Common causes and fixes:
1. **Real wall-clock timing / `time.sleep()`:** Use `freezegun` / `time-machine` or polling with a timeout instead of fixed sleeps.
2. **Shared mutable state / test order dependency:** Use `tmp_path`, fresh fixtures, and run `pytest-randomly` to expose order bugs.
3. **Randomness without a seed:** Pass a fixed seed (`random.Random(42)`) in tests.
4. **Live network calls:** Mock external HTTP APIs (e.g., `respx` for `httpx`, `responses` for `requests`).

---

### 3.18 Matrix Testing with `tox` and `nox`

Your library might pass on your laptop running Python 3.13 on Linux, while breaking on Python 3.11 or with an older dependency version.

**Matrix testing** tools automate creating isolated virtual environments and running your test suite across a **grid of Python versions and dependency combinations**:
- **`tox`:** Declarative configuration in `tox.ini` or `pyproject.toml` (classic, battle-tested).
- **`nox`:** Configured in a regular Python file (`noxfile.py`)—easier to read and debug if you already know Python.

```python
import nox


@nox.session(python=["3.11", "3.12", "3.13"])
def tests(session: nox.Session) -> None:
    session.install(".[dev]")
    session.run("pytest")
```

---

## 4. How It Works Under the Hood

When you run `pytest`, three phases happen for every test:
1. **Collection:** `pytest` walks directories, imports matching `test_*.py` files, inspects function/class names, expands `@pytest.mark.parametrize` into separate test items, and builds a dependency graph of **fixtures** (resolving `conftest.py` from outermost to innermost directory).
2. **Setup → Call → Teardown:** For each test item, `pytest` executes any uncached fixtures up to `yield` (**Setup**), runs the test body (**Call**), and executes post-`yield` cleanup in reverse order (**Teardown**)—even if Setup or Call raised an exception.
3. **Assertion Rewriting:** Before executing test modules, `pytest`'s import hook rewrites Python's AST (Abstract Syntax Tree) for `assert` statements so that intermediate sub-expressions (like `a`, `b`, and `len(a)`) are saved and formatted nicely if the assertion fails.

---

## 5. Step-by-Step Code Examples

### Example 1: Testing an Order Service with `pytest`, `tmp_path`, and `monkeypatch`

```python
from pathlib import Path
import os
import pytest


def write_receipt(order_id: str, total: float, out_dir: Path) -> Path:
    currency = os.getenv("APP_CURRENCY", "USD")
    path = out_dir / f"{order_id}.txt"
    path.write_text(f"Order {order_id}: {total:.2f} {currency}", encoding="utf-8")
    return path


def test_write_receipt_uses_env_currency(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("APP_CURRENCY", "EUR")

    receipt_file = write_receipt("ORD-101", 49.5, tmp_path)

    assert receipt_file.read_text(encoding="utf-8") == "Order ORD-101: 49.50 EUR"
```

### Example 2: Mocking an External HTTP Call with `pytest-mock` (`mocker`)

```python
from pytest_mock import MockerFixture


def fetch_user_name(client, user_id: int) -> str:
    data = client.get_json(f"/users/{user_id}")
    return data["name"]


def test_fetch_user_name(mocker: MockerFixture) -> None:
    fake_client = mocker.Mock()
    fake_client.get_json.return_value = {"id": 7, "name": "Ada"}

    name = fetch_user_name(fake_client, 7)

    assert name == "Ada"
    fake_client.get_json.assert_called_once_with("/users/7")
```

---

## 6. Common Beginner Mistakes

1. **Patching where a function is *defined* instead of where it is *used*:** Patching `"payments.charge"` when `checkout.py` wrote `from payments import charge` leaves `checkout.charge` pointing to the real function. Always patch `"checkout.charge"`.
2. **Using `assert` to test exceptions incorrectly:** Writing `with pytest.raises(ValueError):` and putting extra assertions *inside* the `with` block—code after the line that raises never runs! Put assertions *after* the `with` block (or inspect `exc_info.value`).
3. **Sharing mutable fixture objects across tests:** Returning a module-scoped list/dict that tests mutate causes mysterious failures when test order changes. Keep fixtures `scope="function"` unless truly read-only.
4. **Testing mocks instead of real behavior:** Over-mocking every internal helper proves only that your mocks return what you told them to return. Mock *boundaries* (network, clock, third-party APIs), not your own pure functions.
5. **Chasing 100% coverage with zero assertions:** Calling a function without asserting its return value or side effects hits 100% line coverage while testing nothing.

---

## 7. Real-World Usage

In professional Python backends:
- Every pull request runs **`pytest --cov=src --cov-fail-under=85 -W error`** in GitHub Actions before merging.
- **`conftest.py`** provides isolated database transactions (rolling back after each test) and an `AsyncClient` for FastAPI/Django integration tests.
- **`freezegun`** or **`time-machine`** locks timestamps for billing, JWT expiration, and rate-limiter tests.
- Open-source packages run **`nox`** or **`tox`** in CI to verify compatibility across Python 3.11–3.14.

---

## 8. Quick Cheat Sheet

| Task | Command / Pattern |
| :--- | :--- |
| Run all tests | `pytest` |
| Run one file / test | `pytest tests/test_orders.py -k "test_discount"` |
| Show `print()` output | `pytest -s` |
| Stop on first failure | `pytest -x` |
| Run tests in parallel | `pytest -n auto` *(requires `pytest-xdist`)* |
| Coverage with missing lines | `pytest --cov=src --cov-report=term-missing` |
| Run docstring examples | `pytest --doctest-modules` |
| Skip / expected fail | `@pytest.mark.skip`, `@pytest.mark.skipif`, `@pytest.mark.xfail` |
| Isolated temp folder | `def test_x(tmp_path: Path): ...` |
| Freeze clock | `@freeze_time("2026-01-15")` |

---

## 9. Practice Exercises

1. **Parametrized Validator:** Write a `validate_password(pw: str) -> bool` function (at least 8 chars, contains a digit) and test 6 valid/invalid cases using a single `@pytest.mark.parametrize` test.
2. **Fixture + `tmp_path`:** Create a `yield` fixture in `conftest.py` that writes a sample CSV file inside `tmp_path`, yields its `Path`, and test a CSV-reader function against it.
3. **Mocking & Time Control:** Write a function `is_subscription_active(expires_at: datetime) -> bool` using `datetime.now(timezone.utc)` and write two tests with `freezegun` (or `time-machine`): one before expiration and one after.
4. **Coverage Hunt:** Run `pytest --cov=. --cov-report=term-missing` on your solution and add a test for any missed branch.

---

## 10. Mastery Checkpoint

Before moving on to Chapter 6, make sure you can answer **yes** to every item:

- [ ] Can I explain **unit vs. integration vs. E2E tests** and why the **testing pyramid** has a wide unit-test base?
- [ ] Do I know how **`pytest` discovery**, **plain `assert`**, and **assertion introspection** work (and how `pytest` differs from `unittest`)?
- [ ] Can I write **`yield` fixtures**, choose fixture **`scope`**, and share fixtures via **`conftest.py`**?
- [ ] Can I eliminate duplicate test code with **`@pytest.mark.parametrize`** and control runs with **`skip` / `skipif` / `xfail`**?
- [ ] Do I know the difference between **stubs, mocks, and spies**, and when to use **`monkeypatch`**, **`unittest.mock`**, and **`pytest-mock`**?
- [ ] Can I isolate tests with **`tmp_path`**, freeze time with **`freezegun` / `time-machine`**, measure **coverage (`pytest-cov`)**, and test **async code (`pytest-asyncio` / `anyio`)**?
- [ ] Do I understand what **Hypothesis**, **snapshot testing**, **mutation testing**, **`doctest`**, **flaky tests**, and **`tox`/`nox`** are used for?

---

> **Next:** [Chapter 6: Code Quality →](./ch06-code-quality.md)
