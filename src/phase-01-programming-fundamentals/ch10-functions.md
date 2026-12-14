# Chapter 10: Functions

> **Navigation:** [← Chapter 9: Dictionaries and Sets](./ch09-dictionaries-and-sets.md) | [Phase 1 Home](./README.md) | [Chapter 11: Error Handling →](./ch11-error-handling.md)

---

## 1. Introduction

Imagine you are baking cookies every weekend. You wouldn't re-invent the steps from scratch every Saturday—you'd write the recipe down once on a card labeled **"Bake Chocolate Chip Cookies"**. Whenever you want cookies, you just follow that named recipe, maybe swapping in walnuts or extra chocolate chips as inputs.

In programming, a **function** is a named, reusable recipe for a task. Instead of copying and pasting the same 15 lines of code in ten different places, you package them into a function once, give it a clear name, and call it whenever you need it.

Functions are the fundamental building blocks of clean, modular Python programs—and in Python, functions are even more powerful than recipes: you can store them in variables, pass them to other functions, and build functions that create or wrap other functions!

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **Variables, assignment, and mutability** ([Chapter 1](./ch01-variables-names-and-assignment.md)) — understanding how names reference objects and why mutating a list in place differs from reassigning a name.
- **Control flow and loops** ([Chapter 6](./ch06-control-flow.md) & [Chapter 7](./ch07-loops-and-iteration.md)) — `if`/`else`, `for` loops, and indentation blocks.
- **Tuples, lists, and dictionaries** ([Chapter 8](./ch08-lists-and-tuples.md) & [Chapter 9](./ch09-dictionaries-and-sets.md)) — tuple packing/unpacking and dictionary key-value pairs.

---

## 3. Simple Point-by-Point Explanations

### 3.1 Why Functions Exist

**Everyday Analogy:** Think of a microwave's "Popcorn" button. You don't manually set the power level, timer, and sensor every time—you press one button that encapsulates the whole procedure.

