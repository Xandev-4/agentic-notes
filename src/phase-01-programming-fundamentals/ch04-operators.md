# Chapter 4: Operators

---

## 1. Introduction

If variables and values (Chapters 1–3) are the **nouns** of Python, then **operators** are the **verbs**. Operators are special symbols and keywords—like `+`, `==`, `and`, `in`, and `is`—that tell Python to perform an action on values, compare them, combine conditions, or check membership.

At first glance, operators look just like grade-school math (`+`, `-`, `*`, `/`). But Python operators have some super-powers—and a few surprises! For example, `and` and `or` don't just return `True` or `False`, dividing negative numbers with `//` might surprise you, and `is` is completely different from `==`. Mastering these details will make your code cleaner, faster, and free of subtle bugs.

---

## 2. Prerequisites

Before reading this chapter, you should be comfortable with:
- **Variables, object references, and mutability** from [Chapter 1](./ch01-variables-names-and-assignment.md).
- **Scalar types (`int`, `float`, `bool`, `str`, `None`)** from [Chapter 2](./ch02-built-in-scalar-types-and-values.md).
- **Type conversion and truthiness** from [Chapter 3](./ch03-type-conversion-and-coercion.md).

---

## 3. Simple Point-by-Point Explanations

### 3.1 Arithmetic Operators

**Everyday Analogy:**
Standard arithmetic operators work just like the buttons on a basic calculator: adding prices, subtracting discounts, multiplying quantities, and dividing bills.

**Technical Definition:**
Python supports seven core arithmetic operators:
- `+` (Addition): `5 + 3` -> `8`
- `-` (Subtraction): `5 - 3` -> `2`
- `*` (Multiplication): `5 * 3` -> `15`
- `/` (True division): `5 / 2` -> `2.5`
- `//` (Floor division): `5 // 2` -> `2`
- `%` (Modulo / remainder): `5 % 2` -> `1`
- `**` (Exponentiation / power): `5 ** 2` -> `25`

Plus unary `+` and `-` for positive/negative signs (e.g., `-x`).

---

### 3.2 True Division `/`, Floor Division `//`, Modulo `%`, and `divmod`

**Everyday Analogy:**
Imagine you have **17 slices of pizza** and **5 friends**:
- **True division (`17 / 5`):** Everyone gets an exact share of `3.4` slices.
- **Floor division (`17 // 5`):** Everyone gets `3` **whole** slices.
- **Modulo (`17 % 5`):** There are `2` **leftover** slices in the box.
- **`divmod(17, 5)`:** Gives you *both* answers at once: `(3, 2)` (3 whole slices each, 2 leftover).

**Technical Definition:**
- **`/` (True Division):** Always returns a `float`, even when dividing evenly (`10 / 2 == 5.0`).
- **`//` (Floor Division):** Divides and rounds the result **down** toward negative infinity (`math.floor(a / b)`). Returns `int` if both operands are `int`, or `float` if either is `float`.
- **`%` (Modulo):** Returns the remainder after floor division.
- **`divmod(a, b)`:** Built-in function returning the tuple `(a // b, a % b)` in a single operation (faster than computing both separately for large numbers).

```python
print(17 / 5)          # 3.4
print(17 // 5)         # 3
print(17 % 5)          # 2
print(divmod(17, 5))   # (3, 2)

# Dividing by zero always raises ZeroDivisionError!
# print(10 / 0)        # ZeroDivisionError: division by zero
```

---

### 3.3 Floor Division and Modulo Semantics with Negative Numbers

**Everyday Analogy:**
Think of an elevator in a building with basement floors (`-1`, `-2`, `-3`, ...). If you are between floor `-3` and floor `-4` (at `-3.5`), **floor** division drops you down to the floor below you: **`-4`**, *not* `-3`!

**Technical Definition:**
In Python, `a // b` rounds toward **negative infinity** (unlike C or Java, which truncate toward zero). And Python guarantees the fundamental identity:

`(a // b) * b + (a % b) == a`

Because `//` rounds toward negative infinity, the remainder `a % b` **always has the same sign as the divisor `b`** (or is `0`)!

```python
print(-7 // 2)   # -4  (because -7 / 2 = -3.5, floored down to -4)
print(-7 % 2)    # 1   (because (-4 * 2) + 1 = -7; positive like divisor 2!)

print(7 // -2)   # -4  (because 7 / -2 = -3.5, floored down to -4)
print(7 % -2)    # -1  (because (-4 * -2) + (-1) = 7; negative like divisor -2!)
```

