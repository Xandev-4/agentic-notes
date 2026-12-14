# Chapter 3: Type Conversion and Coercion

---

## 1. Introduction

Imagine you are baking a cake using a recipe written in grams, but your kitchen scale only measures in ounces. Or imagine you have the number `25` written on a sticky note (text), and you need to add `5` to it in your calculator (math). You can't feed a paper sticky note directly into a calculator—you have to **convert** what's written on it into an actual number first.

In Python, every piece of data has a **type** (like an integer `int`, a decimal `float`, text `str`, or a truth value `bool`). Sometimes Python automatically converts types behind the scenes (**coercion** / **implicit conversion**), and other times you must tell Python to convert a value yourself (**casting** / **explicit conversion**).

Understanding how Python converts types—and when it refuses to—is one of the most important skills in programming. It prevents mysterious crashes (`TypeError`, `ValueError`), explains weird math quirks (`0.1 + 0.2`), and teaches you how to safely turn messy user input into clean, reliable data.

---

## 2. Prerequisites

Before reading this chapter, you should be comfortable with:
- **Variables and assignment** (`x = 10`, `name = "Alice"`) from [Chapter 1](./ch01-variables-names-and-assignment.md).
- **Basic Python data types** (`int`, `float`, `str`, `bool`, `None`) from [Chapter 2](./ch02-built-in-scalar-types-and-values.md).
- Basic arithmetic (`+`, `-`, `*`) and using `print()` and `type()` to inspect values.

---

## 3. Simple Point-by-Point Explanations

### 3.1 Explicit Conversion (`int()`, `float()`, `str()`, `bool()`, `list()`, `tuple()`, `set()`)

**Everyday Analogy:**
Explicit conversion is like taking a Euro bill to a currency exchange counter and explicitly asking: *"Please convert this into US Dollars."* Nothing happens by accident—you are in full control and asking for a specific new form.

**Technical Definition:**
Explicit type conversion (often called *type casting*) uses Python's built-in constructor functions—`int()`, `float()`, `str()`, `bool()`, `list()`, `tuple()`, and `set()`—to create a new object of the target type from an existing value.

- **`int(x)`**: Converts a number or a numeric string into a whole integer. Note: when given a `float`, `int()` **truncates** (chops off) the decimal part toward zero—it does *not* round!
- **`float(x)`**: Converts an integer or numeric string into a floating-point (decimal) number.
- **`str(x)`**: Converts *almost any* Python object into its human-readable text representation.
- **`bool(x)`**: Converts any value to `True` or `False` according to Python's truthiness rules.
- **`list(x)`**, **`tuple(x)`**, **`set(x)`**: Convert any *iterable* (a collection you can loop over, like a string, list, tuple, or range) into a `list` (ordered, changeable), `tuple` (ordered, unchangeable), or `set` (unordered, unique items only).

```python
print(int(3.9))         # 3  (decimal part is chopped off, not rounded!)
print(int(-3.9))        # -3 (chopped toward zero)
print(int("42"))        # 42
print(float(5))         # 5.0
print(float("3.14"))    # 3.14
print(str(100))         # "100"
print(bool(0))          # False
print(bool("hello"))    # True

print(list("abc"))      # ['a', 'b', 'c']
print(tuple([1, 2, 3])) # (1, 2, 3)
print(set([1, 2, 2, 3]))# {1, 2, 3} (duplicates removed!)
```

> **Note:** Calling `int("3.14")` raises a `ValueError` because `"3.14"` is not a whole-number string. To convert `"3.14"` to an integer, convert it to `float` first: `int(float("3.14"))` -> `3`.

---

### 3.2 Implicit Numeric Promotion

**Everyday Analogy:**
Suppose you pour a small cup of water (`int`) into a large measuring pitcher (`float`) and add a splash of juice (`float`). To hold everything without spilling or losing precision, the final measurement is tracked in the larger, more detailed pitcher (`float`).

