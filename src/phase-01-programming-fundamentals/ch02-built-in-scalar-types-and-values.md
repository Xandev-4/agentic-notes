# Chapter 2: Built-in Scalar Types and Values

## 1. Introduction

In Chapter 1, you learned that Python attaches **names** (sticky notes) to **objects** in memory. Now it is time to look closely at the objects themselves!

Before you build lists of users or databases of products, you need the fundamental building blocks—called **scalar types** (single, indivisible values like a number, a truth value, a piece of text, or "nothing"). In this chapter, you will discover why Python integers never overflow, why `0.1 + 0.2` surprises almost every programmer on Earth, how to handle money safely, and what Python secretly considers "empty" or "false."

---

## 2. Prerequisites

- **Chapter 1:** Understanding that variables are names bound to objects, what `type()` and `isinstance()` do, and the difference between `is` and `==`.
- **Prior math knowledge:** Just basic arithmetic (`+`, `-`, `*`, `/`) and decimals! Any specialized math terms (like imaginary numbers or scientific notation) are explained from scratch.
- **Python version:** Examples target **Python 3.13 / 3.14**.

---

## 3. Simple Point-by-Point Explanations

### 3.1 `int` and Arbitrary-Precision Integers

**Everyday Analogy:**
Imagine a car's mechanical odometer—it only has 6 digits (`999999`), so if you drive one more mile, it rolls over to `000000` (an **overflow**). Many programming languages (like C or Java) have fixed-size integers that overflow just like that odometer.

Python's `int` is like an **expandable accordion notebook**: if a number gets too big for one page, Python automatically staples another page onto it. As long as your computer has RAM, Python integers can grow to hundreds or thousands of digits without ever overflowing!

**Technical Definition:**
The **`int`** type represents whole numbers (positive, negative, or zero) with **arbitrary precision**. Unlike fixed-width 32-bit or 64-bit integers in C, Python allocates memory dynamically for large integers. You can also write large integers with underscores for readability (e.g., `1_000_000`) or in binary (`0b1010`), octal (`0o12`), and hexadecimal (`0xFF`).

---

### 3.2 `float` and IEEE 754 Doubles

> **Deep Dive (Optional — skim on your first read):** You only need to know that `float` represents decimals and can have tiny rounding quirks—the 64-bit IEEE 754 hardware details below are bonus context.

**Everyday Analogy:**
Think of a standard pocket calculator display that only fits 10 digits. To show huge numbers (like the distance to the Sun) or tiny numbers (like the width of an atom), it switches to **scientific notation** (`1.496e11`). A `float` (short for *floating-point number*) works the same way, except inside the computer it uses **base 2 (binary)** instead of base 10.

**Technical Definition:**
Python's **`float`** represents real numbers with a decimal point (like `3.14` or `-0.001`) or exponent (`2.5e6`). On almost all modern platforms, a Python `float` is implemented as an **IEEE 754 double-precision (64-bit) binary floating-point number** (matching a `double` in C), giving roughly 15–17 significant decimal digits of precision.

---

### 3.3 Floating-Point Precision Problems

**Everyday Analogy:**
In base 10 (everyday math), can you write the fraction $\frac{1}{3}$ as an exact finite decimal? No! You get `0.3333333...` forever, and if you chop it off at `0.3333`, then `0.3333 + 0.3333 + 0.3333` equals `0.9999`, not `1.0`.

Computers count in **binary (base 2)**. In binary, simple decimal numbers like `0.1` ($\frac{1}{10}$) repeat forever—just like $\frac{1}{3}$ does in base 10! Because a 64-bit `float` must chop off the infinite binary digits, `0.1 + 0.2` evaluates to `0.30000000000000004` instead of `0.3`.

**Technical Definition:**
Because IEEE 754 binary floating-point numbers store values as sums of powers of 2 ($2^{-1}, 2^{-2}, 2^{-3}, \dots$), most base-10 fractions (such as `0.1`, `0.2`, `0.3`) have **no exact finite binary representation**. Tiny rounding errors accumulate during arithmetic, which is why you must **never** use `float` for exact financial calculations (like bank balances) and should avoid direct `==` comparisons on floats.

---

### 3.4 `decimal.Decimal` and `fractions.Fraction`

