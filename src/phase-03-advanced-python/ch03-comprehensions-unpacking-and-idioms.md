# Chapter 3: Comprehensions, Unpacking and Pythonic Idioms

> **Navigation:** [← Chapter 2: Generators](./ch02-generators.md) | [Phase 3 Home](./README.md) | [Chapter 4: Modules, Packages and the Import System →](./ch04-modules-packages-and-import-system.md)

---

## 1. Introduction

Imagine two cooks preparing a salad. Cook A grabs a bowl, picks up one tomato at a time, slices it, checks if it's ripe, and drops it into the bowl—repeating boilerplate steps over and over. Cook B uses a kitchen prep station where ingredients flow smoothly through a slicer, a strainer, and straight into the serving bowl in one clean motion.

In Python, **comprehensions**, **unpacking**, and **Pythonic idioms** are that clean prep station. They let you transform, filter, destructure, and combine data in ways that are concise, fast, and immediately readable to any experienced Python developer.

Mastering these tools—along with knowing *where to stop* before code becomes "too clever"—is what separates code that merely runs in Python from code that feels genuinely **Pythonic**.

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **Iterables & Iterators** ([Chapter 1](./ch01-iterables-and-iterators.md)) — how `for` loops, `enumerate`, `zip`, and lazy iteration work.
- **Generators** ([Chapter 2](./ch02-generators.md)) — how `yield` suspends execution and produces values on demand.
- **Lists, Tuples, Sets, and Dicts** ([Phase 1](../phase-01-programming-fundamentals/README.md)) — core Python collection types.

---

## 3. Simple Point-by-Point Explanations

### 3.1 List, Dict, and Set Comprehensions

**Everyday Analogy:** A comprehension is like a **recipe card on an assembly line**: *"Take every item from this crate, keep only the ripe ones, slice them, and pack them into a box."* Instead of writing 4 lines of loop scaffolding (`result = []`, `for ...:`, `if ...:`, `result.append(...)`), you state the transformation directly.

**Technical Definition:** A **comprehension** is a syntactic expression that builds a new `list`, `dict`, or `set` from any iterable in a single expression:

- **List comprehension:** `[expr for item in iterable]`
- **Set comprehension:** `{expr for item in iterable}` (automatically deduplicates)
- **Dict comprehension:** `{key_expr: val_expr for item in iterable}`

```python
numbers = [1, 2, 2, 3, 4]

squares = [n * n for n in numbers]                  # [1, 4, 4, 9, 16]
unique_squares = {n * n for n in numbers}           # {1, 4, 9, 16}
square_map = {n: n * n for n in numbers}            # {1: 1, 2: 4, 3: 9, 4: 16}
```

> **Note:** There is **no tuple comprehension**. Writing `(n * n for n in numbers)` creates a **generator expression** (see Section 3.4). To build a tuple, pass a generator expression to `tuple(...)`: `tuple(n * n for n in numbers)`.

> **Deep Dive (Optional / Skim for Now): PEP 709 Inlined Comprehensions (Python 3.12+)**
> Before Python 3.12, every comprehension compiled into a hidden anonymous function and called it on every evaluation. Starting in **Python 3.12+ (PEP 709)**, list, dict, and set comprehensions are **inlined** directly into the surrounding bytecode—eliminating the function-call overhead while still keeping the loop variable isolated in its own scope so it never leaks out.

---

### 3.2 Nested Comprehensions and Readability Limits

**Everyday Analogy:** Think of reading a **table of contents**: outer section first, then inner subsection. Nested comprehensions follow the exact same top-to-bottom order as regular nested `for` loops.

**Technical Definition:** A comprehension can have multiple `for` clauses. They are evaluated **left to right**, matching the nesting order of standard `for` loops from top to bottom:

```python
matrix = [
    [1, 2, 3],
    [4, 5, 6],
]

# Reading order: outer loop first (for row in matrix), inner loop second (for num in row)
flat = [num for row in matrix for num in row]
# Equivalent to:
# flat = []
# for row in matrix:
#     for num in row:
#         flat.append(num)
```

Compare **flattening** (two `for` clauses in one comprehension) with **building a 2D structure** (a comprehension *inside* the output expression):

```python
# Builds a 3x4 grid of zeros (each row is a separate list)
grid = [[0 for _ in range(4)] for _ in range(3)]
```

