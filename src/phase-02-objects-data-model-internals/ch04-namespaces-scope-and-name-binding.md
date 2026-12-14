# Chapter 4: Namespaces, Scope and Name Binding

> **Navigation:** [← Chapter 3: The Python Data Model](./ch03-the-python-data-model.md) | [Phase 2 Home](./README.md) | [Chapter 5: Python Memory Management →](./ch05-python-memory-management.md)

---

## 1. Introduction

Imagine two different people named **"Alex"**—one is your coworker at the office, and the other is your cousin at home. When you're at the office and say *"Ask Alex"*, everyone knows you mean your coworker. When you're at a family dinner and say *"Ask Alex"*, everyone knows you mean your cousin. Same name, different **context**.

In Python, that context is governed by **namespaces** and **scope**. Every time Python sees a name like `count`, `len`, or `User`, it has to answer one question: *"Which object does this name point to right here, right now?"*

Understanding namespaces, the **LEGB** lookup rule, compile-time scope analysis, late binding in closures, and modern Python 3.13/3.14 features like **PEP 649 & PEP 749** deferred annotations will eliminate some of Python's most notorious "gotchas" (`UnboundLocalError`, loop-lambda bugs, and circular type-hint imports).

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **Variables as Name Bindings** ([Phase 1, Chapter 1](../phase-01-programming-fundamentals/ch01-variables-names-and-assignment.md)) — names are labels attached to objects, not boxes.
- **Functions & Closures** ([Phase 1, Chapter 10](../phase-01-programming-fundamentals/ch10-functions.md)) — nested functions and `lambda`.
- **The Python Data Model & Bound Methods** ([Chapter 3](./ch03-the-python-data-model.md)) — how functions act as descriptors to bind `self`.

---

## 3. Simple Point-by-Point Explanations

### 3.1 What Is a Namespace?

**Everyday Analogy:** A **namespace** is like a phone's Contacts app—a lookup table mapping human-readable names (`"Mom"`, `"Alice"`) to actual destinations (phone numbers / objects in memory). You can have a `"Work"` folder and a `"Family"` folder, and `"Alex"` can appear in both without colliding.

**Technical Definition:** A **namespace** is a mapping from **names (strings)** to **objects**. In Python, most namespaces (such as module globals, class bodies, and instance attributes) are implemented as dictionaries (`dict`), while function local namespaces use a faster fixed-size array under the hood.

---

### 3.2 Built-in, Global, Enclosing, and Local Namespaces

**Everyday Analogy:** Think of **nested rooms** inside a house:
1. **Local (Your Desk):** Scratchpad notes inside the current function call. Created when the function starts, thrown away when it returns.
2. **Enclosing (The Outer Office):** Variables from any outer `def` function wrapping an inner `def` function.
3. **Global (The Whole Building):** Top-level names defined in the current `.py` module.
4. **Built-in (City Utilities):** Names Python always provides everywhere (`len`, `print`, `int`, `Exception`, `True`).

**Technical Definition:** Python organizes scopes into four concentric layers:
- **Local (`L`):** Names assigned inside the current function (parameters and local variables).
- **Enclosing (`E`):** Names in the local scopes of any enclosing functions (from innermost to outermost).
- **Global (`G`):** Top-level names of the current module (`__main__` or imported module).
- **Built-in (`B`):** The `builtins` module namespace, loaded automatically when Python starts.

---

### 3.3 The LEGB Rule

**Everyday Analogy:** Looking for a pair of scissors:
1. Check your **desk** (**L**ocal).
2. If not there, check the **shared outer office** (**E**nclosing).
3. If not there, check the **building supply closet** (**G**lobal).
4. If not there, check the **city hardware store** (**B**uilt-in).
5. Still not found? Raise `NameError`!

**Technical Definition:** When Python **reads** (references) a bare name `x`, it searches scopes strictly in the order **L → E → G → B**, stopping at the *first* match. (If you define a variable named `list = [1, 2]` locally, it *shadows* the built-in `list` because `L` is checked before `B`!)

```python
x = "global"

def outer():
    x = "enclosing"
    def inner():
        x = "local"
        print(x)       # Finds "local" in L
        print(len(x))  # Finds len in B (after checking L, E, G)
    inner()

outer()  # local \n 5
```

---

### 3.4 `global` and `nonlocal`

