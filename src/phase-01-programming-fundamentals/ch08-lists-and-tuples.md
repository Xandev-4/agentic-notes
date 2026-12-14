# Chapter 8: Lists and Tuples

> **Navigation:** [← Chapter 7: Loops and Iteration](./ch07-loops-and-iteration.md) | [Phase 1 Overview](./README.md) | [Chapter 9: Dictionaries and Sets →](./ch09-dictionaries-and-sets.md)

---

## 1. Introduction

In real programs, you rarely work with just one name or one number at a time. You work with a shopping cart of items, a leaderboard of high scores, a GPS coordinate `(latitude, longitude)`, or a list of tasks.

Python gives you two foundational sequence types for storing ordered collections of items:
- **Lists (`list`)**: Like a **whiteboard**—you can add, erase, reorder, and replace items anytime. Lists are **mutable**.
- **Tuples (`tuple`)**: Like a **printed receipt**—once created, you cannot change, add, or remove items. Tuples are **immutable**.

Understanding how lists and tuples work—and what happens in memory when you copy, sort, or search them—will save you from some of the most common bugs in Python.

---

## 2. Prerequisites

Before starting this chapter, you should be comfortable with:
- **Variables, references, and mutability** ([Chapter 1](./ch01-variables-names-and-assignment.md)) — how names point to objects.
- **Indexing and slicing** ([Chapter 5](./ch05-strings-and-text.md)) — how `[0]`, `[-1]`, and `[start:stop:step]` work on sequences.
- **`for` loops and list comprehensions** ([Chapter 7](./ch07-loops-and-iteration.md)) — iterating over items and building lists concisely.

---

## 3. Simple Point-by-Point Explanations

### 3.1 Creating Lists

**Everyday Analogy:** A list is like a numbered row of lockers. You can start with empty lockers, pre-filled lockers, or fill them from another container.

**Technical Definition:** A `list` is an ordered, mutable sequence of object references. Lists can hold mixed types, though they are most often used for homogeneous items (e.g., all strings or all numbers).

```python
empty = []                          # Empty list literal
empty_alt = list()                  # Empty list via constructor
nums = [10, 20, 30]                 # List literal
letters = list("abc")               # ['a', 'b', 'c'] from any iterable
zeros = [0] * 4                     # [0, 0, 0, 0] (safe ONLY for immutable items!)
```

---

### 3.2 Indexing, Slicing, and Length

**Everyday Analogy:** Houses on a street have addresses starting at `0`. Negative numbers count backwards from the end of the street (`-1` is the last house). Slicing is like taking a photo of houses #1 through #3.

**Technical Definition:**
- **`len(lst)`**: Returns the number of items in $O(1)$ time (Python stores the length directly).
- **Indexing `lst[i]`**: Accesses a single element in $O(1)$ time. Raises `IndexError` if out of bounds.
- **Slicing `lst[start:stop:step]`**: Returns a **new list** containing the selected slice (`start` inclusive, `stop` exclusive). Slicing *never* raises `IndexError`—out-of-range bounds are clamped safely.

```python
colors = ["red", "green", "blue", "yellow"]
print(len(colors))      # 4
print(colors[0])        # 'red'
print(colors[-1])       # 'yellow'
print(colors[1:3])      # ['green', 'blue']
print(colors[::-1])     # ['yellow', 'blue', 'green', 'red'] (reversed copy)
```

---

### 3.3 Mutating Methods (`append`, `extend`, `insert`, `pop`, `remove`, `sort`, `reverse`, `clear`)

**Everyday Analogy:** Rearranging books directly on your shelf—the shelf itself changes, and you don't get a second shelf back.

**Technical Definition:** Mutating methods modify the list **in place** and almost all return **`None`** (except `pop()`, which returns the removed item).