**Readability Limits:**
Just because you *can* nest 3 loops and 2 conditions in one comprehension doesn't mean you *should*.
- **Rule of thumb:** At most **2 `for` clauses** and **1 `if` filter**.
- If a comprehension wraps across 3+ lines or makes you pause for more than 2 seconds to trace, rewrite it as a clean `for` loop or a small helper function.

---

### 3.3 Conditional Clauses and the Walrus Operator (`:=`)

**Everyday Analogy:** There are two places you can make a decision on an assembly line:
1. **At the gate (filter `if`):** *"Only let ripe apples onto the belt."*
2. **At the labeling station (ternary `if/else`):** *"Every apple gets packed, but label green ones `'tart'` and red ones `'sweet'`."*

**Technical Definition:**

1. **Filter clause (`if` at the end):** Keeps only items where the condition is truthy.
2. **Conditional expression (`a if cond else b` at the start):** Transforms *every* item into one of two values.

```python
nums = [-2, -1, 0, 1, 2, 3]

# 1. Filter: only keep positives
positives = [n for n in nums if n > 0]                 # [1, 2, 3]

# 2. Transform (ternary): clamp negatives to 0
clamped = [n if n > 0 else 0 for n in nums]            # [0, 0, 0, 1, 2, 3]
```

**The Walrus Operator (`:=`, Assignment Expression, PEP 572):**
Sometimes you compute an expensive value to *filter* on it, and you also want that computed value in the *output*. Without `:=`, you'd have to call the function twice.

```python
raw_lines = ["  alice  ", "", "   ", "bob\n"]

# Compute stripped once, filter out empty strings, and keep the stripped value
cleaned = [clean for line in raw_lines if (clean := line.strip())]
# ['alice', 'bob']
```

> **Gotcha with `:=` in comprehensions:** While the loop variable (`line`) stays isolated inside the comprehension, a variable bound with `:=` (`clean`) **binds in the enclosing scope** (the function or module containing the comprehension). Avoid reusing `clean` accidentally afterward!

---

### 3.4 Generator Expressions vs List Comprehensions

**Everyday Analogy:**
- A **list comprehension** `[...]` is like **printing an entire 500-page book** before reading page 1—you need shelf space for all 500 pages right now.
- A **generator expression** `(...)` is like a **Kindle**: it renders only the single page you are currently reading, using almost zero memory.

**Technical Definition:**
- `[expr for x in it]` builds the **entire list in memory immediately** (eager evaluation).
- `(expr for x in it)` returns a **generator object** that computes each item **lazily on demand** ($O(1)$ memory).

```python
# Eager: allocates a list of 1,000,000 ints in RAM
total_eager = sum([x * x for x in range(1_000_000)])

# Lazy: computes one square at a time, ~100 bytes of memory!
total_lazy = sum(x * x for x in range(1_000_000))
```

Notice that when a generator expression is the **only argument** to a function like `sum()`, `any()`, `all()`, `max()`, `min()`, or `",".join(...)`, Python lets you omit the extra parentheses!

**When to choose which:**
- Use a **generator expression** when you only iterate once (aggregations, streaming large files, `any()`/`all()` short-circuiting).
- Use a **list comprehension** when you need random indexing (`items[3]`), `len(items)`, or multiple passes over the data.

---

### 3.5 Sequence Unpacking and Nested Unpacking

**Everyday Analogy:** Sequence unpacking is like **opening a compartmentalized bento box**: instead of reaching into `box[0]`, `box[1]`, `box[2]` by index numbers, you lift the lid and assign each compartment directly to a meaningful name.

**Technical Definition:** **Sequence (iterable) unpacking** assigns elements from *any* iterable (tuple, list, string, generator, `dict.items()`) on the right-hand side to a matching structure of target names on the left-hand side.

```python
# Basic unpacking
host, port = ("localhost", 8080)

# Classic Python swap (tuple packing on right, unpacking on left)
a, b = 10, 20
a, b = b, a  # a is 20, b is 10

# Nested unpacking
city, (lat, lon) = ("Tokyo", (35.6762, 139.6503))
```

If the number of items does not match the targets, Python raises `ValueError: too many values to unpack` or `not enough values to unpack`.

---

### 3.6 Extended Unpacking with `*rest`