**Technical Definition:** Functions exist to provide:
1. **Reusability (DRY — Don't Repeat Yourself):** Write logic once, call it many times. If a bug is found or a rule changes, you fix it in *one* place.
2. **Abstraction:** Callers only need to know *what* a function does and what inputs it expects—not *how* it works internally.
3. **Decomposition:** Breaking a huge, overwhelming problem into small, testable, easy-to-read pieces.

---

### 3.2 `def`, `return`, and the Implicit `None`

**Everyday Analogy:** Writing a recipe (`def`) doesn't cook the meal—it just puts the recipe in your cookbook. To actually cook the meal, you have to *call* the function. And when a helper finishes a task, they can either hand you back a finished dish (`return dish`) or just finish silently and hand you nothing (`None`).

**Technical Definition:**
- `def` defines a function object and binds it to a name. The body is indented.
- `return <expression>` exits the function immediately and sends the result back to the caller.
- If a function reaches the end without hitting a `return` statement (or has a bare `return` with no value), Python **implicitly returns `None`**.

```python
def greet(name):
    return f"Hello, {name}!"

message = greet("Ada")   # Calls the function and captures the returned string
print(message)           # Hello, Ada!

def log_message(text):
    print(f"[LOG] {text}")
    # No return statement!

result = log_message("Server started")
print(result)            # None (implicit return!)
```

> **Key Distinction:** `print()` displays text on the screen for humans; `return` hands a value back to your Python code so it can be stored or used in calculations.

---

### 3.3 Parameters vs. Arguments

**Everyday Analogy:** On a blank tax form, the empty boxes labeled **"First Name"** and **"Income"** are **parameters**. The actual values you write into those boxes—`"Ada"` and `95000`—are **arguments**.

**Technical Definition:**
- **Parameters** are the variable names listed in the function's `def` signature.
- **Arguments** are the actual values passed into the function when you call it.

```python
def add(a, b):   # a and b are PARAMETERS
    return a + b

total = add(3, 5)  # 3 and 5 are ARGUMENTS
```

---

### 3.4 Positional, Keyword, and Default Arguments

**Everyday Analogy:** Ordering coffee:
- **Positional:** *"Small, oat milk, vanilla"* — the barista knows what each word means strictly by its **order**.
- **Keyword:** *"milk='oat', size='small', flavor='vanilla'"* — you label each choice explicitly, so order doesn't matter.
- **Default:** If you don't mention sugar, the barista assumes *"0 pumps"* by default.

**Technical Definition:**
- **Positional arguments** match parameters by left-to-right position.
- **Keyword arguments** match parameters by `name=value` (must come *after* any positional arguments in a call).
- **Default parameter values** (`param=default`) make an argument optional. In `def`, parameters with defaults must come *after* parameters without defaults.

```python
def create_profile(username, role="viewer", active=True):
    return {"username": username, "role": role, "active": active}

# Positional + defaults
print(create_profile("ada"))                        # role='viewer', active=True

# Positional
print(create_profile("grace", "admin", False))

# Keyword arguments (order can vary, must follow positional args)
print(create_profile("linus", active=False, role="editor"))
```

---

### 3.5 The Mutable Default Argument Trap

**Everyday Analogy:** Imagine a shared whiteboard on a kitchen wall labeled *"Shopping List = []"*. If a recipe says *"use the whiteboard if no notepad is provided"*, then every time someone cooks without a notepad, they write on the **same** whiteboard—so Tuesday's shopping list still has Monday's eggs on it!

**Technical Definition:** In Python, **default parameter values are evaluated ONCE when `def` is executed**, *not* each time the function is called. If the default value is a **mutable** object (like a `list` or `dict`), every call that relies on the default shares and mutates that **exact same object**!

```python
# BUGGY: Mutable default list!
def add_item_buggy(item, cart=[]):
    cart.append(item)
    return cart

print(add_item_buggy("apples"))   # ['apples']
print(add_item_buggy("bananas"))  # ['apples', 'bananas']  <-- SURPRISE! Expected ['bananas']!
```

**The Standard Fix:** Always use `None` as the default, and create a fresh mutable object inside the function body:

```python
# CORRECT: Use None sentinel
def add_item(item, cart=None):
    if cart is None:
        cart = []
    cart.append(item)
    return cart

print(add_item("apples"))   # ['apples']
print(add_item("bananas"))  # ['bananas']
```

---

### 3.6 `*args` and `**kwargs`

**Everyday Analogy:**
- `*args` is a **catch-all basket** for any extra unnamed items you toss in.
- `**kwargs` is a **catch-all folder** for any extra labeled notes (`key=value`) you attach.

**Technical Definition:**
- `*args` collects any extra **positional arguments** into a **`tuple`**.
- `**kwargs` collects any extra **keyword arguments** into a **`dict`**.
*(The names `args` and `kwargs` are strong conventions—the `*` and `**` are what actually do the work.)*

```python
def log_event(level, *args, **kwargs):
    print(f"Level: {level}")
    print("Extra positional (tuple):", args)
    print("Extra keyword (dict):", kwargs)

log_event("ERROR", "db_timeout", 504, user="ada", retry=True)
# Level: ERROR
# Extra positional (tuple): ('db_timeout', 504)
# Extra keyword (dict): {'user': 'ada', 'retry': True}
```

---

### 3.7 Keyword-Only (`*`) and Positional-Only (`/`) Parameters

**Everyday Analogy:** Some forms say *"First two fields must just be filled in order; the optional checkboxes at the bottom must be explicitly labeled so nobody checks the wrong box by accident."*

**Technical Definition:** Python's `def` signature supports two special separator markers:
- Everything **before `/`** is **positional-only** (cannot be passed by `name=value`).
- Everything **after `*`** (or after `*args`) is **keyword-only** (must be passed as `name=value`).
- Parameters **between `/` and `*`** can be passed either way.

```python
def send_email(recipient, /, subject, *, urgent=False):
    print(f"To: {recipient} | Subject: {subject} | Urgent: {urgent}")

# Valid:
send_email("ada@example.com", "Hello", urgent=True)
send_email("ada@example.com", subject="Hello")

# Invalid:
# send_email(recipient="ada@example.com", subject="Hello")  # TypeError: positional-only!
# send_email("ada@example.com", "Hello", True)              # TypeError: keyword-only!
```

This keeps public APIs clean: callers can't accidentally rely on internal parameter names before `/`, and boolean flags after `*` are self-documenting at call sites.

> **Beginner Note:** Don't worry about using `/` in your own functions right now—you mostly just need to *recognize* `/` when you see it in Python library documentation (it simply means "pass the earlier arguments without names").

---

### 3.8 Argument Unpacking in Calls

**Everyday Analogy:** Instead of taking apples out of a bag one by one and handing them over, you pour the whole bag (`*list`) onto the counter, or pour a labeled box of settings (`**dict`) into the function call.

**Technical Definition:** When **calling** a function:
- `*iterable` unpacks a list/tuple/set into separate **positional** arguments.
- `**mapping` unpacks a dictionary into separate **keyword** arguments.

```python
def connect(host, port, use_tls=True):
    print(f"Connecting to {host}:{port} (TLS={use_tls})")

endpoint = ("api.example.com", 443)
options = {"use_tls": False}

connect(*endpoint, **options)
# Same as: connect("api.example.com", 443, use_tls=False)
```

---

### 3.9 Returning Multiple Values (Tuples)

**Everyday Analogy:** A deli counter hands you a single paper bag containing both your sandwich and your receipt. When you get back to your desk, you unpack the two items.

**Technical Definition:** A Python function always returns **one** object—but if you separate expressions with commas after `return`, Python packs them into a **tuple**, which the caller can unpack directly.

```python
def min_and_max(numbers):
    return min(numbers), max(numbers)  # Returns a 2-tuple

low, high = min_and_max([14, 3, 99, 27])  # Tuple unpacking
print(f"Low: {low}, High: {high}")         # Low: 3, High: 99
```

---

### 3.10 Pure Functions and Side Effects

**Everyday Analogy:**
- A **pure function** is like a pocket calculator: typing `2 + 3` *always* gives `5`, and it never changes the weather outside or alters your bank balance.
- A **side effect** is anything a function does *besides* returning a value—like printing to the screen, writing to a file, making a network request, or mutating a list/dict passed into it.

**Technical Definition:** A **pure function**:
1. Always produces the **same output** for the **same inputs** (deterministic).
2. Has **no observable side effects** (doesn't mutate external state, global variables, or arguments, and doesn't perform I/O).

```python
# PURE function: predictable, easy to test, no mutations
def calculate_tax(amount, rate=0.1):
    return amount * rate

# IMPURE function (side effect: mutates the caller's list AND prints)
def append_and_log(items, new_item):
    items.append(new_item)        # Side effect 1: mutates input list
    print(f"Added {new_item}")    # Side effect 2: console I/O
```

Good Python design keeps core business logic in **pure functions** and pushes **side effects** (DB writes, HTTP calls, logging) to the outer edges of your program.

---

### 3.11 The LEGB Scope Rule, `global`, and `nonlocal`

**Everyday Analogy:** Imagine you need a pen. Where do you look?
1. **L**ocal: Your own pockets.
2. **E**nclosing: The desk you're sitting at (if you're inside an inner office).
3. **G**lobal: The office supply closet down the hall.
4. **B**uilt-in: The store across the street.