| Method | What it does | Time Complexity |
| :--- | :--- | :--- |
| `lst.append(x)` | Adds `x` as a single item to the end | Amortized $O(1)$ |
| `lst.extend(it)` | Appends each item from iterable `it` to the end | $O(k)$ where $k = \text{len}(it)$ |
| `lst.insert(i, x)` | Inserts `x` before index `i` (shifts later items right) | $O(n)$ |
| `lst.pop([i])` | Removes and **returns** item at `i` (default `-1`, the last item) | $O(1)$ at end; $O(n)$ at front/middle |
| `lst.remove(x)` | Removes the **first** occurrence of `x`; raises `ValueError` if missing | $O(n)$ |
| `lst.sort()` | Sorts the list in place (returns `None`!) | $O(n \log n)$ |
| `lst.reverse()` | Reverses the list in place (returns `None`!) | $O(n)$ |
| `lst.clear()` | Removes all items, leaving `[]` | $O(n)$ |

> **Plain-English Big-O:** **Amortized $O(1)$** means "almost always instant, with an occasional rare resize that averages out to constant time"; **$O(k)$** means "proportional to the $k$ new items you're adding"; and **$O(n \log n)$** is the standard speed of fast sorting—scaling gently even on large lists.

> **Trap alert:** Writing `nums = nums.sort()` sets `nums` to `None` because `.sort()` mutates in place and returns `None`!

---

### 3.4 Non-Mutating Alternatives (`sorted`, `reversed`, slicing, concatenation)

When you want to **keep the original list untouched** and produce a new result:
- **`sorted(lst)`** returns a new sorted list (works on any iterable, not just lists).
- **`reversed(lst)`** returns a lazy reverse iterator (wrap in `list(...)` if you need a list).
- **Slicing `lst[:]`** creates a shallow copy; `lst[::-1]` creates a reversed shallow copy.
- **Concatenation `a + b`** creates a brand-new list combining `a` and `b` without changing either.

```python
original = [3, 1, 2]
ordered = sorted(original)
print(original)  # [3, 1, 2] (unchanged!)
print(ordered)   # [1, 2, 3]
```

---

### 3.5 Searching (`index`, `count`, `in`) and Its Cost

**Everyday Analogy:** Looking for a specific receipt in an unsorted shoebox: you have to check them one by one from the top until you find it.

**Technical Definition:**
- **`x in lst`**: Returns `True` or `False`. Scans left-to-right → **$O(n)$**.
- **`lst.index(x, [start, [stop]])`**: Returns the index of the first `x`, or raises `ValueError` if not found → **$O(n)$**.
- **`lst.count(x)`**: Counts how many times `x` appears → **$O(n)$** (always scans the entire list).

If you do many `in` membership checks on a large collection, convert it to a `set` first (`O(1)` average lookup).

---

### 3.6 Sorting: `key=`, `reverse=`, Stability, `functools.cmp_to_key`

Python uses **Timsort** (a hybrid of merge sort and insertion sort) for both `list.sort()` and `sorted()`.
- **`reverse=True`**: Sorts in descending order.
- **`key=func`**: A function called **once per element** to extract a comparison key (much faster and cleaner than custom comparators).
  ```python
  words = ["pear", "fig", "apple"]
  words.sort(key=len)  # ['fig', 'pear', 'apple']
  ```
- **Stability**: Python's sort is **guaranteed stable**—when two items have equal keys, their original relative order is preserved! This lets you sort by multiple criteria (sort by secondary key first, then primary key).
> **Deep Dive / Optional:** **`functools.cmp_to_key`** is only needed when porting legacy two-argument comparison functions `cmp(a, b)` that return `-1`, `0`, or `+1`. Prefer `key=` in all new Python code.

---

### 3.7 Slice Assignment and Deletion

Slices aren't just for reading—you can assign to a slice to **replace, insert, or delete** chunks of a list in place:

```python
nums = [1, 2, 3, 4, 5]
nums[1:4] = [20, 30]    # Replace indices 1..3 with [20, 30] -> [1, 20, 30, 5]
nums[1:1] = [10]        # Insert at index 1 without deleting -> [1, 10, 20, 30, 5]
del nums[1:3]           # Delete slice -> [1, 30, 5]
```

---

### 3.8 List Comprehensions and Nested Comprehensions

A **list comprehension** builds a new list in one readable expression:

