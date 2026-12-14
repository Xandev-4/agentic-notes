# Chapter 12: Built-in Functions & the Standard Library

> **Phase 1: Programming Fundamentals**  
> **Target Python Version:** Python 3.13 / 3.14

---

## 1. Introduction

Imagine moving into a brand-new apartment. You could chop down trees to build your own table, forge your own forks, and sew your own curtains—or you could open the kitchen drawers and find that the apartment already came stocked with plates, knives, measuring cups, a toolbox, and a calendar.

Python is famous for its **"batteries included"** philosophy. Even before you install a single third-party package, Python gives you two massive toolkits for free:
1. **Built-in Functions:** Tools sitting right on the kitchen counter (`len`, `sum`, `sorted`, `open`, `type`, etc.)—always available with zero `import` statements.
2. **The Python Standard Library (stdlib):** A well-organized pantry of modules (`math`, `datetime`, `pathlib`, `json`, `collections`, `logging`, and hundreds more) that you bring onto the counter whenever you need them with `import`.

Mastering what Python already includes saves you from reinventing the wheel, makes your code shorter and faster, and helps you read real-world Python codebases with confidence.

---

## 2. Prerequisites

Before diving into this chapter, you should be comfortable with:
- Core data structures: `list`, `tuple`, `dict`, `set`, `str`
- Loops (`for`, `while`) and comprehensions
- Functions, arguments, and `import` statements
- Basic exception handling (`try`/`except`) and `with` blocks (Chapter 11)

---

## 3. Simple Point-by-Point Explanations

### 3.1 Core Built-in Functions

**Everyday Analogy:**  
These are the everyday kitchen utensils you reach for in almost every meal: a measuring tape (`len`), a scale (`min`, `max`, `sum`), a zipper (`zip`), and a numbered ticket dispenser (`enumerate`).

**Official Technical Definitions (Python Docs):**
- **`len(s)`**: Returns the number of items in a container/sequence (`str`, `list`, `dict`, `set`, etc.).
- **`range(start, stop, step)`**: Returns an immutable, memory-efficient sequence of integers from `start` (default `0`) up to—but not including—`stop`.
- **`sum(iterable, start=0)`**: Sums `start` and the items of an iterable from left to right.
- **`min(iterable)` / `max(iterable)`**: Return the smallest or largest item (supports a `key=` function and `default=` for empty iterables).
- **`any(iterable)` / `all(iterable)`**: `any` returns `True` if *at least one* element is truthy (short-circuits early); `all` returns `True` if *every* element is truthy (returns `True` on an empty iterable).
- **`abs(x)`**: Returns the absolute value (magnitude without sign) of a number.
- **`round(number, ndigits=None)`**: Rounds a number to `ndigits` decimal places using **round-half-to-even** ("banker's rounding", e.g., `round(2.5) == 2`, `round(3.5) == 4`).
- **`sorted(iterable, key=None, reverse=False)`**: Returns a **new** sorted `list` from any iterable without modifying the original (uses Timsort, guaranteed stable).
- **`zip(*iterables, strict=False)`**: Pairs up elements from multiple iterables tuple-by-tuple. Pass `strict=True` (Python 3.10+) to raise `ValueError` if lengths differ!
- **`enumerate(iterable, start=0)`**: Yields `(index, item)` pairs so you never need manual `i = 0; i += 1` counters.

```python
names = ["Alice", "Bob", "Charlie"]
scores = [88, 95, 72]

for rank, (name, score) in enumerate(zip(names, scores, strict=True), start=1):
    print(f"#{rank}: {name} -> {score}")

print("Top:", max(scores), "Total:", sum(scores), "Any >= 90?", any(s >= 90 for s in scores))
```

---

### 3.2 Introspection Built-ins (`dir`, `vars`, `help`, `type`, `isinstance`, `callable`, `getattr`)

**Everyday Analogy:**  
Introspection is like holding a flashlight and asking an unknown machine: *"What buttons do you have? What model are you? Can I press this button?"*

