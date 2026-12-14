# Chapter 1: Iterables and Iterators

> **Navigation:** [← Phase 2 Capstone](../phase-02-objects-data-model-internals/capstone-project.md) | [Phase 3 Home](./README.md) | [Chapter 2: Generators →](./ch02-generators.md)

---

## 1. Introduction

Almost every Python program spends a lot of time walking through data one item at a time: lines in a log file, rows from a database query, tokens streamed from an LLM, or records in a JSON array. When you write `for item in items:`, Python does something remarkably clean under the hood—it does not care whether `items` is a `list`, a `dict`, a `str`, an open file, or a custom stream over a network socket.

That uniformity is powered by Python's **iteration protocol**—a small, two-method contract (`__iter__` and `__next__`) that separates *the collection you want to walk through* (**iterable**) from *the cursor tracking where you currently are* (**iterator**).

Understanding this protocol unlocks:
- Why some objects can be looped over multiple times (`list`, `tuple`, `range`) while others silently run dry after one pass (files, `zip`, `map`, generators).
- How **lazy iteration** lets you process gigabytes of data in $O(1)$ memory (*constant memory, regardless of size*).
- How to wield `itertools`—Python's C-speed standard-library toolkit for building data pipelines without temporary lists.
- How `collections.abc` and the legacy `__getitem__` protocol fit into Python's type system.

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **Loops and built-in collections** (Phase 1) — `for` loops, `list`, `tuple`, `dict`, `set`, `range`.
- **Classes and dunder methods** (Phase 2, [Chapter 1](../phase-02-objects-data-model-internals/ch01-oop-fundamentals.md) & [Chapter 3](../phase-02-objects-data-model-internals/ch03-the-python-data-model.md)) — `__init__`, `__len__`, `__getitem__`, and how Python invokes special methods.
- **Exceptions** (Phase 1) — `try` / `except` / `raise`.

---

## 3. Simple Point-by-Point Explanations

### 3.1 Iterable vs. Iterator

**Everyday Analogy:** Think of a **book** versus a **bookmark**.
- A **book** (an **iterable**) holds all the pages. You can read it today, hand it to a friend to read from page 1 tomorrow, or place three different bookmarks in it at the same time so three people can read at different paces.
- A **bookmark** (an **iterator**) remembers *one specific current position* in that book. Each time you ask it for the next page, it gives you that page and moves forward by one. Once the bookmark reaches the back cover, it is finished—it cannot rewind on its own.

**Technical Definition (Python 3.13 / 3.14):**
- An **iterable** is any object capable of returning an iterator when passed to `iter(obj)`. Practically, it implements `__iter__()` (or the legacy `__getitem__()` sequence protocol).
- An **iterator** is an object that represents a stream of data and remembers its state during iteration. It implements **both** `__iter__()` (returning `self`) and `__next__()` (returning the next item or raising `StopIteration`).

```python
nums = [10, 20, 30]         # Iterable (the book)

it1 = iter(nums)            # Iterator #1 (bookmark A)
it2 = iter(nums)            # Iterator #2 (bookmark B)

print(next(it1))            # 10
print(next(it1))            # 20
print(next(it2))            # 10  (independent position!)
print(iter(it1) is it1)     # True (an iterator's __iter__ returns self)
```

> **Key Rule:** Every **iterator** is also an **iterable** (because it has `__iter__`), so you can pass an iterator directly to a `for` loop. However, most **iterables** (like `list`, `str`, `dict`, `range`) are **not** iterators—they create a *fresh* iterator each time you call `iter()`.

---

### 3.2 The Iteration Protocol: `__iter__` and `__next__`

**Everyday Analogy:** Imagine a **vending machine** with a "Start / Reset" button (`__iter__`) and a "Dispense Next Item" lever (`__next__`). Calling `for x in machine:` first presses the Start button to get a dispenser, then pulls the Dispense lever repeatedly until the machine signals "Empty!" (`StopIteration`).