**Technical Definition:** Python resolves variable names using the **LEGB** rule, searching from innermost to outermost:
1. **L — Local:** Names assigned inside the current function (`def` or `lambda`).
2. **E — Enclosing:** Names in any enclosing outer functions (for nested functions).
3. **G — Global:** Names at the top level of the current module (file).
4. **B — Built-in:** Predefined Python names (`len`, `print`, `int`, `Exception`, etc.).

```python
x = "global"

def outer():
    x = "enclosing"

    def inner():
        x = "local"
        print(x)  # Finds 'local' first -> prints "local"

    inner()
    print(x)      # Prints "enclosing"

outer()
print(x)          # Prints "global"
```

**Rebinding outer variables with `global` and `nonlocal`:**
By default, assigning `x = ...` inside a function creates a *new local variable*.
- Use `global x` to rebind a **module-level** variable (generally discouraged—prefer returning values!).
- Use `nonlocal x` inside a nested function to rebind a variable in the **enclosing** function's scope.

```python
def make_counter():
    count = 0
    def increment():
        nonlocal count  # Refers to `count` in make_counter, not a new local!
        count += 1
        return count
    return increment
```

> **Trap:** Never shadow built-ins like `list = [1, 2]` or `len = 5`—you'll accidentally hide Python's built-in `list()` or `len()` in that scope!