**Official Technical Definitions:**
- **`type(obj)`**: Returns the exact class/type of an object (e.g., `<class 'list'>`).
- **`isinstance(obj, classinfo)`**: Returns `True` if `obj` is an instance of `classinfo` **or any subclass of it** (e.g., `isinstance(True, int)` is `True` because `bool` inherits from `int`). Prefer `isinstance()` over `type(x) == ...`!
- **`dir(obj)`**: Returns a sorted list of valid attribute and method names on `obj` (great for exploring in the REPL).
- **`vars(obj)`**: Returns the `__dict__` attribute dictionary of an object/module (or locals if called with no arguments).
- **`help(obj)`**: Opens the interactive documentation viewer for any module, class, or function.
- **`callable(obj)`**: Returns `True` if `obj` can be called like a function (`obj()`).
- **`getattr(obj, name, default)`**: Dynamically fetches an attribute by its string `name` (e.g., `getattr(user, "email", "none")`), avoiding `AttributeError` when `default` is provided.

---

### 3.3 `math`, `random`, `statistics`, and `secrets`

**Everyday Analogy:**  
- `math` is a scientific calculator.
- `statistics` is an analyst summarizing test scores.
- `random` is a board-game dice roller (predictable if you know the seed—great for games and simulations, **terrible for passwords**).
- `secrets` is a bank vault lockmaker (cryptographically secure randomness).

**Official Technical Definitions:**
- **`math`**: C-backed mathematical functions (`math.sqrt`, `math.floor`, `math.ceil`, `math.pi`, `math.isclose` for safe float comparison).
- **`statistics`**: Descriptive statistics for real-valued data (`mean`, `median`, `mode`, `stdev`).
- **`random`**: Pseudo-random number generator (Mersenne Twister) for simulations (`random.randint(1, 6)`, `random.choice(items)`, `random.shuffle(items)`). **Never use for security tokens.**
- **`secrets`**: Cryptographically strong random numbers suitable for passwords, API keys, and reset tokens (`secrets.token_urlsafe(32)`, `secrets.choice(alphabet)`).

```python
import math, statistics, random, secrets

print(math.isclose(0.1 + 0.2, 0.3))        # True
print(statistics.median([10, 2, 38, 23]))  # 16.5
print(random.choice(["rock", "paper", "scissors"]))
api_key = secrets.token_urlsafe(16)        # Safe for tokens/passwords
```

---

### 3.4 `datetime`, `zoneinfo`, and `time`

**Everyday Analogy:**  
- `time` is a stopwatch (measuring elapsed seconds or pausing with `time.sleep`).
- `datetime` is a wall calendar and clock (`2026-12-11 08:30:00`).
- `zoneinfo` is the world-clock board at an airport, ensuring "9:00 AM" means 9:00 AM in Tokyo vs. New York, including Daylight Saving Time rules.

**Official Technical Definitions:**
- **`datetime`**: Provides `date`, `time`, `datetime`, `timedelta` (durations), and `timezone`. Always prefer **timezone-aware** datetimes (`datetime.now(timezone.utc)`) over naive datetimes.
- **`zoneinfo` (Python 3.9+)**: Uses the system's IANA time zone database (`ZoneInfo("America/New_York")`, `ZoneInfo("Asia/Tokyo")`).
- **`time`**: Low-level time access: `time.sleep(seconds)` pauses execution, and `time.perf_counter()` gives the highest-resolution monotonic timer for benchmarking code.

```python
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo
import time

now_utc = datetime.now(timezone.utc)
ny_time = now_utc.astimezone(ZoneInfo("America/New_York"))
tomorrow = now_utc + timedelta(days=1)

start = time.perf_counter()
time.sleep(0.05)
elapsed = time.perf_counter() - start
print(f"NY: {ny_time.isoformat()} | Elapsed: {elapsed:.3f}s")
```

---

### 3.5 `pathlib` vs. `os.path`

**Everyday Analogy:**  
`os.path` treats file paths like raw pieces of text you have to glue together with scissors and tape. `pathlib` gives you a smart `Path` object that already knows whether you're on Windows (`\`) or Linux/macOS (`/`) and lets you join folders with a clean `/`.

**Official Technical Definition:**  
`pathlib.Path` (modern standard since Python 3.4+) provides an **object-oriented** interface to filesystem paths, replacing most string-based `os.path` functions (`os.path.join`, `os.path.exists`, `os.path.splitext`).