**Everyday Analogy:** Imagine dealing a hand of cards: *"Give the first card to Alice, the last card to Bob, and put everything in between into the middle pile."*

**Technical Definition:** Prefixing one target variable with `*` (PEP 3132) captures **zero or more** remaining elements into a **`list`** (always a `list`, even if the source was a tuple or if zero items matched).

```python
first, *middle, last = (10, 20, 30, 40, 50)
# first = 10, middle = [20, 30, 40], last = 50

head, *tail = [1]
# head = 1, tail = []  (still a list!)

# Discard unwanted middle items cleanly with *_
header, *_, footer = ["=== START ===", "row1", "row2", "=== END ==="]
```

**Rule:** You can have **at most one** `*target` per unpacking level.

---

### 3.7 `**` Dict Unpacking

**Everyday Analogy:** `**` is like **pouring the contents of a labeled spice rack** onto a counter or into another jar—every `key=value` pair gets unpacked by name.

**Technical Definition:**
1. **In function calls:** `func(**mapping)` unpacks a dictionary's string keys and values as **keyword arguments**.
2. **In dict literals:** `{**d1, **d2}` unpacks key-value pairs into a new dictionary (later keys overwrite earlier ones).

```python
def create_user(name: str, role: str = "viewer", active: bool = True) -> dict:
    return {"name": name, "role": role, "active": active}

payload = {"name": "Maya", "role": "admin"}
user = create_user(**payload)  # Equivalent to create_user(name="Maya", role="admin")
```

> **Note:** Unlike `*rest`, `**rest` is **not** allowed on the left-hand side of `=` (`{**rest} = d` is a `SyntaxError`). However, `**rest` *is* supported inside `match`/`case` mapping patterns (Section 3.12).

---

### 3.8 `*` in Function Calls and Literals

**Everyday Analogy:** `*` in an expression is the **unboxer**: it takes a packed box (a list, tuple, set, or generator) and spills its individual items right where they stand.

**Technical Definition (PEP 448):**
- **In function calls:** `func(*iterable)` passes each element as a separate positional argument.
- **In literals:** `[*a, 0, *b]`, `(*a, *b)`, and `{*a, *b}` unpack iterables inline when building a new `list`, `tuple`, or `set`.

```python
args = [1, 2, 3]
print(*args, sep="-")           # 1-2-3  (passed as 3 separate positional args)

part1 = [1, 2]
part2 = [3, 4]
combined = [0, *part1, *part2]  # [0, 1, 2, 3, 4]
unique = {*"hello", *"world"}   # {'h', 'e', 'l', 'o', 'w', 'r', 'd'}
```

---

### 3.9 Unpacking in `for` Loops

**Everyday Analogy:** Instead of receiving a sealed envelope on every iteration and opening it inside the loop body, Python opens the envelope *right in the `for` header*.

**Technical Definition:** Any valid unpacking pattern (including nested and `*rest` patterns) can be used as the target of a `for` loop:

```python
users = [
    ("alice", ("admin", "read", "write")),
    ("bob", ("viewer", "read")),
]

for username, (role, *permissions) in users:
    print(f"{username} [{role}]: {permissions}")

# Also standard with enumerate(), zip(), and dict.items():
for idx, (key, val) in enumerate({"a": 1, "b": 2}.items(), start=1):
    print(f"{idx}. {key} = {val}")
```

---

### 3.10 Dict Merging Idioms

**Everyday Analogy:** Suppose you have a **default settings sheet** and a **user overrides sheet**. How you combine them depends on whether you want a fresh combined sheet, to scribble updates onto the original, or to stack transparent sheets on top of each other.

**Technical Definition:** Python offers four idiomatic ways to combine dictionaries:

| Idiom | Mutates Original? | Python Version | Best Use Case |
| :--- | :---: | :---: | :--- |
| `d1 \| d2` | No (new dict) | 3.9+ (PEP 584) | Cleanest way to merge into a new dict |
| `d1 \|= d2` | Yes (in-place) | 3.9+ | Updating an existing dict cleanly |
| `{**d1, **d2}` | No (new dict) | 3.5+ | Adding extra literal keys inline: `{**d1, "debug": True}` |
| `d1.update(d2)` | Yes (in-place) | All | Classic in-place update (returns `None`) |
| `ChainMap(d2, d1)` | No (view) | All | Zero-copy layered lookup (CLI flags → env → defaults) |

