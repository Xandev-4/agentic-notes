# Chapter 6: Control Flow

> **Navigation:** [← Chapter 5: Strings and Text](./ch05-strings-and-text.md) | [Phase 1 README](./README.md) | [Chapter 7: Loops and Iteration →](./ch07-loops-and-iteration.md)

---

## 1. Introduction

Up until now, every line of Python you wrote ran straight from top to bottom like a train on a single track. **Control flow** is what adds **railroad switches** to that track—letting your program inspect data, make decisions, skip irrelevant steps, or take completely different routes depending on what happens at runtime.

Think about logging into a website:
- *If* your password is wrong, show an error.
- *Else if* your account has two-factor authentication enabled, ask for a code.
- *Else*, take you to your dashboard.

In this chapter, you will learn Python's classic `if`/`elif`/`else` statements, Python's modern **structural pattern matching** (`match`/`case`, introduced in Python 3.10 via PEP 634), clean architectural patterns like **guard clauses** and **dispatch dictionaries**, and how Python's **indentation** rules define the shape of your code.

---

## 2. Prerequisites

Before starting this chapter, you should be comfortable with:
- **Truthiness and `bool` values** ([Chapter 2](./ch02-built-in-scalar-types-and-values.md)) — knowing what Python considers "truthy" vs "falsy" (`0`, `""`, `[]`, `None`, `False`).
- **Comparison and logical operators** ([Chapter 4](./ch04-operators.md)) — using `==`, `!=`, `<`, `>`, `and`, `or`, `not`, `in`, `is`, and understanding short-circuit evaluation.

---

## 3. Simple Point-by-Point Explanations

### 3.1 `if`, `elif`, and `else`

**Everyday Analogy:** Imagine a **sorting chute** at a post office. A package slides down and hits the first gate (`if`): *"Is it Express?"* If yes, it drops into the Express bin and **never visits the other gates**. If no, it slides to the next gate (`elif`): *"Is it International?"* If none of the gates match, it falls into the catch-all bin at the bottom (`else`).

**Official Definition:** The `if` statement executes a suite (indented block) of code when its condition evaluates to true. Zero or more `elif` ("else if") clauses test additional conditions only if all preceding conditions were false. An optional `else` clause runs if no condition matched. **At most one** branch executes.

```python
temperature = 22

if temperature >= 30:
    print("It's hot! Turn on the AC.")
elif temperature >= 18:
    print("Pleasant weather.")
elif temperature >= 10:
    print("A bit chilly—grab a jacket.")
else:
    print("Freezing! Bundle up.")
```
**Key rules:**
1. Every `if`, `elif`, and `else` header ends with a **colon (`:`)**.
2. Python checks conditions **top to bottom** and stops at the **first** `True` branch.
3. Put **more specific** conditions before **more general** ones (e.g., check `score >= 90` before `score >= 60`, otherwise `95` would match `>= 60` first!).

```mermaid
flowchart TD
    Start(["Start if / elif / else"]) --> C1{"if condition 1"}
    C1 -- "True" --> B1["Run if block"] --> Exit(["Exit statement"])
    C1 -- "False" --> C2{"elif condition 2"}
    C2 -- "True" --> B2["Run elif block"] --> Exit
    C2 -- "False" --> B3["Run else block"] --> Exit
```

---

### 3.2 Nested Conditions

**Everyday Analogy:** A **nested condition** is a **checkpoint inside a checkpoint**. First you show your ticket to enter the airport terminal (`if has_ticket:`). Only *after* you're inside do they check your passport at the international gate (`if is_international:`).

**Official Definition:** An `if` statement can be placed inside the indented block of another `if`, `elif`, or `else` block.

```python
is_logged_in = True
is_admin = False

if is_logged_in:
    print("Welcome back!")
    if is_admin:
        print("Admin panel unlocked.")
    else:
        print("Standard user dashboard.")
else:
    print("Please log in first.")
```

