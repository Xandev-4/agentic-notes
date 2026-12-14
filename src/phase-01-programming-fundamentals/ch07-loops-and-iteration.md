# Chapter 7: Loops and Iteration

> **Navigation:** [← Chapter 6: Control Flow](./ch06-control-flow.md) | [Phase 1 Overview](./README.md) | [Chapter 8: Lists and Tuples →](./ch08-lists-and-tuples.md)

---

## 1. Introduction

Imagine you work at a bakery and need to put frosting on 500 cupcakes. You wouldn't write down 500 separate instructions ("frost cupcake 1, frost cupcake 2, frost cupcake 3..."). Instead, you'd write one instruction: **"For every cupcake on the tray, add frosting."**

In programming, **loops** let you repeat a block of code automatically—either a specific number of times, for every item in a collection, or until a condition changes. **Iteration** is the general act of stepping through items one by one.

Without loops, programs could only do a fixed number of steps written by hand. With loops, a 5-line Python script can process 10 items or 10 million lines in a log file with the exact same effort.

---

## 2. Prerequisites

Before diving into this chapter, you should be comfortable with:
- **Variables and assignment** ([Chapter 1](./ch01-variables-names-and-assignment.md)) — how names point to values.
- **Booleans and truthiness** ([Chapter 2](./ch02-built-in-scalar-types-and-values.md)) — `True`, `False`, and what counts as "empty" or "non-empty".
- **Comparison and logical operators** ([Chapter 4](./ch04-operators.md)) — `==`, `<`, `>`, `in`, `and`, `or`, `not`.
- **Strings** ([Chapter 5](./ch05-strings-and-text.md)) — indexing and basic text handling.
- **Indentation and `if`/`else`** ([Chapter 6](./ch06-control-flow.md)) — how Python groups code blocks with 4-space indentation.

---

## 3. Simple Point-by-Point Explanations

### 3.1 `for` Loops and `range()`

**Everyday Analogy:** A `for` loop is like a mail carrier walking down a street and delivering one letter to each house in order. You don't have to count the houses beforehand; you just visit each one until the street ends.

**Technical Definition:** In Python, a `for` loop iterates over the items of any **iterable** (a sequence like a list or string, or any object that produces items one at a time) in the order they appear.

```python
fruits = ["apple", "banana", "cherry"]
for fruit in fruits:
    print(fruit)
```

When you just want to repeat something a specific number of times, you use **`range()`**. `range()` generates a sequence of integers on demand without storing them all in memory at once:
- `range(stop)` → `0, 1, 2, ..., stop - 1` (stops *before* `stop`)
- `range(start, stop)` → `start, start + 1, ..., stop - 1`
- `range(start, stop, step)` → counts by `step` (can be negative to count down)

```python
for i in range(3):          # 0, 1, 2
    print("Attempt", i)

for n in range(10, 0, -2):  # 10, 8, 6, 4, 2
    print(n)
```

> **Tip:** If you don't actually need the loop number inside the body, Python convention is to name the variable `_`: `for _ in range(5): print("Hello")`.

---

### 3.2 `while` Loops

**Everyday Analogy:** A `while` loop is like waiting at a bus stop: *"While the bus hasn't arrived yet, keep waiting."* You don't know ahead of time if you'll wait 2 minutes or 20 minutes—you just keep checking the condition.

**Technical Definition:** A `while` loop repeatedly executes its body **as long as** its condition evaluates to `True` (truthy). Python checks the condition *before* each iteration.

```python
countdown = 3
while countdown > 0:
    print(countdown)
    countdown -= 1  # Crucial: change something so the loop eventually stops!
print("Liftoff!")
```

**When to use `for` vs `while`:**
- Use **`for`** when you have a collection of items or know how many times to repeat.
- Use **`while`** when you are waiting for a condition to become `False` (like user input, a game loop, or a network retry).

---

### 3.3 `break`, `continue`, and the `else` Clause on Loops

