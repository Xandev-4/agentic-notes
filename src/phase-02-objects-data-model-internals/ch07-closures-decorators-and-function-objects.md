# Chapter 7: Closures, Decorators, and Function Objects

> **Navigation:** [← Chapter 6: Python Execution Internals](./ch06-python-execution-internals.md) | [Phase 2 Home](./README.md) | [Phase 2 Capstone →](./capstone-project.md)

---

## 1. Introduction

In Phase 1, you learned how to write functions with `def`, pass arguments, and return values. Now it is time to lift the hood and see what a Python function *actually is*.

In Python, a function is not just a block of code sitting in a file—it is a **first-class object** living in memory, just like an integer, a string, or a list. Because a function is an object:
- You can inspect its attributes (`__name__`, `__doc__`, `__code__`, `__closure__`).
- You can store it in a variable, put it in a list or dictionary, pass it into another function, or return it from a function.
- A function can even carry a hidden **backpack of variables** from the scope where it was born (a **closure**), or **gift-wrap** another function to add logging, timing, caching, or authentication without touching the original code (a **decorator**).

These two ideas—**closures** and **decorators**—along with standard-library power tools in `functools` (`wraps`, `cache`, `lru_cache`, `cached_property`, `partial`, `singledispatch`), are among the most widely used patterns in real-world Python backends, web frameworks (FastAPI, Flask, Django), and AI/agentic libraries.

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **Functions and arguments** (Phase 1, Chapter 10) — `def`, `return`, `*args`, `**kwargs`, default argument values, and `lambda`.
- **The Python Data Model** ([Chapter 3](./ch03-the-python-data-model.md)) — dunder methods (`__call__`, `__get__`), bound methods, and descriptors.
- **Namespaces, Scope, and the LEGB Rule** ([Chapter 4](./ch04-namespaces-scope-and-name-binding.md)) — Local, Enclosing, Global, Built-in scopes, `global`, and name binding.
- **Memory Management & Execution Internals** ([Chapter 5](./ch05-python-memory-management.md) & [Chapter 6](./ch06-python-execution-internals.md)) — reference counting, code objects, frames, and `dis`.

---

## 3. Simple Point-by-Point Explanations

### 3.1 Function Objects (`__name__`, `__doc__`, `__defaults__`, `__code__`, `__closure__`, `__wrapped__`)

**Everyday Analogy:** Think of a function like a **labeled, self-contained kitchen appliance** (say, a blender). On the outside, it has a nameplate (`__name__`), an instruction manual (`__doc__`), and factory preset dials (`__defaults__`). Inside, it has the motor and wiring blueprint (`__code__`) and, if it is a cordless model, a battery pack attached to it (`__closure__`). If someone gift-wrapped it, there is a tag saying what is inside the wrapping (`__wrapped__`).

**Technical Definition (Python 3.13 / 3.14):** Every `def` or `lambda` creates an instance of the built-in `function` class (`types.FunctionType`). Key dunder attributes on a function object include:

| Attribute | What It Holds | Example / Mutability |
| :--- | :--- | :--- |
| `__name__` | Short string name of the function (`"<lambda>"` for lambdas). | `greet.__name__` → `'greet'` (writable) |
| `__qualname__` | Qualified name showing enclosing classes/functions. | `'Outer.inner'` (writable) |
| `__doc__` | The docstring (first string literal in the body), or `None`. | `greet.__doc__` (writable) |
| `__defaults__` | Tuple of default values for positional/keyword parameters, or `None`. | `def f(a, b=10): ...` → `(10,)` (writable) |
| `__kwdefaults__` | Dict of default values for keyword-only parameters, or `None`. | `def f(*, k=1): ...` → `{'k': 1}` (writable) |
| `__code__` | The compiled `code` object (bytecode, constants, variable names). | `greet.__code__.co_varnames` |
| `__closure__` | Tuple of `cell` objects for captured enclosing variables, or `None`. | `(cell_obj,)` or `None` (read-only) |
| `__wrapped__` | Reference to the original function (set by `@functools.wraps`). | `decorated_fn.__wrapped__` |

```python
def greet(name: str, greeting: str = "Hello") -> str:
    """Return a friendly greeting."""
    return f"{greeting}, {name}!"

print(greet.__name__)        # 'greet'
print(greet.__doc__)         # 'Return a friendly greeting.'
print(greet.__defaults__)    # ('Hello',)
print(greet.__code__.co_varnames)  # ('name', 'greeting')
print(greet.__closure__)     # None (not a closure)
```

---

### 3.2 How Closures Work Internally (`cell` Objects)

**Everyday Analogy:** Imagine a hiker packing a **backpack** before leaving base camp. Even after base camp is torn down and packed away, the hiker still has the water bottle and snacks inside their backpack. A **closure** is an inner function that packs variables from its enclosing function into a backpack (`__closure__`) so it can still use them long after the outer function has returned.