---

### 3.12 First-Class Functions

**Everyday Analogy:** In Python, functions aren't second-class citizens locked inside `def` blocks—they are **first-class objects**, just like integers, strings, or lists. You can put a function in a variable, store it in a dictionary, pass it as an argument, or return it from another function.

```python
def shout(text):
    return text.upper() + "!"

def whisper(text):
    return text.lower() + "..."

# 1. Assign a function to another variable (no parentheses!)
say = shout
print(say("hello"))  # HELLO!

# 2. Store functions in a dictionary (great for dispatch tables!)
styles = {"loud": shout, "quiet": whisper}
print(styles["quiet"]("HELLO"))  # hello...
```

---

### 3.13 Higher-Order Functions (`map`, `filter`, `sorted(key=...)`)

**Everyday Analogy:** A **higher-order function** is like a manager: instead of doing the work itself, it accepts a *worker function* as an input (or returns one) and coordinates the job.

**Technical Definition:** A higher-order function either **takes a function as an argument** or **returns a function**.

1. **`sorted(iterable, key=func)`:** Calls `func(item)` on each element to decide sort order without changing the elements themselves.
   ```python
   words = ["banana", "fig", "apple", "kiwi"]
   print(sorted(words, key=len))  # ['fig', 'kiwi', 'apple', 'banana'] (sorted by length!)
   ```
2. **`map(func, iterable)`:** Lazily applies `func` to every item. *(Here `lambda n: ...` is a quick inline one-line function—explained in detail in Section 3.14 below.)*
   ```python
   nums = [1, 2, 3, 4]
   doubled = list(map(lambda n: n * 2, nums))  # [2, 4, 6, 8]
   ```
3. **`filter(func, iterable)`:** Lazily keeps items where `func(item)` is truthy.
   ```python
   evens = list(filter(lambda n: n % 2 == 0, nums))  # [2, 4]
   ```

> **Pythonic Tip:** For `map` and `filter`, list comprehensions like `[n * 2 for n in nums if n % 2 == 0]` are usually easier to read in Python, while `sorted(..., key=...)` is used constantly!

---

### 3.14 Lambda Expressions and Their Limits

**Everyday Analogy:** A sticky note with a quick one-line formula—great when you need a tiny throwaway function for 5 seconds (like inside `sorted()`), rather than writing a full formal `def`.

**Technical Definition:** `lambda params: expression` creates an **anonymous (unnamed) single-expression function** and returns the result of `expression` automatically.

**Limits of `lambda`:**
- **Single expression only:** No multiple lines, no `if`/`for` statements (though conditional expressions `a if cond else b` work), no `return` keyword, and no assignments (`x = 1`).
- **Don't assign lambdas to variables** (e.g., `f = lambda x: x + 1` violates PEP 8—use `def f(x): return x + 1` so tracebacks show a real function name!).

```python
users = [
    {"name": "Ada", "age": 36},
    {"name": "Grace", "age": 85},
    {"name": "Linus", "age": 54},
]

# Perfect use of lambda: short inline key function
by_age = sorted(users, key=lambda u: u["age"])
print([u["name"] for u in by_age])  # ['Ada', 'Linus', 'Grace']
```

---

### 3.15 Docstrings (PEP 257) and `help()`

**Everyday Analogy:** The instruction label printed on the side of an appliance so anyone can read how to use it without taking it apart.

**Technical Definition:** Per **PEP 257**, a **docstring** is a string literal (`"""..."""`) placed as the **first statement** inside a function (or module/class). Python stores it in `func.__doc__`, and `help(func)` displays it neatly.

```python
def celsius_to_fahrenheit(celsius: float) -> float:
    """Convert a temperature from Celsius to Fahrenheit.

    Args:
        celsius: Temperature in degrees Celsius.

    Returns:
        Equivalent temperature in degrees Fahrenheit.
    """
    return (celsius * 9 / 5) + 32

print(celsius_to_fahrenheit.__doc__)
# help(celsius_to_fahrenheit)  # Displays signature + docstring in interactive help
```

