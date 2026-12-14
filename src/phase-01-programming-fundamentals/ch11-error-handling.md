# Chapter 11: Error Handling & Exceptions

> **Phase 1: Programming Fundamentals**  
> **Target Python Version:** Python 3.13 / 3.14

---

## 1. Introduction

Imagine you are following a recipe to bake a cake. Everything is going smoothly until you open the fridge and realize you are out of eggs. You do not just stare at the empty shelf forever or throw the entire kitchen away—you handle the surprise. Maybe you walk to the store, substitute applesauce, or politely tell your guests that dessert is delayed.

In programming, things go wrong all the time: a user types `"hello"` when you asked for their age, a file you expected to read was deleted, a Wi-Fi connection drops halfway through downloading data, or a program tries to divide a number by zero. Without error handling, your Python program immediately crashes and prints a scary wall of red text.

**Error handling** is how you teach your program to anticipate surprises, recover gracefully when possible, clean up any mess it made (like closing open files), and report clear, helpful messages when it truly cannot continue.

---

## 2. Prerequisites

Before diving into this chapter, you should be comfortable with:
- Variables, basic data types (`int`, `str`, `list`, `dict`), and type conversion (`int("42")`)
- Conditional statements (`if`, `elif`, `else`) and loops (`for`, `while`)
- Defining and calling functions (`def`, `return`)
- Basic awareness of classes and inheritance (introduced briefly here as a copy-paste pattern for custom exceptions, and covered deeply in Phase 2)

---

## 3. Simple Point-by-Point Explanations

### 3.1 What Is an Exception?

**Everyday Analogy:**  
Think of driving a car on a highway. Normally, you keep moving forward. Suddenly, a tire blows out. You cannot keep driving normally—you have to pull over to the shoulder and deal with the flat tire before you can continue. An **exception** is Python's "flat tire" signal: it interrupts the normal line-by-line flow of your program because something unexpected happened.

**Official Technical Definition (Python Docs):**  
An **exception** is an event detected during program execution that disrupts the normal flow of instructions. In Python, every exception is an **object** (an instance of a class derived from `BaseException`) that carries information about what went wrong, where it happened, and optional context or notes.

---

### 3.2 Syntax Errors vs. Exceptions

**Everyday Analogy:**  
- A **syntax error** is like writing a sentence in English with broken grammar: *"Store the to milk buy."* Nobody can even start following your instructions because the sentence makes no sense.
- An **exception** is a grammatically correct sentence that turns out to be impossible to carry out: *"Open the red safe in the basement."* The instruction is perfectly clear, but when you get to the basement, the safe is locked or missing.

**Official Technical Definition:**  
- **Syntax Error (`SyntaxError`):** Detected by Python's parser **before** the program runs. The source code violates Python's grammar rules (e.g., missing colon `:`, mismatched parentheses, invalid indentation `IndentationError`).
- **Exception (Runtime Error):** Occurs **while** the syntactically valid program is executing (e.g., `1 / 0` raises `ZeroDivisionError`).

```python
# SyntaxError: caught before execution begins
# if True
#     print("Missing colon")

# Exception: valid syntax, fails at runtime
number = int("not_a_number")  # Raises ValueError at runtime
```

---

### 3.3 The Exception Hierarchy (`BaseException`, `Exception`, `OSError`, `LookupError`, `ArithmeticError`)

**Everyday Analogy:**  
Think of a hospital's triage system. At the top is "Medical Issue." Under that are broad categories like "Injury" or "Illness." Under "Injury" are specific cases like "Broken Arm" or "Sprained Ankle." Grouping exceptions in a family tree lets you say either *"Handle any broken arm"* or *"Handle any injury at all."*

**Official Technical Definition:**  
Python organizes all built-in exceptions into a class inheritance tree rooted at `BaseException`:

```text
BaseException
 ├── SystemExit             (sys.exit() was called)
 ├── KeyboardInterrupt      (User pressed Ctrl+C)
 ├── GeneratorExit          (Generator/coroutine closed)
 ├── BaseExceptionGroup     (Group of BaseExceptions, Python 3.11+)
 └── Exception              <-- Base class for almost all catchable errors
      ├── ArithmeticError
      │    ├── ZeroDivisionError
      │    ├── OverflowError
      │    └── FloatingPointError
      ├── LookupError
      │    ├── IndexError
      │    └── KeyError
      ├── OSError           (File/network/OS failures)
      │    ├── FileNotFoundError
      │    ├── PermissionError
      │    └── TimeoutError
      ├── ValueError
      ├── TypeError
      ├── AttributeError
      ├── ImportError
      │    └── ModuleNotFoundError
      └── ExceptionGroup    (Group of Exceptions, Python 3.11+)
```

```mermaid
flowchart TD
    BE["BaseException"] --> SE["SystemExit"]
    BE --> KI["KeyboardInterrupt"]
    BE --> EX["Exception"]
    EX --> OS["OSError"]
    EX --> LK["LookupError"]
    LK --> KE["KeyError"]
    LK --> IE["IndexError"]
    EX --> AR["ArithmeticError"]
    AR --> ZD["ZeroDivisionError"]
    EX --> VE["ValueError"]
    EX --> TE["TypeError"]
```

**Why this hierarchy matters:**  
- `BaseException` sits at the very top, including system-level signals like `KeyboardInterrupt` (Ctrl+C) and `SystemExit`. You almost **never** catch `BaseException` directly because doing so would prevent users from stopping your program with Ctrl+C!
- `Exception` is the parent of all "normal" errors your code should catch.
- Intermediate base classes like `ArithmeticError`, `LookupError`, and `OSError` let you catch a whole family of related errors at once (for example, catching `LookupError` catches both `IndexError` and `KeyError`).

---

### 3.4 Common Built-in Exception Types

Here are the exceptions you will encounter most often in everyday Python:

| Exception | Analogy | Technical Meaning | Common Trigger |
| :--- | :--- | :--- | :--- |
| **`TypeError`** | Trying to plug a toaster into a garden hose. | An operation or function is applied to an object of an inappropriate type. | `"age: " + 25` or `len(42)` |
| **`ValueError`** | Handing a cashier a Monopoly bill—it's paper, just the wrong value. | Right type, but an inappropriate value. | `int("abc")` or `math.sqrt(-1)` |
| **`KeyError`** | Looking up `"unicorn"` in a dictionary that only has `"cat"` and `"dog"`. | A mapping (`dict`) key is not found in the set of existing keys. | `{"a": 1}["b"]` |
| **`IndexError`** | Asking for the 10th item on a 3-item grocery list. | A sequence subscript (list/tuple index) is out of range. | `[10, 20][5]` |
| **`AttributeError`** | Asking a bicycle to `honk()` when it has no horn. | An attribute reference or assignment fails on an object. | `"hello".append("!")` |
| **`ImportError`** | Trying to borrow a book from the library that isn't on the shelf. | The `import` statement fails to load a module or a name from it. (`ModuleNotFoundError` is its subclass when the module itself doesn't exist.) | `from math import fake_func` or `import nonexistent_pkg` |

---

### 3.5 `try`, `except`, `else`, and `finally`

**Everyday Analogy:**  
Imagine cooking soup on a stove:
- **`try`**: Attempt to simmer the soup.
- **`except`**: If it boils over, turn down the heat and wipe the rim.
- **`else`**: If it did *not* boil over, add the secret seasoning.
- **`finally`**: Whether it boiled over or succeeded, **always** turn off the stove when you leave the kitchen.

**Official Technical Definition:**  
Python's exception-handling block has four optional clauses (only `try` and at least one `except` or `finally` are required):

```python
try:
    # Code that might raise an exception
    raw = input("Enter a divisor: ")
    result = 100 / int(raw)
except ValueError:
    # Runs ONLY if ValueError occurred in the try block
    print("Please enter a valid integer.")
except ZeroDivisionError:
    # Runs ONLY if ZeroDivisionError occurred in the try block
    print("You cannot divide by zero.")
else:
    # Runs ONLY if NO exception occurred in the try block
    print(f"Success! Result is {result}")
finally:
    # ALWAYS runs—whether an exception occurred, was caught, or wasn't caught
    print("Calculation attempt finished.")
```

**Why use `else` instead of putting everything inside `try`?**  
Keeping the `try` block as small as possible prevents you from accidentally catching an exception from code you didn't intend to guard. `else` runs only when the risky `try` code succeeded.