**Everyday Analogy:** Normally, writing `score = 10` inside a room creates a **new sticky note on your own desk** rather than erasing the whiteboard in the hallway. `global` and `nonlocal` are permission slips saying: *"Don't make a local sticky note—when I assign to this name, overwrite the one in the Global/Enclosing room!"*

**Technical Definition:**
- **`global name`:** Tells the compiler that `name` refers to the module-level global namespace, even when assigned inside a function.
- **`nonlocal name`:** Tells the compiler that `name` refers to the nearest **enclosing function's** scope (cannot jump to module globals).
- **Crucial Distinction:** You **only** need `global` or `nonlocal` to **rebind** (`=`, `+=`) a name! Reading a variable or mutating a mutable object in place (e.g., `items.append(1)`) works without `global`/`nonlocal`.

```python
total = 0

def make_counter():
    count = 0
    def inc():
        nonlocal count  # Rebinds `count` in make_counter
        global total    # Rebinds `total` at module level
        count += 1
        total += 1
        return count
    return inc

c = make_counter()
print(c(), c(), total)  # 1 2 2
```

---

### 3.5 Names Are Bound at Runtime, Scopes Are Decided at Compile Time

**Everyday Analogy:** Before a play begins, the stage manager reads the entire script and assigns every actor to a dressing room (**compile time**). Even if a line on page 10 isn't spoken until the end of Act 2 (or is inside an `if False:` block that never runs!), the stage manager *already* decided which room that name belongs to before the curtain rises (**runtime**).

**Technical Definition:**
- **Compile time:** When Python compiles a function `def`, it scans the entire function body for **binding statements** (`=`, `+=`, `for x in ...`, `def`, `class`, `import`, `with ... as x`, `except ... as x`, `:=`). Any name bound anywhere in the function (and not declared `global`/`nonlocal`) is permanently marked as **local** in that function's symbol table.
- **Runtime:** Actually attaching the name to a value (`x = 42`) happens only when that line executes.

```python
x = "global"

def demo():
    if False:
        x = "never runs"  # Compiler STILL sees `x = ...` and marks x as LOCAL!
    # print(x)            # UnboundLocalError! Does NOT fall back to global!
```

---

### 3.6 Class Body Scope and Its Quirks

**Everyday Analogy:** A `class` body is like a **pop-up workshop** used to build a blueprint. Once the class is built, the workshop is packed up—methods inside the class do **not** treat the class body as an enclosing room! Instead, methods look straight past the class body to the module or enclosing function around it.

**Technical Definition:**
- A `class` block executes in its own temporary namespace (which becomes `ClassName.__dict__`), **not** an enclosing (`E`) scope for methods or nested scopes inside it!
- Inside a method, you must access class attributes via `self.attr` or `ClassName.attr`, *not* as bare names.
- Even comprehensions inside a class body only see the class namespace for their **outermost iterable** (`[x for x in cls_var]`), not inside the comprehension expression itself!

```python
x = "module global"

class Widget:
    x = "class attribute"

    def show(self):
        return x  # Skips Widget's body! Finds "module global" in G!

    # Quirk: Comprehension body also skips Widget's body in Python 3:
    # vals = [x + i for i in range(3)]  # Uses module global `x`, NOT Widget.x!

print(Widget().show())  # module global
```

---

### 3.7 Comprehension Scope

**Everyday Analogy:** A list comprehension `[x * 2 for x in nums]` is like a **self-contained mini-kitchen**: the loop variable `x` stays inside the mini-kitchen and never spills out onto your main counter.