> **Design Warning:** Deeply nested `if` blocks (3, 4, or 5 levels deep—the "arrow anti-pattern") are hard to read. Often you can flatten them using `and` (e.g., `if is_logged_in and is_admin:`) or **guard clauses** (Section 3.7).

---

### 3.3 Truthiness-Based Conditions

**Everyday Analogy:** Instead of asking *"Is the number of apples in my basket strictly greater than zero?"*, in everyday English you just ask *"Do I have any apples?"* If the basket is empty, the answer is no.

**Official Definition:** An `if` condition does not have to be a `bool` (`True`/`False`). Python automatically calls `bool(expr)` on any condition. Empty containers (`""`, `[]`, `{}`, `set()`, `()`), zero numbers (`0`, `0.0`), and `None` are **falsy**; almost everything else is **truthy**.

```python
items = ["book", "pen"]
username = ""

# Idiomatic Python (truthiness-based):
if items:
    print(f"Processing {len(items)} items.")

if not username:
    print("Username cannot be empty!")
```

> **Important Exception for `None`:** Never check `if value:` when `0` or `""` is a valid value and you only want to check for `None`! Always use `if value is not None:` or `if value is None:`.

---

### 3.4 Conditional Expressions (Ternary Operator)

**Everyday Analogy:** A **one-line label maker**: *"Write `'Adult'` if age is 18 or more, otherwise write `'Minor'`."*

**Official Definition:** A **conditional expression** (`true_value if condition else false_value`) evaluates `condition` first. If truthy, it evaluates and returns `true_value`; otherwise it evaluates and returns `false_value` (short-circuiting the unused branch).

```python
age = 20
status = "Adult" if age >= 18 else "Minor"
print(status)  # 'Adult'

# Great for inline defaults or formatting:
count = 1
label = f"{count} {'item' if count == 1 else 'items'}"  # '1 item'
```

> **Readability rule:** Use conditional expressions for short, simple choices. Never nest multiple conditional expressions inside one line—use a normal `if`/`elif`/`else` block instead.

---

### 3.5 Structural Pattern Matching with `match` and `case` (PEP 634)

**Everyday Analogy:** `if`/`elif` is like asking a series of yes/no questions. **`match`/`case`** (added in Python 3.10) is like a **shape sorter toy** for toddlers: you drop a piece (a value, a list, a dictionary, or an object) onto the board, and it falls into the **first slot whose shape AND values match**—while automatically unpacking the pieces inside into variables for you!

**Official Definition (PEP 634):** The `match subject:` statement evaluates `subject` once and compares it top-to-bottom against each `case pattern:` block. The **first** matching pattern runs its block (there is **no fall-through** like in C/Java `switch` statements), and any bound variables stay in scope.

```python
http_status = 404

match http_status:
    case 200:
        print("OK")
    case 404:
        print("Not Found")
    case 500:
        print("Server Error")
    case _:
        print(f"Other status: {http_status}")
```
*(Notice `case _:` at the bottom—`_` is the **wildcard pattern** that matches anything and binds nothing, acting like `else:`.)*

---

### 3.6 Pattern Types in `match` / `case`

PEP 634 supports seven core pattern building blocks that can even be **nested** inside each other:

1. **Literal Patterns:** Match exact constants (`int`, `float`, `str`, `bytes`, `True`, `False`, `None`).
   ```python
   match command:
       case "quit":
           print("Goodbye!")
       case None:
           print("No command received.")
   ```

2. **Capture Patterns:** A bare variable name (other than `_`) **matches anything** and binds the value to that name.
   ```python
   match point:
       case (0, y):
           print(f"On the Y-axis at {y}")  # Captures second element into y!
   ```
   > **Watch out!** A bare name like `case x:` is a **capture** pattern, NOT a comparison to an existing variable `x`! To match against an existing constant's value, it must be a **dotted name** (like `Color.RED` or `http.HTTPStatus.OK`).