You can also catch multiple exception types in a single `except` using a tuple, and bind the exception object using `as`:

```python
try:
    value = int("abc")
except (ValueError, TypeError) as err:
    print(f"Conversion failed: {err}")
```

```mermaid
flowchart TD
    Try["Run try block"] --> Check{"Exception raised?"}
    Check -- "Yes, matches except" --> Except["Run matching except block"]
    Check -- "Yes, no match" --> Finally
    Check -- "No" --> Else["Run else block"]
    Except --> Finally["Run finally block (always)"]
    Else --> Finally
```

---

### 3.6 Raising Exceptions (`raise`) and Bare `raise`

**Everyday Analogy:**  
Suppose you are a quality-control inspector at a factory. If you spot a cracked bottle on the conveyor belt, you pull the emergency stop cord yourself rather than waiting for the bottle to explode later. That is `raise`. If another worker pulls the cord, you inspect the issue, log it in your notebook, and pull the cord again so the plant manager upstairs knows too—that is bare `raise`.

**Official Technical Definition:**  
- **`raise ExceptionType("message")`**: Explicitly triggers an exception. Use this to enforce preconditions or signal invalid states.
- **Bare `raise`**: Used *inside* an `except` block to re-raise the exact exception that was just caught, preserving its original type, message, and traceback.

```python
def set_age(age: int) -> int:
    if age < 0:
        raise ValueError(f"Age cannot be negative, got {age}")
    return age

try:
    set_age(-5)
except ValueError as err:
    print(f"Logging error for audit: {err}")
    raise  # Re-raises the exact same ValueError with original traceback
```

---

### 3.7 Custom Exception Classes and Hierarchies

**Everyday Analogy:**  
Generic error labels like "Something went wrong" are like a doctor writing "Sick" on every chart. Creating custom exceptions is like giving your app its own medical chart labels: `InsufficientFundsError`, `AccountLockedError`, all grouped under `BankingError`.

**Official Technical Definition:**  
You define a custom exception by subclassing `Exception` (never `BaseException` for normal application errors). For libraries or larger apps, create a base exception class for your domain and inherit specific errors from it.

```python
class BankError(Exception):
    """Base exception for all banking errors."""

class InsufficientFundsError(BankError):
    """Raised when a withdrawal exceeds the available balance."""
    def __init__(self, balance: float, amount: float) -> None:
        self.balance = balance
        self.amount = amount
        super().__init__(f"Cannot withdraw ${amount:.2f}; balance is ${balance:.2f}")

class AccountLockedError(BankError):
    """Raised when an operation is attempted on a frozen account."""
```

Callers can now catch `InsufficientFundsError` specifically, or catch `BankError` to handle any error from your banking module.

---

### 3.8 Exception Chaining (`raise ... from ...`, `__cause__`, `__context__`)

**Everyday Analogy:**  
If a delivery truck is late because a bridge collapsed, you don't just say *"Package delayed"* and hide the bridge collapse—nor do you just say *"Bridge collapsed"* without explaining why the package is late. You report both: *"Package delayed **caused by** bridge collapse."*

**Official Technical Definition:**  
Python tracks two attributes on exception objects to preserve the chain of events:
1. **`__context__` (Implicit Chaining):** If a new exception is raised *while* handling another exception inside an `except` block, Python automatically attaches the original exception to `__context__` ("During handling of the above exception, another exception occurred:").
2. **`__cause__` (Explicit Chaining via `raise NewError(...) from original_err`):** Explicitly declares that `NewError` was directly caused by `original_err` ("The above exception was the direct cause of the following exception:").
3. **Suppressing Context (`raise NewError(...) from None`):** Hides the underlying `__context__` from the traceback when the internal detail is irrelevant or noisy to the caller.

```python
class ConfigError(Exception):
    pass

def load_port(raw: str) -> int:
    try:
        return int(raw)
    except ValueError as err:
        # Explicit chaining: preserves original ValueError in __cause__
        raise ConfigError(f"Invalid port number: {raw!r}") from err
```

---

### 3.9 Tracebacks and the `traceback` Module