**Technical Definition (Python 3.13 / 3.14):**
When Python executes `for item in obj:`, it performs these exact steps:
1. Calls `iterator = iter(obj)` (which invokes `obj.__iter__()`).
2. Repeatedly calls `next(iterator)` (which invokes `iterator.__next__()`).
3. Assigns each returned value to `item` and runs the loop body.
4. Catches `StopIteration` silently and exits the loop cleanly.

```mermaid
flowchart TD
    A["for item in obj"] --> B["it = iter(obj)"]
    B --> C["Call next(it)"]
    C --> D{"StopIteration raised?"}
    D -- "No" --> E["Bind value to item and run loop body"]
    E --> C
    D -- "Yes" --> F["Exit loop cleanly"]
```

You can write the exact equivalent of a `for` loop using `while True`:

```python
colors = ["red", "green", "blue"]
it = iter(colors)

while True:
    try:
        color = next(it)
    except StopIteration:
        break
    print(color)
```

---

### 3.3 `StopIteration`

**Everyday Analogy:** `StopIteration` is the **"End of Tape" click** on an old cassette player—not a broken machine, just the normal signal that there are no more tracks left.

**Technical Definition (Python 3.13 / 3.14):**
`StopIteration` is a built-in exception (subclass of `Exception`) raised by `__next__()` to signal that an iterator has no more items to produce. Once an iterator raises `StopIteration`, **every subsequent call to `next()` must continue raising `StopIteration`**—an iterator never resets or wraps around on its own.

```python
it = iter([1, 2])
print(next(it))   # 1
print(next(it))   # 2
print(next(it))   # Raises StopIteration
```

> **Caution:** Never let `StopIteration` escape accidentally from inside a generator or `__next__` when you did not mean to end iteration—and never catch `Exception` blindly around `next()` thinking it only catches errors; `StopIteration` inherits from `Exception`.

---

### 3.4 `iter()` with a Sentinel and `next()` with a Default

Both `iter()` and `next()` have a lesser-known second argument that makes everyday code much cleaner.

#### Two-Argument `iter(callable, sentinel)`

**Everyday Analogy:** Think of a **security guard checking IDs at a gate** until someone shows the secret "STOP" badge (`sentinel`). You don't know how many people will arrive, only when to stop.

**Technical Definition (Python 3.13 / 3.14):**
`iter(callable_obj, sentinel)` returns a `callable_iterator`. On each `next()`, it calls `callable_obj()` with **zero arguments**:
- If the result `== sentinel`, it raises `StopIteration`.
- Otherwise, it yields the result.

```python
from functools import partial

# Read a binary file in fixed 4 KiB chunks until b"" (EOF)
with open("data.bin", "rb") as f:
    for chunk in iter(partial(f.read, 4096), b""):
        process(chunk)
```

This avoids clunky `while True: chunk = f.read(4096); if not chunk: break` boilerplate.

#### Two-Argument `next(iterator, default)`

**Everyday Analogy:** Asking a librarian for the next book on a shelf, with the instruction: *"If the shelf is empty, just hand me `None` instead of sounding the alarm."*

**Technical Definition (Python 3.13 / 3.14):**
`next(iterator, default)` returns `default` instead of raising `StopIteration` when the iterator is exhausted.

```python
it = iter(["first"])
print(next(it, "fallback"))  # 'first'
print(next(it, "fallback"))  # 'fallback' (no StopIteration!)

# Common idiom: get the first matching item or None
users = [{"id": 1, "active": False}, {"id": 2, "active": True}]
first_active = next((u for u in users if u["active"]), None)
print(first_active)  # {'id': 2, 'active': True}
```

---

### 3.5 Custom Iterators

**Everyday Analogy:** Building your own **ticket dispenser** at a deli counter: each pull gives the next number (`1`, `2`, `3`...) until the roll runs out at `max_num`.