```python
# Simple comprehension
squares = [n * n for n in range(5)]  # [0, 1, 4, 9, 16]

# Nested comprehension (e.g., creating a 3x3 grid of independent rows)
grid = [[0 for _ in range(3)] for _ in range(3)]

# Flattening a 2D matrix (outer loop first, inner loop second!)
matrix = [[1, 2], [3, 4]]
flat = [val for row in matrix for val in row]  # [1, 2, 3, 4]
```

---

### 3.9 Shallow vs Deep Copies (`copy.copy`, `copy.deepcopy`)

**Everyday Analogy:**
- **Shallow copy**: Photocopying a folder's table of contents. You have a new cover page, but both tables of contents still point to the **same physical documents** inside.
- **Deep copy**: Photocopying the cover page **and every document inside**, recursively, so the two folders share nothing.

**Technical Definition:**
- **Shallow copy** (`lst.copy()`, `lst[:]`, `list(lst)`, or `copy.copy(lst)`): Creates a new outer list, but the elements inside are still references to the **same** nested objects.
- **Deep copy** (`copy.deepcopy(lst)`): Recursively copies the outer list *and* all nested mutable objects inside it.

```python
import copy

a = [[1, 2], [3, 4]]
shallow = a.copy()
deep = copy.deepcopy(a)

a[0].append(99)
print(shallow)  # [[1, 2, 99], [3, 4]]  <-- affected!
print(deep)     # [[1, 2], [3, 4]]      <-- completely independent!
```

```mermaid
flowchart LR
    subgraph Original["a = [[1, 2], [3, 4]]"]
        A0["a[0]"]
        A1["a[1]"]
    end

    subgraph Shallow["shallow = a.copy()"]
        S0["shallow[0]"]
        S1["shallow[1]"]
    end

    subgraph SharedInner["Shared Inner Lists"]
        L1["[1, 2]"]
        L2["[3, 4]"]
    end

    subgraph Deep["deep = copy.deepcopy(a)"]
        D0["deep[0]"]
        D1["deep[1]"]
    end

    subgraph CopiedInner["Independent Inner Lists"]
        DL1["[1, 2]"]
        DL2["[3, 4]"]
    end

    A0 --> L1
    A1 --> L2
    S0 --> L1
    S1 --> L2
    D0 --> DL1
    D1 --> DL2
```

---

### 3.10 Aliasing Traps (`[[0] * 3] * 3`)

**Everyday Analogy:** Hanging three mirrors in a room pointing at the same whiteboard. If you draw on the whiteboard, it looks like all three mirrors changed at once—because there's only *one* whiteboard!

**Technical Definition:** Writing `[[0] * 3] * 3` creates **one** inner list `[0, 0, 0]` and puts **three references to that exact same inner list** into the outer list.

```python
# TRAP: All 3 rows are the SAME list object!
bad_grid = [[0] * 3] * 3
bad_grid[0][0] = 99
print(bad_grid)  # [[99, 0, 0], [99, 0, 0], [99, 0, 0]] !!

# FIX: Use a comprehension so each row is a fresh list
good_grid = [[0] * 3 for _ in range(3)]
good_grid[0][0] = 99
print(good_grid)  # [[99, 0, 0], [0, 0, 0], [0, 0, 0]]
```

```mermaid
flowchart LR
    subgraph Trap["bad_grid = [[0] * 3] * 3 (Aliasing Trap)"]
        B0["bad_grid[0]"]
        B1["bad_grid[1]"]
        B2["bad_grid[2]"]
        SharedRow["One Shared List: [0, 0, 0]"]
        B0 --> SharedRow
        B1 --> SharedRow
        B2 --> SharedRow
    end

    subgraph Fix["good_grid = [[0] * 3 for _ in range(3)]"]
        G0["good_grid[0]"]
        G1["good_grid[1]"]
        G2["good_grid[2]"]
        R0["Row 0: [0, 0, 0]"]
        R1["Row 1: [0, 0, 0]"]
        R2["Row 2: [0, 0, 0]"]
        G0 --> R0
        G1 --> R1
        G2 --> R2
    end
```