3. **Sequence Patterns:** Match lists or tuples of a specific length and structure (supports `*rest` to capture remaining items):
   ```python
   match command.split():
       case ["go", direction]:
           print(f"Moving {direction}")
       case ["drop", *items]:
           print(f"Dropping: {items}")
       case []:
           print("Empty command")
   ```

4. **Mapping Patterns:** Match dictionaries containing at least the specified keys (extra keys in the dict are ignored by default unless you capture them with `**rest`):
   ```python
   event = {"type": "click", "x": 120, "y": 45, "timestamp": 999}

   match event:
       case {"type": "click", "x": x, "y": y}:
           print(f"Clicked at ({x}, {y})")  # Matches even though 'timestamp' is extra!
       case {"type": "keypress", "key": key}:
           print(f"Pressed {key}")
   ```

5. **Class Patterns:** Match instances of a specific class and optionally extract attributes (for built-ins like `int()`, `str()`, or `dataclasses` with positional/keyword attributes):
   *(Preview: `class` and `@dataclass` are covered in Phase 2 (OOP)—for now, just read `@dataclass class Point:` as a quick way to define a `Point(x, y)` data container.)*
   ```python
   from dataclasses import dataclass

   @dataclass
   class Point:
       x: int
       y: int

   def locate(p):
       match p:
           case Point(0, 0):
               print("Origin!")
           case Point(x=x, y=0):
               print(f"On X-axis at {x}")
           case Point(x, y):
               print(f"Somewhere at ({x}, {y})")
   ```

6. **OR Patterns (`|`):** Match if **any** of the sub-patterns match:
   ```python
   match status:
       case 401 | 403 | 404:
           print("Client error")
   ```

7. **Guards (`if` inside a `case`):** Add an extra boolean condition after a pattern. The `case` only succeeds if **both** the pattern matches **and** the guard is truthy:
   ```python
   match point:
       case (x, y) if x == y:
           print(f"On the diagonal at {x}!")
       case (x, y):
           print(f"Regular point ({x}, {y})")
   ```

---

### 3.7 Guard Clauses and Early Returns

**Everyday Analogy:** Imagine a **bouncer at a club door**. Instead of letting someone walk through five hallways before checking their ID, the bouncer checks at the very entrance: *"No ID? Go home. Under 21? Go home. VIP list full? Go home."* Everyone who gets past the door has a clean, straight path to the party.

**Official Definition:** A **guard clause** is an `if` check at the top of a function that handles an invalid, edge, or trivial case and exits immediately using `return` (or `raise`), keeping the main logic un-indented and easy to read.

```python
# HARD TO READ (deep nesting):
def process_order(user, cart):
    if user is not None:
        if user.is_active:
            if cart:
                total = sum(item.price for item in cart)
                return f"Charged ${total:.2f}"
            else:
                return "Cart is empty"
        else:
            return "User is inactive"
    else:
        return "Not logged in"

# CLEAN & PYTHONIC (guard clauses + early returns):
def process_order(user, cart):
    if user is None:
        return "Not logged in"
    if not user.is_active:
        return "User is inactive"
    if not cart:
        return "Cart is empty"

    total = sum(item.price for item in cart)
    return f"Charged ${total:.2f}"
```

---

### 3.8 Dispatch Dictionaries as an Alternative to Long Chains

**Everyday Analogy:** Instead of asking 15 `elif` questions in a row (*"Is it Monday? Is it Tuesday? Is it Wednesday?..."*), you open a **directory / phonebook** (`dict`) and jump straight to `"Wednesday"` in one instant lookup.

**Official Definition:** When you have a long `if`/`elif` chain mapping exact keys (like strings or status codes) to values or functions, a **dispatch dictionary** replaces the chain with an $O(1)$ dictionary lookup *(instant, constant-time lookup regardless of how many keys are in the dictionary)* and `.get()` for the default case.