**Technical Definition (Python 3.13 / 3.14):**
To create a custom iterator class, implement:
- `__iter__(self)` → returns `self`.
- `__next__(self)` → updates internal state and returns the next value, or raises `StopIteration` when done.

```python
class Countdown:
    """Count down from start to 1."""

    def __init__(self, start: int) -> None:
        self.current = start

    def __iter__(self) -> "Countdown":
        return self

    def __next__(self) -> int:
        if self.current <= 0:
            raise StopIteration
        value = self.current
        self.current -= 1
        return value


for n in Countdown(3):
    print(n)  # 3, 2, 1
```

#### Separating the Iterable from the Iterator (Reusable Containers)

Notice a limitation above: if you loop over the *same* `Countdown(3)` object twice, the second loop prints nothing because `self.current` is already `0`. To make a **reusable iterable** (like `list` or `range`), keep the data/config in the iterable class and return a *new* iterator instance from `__iter__()`:

```python
class CountdownRange:
    """Reusable iterable that produces fresh Countdown iterators."""

    def __init__(self, start: int) -> None:
        self.start = start

    def __iter__(self) -> Countdown:
        return Countdown(self.start)


cr = CountdownRange(3)
print(list(cr))  # [3, 2, 1]
print(list(cr))  # [3, 2, 1] — works every time!
```

---

### 3.6 Lazy Iteration

**Everyday Analogy:** Compare **downloading an entire 4K movie before watching frame 1** (eager) versus **streaming it frame by frame as you watch** (lazy). Streaming starts immediately and uses a tiny fixed buffer in memory, even if the movie is 10 hours long.

**Technical Definition (Python 3.13 / 3.14):**
**Lazy iteration** means computing or fetching the next value **only when `next()` is called**, rather than materializing all values upfront in a `list` or `tuple`.

```python
# Eager: allocates a list of 10,000,000 integers in RAM (~80+ MB)
eager = [x * x for x in range(10_000_000)]

# Lazy: range() and map() compute each square on demand (~48 bytes!)
lazy = map(lambda x: x * x, range(10_000_000))
```

In Python 3, `range()`, `map()`, `filter()`, `zip()`, `enumerate()`, `reversed()`, and open file objects are all lazy.

---

### 3.7 Built-in Iterables

Here are the built-in iterables you use every day and what `iter()` produces for each:

| Built-in Type | Iterable or Iterator? | Reusable? | Notes |
| :--- | :--- | :--- | :--- |
| `list`, `tuple`, `str`, `bytes` | Iterable | Yes | Indexed sequences; `iter()` returns a fresh `list_iterator`, etc. |
| `dict` | Iterable | Yes | Iterating yields **keys** in insertion order; `.values()` and `.items()` return dynamic **dict views**. |
| `set`, `frozenset` | Iterable | Yes | Yields unique elements (arbitrary hash order). |
| `range(start, stop, step)` | Iterable | Yes | Lazy arithmetic sequence; supports `len()`, indexing, and `in` in $O(1)$ (*constant time/memory, regardless of size*)! |
| `open(...)` file object | **Iterator** | **No** | Yields one line at a time lazily; exhausted at EOF. |
| `enumerate()`, `zip()`, `map()`, `filter()`, `reversed()` | **Iterator** | **No** | Lazy wrappers; exhausted after one pass. |

> **Python 3.10+ Note on `zip(..., strict=True)`:** By default, `zip(a, b)` silently stops at the shortest iterable. Passing `strict=True` raises `ValueError` if one iterable ends before the other—essential for catching mismatched data lengths in backend pipelines.

---

### 3.8 Unpacking and `*` with Iterables

**Everyday Analogy:** Unpacking is like **opening a grocery bag and placing each item directly onto its labeled spot on the counter**, with `*rest` acting as a **catch-all basket** for whatever is left over.

**Technical Definition (Python 3.13 / 3.14):**
Iterable unpacking works on **any** iterable (not just lists or tuples):

