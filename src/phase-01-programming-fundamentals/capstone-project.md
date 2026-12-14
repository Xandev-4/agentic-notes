# Phase 1 Capstone Projects: From Simple Exercises to Real CLI Apps

## Goal
Put everything from Phase 1 into practice by building **four progressive Python projects** and writing automated **`pytest` tests** for at least two of them.

## Requirements Checklist
- [ ] **Project 1:** CLI Calculator
- [ ] **Project 2:** Expense Tracker using a JSON file
- [ ] **Project 3:** Contact Management CLI Application
- [ ] **Project 4:** Text File Analyzer (word frequency, line stats, encoding detection)
- [ ] **Testing:** Add `pytest` tests to at least two of the projects

---

## Project 1: CLI Calculator

**Skills practiced:** Variables, scalar types (`float`/`Decimal`), operators, `match`/`case` or dispatch dict, `try`/`except` (`ValueError`, `ZeroDivisionError`), functions, `while` loop.

### Features to Build
- Ask the user for two numbers and an operation (`+`, `-`, `*`, `/`, `**`, `%`).
- Handle invalid numbers (`"abc"`) and division by zero without crashing.
- Support repeating calculations until the user types `quit`.
- Bonus: Add a `--history` option or keep a list of past calculations in memory.

### Starter Skeleton
```python
def calculate(a: float, op: str, b: float) -> float:
    match op:
        case "+":
            return a + b
        case "-":
            return a - b
        case "*":
            return a * b
        case "/":
            if b == 0:
                raise ZeroDivisionError("Cannot divide by zero!")
            return a / b
        case _:
            raise ValueError(f"Unknown operator: {op}")
```

---

## Project 2: Expense Tracker (JSON File)

**Skills practiced:** `pathlib.Path`, `json.loads`/`json.dumps`, `datetime`, `dict` & `list`, `argparse` (or simple menu), `decimal.Decimal` (or cents as `int`).

### Features to Build
- Store expenses in `expenses.json` (each item has `id`, `amount`, `category`, `note`, `date`).
- Commands: `add`, `list`, `summary` (total spent + breakdown by category), and `delete`.
- Safely handle missing/empty `expenses.json` on the first run.

---

## Project 3: Contact Management CLI Application

**Skills practiced:** Dictionaries, sets, string methods (`casefold()` for case-insensitive search), `json` persistence, custom exceptions (`ContactNotFoundError`), `argparse`.

### Features to Build
- Add a contact (`name`, `phone`, `email`, optional `tags`).
- Search contacts by partial name (case-insensitive).
- Update or delete a contact (raise a friendly error if not found).
- Save/load contacts automatically from `contacts.json`.

---

## Project 4: Text File Analyzer

**Skills practiced:** File I/O (`open`, `encoding`), `try`/`except UnicodeDecodeError`, `collections.Counter`, string splitting/cleaning, `pathlib.Path`.

### Features to Build
- Accept a file path from the command line (`argparse`).
- Detect encoding (try UTF-8 first, fall back to Latin-1 or report bytes if binary).
- Report: total lines, blank lines, total words, total characters, and the **top 10 most frequent words** (case-insensitive).

---

## Testing Your Projects with `pytest`

Add a `tests/` folder to at least **two** of your projects!

> **Beginner Note:** You don't need to be a `pytest` expert yet (we cover it deeply in Phase 6). Just write functions whose names start with `test_` and use `assert` to check that your code returns the right answer!

### Example (`tests/test_calculator.py`)
```python
import pytest
from calculator import calculate


def test_addition() -> None:
    assert calculate(2, "+", 3) == 5


def test_divide_by_zero_raises() -> None:
    # `with pytest.raises(ZeroDivisionError):` checks that the code inside raises ZeroDivisionError, and passes the test if it does.
    with pytest.raises(ZeroDivisionError):
        calculate(10, "/", 0)
```

Run tests with:
```bash
uv run pytest
# or inside your activated .venv:
pytest
```