**Everyday Analogy:**
If a binary float is like measuring with a ruler marked only in halves, quarters, and eighths (great for carpentry, awkward for cents), then:
- **`decimal.Decimal`** is a **base-10 accounting calculator**: it stores `0.10` *exactly* as `0.10`, making it ideal for dollars and cents.
- **`fractions.Fraction`** is **elementary-school fraction math**: it keeps `1/3` as a numerator `1` and denominator `3` forever, never rounding at all!

**Technical Definition:**
Python's **standard library** (the built-in toolbox that ships with Python) includes two exact numeric types:
- **`decimal.Decimal`**: Arbitrary-precision **base-10** floating-point arithmetic. Pass strings (`Decimal("0.1")`), not floats (`Decimal(0.1)`), so you don't import the float's binary rounding error!
- **`fractions.Fraction`**: Exact **rational number** arithmetic storing a numerator and denominator (`Fraction(1, 3) + Fraction(1, 6) == Fraction(1, 2)`).

---

### 3.5 `math.isclose` and Safe Float Comparison

**Everyday Analogy:**
When two carpenters measure a plank and get `100.0000000001 cm` and `100.0 cm`, they don't argue that the boards are different sizes—they check if the numbers are **"close enough"** within a tiny tolerance.

**Technical Definition:**
Because `0.1 + 0.2 == 0.3` is `False`, Python provides **`math.isclose(a, b, *, rel_tol=1e-09, abs_tol=0.0)`** (from the `math` module). It returns `True` if two floats are within a relative tolerance (default `1e-9`, meaning 99.9999999% agreement) or an absolute tolerance (`abs_tol`, useful when comparing numbers near `0.0`).

---

### 3.6 `complex` Numbers

> **Deep Dive (Optional — skim on your first read):** Complex numbers ($\sqrt{-1}$) are mainly for electrical engineering, physics, and signal processing—skip this for now if you haven't met imaginary numbers in math yet.

**Everyday Analogy:**
Regular numbers live on a flat horizontal number line (left for negative, right for positive). **Complex numbers** add a second vertical axis (up and down) so you can describe points on a 2D map—used heavily in electrical engineering, signal processing, and quantum physics.

**Technical Definition:**
Python has built-in support for **`complex`** numbers in the form `a + bj`, where `a` is the real part (`float`), `b` is the imaginary part (`float`), and `j` represents $\sqrt{-1}$ (engineering notation). Example: `z = 3 + 4j`, with `z.real == 3.0` and `z.imag == 4.0`.

---

### 3.7 `nan` and `inf`

**Everyday Analogy:**
What happens on a calculator if a number grows bigger than the universe, or if an experiment produces "Not a Number" (like dividing zero by zero)? Instead of crashing immediately, IEEE 754 floats have two special marker values:
- **`inf` (Infinity):** Larger than any real number (`float("inf")`), or `-inf` for negative infinity.
- **`nan` (Not a Number):** A corrupted or undefined numeric result (`float("nan")`).

**Technical Definition:**
In Python, `math.inf` (or `float("inf")`) and `math.nan` (or `float("nan")`) represent IEEE 754 special float values:
- `inf` behaves as expected in comparisons (`math.inf > 10**100` is `True`).
- **`nan` has a famous quirk:** By IEEE 754 standard, `nan` is **not equal to anything—not even itself!** So `math.nan == math.nan` is `False`. Always use **`math.isnan(x)`** and **`math.isinf(x)`** to test for them.

---

### 3.8 `sys.maxsize` and `sys.float_info`

> **Deep Dive (Optional — skim on your first read):** Hardware limits like `sys.maxsize` and `sys.float_info` are handy reference tools, not something you need to memorize right away.

**Everyday Analogy:**
Every shipping container has a specification plate stamped on the door telling you its maximum load. In Python, the `sys` module lets you inspect your computer's hardware limits.

**Technical Definition:**
- **`sys.maxsize`**: The largest positive integer supported by the platform's native pointer size (typically $2^{63} - 1 \approx 9.22 \times 10^{18}$ on 64-bit systems). Note: `int` itself can still grow far beyond `sys.maxsize`; this constant mainly marks the maximum size of built-in containers like lists or strings on your OS.
- **`sys.float_info`**: A structured object reporting your platform's IEEE 754 `float` limits—such as `max` ($\approx 1.797 \times 10^{308}$), `min` ($\approx 2.225 \times 10^{-308}$), and `dig` (`15`, the guaranteed decimal digits of precision).