**Everyday Analogy:**  
A **traceback** is like a breadcrumb trail in reverse. When a hiker gets lost at the top of a mountain, the traceback shows every trail marker they passed—from the trailhead (`main()`) through the fork (`load_user()`) all the way to the cliff (`parse_age()`).

**Official Technical Definition:**  
A **traceback** is the stack trace printed when an unhandled exception occurs, showing the call stack (file names, line numbers, function names, and source lines) from the outermost call down to the exact line that raised the error.

Python's built-in `traceback` module lets you inspect, format, or log tracebacks programmatically without crashing:

```python
import traceback

try:
    1 / 0
except ZeroDivisionError:
    tb_text = traceback.format_exc()
    print("Captured traceback string:\n", tb_text)
```

---

### 3.10 `ExceptionGroup` and `except*` (PEP 654, Python 3.11+)

> **Deep Dive / Advanced (Skim for Now):** `ExceptionGroup` and `except*` are mostly used in concurrent/async code and batch validators. Skim this section so you recognize the syntax when you see it later.

**Everyday Analogy:**  
Suppose you send three friends to pick up three different items for a party. One comes back saying the bakery was closed, and another says the florist ran out of roses. Instead of only hearing about the bakery and ignoring the florist, you want a single report listing *all* the problems that happened at the same time.

**Official Technical Definition:**  
Introduced in Python 3.11 (PEP 654), `ExceptionGroup` (and `BaseExceptionGroup`) bundles multiple exceptions raised concurrently (such as in `asyncio.TaskGroup` or batch validators) into a single exception object.

The **`except*`** syntax handles matching subsets of exceptions from an `ExceptionGroup`. Unlike regular `except` (where at most one branch runs), **multiple `except*` clauses can run** for the same `ExceptionGroup`, each peeling off the exception types it matches. Any unmatched exceptions continue propagating.

```python
def validate_user(data: dict) -> None:
    errors: list[Exception] = []
    if not data.get("email"):
        errors.append(ValueError("Email is required"))
    if not isinstance(data.get("age"), int):
        errors.append(TypeError("Age must be an integer"))
    if errors:
        raise ExceptionGroup("Validation failed", errors)

try:
    validate_user({"email": "", "age": "twenty"})
except* ValueError as eg:
    print("Value issues:", [str(e) for e in eg.exceptions])
except* TypeError as eg:
    print("Type issues:", [str(e) for e in eg.exceptions])
```

Note: You cannot mix regular `except` and `except*` in the same `try` statement.

---

### 3.11 Exception Notes (`add_note`, Python 3.11+)

**Everyday Analogy:**  
Imagine sticking a yellow Post-it note onto an error report as it passes through your office: *"Tried 3 times at 2:15 PM for user_id=42."* You don't rewrite the whole report; you just attach extra context.

**Official Technical Definition:**  
Since Python 3.11 (PEP 678), every `BaseException` has an `add_note(note: str)` method. It appends a string to the exception's `__notes__` list, which Python automatically prints below the exception message in tracebacks.

```python
for attempt in range(1, 4):
    try:
        raise ConnectionError("Server timed out")
    except ConnectionError as err:
        err.add_note(f"Attempt #{attempt} failed")
        if attempt == 3:
            raise
```

---

### 3.12 Context Managers for Cleanup (Preview)

**Everyday Analogy:**  
Instead of writing a reminder on your hand to lock the front door every time you leave, you install a self-closing, auto-locking door. Even if you run out in a panic, the door locks behind you automatically.

**Official Technical Definition:**  
A **context manager** (used with the `with` statement) guarantees that setup and teardown/cleanup logic runs automatically—even if an exception occurs inside the `with` block. Under the hood, `with` replaces repetitive `try ... finally` cleanup blocks by calling `__enter__()` on entry and `__exit__()` on exit.

```python
# Automatic cleanup: file is ALWAYS closed, even if an error happens inside
with open("notes.txt", "w", encoding="utf-8") as f:
    f.write("Hello!")
# Here, f.closed is guaranteed to be True
```

*(We will explore file I/O and context managers in detail in Chapter 12.)*

---

### 3.13 EAFP vs. LBYL

**Everyday Analogy:**  
- **LBYL (Look Before You Leap):** Before stepping into a puddle, you poke it with a stick, measure its depth, and check the weather forecast.
- **EAFP (Easier to Ask for Forgiveness than Permission):** You take the step; if your shoe gets wet, you dry it off.