```python
# Basic unpacking from any iterable (here a generator / map)
first, second, third = map(int, ["10", "20", "30"])

# Starred unpacking (*rest) always produces a list (even if empty)
head, *middle, tail = range(1, 6)
print(head, middle, tail)  # 1 [2, 3, 4] 5

# Unpacking into function calls or container literals
a = (1, 2)
b = {3, 4}
combined = [*a, *b, 5]     # [1, 2, 3, 4, 5]
```

> **Watch out:** Unpacking `a, *rest = infinite_iter` will hang or exhaust memory because `*rest` must collect all remaining items into a `list`.

---

### 3.9 Iterator Exhaustion Pitfalls

This is one of the top sources of subtle bugs for intermediate Python developers. Because an iterator is **single-use**, passing it into two operations silently leaves the second one empty:

```python
scores = map(int, ["90", "85", "95"])  # scores is an iterator!

count = len(list(scores))   # Consumes all items -> count = 3
total = sum(scores)         # Iterator is now EXHAUSTED -> total = 0!
```

**Three common ways this bites you:**
1. **Checking truthiness or length before looping:** `if list(it): for x in it: ...` consumes `it` inside `list(it)`.
2. **Logging / debugging:** `print(list(it))` during debugging empties `it` before your real code runs.
3. **Reusing `zip()`, `map()`, `filter()`, or file objects** across two loops.

**How to avoid it:**
- If the data is small and you need multiple passes, materialize once: `data = list(scores)`.
- If the data is a stream you cannot store, compute everything in a **single pass** or re-create the iterable (e.g., pass a factory function or a reusable iterable).

---

### 3.10 `itertools` in Depth

The `itertools` module provides fast, memory-efficient iterator building blocks implemented in C. Let's cover the most important ones in depth.

| Function | Signature / Purpose | Lazy? | Python Version Note |
| :--- | :--- | :--- | :--- |
| `count(start=0, step=1)` | Infinite arithmetic progression | Yes | All |
| `cycle(iterable)` | Repeats elements of `iterable` forever (caches a copy!) | Yes | All |
| `islice(iterable, start, stop, step)` | Slices any iterator without indexing | Yes | All |
| `chain.from_iterable(iterables)` | Flattens one level of nested iterables lazily | Yes | All |
| `accumulate(iterable, func=operator.add, *, initial=None)` | Running totals / running reductions | Yes | `initial` in 3.8+ |
| `groupby(iterable, key=None)` | Groups **consecutive** equal keys | Yes | All |
| `tee(iterable, n=2)` | Splits one iterator into `n` independent iterators | Yes | All |
| `pairwise(iterable)` | Overlapping adjacent pairs `(s[0], s[1]), (s[1], s[2])...` | Yes | **3.10+** |
| `batched(iterable, n, *, strict=False)` | Non-overlapping chunks of size `n` | Yes | **`batched` in 3.12+; `strict` in 3.13+** |

Let's see each one in action with clean examples:

#### 1. `count` and `cycle` (Infinite Iterators)

```python
from itertools import count, cycle, islice

# Pair items with 1-based IDs without building a range
for idx, name in zip(count(100, 10), ["alice", "bob", "carol"]):
    print(idx, name)  # (100, 'alice'), (110, 'bob'), (120, 'carol')

# Round-robin worker assignment
workers = cycle(["worker-a", "worker-b", "worker-c"])
print([next(workers) for _ in range(5)])
# ['worker-a', 'worker-b', 'worker-c', 'worker-a', 'worker-b']
```

> **Memory Note:** `cycle()` stores a copy of all elements from the input iterable so it can repeat them—do not pass an infinite or huge stream into `cycle()`.

#### 2. `islice` (Slicing Any Iterator)

You cannot write `my_iter[2:5]`, because iterators do not support indexing. Use `islice`:

```python
from itertools import islice

# Take items at index 2, 3, 4 from an infinite count
print(list(islice(count(0), 2, 5)))  # [2, 3, 4]
```