---

### 3.9 `bool` as a Subclass of `int`

> **Beginner Gloss — Subclass:** A **subclass** is a specialized child version of an existing type—like how a *Golden Retriever* is a specialized kind of *Dog*. Everything true of a Dog is also true of a Golden Retriever.

**Everyday Analogy:**
Light switches have only two positions: **On (`True`)** and **Off (`False`)**. Inside computer hardware, "On" is stored as `1` and "Off" is stored as `0`. Python keeps that heritage!

**Technical Definition:**
Python's **`bool`** type has exactly two singleton values: **`True`** and **`False`**. Formally, `bool` is a **subclass of `int`**, where `True == 1` and `False == 0`. That is why `isinstance(True, int)` is `True` and `True + True == 2` works (though you should avoid doing arithmetic on booleans in real code because it hurts readability!).

---

### 3.10 `None` and `NoneType`

**Everyday Analogy:**
Imagine a form with a box for "Middle Name." If someone doesn't have a middle name, leaving it blank is different from writing `"Unknown"` or `"0"`. In Python, **`None`** is the official "intentionally empty / no value yet" marker.

**Technical Definition:**
**`None`** is the sole instance of **`NoneType`** (`type(None)`). It is a **singleton** (only one `None` object ever exists in a Python process) commonly returned by functions that don't explicitly `return` a value, or used as a default placeholder for optional arguments. Always check for it with **`x is None`** or **`x is not None`**.

---

### 3.11 `str` and `bytes` Overview

**Everyday Analogy:**
- A **`str` (string)** is **human-readable text**—letters, emojis, accented characters (`"Hello 🌍"`).
- **`bytes`** is **raw computer data**—a sequence of numbers from `0` to `255` (`b"Hello"`), which is what files on disk and network cables actually transmit.

**Technical Definition:**
- **`str`**: An immutable sequence of **Unicode code points** (text characters from every human language plus emojis). Written with quotes (`"text"`, `'text'`).
- **`bytes`**: An immutable sequence of **8-bit integers** (`0–255`), written with a `b` prefix (`b"raw"`). Converting between `str` and `bytes` is done explicitly via `.encode("utf-8")` and `.decode("utf-8")`, which you will explore deeply in Chapter 5.

---

### 3.12 Small-Integer Caching and String Interning

> **Deep Dive (Optional — skim on your first read):** CPython's internal caching (`-5` to `256`) and string interning explain *why* `is` behaves weirdly on numbers—just remember the rule: always use `==` for values.

**Everyday Analogy:**
If a busy coffee shop prints 10,000 paper cups that all say `"Small"`, it doesn't design a brand-new logo each time—it keeps a stack of pre-printed `"Small"` cups ready to hand out. Python does the same optimization behind the scenes for common numbers and identifier-like strings!

**Technical Definition:**
- **Small-integer caching (CPython):** CPython pre-allocates and reuses integer objects from **`-5` through `256`** (inclusive). Every time you write `a = 42` and `b = 42`, both point to the same cached object (`a is b` is `True`), whereas `1000 is 1000` across separate statements may be `False`.
- **String interning:** Python automatically **interns** (caches and reuses) short strings that look like valid identifiers (e.g., `"hello_world"`), so dictionary key lookups can compare memory addresses quickly. You can also request interning manually via `sys.intern()`.

> **Important:** Caching and interning are **CPython implementation details**, not language guarantees. **Never** rely on `is` to compare integers or strings—always use `==`!

```mermaid
flowchart LR
    subgraph Cached["Small-Integer Cache (-5 to 256)"]
        direction LR
        a42["a = 42"] --> obj42["Shared PyObject: int 42"]
        b42["b = 42"] --> obj42
    end

    subgraph Uncached["Outside Cache (e.g., 1000)"]
        direction LR
        c1000["c = 1000"] --> obj1000a["PyObject A: int 1000"]
        d1000["d = 1000"] --> obj1000b["PyObject B: int 1000"]
    end
```

---