```python
from pathlib import Path

data_dir = Path("data") / "reports"   # Clean '/' operator joins paths cross-platform
data_dir.mkdir(parents=True, exist_ok=True)
report = data_dir / "summary.txt"
report.write_text("All systems green.", encoding="utf-8")
print(report.name, report.suffix, report.exists())
```

---

### 3.6 `os`, `sys`, `shutil`, and a First Look at `subprocess`

**Everyday Analogy:**  
- `os`: Talking to the building manager (environment variables, current working directory).
- `sys`: Checking the Python engine's own dashboard (command-line args, Python version, module search path).
- `shutil`: Heavy-duty moving trucks (copying/moving/deleting whole directory trees, zipping archives).
- `subprocess`: Picking up the phone to ask an external program (like `git` or `ls`) to run a job and return its output.

**Official Technical Definitions:**
- **`os`**: Operating system interface (`os.environ.get("API_KEY")`, `os.getcwd()`).
- **`sys`**: Interpreter-specific parameters (`sys.argv`, `sys.version`, `sys.path`, `sys.exit(code)`).
- **`shutil`**: High-level file operations (`shutil.copy2`, `shutil.move`, `shutil.rmtree`, `shutil.make_archive`).
- **`subprocess` *(Intermediate / Handle with Care)*:** Spawns external processes safely. Always use `subprocess.run(["cmd", "arg"], capture_output=True, text=True, check=True)` with a **list of strings** (never `shell=True` with untrusted input, to prevent command injection!).

---

### 3.7 `json`, `csv`, and `tomllib`