Why is this useful? In Python, `x % 2 == 1` *always* means `x` is odd—even if `x` is negative (`-7 % 2 == 1`)! In languages like C/Java, `-7 % 2` is `-1`, which breaks naive odd-number checks.

---

### 3.4 Exponentiation `**` and Three-Argument `pow()`

**Everyday Analogy:**
`**` is "multiply this number by itself N times." Three-argument `pow(base, exp, mod)` is like asking for the last digits of a massive power—for example, *"What is the remainder when `2` to the power of `1000` is divided by `13`?"*—without actually writing out a 300-digit number!

**Technical Definition:**
- **`a ** b`**: Raises `a` to the power of `b`. Note that `**` is **right-associative**: `2 ** 3 ** 2` means `2 ** (3 ** 2) = 2 ** 9 = 512`, not `(2 ** 3) ** 2 = 64`.
- **`pow(base, exp)`**: Same as `base ** exp`.
- **`pow(base, exp, mod)`**: Computes `(base ** exp) % mod` using *modular exponentiation* (a shortcut that keeps numbers tiny by taking the remainder at each step—used in **RSA**, the encryption that protects website logins and credit cards), which is dramatically faster and uses almost no memory!

```python
print(2 ** 10)          # 1024
print(2 ** 3 ** 2)      # 512 (right-to-left: 2 ** 9)
print(-2 ** 2)          # -4  (Wait! ** binds tighter than unary -: -(2 ** 2)!)
print((-2) ** 2)        # 4

# Fast modular exponentiation (used in RSA encryption):
print(pow(2, 1000, 13)) # 3 (instant, even for huge exponents!)
```

---

### 3.5 Comparison Operators and Chained Comparisons

**Everyday Analogy:**
On a roller coaster sign: *"Height must be between 48 inches and 78 inches."* In math, you write `48 <= height <= 78`. Python lets you write that exact same natural expression!

**Technical Definition:**
Python's six value-comparison operators return `True` or `False`:
- `==` (equal to), `!=` (not equal to)
- `<` (less than), `<=` (less than or equal to)
- `>` (greater than), `>=` (greater than or equal to)

Python also supports **chained comparisons**: `a < b < c` is automatically evaluated as `(a < b) and (b < c)`, except `b` is only evaluated **once**!

```python
age = 25
print(18 <= age <= 65)     # True (same as 18 <= age and age <= 65)

x = 5
print(1 < x < 10 > 3)      # True (all links in the chain must hold)

# Subtle trap: chaining != can be misleading!
print(1 != 2 != 1)         # True! Because (1 != 2) and (2 != 1) — it does NOT check if all 3 are distinct!
```

---

### 3.6 Logical Operators `and`, `or`, `not` (They Return Operands!)

**Everyday Analogy:**
Imagine a backup plan: *"Grab my umbrella `or` grab a raincoat."* You don't come back holding the word `True`—you come back holding the **actual umbrella** (if you had one) or the **raincoat**!

**Technical Definition:**
- **`not x`**: Always returns a `bool` (`True` if `x` is falsy, `False` if `x` is truthy).
- **`x and y`**: Returns **`x`** if `x` is falsy; otherwise returns **`y`**.
- **`x or y`**: Returns **`x`** if `x` is truthy; otherwise returns **`y`**.

Notice that `and` and `or` do **not** convert the result to `bool`—they return one of the actual operand values!

```python
print(not 0)               # True
print("Alice" or "Guest")  # "Alice" (truthy, so returned immediately)
print("" or "Guest")       # "Guest" ("" is falsy, so falls back to "Guest")
print(0 and 100)           # 0 (falsy, so returned immediately)
print(5 and 100)           # 100 (5 is truthy, so returns second operand)
```

This is why `name = user_input or "Anonymous"` is such a common Python idiom for default values (just be careful if `0` or `""` is a valid value you want to keep!).

---

### 3.7 Short-Circuit Evaluation

**Everyday Analogy:**
Suppose a rule says: *"To ride, you must have a ticket `and` be over 12."* If you walk up without a ticket, the attendant stops you immediately—they don't bother asking your age, because the first check already failed!