#### 3. `chain.from_iterable` (Lazy Flattening)

Prefer `chain.from_iterable(nested)` over `chain(*nested)`—`*nested` unpacks the outer iterable eagerly in memory, whereas `from_iterable` pulls outer sub-iterables one by one lazily:

```python
from itertools import chain

pages = [["a", "b"], ["c"], ["d", "e"]]
print(list(chain.from_iterable(pages)))  # ['a', 'b', 'c', 'd', 'e']
```

#### 4. `accumulate` (Running Totals and States)

```python
from itertools import accumulate
import operator

sales = [100, 250, 50]
print(list(accumulate(sales)))                     # [100, 350, 400]
print(list(accumulate(sales, operator.mul)))       # [100, 25000, 1250000]
print(list(accumulate(sales, initial=1000)))       # [1000, 1100, 1350, 1400]
```

#### 5. `groupby` (Consecutive Grouping — Sort First!)

**Critical Gotcha:** `itertools.groupby` only groups **adjacent** items with the same key (like Unix `uniq`), NOT all matching items globally like SQL `GROUP BY`! Always sort by the same `key` first if your data is not already grouped.

```python
from itertools import groupby

logs = [
    ("INFO", "started"),
    ("ERROR", "timeout"),
    ("ERROR", "retry failed"),
    ("INFO", "recovered"),
]

# Unsorted: INFO appears in two separate groups!
for level, group in groupby(logs, key=lambda x: x[0]):
    print(level, [msg for _, msg in group])
# INFO ['started']
# ERROR ['timeout', 'retry failed']
# INFO ['recovered']
```

Also note: each `group` sub-iterator shares the underlying iterator with `groupby`. Advancing the outer loop immediately invalidates the previous `group`—so consume or `list(group)` inside the loop body!

#### 6. `tee` (Forking an Iterator)

`tee(iterable, n=2)` returns `n` independent iterators backed by an internal FIFO buffer:

```python
from itertools import tee

it1, it2 = tee(iter([1, 2, 3, 4]), 2)
print(next(it1))  # 1
print(list(it2))  # [1, 2, 3, 4]
print(list(it1))  # [2, 3, 4]
```

> **Caution:** Once `tee()` splits an iterator, **do not use the original `iterable`**, or the `tee` copies will miss items. Also, if one tee advances far ahead of another, the shared buffer grows to hold all intermediate items in memory.

#### 7. `pairwise` (Python 3.10+) and `batched` (Python 3.12+ / `strict=True` in 3.13+)

```python
from itertools import pairwise, batched

temps = [20, 23, 21, 25]
deltas = [b - a for a, b in pairwise(temps)]
print(deltas)  # [3, -2, 4]

# Batching API requests into groups of 3 (Python 3.12+)
ids = [1, 2, 3, 4, 5, 6, 7]
print(list(batched(ids, 3)))
# [(1, 2, 3), (4, 5, 6), (7,)]

# Python 3.13+: strict=True raises ValueError if the last batch is shorter than n
# list(batched(ids, 3, strict=True))  -> ValueError: batched(): incomplete batch
```

---

### 3.11 The Legacy Sequence Protocol via `__getitem__`

**Everyday Analogy:** Before universal USB-C ports (`__iter__`), older devices still worked via an adapter: if you could ask an object for item `0`, item `1`, item `2`... until it said "Out of range!", Python could still walk through it.

**Technical Definition (Python 3.13 / 3.14):**
If a class does **not** define `__iter__()`, but **does** define `__getitem__(self, index)` accepting non-negative integers `0, 1, 2, ...` and raising `IndexError` when out of bounds, `iter(obj)` falls back to creating a built-in `seq_iterator` that calls `obj[0]`, `obj[1]`, `obj[2]`, ... until `IndexError` is caught and converted to `StopIteration`.