**Technical Definition:** A **closure** is a function object that remembers values from enclosing lexical scopes even when those scopes are no longer active on the call stack.

Normally, when a function finishes running, its local variables are destroyed. However, if Python's compiler notices that an inner function references a variable from an outer function, it does **not** store that variable as a plain local slot that dies on return. Instead:
1. Python wraps the shared variable in a tiny container called a **`cell` object** (`types.CellType`).
2. Both the outer function and the inner function point to the **same `cell` object**.
3. The inner function stores a tuple of these `cell` objects in its `__closure__` attribute.
4. Each cell holds the actual value in `cell.cell_contents`.

```python
def make_multiplier(factor):
    # 'factor' is stored in a cell object, shared with 'multiply'
    def multiply(number):
        return number * factor
    return multiply

times_3 = make_multiplier(3)
print(times_3(10))                         # 30
print(times_3.__closure__)                 # (<cell at 0x...: int object at 0x...>,)
print(times_3.__closure__[0].cell_contents)  # 3
```

Because `times_3` holds a reference to that `cell` in `times_3.__closure__`, the integer `3` stays alive even though `make_multiplier` already finished!

---

### 3.3 Free Variables and `nonlocal`

**Everyday Analogy:** Suppose two roommates share a **whiteboard** (`cell` object) on the fridge. Reading what is written on the whiteboard is easy—anyone can glance at it. But if you try to write a *new* note without saying you mean the shared whiteboard, Python assumes you are grabbing your own private sticky note instead! Saying `nonlocal` is like saying: *"I mean the shared whiteboard in the outer room, not a brand-new local sticky note."*