**Official Technical Definition:**  
- **LBYL:** A coding style that explicitly checks preconditions using `if` statements before performing an operation.
- **EAFP:** A Pythonic coding style that assumes the common case will succeed and uses `try`/`except` to handle failures.

```python
user = {"name": "Alice"}

# LBYL style (2 dictionary lookups)
if "age" in user:
    age = user["age"]
else:
    age = 0

# EAFP style (Pythonic: 1 lookup in the common case, avoids race conditions)
try:
    age = user["age"]
except KeyError:
    age = 0
```

**Why Python prefers EAFP:** It is often faster when errors are rare, avoids checking conditions twice, and prevents **TOCTOU (Time-Of-Check to Time-Of-Use)** race conditions (a subtle bug where something changes between checking and using it)—for example, checking `os.path.exists(file)` and then opening it, only for another program to delete the file in the millisecond between the two lines!

---

### 3.14 `assert` and When Not to Use It

**Everyday Analogy:**  
`assert` is like a smoke detector installed by the building's architect to verify structural wiring during construction—not a security guard checking visitor IDs at the front desk.

**Official Technical Definition:**  
The `assert condition, message` statement evaluates `condition`; if `False`, it raises `AssertionError(message)`.

**CRITICAL RULE — When NOT to use `assert`:**  
1. **Never use `assert` to validate user input, permissions, or external data.** When Python runs in optimized mode (`python -O` or `python -OO`), **all `assert` statements are completely stripped out and ignored!**
2. **Use `assert` only for internal developer sanity checks / invariants** (things that should be mathematically impossible unless *your own code* has a bug) and in unit tests.

```python
# BAD: Can be bypassed with `python -O`!
def withdraw(amount: float) -> None:
    assert amount > 0, "Amount must be positive"

# GOOD: Always enforced, even with `python -O`
def withdraw_safe(amount: float) -> None:
    if amount <= 0:
        raise ValueError("Amount must be positive")
```

---

### 3.15 Why Bare `except:` and Swallowed Exceptions Are Dangerous

**Everyday Analogy:**  
Putting a piece of black tape over the "Check Engine" light in your car doesn't fix the engine—it just ensures you won't know anything is wrong until the car catches fire on the highway.

**Official Technical Definition:**  
1. **Bare `except:`** catches *everything* inheriting from `BaseException`, including `KeyboardInterrupt` (so the user cannot Ctrl+C out of your script) and `SystemExit`. It also hides typos like `NameError` or `AttributeError` in your own code!
2. **Swallowing exceptions (`except Exception: pass`)** silently discards errors without logging, recovering, or re-raising, causing silent data corruption or mysterious bugs far away from the real cause.

```python
# DANGEROUS: catches Ctrl+C, typos, and hides every bug
try:
    do_something()
except:
    pass

# SAFE: catch specific expected errors and handle or log them
try:
    do_something()
except ValueError as err:
    print(f"Invalid input ignored: {err}")
```

---

### 3.16 The `warnings` Module

**Everyday Analogy:**  
An exception is a **red traffic light**—you must stop right now. A **warning** is a **yellow caution sign** saying *"Bridge under construction next month"*—you can keep driving today, but you should plan to update your route soon.

**Official Technical Definition:**  
Python's built-in `warnings` module emits non-fatal alerts (such as `DeprecationWarning`, `UserWarning`, or `RuntimeWarning`) without halting execution.

```python
import warnings

def old_api() -> str:
    warnings.warn(
        "old_api() is deprecated and will be removed in v2.0; use new_api() instead.",
        DeprecationWarning,
        stacklevel=2,  # Points the warning to the caller's line, not inside old_api
    )
    return "legacy data"
```

---

### 3.17 Best Practices Summary

1. **Catch the most specific exception possible** (`ValueError`, `FileNotFoundError`), not `Exception` or bare `except:`.
2. **Keep `try` blocks tiny**—only wrap the exact line(s) that might fail, and use `else` for code that should run only on success.
3. **Never swallow exceptions silently**—either recover meaningfully, log the error, or re-raise it.
4. **Use `raise ... from err`** when translating a low-level error into a domain-specific custom exception.
5. **Prefer `with` (context managers)** over manual `try ... finally` for files, locks, and network connections.
6. **Never use `assert` for runtime data validation or security checks.**