```python
class LegacyPlaylist:
    def __init__(self, songs: list[str]) -> None:
        self._songs = songs

    def __getitem__(self, index: int) -> str:
        return self._songs[index]  # Raises IndexError when index >= len


pl = LegacyPlaylist(["Track A", "Track B"])
for song in pl:       # Works even without __iter__!
    print(song)
```

> **Deep Dive (Optional / Skim for Now):** `isinstance(pl, collections.abc.Iterable)` returns `False` for `LegacyPlaylist` because `Iterable` checks for `__iter__`! Always prefer implementing `__iter__` in modern Python code.

---

### 3.12 `collections.abc`: `Iterable`, `Iterator`, `Sequence`

**Everyday Analogy:** Think of `collections.abc` as **official building permits / checklists** that tell you what capabilities an object promises to support.

**Technical Definition (Python 3.13 / 3.14):**
The `collections.abc` module defines Abstract Base Classes (ABCs) for containers and iteration:

| ABC | Required Methods | Mixin / Provided Methods | Examples |
| :--- | :--- | :--- | :--- |
| `Iterable` | `__iter__` | — | `list`, `dict`, `set`, `str`, generators |
| `Iterator` | `__iter__`, `__next__` | `__iter__` (returns `self`) | `iter([])`, generators, file objects |
| `Sequence` | `__getitem__`, `__len__` | `__contains__`, `__iter__`, `__reversed__`, `index`, `count` | `list`, `tuple`, `str`, `range` |

```python
from collections.abc import Iterable, Iterator, Sequence

print(isinstance([1, 2], Iterable))   # True
print(isinstance([1, 2], Iterator))   # False (lists don't have __next__)
print(isinstance([1, 2], Sequence))   # True

it = iter([1, 2])
print(isinstance(it, Iterable))       # True (Iterator inherits from Iterable)
print(isinstance(it, Iterator))       # True
print(isinstance(it, Sequence))       # False (no __len__ or __getitem__)
```

When writing function type hints, accept the **most general** ABC you actually need (usually `Iterable[T]`), not `list[T]`, so callers can pass tuples, sets, or generators without converting them.

---

### 3.13 Iterator vs. Generator

**Everyday Analogy:** Writing a custom iterator class is like **building a mechanical clock from gears (`__iter__`, `__next__`, state attributes, `StopIteration`)**. A generator is like **writing a normal function with `yield` and letting Python build the clockwork automatically**.

**Technical Definition (Python 3.13 / 3.14):**
- Every **generator** is an **iterator** (`isinstance(gen, Iterator)` is `True`).
- A custom **iterator class** gives you explicit object attributes, custom methods, and `pickle`/copy control.
- A **generator** (using `yield` or `(x for x in ...)`), which we cover in depth in [Chapter 2](./ch02-generators.md), automatically implements `__iter__`, `__next__`, state preservation across pauses, and `StopIteration`.

---

## 4. Real-World Backend Example: Streaming & Batching Log Ingestion

In a backend service or LLM RAG ingestion pipeline, you never want to load a 5 GB JSONL file into memory just to send embedding batches to an API:

```python
from itertools import batched, islice
from pathlib import Path


def stream_non_empty_lines(path: Path):
    with path.open("r", encoding="utf-8") as f:
        for line in f:
            stripped = line.strip()
            if stripped:
                yield stripped


# Stream lines in batches of 100, stopping after first 5 batches (500 lines)
# Memory usage stays O(batch_size), regardless of file size!
for batch in islice(batched(stream_non_empty_lines(Path("events.jsonl")), 100), 5):
    send_to_embedding_api(batch)
```

> **Note:** `yield` is covered in depth in [Chapter 2](./ch02-generators.md), and `send_to_embedding_api(batch)` is a placeholder function representing your API call.

---

## 5. Common Pitfalls & Anti-Patterns