**Technical Definition:**
Python evaluates `and` and `or` from left to right and **stops as soon as the outcome is determined** (short-circuiting):
- In `A and B`: If `A` is falsy, `B` is **never evaluated**.
- In `A or B`: If `A` is truthy, `B` is **never evaluated**.

This is super useful for guarding against errors like dividing by zero or accessing `None`:
```python
count = 0
total = 100

# Safe! Because count != 0 is False, Python never runs (total / count)
if count != 0 and (total / count) > 10:
    print("High average")

user_name = None
# Safe! Because user_name is falsy, Python never calls .upper() on None
if user_name and user_name.upper() == "ADMIN":
    print("Welcome, Admin!")
```

```mermaid
flowchart LR
    subgraph AND["A and B"]
        A1["Evaluate A"] --> A2{"Is A falsy?"}
        A2 -- "Yes (short-circuit)" --> A3["Return A (B skipped)"]
        A2 -- "No (truthy)" --> A4["Evaluate and return B"]
    end
    subgraph OR["A or B"]
        O1["Evaluate A"] --> O2{"Is A truthy?"}
        O2 -- "Yes (short-circuit)" --> O3["Return A (B skipped)"]
        O2 -- "No (falsy)" --> O4["Evaluate and return B"]
    end
```

---

### 3.8 Membership Operators `in` and `not in`

**Everyday Analogy:**
Checking if your name is on a guest list (`"Alice" in guests`) or checking if a word appears in a sentence (`"urgent" in email_subject`).

**Technical Definition:**
`in` and `not in` test whether a value exists inside a collection or sequence (like a `str`, `list`, `tuple`, `set`, or `dict`).
- For `str`: checks for a **substring** (`"cat" in "caterpillar"` -> `True`).
- For `list` / `tuple`: checks each element one by one (`3 in [1, 2, 3]` -> `True`).
- For `dict`: checks the **keys** only, *not* the values!
- For `set` / `dict`: lookup is near-instantaneous using a **hash table** (an index that jumps straight to an item without scanning — covered in Ch 9), even with millions of items.

```python
fruits = ["apple", "banana", "cherry"]
print("banana" in fruits)       # True
print("mango" not in fruits)    # True

scores = {"Alice": 95, "Bob": 80}
print("Alice" in scores)        # True  (checks keys)
print(95 in scores)             # False (95 is a value, not a key!)
print(95 in scores.values())    # True
```

---

### 3.9 Identity Operators `is` and `is not`

**Everyday Analogy:**
Imagine two identical-looking houses (`==` — same blueprint, same paint). Are they the **exact same physical house** at the same street address (`is`), or two separate houses that just happen to look alike?

**Technical Definition:**
- **`==`** compares **values** (do these two objects have equal contents?).
- **`is`** compares **object identity** (`id(a) == id(b)` — are `a` and `b` literally the *same object in memory*?).

**Golden Rule:** Only use `is` and `is not` for singletons—primarily **`None`** (`if x is None:` or `if x is not None:`). Never use `is` to compare numbers or strings!

```python
a = [1, 2, 3]
b = [1, 2, 3]
c = a

print(a == b)     # True  (same contents)
print(a is b)     # False (two different list objects in memory)
print(a is c)     # True  (c points to the exact same list object as a)

result = None
print(result is None)  # True (always use 'is None', never '== None')
```

---

### 3.10 Augmented Assignment and In-Place Semantics (`+=` on Lists vs Tuples)

**Everyday Analogy:**
Imagine writing on a whiteboard (`list`, mutable) versus carving into stone (`tuple`, immutable):
- When you add a line to a whiteboard (`+=` on a `list`), you modify the **same whiteboard** in place. Everyone looking at that whiteboard sees the new line.
- When you "add" a word to a stone tablet (`+=` on a `tuple`), you can't change the stone—so you carve a **brand-new tablet** and point your label at the new one.

**Technical Definition:**
Augmented assignment operators (`+=`, `-=`, `*=`, `/=`, `//=`, `%=`, `**=`, etc.) combine an operation with assignment. Under the hood, `a += b` tries to mutate `a` **in place** (via `__iadd__`).
- **Mutable types (`list`)**: `+=` modifies the existing list in place (same `id()`).
- **Immutable types (`int`, `str`, `tuple`)**: `+=` creates a *new* object and rebinds the variable name (new `id()`).