---

### 3.11 Tuples: Immutability, Packing, and Unpacking

**Everyday Analogy:** A tuple is like a sealed envelope—you can read what's inside, and pass it around, but you can't swap out the contents without making a new envelope.

**Technical Definition:** A `tuple` is an ordered, **immutable** sequence.
- **Single-element tuple gotcha:** `(42)` is just the integer `42`! You **must** include a trailing comma: `(42,)`.
- **Immutability nuance:** A tuple cannot be resized or have its references reassigned, *but* if a tuple contains a mutable object like a list (`t = ([1, 2], "ok")`), that inner list can still be mutated (`t[0].append(3)`).
- **Packing & Unpacking:**
  ```python
  point = 10, 20                 # Packing (parentheses optional)
  x, y = point                   # Unpacking: x=10, y=20
  first, *rest = [1, 2, 3, 4]    # Starred unpacking: first=1, rest=[2, 3, 4]
  a, b = b, a                    # Classic Python swap via tuple packing/unpacking
  ```

---

### 3.12 Named Tuples (`collections.namedtuple`, `typing.NamedTuple`)

**Everyday Analogy:** Instead of remembering *"the 0th item in this tuple is the X coordinate and the 1st is Y"*, a named tuple puts clear labels on each slot.

**Technical Definition:** Named tuples are subclasses of `tuple` that let you access fields **both by name (`p.x`) and by index (`p[0]`)**, while keeping tuple immutability and low memory usage.

```python
from collections import namedtuple
from typing import NamedTuple

# Classic factory function
Point = namedtuple("Point", ["x", "y"])
p1 = Point(3, 4)

# Modern typed class syntax (recommended in Python 3.6+)
# (Preview: `class ...(NamedTuple):` is a compact blueprint for a typed record—covered in Ch 11/OOP.)
class User(NamedTuple):
    name: str
    age: int
    active: bool = True

u = User("Ada", 36)
print(u.name, u[0])  # Ada Ada
```

---

### 3.13 Lists as Stacks and `collections.deque` as Queues

- **Stack (LIFO — Last-In, First-Out, like a stack of plates):** A Python `list` is great for this! Use `lst.append(x)` to push and `lst.pop()` to pop—both are $O(1)$ at the end.
- **Queue (FIFO — First-In, First-Out, like a line at a coffee shop):** **Do NOT** use `lst.pop(0)` or `lst.insert(0, x)` on a `list`—that shifts every element in the list and takes $O(n)$ time! Use **`collections.deque`** (double-ended queue), which supports $O(1)$ `append`, `appendleft`, `pop`, and `popleft`:

```python
from collections import deque

queue = deque(["Alice", "Bob"])
queue.append("Charlie")     # Enqueue at right: O(1)
served = queue.popleft()    # Dequeue from left: O(1) -> 'Alice'
```

---

### 3.14 `bisect` and `heapq`

> **Deep Dive / Optional:** `bisect` and `heapq` are specialized standard-library tools for sorted lists and priority queues. Skim these now and revisit them when you need fast binary search or scheduling.

Python's standard library includes two specialized tools that operate on regular `list` objects:

1. **`bisect` (Binary Search on Sorted Lists):** Finds where an item belongs in an *already sorted* list in **$O(\log n)$** time (much faster than `in` or `.index()` on large lists).
   ```python
   import bisect

   scores = [10, 20, 30, 40]
   pos = bisect.bisect_left(scores, 25)  # 2
   bisect.insort(scores, 25)             # [10, 20, 25, 30, 40]
   ```
2. **`heapq` (Min-Heap / Priority Queue):** Keeps the **smallest** item at index `0` so you can push (`heappush`) and pop the minimum (`heappop`) in **$O(\log n)$** time—ideal for task schedulers or "top K" problems.
   ```python
   import heapq

   tasks = []
   heapq.heappush(tasks, (2, "medium"))
   heapq.heappush(tasks, (1, "urgent"))
   print(heapq.heappop(tasks))  # (1, 'urgent')
   ```

---

### 3.15 The `array` Module and When to Use It