1. **Exhausting an iterator twice:** Checking `if any(it):` or `len(list(it))` before iterating over `it` leaves `it` empty.
2. **Forgetting to sort before `itertools.groupby`:** `groupby` only merges *consecutive* matching keys.
3. **Using `chain(*nested)` instead of `chain.from_iterable(nested)`:** `*nested` forces Python to unpack the entire outer iterable into a tuple of arguments upfront, breaking laziness if `nested` is huge or infinite.
4. **Infinite loop with `cycle()` on a growing/huge iterable:** `cycle` caches every yielded item in an internal list.
5. **Mutating a `list` or `dict` while iterating over it:** Changing a `dict` size during iteration raises `RuntimeError: dictionary changed size during iteration`; mutating a `list` skips elements or shifts indices. Iterate over a copy or build a new collection.

---

## 6. Quick Cheat Sheet

| Tool / Concept | What It Does | Key Gotcha |
| :--- | :--- | :--- |
| `iter(obj)` / `next(it)` | Calls `__iter__()` / `__next__()` | `iter(fn, sentinel)` stops at sentinel; `next(it, default)` avoids `StopIteration`. |
| Custom Iterator | Class with `__iter__` + `__next__` | Single-use unless `__iter__` on a container returns a fresh iterator. |
| `zip(a, b, strict=True)` | Pairs items, errors on mismatch | Available in Python 3.10+. |
| `itertools.islice(it, start, stop)` | Slices any iterator lazily | Does not support negative indices. |
| `itertools.chain.from_iterable(it)` | Flattens 1 level lazily | Prefer over `chain(*it)`. |
| `itertools.groupby(it, key)` | Groups consecutive equal keys | Sort by `key` first if needed; consume each group inside the loop. |
| `itertools.batched(it, n, strict=...)` | Fixed-size tuples of `n` items | Added in 3.12; `strict=True` added in 3.13. |
| `itertools.pairwise(it)` | Overlapping `(a, b)` pairs | Added in 3.10; yields nothing if `len < 2`. |
| `collections.abc` | `Iterable`, `Iterator`, `Sequence` | Legacy `__getitem__`-only classes fail `isinstance(..., Iterable)`. |

---

## 7. Practice Exercises

1. **Reusable vs. Single-Use:** Write a `StepRange(start, stop, step)` class that is a *reusable* iterable (can be looped over multiple times) without inheriting from `range` or converting to a `list`.
2. **Sentinel Reader:** Use two-argument `iter(callable, sentinel)` to read lines from `io.StringIO("alpha\nbeta\nSTOP\ngamma\n")` (*an in-memory fake text file*) until `"STOP\n"` is reached.
3. **Sliding Window & Batching:** Given `prices = [10, 12, 11, 15, 14, 18]`, use `itertools.pairwise` to compute the percentage change between consecutive days, and `itertools.batched` (with `n=2`) to pair them into 2-day windows.
4. **`groupby` Log Aggregator:** Given an unsorted list of `(service_name, latency_ms)` tuples, sort them by `service_name` and use `itertools.groupby` to compute the average latency per service.

---

## 8. Mastery Checkpoint

Before moving on to Chapter 2, make sure you can answer **yes** to every item:

- [ ] Can I explain the difference between an **iterable** (book) and an **iterator** (bookmark)?
- [ ] Can I trace how `for x in obj:` uses `iter()`, `next()`, and `StopIteration`?
- [ ] Do I know how `iter(fn, sentinel)` and `next(it, default)` work?
- [ ] Can I write a custom iterator class and make a container reusable across multiple loops?
- [ ] Can I spot and fix iterator exhaustion bugs?
- [ ] Can I use `islice`, `chain.from_iterable`, `accumulate`, `groupby`, `tee`, `pairwise`, and `batched` (`strict=True` in 3.13+) properly?
- [ ] Do I understand the legacy `__getitem__` protocol and how `Iterable`, `Iterator`, and `Sequence` in `collections.abc` relate?

---

> **Next:** [Chapter 2: Generators →](./ch02-generators.md)