### 3.13 Truthy and Falsy Values

**Everyday Analogy:**
When you ask a friend, *"Do you have any snacks?"* you don't just accept `"Yes"` or `"No"`. If they hold up an empty bag, that means **No (Falsy)**; if they hold up a bag with 3 pretzels, that means **Yes (Truthy)**.

**Technical Definition:**
In Python, *any* object can be evaluated in a boolean context (like `if x:` or `bool(x)`).
- **Falsy values** (evaluate to `False`):
  - `False` and `None`
  - Zero of any numeric type: `0`, `0.0`, `0j`, `Decimal(0)`, `Fraction(0, 1)`
  - Empty sequences and collections: `""` (empty string), `b""`, `[]` (empty list), `()` (empty tuple), `{}` (empty dict), `set()`
- **Truthy values:** Everything else! (Non-zero numbers like `-5` or `0.001`, non-empty strings like `"False"` or `" "`, non-empty collections like `[0]`).

---

### 3.14 Immutability of Scalars

**Everyday Analogy:**
Just like a printed postcard from Chapter 1, every scalar value (`int`, `float`, `bool`, `complex`, `None`, `str`, `bytes`) is **immutable**. You cannot reach inside the number `5` and turn it into `6`—you can only create `6` and move your sticky note.

**Technical Definition:**
All built-in scalar types (`int`, `float`, `complex`, `bool`, `NoneType`, `str`, `bytes`) are **immutable**. Once created, their value never changes, which makes them safe to share across variables (no aliasing surprises!) and eligible to be used as dictionary keys.

---

### 3.15 The Numeric Tower (`numbers` ABCs)

> **Deep Dive (Optional — skim on your first read):** The `numbers` hierarchy is useful when writing reusable library code later—feel free to skim this on your first pass.

> **Beginner Gloss — ABC (Abstract Base Class):** An **ABC** is like a job description or checklist—it defines what a category of objects *can do* (e.g., "can be added and multiplied") without being a concrete object itself.

**Everyday Analogy:**
Think of Russian nesting dolls—or mathematical sets:
- Every whole number (`int`) is also a fraction (`Rational`).
- Every fraction is also a real number (`Real`).
- Every real number is also a `Complex` number (with imaginary part `0`).
- Every complex number is a `Number`.

**Technical Definition:**
Python's **`numbers`** module (PEP 3141) defines a hierarchy of **Abstract Base Classes (ABCs)** called the **numeric tower**:
`Number` $\supset$ `Complex` $\supset$ `Real` $\supset$ `Rational` $\supset$ `Integral`.
This lets you write flexible type checks: `isinstance(x, numbers.Real)` matches `int`, `float`, and `Fraction` all at once, without listing every type manually! (Note: `Decimal` is intentionally *not* under `Real` because it does not mix automatically with binary `float`.)

---

### 3.16 Integer-to-String Conversion Limits (Security)

**Everyday Analogy:**
Imagine a receptionist who converts spoken numbers into written digits. If a prankster phones in and asks them to write out a 10-million-digit number, the receptionist will spend all day writing and freeze up the entire office!

**Technical Definition:**
Converting a giant `int` to a `str` (or vice versa, `int("123...")`) takes quadratic time ($O(n^2)$ — meaning a number 10× longer takes ~100× more work) for base-10 conversion, which attackers exploited for **Denial-of-Service (DoS)** attacks—sending a huge JSON integer to freeze a web server.
Starting in Python 3.11 (and active in 3.13/3.14), Python enforces a default limit of **4,300 digits** (`sys.get_int_max_str_digits() == 4300`) when converting between `int` and `str`. Exceeding it raises a `ValueError`. If your scientific app legitimately needs bigger strings, you can adjust it with `sys.set_int_max_str_digits(...)` or disable it with `0`.

---

## 4. How It Works Under the Hood

> **Deep Dive (Optional — skim on your first read):** `PyObject` memory layout and 52-bit mantissa math are behind-the-scenes CPython details—great to understand later, safe to skim now.