**Technical Definition:**
When you mix different numeric types in an arithmetic operation (such as `int` and `float`, or `bool` and `int`), Python automatically *promotes* the narrower type to the wider type so no precision is lost. This is called **implicit type conversion** or **coercion**.

The numeric promotion hierarchy in Python is:
`bool` -> `int` -> `float` -> `complex`

```python
result1 = 5 + 2.0      # int + float -> float (7.0)
result2 = True + 4     # bool + int  -> int   (5, because True == 1)
result3 = False + 2.5  # bool + float -> float (2.5, because False == 0)
result4 = 3 + 4j       # int + complex -> complex (3+4j)

print(type(result1))   # <class 'float'>
print(type(result2))   # <class 'int'>
```

Also, regular division `/` *always* produces a `float` in Python 3, even when dividing two integers evenly:
```python
print(10 / 2)          # 5.0 (<class 'float'>)
```

---

### 3.3 No Implicit `str`/`int` Coercion and `TypeError`

**Everyday Analogy:**
Imagine someone hands you a piece of paper with `"5"` written on it and five actual apples, and asks: *"What is paper-5 plus 5 apples?"* Did they want the number `10`, or did they want `"55"` written on paper? Because it's ambiguous, a careful assistant refuses to guess and asks you to clarify.

**Technical Definition:**
Unlike languages such as JavaScript or PHP, Python is **strongly typed**. It refuses to guess whether `"5" + 3` means numeric addition (`8`) or string concatenation (`"53"`). Mixing `str` and `int` with `+` raises a `TypeError`.

```python
age = 25
# print("I am " + age + " years old")  # TypeError: can only concatenate str (not "int") to str

# Fix 1: Explicit conversion
print("I am " + str(age) + " years old")

# Fix 2: f-string (recommended! Automatically calls str() cleanly)
print(f"I am {age} years old")
```

And if you want math instead of text:
```python
user_input = "5"
# print(user_input + 3)      # TypeError!
print(int(user_input) + 3)   # 8
```

---

### 3.4 Truthiness Protocol: `__bool__` and `__len__`

> **Beginner Note:** For now, you only need to call `str()`, `repr()`, `int()`, and `bool()`. Treat `__dunder__` names (`__bool__`, `__len__`, `__str__`, `__repr__`) as under-the-hood info—you won't need to write them yourself until Phase 2!

**Everyday Analogy:**
Imagine checking if a box has anything useful inside. If the box is a light switch, you just look at whether it's ON or OFF. If the box is a backpack, you look inside to see if it has any items—an empty backpack is "nothing" (`False`), while a backpack with at least one book is "something" (`True`).