---

### 3.16 Function Annotations Introduction

**Everyday Analogy:** Sticky labels on the ingredient bowls of a recipe—`"flour (grams: int)"` and `"produces -> Cake"`—telling humans and code-checking tools what types are expected.

**Technical Definition:** **Function annotations** (type hints, PEP 3107 / PEP 484) attach metadata to parameters (`param: Type`) and return values (`-> ReturnType`).

> **Crucial Rule:** Python stores annotations in `func.__annotations__`, but **does NOT enforce them at runtime**! Calling `add("a", "b")` on `def add(a: int, b: int) -> int:` will still run unless a static type checker (like `mypy` or `pyright`) flags it beforehand.

```python
def repeat_text(text: str, times: int = 2) -> str:
    return text * times

print(repeat_text.__annotations__)
# {'text': <class 'str'>, 'times': <class 'int'>, 'return': <class 'str'>}
```

---

### 3.17 Nested Functions

**Everyday Analogy:** Keeping a small prep bowl *inside* your kitchen station rather than putting it out in the dining room—it's a helper only meant for that one recipe.

**Technical Definition:** You can define a `def` inside another `def`. The inner function is local to the outer function: it cannot be called directly from outside, and it can read variables from the outer function's scope (the **E** in LEGB).

```python
def format_report(title, lines):
    def clean_line(text):
        return f"  - {text.strip().capitalize()}"

    body = "\n".join(clean_line(line) for line in lines)
    return f"=== {title} ===\n{body}"

print(format_report("Tasks", [" buy milk ", "write code"]))
```

---

### 3.18 Closures Introduction

> **Deep Dive / Phase 2 Preview (Skim if this feels brain-bending!):** Closures and decorators are covered in depth in Phase 2. Read these two sections for a first look, and don't worry if they take a couple of passes to click.

**Everyday Analogy:** Imagine a factory that builds custom stampers. You hand the factory the word `"PAID"`, and it hands you back a stamper. Even after you leave the factory, that stamper *remembers* the word `"PAID"` inside its ink pad!

**Technical Definition:** A **closure** occurs when a **nested function** references a variable from its enclosing function's scope, and the outer function **returns that nested function**. The returned function "closes over" (remembers) the enclosing variable even after the outer function has finished running.

```python
def make_multiplier(factor):
    def multiply(number):
        return number * factor  # `factor` is captured from the enclosing scope!
    return multiply

double = make_multiplier(2)
triple = make_multiplier(3)

print(double(10))  # 20
print(triple(10))  # 30
```

```mermaid
flowchart LR
    subgraph Stack["Call Stack"]
        Outer["make_multiplier(2) frame (POPPED on return)"]
        Global["double (in caller scope)"]
    end

    subgraph Heap["Private Heap"]
        Cell["cell object (factor = 2)"]
        Fn["multiply function object (__closure__ -> cell)"]
    end

    Outer -. "promoted factor to heap before pop" .-> Cell
    Global --> Fn
    Fn --> Cell
```

---

### 3.19 Decorators Introduction

> **Deep Dive / Phase 2 Preview (Skim if this feels brain-bending!):** You'll see `@decorator` syntax in frameworks like FastAPI and `pytest`. For now, just recognize that `@decorator` wraps a function with extra behavior.

**Everyday Analogy:** Gift-wrapping a box. The gift inside (your original function) stays the same, but wrapping it adds something extra around it (like a bow, a timer, or a permission check) before and/or after opening it.

**Technical Definition:** A **decorator** is a function that takes another function, wraps it in a nested function to add behavior, and returns the wrapper. The `@decorator` syntax is simply syntactic sugar for `func = decorator(func)`.

```python
import time

def timer(func):
    def wrapper(*args, **kwargs):
        start = time.perf_counter()
        result = func(*args, **kwargs)  # Call the original function
        elapsed = time.perf_counter() - start
        print(f"{func.__name__} took {elapsed:.4f}s")
        return result
    return wrapper

@timer
def slow_sum(n):
    return sum(range(n))

# Calling slow_sum(1_000_000) actually calls wrapper(1_000_000)!
print(slow_sum(1_000_000))
```