> **Note:** `collections.ChainMap` (covered in depth in Chapter 7) layers multiple dicts for lookup without copying them.

```python
defaults = {"host": "localhost", "port": 8000, "debug": False}
overrides = {"port": 9000, "debug": True}

# Python 3.9+ dict union operator (right-hand side wins on key collisions)
config = defaults | overrides
# {'host': 'localhost', 'port': 9000, 'debug': True}
```

---

### 3.11 Parameter Patterns for Clean APIs

**Everyday Analogy:** Think of a **USB-C port vs labeled screw terminals**. Some inputs are obvious by position (`connect("127.0.0.1", 8080)`), while optional flags (`timeout=5.0, verify_ssl=True`) are dangerous if passed without names because nobody remembers whether the 4th boolean means `verify_ssl` or `retry`.

**Technical Definition:** Python function signatures use `/` and `*` to enforce how callers pass arguments:

```
def func(pos_only1, pos_only2, /, standard1, *args, kw_only1, kw_only2=True, **kwargs):
         ^^^^^^^^^^^^^^^^^^^^^     ^^^^^^^^^  ^^^^^  ^^^^^^^^^^^^^^^^^^^^^^^  ^^^^^^^^
         Positional-only (3.8+)    Pos or Kw  Extra  Keyword-only (3.0+)      Extra Kw
                                              Pos                             
```

```python
def request(
    method: str,
    url: str,
    /,                  # Everything BEFORE / is positional-only
    *,                  # Everything AFTER * is keyword-only
    timeout: float = 5.0,
    retries: int = 3,
) -> None:
    ...

request("GET", "https://api.example.com", timeout=2.0)   # Valid
# request(method="GET", url="...")                       # TypeError!
# request("GET", "https://api.example.com", 2.0)         # TypeError!
```

**Why this matters for API design:**
- **Positional-only (`/`)** lets you rename parameters later without breaking callers, and prevents `**kwargs` collisions.
- **Keyword-only (`*`)** makes call sites self-documenting and prevents callers from passing `True, False, 3` in the wrong order.

---

### 3.12 Structural Pattern Matching as Destructuring (`match` / `case`)

**Everyday Analogy:** Imagine a **mail sorting machine** at a post office. It doesn't just check a zip code—it inspects the *shape* of the package: *"If it's a flat envelope with a return address, put the address in `sender`; if it's a box with 3 items inside, unpack all 3 items."*

**Technical Definition:** Introduced in Python 3.10 (PEP 634), `match` / `case` is **structural pattern matching**: it simultaneously checks the **type/shape** of a value and **destructures** (unpacks) its parts into variables.

```python
def handle_event(event: dict | list) -> str:
    match event:
        # Mapping pattern: matches dicts containing at least these keys (extra keys allowed!)
        case {"type": "http", "method": "GET" | "HEAD", "path": path}:
            return f"Read request to {path}"

        case {"type": "http", "method": method, "status": code, **rest} if code >= 500:
            return f"Server error {code} on {method}, extra={rest}"

        # Sequence pattern with *rest
        case ["batch", first, *others]:
            return f"Batch starting with {first}, +{len(others)} more"

        case _:
            return "Unknown event"
```

**Key rules to remember:**
- **Mapping patterns** (`{"a": x}`) match **sub-dictionaries**—extra keys in the dict are ignored unless you explicitly forbid them or capture them with `**rest`.
- **OR patterns** (`"GET" | "HEAD"`) match either value.
- **Guards** (`if code >= 500`) run *after* the pattern matches and variables are bound.
- **Gotcha:** A bare name like `case RED:` **always matches** and binds `RED` as a local variable! Use dotted names (`case Color.RED:`) to match against constants/enums.

---

### 3.13 Idiomatic (Pythonic) Code and `import this`

**Everyday Analogy:** Every language has an accent. You can speak English using word-for-word translations from another language and be understood, or you can speak naturally. Writing **Pythonic** code means using Python's built-in idioms so your code reads like native Python.

Running `import this` in Python prints **The Zen of Python** by Tim Peters—19 guiding aphorisms. The most practical ones for daily backend work:

| Zen Principle | What It Means in Practice |
| :--- | :--- |
| *"Readability counts."* | Clear names and simple structure beat clever one-liners. |
| *"Explicit is better than implicit."* | Avoid magic side effects; use keyword-only flags. |
| *"Flat is better than nested."* | Use early `return`s and guard clauses instead of 5 levels of `if`. |
| *"Errors should never pass silently."* | Never write `except: pass` without logging or re-raising. |
| *"There should be one—and preferably only one—obvious way to do it."* | Use `enumerate()`, `zip()`, `with`, and comprehensions. |

**EAFP vs LBYL:**
- **LBYL (Look Before You Leap):** Check conditions first (`if key in d: val = d[key]`).
- **EAFP (Easier to Ask for Forgiveness than Permission):** Try the operation and handle the exception (`try: val = d[key] except KeyError: ...`). Python favors **EAFP** (or `d.get(key)`), especially when checking-then-acting could cause race conditions (e.g., checking if a file exists before opening it).

**Essential Pythonic Habits:**
- Test truthiness directly: `if items:` instead of `if len(items) > 0:`.
- Compare singletons with `is`: `if x is None:` instead of `if x == None:`.
- Check types with `isinstance(x, int)` instead of `type(x) == int`.

---

### 3.14 Anti-Patterns and Code Smells

Knowing what *not* to write is just as important as knowing the idioms:

| Anti-Pattern (Don't Do This) | Why It's a Problem | Pythonic Fix |
| :--- | :--- | :--- |
| `def add(item, target=[]):` | Mutable default is created **once** at `def` time and shared across all calls! | `def add(item, target=None): target = [] if target is None else target` |
| `for i in range(len(items)):` | Verbose, error-prone manual indexing. | `for i, item in enumerate(items):` |
| `[print(x) for x in items]` | Builds a useless list of `None`s in memory just for a side effect. | `for x in items: print(x)` |
| `s = ""; for w in words: s += w` | Repeated string allocations ($O(n^2)$ worst case). | `s = "".join(words)` |
| `for x in items: items.remove(x)` | Mutating a list while iterating skips elements! | `items = [x for x in items if keep(x)]` |
| `except: pass` | Swallows `KeyboardInterrupt`, `SystemExit`, and real bugs silently. | Catch specific exceptions: `except ValueError as exc: logger.warning(...)` |

---

## 4. Visual Flow: Comprehensions & Structural Unpacking

```mermaid
flowchart LR
    subgraph Comp["Comprehension vs Generator Pipeline"]
        Src["Iterable Source"] --> Filter{"if condition?"}
        Filter -- "False" --> Skip["Skip Item"]
        Filter -- "True" --> Walrus["Optional ':=' bind"]
        Walrus --> Trans["Transform Expression"]
        Trans -->|"List '[...]' / Dict / Set"| Eager["Allocated in RAM immediately"]
        Trans -->|"Generator '(...)'"| Lazy["Yielded lazily one-by-one"]
    end

    subgraph Unpack["Destructuring & Unpacking"]
        Data["Incoming Data: (id, *tags, meta)"] --> Match{"Sequence or Mapping?"}
        Match -- "Sequence" --> Seq["first, *rest, last = seq"]
        Match -- "Mapping" --> Map["case {'type': t, **extra}:"]
    end
```

---

## 5. Practical Examples

### Example 1: Config Layering & Clean API Signature

```python
from collections import ChainMap

def build_db_url(
    driver: str,
    host: str,
    /,
    *,
    port: int = 5432,
    database: str = "app",
    ssl: bool = True,
) -> str:
    scheme = f"{driver}+ssl" if ssl else driver
    return f"{scheme}://{host}:{port}/{database}"

env_overrides = {"port": 6432}
cli_overrides = {"ssl": False}
defaults = {"port": 5432, "database": "prod", "ssl": True}

# Zero-copy layered lookup: CLI > Env > Defaults
effective = ChainMap(cli_overrides, env_overrides, defaults)

# Unpack only the keys build_db_url expects
url = build_db_url("postgresql", "db.internal", **effective)
assert url == "postgresql://db.internal:6432/prod"
```

### Example 2: Log Processing with Walrus `:=` and `match`/`case`

```python
raw_events = [
    "2026-01-01 INFO user=42 login",
    "   ",
    "2026-01-01 ERROR user=99 timeout=5000ms",
]

# Clean and split non-empty lines in one pass using walrus :=
parsed = [
    parts
    for line in raw_events
    if (clean := line.strip()) and (parts := clean.split())
]

for event in parsed:
    match event:
        case [date, "ERROR", user, *details]:
            print(f"ALERT on {date} for {user}: {' '.join(details)}")
        case [date, "INFO", *_]:
            print(f"OK on {date}")
```

---

## 6. Common Pitfalls & Edge Cases

1. **Expecting `(x for x in items)` to be a tuple:** It's a generator! Calling `len((x for x in items))` raises `TypeError: object of type 'generator' has no len()`.
2. **Reusing a generator expression twice:** The second loop yields nothing because the generator is already exhausted.
3. **Dict comprehension key collisions:** `{x % 2: x for x in [1, 2, 3, 4]}` silently overwrites earlier keys, leaving `{1: 3, 0: 4}`.
4. **`match`/`case` variable capture trap:** Writing `case EXPECTED_STATUS:` does *not* compare against `EXPECTED_STATUS`—it creates a new local variable named `EXPECTED_STATUS` and matches anything! Always use a dotted attribute (`Status.OK`) or a guard (`case status if status == EXPECTED_STATUS:`).

---

## 7. Quick Reference Table

| Goal | Idiomatic Python |
| :--- | :--- |
| Transform & filter into a list | `[f(x) for x in items if cond(x)]` |
| Deduplicate while transforming | `{f(x) for x in items}` |
| Invert a 1-to-1 dictionary | `{v: k for k, v in d.items()}` |
| Stream sum without building a list | `sum(f(x) for x in items)` |
| Grab first, last, and middle | `first, *middle, last = items` |
| Merge dicts into a new dict (3.9+) | `merged = defaults \| overrides` |
| Enforce positional / keyword args | `def f(pos, /, *, kw=1):` |
| Destructure nested JSON/dicts | `match data: case {"id": uid, **rest}:` |

---

## 8. Practice Exercises

1. **Dict Inversion & Filtering:** Given `scores = {"alice": 92, "bob": 58, "carol": 85}`, write a single dict comprehension that keeps only passing scores (`>= 60`) and converts names to uppercase.
2. **Extended Unpacking:** Given `record = ("HTTP", 200, "application/json", "gzip", b"...")`, unpack the protocol, status code, middle headers into `headers`, and body in one line.
3. **Clean API + `match`/`case`:** Write a function `route(req: dict) -> str` using `match`/`case` that handles `{"method": "GET", "path": "/health"}`, `{"method": "POST", "path": path, "body": dict() as body}`, and a fallback `case _:`. *(Hint: `dict() as body` matches any `dict` value and captures it into `body`.)*

<details>
<summary>Show Solutions</summary>

```python
# 1. Dict comprehension with filter
scores = {"alice": 92, "bob": 58, "carol": 85}
passing = {name.upper(): score for name, score in scores.items() if score >= 60}
assert passing == {"ALICE": 92, "CAROL": 85}

# 2. Extended unpacking
record = ("HTTP", 200, "application/json", "gzip", b"...")
proto, status, *headers, body = record
assert headers == ["application/json", "gzip"]

# 3. Structural pattern matching
def route(req: dict) -> str:
    match req:
        case {"method": "GET", "path": "/health"}:
            return "200 OK"
        case {"method": "POST", "path": path, "body": dict() as body}:  # 'dict() as body' captures a dict into 'body'
            return f"POST to {path} with {len(body)} fields"
        case _:
            return "404 Not Found"
```

</details>

---

## 9. Mastery Checkpoint

Before moving on to Chapter 4, verify you can answer "Yes" to every question below:

- [ ] Can I write list, dict, and set comprehensions and explain why `(x for x in it)` is a generator, not a tuple?
- [ ] Do I know the left-to-right reading order of nested comprehensions and when to stop nesting for readability?
- [ ] Can I explain the difference between a filter `if`, a ternary `if/else`, and the walrus operator `:=` inside a comprehension?
- [ ] Can I unpack sequences with `*rest`, unpack dicts with `**`, merge dicts with `|`, and design APIs with `/` and `*`?
- [ ] Can I destructure dicts and sequences with `match`/`case` and spot common anti-patterns like mutable defaults?

---

> **Next:** [Chapter 4: Modules, Packages and the Import System →](./ch04-modules-packages-and-import-system.md)