**Technical Definition:**
In Python, any object can be tested for truthiness (e.g., in an `if` statement or `bool(obj)`). Behind the scenes, Python checks two **secret hooks** (officially called *dunder methods*—short for "double underscore" methods, which you'll build yourself in Phase 2):

1. First, Python looks for `__bool__()`. If the object defines it, Python calls it and expects `True` or `False`.
2. If `__bool__()` is not defined, Python falls back to `__len__()`. If `__len__()` returns `0`, the object is considered `False`; if it returns anything greater than `0`, the object is `True`.
3. If *neither* `__bool__()` nor `__len__()` is defined, the object defaults to `True`.

**Always Falsy values in Python:**
- `False`, `None`
- Zero of any numeric type: `0`, `0.0`, `0j`
- Empty sequences and collections: `""`, `[]`, `()`, `{}`, `set()`, `range(0)`

```python
print(bool(""))          # False (__len__ returns 0)
print(bool("hi"))        # True  (__len__ returns 2)
print(bool([]))          # False (__len__ returns 0)
print(bool([0]))         # True  (__len__ returns 1! The list is NOT empty)
print(bool(0))           # False (__bool__ returns False)
print(bool(None))        # False (__bool__ returns False)
```

---

### 3.5 `__str__` vs `__repr__`

**Everyday Analogy:**
Think of a car. For a regular driver, the car's **display** (`__str__`) says *"2024 Red Sedan"*. For a mechanic in a repair shop, the car's **inspection label** (`__repr__`) says *"Vehicle(make='Toyota', year=2024, color='Red', vin='1HGCM82633A')"*. One is friendly for humans; the other is exact and unambiguous for developers.

**Technical Definition:**
Python objects have two secret hooks for turning themselves into text:
- **`__str__()`**: Returns the **informal, human-readable** string representation. Used by `str(obj)` and `print(obj)`.
- **`__repr__()`**: Returns the **official, unambiguous, developer-focused** string representation (ideally valid Python code that could recreate the object). Used by `repr(obj)` and when you inspect a variable in the interactive Python shell.

If an object only defines `__repr__` and not `__str__`, Python falls back to `__repr__` when `str()` or `print()` is called.

Look at how `str()` and `repr()` behave differently on a string or a `datetime` object:
```python
text = "Hello\nWorld"
print(str(text))
# Output:
# Hello
# World

print(repr(text))
# Output: 'Hello\nWorld'  (shows quotes and the literal \n!)

import datetime
today = datetime.date(2026, 12, 11)
print(str(today))   # 2026-12-11
print(repr(today))  # datetime.date(2026, 12, 11)
```

---

### 3.6 `__int__`, `__float__`, and `__index__`

**Everyday Analogy:**
Imagine a VIP pass that can be scanned at different gates. One gate asks *"What is your whole-number ID?"* (`__int__`), another asks *"What is your exact decimal balance?"* (`__float__`), and a third gate—the seating-row scanner—refuses approximations and asks *"Are you strictly an exact whole position number?"* (`__index__`).

**Technical Definition:**
These three secret hooks tell Python how an object converts into numbers:
- **`__int__()`**: Called by `int(obj)`. Converts an object to an `int` (even if information like decimals is lost, e.g., `float.__int__` drops `.9` from `3.9`).
- **`__float__()`**: Called by `float(obj)`. Converts an object to a `float`.
- **`__index__()`**: Called when Python needs an **exact, lossless integer**—such as indexing a list (`my_list[i]`), slicing (`my_list[a:b]`), or converting to binary/hex (`bin(x)`, `hex(x)`).

Why does `__index__` exist separately from `__int__`? Because `3.9` has `__int__()` (it can be truncated to `3`), but it does **not** have `__index__()`! Python refuses to let you write `my_list[3.9]` because `3.9` is not an exact position—silently truncating it could hide a serious bug.

```python
items = ["a", "b", "c", "d"]
print(items[2])        # 'c' (int implements __index__)
print(items[True])     # 'b' (bool is a subclass of int, so True == 1 implements __index__)
# print(items[2.0])    # TypeError: list indices must be integers or slices, not float
print(bin(10))         # '0b1010' (uses __index__)
```

---

### 3.7 Parsing Numbers from Strings and Handling `ValueError`

**Everyday Analogy:**
Reading a handwritten price tag: `"$19.99"` or `"  42  "` or `"free"`. If someone hands you `"  42  "`, you can ignore the spaces and read `42`. If someone hands you `"free"`, you can't turn it into a number—you have to handle that gracefully instead of panicking.

**Technical Definition:**
*Parsing* means reading text and extracting a structured value (like a number). `int()` and `float()` automatically strip leading/trailing whitespace, and `int(text, base)` can even parse numbers in other bases (like binary `base=2` or hexadecimal `base=16`).

If the string cannot be parsed as a valid number, Python raises a **`ValueError`**.

```python
print(int("  42  "))       # 42 (whitespace ignored)
print(int("1010", 2))      # 10 (binary string -> integer)
print(int("FF", 16))       # 255 (hex string -> integer)
print(float("  -3.14 "))   # -3.14
print(float("inf"))        # inf (special float infinity)
```

Common pitfalls that raise `ValueError`:
```python
# int("3.14")     # ValueError: invalid literal for int() with base 10: '3.14'
# int("1,000")    # ValueError: commas are not allowed in numeric strings!
# int("")         # ValueError: empty string
# float("abc")    # ValueError: not a number
```

To handle bad input safely, clean the string first (e.g., `.strip()`, `.replace(",", "")`) and wrap the conversion in a `try / except ValueError` block *(a safety net that catches errors instead of crashing — covered fully in Ch 11)*:
```python
raw = " 1,250 "
cleaned = raw.strip().replace(",", "")
try:
    amount = int(cleaned)
    print(f"Parsed amount: {amount}")
except ValueError:
    print("Please enter a valid whole number.")
```

---

### 3.8 Rounding: `round()` with Banker's Rounding, `floor`, `ceil`, `trunc`

**Everyday Analogy:**
Imagine standing on a number line between two whole numbers, say `2` and `3`:
- **`math.floor()`** always steps **down** toward negative infinity (like an elevator going to the floor below).
- **`math.ceil()`** always steps **up** toward positive infinity (like looking up at the ceiling above you).
- **`math.trunc()`** simply **chops off** the decimal part, moving toward zero.
- **`round()`** goes to the nearest whole number—and when a number is *exactly halfway* (`.5`), Python uses **Banker's Rounding** (round to the nearest **even** number) so that rounding thousands of numbers doesn't bias the total upward!

**Technical Definition:**
- `round(number, ndigits=None)`: Built-in function using **round-half-to-even** (Banker's rounding).
- `math.floor(x)`: Returns the largest integer `<= x`.
- `math.ceil(x)`: Returns the smallest integer `>= x`.
- `math.trunc(x)`: Drops the fractional part (same as `int(x)` for floats).

```python
import math

# Banker's rounding (round half to even):
print(round(2.5))   # 2 (2 is even!)
print(round(3.5))   # 4 (4 is even!)
print(round(2.51))  # 3 (not halfway, rounds normally)
print(round(3.14159, 2))  # 3.14 (2 decimal places)

# Negative numbers highlight the difference between floor and trunc!
print(math.floor(3.7))    # 3
print(math.ceil(3.1))     # 4
print(math.trunc(3.7))    # 3

print(math.floor(-3.2))   # -4 (more negative = lower floor)
print(math.ceil(-3.2))    # -3 (less negative = higher ceiling)
print(math.trunc(-3.2))   # -3 (chops off .2 toward zero)
```

> **Note on `round()` with floats:** Because binary floats can't represent every decimal exactly (e.g., `2.675` is actually `2.6749999999999998...` in memory), `round(2.675, 2)` gives `2.67` instead of `2.68`. For exact financial rounding, use `decimal.Decimal`!

---

### 3.9 Comparing Across Types

**Everyday Analogy:**
Can you ask *"Is the number 5 equal to the word 'five'?"* You can definitely answer *"No, they are not equal"* (`False`). Can you ask *"Is 5 greater than 'apple'?"* That question doesn't make any sense—comparing apples and numbers for size is meaningless!

**Technical Definition:**
- **Equality (`==` and `!=`)** works across *any* two types without crashing:
  - Numeric types compare by mathematical value: `5 == 5.0` is `True`, `1 == True` is `True`, `0 == False` is `True`.
  - Unrelated types are simply unequal: `5 == "5"` is `False`.
- **Ordering (`<`, `<=`, `>`, `>=`)** works between compatible numeric types (`int`, `float`, `bool`), but raises **`TypeError`** when comparing incompatible types (like `int` and `str`, or `None` and `int`).

```python
print(5 == 5.0)     # True
print(1 == True)    # True
print(5 == "5")     # False (never raises an error)
print(5 < 5.5)      # True (int and float can be ordered)

# print(5 < "10")   # TypeError: '<' not supported between instances of 'int' and 'str'
# print(None < 0)   # TypeError: '<' not supported between instances of 'NoneType' and 'int'
```

---

### 3.10 Coercion Puzzles (`True + True`, `0.1 + 0.2`, `"5" * 3`)

Let's solve three famous Python "gotchas" that surprise beginners:

1. **`True + True` -> `2`**
   - **Why?** In Python, `bool` is a subclass of `int` (`isinstance(True, int)` is `True`). `True` acts like `1` and `False` acts like `0` in math. So `True + True` is `1 + 1 = 2`.
2. **`0.1 + 0.2` -> `0.30000000000000004`**
   - **Why?** Computers store `float`s in binary (base 2), not decimal (base 10). Just as `1/3` is `0.33333...` forever in decimal, `0.1` and `0.2` repeat forever in binary. The tiny rounding difference at the 17th decimal place becomes visible when added! Use `math.isclose(0.1 + 0.2, 0.3)` or `decimal.Decimal("0.1") + decimal.Decimal("0.2")` when exactness matters.
3. **`"5" * 3` -> `"555"`**
   - **Why?** While `"5" + 3` is a `TypeError`, multiplying a string by an integer means **repetition**! `"5" * 3` repeats `"5"` three times. Similarly, `[0] * 4` creates `[0, 0, 0, 0]`.

---

### 3.11 LBYL vs EAFP for Conversions

**Everyday Analogy:**
Imagine you want to cross a frozen pond:
- **LBYL (Look Before You Leap):** You tap the ice with a stick, measure its thickness, check the weather forecast, and *then* step onto it.
- **EAFP (Easier to Ask Forgiveness than Permission):** You step onto the pond ready to catch yourself if a crack appears.

**Technical Definition:**
There are two coding styles for safely converting data:
1. **LBYL (Look Before You Leap):** Check conditions *before* converting (e.g., using `.isdigit()`).
2. **EAFP (Easier to Ask Forgiveness than Permission):** Try the conversion inside `try / except ValueError` and handle failure if it happens.

In Python, **EAFP is generally preferred** for conversions! Why? Because LBYL checks like `.isdigit()` have tricky edge cases:
- `"-42".isdigit()` is `False` (because of the minus sign `-`!).
- `"3.14".isdigit()` is `False` (because of the dot `.`!).
- `"²".isdigit()` (superscript 2) is `True`, even though `int("²")` crashes with `ValueError`!

```python
# LBYL (Fragile! Fails on negative numbers like "-5")
text = "-5"
if text.isdigit():
    num = int(text)
else:
    num = None
print("LBYL result:", num)  # None (Oops! -5 IS a valid integer!)

# EAFP (Pythonic, clean, handles negatives, whitespace, and edge cases)
try:
    num = int(text)
except ValueError:
    num = None
print("EAFP result:", num)  # -5
```

```mermaid
flowchart LR
    subgraph LBYL["LBYL: Look Before You Leap"]
        L1["Input text"] --> L2{"if text.isdigit()"}
        L2 -- "True" --> L3["int(text)"]
        L2 -- "False" --> L4["Handle invalid (e.g. '-5' fails!)"]
    end
    subgraph EAFP["EAFP: Ask Forgiveness"]
        E1["Input text"] --> E2["try: int(text)"]
        E2 -- "Success" --> E3["Use integer"]
        E2 -- "ValueError" --> E4["except ValueError: handle error"]
    end
```

---

### 3.12 Best Practices for Avoiding Conversion Bugs

1. **Convert at the boundary:** Parse `input()`, JSON, CSV, or environment variables into proper types (`int`, `float`, `bool`) *immediately* when they enter your program, rather than carrying strings around.
2. **Use `f-strings` for display:** Instead of `"Total: " + str(total)`, write `f"Total: {total}"`—it's cleaner and never causes `TypeError`.
3. **Never use `float` for money:** Use `decimal.Decimal` (initialized from strings, like `Decimal("19.99")`) or store cents as `int` (`1999`).
4. **Watch out for `bool("False")`:** Calling `bool("False")` returns `True` because `"False"` is a non-empty string! To parse boolean text, check explicitly: `text.strip().lower() in ("true", "1", "yes")`.
5. **Use EAFP (`try/except ValueError`)** rather than `.isdigit()` when parsing user input.
6. **Use `math.isclose()`** instead of `==` when comparing floating-point results.

---

## 4. How It Works Under the Hood

When you call a conversion function like `int(x)` or `str(x)`, Python doesn't have one giant `if/elif` list inside the language. Instead, it uses **protocols** (agreed-upon secret hooks/dunder methods):

1. You call `str(obj)`.
2. Python asks `obj`: *"Do you have a `__str__` method?"* If yes, it runs `obj.__str__()`. If not, it falls back to `obj.__repr__()`.
3. You call `bool(obj)` (or write `if obj:`).
4. Python asks `obj`: *"Do you have `__bool__`?"* If yes, it runs it. If not, *"Do you have `__len__`?"* If yes, it checks whether `len(obj) != 0`. Otherwise, it returns `True`.
5. You write `a + b` where `a` is an `int` and `b` is a `float`.
6. Python asks `a` (`int.__add__(b)`): *"Do you know how to add a `float`?"* The `int` replies `NotImplemented`. Python then turns to `b` (`float.__radd__(a)`): *"Do you know how to add an `int`?"* The `float` promotes `a` to a `float` and returns the `float` sum!

This design makes Python extensible: any new type you create in Phase 2 can plug seamlessly into `int()`, `str()`, `bool()`, and `+` just by defining these hooks.

---

## 5. Step-by-Step Code Examples

### Example 1: Safe Receipt Total Calculator (Handling User Input)

```python
def parse_price(raw_text: str) -> float | None:
    """Safely parse a price string like '$19.99' or ' 1,200.50 ' into a float."""
    cleaned = raw_text.strip().lstrip("$").replace(",", "")
    try:
        return float(cleaned)
    except ValueError:
        return None

# Step 1: Test with messy real-world inputs
inputs = ["$19.99", " 1,200.50 ", "free", "-5.00"]
prices = []

for item in inputs:
    parsed = parse_price(item)
    if parsed is not None and parsed >= 0:
        prices.append(parsed)
    else:
        print(f"Skipping invalid price: {item!r}")

# Step 2: Sum and format
total = sum(prices)
print(f"Valid prices: {prices}")
print(f"Total: ${total:.2f}")
```

**Output:**
```text
Skipping invalid price: 'free'
Skipping invalid price: '-5.00'
Valid prices: [19.99, 1200.5]
Total: $1220.49
```

### Example 2: Exploring `round()`, `floor()`, `ceil()`, `trunc()` Side by Side

```python
import math

numbers = [2.5, 3.5, 2.7, -2.5, -2.7]

print(f"{'Num':>6} | {'round':>5} | {'floor':>5} | {'ceil':>5} | {'trunc':>5}")
print("-" * 38)
for n in numbers:
    print(f"{n:>6} | {round(n):>5} | {math.floor(n):>5} | {math.ceil(n):>5} | {math.trunc(n):>5}")
```

**Output:**
```text
   Num | round | floor |  ceil | trunc
--------------------------------------
   2.5 |     2 |     2 |     3 |     2
   3.5 |     4 |     3 |     4 |     3
   2.7 |     3 |     2 |     3 |     2
  -2.5 |    -2 |    -3 |    -2 |    -2
  -2.7 |    -3 |    -3 |    -2 |    -2
```

---

## 6. Common Beginner Mistakes

1. **Expecting `bool("False")` to be `False`:**
   - `"False"` is a 5-character string, so `bool("False")` is `True`! Only an *empty* string `""` is `False`.
2. **Calling `int("3.14")` directly:**
   - `int()` only accepts whole-number strings. Use `int(float("3.14"))` or `round(float("3.14"))`.
3. **Forgetting `input()` always returns a `str`:**
   - `age = input("Age: ")` followed by `age + 1` crashes with `TypeError`. Always convert: `age = int(input("Age: "))`.
4. **Assuming `round(2.5)` gives `3`:**
   - Python uses Banker's rounding (`round(2.5) == 2`, `round(3.5) == 4`) to avoid upward bias.
5. **Using `.isdigit()` to validate numbers:**
   - `"-5".isdigit()` and `"3.14".isdigit()` both return `False`. Use `try / except ValueError` (EAFP) instead.

---

## 7. Real-World Usage

- **Web APIs & JSON:** Data from web forms or query parameters (`/search?page=2&limit=50`) arrives as strings. Backends convert `"2"` to `int` and handle `ValueError` by returning an HTTP `400 Bad Request` error.
- **Environment Variables:** Configuration values like `PORT=8000` or `DEBUG=true` are always read from the OS as strings (`os.environ["PORT"]`) and must be explicitly parsed into `int` or `bool`.
- **Financial & E-commerce Systems:** Prices are converted from strings to `Decimal` or integer cents to avoid `0.1 + 0.2 != 0.3` rounding bugs.
- **Data Cleaning (CSV/Excel):** Empty cells (`""`) or `"N/A"` strings are safely parsed using EAFP (`try / except ValueError`) into `float` or `None`.

---

## 8. Quick Cheat Sheet

| Conversion / Concept | Syntax / Example | Result | Notes |
| :--- | :--- | :--- | :--- |
| To integer | `int("42")`, `int(3.9)` | `42`, `3` | Truncates floats toward zero; `ValueError` on `"3.9"` |
| To float | `float("3.14")`, `float(5)` | `3.14`, `5.0` | Handles `"inf"`, `"-inf"`, `"nan"` |
| To string | `str(123)` | `"123"` | Calls `__str__`, falls back to `__repr__` |
| To boolean | `bool("")`, `bool([0])` | `False`, `True` | Calls `__bool__`, falls back to `__len__ != 0` |
| To collection | `list("ab")`, `set([1,1])` | `['a','b']`, `{1}` | `set()` removes duplicates |
| Numeric promotion | `3 + 2.0`, `True + 2` | `5.0`, `3` | `bool` -> `int` -> `float` -> `complex` |
| Banker's rounding | `round(2.5)`, `round(3.5)` | `2`, `4` | Ties round to nearest **even** integer |
| Floor / Ceil / Trunc | `floor(-3.2)`, `ceil(-3.2)` | `-4`, `-3` | `trunc(-3.2)` is `-3` (toward zero) |
| Safe parsing | `try: int(s) except ValueError:` | `int` or fallback | EAFP style; preferred over `.isdigit()` |

---

## 9. Practice Exercises

1. **String-to-Int Trap:** Predict the output of `int(float("7.9"))` vs `int("7.9")`. Run both in Python to verify.
2. **Truthiness Detective:** Which of these evaluate to `True`? `[False]`, `""`, `" "`, `0.0`, `None`, `(0,)`. Check with `bool()`.
3. **Safe Boolean Parser — Challenge (uses `def` from Ch 10 & `raise` from Ch 11):** Write a function `parse_bool(text: str) -> bool` that returns `True` for `"true"`, `"yes"`, `"1"` (case-insensitive, ignoring whitespace), `False` for `"false"`, `"no"`, `"0"`, and raises `ValueError` for anything else.
4. **Banker's Rounding Test:** Loop over `[0.5, 1.5, 2.5, 3.5, 4.5]` and print `round(x)` vs `math.floor(x + 0.5)` to see the difference.

---

## 10. Mastery Checkpoint

Before moving to [Chapter 4: Operators](./ch04-operators.md), make sure you can answer **yes** to all of these:
- [ ] Can I explain why `"5" + 3` raises `TypeError`, while `5 + 3.0` works automatically?
- [ ] Do I know the difference between `__str__` (human-friendly) and `__repr__` (developer-exact)?
- [ ] Can I explain how `bool(obj)` uses `__bool__` and `__len__`?
- [ ] Do I know why `round(2.5)` returns `2` and how `floor`, `ceil`, and `trunc` behave on negative numbers?
- [ ] Can I safely parse untrusted strings into numbers using EAFP (`try / except ValueError`)?