*(You'll explore decorators deeply—including `functools.wraps`—in Phase 2!)*

---

### 3.20 Recursion, the Recursion Limit, and `sys.setrecursionlimit`

**Everyday Analogy:** Opening a set of Russian nesting dolls: to find the tiniest doll inside, you open the current doll; if there's another doll inside, you repeat the exact same action until you hit the smallest solid doll (the **base case**).

**Technical Definition:** **Recursion** is when a function calls **itself** on a smaller sub-problem until it reaches a **base case** that stops the chain.

Every recursive function MUST have:
1. A **base case** (stops recursion).
2. A **recursive case** (moves closer to the base case).

```python
def factorial(n):
    if n <= 1:          # Base case
        return 1
    return n * factorial(n - 1)  # Recursive case

print(factorial(5))  # 120 (5 * 4 * 3 * 2 * 1)
```

**The Recursion Limit & `sys.setrecursionlimit`:**
Each recursive call adds a **stack frame** to Python's call stack in memory. To prevent an infinite recursion bug from crashing the entire Python interpreter with a C stack overflow, Python enforces a safety cap (default **1000** frames). Exceeding it raises `RecursionError`.

```python
import sys

print("Default limit:", sys.getrecursionlimit())  # Typically 1000
# sys.setrecursionlimit(2000)  # Raises the cap (use with caution—too high can crash Python!)
```

> **Best Practice:** In Python, if a problem can be solved cleanly with a `for`/`while` loop (iteration), prefer the loop—Python does not optimize tail recursion, so loops are faster and use $O(1)$ stack space. Save recursion for naturally tree-like data (nested folders, JSON trees, ASTs).

---

## 4. How It Works Under the Hood

> **Deep Dive / Phase 2 Preview (Skim if this feels brain-bending!):** Stack frames, bytecode, and cell objects explain *how* Python runs functions under the hood—optional reading for now!

What actually happens in memory when Python defines and calls a function?

1. **Function Creation (`def`):**
   `def` is an *executable statement*, not just a compiler hint. When Python runs `def foo(a, b=10):`, it creates a `function` object on the heap, compiles its body into **bytecode**, evaluates any default argument expressions **right then** (storing them in `foo.__defaults__`), and binds the name `foo` to that object.
2. **Function Call & The Call Stack:**
   When you call `foo(5)`, Python allocates a **stack frame** (a private workspace containing local variables, parameter bindings, and where to return to) and pushes it onto the **call stack**.
3. **Why Local Variables Disappear:**
   When `foo` hits `return`, its stack frame is **popped** off the call stack and its local variables are discarded (unless a closure captured a reference to them in a **cell object**!).
4. **Why `RecursionError` Happens:**
   Each nested call pushes another frame onto the call stack. Once the stack depth hits `sys.getrecursionlimit()`, Python stops and raises `RecursionError` before the OS stack runs out of memory.

```mermaid
flowchart LR
    subgraph Step1["1. Call foo(5) -> Push Frame"]
        F1["Top: foo frame (a = 5, locals)"]
        F2["Bottom: main frame"]
        F1 --> F2
    end

    subgraph Step2["2. Hit return -> Pop Frame"]
        F3["Top: main frame (gets result)"]
        F4["foo frame popped & locals freed"]
        F3 -. "returns to" .- F4
    end

    Step1 --> Step2
```

---

## 5. Step-by-Step Code Examples

### Example 1: Flexible Discount Calculator (Parameters, Defaults, `*args`, `**kwargs`, Docstring, Type Hints)

```python
def calculate_order_total(
    *prices: float,
    discount_rate: float = 0.0,
    tax_rate: float = 0.08,
    **metadata: str,
) -> tuple[float, dict[str, str]]:
    """Calculate the final order total after discount and tax.

    Args:
        *prices: Individual item prices.
        discount_rate: Fractional discount (e.g., 0.10 for 10% off).
        tax_rate: Fractional sales tax applied after discount.
        **metadata: Optional order notes (e.g., coupon="SAVE10").

    Returns:
        A tuple of (final_total, metadata_dict).
    """
    subtotal = sum(prices)
    after_discount = subtotal * (1 - discount_rate)
    final_total = round(after_discount * (1 + tax_rate), 2)
    return final_total, metadata

# Calling with positional prices, keyword-only rates, and extra metadata
total, info = calculate_order_total(19.99, 5.00, 12.50, discount_rate=0.10, coupon="WELCOME10")
print(f"Total: ${total:.2f}, Info: {info}")
# Total: $36.44, Info: {'coupon': 'WELCOME10'}
```

### Example 2: Closure-Based Rate Limiter / Call Counter

```python
def make_greeter(greeting: str):
    calls = 0

    def greet(name: str) -> str:
        nonlocal calls
        calls += 1
        return f"{greeting}, {name}! (call #{calls})"

    return greet

hello = make_greeter("Hello")
hola = make_greeter("Hola")

print(hello("Ada"))    # Hello, Ada! (call #1)
print(hello("Grace"))  # Hello, Grace! (call #2)
print(hola("Ada"))     # Hola, Ada! (call #1) -- separate closure state!
```

---

## 6. Common Beginner Mistakes

1. **Forgetting `return` (or confusing `print` with `return`):**
   - *Mistake:* Writing `print(a + b)` inside `add(a, b)` instead of `return a + b`, then wondering why `x = add(2, 3)` sets `x` to `None`.
   - *Fix:* Use `return` whenever the caller needs the computed result.

2. **Using a mutable default argument (`def f(items=[]):`):**
   - *Mistake:* Expecting a fresh empty list on every call, only to see items accumulate across calls.
   - *Fix:* Use `items=None` and `if items is None: items = []`.

3. **Calling a function when you meant to pass it as an object:**
   - *Mistake:* `sorted(words, key=len())` → `TypeError: len() takes exactly one argument (0 given)`.
   - *Fix:* Pass the function object **without parentheses**: `sorted(words, key=len)`.

4. **Trying to modify a global/enclosing variable without `global`/`nonlocal`:**
   - *Mistake:*
     ```python
     count = 0
     def inc():
         count += 1  # UnboundLocalError: cannot access local variable 'count'
     ```
   - *Fix:* Pass `count` as an argument and `return count + 1` (best!), or use `nonlocal`/`global` where appropriate.

5. **Missing base case in recursion:**
   - *Mistake:* Forgetting `if n <= 0: return ...`, causing `RecursionError: maximum recursion depth exceeded`.
   - *Fix:* Always write and test the base case first.

---

## 7. Real-World Usage

- **Web Frameworks (FastAPI, Flask, Django):** Route handlers are Python functions decorated with `@app.get("/users")`, using type annotations for automatic request validation and docstrings for OpenAPI docs!
- **Data Pipelines & Sorting:** `sorted(records, key=lambda r: (r["priority"], r["created_at"]))` sorts database rows or API results cleanly.
- **Middleware & Cross-Cutting Concerns:** Decorators wrap endpoint functions to enforce authentication (`@login_required`), measure latency (`@timer`), or cache results (`@functools.lru_cache`).
- **Tree & JSON Traversal:** Recursive functions walk nested directory trees (`os.walk`-style) or deeply nested JSON documents of unknown depth.

---

## 8. Quick Cheat Sheet

| Concept | Syntax / Example | Key Rule |
| :--- | :--- | :--- |
| Define & return | `def f(x): return x * 2` | No `return` → returns `None` |
| Default parameter | `def f(x, y=10):` | Never use mutable defaults (`[]`, `{}`) |
| Catch-all args | `def f(*args, **kwargs):` | `args` is a `tuple`; `kwargs` is a `dict` |
| Pos-only / Kw-only | `def f(a, /, b, *, c):` | `a` positional-only; `c` keyword-only |
| Call unpacking | `f(*my_list, **my_dict)` | Unpacks sequences & dicts into arguments |
| Multiple returns | `return a, b` | Returns a tuple `(a, b)` |
| Scope lookup | **L → E → G → B** | Local, Enclosing, Global, Built-in |
| Lambda | `lambda x: x["score"]` | Single expression only; no statements |
| Docstring | `"""Summary."""` | First statement in `def`; read by `help()` |
| Type hints | `def f(x: int) -> str:` | Metadata only; not enforced at runtime |
| Closure | Inner `def` returned by outer `def` | Remembers enclosing variables |
| Decorator | `@wrapper` above `def` | Syntactic sugar for `f = wrapper(f)` |

---

## 9. Practice Exercises

1. **Safe Tag Adder (Mutable Default Fix):**
   Write a function `add_tag(tag, tags=None)` that adds `tag` to `tags` (creating a new list if `tags` is `None`) and returns the list. Verify that calling `add_tag("python")` and `add_tag("backend")` separately returns `["python"]` and `["backend"]`.

2. **Flexible Greeter (`*args`, `**kwargs`, Keyword-Only):**
   Write `greet_all(*names, greeting="Hello", punctuation="!")` that prints a greeting for every name passed in `names`. Example: `greet_all("Ada", "Grace", greeting="Hi")` prints `Hi, Ada!` and `Hi, Grace!`.

3. **Custom Sorting with `lambda`:**
   Given `products = [("Laptop", 1200), ("Mouse", 25), ("Monitor", 350)]`, use `sorted()` with a `lambda` key to sort products from **highest price to lowest price**.

4. **Closure Password Checker (Challenge):**
   Write `make_min_length_validator(min_len: int)` that returns a function `validate(password: str) -> bool` returning `True` if `len(password) >= min_len`. Test it with `is_valid_8 = make_min_length_validator(8)`.

5. **Recursive Sum of Nested Lists (Challenge):**
   Write a recursive function `deep_sum(items)` that sums all integers in arbitrarily nested lists, e.g., `deep_sum([1, [2, [3, 4]], 5])` → `15`. *(Hint: check `isinstance(item, list)`.)*

<details>
<summary><strong>Click to reveal sample solutions</strong></summary>

```python
# 1. Safe Tag Adder
def add_tag(tag: str, tags: list[str] | None = None) -> list[str]:
    if tags is None:
        tags = []
    tags.append(tag)
    return tags

assert add_tag("python") == ["python"]
assert add_tag("backend") == ["backend"]

# 2. Flexible Greeter
def greet_all(*names: str, greeting: str = "Hello", punctuation: str = "!") -> None:
    for name in names:
        print(f"{greeting}, {name}{punctuation}")

# 3. Custom Sorting with lambda
products = [("Laptop", 1200), ("Mouse", 25), ("Monitor", 350)]
by_price_desc = sorted(products, key=lambda p: p[1], reverse=True)
print(by_price_desc)

# 4. Closure Password Checker
def make_min_length_validator(min_len: int):
    def validate(password: str) -> bool:
        return len(password) >= min_len
    return validate

is_valid_8 = make_min_length_validator(8)
print(is_valid_8("secret"), is_valid_8("supersecret"))  # False True

# 5. Recursive Sum of Nested Lists
def deep_sum(items: list) -> int:
    total = 0
    for item in items:
        if isinstance(item, list):
            total += deep_sum(item)
        else:
            total += item
    return total

assert deep_sum([1, [2, [3, 4]], 5]) == 15
```

</details>

---

## 10. Mastery Checkpoint

Before moving on to Chapter 11, verify you can answer "Yes" to every question below:

- [ ] Can I explain the difference between **parameters** and **arguments**, and why a function without `return` returns `None`?
- [ ] Do I know why `def f(x=[]):` is a bug and how to fix it with `None`?
- [ ] Can I use positional, keyword, default, `*args`, `**kwargs`, positional-only (`/`), and keyword-only (`*`) parameters?
- [ ] Can I unpack lists/dicts into a function call using `*` and `**`?
- [ ] Can I explain **pure functions vs. side effects** and trace variable lookup using the **LEGB** rule (`global`, `nonlocal`)?
- [ ] Can I pass functions as arguments to `sorted(key=...)`, `map`, and `filter`, and write concise `lambda` expressions while knowing their limits?
- [ ] Can I write PEP 257 docstrings, add basic type annotations, and explain how **closures**, **decorators**, and **recursion** (including `sys.getrecursionlimit`) work?

---

> **Next:** [Chapter 11: Error Handling →](./ch11-error-handling.md)