```python
# Mutable list: += mutates in place!
list_a = [1, 2]
list_b = list_a         # Both names point to the SAME list
list_a += [3]
print(list_a)           # [1, 2, 3]
print(list_b)           # [1, 2, 3]  <-- list_b changed too!

# Immutable tuple: += creates a NEW tuple!
tup_a = (1, 2)
tup_b = tup_a           # Both names point to the same tuple
tup_a += (3,)
print(tup_a)            # (1, 2, 3)
print(tup_b)            # (1, 2)     <-- tup_b is untouched!
```

---

### 3.11 Bitwise Operators

> **Specialized Topic (Skim for Now):** You rarely need binary bit-shifting (`&`, `|`, `^`, `~`, `<<`, `>>`) in beginner Python—feel free to skim this section and come back when you work with permissions, networking, or low-level data.

**Everyday Analogy:**
Imagine a row of 8 tiny light switches, each either `1` (ON) or `0` (OFF). Bitwise operators let you flip, combine, or slide those individual switches directly.

**Technical Definition:**
Bitwise operators work on the binary (`1`s and `0`s) representation of integers:
- `&` (AND): `1` only if *both* bits are `1`.
- `|` (OR): `1` if *either* bit is `1`.
- `^` (XOR): `1` if the bits are *different*.
- `~` (NOT): Flips all bits (`~x == -(x + 1)`).
- `<<` (Left shift): Shifts bits left, filling with `0`s (equivalent to multiplying by `2 ** n`).
- `>>` (Right shift): Shifts bits right (equivalent to floor-dividing by `2 ** n`).

```python
a = 0b1100  # 12
b = 0b1010  # 10

print(bin(a & b), a & b)   # 0b1000 8
print(bin(a | b), a | b)   # 0b1110 14
print(bin(a ^ b), a ^ b)   # 0b110  6
print(1 << 3)              # 8  (1 * 2^3)
print(16 >> 2)             # 4  (16 // 2^2)
```

In everyday backend Python, bitwise operators are mostly used for **permission flags** (e.g., `READ | WRITE`), **network masks**, and **cryptography/hashing**.

---

### 3.12 Matrix Multiplication Operator `@`

> **Specialized Topic (Skim for Now):** `@` is only used by math and AI libraries like NumPy and PyTorch—skip this for now if you haven't studied matrices in school yet.

**Everyday Analogy:**
In spreadsheets, data science, or 3D graphics, you often multiply entire grids of numbers (matrices) together, not just single numbers.

**Technical Definition:**
Introduced in Python 3.5, `@` (and `@=`) is a dedicated operator for **matrix multiplication**. Built-in Python types (`int`, `list`) do *not* implement `@`—it exists specifically for scientific, math, and machine-learning libraries like **NumPy** and **PyTorch**.

```python
# With NumPy (if installed):
# import numpy as np
# A = np.array([[1, 2], [3, 4]])
# B = np.array([[5, 6], [7, 8]])
# print(A @ B)
# [[19 22]
#  [43 50]]
```

---

### 3.13 Conditional Expressions (Ternary Operator)

**Everyday Analogy:**
A compact one-line decision: *"Call it `'Adult'` if age is at least 18, otherwise call it `'Minor'`."*

**Technical Definition:**
Python's conditional expression has the syntax:
`value_if_true if condition else value_if_false`

It evaluates `condition` first, and only evaluates the chosen branch (short-circuiting).

```python
age = 20
label = "Adult" if age >= 18 else "Minor"
print(label)  # Adult

# Great for simple inline choices:
items = [1, 2, 3]
print(f"Found {len(items)} {'item' if len(items) == 1 else 'items'}")
```

> **Tip:** Avoid nesting ternary expressions inside each other (`a if x else b if y else c`)—use a normal `if / elif / else` block when there are more than two branches.

---

### 3.14 Operator Precedence and Associativity

**Everyday Analogy:**
Just like PEMDAS/BODMAS in school math (`2 + 3 * 4` means `2 + (3 * 4) = 14`, not `20`), Python has a strict order of operations so expressions are never ambiguous.

**Technical Definition:**
- **Precedence** decides *which* operator runs first (`*` before `+`, `not` before `and`, `and` before `or`).
- **Associativity** decides the direction when operators have the *same* precedence:
  - Most operators are **left-to-right**: `10 - 3 - 2` is `(10 - 3) - 2 = 5`.
  - Exponentiation `**` is **right-to-left**: `2 ** 3 ** 2` is `2 ** (3 ** 2) = 512`.