1. **Everything is a `PyObject`:** Even a tiny scalar like `42` is a full object in CPython's heap memory, carrying a reference count and a pointer to its type (`int`).
2. **How `int` avoids overflow:** CPython stores an `int` as an array of 30-bit "digits" (`ob_digit`). Small numbers use 1 slot; huge numbers simply allocate a longer array.
3. **Why `float` uses 64 bits:** A `float` packs three fields into 64 bits: **1 sign bit** ($\pm$), **11 exponent bits** (scale), and **52 significand/mantissa bits** (precision). That fixed 52-bit precision is why `1e16 + 1.0 == 1e16`—the `+ 1.0` falls off the end of the 52 bits!
4. **Why `bool` is an `int`:** Early Python didn't have `bool`; programmers used `1` and `0`. When `bool` was added in Python 2.3 (PEP 285), making `bool` inherit from `int` preserved backward compatibility with existing code.

```mermaid
flowchart LR
    name["Name: x"] --> pyobj

    subgraph pyobj["PyObject in Heap Memory (int 42)"]
        direction TB
        ref["ob_refcnt: 1 (reference count)"]
        typ["ob_type: pointer to type"]
        val["ob_digit: 42 (value payload)"]
    end

    typ --> intType["Type Object: int"]
```

---

## 5. Step-by-Step Code Examples

### Example 1: `int`, `float` Precision Traps, `Decimal`, and `math.isclose`

```python
import math
from decimal import Decimal
from fractions import Fraction

# 1. Arbitrary-precision integer (no overflow!)
huge = 2 ** 200
print("2^200:", huge)

# 2. Classic float precision surprise
print("0.1 + 0.2 =", 0.1 + 0.2)           # 0.30000000000000004
print("Exact ==?", 0.1 + 0.2 == 0.3)      # False!
print("isclose?", math.isclose(0.1 + 0.2, 0.3))  # True

# 3. Exact math with Decimal (always pass strings!) and Fraction
price = Decimal("19.99")
tax = Decimal("0.08")
print("Exact total:", price + price * tax)  # 21.5892

third = Fraction(1, 3)
print("1/3 + 1/3 + 1/3 =", third + third + third)  # 1
```

### Example 2: `nan`, `inf`, `sys.float_info`, and `numbers` Tower

```python
import math
import numbers
import sys

print("Max float:", sys.float_info.max)
print("Max size:", sys.maxsize)

# Special float values
missing = math.nan
print("nan == nan?", missing == missing)  # False!
print("isnan?", math.isnan(missing))      # True

# Numeric tower checks
for val in [42, 3.5, Fraction(1, 2), 2 + 3j]:
    print(val, "is Real?", isinstance(val, numbers.Real),
          "| is Complex?", isinstance(val, numbers.Complex))
```
*(Quick preview: `for val in [...]:` repeats the indented `print` once for each item in the list — covered fully in Ch 7.)*

### Example 3: Truthiness, `None`, `bool`, and Int-String Security Limit

```python
import sys

# Truthy vs Falsy
samples = [0, 1, "", "False", [], [0], None]
for item in samples:
    print(f"{item!r:8} -> bool: {bool(item)}")

# Safe None check
result = None
if result is None:
    print("No result returned yet.")

# Int-to-str security limit
print("Default max str digits:", sys.get_int_max_str_digits())  # 4300
# str(10 ** 5000)  # Raises ValueError: Exceeds the limit (4300 digits)
```

---

## 6. Common Beginner Mistakes

1. **Passing a `float` into `Decimal()`:**
   ```python
   # WRONG: Decimal(0.1) captures the ALREADY-inaccurate binary float!
   from decimal import Decimal
   print(Decimal(0.1))    # 0.1000000000000000055511151231257827021181583404541015625

   # RIGHT: Pass a string!
   print(Decimal("0.1"))  # 0.1
   ```

2. **Checking `x == math.nan` instead of `math.isnan(x)`:**
   ```python
   # WRONG: Always False!
   if x == float("nan"):
       print("Found NaN")

   # RIGHT:
   if math.isnan(x):
       print("Found NaN")
   ```

3. **Thinking `"False"` (a non-empty string) is falsy:**
   ```python
   # WRONG assumption: "False" is a 5-character string, so it is TRUTHY!
   if "False":
       print("This WILL run!")
   ```

4. **Using `is` to compare integers or strings:**
   ```python
   # WRONG: Works for 256, fails for 257!
   a = 256; b = 256   # a is b -> True (cached)
   x = 1000; y = 1000 # x is y -> May be False!
   # Always use == for values:
   print(x == y)      # True
   ```

