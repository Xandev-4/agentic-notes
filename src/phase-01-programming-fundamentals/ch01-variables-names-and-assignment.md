# Chapter 1: Variables, Names, and Assignment

## 1. Introduction

Every program—whether it is a simple tip calculator, an e-commerce checkout API, or an AI chatbot—needs a way to remember pieces of information while it runs: a user's name, the price of an item, or whether someone is logged in.

In Python, we do this by attaching **names** (commonly called **variables**) to **objects** (pieces of data stored in your computer's memory). Most programming tutorials tell you that *"a variable is a box that holds a value."* In Python, that mental model is slightly wrong—and it will eventually confuse you when two variables appear to share the same data!

In this chapter, you will learn Python's true **name-binding** model using sticky notes and luggage tags instead of boxes. You will also learn how to name things cleanly, unpack multiple values in one line, compare identity vs. equality, and avoid the classic beginner traps around shared references and mutability.

---

## 2. Prerequisites

- **Prior programming experience:** None required! Every technical term is explained from scratch.
- **Background from Phase 0:** Helpful to know how to open a Python **REPL** (an interactive terminal playground where you type Python code and see results immediately) or run a `.py` file, as covered in [Phase 0, Chapter 4](../phase-00-environment-foundations/ch04-understanding-the-python-interpreter.md).
- **Python version:** Examples target **Python 3.13 / 3.14**.

---

## 3. Simple Point-by-Point Explanations

### 3.1 What Is a Variable? (Names Bound to Objects, Not Boxes)

**Everyday Analogy:**
In many older programming languages, a variable is like a **cardboard box** with a label written on the outside: you put the number `42` inside the box labeled `age`. When you change `age` to `43`, you dump `42` out and put `43` into the same box.

Python does **not** work like boxes. In Python, a variable is a **sticky note** (a name tag) attached to an object floating in a warehouse (computer memory).
- The object `42` sits on a shelf in memory.
- When you write `age = 42`, Python writes `age` on a sticky note and sticks it onto the `42` object.
- If you later write `age = 43`, Python does **not** erase `42` or overwrite it. It simply peels the `age` sticky note off `42` and sticks it onto a different object, `43`.
- Even more importantly: **multiple sticky notes can be stuck to the exact same object at the same time!**

**Technical Definition:**
According to the official Python Language Reference, a **variable** (technically an **identifier** or **name**) is not a memory container; it is a **reference** bound to an **object** in a **namespace** (a mapping from names to objects, like a dictionary). Every object in Python has three fundamental properties: an **identity** (where it lives in memory), a **type** (what kind of data it is), and a **value** (the data itself).

---

### 3.2 The Assignment Statement and Name Binding

**Everyday Analogy:**
In math class, `x = 5` is a statement of permanent truth: *"x is equal to 5."*
In Python, `=` does **not** mean "is equal to." It is an **action**—like slapping a sticky note onto something. Read `=` from **right to left**:
1. Look at the **right side** first: create or find the object (`5`).
2. Look at the **left side** second: attach the name tag (`x`) to that object.

Because `=` is an action, `x = x + 1` makes complete sense in Python even though it would be impossible in algebra:
1. Evaluate the right side (`x + 1`): look at what `x` currently points to (`5`), add `1` to get a new object (`6`).
2. Move the `x` sticky note onto the new `6` object.

**Technical Definition:**
An **assignment statement** (`target = expression`) evaluates the right-hand **expression** first to produce an object, and then **binds** the target name on the left-hand side to that object in the current namespace. Note that `=` in Python is a *statement*, not an operator that returns a value (unlike `==`, which compares values).

---

### 3.3 Dynamic Typing

**Everyday Analogy:**
Imagine a shipping warehouse where boxes are labeled "BOOKS ONLY" or "LIQUIDS ONLY." You can never put shoes into a "BOOKS ONLY" box. That is **static typing** (used in languages like Java, C++, or Rust), where the *name* itself is locked to one type of data.

Python uses **dynamic typing**. Sticky notes have no rules about what they can stick to! Today, the sticky note `data` can be stuck to a number (`100`). Five lines later, you can peel `data` off `100` and stick it onto a piece of text (`"hello"`). The **object** knows its own type (`100` knows it is an integer; `"hello"` knows it is text); the **name** just points wherever you tell it.

**Technical Definition:**
Python is **dynamically typed** (and **strongly typed**): type checks happen at **runtime** (while the program is running) rather than at compile time, and types belong to **objects**, not to variable names. A name can be rebound to objects of any type at any time, though Python still enforces strict rules on how objects of different types interact (for example, `"5" + 1` raises a `TypeError` rather than silently guessing).

---

### 3.4 Naming Conventions (PEP 8)

> **Beginner Gloss — PEP:** A **PEP** (*Python Enhancement Proposal*) is an official design document written by Python's creators and community. **PEP 8** is the official Python Style Guide—the agreed-upon rules for writing clean, readable Python code.

**Everyday Analogy:**
You *can* write an entire English essay in ALL CAPS WITH NO PUNCTUATION, and people might still figure out what you mean—but it is painful to read. Programming teams follow naming conventions so anyone reading your code instantly knows what a name represents just by looking at its shape.

**Technical Definition (PEP 8 Rules & Conventions):**
First, Python enforces strict **syntax rules** for valid identifiers (names):
- Must start with a letter (`a–z`, `A–Z`) or an underscore (`_`).
- Can contain letters, digits (`0–9`), and underscores (`_`).
- Cannot start with a digit (`1st_user` is a syntax error) and cannot contain spaces or hyphens (`user-name` means `user` minus `name`!).
- Names are **case-sensitive**: `age`, `Age`, and `AGE` are three completely different names.

Second, **PEP 8** recommends these visual styles:
1. **`snake_case` (lowercase with underscores):** Used for regular variables, **functions** (reusable blocks of code), and **modules** (Python files).
   - Examples: `user_name`, `total_price`, `max_retry_count`
2. **`UPPER_CASE` (all caps with underscores):** Used for **constants**—values meant to stay fixed throughout the program.
   - Examples: `MAX_CONNECTIONS`, `PI`, `DEFAULT_TIMEOUT`
3. **`PascalCase` (also called `CapWords`, capitalizing every word):** Used for **classes** (blueprints used to create custom objects).
   - Examples: `UserProfile`, `BankAccount`, `HttpResponse`

---

### 3.5 Reserved Keywords and Soft Keywords

**Everyday Analogy:**
In air-traffic control, words like `"Mayday"` or `"Roger"` have special, reserved meanings—you wouldn't name your airline *"Mayday Airlines"* because radio operators wouldn't know if you were announcing your company or declaring an emergency!

Python reserves certain words for its own grammar. You cannot use **reserved keywords** as variable names. However, Python 3.10+ also introduced **soft keywords**: words that have special meaning *only* in specific grammar positions, so older code that used them as variable names won't break.

**Technical Definition:**
- **Hard (Reserved) Keywords** (35 in Python 3.13/3.14, stored in `keyword.kwlist`): Words like `if`, `else`, `for`, `while`, `def`, `class`, `return`, `import`, `True`, `False`, `None`, `and`, `or`, `not`, `is`, `in`, `try`, `except`, `with`, `as`, `pass`, `break`, `continue`, `lambda`, `yield`, `async`, `await`. Using any of these as a variable name raises a `SyntaxError`.
- **Soft Keywords** (4 in Python 3.13/3.14, stored in `keyword.softkwlist`): `match`, `case`, `type`, and `_`.
  - `match` and `case` act as keywords in structural pattern matching (`match status: case 200: ...`), but you can still write `match = "Arsenal vs Chelsea"` elsewhere.
  - `type` acts as a keyword in type alias statements (`type Point = tuple[float, float]`, introduced in Python 3.12), though `type()` is also a built-in function.
  - `_` acts as a wildcard in `match`/`case` patterns, and is commonly used as a "throwaway" variable name.

---

### 3.6 Multiple Assignment and Tuple Unpacking

> **Beginner Gloss — Tuple:** A **tuple** is an ordered, unchangeable collection of items in Python, usually written in parentheses like `(10, 20)` or simply separated by commas `10, 20`.

**Everyday Analogy:**
Imagine receiving a sealed gift box containing three items: a mug, a notebook, and a pen. Instead of opening the box and taking items out one by one on three separate trips, **unpacking** lets you grab all three in one motion and assign a sticky note to each: `drinkware, paper, ink = gift_box`.

**Technical Definition:**
**Multiple assignment** (or **iterable unpacking**) lets you bind multiple target names on the left side of `=` to the elements of any **iterable** (a collection you can step through one item at a time, such as a tuple, list, or string) on the right side in a single statement:
```python
x, y, z = 10, 20, 30
```
Python first packs `10, 20, 30` into a tuple on the right, then unpacks its elements position-by-position into `x`, `y`, and `z`. The number of variables on the left must match the number of items on the right—otherwise Python raises a `ValueError`.

---

### 3.7 Chained Assignment

**Everyday Analogy:**
Suppose three people at a party all order the exact same drink. Instead of writing three separate sticky notes one after another, you can stick all three name tags onto the same pitcher: `alice = bob = charlie = "Lemonade"`.

**Technical Definition:**
**Chained assignment** (`a = b = c = value`) evaluates the rightmost expression **once** and binds every listed target name to that **same single object**.

> **Warning:** Chained assignment is great for unchangeable values like `0`, `None`, or `"guest"`, but dangerous with changeable collections like a **list** (an ordered, changeable collection written in square brackets, like `[1, 2, 3]`), because all names will share the exact same list! (We will see why in Section 3.14.)

---

### 3.8 Extended Unpacking (`a, *rest = items`)

**Everyday Analogy:**
Suppose a race has 5 runners finishing in order, and you only care about the gold medalist and "everyone else." Instead of counting how many runners are left, you put a **catch-all bag** (`*rest`) on the right: the first runner goes to `winner`, and `*rest` scoops up all remaining runners into a list, no matter how many there are.

**Technical Definition:**
**Extended iterable unpacking** (PEP 3132) uses a single **starred target** (`*name`) on the left-hand side of an assignment to capture zero or more remaining items into a **`list`** (an ordered, changeable sequence):
```python
first, *middle, last = [10, 20, 30, 40, 50]
# first -> 10, middle -> [20, 30, 40], last -> 50
```
Only **one** starred target is allowed per unpacking level, and it *always* produces a `list`—even if there are 0 items left (`[]`) or only 1 item left (`[42]`).

---

### 3.9 The Walrus Operator (`:=`)

**Everyday Analogy:**
Normally, Python separates *attaching a sticky note* (`=`) from *asking a question* (`if ...`). It is like having to write a phone number on a notepad first, and *then* checking if the number is long enough. The **walrus operator** (`:=`, named because it looks like a walrus's eyes and tusks turned sideways) lets you **stick the name tag on AND use the value in the exact same step**.

**Technical Definition:**
Introduced in Python 3.8 (PEP 572), `:=` is the **assignment expression** operator. Unlike the assignment statement (`=`), an assignment expression both binds a value to a variable **and** returns that value so it can be used inside an `if`, `while`, or comprehension:
```python
if (n := len(items)) > 5:
    print(f"Too many items: {n}")
```
*(Quick preview: `if` runs code only when a condition is true [Ch 6], `len()` counts items, and `f"..."` plugs variables like `{n}` into text [Ch 5].)*
Parentheses around `(n := ...)` are recommended (and often required) so Python knows where the assignment expression ends.

---

### 3.10 Swapping Variables

**Everyday Analogy:**
If you have coffee in your left mug and tea in your right mug, how do you swap them? In most languages, you need a third empty mug (`temp`) as a temporary holding spot. In Python, because sticky notes are light and easy to move, you can simply swap the two sticky notes in mid-air at the exact same time!

**Technical Definition:**
Python swaps two (or more) variables in a single line using tuple packing and unpacking:
```python
a, b = b, a
```
Python evaluates the entire right-hand side (`b, a`) into a temporary tuple *before* rebinding the names on the left-hand side (`a, b`). No manual `temp` variable is needed.

---

### 3.11 Identity vs. Equality (`is` vs. `==`)

**Everyday Analogy:**
Imagine two identical Toyota Corollas parked next to each other—same year, same silver paint, same mileage.
- Are they **equal** (`==`)? **Yes!** They look and act identically.
- Are they the **same physical car** (`is`)? **No!** If you scratch one, the other is untouched.

Now imagine one single car that two people call by different nicknames ("the silver sedan" and "Mom's car"). Both names refer to the exact same physical car (`is` is `True`).

**Technical Definition:**
- **`==` (Equality):** Compares the **values** of two objects (under the hood, it calls the object's `__eq__` *method*—a function attached to an object, covered in Phase 2). Two completely separate objects in memory can still be `==` if their contents match.
- **`is` (Identity):** Compares whether two names point to the **exact same object in memory** (i.e., whether their `id()` numbers are identical).

**Golden Rule:** Use `==` to compare values (`score == 100`, `name == "Alice"`). Reserve `is` almost exclusively for checking against singletons like `None` (`if result is None:`), `True`, or `False`.

---

### 3.12 `id()` and Object Identity

**Everyday Analogy:**
Every item in a giant warehouse has a unique barcode number stamped on it at birth so workers can tell two identical-looking items apart. In Python, `id(obj)` reads that barcode.

**Technical Definition:**
The built-in `id(object)` function returns a unique integer representing the object's **identity** during its lifetime. In **CPython** (the standard Python interpreter written in C), `id(obj)` is literally the object's **memory address** in RAM. Two names `a` and `b` satisfy `a is b` if and only if `id(a) == id(b)`.

---

### 3.13 Mutability vs. Immutability; Rebinding vs. Mutation

**Everyday Analogy:**
- An **immutable** object is like a **printed postcard**: once printed, you cannot change the ink on it. If you want a different message, you must print a brand-new postcard and move your sticky note to the new card (**rebinding**).
- A **mutable** object is like a **whiteboard**: you can erase a word and write a new one right on the *same* board without throwing the board away (**mutation**).

**Technical Definition:**
- **Immutable types** cannot have their internal value changed after creation. Examples: `int`, `float`, `bool`, `str`, `tuple`, `bytes`, `frozenset`. Any operation that appears to "modify" them actually creates a new object and rebinds the name.
- **Mutable types** allow their contents to be modified **in place** without changing their identity (`id()`). Examples: `list`, `dict` (dictionary), `set`, and most user-defined class instances.
*(Don't worry if `bytes`, `set`, or `frozenset` are unfamiliar right now—they are specialized types covered in Chapters 2 and 9.)*
- **Rebinding** (`x = x + [4]` or `x = "new"`) moves the name `x` to a *different* object (`id(x)` changes).
- **Mutation** (`x.append(4)`) alters the *existing* object in place (`id(x)` stays the same).

---

### 3.14 Aliasing and Shared References

**Everyday Analogy:**
Suppose you and your roommate both have a sticky note pointing to the **same shared whiteboard** (`shopping_list`) on the fridge. If your roommate erases `"milk"` and writes `"oat milk"` on the whiteboard (**mutation**), you will see `"oat milk"` too when you look at your sticky note—even though you never touched it! That is **aliasing**.

**Technical Definition:**
**Aliasing** occurs when two or more variable names are bound to the **same object** in memory (`b = a`).
- If the shared object is **immutable** (like an `int` or `str`), aliasing is completely harmless because neither name can change the object.
- If the shared object is **mutable** (like a `list` or `dict`), mutating the object through one alias (`b.append(99)`) makes the change visible through all other aliases (`a`).

```mermaid
flowchart LR
    subgraph Rebinding["Rebinding (Immutable int: x = 10, y = x, x = 20)"]
        direction LR
        x1["Name: x"] -. "1. x = 10 (old link)" .-> obj10["int: 10"]
        y1["Name: y"] -- "2. y = x" --> obj10
        x1 -- "3. x = 20 (rebound)" --> obj20["int: 20"]
    end

    subgraph Aliasing["Mutation & Aliasing (Mutable list: a = [1, 2], b = a, b.append(3))"]
        direction LR
        a1["Name: a"] -- "1. a = [1, 2]" --> listObj["list: [1, 2] -> [1, 2, 3] (same id)"]
        b1["Name: b"] -- "2. b = a (alias)" --> listObj
        mut["3. b.append(3)"] -. "mutates in place" .-> listObj
    end
```

> **Visual Guide:** See the [Visual Memory Model Guide](./memory-model-visual-guide.md) for a step-by-step visual walkthrough of Python names, objects, rebinding, and aliasing.

---

### 3.15 `type()` and `isinstance()`

**Everyday Analogy:**
If you find an unmarked parcel in the warehouse, `type(obj)` asks: *"What exact species is this?"* (`"Golden Retriever"`). `isinstance(obj, Animal)` asks a broader, safer question: *"Does this count as an Animal?"* (`True` for both a Golden Retriever and a Poodle).

**Technical Definition:**
- **`type(obj)`** returns the **exact class** (type) of an object (e.g., `<class 'int'>`).
- **`isinstance(obj, class_or_tuple)`** returns `True` if `obj` is an instance of that class **or any subclass** (a more specialized child type) of it. You can also pass a tuple of types: `isinstance(x, (int, float))`.

In production Python, **`isinstance()` is preferred** over `type(x) == ...` because it respects **inheritance** (child types automatically sharing traits from a parent type—for example, `bool` is a subclass of `int`, so `isinstance(True, int)` is `True`, whereas `type(True) is int` is `False`).

---

### 3.16 Constants by Convention and `typing.Final`

**Everyday Analogy:**
Python does not have a locked safe for constants—anyone *can* technically peel off the `PI` sticky note and stick it onto `999`. Instead, Python relies on two layers of protection:
1. **Social convention (`UPPER_CASE`):** Like writing *"DO NOT TOUCH — WET PAINT"* on a sign. Polite programmers obey it.
2. **`typing.Final` (Optional / Preview):** Like hiring a building inspector (a **static type checker** such as `mypy` or `pyright`—optional tools that scan code for bugs before you run it) who scans your blueprints *before* opening day and sounds an alarm if anyone tries to reassign a `Final` name.

**Technical Definition:**
Python has no runtime-enforced `const` keyword.
- **By convention (PEP 8):** Write constants in `ALL_CAPS_WITH_UNDERSCORES` (e.g., `MAX_RETRIES = 3`) to signal to other developers not to reassign them.
- **With `typing.Final` (Optional / Preview — PEP 591, Python 3.8+):** Annotating a variable as `MAX_RETRIES: Final = 3` (or `Final[int] = 3`) tells static type checkers (`mypy`, `pyright`, IDE linters) to flag any reassignment as an error. At runtime, Python itself still allows reassignment—`Final` is a static-analysis guarantee.

---

## 4. How It Works Under the Hood

> **Deep Dive (Optional — skim on your first read):** You don't need to memorize memory diagrams yet—feel free to skim this section and come back later.

When you run Python code, CPython executes your statements inside a **namespace**—which is literally a dictionary mapping variable names (strings) to object pointers (memory addresses):

```
  Namespace (e.g., globals())          Heap Memory (Objects)
  +-------------------------+          +---------------------------+
  | "a"  ---------------- --+--------->| id: 0x104a8b010           |
  |                         |          | type: list                |
  | "b"  -------------------+--------->| value: [1, 2, 3]          |
  +-------------------------+          +---------------------------+
  | "x"  -------------------+--------->| id: 0x104910200           |
  +-------------------------+          | type: int                 |
                                       | value: 42                 |
                                       +---------------------------+
```

1. **Reference Counting:** Every Python object keeps a hidden counter (**reference count**) of how many sticky notes (names, list slots, etc.) currently point to it. When `a = [1, 2, 3]` and `b = a`, that list's reference count is `2`.
2. **Garbage Collection:** If you reassign `a = None` and `b = None`, the list's reference count drops to `0`. Python immediately knows nothing can ever reach that list again and frees its memory automatically!
3. **Why `is` is fast:** `a is b` simply compares two raw memory addresses (`0x104a8b010 == 0x104a8b010`) in a single CPU instruction—much faster than `==`, which may have to compare every element inside two large lists.

---

## 5. Step-by-Step Code Examples

### Example 1: Name Binding, `id()`, and Rebinding vs. Mutation

```python
# 1. Bind 'score' to an integer object (immutable)
score = 10
print("Initial id:", id(score))   # e.g., 4371234560

# 2. Rebind 'score' to a NEW integer object
score = score + 5
print("After +5 id:", id(score))  # Different id! A new int(15) was created.

# 3. Bind 'items' to a list object (mutable)
items = ["apple", "banana"]
alias = items                     # Both names point to the SAME list
print("Same object?", items is alias)  # True

# 4. Mutate the list in place via 'alias'
alias.append("cherry")
print("items:", items)            # ['apple', 'banana', 'cherry']
print("Still same id?", id(items) == id(alias))  # True
```

### Example 2: Unpacking, Extended Unpacking, and Swapping

```python
# Multiple assignment
host, port = "localhost", 8080

# Swapping in one line (no temp variable)
host, port = port, host
print(host, port)  # 8080 localhost

# Extended unpacking with *rest
log_entry = ["2026-12-11", "ERROR", "Database", "connection", "timed", "out"]
date, level, *message_words = log_entry
print(date)           # "2026-12-11"
print(level)          # "ERROR"
print(message_words)  # ["Database", "connection", "timed", "out"]
```

### Example 3: Walrus Operator (`:=`), `isinstance()`, and `Final`

```python
from typing import Final

MAX_NAME_LENGTH: Final[int] = 20

raw_input = "  Alice  "

# Walrus operator binds 'cleaned' AND checks its length in one expression
if (cleaned := raw_input.strip()) and len(cleaned) <= MAX_NAME_LENGTH:
    print(f"Accepted user: {cleaned}")

# Type checking safely with isinstance()
value = True
print(type(value))              # <class 'bool'>
print(isinstance(value, bool))  # True
print(isinstance(value, int))   # True (because bool is a subclass of int!)
```

---

## 6. Common Beginner Mistakes

1. **Confusing `=` (assignment) with `==` (equality check):**
   ```python
   # WRONG: SyntaxError inside an if condition
   if x = 10:
       print("x is ten")

   # RIGHT: Use == to compare values
   if x == 10:
       print("x is ten")
   ```

2. **Chained assignment with a mutable object (`list` or `dict`):**
   ```python
   # WRONG: Both variables share the EXACT same list!
   team_a = team_b = []
   team_a.append("Alice")
   print(team_b)  # ['Alice']  <-- Surprise!

   # RIGHT: Create two separate lists
   team_a = []
   team_b = []
   ```

3. **Using `is` instead of `==` for numbers or strings:**
   ```python
   # RISKY: Might work for small numbers due to caching, then fail for 1000!
   a = 1000
   b = 1000
   # Always use == for value comparison:
   print(a == b)  # True (guaranteed!)
   ```

4. **Shadowing built-in names or using reserved keywords** *(shadowing means reusing a built-in name like `list` or `len` for your own variable, hiding Python's original)*:
   ```python
   # BAD: 'list' is a built-in type; overwriting it breaks list() later!
   list = [1, 2, 3]
   # list("abc")  -> TypeError: 'list' object is not callable

   # GOOD: Use descriptive names
   numbers = [1, 2, 3]
   ```

---

## 7. Real-World Usage

- **Backend Configuration:** Constants like `DATABASE_URL: Final[str]` and `MAX_PAGE_SIZE: Final[int] = 100` keep configuration clear and catch accidental overwrites via type checkers.
- **API & Log Parsing:** Extended unpacking (`status, *headers, body = raw_response.split("\n")`) cleanly separates fixed header fields from variable-length payloads.
- **Safe `None` Checks:** Real Python codebases write `if user is None:` (never `if user == None:`) because custom objects can override `==`, whereas `is` checks true identity.
- **Stream Reading with Walrus `:=`:** Reading chunks from a file or network socket cleanly:
  ```python
  while chunk := file.read(4096):
      process(chunk)
  ```

---

## 8. Quick Cheat Sheet

| Concept | Syntax / Example | Meaning / Rule |
| :--- | :--- | :--- |
| **Assignment** | `x = 42` | Binds name `x` to object `42` (right side first) |
| **Multiple Unpacking** | `a, b = 1, 2` | Unpacks iterable into matching names |
| **Extended Unpacking** | `head, *tail = seq` | `*tail` always becomes a `list` (0+ items) |
| **Chained Assignment** | `a = b = 0` | Binds both names to the *same* object |
| **Swap** | `a, b = b, a` | Swaps bindings without a temp variable |
| **Walrus Operator** | `if (n := len(s)) > 3:` | Assigns `n` and returns its value in-place |
| **Equality vs. Identity** | `a == b` vs. `a is b` | Same *value* vs. same *memory object* |
| **Memory Identity** | `id(obj)` | Unique integer ID (memory address in CPython) |
| **Type Inspection** | `isinstance(x, (int, float))` | Checks type including subclasses (preferred) |
| **Naming (PEP 8)** | `user_id`, `MAX_LEN`, `User` | Variables/functions, Constants, Classes |
| **Final Constant** | `PORT: Final = 8080` | Warns static type checkers against rebinding |

---

## 9. Practice Exercises

1. **Predict the Output (Aliasing):**
   Without running Python first, predict what `x` and `y` will print:
   ```python
   x = [1, 2, 3]
   y = x
   y.append(4)
   x = [9, 9]
   print("x =", x)
   print("y =", y)
   ```
   *(Hint: Trace which step is **mutation** and which step is **rebinding**!)*

2. **Clean Unpacking:**
   Given `record = ("Alice", "Smith", "alice@example.com", "admin", "editor")`, use **one** extended unpacking statement to store `"Alice"` in `first_name`, `"Smith"` in `last_name`, `"alice@example.com"` in `email`, and `["admin", "editor"]` in `roles`.

3. **Spot the PEP 8 & Keyword Bugs:**
   Fix all naming errors in this snippet:
   ```python
   1st_User = "Bob"
   class = "Python 101"
   User-Age = 25
   maxRetries = 5
   ```

4. **Walrus Refactor:**
   Rewrite these two lines into a single `if` statement using `:=`:
   ```python
   line = input("Enter command: ").strip()
   if len(line) > 0:
       print("You typed:", line)
   ```

---

## 10. Mastery Checkpoint

Before moving to Chapter 2, make sure you can confidently answer **yes** to every item:
- [ ] Can I explain why Python variables are sticky notes attached to objects rather than boxes holding values?
- [ ] Do I know the difference between **rebinding** (`x = ...`) and **mutating** (`x.append(...)`)?
- [ ] Can I explain when `a == b` is `True` while `a is b` is `False`?
- [ ] Can I use `a, *rest = items` and `a, b = b, a` without hesitation?
- [ ] Do I know the PEP 8 naming styles (`snake_case`, `UPPER_CASE`, `PascalCase`) and the difference between hard keywords (`if`, `class`) and soft keywords (`match`, `case`, `type`)?
- [ ] Do I know why `isinstance()` is preferred over `type() ==` and what `typing.Final` protects against?