---

## 4. How It Works Under the Hood

> **Deep Dive / Advanced (Skim for Now):** Stack unwinding and Python 3.11+ Zero-Cost Exceptions are runtime internals—great for understanding performance, but optional on a first read.

When an exception is raised inside a function, Python does **stack unwinding**:
1. Python creates the exception object (e.g., `ZeroDivisionError("division by zero")`) and attaches a traceback frame pointing to the current line.
2. It checks if the current line is inside a `try` block with a matching `except` (using `isinstance(exc, CaughtType)`—which is why catching `LookupError` also catches `KeyError`).
3. If no matching `except` is found in the current function, Python **exits the current function immediately** (still running any `finally` blocks along the way!) and hands the exception to the caller function, appending that caller's frame to the traceback.
4. This repeats up the call stack until either a matching `except` handles it, or it reaches the top level of the program—at which point Python prints the full traceback to `stderr` and terminates with a non-zero exit code.

**Performance Note (Python 3.11+ Zero-Cost Exceptions):**  
In Python 3.11 and later (including 3.13/3.14), entering a `try` block has virtually **zero runtime overhead** when no exception is raised. You only pay a small cost when an exception actually occurs. This makes EAFP both clean and fast!

---

## 5. Step-by-Step Code Examples

### Example 1: Robust Config Reader with Custom Exceptions & Chaining

```python
from pathlib import Path

class ConfigError(Exception):
    """Base error for configuration problems."""

class MissingConfigError(ConfigError):
    """Raised when the config file does not exist."""

class InvalidConfigError(ConfigError):
    """Raised when config contents cannot be parsed."""


def read_timeout_seconds(path: str) -> int:
    config_path = Path(path)
    try:
        raw_text = config_path.read_text(encoding="utf-8").strip()
    except FileNotFoundError as err:
        raise MissingConfigError(f"Config file not found: {path}") from err

    try:
        timeout = int(raw_text)
    except ValueError as err:
        raise InvalidConfigError(f"Expected integer timeout, got {raw_text!r}") from err

    if timeout <= 0:
        raise InvalidConfigError(f"Timeout must be positive, got {timeout}")
    return timeout


try:
    seconds = read_timeout_seconds("missing.txt")
except ConfigError as err:
    print(f"Configuration problem: {err}")
    if err.__cause__:
        print(f"Root cause: {type(err.__cause__).__name__}: {err.__cause__}")
```

### Example 2: Batch Processing with `ExceptionGroup`, `except*`, and `add_note`

```python
def parse_all_ports(raw_ports: list[str]) -> list[int]:
    ports: list[int] = []
    errors: list[Exception] = []

    for index, raw in enumerate(raw_ports):
        try:
            port = int(raw)
            if not (1 <= port <= 65535):
                raise ValueError(f"Port {port} out of valid range 1-65535")
            ports.append(port)
        except ValueError as err:
            err.add_note(f"Occurred at list index {index} (input={raw!r})")
            errors.append(err)

    if errors:
        raise ExceptionGroup("Failed to parse one or more ports", errors)
    return ports


try:
    result = parse_all_ports(["80", "abc", "99999", "443"])
except* ValueError as eg:
    print(f"Found {len(eg.exceptions)} invalid port(s):")
    for exc in eg.exceptions:
        print(f"  - {exc} | notes: {getattr(exc, '__notes__', [])}")
```

---

## 6. Common Beginner Mistakes

1. **Catching too broadly (`except:` or `except Exception: pass`)**  
   *Fix:* Catch specific exceptions and log or handle them meaningfully.
2. **Wrapping 50 lines of code in one giant `try` block**  
   *Fix:* Wrap only the 1–3 risky lines; put follow-up logic in `else`.
3. **Writing `except ValueError, TypeError:` instead of `except (ValueError, TypeError):`**  
   *Fix:* Always use parentheses around multiple exception types!
4. **Using `assert` to check user input or API parameters**  
   *Fix:* Use `if ...: raise ValueError(...)` so `python -O` cannot disable validation.