```python
# Long elif chain:
def get_role_label(role):
    if role == "admin":
        return "Full Access"
    elif role == "editor":
        return "Can Edit"
    elif role == "viewer":
        return "Read Only"
    else:
        return "Guest"

# Dispatch dictionary:
ROLE_LABELS = {
    "admin": "Full Access",
    "editor": "Can Edit",
    "viewer": "Read Only",
}

def get_role_label_clean(role):
    return ROLE_LABELS.get(role, "Guest")
```
You can even store **functions** as dictionary values (without parentheses!) and call the matched function: `handlers.get(action, handle_unknown)()`.

---

### 3.9 `pass` and `...` (Ellipsis)

**Everyday Analogy:** A **"Under Construction" sign** placed in an empty lot so the city knows you intend to build there later—without it, Python complains that an indented block is missing.

**Official Definition:**
- **`pass`** is a null statement: when executed, nothing happens. It is used as a syntactic placeholder where Python requires a statement (empty `if` branch, stub function, empty class).
- **`...` (`Ellipsis`)** is a built-in singleton object (`Ellipsis`) often used as an alternative placeholder in stub functions, type-hint `.pyi` files, or "to-do" blocks.

```python
def connect_to_database():
    ...  # TODO: implement in Chapter 12

if debug_mode:
    pass  # Intentionally do nothing for now
else:
    run_production()
```

---

### 3.10 Common Logical Mistakes

Even experienced developers occasionally trip over these three logic traps:

1. **The `or` string trap (`if x == "a" or "b":`):**
   In English, *"if x is 'a' or 'b'"* makes sense. In Python, `or` separates **two complete boolean expressions**, so Python reads `(x == "a") or ("b")`. Since `"b"` is a non-empty string, `bool("b")` is **always `True`**!
   - **Wrong:** `if role == "admin" or "editor":` *(Always True!)*
   - **Right:** `if role == "admin" or role == "editor":` or even cleaner: `if role in {"admin", "editor"}:`

2. **Chained comparisons vs `and`:**
   Python *does* support math-style chained comparisons like `10 <= age <= 65` (equivalent to `10 <= age and age <= 65`). However, mixing `==` and `in` or `!=` in chains can be confusing—keep chains to `<`, `<=`, `>`, `>=`.

3. **De Morgan's Laws (`not (A or B)` vs `not A and not B`):**
   - *"Neither admin nor editor"* is `not (is_admin or is_editor)`, which equals `(not is_admin) and (not is_editor)`—**not** `not is_admin or not is_editor`!
   - *(Plain-English rule: `not` outside parentheses flips `or` to `and`—and `and` to `or`—when you distribute it inside.)*

---

### 3.11 Indentation Rules and `IndentationError`

**Everyday Analogy:** In languages like JavaScript or C, curly braces `{ }` draw boxes around code blocks. In Python, **whitespace on the left** draws the boxes—just like bulleted sub-points in an outline.

**Official Definition (PEP 8):**
- Python uses **indentation** to group statements into blocks (suites).
- **PEP 8 standard:** Use **4 spaces per indentation level**. Never mix tabs and spaces in the same file (Python 3 raises `TabError`).
- Every line within the same block must have the **exact same** indentation.
- Violating these rules raises **`IndentationError`** (or `TabError`, a subclass of `IndentationError`) before the program even starts running.

```python
# IndentationError: expected an indented block
if True:
print("Oops!")

# IndentationError: unexpected indent
x = 1
    y = 2  # Randomly indented!
```

---

## 4. How It Works Under the Hood

> **Deep Dive (Optional — skim on your first read):** This section peers into CPython's internal bytecode (`POP_JUMP_IF_FALSE`, `MATCH_SEQUENCE`). You don't need to memorize it to write great `if` or `match` statements.