**Technical Definition:**
- In Python 3, list, set, and dict comprehensions and generator expressions have their **own isolated scope**—their loop variable (`x`) does **not** leak into the surrounding function or module.
- **Walrus operator (`:=`) exception:** A name bound with `:=` inside a comprehension *does* bind in the enclosing scope (not the comprehension's own scope).

> **Deep Dive (Optional / Skim for Now):**
> In Python 3.12+ (**PEP 709**), list, set, and dict comprehensions are **inlined** into the enclosing function's bytecode instead of creating a hidden helper function object on every call—making comprehensions up to 2x faster while preserving the exact same isolated variable scope! Generator expressions still create a generator frame because they execute lazily.

---

### 3.8 `locals()`, `globals()`, and `vars()`

**Everyday Analogy:**
- **`globals()`** is the **live master ledger** of the current module—editing it directly changes global variables.
- **`locals()`** inside a function is a **photocopy** of your desk's variables—useful for inspecting or debugging, not for mutating local variables.
- **`vars(obj)`** opens `obj.__dict__` (or acts like `locals()` if called with no arguments).

**Technical Definition:**
- `globals()`: Always returns the live `dict` of the current module's global namespace.
- `locals()`:
  - At **module** (or class) level: `locals() is globals()` (returns the live namespace dict).
  - Inside a **function**: In Python 3.13+ (**PEP 667**), `locals()` consistently returns an **independent snapshot dictionary** of the current local variables—modifying the returned dict does *not* reliably mutate fast locals (prior to 3.13, behavior was inconsistent and undefined).
- `vars()` with no args equals `locals()`; `vars(obj)` returns `obj.__dict__`.

---

### 3.9 Fast Locals and Why Local Lookups Are Quicker

**Everyday Analogy:** Finding a global variable is like searching a **filing cabinet by name** (hashing `"count"` and looking it up in a `dict`). Finding a local variable is like grabbing item **`#2` from a numbered tray**—instantaneous!

**Technical Definition:** Because local variable names are fixed at compile time, CPython stores the tuple of variable *names* (`co_varnames`) on the code object (`PyCodeObject`), while the actual variable *values* live in a fixed-size C array (`localsplus`) on the execution frame (`_PyInterpreterFrame`). CPython accesses them by integer index using **`LOAD_FAST`** / **`STORE_FAST`** bytecode instructions (the compact low-level steps Python compiles your code into, covered in [Chapter 6](./ch06-python-execution-internals.md))—avoiding dictionary hashing altogether (`LOAD_GLOBAL` / `LOAD_NAME`). That's why local variables (and caching a global/method into a local in hot loops) are noticeably faster!

---

### 3.10 `UnboundLocalError`

**Everyday Analogy:** You tell the stage manager *"I own a variable called `count` in my room"* (by writing `count += 1`), then on line 1 you try to read `count` before you've put anything in it!

**Technical Definition:** `UnboundLocalError` (a subclass of `NameError`) occurs when:
1. A name is marked **local** at compile time (because it is assigned anywhere in the function).
2. At runtime, code tries to **read** that name *before* its local assignment has executed.

```python
count = 10

def add_one():
    # Compiler sees `count = count + 1`, so `count` is LOCAL.
    # At runtime, reading `count` on the right-hand side fails!
    count += 1  # UnboundLocalError: cannot access local variable 'count'
```

**Fix:** Pass `count` as a parameter and return the new value, or use `nonlocal`/`global` if mutation of the outer binding is truly intended.

---

### 3.11 Late Binding in Closures (Loops and Lambdas)

**Everyday Analogy:** Imagine writing 5 sealed envelopes in a loop, each saying: *"Look at the whiteboard labeled `i` when you open this."* After the loop finishes, the whiteboard says `4`. When you open *any* of the 5 envelopes later, they all read `4`!

**Technical Definition:** Python closures capture **variables (cells, covered in [Chapter 7](./ch07-closures-decorators-and-function-objects.md))**, *not* their values at creation time. The value of `i` is looked up **when the inner function is called** (late binding), not when it is defined.

```python
# BUGGY: All 4 lambdas share the SAME variable `i` (which ends at 3)
funcs = [lambda: i for i in range(4)]
print([f() for f in funcs])  # [3, 3, 3, 3]

# FIX 1: Capture the current value via a default argument (evaluated at `def`/`lambda` time!)
funcs_fixed = [lambda i=i: i for i in range(4)]
print([f() for f in funcs_fixed])  # [0, 1, 2, 3]

# FIX 2: Use functools.partial
from functools import partial
funcs_partial = [partial(lambda x: x, i) for i in range(4)]
print([f() for f in funcs_partial])  # [0, 1, 2, 3]
```

---

### 3.12 `import` as Name Binding

**Everyday Analogy:** Importing a module doesn't copy-paste its code into your file—it simply **adds a new contact** to your current namespace pointing to that module object (or a specific object inside it).

**Technical Definition:**
- `import math` binds the name `math` in the current scope to the `math` module object.
- `from math import sqrt as s` binds the name `s` in the current scope to `math.sqrt`.
- Because `import` is just name binding, `from mod import val` copies the *reference* at import time: if `mod.val` is later rebound inside `mod`, your local `val` still points to the old object!

---

### 3.13 Module Namespaces, `__name__`, and `__main__`

**Everyday Analogy:** Every `.py` file is its own **island** with its own global namespace (`__dict__`). When you run `python app.py` directly, Python gives that file the special VIP badge `"__main__"`. When another file imports it, its badge is just its module name (`"app"`).

**Technical Definition:**
- Every module has a built-in `__name__` attribute in its namespace.
- If executed directly (`python script.py` or `python -m pkg.script`), `__name__ == "__main__"`.
- If imported (`import script`), `__name__ == "script"` (or `"pkg.script"`).
- Always guard executable script logic with `if __name__ == "__main__":` so importing the module in tests or other files doesn't trigger side effects.

---

### 3.14 Explicit `self` and How Bound Methods Carry It

**Everyday Analogy:** Unlike languages where `this` is a magical invisible keyword, Python puts `self` right in the function's parameter list so there is no mystery about which scope `self` comes from—it's just a normal **local parameter**!

**Technical Definition:** As we saw in Chapter 3, `obj.method(x)` triggers the function descriptor `method.__get__(obj, type(obj))`, returning a **bound method** that stores `__self__ = obj` and `__func__ = method`. When called, it prepends `self` as the first positional argument, so `self` lives in the method's **Local (`L`)** namespace.

---

### 3.15 `functools.partial` and Method Binding

**Everyday Analogy:** `functools.partial` is like a **preset button on a coffee machine**—it pre-fills some arguments of a function and gives you a new callable.

**Technical Definition:**
- `partial(func, *args, **keywords)` freezes positional/keyword arguments into a new callable object.
- **Gotcha inside classes:** `partial` does **not** implement `__get__` (it is *not* a descriptor!), so if you put `greet_loud = partial(greet, loud=True)` directly in a class body, `obj.greet_loud()` will **not** receive `self`! Use **`functools.partialmethod`** for class methods instead.

```python
from functools import partial, partialmethod

def power(base: int, exp: int) -> int:
    return base ** exp

square = partial(power, exp=2)
print(square(5))  # 25

class Greeter:
    def greet(self, name: str, excited: bool = False) -> str:
        return f"Hello {name}{'!' if excited else '.'}"

    greet_excited = partialmethod(greet, excited=True)  # Binds `self` properly!

print(Greeter().greet_excited("Ada"))  # Hello Ada!
```

---

### 3.16 `del` Semantics

**Everyday Analogy:** `del x` is **erasing a label from your notebook**, *not* smashing the object in the warehouse. The object is only destroyed if that was the very last label pointing to it!

**Technical Definition:**
- `del x` unbinds the name `x` from the current namespace (after `del x`, reading `x` raises `NameError` or `UnboundLocalError`).
- `del obj.attr` calls `obj.__delattr__("attr")`.
- `del seq[i]` calls `seq.__delitem__(i)`.
- `del` also counts as a **binding/local-scoping operation** at compile time: putting `del x` inside a function marks `x` as local!

---

### 3.17 Deferred Evaluation of Annotations (PEP 649 and PEP 749)

**Everyday Analogy:** Imagine a recipe book that lists `"Garnish: SpecialSauce"` before explaining how to make `SpecialSauce` on page 50.
- **Old Python (eager):** Tried to cook `SpecialSauce` on page 1 → crashed with `NameError`!
- **`from __future__ import annotations` (PEP 563):** Turned every annotation into a plain text string `"SpecialSauce"`—which avoided the crash, but broke tools (like Pydantic/FastAPI) that needed the actual Python type object at runtime.
- **Modern Python 3.14 (PEP 649 & PEP 749):** Writes a tiny **lazy recipe card (`__annotate__`)** that doesn't run until someone actually asks for the annotations—when `SpecialSauce` is already defined!

**Technical Definition:**
- **PEP 649 (Deferred Evaluation of Annotations, default in Python 3.14):** Instead of evaluating type annotations eagerly when a `def`, `class`, or module executes, the compiler stores them in a compiler-generated `__annotate__(format)` function. Annotations are evaluated **lazily** the first time `obj.__annotations__` is accessed—solving forward-reference `NameError`s naturally while keeping real Python objects (not strings!).
- **PEP 749 (Implementing PEP 649):** Introduces the standard-library **`annotationlib`** module with `annotationlib.get_annotations(obj, format=...)` to inspect deferred annotations safely.

> **Deep Dive (Optional / Skim for Now):**
> In Python 3.10–3.13, `from __future__ import annotations` (PEP 563) was widely used as a workaround, turning annotations into strings at compile time. Starting in Python 3.14, PEP 649 + PEP 749 is the official replacement: `from __future__ import annotations` is superseded by (and scheduled for eventual deprecation in favor of, though warnings are deferred in 3.14) deferred `__annotate__` functions, and `inspect.get_annotations()` / `typing.get_type_hints()` build directly on `annotationlib`.
> `annotationlib.get_annotations(obj, format=...)` supports three formats:
> - `Format.VALUE` (evaluates to real Python objects, default)
> - `Format.FORWARDREF` (returns `ForwardRef` placeholders for still-undefined names instead of crashing)
> - `Format.SOURCE` (returns source-code strings, useful for docs/linters)

---

## 4. Visual Diagrams

### The LEGB Scope Chain

```mermaid
flowchart BT
    B["4. Built-in (B)\nlen, print, int, Exception"]
    G["3. Global (G)\nModule-level names and imports"]
    E["2. Enclosing (E)\nOuter function scopes (closures)"]
    L["1. Local (L)\nCurrent function params & locals"]

    L -- "Not found ->" --> E
    E -- "Not found ->" --> G
    G -- "Not found ->" --> B
    B -- "Not found ->" --> Err["Raise NameError"]
```

---

## 5. Step-by-Step Code Examples

### Example 1: Fixing Late Binding in a Menu of Callbacks

```python
from functools import partial

def build_multipliers_buggy():
    return [lambda x: x * i for i in range(1, 4)]

def build_multipliers_fixed():
    # Default argument `i=i` binds the current integer at each iteration
    return [lambda x, i=i: x * i for i in range(1, 4)]

print([fn(10) for fn in build_multipliers_buggy()])  # [30, 30, 30] (all use i=3!)
print([fn(10) for fn in build_multipliers_fixed()])  # [10, 20, 30]
```

### Example 2: Inspecting Annotations Safely with `annotationlib` (Python 3.14+)

```python
# In Python 3.14+ (PEP 649 / PEP 749), forward references work without quotes!
class Node:
    def __init__(self, value: int, next_node: Node | None = None):
        self.value = value
        self.next_node = next_node

# On Python 3.14+:
# import annotationlib
# print(annotationlib.get_annotations(Node.__init__, format=annotationlib.Format.VALUE))
```

---

## 6. Common Beginner Mistakes

1. **`UnboundLocalError` when incrementing a global/enclosing variable:**
   - *Mistake:* Writing `x += 1` inside a function without `nonlocal`/`global`.
   - *Fix:* Pass `x` as an argument and `return x + 1`, or declare `nonlocal x` / `global x`.
2. **Expecting `locals()` inside a function to modify local variables:**
   - *Mistake:* `locals()["x"] = 99` inside a `def` and expecting `x` to become `99`.
   - *Fix:* Never mutate `locals()` to change variables; assign `x = 99` directly or use a `dict`.
3. **Late-binding closure bug in `for` loops:**
   - *Mistake:* Creating callbacks or `lambda`s inside a loop that reference the loop variable `i`.
   - *Fix:* Bind the loop value with `i=i` or `functools.partial`.
4. **Using `functools.partial` as a class method:**
   - *Mistake:* Putting `fast_save = partial(save, fast=True)` in a class body and getting `TypeError: missing 1 required positional argument: 'self'`.
   - *Fix:* Use `functools.partialmethod(save, fast=True)`.
5. **Shadowing built-ins with local names:**
   - *Mistake:* Naming a variable `list = [1, 2]` or `id = 5` and later getting `TypeError: 'list' object is not callable`.
   - *Fix:* Use descriptive names like `items` or `user_id`.

---

## 7. Real-World Usage

- **FastAPI / Pydantic / Type-Driven Frameworks:** Rely heavily on `annotationlib` / `get_type_hints()` (PEP 649/749) to resolve forward references and validate request schemas at runtime without forcing users to wrap every type in quotes.
- **Event Handlers & UI/Async Callbacks:** Avoiding late-binding closure bugs is essential when registering callbacks in loops (e.g., `asyncio` tasks, GUI buttons, or route handlers).
- **Performance Optimization:** Hot inner loops in data processing often bind frequently called globals/methods to local names (`append = results.append`) to turn slow `LOAD_GLOBAL`/attribute lookups into `LOAD_FAST`.

---

## 8. Quick Cheat Sheet

| Concept | Rule / Tool | Key Takeaway |
| :--- | :--- | :--- |
| Lookup order | **L → E → G → B** | Local, Enclosing, Global, Built-in |
| Scope decision | Compile time | Any assignment (`=`, `+=`, `del`) marks a name local |
| Rebinding outer | `nonlocal` / `global` | Needed only to rebind (`=`), not to read or mutate |
| Class body scope | Temporary namespace | **Not** an enclosing (`E`) scope for methods |
| Comprehensions | Isolated scope | Loop vars don't leak (inlined in 3.12+ via PEP 709) |
| Fast locals | `LOAD_FAST` | Array index lookup—faster than dict-based globals |
| Late binding | `lambda i=i: ...` | Closures capture variables, not values |
| Partial methods | `partialmethod` | Use `partialmethod` in classes; `partial` lacks `__get__` |
| `del x` | Unbinds name `x` | Removes label from namespace, not object directly |
| PEP 649 / 749 | `__annotate__` / `annotationlib` | Deferred annotation evaluation (default in Python 3.14) |

---

## 9. Practice Exercises

1. **Predict the Output (LEGB & Compile-Time Scoping):**
   Without running it first, predict what happens when `test()` is called:
   ```python
   x = 10
   def test():
       print(x)
       x = 20
   ```
   Then run it and fix it using a parameter or `global`.
2. **Fix the Loop-Lambda Trap:**
   Create a list of 5 functions `adders` where `adders[k](10)` returns `10 + k` for `k` in `0..4`.
3. **Class Body Scope Quiz:**
   Write a class `Counter` with `step = 2` in the class body and a method `next_val(self, n)` that returns `n + step`—demonstrate why bare `step` fails (or hits a global) and fix it using `self.step` or `Counter.step`.
4. **Using `partialmethod`:**
   Create a `Logger` class with `log(self, level: str, message: str)` and add `info` and `error` shortcut methods using `functools.partialmethod`.

<details>
<summary><strong>Click to reveal sample solutions</strong></summary>

```python
# 1. UnboundLocalError because `x = 20` marks x as local at compile time.
x = 10
def test_fixed():
    global x
    print(x)
    x = 20

# 2. Loop-Lambda Fix
adders = [lambda n, k=k: n + k for k in range(5)]
assert [fn(10) for fn in adders] == [10, 11, 12, 13, 14]

# 3. Class Body Scope
class Counter:
    step = 2
    def next_val(self, n: int) -> int:
        return n + self.step  # Must qualify with self.step or Counter.step!

assert Counter().next_val(5) == 7

# 4. partialmethod
from functools import partialmethod

class Logger:
    def log(self, level: str, message: str) -> str:
        return f"[{level}] {message}"

    info = partialmethod(log, "INFO")
    error = partialmethod(log, "ERROR")

logger = Logger()
assert logger.info("Started") == "[INFO] Started"
assert logger.error("Crashed") == "[ERROR] Crashed"
```

</details>

---

## 10. Mastery Checkpoint

Before moving on to Chapter 5, verify you can answer "Yes" to every question below:

- [ ] Can I trace any variable lookup using **LEGB** and explain when `global` vs `nonlocal` is required?
- [ ] Can I explain why scopes are decided at **compile time** while names are bound at **runtime**, and how that causes `UnboundLocalError`?
- [ ] Can I explain why class bodies are **not** enclosing scopes for methods, and why comprehensions have isolated scopes (including PEP 709)?
- [ ] Do I know why **fast locals** (`LOAD_FAST`) are faster than globals, what `locals()`, `globals()`, and `vars()` return (including PEP 667), and what `del` actually does?
- [ ] Can I spot and fix **late binding** in closures, use `partial` vs `partialmethod`, and explain **PEP 649 & PEP 749** deferred annotations?

---

> **Next:** [Chapter 5: Python Memory Management →](./ch05-python-memory-management.md)