**Simplified Precedence Order (Highest to Lowest):**
1. `()` (Parentheses)
2. `**` (Exponentiation — right-to-left)
3. `+x`, `-x`, `~x` (Unary plus, minus, bitwise NOT)
4. `*`, `@`, `/`, `//`, `%`
5. `+`, `-`
6. `<<`, `>>`
7. `&`, then `^`, then `|`
8. Comparisons & identity/membership: `<`, `<=`, `>`, `>=`, `!=`, `==`, `in`, `not in`, `is`, `is not`
9. `not`
10. `and`
11. `or`
12. `if ... else` (Conditional expression)

**Rule of Thumb:** Whenever an expression mixes different kinds of operators (especially bitwise or `and`/`or`/`not`), add parentheses `()` to make your intent crystal clear!

---

### 3.15 The `operator` Module

**Everyday Analogy:**
Normally, `+` is a symbol glued between two numbers. The `operator` module puts `+` into a neat labeled button (`operator.add`) that you can hand to another function—like passing a "how to sort" or "how to combine" rule.

**Technical Definition:**
Python's built-in `operator` module provides fast C-implemented functions for every operator:
- `operator.add(a, b)` -> `a + b`
- `operator.mul(a, b)` -> `a * b`
- `operator.itemgetter(i)` -> grabs index/key `i` (great for sorting lists of tuples or dicts!)
- `operator.attrgetter("name")` -> grabs `.name` attribute

```python
import operator

print(operator.add(3, 4))       # 7
print(operator.floordiv(7, 2))  # 3

# Real-world use: sort a list of (name, score) tuples by score!
players = [("Alice", 85), ("Bob", 95), ("Charlie", 70)]
ranked = sorted(players, key=operator.itemgetter(1), reverse=True)
print(ranked)  # [('Bob', 95), ('Alice', 85), ('Charlie', 70)]
```

---

### 3.16 Operator Overloading Preview

**Everyday Analogy:**
Think of `+` as a universal "combine" button. For numbers, combining means adding (`2 + 3 = 5`). For strings, combining means gluing together (`"Hi " + "Sam"`). For a `ShoppingCart` you invent later, combining could mean merging two carts!