When Python compiles an `if`/`elif`/`else` chain into **bytecode**, it doesn't evaluate all branches. Instead, it emits **conditional jump instructions** (like `POP_JUMP_IF_FALSE`). If the `if` condition is false, the Python Virtual Machine literally jumps its instruction pointer past the `if` block straight to the `elif` test. If `if` is true, it runs the block and then executes an unconditional `JUMP_FORWARD` straight past all remaining `elif` and `else` blocks.

For **`match`/`case`**, Python compiles structural checks in order:
1. First, check the **type/shape** (e.g., `MATCH_SEQUENCE`, `MATCH_MAPPING`, `MATCH_CLASS`) and length.
2. Next, check **literal values** (`==`).
3. Bind **capture variables**.
4. Finally, evaluate any **`if` guard**. If the guard is false, Python moves on to the next `case`.

---

## 5. Step-by-Step Code Examples

### Example 1: CLI Command Router Using `match` / `case`

```python
def handle_command(raw_input: str) -> str:
    # Split user input into words: e.g., "move north 5" -> ["move", "north", "5"]
    parts = raw_input.strip().split()

    match parts:
        case ["help"] | ["?"]:
            return "Commands: move <dir> [steps], look, quit"
        case ["look"]:
            return "You are standing in a quiet forest."
        case ["move", ("north" | "south" | "east" | "west") as direction]:
            return f"You walk 1 step {direction}."
        case ["move", direction, steps] if steps.isdigit():
            return f"You walk {steps} steps {direction}."
        case ["quit" | "exit"]:
            return "Goodbye!"
        case []:
            return "Please type a command."
        case _:
            return f"Unknown command: {' '.join(parts)}"

print(handle_command("move north"))      # You walk 1 step north.
print(handle_command("move east 10"))    # You walk 10 steps east.
print(handle_command("?"))               # Commands: move <dir> [steps], look, quit
```

### Example 2: Guard Clauses + Dispatch Dictionary in a Ticket Pricer

```python
DISCOUNTS = {
    "student": 0.20,
    "senior": 0.30,
    "vip": 0.50,
}

def calculate_ticket_price(base_price: float, age: int, tier: str = "standard") -> str:
    # Guard clauses handle invalid/edge cases immediately
    if base_price < 0:
        return "Invalid base price"
    if age < 0:
        return "Invalid age"
    if age < 5:
        return "Free admission!"

    # Dispatch dictionary lookup for tier discount
    discount = DISCOUNTS.get(tier.casefold(), 0.0)
    final_price = base_price * (1 - discount)
    return f"Ticket price: ${final_price:.2f}"

print(calculate_ticket_price(20.0, 3))             # Free admission!
print(calculate_ticket_price(20.0, 21, "student")) # Ticket price: $16.00
print(calculate_ticket_price(20.0, 35, "regular")) # Ticket price: $20.00
```

---

## 6. Common Beginner Mistakes

1. **Using `=` (assignment) instead of `==` (comparison) in `if`:**
   ```python
   # SyntaxError: invalid syntax. Maybe you meant '=='?
   if x = 5:
       print("Five")
   ```

2. **Forgetting the colon `:` at the end of `if`, `elif`, `else`, `match`, `case`:**
   `if x > 5` without `:` raises `SyntaxError: expected ':'`.

3. **Writing `if x == 1 or 2:` instead of `if x in (1, 2):`:**
   `2` is truthy, so `if x == 1 or 2:` is **always** `True`!

4. **Using a bare variable name in `case` expecting it to match a variable's value:**
   ```python
   TARGET = 10
   match 5:
       case TARGET:  # BUG! This OVERWRITES TARGET = 5 and matches!
           print("Matched!")
   ```
   Use `if val == TARGET:` or a dotted enum/namespace (`Config.TARGET`) in `case`.

5. **Overlapping `if`/`elif` branches in the wrong order:**
   ```python
   # WRONG:
   if score >= 50:
       grade = "Pass"
   elif score >= 90:   # Never reached! 95 already matched >= 50!
       grade = "A"
   ```

---

## 7. Real-World Usage