> **Deep Dive / Optional:** `array.array` is a memory-optimization tool for storing millions of raw numbers; for everyday Python, a regular `list` is what you want.

A normal Python `list` stores **pointers** to full Python objects (each `int` is ~28+ bytes plus an 8-byte pointer). The standard library's **`array.array`** stores **raw, homogeneous C-style values** (e.g., all 32-bit integers `'i'` or 64-bit floats `'d'`) packed tightly together in memory.

```python
from array import array

readings = array("d", [1.5, 2.75, 3.0])  # Compact array of C doubles
```

**When to use it:** When you need to store millions of numbers in pure Python with much lower memory usage (often 4×–8× smaller than a `list`), or when interfacing with binary files/C buffers. (For heavy numerical math, use NumPy.)

---

## 4. How It Works Under the Hood

> **Deep Dive / Optional:** This section looks at CPython's C-level `PyObject **` pointer array and over-allocation strategy. Skim it for intuition—you don't need to memorize it to use lists effectively.

### Dynamic Array Growth and Amortized $O(1)$ Append

In CPython, a `list` is implemented as a **contiguous dynamic array of pointers** (`PyObject **`)—not a linked list.
- Because elements sit side by side in memory, indexing `lst[500]` is a single pointer arithmetic calculation: **$O(1)$**.
- When you create a list of 4 items, Python actually allocates **extra spare slots** (over-allocation) at the end.
- When you call `lst.append(x)`:
  - Most of the time, there is a spare slot ready, so Python just writes the pointer into the next slot: **$O(1)$**.
  - Occasionally, the array is completely full. Python allocates a new, larger block of memory (~12.5% larger for large lists, more for small ones), copies the pointers over, and frees the old block: **$O(n)$** for that one call.
- Because these resizes happen exponentially less often as the list grows, the **average (amortized) cost per `append()` is $O(1)$**.

By contrast, a **`tuple`** is allocated with the **exact** size needed (no spare slots) and small tuples are cached by CPython—making tuples slightly smaller and faster to create than lists.

```mermaid
flowchart LR
    subgraph ListObj["list Object"]
        H["Header: len=4, allocated=6"]
    end

    subgraph PtrBuf["Contiguous Pointer Array (PyObject **)"]
        P0["[0] ptr"]
        P1["[1] ptr"]
        P2["[2] ptr"]
        P3["[3] ptr"]
        P4["[4] spare slot (O(1) append)"]
        P5["[5] spare slot (O(1) append)"]
    end

    subgraph Heap["Heap Objects"]
        O0["int: 10"]
        O1["str: 'hi'"]
        O2["float: 3.14"]
        O3["bool: True"]
    end

    H --> PtrBuf
    P0 --> O0
    P1 --> O1
    P2 --> O2
    P3 --> O3
```

---

## 5. Step-by-Step Code Examples

### Example 1: Multi-Criteria Sorting with `key=`
Suppose we have student records `(name, grade)` and want to sort by **highest grade first**, breaking ties **alphabetically by name**:
```python
students = [("Zoe", 90), ("Ada", 95), ("Bob", 90)]

# Negate the numeric grade so higher grades come first, then use name for ties
# (Note: `lambda s: ...` is a mini one-line anonymous function—covered in Ch 10—that tells sorted() what key to sort by.)
ranked = sorted(students, key=lambda s: (-s[1], s[0]))
print(ranked)  # [('Ada', 95), ('Bob', 90), ('Zoe', 90)]
```

### Example 2: Safe Queue Processing with `collections.deque`
```python
from collections import deque

jobs = deque(["resize_img", "send_email", "backup_db"])

while jobs:
    current = jobs.popleft()
    print(f"Processing: {current}")
```

---

## 6. Common Beginner Mistakes

1. **Assigning the result of `.sort()`, `.reverse()`, or `.append()`:**
   - `x = my_list.sort()` sets `x` to `None`. Use `my_list.sort()` on its own line, or `x = sorted(my_list)`.