5. **Re-raising with `raise err` instead of bare `raise` inside `except`**  
   *Fix:* Bare `raise` preserves the original traceback cleanly without adding an extra frame.

---

## 7. Real-World Usage

- **Web APIs (FastAPI / Django):** Custom exception hierarchies (e.g., `NotFoundError`, `UnauthorizedError`) map cleanly to HTTP status codes (`404`, `401`) in a global error handler.
- **Data Pipelines & ETL:** Batch validators collect all row errors into an `ExceptionGroup` with `add_note(f"row={i}")` so engineers can fix all bad rows in one pass instead of one at a time.
- **Database & File Operations:** Context managers (`with conn.transaction():`) ensure transactions roll back automatically on any exception and commit only when the block succeeds.

---

## 8. Quick Cheat Sheet

| Construct / Tool | Purpose | Key Rule |
| :--- | :--- | :--- |
| `try ... except E as err:` | Catch specific exception `E` | Keep `try` minimal; avoid bare `except:` |
| `else:` | Runs only if `try` raised nothing | Prevents accidentally catching unrelated errors |
| `finally:` | Always runs (success or failure) | Use for guaranteed cleanup (or prefer `with`) |
| `raise` (bare) | Re-raises current exception | Use inside `except` to preserve traceback |
| `raise New() from old` | Explicit exception chaining | Sets `__cause__` to `old` |
| `raise New() from None` | Suppresses implicit context | Hides noisy internal `__context__` |
| `ExceptionGroup` / `except*` | Bundle & handle multiple errors | Multiple `except*` blocks can match |
| `err.add_note("...")` | Attach extra context string | Displayed in tracebacks via `__notes__` |
| `traceback.format_exc()` | Get traceback as a string | Great for structured logging |
| `warnings.warn(msg, Cat)` | Non-fatal alert | Use `stacklevel=2` inside helper functions |
| `assert cond, msg` | Internal developer invariant | Stripped under `python -O`; never for user input |

---

## 9. Practice Exercises

1. **Safe Integer Prompt:** Write a function `ask_int(prompt: str) -> int` that keeps asking the user for input until they enter a valid integer, catching `ValueError` and printing a friendly retry message.
2. **Custom Exception with Chaining (Challenge):** Write `load_json_key(path: str, key: str)` that reads a JSON file and returns `data[key]`. Catch `FileNotFoundError`, `json.JSONDecodeError`, and `KeyError`, and raise a custom `ConfigLoadError` using `raise ... from err`.
3. **Multi-Error Validator (Challenge):** Write a function `validate_password(pw: str)` that checks at least 3 rules (minimum length 8, contains a digit, contains an uppercase letter). Collect all violated rules as `ValueError`s, attach a note with `add_note`, and raise an `ExceptionGroup` if any failed. Catch it with `except* ValueError`.

<details>
<summary>Sample Solution for Exercise 3</summary>

```python
def validate_password(pw: str) -> None:
    errors: list[ValueError] = []
    if len(pw) < 8:
        err = ValueError("Password must be at least 8 characters long")
        err.add_note(f"Current length: {len(pw)}")
        errors.append(err)
    if not any(ch.isdigit() for ch in pw):
        errors.append(ValueError("Password must contain at least one digit"))
    if not any(ch.isupper() for ch in pw):
        errors.append(ValueError("Password must contain at least one uppercase letter"))
    if errors:
        raise ExceptionGroup("Password validation failed", errors)

try:
    validate_password("abc")
except* ValueError as eg:
    for e in eg.exceptions:
        print("Error:", e, getattr(e, "__notes__", []))
```

</details>

---

## 10. Mastery Checkpoint

Before moving on to Chapter 12, verify you can answer these without looking back:
- [ ] What is the difference between a `SyntaxError` and an exception?
- [ ] Why should you inherit custom exceptions from `Exception` instead of `BaseException`?
- [ ] What is the exact execution order of `try`, `except`, `else`, and `finally` when no error occurs vs. when an error occurs?
- [ ] What is the difference between `__cause__` and `__context__`?
- [ ] Why is `assert` unsafe for validating user input or API requests?
- [ ] When would you use `ExceptionGroup` and `except*` instead of a single `raise`?