**Everyday Analogy:**  
Think of three common ways people share structured data:
- **JSON:** Nested labeled boxes (dictionaries and lists)—the universal language of web APIs.
- **CSV:** A plain spreadsheet table with comma-separated columns.
- **TOML:** A clean, human-friendly settings notebook (used by Python's `pyproject.toml`).

**Official Technical Definitions:**
- **`json`**: Encode/decode JSON (`json.dumps` / `json.loads` for strings; `json.dump` / `json.load` for files).
- **`csv`**: Read and write tabular CSV files (`csv.DictReader`, `csv.DictWriter`). Always open CSV files with `newline=""` so `csv` handles line endings properly.
- **`tomllib` (Python 3.11+)**: Built-in **read-only** TOML parser (`tomllib.load(binary_file)` or `tomllib.loads(text)`). Note: `tomllib.load` requires opening the file in binary mode (`"rb"`).

---

### 3.8 `collections`, `itertools`, and `functools`

**Everyday Analogy:**  
- `collections`: Specialized containers (a tally counter, a double-ended queue, a dictionary with automatic defaults).
- `itertools`: Factory conveyor-belt tools for combining or slicing streams of items without loading everything into RAM.
- `functools`: Power-ups for functions (like remembering previous answers so a slow function doesn't recalculate them).

**Official Technical Definitions:**
- **`collections`**:
  - `Counter`: Counts hashable items (`Counter("banana")` -> `{'a': 3, 'n': 2, 'b': 1}`).
  - `defaultdict(list)`: Automatically creates a default value when a missing key is accessed.
  - `deque`: Fast `O(1)` appends and pops from both left and right ends.
- **`itertools`**: Memory-efficient iterator building blocks (`chain`, `islice`, `batched` [3.12+], `groupby`, `product`).
- **`functools`**: Higher-order function tools (`@lru_cache` / `@cache` for **memoization**—remembering past answers so a slow function doesn't recalculate them, `partial` to pre-fill arguments, `wraps` for writing decorators).

---

### 3.9 `argparse` and CLI Basics (Typer & Click Awareness)

**Everyday Analogy:**  
When you order coffee at a counter, you pass options: *"Latte, `--size large`, `--iced`."* `argparse` is Python's built-in order-taker for terminal commands (`python script.py --count 3`).

**Official Technical Definition:**  
`argparse` is the standard library's command-line option and argument parser. It automatically generates `--help` usage text, validates types, and parses `sys.argv`.

*(In industry, third-party libraries like **Click** and **Typer** build on top of this idea using decorators and type hints for large, ergonomic CLIs—knowing `argparse` first makes both effortless to learn.)*

---

### 3.10 `logging` Basics

**Everyday Analogy:**  
`print()` is shouting into a room—once the message is gone, you can't filter it by urgency or easily redirect it to a file. `logging` is a flight data recorder: every event is stamped with a time, severity level (`DEBUG`, `INFO`, `WARNING`, `ERROR`, `CRITICAL`), and module name, and can be routed to the terminal, a file, or a monitoring service.

**Official Technical Definition:**  
The `logging` module provides a flexible event-logging system with 5 standard severity levels (`DEBUG < INFO < WARNING < ERROR < CRITICAL`). By default, Python logs `WARNING` and above.

```python
import logging

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger(__name__)

logger.debug("Hidden unless level=DEBUG")
logger.info("Server started on port 8000")
logger.warning("Disk usage at 85%")
```

---

### 3.11 `urllib` and `http` Overview

**Everyday Analogy:**  
`urllib` and `http` are the postal service built into Python: they know how to address an envelope (`urllib.parse`), send a letter to a web server (`urllib.request`), and read the status stamp on the reply (`http.HTTPStatus.OK` = `200`).

**Official Technical Definition:**  
- **`urllib.request`**: Basic HTTP/HTTPS client (`urlopen(url)`).
- **`urllib.parse`**: Safely parse and build URLs and query strings (`urlencode`, `urlparse`).
- **`http`**: Defines `HTTPStatus` enum constants (`HTTPStatus.NOT_FOUND == 404`) and low-level `http.client` / `http.server`.  
*(Note: For complex real-world APIs, developers often use third-party `httpx` or `requests`, which are built on these same HTTP concepts.)*

---

### 3.12 File I/O: `open`, Modes, Encoding, and Context Managers

**Everyday Analogy:**  
Opening a file is like checking a book out of a library: you state whether you just want to read it (`"r"`), write a brand-new book (`"w"`), or add notes to the end (`"a"`), what alphabet it uses (`encoding="utf-8"`), and you use a `with` block so the book is **always** returned to the shelf when you're done.

**Official Technical Definition:**  
`open(file, mode='r', encoding=None)` returns a file object:
- **Modes:** `"r"` (read, default), `"w"` (write—**truncates/erases existing file!**), `"a"` (append), `"x"` (exclusive create—fails if file exists), plus `"b"` for binary (`"rb"`, `"wb"`) vs. `"t"` for text (default).
- **Encoding:** Always pass `encoding="utf-8"` for text files! Otherwise, Python uses the OS locale default (which differs between Windows and Linux and causes `UnicodeDecodeError`).
- **Context Manager:** Always wrap `open()` in `with open(...) as f:` so `f.close()` is guaranteed even if an exception occurs.

---

### 3.13 `typing` Preview

**Everyday Analogy:**  
Type hints are like labeling storage bins in your garage: `"Shoes"`, `"Tools"`, `"Holiday Lights"`. Python doesn't lock the bin if you put a hammer in the `"Shoes"` bin at runtime, but your editor (VS Code / PyCharm) and tools like `mypy` or `pyright` will warn you immediately before you even run the code!

**Official Technical Definition:**  
Python is dynamically typed, but PEP 484+ **type annotations** (and the `typing` module) let you document expected types for variables, parameters, and return values. In modern Python (3.10+), built-ins like `list[str]`, `dict[str, int]`, and `int | None` replace older `typing.List`, `typing.Dict`, and `typing.Optional`.

```python
from typing import Any

def greet(name: str, times: int = 1) -> str:
    return (f"Hello, {name}! " * times).strip()

def debug_payload(payload: dict[str, Any]) -> int | None:
    return payload.get("id")
```

---

### 3.14 Reading the Standard Library Documentation and Source

**Everyday Analogy:**  
Don't memorize the whole encyclopedia—learn how to use the index!

**Official Tips for Python 3.13/3.14 Docs (`docs.python.org/3/`):**
1. **Use the Library Reference Index** (`docs.python.org/3/library/`)—every module page starts with a clear summary, examples, and exact parameter signatures.
2. **Watch for version badges:** *"Added in version 3.12"* or *"Deprecated since version 3.13"* tells you immediately what works on your target Python version.
3. **Read the actual stdlib source code:** Many stdlib modules are written in pure Python! You can inspect where a module lives with:
   ```python
   import inspect, pathlib
   print(pathlib.__file__)             # Path to the .py source file
   print(inspect.getsource(pathlib))   # View source directly
   ```

---

## 4. How It Works Under the Hood

> **Deep Dive (Optional):** These notes explain lazy iteration, file buffering, and module caching under the hood—helpful context, though not required to use the standard library effectively.

- **Lazy vs. Eager Built-ins:** `range()`, `zip()`, `enumerate()`, and `itertools` functions are **lazy iterators**—they compute one item at a time on demand using almost zero memory, even for `range(1_000_000_000)`. In contrast, `sorted()` and `list(...)` are **eager**—they materialize all items in memory at once.
- **File Buffering & `with`:** When you write to a file with `f.write(...)`, the OS often holds data in a memory buffer before flushing to disk. Exiting a `with open(...)` block calls `f.__exit__()`, which flushes the buffer and releases the OS file descriptor immediately.
- **Why `import` is fast the second time:** Python caches imported modules in `sys.modules`. The first `import json` loads and compiles the module; subsequent imports in any file simply grab the cached module object from `sys.modules`.

```mermaid
flowchart LR
    Code["Your Python Code"] --> Text["TextIOWrapper (UTF-8)"]
    Text --> Buf["BufferedIOBase (RAM buffer)"]
    Buf --> Raw["RawIOBase (OS file descriptor)"]
    Raw --> Disk["Disk"]
```

---

## 5. Step-by-Step Code Examples

### Example 1: Log Analyzer Using `pathlib`, `collections.Counter`, `json`, and `logging`

```python
import json
import logging
from collections import Counter
from pathlib import Path

logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")

def summarize_events(input_path: Path, output_path: Path) -> dict[str, int]:
    if not input_path.exists():
        logging.error("Input file not found: %s", input_path)
        raise FileNotFoundError(input_path)

    counts: Counter[str] = Counter()
    with input_path.open("r", encoding="utf-8") as f:
        for line in f:
            event = line.strip()
            if event:
                counts[event] += 1

    summary = dict(counts.most_common())
    with output_path.open("w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)

    logging.info("Wrote summary of %d unique events to %s", len(summary), output_path)
    return summary
```

### Example 2: Small CLI Tool with `argparse` and `tomllib`

```python
import argparse
import tomllib
from pathlib import Path

def main() -> None:
    parser = argparse.ArgumentParser(description="Inspect a TOML config file.")
    parser.add_argument("config", type=Path, help="Path to the .toml file")
    parser.add_argument("--section", default="project", help="Top-level section to display")
    args = parser.parse_args()

    with args.config.open("rb") as f:
        data = tomllib.load(f)

    print(data.get(args.section, f"Section {args.section!r} not found"))

if __name__ == "__main__":
    main()
```

> **What does `if __name__ == "__main__":` do?**  
> It checks whether you ran this file directly—as opposed to importing it from another file—and only runs `main()` if you ran it directly.

---

## 6. Common Beginner Mistakes

1. **Omitting `encoding="utf-8"` in `open()`**  
   *Fix:* Always pass `encoding="utf-8"` for text files so your code doesn't crash on emojis or accented characters across different operating systems.
2. **Using `random` for passwords or API tokens**  
   *Fix:* Use `secrets.token_urlsafe()` or `secrets.token_hex()` for anything security-related.
3. **Comparing floats with `==` (e.g., `0.1 + 0.2 == 0.3` is `False`)**  
   *Fix:* Use `math.isclose(a, b)`.
4. **Using `subprocess.run("ls " + user_input, shell=True)`**  
   *Fix:* Pass a list of arguments `["ls", user_input]` without `shell=True` to avoid shell injection vulnerabilities.
5. **Forgetting `newline=""` when opening CSV files**  
   *Fix:* `with open("data.csv", "w", newline="", encoding="utf-8") as f:` prevents blank rows on Windows.
6. **Using naive `datetime.now()` for timestamps stored in databases**  
   *Fix:* Always use `datetime.now(timezone.utc)` so timestamps are unambiguous worldwide.

---

## 7. Real-World Usage

- **Backend Web Services:** `logging` records structured request/error trails; `json` serializes API payloads; `datetime` + `zoneinfo` converts UTC database timestamps to a user's local timezone; `secrets` generates session tokens.
- **Automation & DevOps Scripts:** `pathlib` + `shutil` + `subprocess` automate backups, file cleanup, and running `git` or `docker` commands.
- **Data Engineering:** `csv`, `itertools.batched`, and `collections.Counter` process gigabytes of rows in constant memory without crashing RAM.

---

## 8. Quick Cheat Sheet

| Category | Key Tools / Modules | Primary Use Case |
| :--- | :--- | :--- |
| **Core Built-ins** | `len`, `range`, `sum`, `min`, `max`, `any`, `all`, `abs`, `round`, `sorted`, `zip`, `enumerate` | Everyday iteration, math, pairing, sorting |
| **Introspection** | `type`, `isinstance`, `dir`, `vars`, `help`, `callable`, `getattr` | Inspecting objects & dynamic attribute access |
| **Numbers & Security** | `math`, `statistics`, `random`, `secrets` | Math/stats, simulations vs. crypto-safe tokens |
| **Time & Zones** | `datetime`, `zoneinfo.ZoneInfo`, `time` | Aware timestamps, timezones, `perf_counter` |
| **Files & OS** | `pathlib.Path`, `os`, `sys`, `shutil`, `subprocess` | Paths, env vars, file trees, external commands |
| **Data Formats** | `json`, `csv`, `tomllib` | API JSON, spreadsheets, reading TOML configs |
| **Power Modules** | `collections`, `itertools`, `functools` | `Counter`, `deque`, lazy pipelines, `@cache` |
| **CLIs & Logs** | `argparse`, `logging` | Terminal flags (`--help`) & leveled app logs |
| **Web & Types** | `urllib`, `http`, `typing` | Basic HTTP requests/statuses & type annotations |
| **File I/O** | `with open(p, mode, encoding="utf-8")` | Safe, auto-closing file reading and writing |

---

## 9. Practice Exercises

1. **Top-3 Word Counter:** Read a text file using `pathlib.Path.read_text(encoding="utf-8")`, normalize words to lowercase, count them with `collections.Counter`, and print the 3 most common words.
2. **CSV to JSON Converter:** Write a script using `csv.DictReader` and `json.dump` that reads a `users.csv` file and writes a formatted `users.json` file.
3. **Timezone Meeting Planner:** Given a UTC `datetime`, print what time it is in `"America/New_York"`, `"Europe/London"`, and `"Asia/Tokyo"` using `zoneinfo.ZoneInfo`.
4. **CLI Password Generator:** Use `argparse` and `secrets` to build a command-line tool `genpass.py --length 16` that prints a cryptographically secure random token.

<details>
<summary>Sample Solution for Exercise 4</summary>

```python
import argparse
import secrets
import string

def generate_password(length: int) -> str:
    alphabet = string.ascii_letters + string.digits + "!@#$%^&*"
    return "".join(secrets.choice(alphabet) for _ in range(length))

def main() -> None:
    parser = argparse.ArgumentParser(description="Generate a secure random password.")
    parser.add_argument("--length", type=int, default=16, help="Password length")
    args = parser.parse_args()
    if args.length < 8:
        parser.error("--length must be at least 8")
    print(generate_password(args.length))

if __name__ == "__main__":
    main()
```

</details>

---

## 10. Mastery Checkpoint

Before moving on to Phase 2, verify you can answer these without looking back:
- [ ] Why should you use `isinstance(x, int)` instead of `type(x) == int`, and `zip(..., strict=True)` instead of plain `zip(...)`?
- [ ] Why is `random` unsafe for generating password-reset tokens, and what module should you use instead?
- [ ] Why is `pathlib.Path` preferred over `os.path`, and `datetime.now(timezone.utc)` preferred over `datetime.now()`?
- [ ] What happens if you open an existing file with mode `"w"`, and why should you always specify `encoding="utf-8"`?
- [ ] Why is `subprocess.run([...])` with a list safer than `subprocess.run("...", shell=True)`?
- [ ] What is the difference between `print()` and `logging`, and what are the 5 standard logging levels?