2. **Multiplying lists containing mutable objects (`[[0] * 3] * 3`):**
   - Creates shared references to the same inner list. Always use a list comprehension `[[0] * 3 for _ in range(3)]`.
3. **Forgetting the trailing comma in a 1-element tuple:**
   - `t = (5)` is an `int`, not a `tuple`. Write `t = (5,)`.
4. **Using `lst.pop(0)` in a loop for a queue:**
   - Takes $O(n)$ per pop, turning a loop over $n$ items into $O(n^2)$. Use `collections.deque.popleft()`.
5. **Thinking `.copy()` copies nested lists:**
   - `b = a.copy()` is shallow; mutating `b[0][0]` mutates `a[0][0]`. Use `copy.deepcopy(a)` for nested structures.

---

## 7. Real-World Usage

- **Web Backends:** Returning paginated database results as lists of `NamedTuple`s or dataclasses, sorted by timestamp or relevance.
- **Task Workers & Rate Limiters:** Using `collections.deque` as a bounded sliding-window buffer (`deque(maxlen=100)`) to track the last 100 API requests.
- **Scheduling & Pathfinding:** Using `heapq` as a priority queue for job schedulers or Dijkstra's shortest-path algorithm.
- **Lookup Tables & Grading Tiers:** Using `bisect.bisect` to map numeric scores `[60, 70, 80, 90]` to letter grades `["F", "D", "C", "B", "A"]` in $O(\log n)$.

---

## 8. Quick Cheat Sheet

| Structure / Tool | Mutable? | Ordered? | Key Strength |
| :--- | :--- | :--- | :--- |
| `list` | Yes | Yes | General-purpose dynamic array, $O(1)$ index & `append` |
| `tuple` | No | Yes | Lightweight, fixed records, packing/unpacking, hashable (if items are) |
| `NamedTuple` | No | Yes | Self-documenting immutable records (`u.name` + `u[0]`) |
| `collections.deque` | Yes | Yes | $O(1)$ `append`/`pop` at **both** ends (queues) |
| `bisect` | — | Sorted `list` | $O(\log n)$ binary search & insertion on sorted lists |
| `heapq` | — | Heap `list` | $O(\log n)$ min-heap priority queue |
| `array.array` | Yes | Yes | Compact homogeneous C-type numeric arrays |
| `copy.deepcopy` | — | — | Recursively clones nested mutable structures |

---

## 9. Practice Exercises

1. **Grid Without Aliasing:** Create a $4 \times 4$ matrix initialized to `0` using a list comprehension, set the diagonal elements `(0,0), (1,1), (2,2), (3,3)` to `1`, and verify that other cells remain `0`.
2. **Custom Sort:** Given `files = ["log10.txt", "log2.txt", "log1.txt"]`, sort them by the integer inside the filename (so `log1.txt` comes before `log2.txt` and `log10.txt`).
3. **NamedTuple Records:** Define a `Book(NamedTuple)` with `title: str`, `author: str`, and `pages: int`. Create a list of 3 books and print the title of the longest book using `max(..., key=...)`.
4. **Priority Queue:** Use `heapq` to insert 4 tasks with different numeric priorities `(priority, task_name)` and pop them in priority order.
5. **Unpacking:** Given `record = ("Alice", 92, 88, 95, "CS")`, unpack the name into `name`, all three scores into a list `scores`, and the major into `major` in a single line.

---

## 10. Mastery Checkpoint

Before moving to Chapter 9, verify you can say **yes** to every item:
- [ ] I know the difference between mutating methods (`.sort()`, `.append()`) that return `None` and non-mutating functions (`sorted()`, `reversed()`).
- [ ] I understand why `[[0] * 3] * 3` is a bug and how shallow vs deep copies behave on nested lists.
- [ ] I can sort complex data cleanly using `key=` and know that Python's sort is stable.
- [ ] I know when to use a `tuple` or `NamedTuple` instead of a `list`, and how `*` unpacking works.
- [ ] I know why `list.append`/`pop` is $O(1)$ (amortized dynamic array), why `list.pop(0)` is $O(n)$, and when to reach for `deque`, `bisect`, `heapq`, or `array`.