**Everyday Analogy:**
- **`break`**: You're searching a stack of books for your passport. The moment you find it, you **stop searching immediately** and walk away.
- **`continue`**: You're grading a stack of exams, and one paper is blank. You **skip that one** and immediately move to the next paper.
- **`else` on a loop**: You searched the whole stack of books and **never triggered `break`** (you didn't find the passport), so now you check the kitchen drawer instead.

**Technical Definition:**
- `break` terminates the innermost enclosing `for` or `while` loop immediately.
- `continue` skips the rest of the current iteration and jumps to the next iteration of the loop.
- An optional `else:` block after a `for` or `while` loop executes **only if the loop finished normally without hitting a `break`**. (Think of it as `nobreak:`—that's what it actually means!)

```python
numbers = [2, 4, 7, 8]

for n in numbers:
    if n % 2 != 0:
        print(f"Found odd number: {n}")
        break
else:
    # Runs ONLY if 'break' was NEVER executed
    print("All numbers were even.")
```

If `numbers` is `[2, 4, 6]`, the `else` block runs and prints `"All numbers were even."`. If `numbers` is `[2, 4, 7, 8]`, `break` runs on `7`, and the `else` block is skipped.

---

### 3.4 `enumerate`, `zip` (with `strict=True`), `reversed`, `sorted`

Python gives you four built-in helpers that make loops dramatically cleaner:

1. **`enumerate(iterable, start=0)`** — Gives you both the **index** and the **item** at the same time (like numbering each line of a shopping list).
   ```python
   tasks = ["email", "code", "lunch"]
   for idx, task in enumerate(tasks, start=1):
       print(f"{idx}. {task}")
   ```

2. **`zip(*iterables, strict=False)`** — Pairs items from two or more iterables side by side, like the teeth of a zipper.
   - By default, `zip` stops as soon as the **shortest** iterable runs out.
   - Pass **`strict=True`** (added in Python 3.10) to raise a `ValueError` if the iterables don't have the exact same length—catching silent data-truncation bugs!
   ```python
   names = ["Alice", "Bob"]
   scores = [95, 88]
   for name, score in zip(names, scores, strict=True):
       print(f"{name}: {score}")
   ```

3. **`reversed(seq)`** — Yields items from a sequence in reverse order **without copying or modifying** the original sequence.
   ```python
   for letter in reversed("abc"):
       print(letter)  # c, b, a
   ```

4. **`sorted(iterable, *, key=None, reverse=False)`** — Returns a **new sorted list** from any iterable, leaving the original untouched.
   ```python
   for score in sorted([42, 10, 99], reverse=True):
       print(score)  # 99, 42, 10
   ```

---

### 3.5 Iterating Strings, Lists, Dicts, Sets, and Files

Almost everything container-like in Python can be looped over directly with `for`:

- **Strings (`str`)**: Iterates character by character.
  ```python
  for ch in "Hi!":
      print(ch)  # 'H', 'i', '!'
  ```
- **Lists (`list`) & Tuples (`tuple`)**: Iterates element by element in order.
- **Dictionaries (`dict`)**:
  - `for k in d:` iterates over **keys** (in insertion order since Python 3.7).
  - `for v in d.values():` iterates over **values**.
  - `for k, v in d.items():` iterates over **(key, value) pairs**—this is the most common pattern.
- **Sets (`set`)**: Iterates over unique elements, but **order is arbitrary** (do not rely on set iteration order).
- **Files**: Iterating a file object reads it **line by line** lazily—meaning even a 10 GB log file uses almost no RAM!
  ```python
  with open("notes.txt", encoding="utf-8") as f:
      for line_num, line in enumerate(f, start=1):
          print(line_num, line.rstrip())
  ```
  *(Here `with open(...) as f:` safely opens the file and automatically closes it when the block finishes—covered in Ch 13.)*

---

### 3.6 Modifying a Collection While Iterating (Pitfalls)

**Everyday Analogy:** Imagine trying to count the rungs on a ladder while someone is sawing rungs off beneath your feet. You'll skip rungs or fall.

**Technical Definition:** Adding or removing items from a `list`, `dict`, or `set` **while** a `for` loop is iterating over that exact same object causes bugs:
- On a **`list`**, removing an item shifts all later items left by one index, so the loop **silently skips** the next item!
- On a **`dict`** or **`set`**, changing the size during iteration raises a **`RuntimeError: dictionary changed size during iteration`** (or `Set changed size during iteration`).

```python
# BAD: Skips 3 because removing 2 shifts 3 into index 1!
nums = [1, 2, 3, 4]
for n in nums:
    if n % 2 == 0:
        nums.remove(n)
```

**Safe solutions:**
1. **Build a new collection** (often with a comprehension):
   ```python
   nums = [n for n in nums if n % 2 != 0]
   ```
2. **Iterate over a shallow copy** (`nums[:]` or `list(d.keys())`):
   ```python
   for k in list(my_dict):
       if my_dict[k] == 0:
           del my_dict[k]
   ```

---

### 3.7 Infinite Loops and `while True`

**Everyday Analogy:** A traffic light runs forever—green, yellow, red, green, yellow, red—until someone turns off the power.

**Technical Definition:** An **infinite loop** is a loop whose condition never becomes `False`.
- **Accidental infinite loops** happen when you forget to update the loop variable in a `while` loop (press `Ctrl+C` in the terminal to stop a runaway script).
- **Intentional infinite loops** use `while True:` paired with a `break` condition inside the loop. This pattern is standard for interactive menus, servers, and "read until valid input" prompts (because Python has no `do-while` loop):

```python
while True:
    age_text = input("Enter your age (or 'q' to quit): ")
    if age_text == "q":
        break
    if age_text.isdigit():
        print(f"You are {age_text}.")
        break
    print("Please enter a valid number.")
```

---

### 3.8 Nested Loops and `itertools.product`

**Everyday Analogy:** Reading a calendar: for each month (outer loop), you step through every day of that month (inner loop).

**Technical Definition:** A **nested loop** is a loop inside another loop. For every single iteration of the outer loop, the inner loop runs completely from start to finish.

```python
for row in range(2):
    for col in range(3):
        print(f"({row}, {col})")
```

When you have deeply nested loops just to get every combination of items from multiple collections, **`itertools.product()`** flattens them into a single clean loop:

```python
from itertools import product

sizes = ["S", "M", "L"]
colors = ["red", "blue"]

for size, color in product(sizes, colors):
    print(f"{size}-{color}")
```

---

### 3.9 Comprehensions Introduction (List, Dict, Set)

**Everyday Analogy:** Instead of taking an empty box, walking down an aisle, picking up each item, checking it, and placing it in the box one by one, a comprehension is like writing a compact recipe on the box: *"Give me the square of every even number from 0 to 9."*

**Technical Definition:** **Comprehensions** are concise, readable expressions that build a new `list`, `dict`, or `set` by transforming and/or filtering items from an iterable in a single expression.

- **List comprehension (`[...]`)**:
  ```python
  squares = [x * x for x in range(6)]                 # [0, 1, 4, 9, 16, 25]
  evens = [x for x in range(10) if x % 2 == 0]        # [0, 2, 4, 6, 8]
  ```
- **Dictionary comprehension (`{k: v ...}`)**:
  ```python
  word_lengths = {w: len(w) for w in ["cat", "elephant"]}
  # {'cat': 3, 'elephant': 8}
  ```
- **Set comprehension (`{...}`)**:
  ```python
  first_letters = {w[0].lower() for w in ["Apple", "apricot", "Banana"]}
  # {'a', 'b'}
  ```

> **Readability rule:** If a comprehension needs more than 2 `for` clauses or complex nested `if/else` logic, write a regular `for` loop instead. Clarity beats cleverness.

---

### 3.10 Generator Expressions Introduction

**Everyday Analogy:** A list comprehension is like baking all 10,000 cookies at once and stacking them on your kitchen counter. A **generator expression** is like a cookie dispenser that bakes **one cookie at a time** only when you ask for the next one.

**Technical Definition:** A **generator expression** looks like a list comprehension wrapped in parentheses `(...)` instead of square brackets `[...]`. It creates a **generator object** that computes values **lazily** (one item at a time on demand), using almost zero memory regardless of how many items it produces.

```python
# List comprehension: builds a list of 1,000,000 numbers in memory
total_list = sum([x * x for x in range(1_000_000)])

# Generator expression: computes one number at a time, tiny memory footprint
total_gen = sum(x * x for x in range(1_000_000))
```

Notice that when a generator expression is the sole argument to a function like `sum(...)`, `any(...)`, `all(...)`, or `max(...)`, you don't even need extra parentheses.

> **Important:** A generator is **exhausted** after one pass. Once you loop through it once, it's empty.

---

### 3.11 Loop Complexity and Big-O

**Everyday Analogy:**
- **$O(1)$ (Constant):** Grabbing the first book off a shelf—takes the same time whether there are 10 books or 10,000.
- **$O(n)$ (Linear):** Reading every page of a book—if the book is 10× longer, it takes 10× longer.
- **$O(n^2)$ (Quadratic):** Introducing every person at a party to every other person—with 10 people that's ~100 handshakes; with 1,000 people it's ~1,000,000!

**Technical Definition:** **Big-O notation** describes how the number of operations grows as the input size $n$ grows:
- A single `for` loop over $n$ items is **$O(n)$**.
- A nested loop where both outer and inner loops run $n$ times is **$O(n^2)$**.
- Halving the problem each step (like binary search in a `while` loop) is **$O(\log n)$**—like guessing a number 1–100 by cutting the range in half each guess; even 1,000,000 items takes only ~20 steps!

Recognizing $O(n^2)$ loops is a superpower: for example, checking `if item in some_list:` inside a `for` loop over $n$ items is $O(n^2)$ because searching a list is $O(n)$. Converting `some_list` to a `set` first makes each lookup $O(1)$, turning the whole loop into $O(n)$!

---

### 3.12 The Iterator Protocol Preview

> **Deep Dive / Power Tools (Skim for Now):** `__iter__` and `__next__` are the under-the-hood machinery that powers `for` loops. Skim this to get the big picture—you'll use `for` directly most of the time.

How does `for x in thing:` actually work on lists, strings, files, *and* generators?

Python uses a universal contract called the **Iterator Protocol**:
1. **Iterable:** An object that can return an iterator when you pass it to `iter(obj)` (implements `__iter__`). Examples: `list`, `str`, `dict`, `range`, `file`.
2. **Iterator:** An object that remembers its current position and produces the next value when you pass it to `next(it)` (implements `__next__` and `__iter__`). When there are no more items, `next()` raises `StopIteration`.

```python
nums = [10, 20]
it = iter(nums)       # Get an iterator
print(next(it))       # 10
print(next(it))       # 20
# next(it) now would raise StopIteration
```

A `for` loop simply calls `iter()` once, then repeatedly calls `next()` until `StopIteration` is caught behind the scenes!

---

### 3.13 Loop Variable Scope Leakage

**Everyday Analogy:** After you finish reading a book and close it, the bookmark is still sitting on the last page you read.

**Technical Definition:** In Python, `for` loops **do not create their own scope**. The loop variable remains alive in the enclosing function or module scope after the loop finishes, holding the last value assigned to it (or remaining unbound if the loop ran zero times!).

```python
for i in range(3):
    pass
print(i)  # Prints 2! 'i' leaked out of the loop.
```

If the iterable was empty (`for i in []:`), `i` is never assigned, so referencing `i` afterward raises `NameError`.

> **Good news:** In Python 3, **comprehensions** (`[x for x in range(3)]`) *do* have their own scope, so `x` does **not** leak outside the comprehension!

---

### 3.14 `itertools` Overview (`chain`, `islice`, `groupby`, `batched`, `pairwise`)

> **Deep Dive / Power Tools (Skim for Now):** `itertools` is Python's Swiss Army knife for advanced iteration (`chain`, `islice`, `groupby`, `batched`, `pairwise`). Skim these now and keep them in your back pocket for later.

The standard library's `itertools` module provides fast, memory-efficient building blocks for iteration:

| Function | Added in | What it does | Example |
| :--- | :--- | :--- | :--- |
| `chain(*iterables)` | Built-in stdlib | Glues multiple iterables together end-to-end without copying | `list(chain([1, 2], [3, 4]))` → `[1, 2, 3, 4]` |
| `islice(it, start, stop, step)` | Built-in stdlib | Slices any iterator (even infinite ones or files) lazily | `list(islice(f, 5))` → first 5 lines |
| `groupby(it, key=None)` | Built-in stdlib | Groups **consecutive** items sharing the same key (**sort first** if needed!) | `[(k, list(g)) for k, g in groupby("AAABB")]` → `[('A', ['A','A','A']), ('B', ['B','B'])]` |
| `pairwise(it)` | Python 3.10+ | Yields overlapping consecutive pairs `(a, b), (b, c), ...` | `list(pairwise([10, 20, 30]))` → `[(10, 20), (20, 30)]` |
| `batched(it, n, *, strict=False)` | Python 3.12+ (`strict` in 3.13+) | Splits an iterable into tuples of up to `n` items; `strict=True` raises `ValueError` if final batch is short | `list(batched("ABCDE", 2))` → `[('A','B'), ('C','D'), ('E',)]` |

---

## 4. How It Works Under the Hood

When Python runs:
```python
for item in collection:
    do_something(item)
```
CPython compiles it into bytecode that does the exact equivalent of:
```python
_iterator = iter(collection)
while True:
    try:
        item = next(_iterator)
    except StopIteration:
        break
    do_something(item)
```
*(In `try/except`, Python "tries" `next(_iterator)` and catches the `StopIteration` signal to `break` cleanly out of the loop—covered in Ch 12.)*
Because `for` only relies on `iter()` and `next()`, **any** object—whether it's a 5-element list in RAM, a 50 GB file on disk, or an infinite stream of sensor readings—works with the exact same `for` syntax.

Also, remember that `range(1_000_000_000)` does **not** allocate a billion integers! A `range` object only stores three integers in memory: `start`, `stop`, and `step`, computing each number on the fly when asked.

```mermaid
flowchart LR
    Start(["for item in collection"]) --> Iter["it = iter(collection)"]
    Iter --> Next["Call next(it)"]
    Next -- "Yields item" --> Body["Run loop body with item"]
    Body --> Next
    Next -- "Raises StopIteration" --> Done(["Exit loop cleanly"])
```

---

## 5. Step-by-Step Code Examples

### Example 1: Finding the First Matching Item with `for ... else`
```python
users = [
    {"name": "Ada", "active": False},
    {"name": "Grace", "active": True},
    {"name": "Alan", "active": True},
]

for user in users:
    if user["active"]:
        print(f"First active user: {user['name']}")
        break
else:
    print("No active users found.")
```
**Step-by-step:**
1. Checks Ada (`active` is `False`) → moves on.
2. Checks Grace (`active` is `True`) → prints `First active user: Grace` and hits `break`.
3. Because `break` ran, the `else` block is skipped.

### Example 2: Processing Data in Chunks with `itertools.batched` (Python 3.12+)
```python
from itertools import batched

record_ids = [101, 102, 103, 104, 105]

for batch_num, chunk in enumerate(batched(record_ids, 2), start=1):
    print(f"Sending batch {batch_num}: {chunk}")
```
Output:
```text
Sending batch 1: (101, 102)
Sending batch 2: (103, 104)
Sending batch 3: (105,)
```
If you must ensure every batch is full (e.g., `len == 2`) in Python 3.13+, pass `batched(record_ids, 2, strict=True)`—it will raise `ValueError` on the leftover `(105,)`.

### Example 3: Computing Differences Between Consecutive Readings with `pairwise`
```python
from itertools import pairwise

temps = [20, 22, 21, 25]
changes = [curr - prev for prev, curr in pairwise(temps)]
print(changes)  # [2, -1, 4]
```

---

## 6. Common Beginner Mistakes

1. **Off-by-one errors with `range()`:**
   - `range(1, 5)` produces `1, 2, 3, 4` — it **excludes** `5`. To include `5`, use `range(1, 6)`.
2. **Forgetting to update the condition in a `while` loop:**
   - Writing `while x > 0: print(x)` without `x -= 1` creates an infinite loop.
3. **Modifying a list while looping over it:**
   - Using `items.remove(x)` inside `for x in items:` skips elements. Always build a new list or iterate over a copy (`items[:]`).
4. **Assuming `zip()` checks lengths by default:**
   - `zip([1, 2, 3], ["a", "b"])` silently drops `3`. Use `zip(..., strict=True)` when mismatched lengths are a bug.
5. **Forgetting to sort before `itertools.groupby()`:**
   - `groupby("ABA")` produces **three** groups (`A`, `B`, `A`), not two, because `groupby` only merges *adjacent* matching keys.
6. **Re-iterating an exhausted generator:**
   - Calling `sum(gen)` and then `max(gen)` on the same generator expression returns an error on the second call because `gen` is already empty.

---

## 7. Real-World Usage

- **Backend APIs & Databases:** Sending database inserts or API requests in fixed-size chunks using `itertools.batched(rows, 500)`.
- **Log & File Processing:** Streaming multi-gigabyte server logs line-by-line with `for line in file:` and taking the first 20 matches with `itertools.islice`.
- **Data Cleaning:** Filtering invalid records using list/dict comprehensions (`{k: v.strip() for k, v in raw.items() if v}`).
- **Retry Loops:** Using `for attempt in range(1, max_retries + 1):` with `break` on success and `else:` to raise an error if all retries fail.

---

## 8. Quick Cheat Sheet

| Tool / Keyword | Purpose | Key Detail |
| :--- | :--- | :--- |
| `for x in it:` | Loop over any iterable | Uses `iter()` and `next()` |
| `range(start, stop, step)` | Lazy integer sequence | `stop` is excluded |
| `while cond:` | Loop while condition is truthy | Must eventually become `False` or `break` |
| `break` / `continue` | Exit loop / skip to next turn | Only affects innermost loop |
| `else:` on loop | Runs if loop finished without `break` | Think of it as `nobreak:` |
| `enumerate(it, start=0)` | Yields `(index, item)` | Cleaner than `range(len(seq))` |
| `zip(a, b, strict=True)` | Pairs items from `a` and `b` | `strict=True` (3.10+) catches length mismatch |
| `[expr for x in it if c]` | List comprehension | Builds a new list; no variable leakage |
| `(expr for x in it if c)` | Generator expression | Lazy, $O(1)$ memory, single-use |
| `itertools.chain` | Concatenate iterables lazily | No intermediate list copy |
| `itertools.batched(it, n)` | Fixed-size tuples (3.12+) | `strict=True` added in 3.13 |
| `itertools.pairwise(it)` | Sliding window of 2 (3.10+) | Great for diffs/transitions |

---

## 9. Practice Exercises

1. **FizzBuzz (Classic Loop Practice):** Print numbers from `1` to `30`. For multiples of 3 print `"Fizz"`, for multiples of 5 print `"Buzz"`, and for multiples of both print `"FizzBuzz"`.
2. **Safe Input Loop:** Write a `while True` loop that keeps asking the user for a positive integer until they enter one, then prints its square and exits.
3. **Paired Gradebook:** Given `students = ["Mia", "Leo", "Zoe"]` and `grades = [88, 92, 79]`, use `zip(..., strict=True)` and `enumerate(..., start=1)` to print `1. Mia: 88`, etc.
4. **Filter & Transform:** Given `words = ["  apple ", "", "BANANA", "  "]`, write a single list comprehension that strips whitespace, converts to lowercase, and excludes empty strings.
5. **Batching:** Given `items = list(range(1, 12))`, use `itertools.batched` to print them in groups of 4.

---

## 10. Mastery Checkpoint

Before moving to Chapter 8, make sure you can answer **yes** to every item:
- [ ] I know when to choose a `for` loop vs a `while` loop.
- [ ] I can explain what `else:` on a `for` or `while` loop does (and when it runs vs skips).
- [ ] I use `enumerate()` and `zip(..., strict=True)` instead of manual `range(len(...))` indexing.
- [ ] I know why removing items from a list while iterating over it causes skipped elements, and how to avoid it.
- [ ] I understand the memory difference between a list comprehension `[...]` and a generator expression `(...)`.
- [ ] I can spot an accidental $O(n^2)$ nested loop and know how `itertools.product`, `chain`, `batched`, and `pairwise` simplify iteration.