**Technical Definition:**
In Python, operators work by calling **secret hooks (dunder methods)** on objects (you'll build these yourself in Phase 2 OOP!):
- `a + b` calls `a.__add__(b)`
- `a == b` calls `a.__eq__(b)`
- `a < b` calls `a.__lt__(b)`
- `x in a` calls `a.__contains__(x)`
- `a += b` calls `a.__iadd__(b)`

This is called **operator overloading**—the same operator symbol behaves appropriately for different types.

---

## 4. How It Works Under the Hood

When Python executes `a + b`:
1. It looks up `type(a).__add__(a, b)`.
2. If `a` knows how to add `b`, it returns the result.
3. If `a` returns `NotImplemented`, Python tries the reverse hook on `b`: `type(b).__radd__(b, a)`.
4. If both return `NotImplemented`, Python raises `TypeError`.

And when Python evaluates `a < b < c`:
1. Python evaluates `a` and `b` once.
2. It checks `a < b`. If `False`, it **short-circuits** and returns `False` without even evaluating `c`!
3. If `True`, it evaluates `c` and returns `b < c`.

---

## 5. Step-by-Step Code Examples

### Example 1: Formatting Seconds into Hours, Minutes, and Seconds with `divmod`

```python
total_seconds = 3725

# Step 1: Split into minutes and remaining seconds
minutes, seconds = divmod(total_seconds, 60)

# Step 2: Split minutes into hours and remaining minutes
hours, minutes = divmod(minutes, 60)

print(f"{hours}h {minutes}m {seconds}s")  # 1h 2m 5s
```

### Example 2: Safe Default & Guard Pattern with Short-Circuiting

```python
def get_display_name(profile: dict | None) -> str:
    # Step 1: Guard against None with 'is not None' and short-circuiting
    if profile is not None and "nickname" in profile and profile["nickname"]:
        return profile["nickname"]

    # Step 2: Fallback using 'or'
    name = profile.get("name") if profile is not None else None
    return name or "Guest User"

print(get_display_name(None))                          # Guest User
print(get_display_name({"name": "Sam"}))               # Sam
print(get_display_name({"name": "Sam", "nickname": "Sammy"}))  # Sammy
```

---

## 6. Common Beginner Mistakes

1. **Using `is` instead of `==` for values:**
   - `x = 1000; y = 1000; x is y` can be `False`! Always use `==` for comparing values, and reserve `is` for `None` (`x is None`).
2. **Writing `if x == 1 or 2:` instead of `if x == 1 or x == 2:`:**
   - Python reads `(x == 1) or (2)`. Since `2` is truthy, the condition is **always `True`**! Use `if x in (1, 2):` instead.
3. **Forgetting `-2 ** 2` is `-4`:**
   - `**` has higher precedence than unary `-`, so `-2 ** 2` means `-(2 ** 2) = -4`. Write `(-2) ** 2` if you want `4`.
4. **Assuming `and` / `or` always return `True` or `False`:**
   - `"hello" and "world"` returns `"world"`, not `True`.
5. **Mutating a shared list with `+=`:**
   - `b = a; a += [4]` changes `b` too because `+=` mutates lists in place! Use `a = a + [4]` if you want a new list.

---

## 7. Real-World Usage

- **Pagination & Grid Layouts:** `total_pages = (total_items + page_size - 1) // page_size` or `divmod(index, columns)` to find `(row, col)`.
- **Circular Wrap-Around (Clocks / Carousels):** `(current_index + 1) % len(items)` wraps seamlessly back to `0` at the end of a list.
- **API Guard Clauses:** `if user is not None and user.is_active:` prevents `AttributeError` when a user isn't logged in.
- **Sorting Records:** `sorted(users, key=operator.itemgetter("created_at"))`.

---

## 8. Quick Cheat Sheet

| Operator / Tool | Meaning | Example | Result |
| :--- | :--- | :--- | :--- |
| `/` vs `//` | True vs Floor division | `7 / 2`, `7 // 2`, `-7 // 2` | `3.5`, `3`, `-4` |
| `%` / `divmod` | Remainder / `(quot, rem)` | `-7 % 2`, `divmod(7, 2)` | `1`, `(3, 1)` |
| `**` / `pow` | Power / Modular power | `2 ** 3 ** 2`, `pow(2, 10, 5)` | `512`, `4` |
| Chained compare | All comparisons must hold | `10 <= x <= 20` | `bool` (`x` evaluated once) |
| `and` / `or` | Short-circuit operand return | `"" or "def"`, `0 and 5` | `"def"`, `0` |
| `in` / `not in` | Membership test | `"a" in "cat"`, `"k" in {"k": 1}` | `True`, `True` |
| `is` / `is not` | Same object in memory | `x is None` | `bool` |
| `+=` | In-place on mutable, new on immutable | `lst += [1]` vs `tup += (1,)` | Mutates `lst`, rebinds `tup` |
| Bitwise | `&`, `|`, `^`, `~`, `<<`, `>>` | `1 << 4` | `16` |
| Ternary | `A if cond else B` | `"Yes" if ok else "No"` | `"Yes"` or `"No"` |
| `operator` | Function forms of operators | `operator.itemgetter(1)` | Fast key function |

---

## 9. Practice Exercises

1. **Negative Modulo Check:** Without running Python first, predict `-10 // 3` and `-10 % 3`, then verify that `(-10 // 3) * 3 + (-10 % 3) == -10`.
2. **Short-Circuit Trap:** What does `0 or [] or "Python" or 42` evaluate to? What about `1 and "hi" and 0 and "bye"`?
3. **Fix the Bug:** Fix this broken condition: `if status == "ok" or "created":` so it actually checks if `status` is one of those two strings.
4. **Time Converter:** Given `minutes = 135`, use `divmod()` to print `"2 hours and 15 minutes"`.

---

## 10. Mastery Checkpoint

Before moving to [Chapter 5: Strings and Text](./ch05-strings-and-text.md), make sure you can answer **yes** to all of these:
- [ ] Can I explain the difference between `/`, `//`, and `%`, including how `//` and `%` behave with negative numbers?
- [ ] Do I know what `and` and `or` actually return, and how short-circuit evaluation prevents errors?
- [ ] Can I explain when to use `==` versus `is`?
- [ ] Do I understand why `a += [1]` mutates a `list` in place while `t += (1,)` creates a new `tuple`?
- [ ] Can I read operator precedence (like `-2 ** 2` and `not a and b`) and use parentheses when needed?