- **API Request Routing & Event Handling:** Backend services receive JSON payloads (`dict`s) from webhooks (Stripe, GitHub, Slack). `match`/`case` with mapping patterns (`case {"event": "payment_succeeded", "amount": amt}:`) makes validating and unpacking webhook payloads concise and self-documenting.
- **Input Validation:** Every backend endpoint starts with guard clauses (`if not token: return 401`) before touching the database.
- **Plugin / CLI Dispatch:** Command-line tools use dispatch dictionaries to map subcommands (`"init"`, `"build"`, `"deploy"`) to handler functions cleanly without massive `elif` walls.

---

## 8. Quick Cheat Sheet

| Construct | Syntax | When to Use |
| :--- | :--- | :--- |
| Basic branch | `if cond: ... elif cond2: ... else: ...` | General boolean decisions |
| Truthiness check | `if items:` / `if not name:` | Checking non-empty / non-zero |
| `None` check | `if val is None:` | Checking specifically for `None` |
| Conditional expr | `a if cond else b` | Simple one-line value selection |
| Pattern match | `match x: case [a, b]: ... case _:` | Matching shapes, structures, enums |
| Guard on `case` | `case (x, y) if x > 0:` | Structure + extra condition |
| Guard clause | `if invalid: return err` | Flattening nested functions |
| Dispatch dict | `HANDLERS.get(key, default)` | Mapping many exact keys to values/funcs |
| Placeholder | `pass` or `...` | Empty stub blocks |
| Membership check | `if x in {"a", "b"}:` | Checking against multiple options |

---

## 9. Practice Exercises

1. **Beginner — Leap Year Checker:**
   Write an `if`/`elif`/`else` block that checks if `year` is a leap year (divisible by 4, *except* centuries like 1900 unless divisible by 400 like 2000).
2. **Beginner — Conditional Expression:**
   Rewrite the following in 1 line using a conditional expression:
   ```python
   if balance >= 0:
       color = "green"
   else:
       color = "red"
   ```
3. **Challenge (uses `def`/`dict`/`lambda` from Ch 9–10) — Refactor with Guard Clauses:**
   Take a 3-level nested `if` function that checks `if user:`, `if user["verified"]:`, and `if user["balance"] >= cost:`, and flatten it using guard clauses and early `return`s.
4. **Challenge (uses `def`/`dict`/`lambda` from Ch 9–10) — Dispatch Dictionary Calculator:**
   Create a dictionary `OPS` mapping `"add"`, `"sub"`, `"mul"`, `"div"` to `lambda` functions (or regular functions) taking `(a, b)`, and look up the operation safely with `.get()`.
5. **Challenge (uses `def`/`dict`/`lambda` from Ch 9–10) — JSON Event Matcher (`match`/`case`):**
   Write a function `handle_event(event: dict)` using `match`/`case` that handles:
   - `{"type": "login", "user": u}` → `"User <u> logged in"`
   - `{"type": "purchase", "amount": amt}` with a guard `if amt > 1000` → `"High-value purchase: $<amt>"`
   - `{"type": "purchase", "amount": amt}` → `"Purchase: $<amt>"`
   - Anything else → `"Ignored event"`

---

## 10. Mastery Checkpoint

Before moving on to Chapter 7, make sure you can answer **yes** to every question below:

- [ ] Can I explain why `elif` stops after the first `True` condition, unlike multiple independent `if` statements?
- [ ] Do I know why `if x == "a" or "b":` is a bug, and how to fix it with `in`?
- [ ] Can I distinguish when to use `if value:` (truthiness) vs `if value is not None:`?
- [ ] Can I write a `match`/`case` block using at least **sequence**, **mapping**, **OR (`|`)**, **wildcard (`_`)**, and **guard (`if`)** patterns?
- [ ] Can I flatten deeply nested `if` blocks using **guard clauses** and **early returns**?
- [ ] Do I understand how Python's 4-space indentation rule works and what causes `IndentationError`?