---

## 7. Real-World Usage

- **E-Commerce & Fintech:** Payments, invoices, and tax calculations use `decimal.Decimal` (or integer cents, e.g., `1999` for \$19.99) to prevent penny-rounding bugs.
- **Data Science & ML:** `math.nan` represents missing sensor readings or empty spreadsheet cells, while `math.isclose()` verifies model outputs in automated tests.
- **Web APIs & Security:** Python's 4,300-digit `int`↔`str` limit protects JSON APIs from CPU-exhaustion DoS attacks when parsing untrusted payloads.
- **Optional Parameters:** Backend functions use `def fetch_user(user_id: int, timeout: float | None = None):` and `if timeout is None:` to distinguish "not provided" from `0.0`. *(Quick preview: `def` defines a reusable function [Ch 10], and `float | None` is a union type meaning "either a `float` or `None`".)*

---

## 8. Quick Cheat Sheet

| Type / Tool | Example | Mutable? | Key Rule / Use Case |
| :--- | :--- | :--- | :--- |
| **`int`** | `42`, `1_000_000` | No | Arbitrary precision; cached `-5..256` in CPython |
| **`float`** | `3.14`, `1e-5` | No | 64-bit IEEE 754 binary; imprecise for base-10 decimals |
| **`Decimal`** | `Decimal("0.10")` | No | Exact base-10 math (money); initialize from `str` |
| **`Fraction`** | `Fraction(1, 3)` | No | Exact rational fractions (numerator/denominator) |
| **`math.isclose`** | `math.isclose(a, b)` | — | Safe equality check for `float` values |
| **`complex`** | `3 + 4j` | No | Real + imaginary (`j`) numbers |
| **`nan` / `inf`** | `math.nan`, `math.inf` | No | Test with `math.isnan()` / `math.isinf()` (`nan != nan`) |
| **`bool`** | `True`, `False` | No | Subclass of `int` (`True == 1`, `False == 0`) |
| **`None`** | `None` (`NoneType`) | No | Singleton "no value"; check with `is None` |
| **`str` / `bytes`** | `"hi"`, `b"hi"` | No | Unicode text vs. raw 0–255 byte sequences |
| **Falsy Values** | `0`, `""`, `[]`, `None` | — | Everything else is **Truthy** (`bool("False") == True`) |
| **`numbers` ABCs** | `isinstance(x, Real)` | — | `Number > Complex > Real > Rational > Integral` |

---

## 9. Practice Exercises

1. **Money Bug Hunt:**
   Run `0.1 + 0.1 + 0.1 - 0.3` in Python, then rewrite the calculation using `decimal.Decimal` so the result is exact `Decimal('0.0')`.
2. **Truthiness Detective:**
   Predict `bool(...)` for each value, then verify in the Python REPL:
   `0`, `-1`, `0.0`, `"0"`, `""`, `" "`, `[]`, `[None]`, `None`.
3. **NaN Trap:**
   Create `val = float("nan")`. Verify why `val == val` is `False`, and write the correct check using `math.isnan(val)`.
4. **Numeric Tower Check:**
   Import `numbers` and check which of `True`, `10`, `3.14`, `Fraction(2, 5)`, and `1 + 2j` are instances of `numbers.Integral`, `numbers.Rational`, `numbers.Real`, and `numbers.Complex`.

---

## 10. Mastery Checkpoint

Before moving to Chapter 3, make sure you can confidently answer **yes** to every item:
- [ ] Can I explain why Python `int` never overflows, while `float` has precision limits like `0.1 + 0.2 != 0.3`?
- [ ] Do I know when to use `Decimal("0.1")`, `Fraction(1, 3)`, and `math.isclose()`?
- [ ] Can I explain why `math.nan == math.nan` is `False` and how to check for `nan` and `inf` properly?
- [ ] Do I know why `bool` is a subclass of `int`, and why `None` should always be checked with `is None`?
- [ ] Can I list Python's falsy values and explain why `"False"` and `[0]` are truthy?
- [ ] Do I understand why CPython caches `-5..256` and limits `int`↔`str` conversions to 4,300 digits by default?