**Technical Definition:**
- A **free variable** is a variable used inside a function that is neither a local variable nor a parameter of that function, and instead comes from an enclosing scope (listed in `fn.__code__.co_freevars`).
- **Reading** a free variable works automatically.
- **Rebinding** (`=`, `+=`, `-=`) a name inside a function makes Python treat that name as **local** by default at compile time. If you try `count += 1` without declaring `nonlocal count`, Python raises `UnboundLocalError: cannot access local variable 'count' where it is not associated with a value`.
- **`nonlocal name`** tells the compiler: *"Do not create a local variable for `name`; bind and update the enclosing scope's `cell` object instead."* (Note: `nonlocal` only searches enclosing function scopes—never the module's global scope, which uses `global`.)

```python
def make_counter(start=0):
    count = start

    def increment(step=1):
        nonlocal count      # Rebinds the shared cell's contents
        count += step
        return count

    return increment

counter = make_counter(10)
print(counter())   # 11
print(counter(5))  # 16
```

---

### 3.4 Closure Lifetime and Memory

**Everyday Analogy:** If you put a bowling ball in your backpack and carry the backpack everywhere, you never put the bowling ball down. Even if you forgot it was in there, your shoulders still carry the weight.

**Technical Definition:**
- Any object referenced by a `cell` in `fn.__closure__` has its reference count kept above zero as long as `fn` itself is alive.
- If an outer function creates a **huge list or database buffer** (say, 500 MB) and an inner closure captures it—even if the closure only reads one tiny piece or shares a cell tuple with another variable—that 500 MB object **cannot be garbage-collected** until the closure function is deleted or overwritten.
- Furthermore, if two closures capture each other (or a closure captures an object that holds a reference back to the closure), they form a **reference cycle**, which requires the cyclic garbage collector (`gc`) rather than immediate refcounting cleanup.

**Rule of Thumb:** Only capture what the inner function truly needs (extract small values like `n = len(big_data)` before defining the inner function, or `del` large temporary objects when done).

---

### 3.5 Late Binding in Loops

**Everyday Analogy:** Imagine five kids are each promised: *"At the end of the day, look at the number written on the classroom chalkboard and shout it out."* During the day, the teacher writes `0`, erases it and writes `1`, `2`, `3`, and finally leaves `4` on the board. When the kids look at the board at the end of the day, **all five kids shout `4`**—because they looked at the board *when asked to shout* (late), not when the promise was made!

**Technical Definition:** Python closures use **late binding**: the value of a free variable is looked up in its `cell` object **when the inner function is called**, not when it is defined.

In a loop, the loop variable `i` is a **single variable** (one `cell` object) whose value changes on each iteration:

```python
# BUG: Late binding! All 5 functions share the same 'i' cell.
funcs = []
for i in range(5):
    funcs.append(lambda: i)

print([f() for f in funcs])  # [4, 4, 4, 4, 4]  <-- Surprise!
```

**Two Clean Fixes:**
1. **Default argument binding (eager evaluation):** Default arguments are evaluated once *at function definition time*.
   ```python
   funcs = [lambda i=i: i for i in range(5)]
   print([f() for f in funcs])  # [0, 1, 2, 3, 4]
   ```
2. **Factory function:** Call a helper function on each iteration so each call creates its own fresh enclosing scope and `cell`.
   ```python
   def make_fn(val):
       return lambda: val

   funcs = [make_fn(i) for i in range(5)]
   print([f() for f in funcs])  # [0, 1, 2, 3, 4]
   ```

---

### 3.6 The Decorator Pattern

**Everyday Analogy:** Think of **gift-wrapping a box**. You have a plain gift box (your original function). You put it inside a decorative box with a ribbon (the wrapper function). Anyone who opens the gift still gets the original present inside, but now there is an extra layer around it—maybe a greeting card before you open it, and confetti after. You didn't have to repaint or rebuild the original gift!

**Technical Definition:** A **decorator** is a callable that takes a function (or class) as an argument, wraps or enhances it, and returns a new callable (or modified object) to replace it.

The `@decorator` syntax is pure **syntactic sugar**:

```python
@my_decorator
def say_hi():
    print("Hi!")
```

is 100% identical to:

```python
def say_hi():
    print("Hi!")

say_hi = my_decorator(say_hi)
```

---

### 3.7 Writing Decorators and `functools.wraps`

**Everyday Analogy:** If you gift-wrap a blender, you should tape a **copy of the blender's label and manual** onto the outside of the wrapping paper—otherwise, anyone looking at the wrapped box only sees *"Plain Gift Box"* instead of *"Blender 3000"*.

**Technical Definition:** A standard function decorator defines an inner `wrapper(*args, **kwargs)` function that runs extra logic before and/or after calling `func(*args, **kwargs)`, and returns `wrapper`.

**The Metadata Problem:** Because `say_hi` now points to `wrapper`, `say_hi.__name__` becomes `'wrapper'` and `say_hi.__doc__` becomes `None`! Debugging tools, `help()`, FastAPI, and pytest rely on those attributes.

**The Fix (`@functools.wraps(func)`):** Applying `@functools.wraps(func)` to `wrapper` calls `functools.update_wrapper`, which:
1. Copies `__module__`, `__name__`, `__qualname__`, `__doc__`, `__annotations__`, and `__type_params__` from `func` to `wrapper`.
2. Updates `wrapper.__dict__` with `func.__dict__`.
3. Sets `wrapper.__wrapped__ = func` so tools (like `inspect.signature()`) can still reach the original function.

```python
import functools

def log_calls(func):
    @functools.wraps(func)
    def wrapper(*args, **kwargs):
        print(f"Calling {func.__name__} with args={args}, kwargs={kwargs}")
        result = func(*args, **kwargs)
        print(f"{func.__name__} returned {result!r}")
        return result
    return wrapper

@log_calls
def add(a, b):
    """Add two numbers."""
    return a + b

print(add.__name__)            # 'add'
print(add.__doc__)             # 'Add two numbers.'
print(add.__wrapped__(2, 3))   # 5 (calls the unwrapped original!)
```

---

### 3.8 Decorators with Arguments

**Everyday Analogy:** If `@log_calls` is a gift-wrapping machine, `@repeat(times=3)` is a **factory that builds a custom gift-wrapping machine** configured to wrap things 3 times.

**Technical Definition:** Because `@expr` evaluates `expr` and immediately passes the decorated function into the result, a decorator that accepts arguments needs **three nested levels**:
1. **Decorator factory** (`repeat(times=3)`): receives the configuration arguments and returns the actual decorator.
2. **Decorator** (`decorator(func)`): receives the target function and returns `wrapper`.
3. **Wrapper** (`wrapper(*args, **kwargs)`): runs when the decorated function is called.

```python
import functools

def repeat(times):
    def decorator(func):
        @functools.wraps(func)
        def wrapper(*args, **kwargs):
            result = None
            for _ in range(times):
                result = func(*args, **kwargs)
            return result
        return wrapper
    return decorator

@repeat(times=3)
def ping():
    print("pong!")

ping()  # prints "pong!" 3 times
```

---

### 3.9 Class-Based Decorators

**Everyday Analogy:** Instead of a wrapping function with a backpack (`closure`), you can use a **customizable robot** (a class instance) whose `__init__` stores the wrapped function and any state (like call counts), and whose `__call__` runs whenever someone invokes it.

**Technical Definition:** Any object whose class implements `__call__` can act as a wrapper.
- **No-argument class decorator:** `__init__(self, func)` receives the decorated function (use `functools.update_wrapper(self, func)` to preserve metadata), and `__call__(self, *args, **kwargs)` runs on each call.
- **Parameterized class decorator:** `__init__(self, ...)` receives the decorator arguments, and `__call__(self, func)` returns a `wrapper` function.

```python
import functools

class CountCalls:
    def __init__(self, func):
        functools.update_wrapper(self, func)
        self.func = func
        self.calls = 0

    def __call__(self, *args, **kwargs):
        self.calls += 1
        print(f"Call #{self.calls} to {self.func.__name__}")
        return self.func(*args, **kwargs)

@CountCalls
def process():
    return "done"

process()          # Call #1 to process
process()          # Call #2 to process
print(process.calls)  # 2
```

> **Important Pitfall (Methods!):** If you apply `@CountCalls` to a *method* inside a class, `CountCalls` does **not** automatically implement `__get__` (unlike a plain `function` object, which is a descriptor—see [Chapter 3](./ch03-the-python-data-model.md)). As a result, `self` of the outer class won't be bound automatically unless you also implement `__get__(self, instance, owner)` returning `self` when `instance is None` (otherwise accessing the decorated method on the class raises `TypeError`) and `types.MethodType(self, instance)` otherwise.

---

### 3.10 Stacking Decorators and Evaluation Order

**Everyday Analogy:** Imagine putting on a **T-shirt**, then a **sweater**, then a **winter coat**.
- When you **get dressed** (definition time), you put on the inner layer first (T-shirt), then sweater, then coat.
- When someone **looks at you from the outside** (call time), they see the coat first, then the sweater, then the T-shirt.

**Technical Definition:** When multiple decorators are stacked:

```python
@outer_dec
@inner_dec
def target():
    ...
```

Python evaluates them **bottom-up** at definition time:

```python
target = outer_dec(inner_dec(target))
```

And when `target()` is called, execution enters **top-down** (outermost wrapper first, then inner wrapper, then `target`, then unwinds back out):

1. `outer_dec`'s wrapper starts.
2. `inner_dec`'s wrapper starts.
3. `target()` runs.
4. `inner_dec`'s wrapper finishes.
5. `outer_dec`'s wrapper finishes.

---

### 3.11 Decorating Methods and Classes

**Everyday Analogy:** Wrapping a tool inside a toolbox (a method) works just like wrapping a standalone tool, as long as you remember the first item handed in is the toolbox itself (`self` or `cls`). And decorating an entire class is like putting a **quality-inspection stamp or new feature** on the blueprint before any houses are built from it.

**Technical Definition:**
- **Decorating methods:** Use `*args, **kwargs` in your wrapper so `self` (or `cls` for `@classmethod`) is forwarded seamlessly as `args[0]`:
  ```python
  def trace_method(func):
      @functools.wraps(func)
      def wrapper(*args, **kwargs):
          print(f"Calling {func.__qualname__}")
          return func(*args, **kwargs)
      return wrapper
  ```
  (When stacking with `@classmethod` or `@staticmethod`, put `@classmethod` / `@staticmethod` **on top**—outermost—because they return descriptor objects, not plain callables!)
- **Decorating classes:** A class decorator takes a `cls` object, modifies it in place (e.g., adds methods, registers it in a plugin dict, or wraps its methods) or returns a new class, and returns `cls`. Built-in examples include `@dataclasses.dataclass` and `@functools.total_ordering`.

```python
def add_repr(cls):
    def __repr__(self):
        attrs = ", ".join(f"{k}={v!r}" for k, v in self.__dict__.items())
        return f"{cls.__name__}({attrs})"
    cls.__repr__ = __repr__
    return cls

@add_repr
class User:
    def __init__(self, name, role):
        self.name = name
        self.role = role

print(User("Alice", "admin"))  # User(name='Alice', role='admin')
```

---

### 3.12 Memoization: `functools.cache`, `lru_cache`, and `cached_property`

**Everyday Analogy:** If someone asks you *"What is 47 × 83?"*, you calculate `3901` once and write it on a sticky note. Next time they ask, you just read the sticky note instead of multiplying again. That is **memoization**.

**Technical Definition:**
- **`@functools.lru_cache(maxsize=128, typed=False)`:** Caches up to `maxsize` recent results in an internal dictionary + doubly-linked list (Least Recently Used eviction).
  - `maxsize=None` disables eviction (unbounded cache).
  - `typed=True` treats `3` (int) and `3.0` (float) as separate keys.
  - Exposes `.cache_info()` (hits, misses, maxsize, currsize) and `.cache_clear()`.
  - **Requirement:** All arguments must be **hashable** (no `list` or `dict` arguments).
- **`@functools.cache` (Python 3.9+):** Simple, faster alias for `@functools.lru_cache(maxsize=None)`—unbounded cache, ideal for pure recursive functions or small fixed inputs.
- **`@functools.cached_property`:** A **non-data descriptor** for class methods that takes only `self`. On first access (`obj.expensive`), it computes the value and stores it directly in `obj.__dict__['expensive']`. Every future access reads straight from `obj.__dict__` with zero function-call overhead! (To invalidate, `del obj.expensive`.)

```python
from functools import cache, lru_cache, cached_property

@cache
def fib(n: int) -> int:
    if n < 2:
        return n
    return fib(n - 1) + fib(n - 2)

@lru_cache(maxsize=256)
def fetch_config(env: str) -> dict:
    return {"env": env, "debug": env != "prod"}

class Report:
    def __init__(self, rows):
        self.rows = rows

    @cached_property
    def total(self):
        print("Computing total...")
        return sum(self.rows)
```

> **Note on `lru_cache` and `self`:** Avoid putting `@lru_cache` directly on instance methods! Because `self` is passed as the first argument, the cache holds a strong reference to `self`, keeping the instance alive forever until the cache fills or is cleared. Prefer `@cached_property` for zero-arg instance attributes or cache at the module level.

---

### 3.13 Currying and `functools.partial`

**Everyday Analogy:** Suppose you have a coffee machine with buttons for *(Size, Milk, Sugar)*. If you always drink *"Medium, Oat Milk"*, you can tape down those two choices and create a **one-button shortcut** that only asks for *(Sugar)*.

**Technical Definition:**
- **Currying** (named after mathematician Haskell Curry) transforms a function taking multiple arguments `f(a, b, c)` into a chain of single-argument functions `f(a)(b)(c)`.
- **Partial application (`functools.partial`)** is more practical in Python: it freezes *some* positional or keyword arguments of a function and returns a new callable expecting only the remaining arguments.
  - Exposes `.func`, `.args`, and `.keywords`.
  - For methods inside a class, use **`functools.partialmethod`** so `self` is still bound properly.

```python
from functools import partial

def power(base, exponent):
    return base ** exponent

square = partial(power, exponent=2)
cube = partial(power, exponent=3)

print(square(5))          # 25
print(cube(2))            # 8
print(square.func)        # <function power ...>
print(square.keywords)    # {'exponent': 2}
```

---

### 3.14 `functools.singledispatch`

**Everyday Analogy:** Imagine a **universal translator** at a conference. You hand it a document (`serialize(data)`), and depending on *what language* (type) the document is in—a `dict`, a `list`, a `datetime`, or an `int`—it automatically routes the document to the matching specialist translator.

**Technical Definition:** `@functools.singledispatch` turns a function into a **single-dispatch generic function**, choosing which implementation to run based on the **type of the first argument** (using the class's MRO—Method Resolution Order—if no exact match exists).
- Register specialized handlers with `@fn.register(SomeType)` or type annotations (`@fn.register` + `def _(arg: SomeType): ...`).
- For methods inside a class, use **`@functools.singledispatchmethod`** (dispatches on the first argument *after* `self`/`cls`).

```python
from functools import singledispatch
from datetime import date

@singledispatch
def to_text(value):
    return str(value)

@to_text.register
def _(value: list):
    return f"[{', '.join(to_text(x) for x in value)}]"

@to_text.register
def _(value: date):
    return value.isoformat()

print(to_text(42))                  # '42'
print(to_text([1, date(2026, 1, 1)]))  # '[1, 2026-01-01]'
```

> **Note:** In `def _(value: list):`, `_` is simply Python's convention for a throwaway function name (not special syntax)—you can name the registered function anything, because `@to_text.register` stores it by type, not by name.

---

### 3.15 Function Call Overhead

**Everyday Analogy:** Calling a helper function is like walking into another room to ask a colleague to add two numbers: even if the math takes 1 millisecond, walking there, handing over the sticky note, and walking back takes extra time.

**Technical Definition:** Every Python function call has fixed overhead:
1. Allocating/initializing an execution frame (`_PyInterpreterFrame`) with local variable slots.
2. Binding positional, default, and keyword arguments (especially expensive if `*args`/`**kwargs` unpacking is involved).
3. Pushing the frame onto the call stack and popping it on `return`.

In **Python 3.11+ (including 3.13 and 3.14)**, CPython dramatically reduced this cost by storing Python-to-Python frames in a contiguous C-free **interpreter frame stack** rather than allocating full heap `PyFrameObject`s on every call—making Python calls roughly 2× faster than Python 3.10. Still, inside a tight loop running 10 million times, calling a tiny function (`def add(a, b): return a + b`) is noticeably slower than writing `a + b` inline or using built-ins (`sum()`, list comprehensions, NumPy).

---

### 3.16 Tail Calls and Why CPython Does Not Eliminate Them

**Everyday Analogy:** Suppose you tell Assistant A: *"Go compute X, and at the very end, ask Assistant B to finish the job and hand the result straight back to the boss."* In some languages, Assistant A steps out of the room so Assistant B doesn't need an extra chair (**Tail Call Optimization / TCO**). Python keeps Assistant A's chair in the room so if anything goes wrong, the boss knows *who* called *whom*.

**Technical Definition:** A **tail call** is a function call that is the *very last action* of a function (e.g., `return helper(n - 1, acc * n)`). Languages like Scheme, Haskell, and Erlang perform **Tail Call Elimination (TCE / TCO)**—reusing the current stack frame instead of pushing a new one, allowing infinite recursion in `O(1)` stack space.

**Why CPython intentionally does NOT do Tail Call Optimization (Guido van Rossum's two classic reasons):**
1. **Debuggability and Tracebacks:** Eliminating stack frames erases intermediate calls from `traceback`. When an exception occurs 500 calls deep, Python developers rely on seeing the full call history to understand how execution got there.
2. **Dynamic Language Semantics:** In Python, a function name is looked up dynamically at call time—`return foo(x)` might not even call the same `foo` if `foo` is rebound, mocked in a test, or wrapped by a decorator! A function calling *itself* by name (`return f(n - 1)`) isn't guaranteed to be static recursion.

Because CPython does not eliminate tail calls, deep recursion hits `sys.getrecursionlimit()` (default `1000`) and raises `RecursionError`. For deep algorithms in Python, rewrite recursion as a **`while` / `for` loop**.

---

## 4. How It Works Under the Hood

### 4.1 Closure `cell` Objects in Memory

When you run:

```python
def make_adder(x):
    def add(y):
        return x + y
    return add

add_5 = make_adder(5)
```

Let's trace what CPython actually builds in memory:

```mermaid
flowchart LR
    subgraph Outer["make_adder(5) Frame (Finished & Freed)"]
        X_Slot["x slot"]
    end

    subgraph Heap["Heap Objects"]
        Cell["cell object (cell_contents)"]
        Int5["int object: 5"]
        FnObj["function object: add_5"]
        ClosureTuple["__closure__ tuple: (cell,)"]
        CodeObj["code object: add (co_freevars=('x',))"]
    end

    X_Slot --> Cell
    Cell --> Int5
    FnObj --> ClosureTuple
    FnObj --> CodeObj
    ClosureTuple --> Cell
```

> **Deep Dive (Optional / Skim for Now):**
> In Python 3.13/3.14 bytecode (`dis.dis(make_adder)`), you can literally see the `cell` machinery:
> - `MAKE_CELL 0 (x)` at the start of `make_adder` wraps parameter `x` in a `cell` object.
> - `BUILD_TUPLE 1` + `MAKE_FUNCTION` + `SET_FUNCTION_ATTRIBUTE 8 (closure)` attaches `(cell,)` to `add.__closure__`.
> - Inside `add`, `COPY_FREE_VARS 1` copies the closure cell into `add`'s frame, and `LOAD_DEREF 1 (x)` reads `cell.cell_contents`!
> - Meanwhile, `make_adder.__code__.co_cellvars` contains `('x',)` and `add.__code__.co_freevars` contains `('x',)`.

---

### 4.2 Decorator Wrapping and Stacking Order

Consider stacking two decorators:

```python
@dec_a
@dec_b
def greet():
    return "hi"
```

```mermaid
flowchart TD
    Orig["Original function: greet"] -->|"1. Passed to dec_b (bottom-up)"| WrapB["wrapper_b (holds greet in __closure__)"]
    WrapB -->|"2. Passed to dec_a (bottom-up)"| WrapA["wrapper_a (holds wrapper_b in __closure__)"]
    WrapA -->|"3. Bound to name 'greet'"| Call["Calling greet() enters top-down: wrapper_a -> wrapper_b -> original greet"]
```

Notice the two opposite directions:
- **Definition time (wrapping):** Bottom-up (`dec_b` wraps `greet`, then `dec_a` wraps the result).
- **Call time (execution):** Top-down (`wrapper_a` runs first, calls `wrapper_b`, which calls the original `greet`).

---

### 4.3 `cached_property` vs `lru_cache` in Python 3.13/3.14

> **Deep Dive (Optional / Skim for Now):**
> - **`lru_cache`** uses a C-implemented `_lru_cache_wrapper` with an internal `RLock` for thread safety, making cache hits very fast even across threads.
> - **`cached_property`** originally had a per-instance lock in Python 3.8–3.11, which caused subtle lock overhead and memory bloat. **Since Python 3.12 (including 3.13 and 3.14), `cached_property` no longer uses a lock**—it behaves like a pure non-data descriptor that writes directly to `instance.__dict__[self.attrname]`. If two threads access an uncached `cached_property` simultaneously, both may compute it and one will overwrite the other in `__dict__`.

---

## 5. Step-by-Step Code Examples

### Example 1: Building a Production-Ready Retry + Timing Decorator Toolkit

Let's combine `functools.wraps`, parameterized decorators, and stacking in a clean, realistic example:

```python
import functools
import time

def timer(func):
    """Measure and print execution time of a function."""
    @functools.wraps(func)
    def wrapper(*args, **kwargs):
        start = time.perf_counter()
        try:
            return func(*args, **kwargs)
        finally:
            elapsed = time.perf_counter() - start
            print(f"[timer] {func.__name__} took {elapsed:.4f}s")
    return wrapper

def retry(max_attempts=3, delay=0.1):
    """Retry a function if it raises an exception."""
    def decorator(func):
        @functools.wraps(func)
        def wrapper(*args, **kwargs):
            last_exc = None
            for attempt in range(1, max_attempts + 1):
                try:
                    return func(*args, **kwargs)
                except Exception as exc:
                    last_exc = exc
                    print(f"[retry] {func.__name__} attempt {attempt} failed: {exc}")
                    if attempt < max_attempts:
                        time.sleep(delay)
            raise last_exc
        return wrapper
    return decorator

@timer
@retry(max_attempts=3, delay=0.05)
def flaky_api_call(succeed_on_attempt: int, state={"calls": 0}):  # intentional mutable dict for demo state
    """Simulate a flaky network call."""
    state["calls"] += 1
    if state["calls"] < succeed_on_attempt:
        raise ConnectionError("Temporary glitch")
    return {"status": "ok", "attempts": state["calls"]}

result = flaky_api_call(2)
print("Result:", result)
print("Name preserved:", flaky_api_call.__name__)
```

**Output:**
```text
[retry] flaky_api_call attempt 1 failed: Temporary glitch
[timer] flaky_api_call took 0.0504s
Result: {'status': 'ok', 'attempts': 2}
Name preserved: flaky_api_call
```

Notice how `@timer` is on top, so it measures the **entire** retry sequence (including the 0.05s sleep), while `@retry` wraps the inner call!

---

### Example 2: Inspecting a Closure and `nonlocal` State

```python
def make_bank_account(initial_balance: float):
    balance = initial_balance

    def deposit(amount: float) -> float:
        nonlocal balance
        if amount <= 0:
            raise ValueError("Deposit must be positive")
        balance += amount
        return balance

    def get_balance() -> float:
        return balance

    return deposit, get_balance

deposit, get_balance = make_bank_account(100.0)
print(deposit(50.0))     # 150.0
print(get_balance())     # 150.0

# Both closures point to the EXACT same cell object!
print(deposit.__closure__[0] is get_balance.__closure__[0])  # True
print(get_balance.__closure__[0].cell_contents)              # 150.0
```

---

## 6. Common Beginner Mistakes

1. **Forgetting `@functools.wraps(func)`:**
   - *Symptom:* Every decorated function shows up as `wrapper` in stack traces, `help()`, and FastAPI/pytest introspection.
   - *Fix:* Always decorate your inner wrapper with `@functools.wraps(func)`.

2. **Forgetting to return the result of `func(*args, **kwargs)`:**
   - *Symptom:* Decorated functions suddenly return `None`.
   - *Fix:* Always capture `result = func(*args, **kwargs)` and `return result` (unless intentionally altering the return value).

3. **Late binding in loops (`for i in range(5): funcs.append(lambda: i)`):**
   - *Symptom:* Every function in `funcs` returns `4`.
   - *Fix:* Capture the current value with a default argument (`lambda i=i: i`) or a factory function.

4. **Rebinding a free variable without `nonlocal`:**
   - *Symptom:* `UnboundLocalError` when doing `count += 1` inside an inner function.
   - *Fix:* Add `nonlocal count` at the top of the inner function.

5. **Using `@lru_cache` with unhashable arguments (like `list` or `dict`):**
   - *Symptom:* `TypeError: unhashable type: 'list'`.
   - *Fix:* Pass a `tuple` or `frozenset` instead, or normalize inputs before calling the cached function.

6. **Confusing `@dec` and `@dec()` for parameterized decorators:**
   - *Symptom:* Writing `@repeat` instead of `@repeat(3)` passes the target function as `times`, causing a `TypeError` later when calling it.
   - *Fix:* Remember: `@repeat` calls `repeat(fn)`, whereas `@repeat(3)` calls `repeat(3)(fn)`.

---

## 7. Real-World Usage

- **Web Frameworks (FastAPI, Flask, Django):** `@app.get("/users")`, `@login_required`, `@require_POST` all use decorators to register routes and enforce auth before running view handlers.
- **Caching & Performance:** `@functools.cache` and `@lru_cache` speed up dynamic programming, config loading, and expensive pure computations; `@cached_property` is heavily used in Django ORM models and Pydantic/dataclass-style objects for lazy computed fields.
- **Callbacks & Event Handlers:** `functools.partial` is used everywhere in `asyncio` (`loop.call_soon(partial(handler, arg))`), GUI toolkits, and sorting keys (`sorted(items, key=partial(...))`).
- **Extensible Serialization / Formatting:** `@functools.singledispatch` powers clean, open-for-extension formatters (like `json` encoders or custom loggers) without huge `if isinstance(...) / elif isinstance(...)` chains.

---

## 8. Quick Cheat Sheet

| Concept | Key Syntax / Attribute | Remember This |
| :--- | :--- | :--- |
| **Function metadata** | `__name__`, `__doc__`, `__defaults__`, `__code__`, `__closure__`, `__wrapped__` | Functions are first-class objects on the heap. |
| **Closure** | `fn.__closure__[i].cell_contents` | Inner function + shared `cell` objects for free variables. |
| **Mutating outer var** | `nonlocal x` | Required to rebind an enclosing function's variable. |
| **Loop late-binding fix** | `lambda i=i: i` | Default args evaluate at definition time; closures evaluate at call time. |
| **Basic decorator** | `@functools.wraps(func)` | Preserves metadata and sets `__wrapped__`. |
| **Parameterized decorator** | 3 nested functions: `factory -> decorator -> wrapper` | `@dec(arg)` calls `dec(arg)` first, then passes `func`. |
| **Stacked decorators** | `@A` over `@B` on `def f` | Equivalent to `f = A(B(f))` (wrap bottom-up, run top-down). |
| **Memoization** | `@cache`, `@lru_cache(maxsize=128)`, `@cached_property` | Args must be hashable; avoid `@lru_cache` on `self` methods. |
| **Partial application** | `partial(fn, fixed_arg=1)` | Freezes arguments; use `partialmethod` inside classes. |
| **Type-based dispatch** | `@singledispatch` + `@fn.register` | Dispatches on the type of the first argument via MRO. |
| **Tail calls** | No TCO in CPython | Preserves tracebacks & dynamic lookup; use loops for deep iteration. |

---

## 9. Practice Exercises

1. **Inspect Function Internals:**
   Write a function `describe_fn(fn)` that prints a function's `__name__`, `__defaults__`, `__code__.co_varnames`, `__code__.co_freevars`, and—if `__closure__` is not `None`—the `cell_contents` of every cell. Test it on a regular function and on a closure.

2. **Fix the Late-Binding Bug:**
   Given:
   ```python
   multipliers = [lambda x: x * i for i in range(1, 5)]
   ```
   Currently `[m(10) for m in multipliers]` returns `[40, 40, 40, 40]`. Fix it in **two different ways** so it returns `[10, 20, 30, 40]`.

3. **Build a Rate-Limiting / Call-Counting Decorator:**
   Write a parameterized decorator `@limit_calls(max_calls)` that allows a function to be called at most `max_calls` times and raises `RuntimeError("Call limit exceeded")` afterward. Use `nonlocal` and `@functools.wraps`. Verify that `fn.__name__` and `fn.__wrapped__` are preserved.

4. **Stacked Decorators Trace:**
   Write two simple decorators `@tag("b")` and `@tag("i")` that wrap a string-returning function in `<b>...</b>` and `<i>...</i>`. Stack `@tag("b")` above `@tag("i")` on `def hello(): return "hello"`. Predict the output before running it!

5. **`singledispatch` Formatter:**
   Create a `@singledispatch` function `summarize(obj)` with a default handler returning `repr(obj)`, and specialized handlers for `dict` (returning `"dict with N keys"`), `list` (returning `"list of N items"`), and `int` (returning `"even int"` or `"odd int"`).

---

## 10. Mastery Checkpoint

Before moving on to the Phase 2 Capstone, make sure you can answer **yes** to every item:

- [ ] Can I explain what `__name__`, `__doc__`, `__defaults__`, `__code__`, `__closure__`, and `__wrapped__` store on a function object?
- [ ] Do I understand how `cell` objects allow closures to outlive their enclosing stack frame?
- [ ] Can I explain when `nonlocal` is required and why omitting it causes `UnboundLocalError`?
- [ ] Can I spot and fix the late-binding-in-loops bug?
- [ ] Can I write a decorator with `@functools.wraps`, a decorator with arguments, and a class-based decorator?
- [ ] Can I trace the definition-time and call-time order of stacked decorators?
- [ ] Do I know when to use `@cache`, `@lru_cache`, `@cached_property`, `partial`, and `@singledispatch`?
- [ ] Can I explain why CPython does not perform tail-call optimization?

---

> **Next:** Put everything from Phase 2 together in the [Phase 2 Capstone: OOP System & Internals Lab →](./capstone-project.md)
