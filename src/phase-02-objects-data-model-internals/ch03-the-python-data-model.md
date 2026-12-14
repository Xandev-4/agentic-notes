# Chapter 3: The Python Data Model

> **Navigation:** [← Chapter 2: OOP Principles in Python](./ch02-oop-principles-in-python.md) | [Phase 2 Home](./README.md) | [Chapter 4: Namespaces, Scope and Name Binding →](./ch04-namespaces-scope-and-name-binding.md)

---

## 1. Introduction

Have you ever wondered *why* `len("hello")`, `len([1, 2, 3])`, and `len({"a": 1})` all work with the exact same `len()` function—or how `a + b` knows how to add two numbers, concatenate two strings, or merge two custom `Vector` objects?

The secret is **The Python Data Model**—the master rulebook (or "API") that every object in Python follows.

Think of Python as a massive kitchen full of appliances. You don't need to know the internal wiring of a toaster, a blender, and a microwave to turn them on—they all plug into the **same standard wall outlet**. In Python, **special (dunder) methods** like `__len__`, `__add__`, `__getitem__`, and `__enter__` are those standard wall outlets. When your custom class implements them, Python's built-in functions, operators, loops, and `with` statements automatically know how to plug into your objects and work seamlessly.

In this chapter, you will pull back the curtain on how Python objects are born, how attribute lookup actually works under the hood, why descriptors power `@property` and bound methods, and how to make your own classes behave like native Python types.

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **OOP Fundamentals** ([Chapter 1](./ch01-oop-fundamentals.md)) — classes, instances, `self`, `__init__`, `@property`, `@classmethod`, and `@staticmethod`.
- **OOP Principles & MRO** ([Chapter 2](./ch02-oop-principles-in-python.md)) — inheritance, `super()`, and the Method Resolution Order (MRO).
- **Functions & Basic Types** ([Phase 1, Chapter 10](../phase-01-programming-fundamentals/ch10-functions.md)) — passing functions as objects, `*args`/`**kwargs`, and dictionaries.

---

## 3. Simple Point-by-Point Explanations

### 3.1 Everything Is an Object: Identity, Type, and Value

**Everyday Analogy:** Imagine a library book:
- Its **Identity** is its unique barcode sticker (`#98421`)—even if two copies of *Dune* sit side by side, they have different barcodes.
- Its **Type** is "Hardcover Book"—this decides what you can do with it (open it, read it, put it on a shelf), as opposed to a DVD.
- Its **Value** is the text printed inside (and for a mutable notebook, the notes you write inside can change without changing the notebook's barcode!).

**Technical Definition:** In Python, *every* piece of data—integers, strings, functions, classes, modules, and `None`—is an **object**. Every object has three core properties:
1. **Identity (`id(obj)`):** A unique integer (in CPython, its memory address) that never changes during the object's lifetime. Compare identities with `is` (`a is b` checks `id(a) == id(b)`).
2. **Type (`type(obj)`):** Determines what operations and attributes the object supports. Check types with `isinstance(obj, Class)` (preferred over `type(obj) is Class` because it respects inheritance).
3. **Value:** The data stored in the object. **Mutable** objects (`list`, `dict`, `set`, most custom instances) can change their value while keeping the same `id()`. **Immutable** objects (`int`, `str`, `tuple`, `frozenset`) cannot change their value after creation.

```python
a = [1, 2, 3]
b = a              # b points to the EXACT same object
c = [1, 2, 3]      # c is a brand-new list with the same value

print(id(a), id(b), id(c))
print(a is b)      # True  (same identity)
print(a is c)      # False (different objects in memory)
print(a == c)      # True  (equal values)
print(type(a))     # <class 'list'>
print(isinstance(a, list))  # True
```

---

### 3.2 Special (Dunder) Methods Overview

**Everyday Analogy:** In a hotel, you don't walk into the kitchen to cook or into the basement to fix the boiler. You call standard extensions like `0` for Reception or `9` for Room Service. Python's **dunder methods** (short for **d**ouble **under**score, like `__len__` or `__add__`) are Python's internal extension numbers.

**Technical Definition:** Special methods are methods whose names start and end with double underscores (`__name__`). You almost **never** call them directly (`obj.__len__()`); instead, Python calls them automatically when you use built-in syntax or functions:

| You Write | Python Calls |
| :--- | :--- |
| `len(x)` | `type(x).__len__(x)` |
| `x + y` | `type(x).__add__(x, y)` |
| `x[k]` | `type(x).__getitem__(x, k)` |
| `k in x` | `type(x).__contains__(x, k)` |
| `repr(x)` / `str(x)` | `type(x).__repr__(x)` / `type(x).__str__(x)` |
| `x()` | `type(x).__call__(x)` |

> **Important Rule:** Never invent your own `__my_method__` dunder names. Python reserves `__*__` names for its own data model and future language features. For your own private helpers, use a single leading underscore (`_helper`).

---

### 3.3 Object Lifecycle: `__new__`, `__init__`, and `__del__`

**Everyday Analogy:** Building a house has three distinct phases:
1. **`__new__` (Construction):** Pouring the concrete and building the empty house shell. It *creates* and *returns* the house.
2. **`__init__` (Interior Decorating):** Painting the walls and moving in furniture. The house already exists (`self`); you're just setting it up.
3. **`__del__` (Demolition):** When nobody owns or references the house anymore, the wrecking crew tears it down.

**Technical Definition:**
- **`__new__(cls, *args, **kwargs)`** is a static method (automatically treated as one—no `@staticmethod` needed) that **allocates and returns** the new instance, usually via `super().__new__(cls)`. You only override `__new__` when subclassing immutable types (`int`, `str`, `tuple`) or implementing singletons/caching.
- **`__init__(self, *args, **kwargs)`** receives the already-created instance as `self` and initializes its attributes. It **must return `None`** (returning anything else raises `TypeError`).
- **`__del__(self)`** is a **finalizer** called when an object's reference count drops to zero and it is about to be garbage-collected.

```python
class UpperStr(str):
    """An immutable string that is always uppercase."""
    def __new__(cls, text: str):
        # Must transform BEFORE the immutable str is created!
        return super().__new__(cls, text.upper())

word = UpperStr("hello")
print(word)  # HELLO
```

```python
class Resource:
    def __new__(cls, name):
        print(f"1. __new__: allocating {cls.__name__}")
        return super().__new__(cls)

    def __init__(self, name):
        print(f"2. __init__: initializing {name}")
        self.name = name

    def __del__(self):
        print(f"3. __del__: finalizing {self.name}")

r = Resource("DB")
# 1. __new__: allocating Resource
# 2. __init__: initializing DB
del r
# 3. __del__: finalizing DB
```

> **Warning on `__del__`:** Never rely on `__del__` to close files, sockets, or database connections! Python makes no guarantee *when* (or even *if*, during interpreter shutdown or reference cycles) `__del__` will run. Always use a **context manager** (`with` statement) for cleanup.

---

### 3.4 Attribute Access: `__getattribute__`, `__getattr__`, `__setattr__`, and `__delattr__`

**Everyday Analogy:** Think of a building's **security desk**:
- **`__getattribute__`** is the **front-door receptionist**: *every* visitor asking for *any* attribute (`obj.x`) must pass through this desk first, whether `x` exists or not.
- **`__getattr__`** is the **Lost & Found desk**: you are only sent here *if* the normal search couldn't find `x` anywhere (right before raising `AttributeError`).
- **`__setattr__`** is the **deliveries desk**: intercepts every `obj.x = value` assignment.
- **`__delattr__`** is the **shredder desk**: intercepts every `del obj.x`.

**Technical Definition:**
- `__getattribute__(self, name)`: Called unconditionally on *every* attribute lookup (`obj.name`).
- `__getattr__(self, name)`: Called **only as a fallback** when normal lookup (`__getattribute__`) raises `AttributeError`.
- `__setattr__(self, name, value)`: Called on *every* attribute assignment (`obj.name = value`), including inside `__init__`!
- `__delattr__(self, name)`: Called on `del obj.name`.

> **Avoiding Infinite Recursion:** Inside `__getattribute__`, writing `self.something` calls `__getattribute__` again → `RecursionError`! Inside `__setattr__`, writing `self.x = y` calls `__setattr__` again → `RecursionError`! Always delegate to `super().__getattribute__(name)` or `super().__setattr__(name, value)` (or `object.__setattr__(self, ...)`).

```python
class DynamicConfig:
    def __init__(self, data: dict):
        # Use super().__setattr__ to avoid triggering our custom __setattr__
        super().__setattr__("_data", data)

    def __getattr__(self, name: str):
        # Only called if normal lookup didn't find `name`
        data = super().__getattribute__("_data")
        if name in data:
            return data[name]
        raise AttributeError(f"No config key named {name!r}")

    def __setattr__(self, name: str, value):
        raise AttributeError("DynamicConfig is read-only!")

cfg = DynamicConfig({"port": 8080, "debug": True})
print(cfg.port)   # 8080 (found via __getattr__)
# cfg.port = 9000 # AttributeError: DynamicConfig is read-only!
```

---

### 3.5 The Attribute Lookup Algorithm

**Everyday Analogy:** Suppose you ask a company employee (`obj`) for a document (`attr`):
1. First, the **Company Policy Gatekeeper (Data Descriptor)** checks if the company class has a strict rule for that document (like a `@property` with a setter). If yes, the Gatekeeper handles it immediately—even if the employee has a sticky note with the same name on their desk!
2. Next, check the **Employee's Own Desk (`obj.__dict__`)**. If it's there, return it.
3. Next, check the **Shared Department Filing Cabinets (Class & Parent Classes MRO)**—for plain class attributes, methods, or read-only helpers (Non-Data Descriptors).
4. Finally, if nothing was found, check the **Lost & Found (`__getattr__`)**. If still missing, raise `AttributeError`.

**Technical Definition:** When you evaluate `obj.attr`, `object.__getattribute__` executes this exact precedence order:
1. Search `type(obj).__mro__` for `attr`. If found and it is a **data descriptor** (defines `__get__` AND `__set__` or `__delete__`), call `descr.__get__(obj, type(obj))` and **stop**.
2. Otherwise, check `obj.__dict__` (if the instance has one). If `'attr'` is in `obj.__dict__`, return `obj.__dict__['attr']` and **stop**.
3. Otherwise, search `type(obj).__mro__` for `attr`:
   - If it is a **non-data descriptor** (defines `__get__` only, like a function or `@classmethod`), call `descr.__get__(obj, type(obj))` and **stop**.
   - If it is a regular class attribute (e.g., an `int` or `str`), return it and **stop**.
4. Otherwise, if `type(obj)` defines `__getattr__`, call `type(obj).__getattr__(obj, 'attr')` and **stop**.
5. Otherwise, raise `AttributeError`.

*(See Section 4 for the full Attribute Lookup Flowchart!)*

---

### 3.6 Instance `__dict__` vs. Class `__dict__`

**Everyday Analogy:** Think of a school:
- Each **student** has their own backpack (**instance `__dict__`**) holding their personal notebook and lunchbox.
- The **classroom** has a shared whiteboard and bookshelf (**class `__dict__`**) holding rules and textbooks shared by *every* student in that class.

**Technical Definition:**
- **Instance `__dict__`** is a regular mutable `dict` storing attributes unique to that specific instance (`self.name = "Ada"`).
- **Class `__dict__`** stores methods, descriptors, and class-level variables shared across all instances. For safety, `ClassName.__dict__` returns a read-only **`mappingproxy`** (so you can't accidentally break class internals via `ClassName.__dict__["x"] = 1`—you must use `setattr(ClassName, "x", 1)`).
- **Note on `__slots__`:** Classes that define `__slots__ = ("x", "y")` omit per-instance `__dict__` entirely to save memory, storing those attributes in fixed C-level slots instead.

```python
class Dog:
    species = "Canis familiaris"  # Lives in Dog.__dict__

    def __init__(self, name):
        self.name = name          # Lives in instance __dict__

buddy = Dog("Buddy")
print(buddy.__dict__)             # {'name': 'Buddy'}
print(list(Dog.__dict__.keys()))  # ['__module__', 'species', '__init__', ...]
print(type(Dog.__dict__))         # <class 'mappingproxy'>
```

---

### 3.7 Descriptors: `__get__`, `__set__`, and `__set_name__`

**Everyday Analogy:** Imagine a **smart security guard** stationed on a class attribute. Instead of letting anyone read or overwrite `user.age` blindly, the guard intercepts every read (`__get__`) and every write (`__set__`) to validate or transform the value—and when the guard is first hired onto the class, Python tells them their post name (`__set_name__`).

**Technical Definition:** A **descriptor** is any object whose class defines at least one of `__get__`, `__set__`, or `__delete__`. Descriptors must live as **class attributes** (on the owner class or its parents), *never* inside an instance's `__dict__`, for Python to trigger them automatically.

- `__get__(self, instance, owner=None)`: Called when accessed via an instance (`obj.attr` → `instance=obj, owner=type(obj)`) or via the class (`Cls.attr` → `instance=None, owner=Cls`). By convention, when `instance is None`, return `self` (the descriptor object itself).
- `__set__(self, instance, value)`: Called on `obj.attr = value`.
- `__delete__(self, instance)`: Called on `del obj.attr`.
- `__set_name__(self, owner, name)`: Automatically called once at class creation time so the descriptor knows the attribute name (`name`) it was assigned to!
- **Why store data on `instance` instead of `self`?** A descriptor object (`PositiveInt()`) is created **once** as a class attribute on `Product` and shared by *all* `Product` instances. Storing `self.value` on the descriptor itself would cause every `Product` instance to share and overwrite the same value—which is why `__get__` and `__set__` read/write on `instance` (`getattr`/`setattr(instance, self.storage_name, ...)`)!

```python
class PositiveInt:
    """A reusable descriptor that enforces positive integer values."""
    def __set_name__(self, owner, name):
        self.storage_name = f"_{name}"  # e.g., "_age" or "_price"

    def __get__(self, instance, owner=None):
        if instance is None:
            return self
        return getattr(instance, self.storage_name, 0)

    def __set__(self, instance, value):
        if not isinstance(value, int) or value <= 0:
            raise ValueError(f"{self.storage_name[1:]} must be a positive int")
        setattr(instance, self.storage_name, value)

class Product:
    price = PositiveInt()   # __set_name__(Product, "price") runs automatically!
    stock = PositiveInt()   # __set_name__(Product, "stock") runs automatically!

    def __init__(self, price: int, stock: int):
        self.price = price  # Triggers PositiveInt.__set__
        self.stock = stock

item = Product(25, 10)
print(item.price)           # 25 (triggers PositiveInt.__get__)
# item.price = -5           # ValueError: price must be a positive int
```

---

### 3.8 Data vs. Non-Data Descriptors

**Everyday Analogy:**
- A **Data Descriptor** is a **strict gatekeeper** who handles *both* entry and exit (`__get__` + `__set__` or `__delete__`). They always outrank the instance's personal `__dict__`.
- A **Non-Data Descriptor** is a **helpful usher** who only helps with reading (`__get__` only). If the instance has its own value in `obj.__dict__`, the instance's value wins!

**Technical Definition:**
- **Data descriptor:** Implements `__get__` AND (`__set__` or `__delete__`). Takes **higher priority** than `obj.__dict__`.
- **Non-data descriptor:** Implements **only** `__get__`. Takes **lower priority** than `obj.__dict__` (meaning an instance attribute in `obj.__dict__` can shadow it!).

```python
class User:
    def greet(self):  # Functions are non-data descriptors!
        return "Hello!"

u = User()
print(u.greet())      # "Hello!" (from User.greet)

# Because functions are NON-data descriptors, u.__dict__ can shadow u.greet:
u.greet = lambda: "Custom greeting!"
print(u.greet())      # "Custom greeting!"
```

```mermaid
flowchart TD
    A["Read obj.x"] --> B["1. Data Descriptor (__get__ + __set__ or __delete__)"]
    B -->|"Not found"| C["2. Instance __dict__"]
    C -->|"Not found"| D["3. Non-Data Descriptor (only __get__, like methods)"]
    D -->|"Not found"| E["4. Class attribute / __getattr__"]
```

---

### 3.9 How Plain Functions Become Bound Methods

**Everyday Analogy:** A plain function defined inside a class is like a **blank name-tag template** (`def bark(self):`). When you grab it through a specific dog (`buddy.bark`), Python's descriptor magic automatically stamps `"Buddy"` onto the `self` slot and hands you a personalized **bound method**—so when you call `buddy.bark()`, you don't have to pass `buddy` yourself!

**Technical Definition:** Every Python `function` object implements `__get__` (making every function a **non-data descriptor**):
- Accessing via the **class** (`Dog.bark`) calls `bark.__get__(None, Dog)`, which returns the plain function itself (`Dog.bark(buddy)` requires passing `buddy` explicitly).
- Accessing via an **instance** (`buddy.bark`) calls `bark.__get__(buddy, Dog)`, which creates and returns a **bound method** object (`types.MethodType`) that wraps `buddy` (`__self__`) and `bark` (`__func__`).

```python
class Dog:
    def bark(self):
        return f"{self.name} says woof!"

buddy = Dog()
buddy.name = "Buddy"

print(Dog.bark)               # <function Dog.bark ...>
print(buddy.bark)             # <bound method Dog.bark of <Dog ...>>
print(buddy.bark.__self__ is buddy)    # True
print(buddy.bark.__func__ is Dog.bark) # True

# These two calls are 100% equivalent:
print(buddy.bark())           # Buddy says woof!
print(Dog.bark(buddy))        # Buddy says woof!
```

---

### 3.10 `property`, `classmethod`, and `staticmethod` as Descriptors

**Everyday Analogy:** All three are built-in descriptors that attach to a class:
- **`property`** is a **data descriptor** (always intercepts both reading and writing, even if you only define `@property` without a setter—its `__set__` simply raises `AttributeError("can't set attribute")`!).
- **`classmethod`** is a **non-data descriptor** whose `__get__` binds the **class** (`cls`) instead of the instance (`self`), whether called as `Cls.m()` or `obj.m()`.
- **`staticmethod`** is a **non-data descriptor** whose `__get__` returns the **raw function untouched**, binding neither `self` nor `cls`.

**Technical Definition:**

| Built-in | Descriptor Type | What `__get__(instance, owner)` Returns |
| :--- | :--- | :--- |
| `property` | **Data descriptor** | Calls `fget(instance)` (or returns `self` if `instance is None`) |
| `classmethod` | **Non-data descriptor** | Bound method with `owner` (`cls`) as first argument |
| `staticmethod` | **Non-data descriptor** | The original unwrapped function |

> **Deep Dive (Optional / Skim for Now):**
> You can write pure-Python equivalents of `staticmethod` and `classmethod` in 5 lines!
> ```python
> class PureStaticMethod:
>     def __init__(self, func): self.func = func
>     def __get__(self, instance, owner=None): return self.func
>
> class PureClassMethod:
>     def __init__(self, func): self.func = func
>     def __get__(self, instance, owner=None):
>         if owner is None: owner = type(instance)
>         return lambda *args, **kwargs: self.func(owner, *args, **kwargs)
> ```
> Notice how `property` is a *data* descriptor even without `@x.setter`: `property.__set__` exists on the `property` type and raises `AttributeError("property '...' of '...' object has no setter")`, which prevents instances from accidentally shadowing a read-only `@property` in `obj.__dict__`!

---

### 3.11 Container Protocols: `__len__`, `__getitem__`, `__contains__`, and `__iter__`

**Everyday Analogy:** If you build a custom `Playlist` class, implementing these four dunders turns it into a first-class Python container—so `len(playlist)`, `playlist[0]`, `"Song A" in playlist`, and `for song in playlist:` all work automatically.

**Technical Definition:**
- **`__len__(self) -> int`**: Called by `len(obj)`. Also used by `bool(obj)` when `__bool__` is not defined (an empty container with length `0` is falsy!).
- **`__getitem__(self, key)`**: Called by `obj[key]`. `key` can be an index (`0`), a negative index (`-1`), a `slice` object (`obj[1:3]`), or a dict-like key (`obj["host"]`).
- **`__contains__(self, item) -> bool`**: Called by `item in obj`. If omitted, Python falls back to iterating with `__iter__` (or `__getitem__` with `0, 1, 2...`).
- **`__iter__(self)`**: Called by `for x in obj:`, `list(obj)`, and unpacking. Must return an **iterator** (an object with `__next__` and `__iter__`).

```python
class Deck:
    def __init__(self, cards: list[str]):
        self._cards = list(cards)

    def __len__(self) -> int:
        return len(self._cards)

    def __getitem__(self, index):
        return self._cards[index]  # Supports both int and slice!

    def __contains__(self, card: str) -> bool:
        return card in self._cards

    def __iter__(self):
        return iter(self._cards)

deck = Deck(["A♠", "K♥", "Q♦", "J♣"])
print(len(deck))        # 4
print(deck[1:3])        # ['K♥', 'Q♦']
print("K♥" in deck)     # True
for c in deck:
    print(c, end=" ")   # A♠ K♥ Q♦ J♣
```

---

### 3.12 Callable Objects with `__call__`

**Everyday Analogy:** Normally, an object is a *thing* (a noun) and a function is an *action* (a verb). Defining `__call__` lets an object act like a **smart button**—it stores configuration or state inside itself, and you can press it like a function: `my_obj(arg)`.

**Technical Definition:** Any class that defines `__call__(self, *args, **kwargs)` produces **callable instances**. `callable(obj)` returns `True` for functions, classes, and any instance whose class defines `__call__`.

```python
class Multiplier:
    def __init__(self, factor: int):
        self.factor = factor

    def __call__(self, value: int) -> int:
        return value * self.factor

double = Multiplier(2)
print(callable(double))  # True
print(double(15))        # 30 (calls double.__call__(15))
```

---

### 3.13 Comparison Methods and `functools.total_ordering`

**Everyday Analogy:** Teaching Python how to compare two custom objects (like two `Version` numbers) is like writing the rules for sorting cards. With `@functools.total_ordering`, you only have to teach Python two rules (`==` and `<`), and Python automatically deduces `!=`, `<=`, `>`, and `>=`!

**Technical Definition:**
- Rich comparison dunders: `__eq__` (`==`), `__ne__` (`!=`), `__lt__` (`<`), `__le__` (`<=`), `__gt__` (`>`), `__ge__` (`>=`).
- **Return `NotImplemented` (do NOT raise `TypeError`)** when comparing against an unknown type! That gives the *other* object's reflected method a chance to handle the comparison, and if neither can, Python raises `TypeError` for `<`/`>` or returns `False` for `==`.
- **`@functools.total_ordering`**: A class decorator that generates all missing ordering methods as long as you define `__eq__` and **at least one** of `__lt__`, `__le__`, `__gt__`, or `__ge__`.

```python
from functools import total_ordering

@total_ordering
class Priority:
    def __init__(self, level: int):
        self.level = level

    def __eq__(self, other) -> bool:
        if not isinstance(other, Priority):
            return NotImplemented
        return self.level == other.level

    def __lt__(self, other) -> bool:
        if not isinstance(other, Priority):
            return NotImplemented
        return self.level < other.level

p1, p2 = Priority(1), Priority(5)
print(p1 < p2, p2 >= p1, p1 != p2)  # True True True
```

---

### 3.14 Hashing and Equality

**Everyday Analogy:** Think of a library's card catalog (`dict` or `set`). Each book gets a **shelf number (`__hash__`)** so you can jump straight to the right shelf in $O(1)$ (instant / constant) time, and then you check the **title/ISBN (`__eq__`)** to confirm it's the exact book. If two books are equal (`a == b`), they *must* be on the same shelf (`hash(a) == hash(b)`)—and a book's shelf number must *never* change while it's in the catalog!

**Technical Definition:**
- **The Hash Contract:**
  1. If `a == b`, then `hash(a) == hash(b)` **must** be `True`.
  2. An object's hash value must never change during its lifetime (so mutable attributes should *not* be hashed).
- **Important Python Rule:** By default, custom classes inherit `__eq__` (identity equality) and `__hash__` (based on `id`) from `object`. **The moment you define `__eq__` on a class without defining `__hash__`, Python automatically sets `__hash__ = None`**, making instances unhashable (cannot be put in a `set` or used as `dict` keys).
- To make a value-equal class hashable, define both `__eq__` and `__hash__` using immutable fields (e.g., `return hash((self.x, self.y))`), or use `@dataclass(frozen=True)`.

```python
class Point:
    def __init__(self, x: int, y: int):
        self._x = x
        self._y = y

    def __eq__(self, other) -> bool:
        if not isinstance(other, Point):
            return NotImplemented
        return (self._x, self._y) == (other._x, other._y)

    def __hash__(self) -> int:
        return hash((self._x, self._y))

visited = {Point(1, 2), Point(1, 2)}
print(len(visited))  # 1 (properly deduplicated!)
```

---

### 3.15 Numeric Emulation and Reflected Operators (`__radd__`)

**Everyday Analogy:** Suppose you have a custom `Money(50, "USD")` object and someone writes `2 * Money(50, "USD")`. Python first asks the integer `2`: *"Hey `2`, do you know how to multiply yourself by `Money`?"* (`(2).__mul__(money)`). The integer `2` says *"No idea!"* (`NotImplemented`). So Python **reflects** the question to `Money`: *"Hey `Money`, `2` didn't know how—do you know how to be multiplied on the right by `2`?"* (`money.__rmul__(2)`).

**Technical Definition:**
- Binary operators (`+`, `-`, `*`, `/`, `@`, etc.) have:
  - **Forward:** `__add__(self, other)` for `self + other`.
  - **Reflected (right-hand):** `__radd__(self, other)` for `other + self`, called only if `other.__add__(self)` returns `NotImplemented`.
  - **In-place:** `__iadd__(self, other)` for `self += other` (returns `self` for mutable types or a new object for immutable types).

```python
class Vector:
    def __init__(self, x: float, y: float):
        self.x, self.y = x, y

    def __add__(self, other):
        if isinstance(other, Vector):
            return Vector(self.x + other.x, self.y + other.y)
        return NotImplemented

    def __mul__(self, scalar: float):
        if isinstance(scalar, (int, float)):
            return Vector(self.x * scalar, self.y * scalar)
        return NotImplemented

    def __rmul__(self, scalar: float):
        return self.__mul__(scalar)  # Supports 3 * Vector(1, 2)

    def __repr__(self) -> str:
        return f"Vector({self.x}, {self.y})"

v = Vector(2, 3)
print(v * 3)  # Vector(6, 9) -> __mul__
print(3 * v)  # Vector(6, 9) -> int.__mul__ returns NotImplemented -> Vector.__rmul__
```

---

### 3.16 The Context-Manager Protocol

**Everyday Analogy:** Borrowing a tool from a workshop:
- **`__enter__`** is checking the tool out at the counter (setup).
- **`__exit__`** is returning it when you're done (cleanup)—guaranteed to happen even if you dropped it or broke something (an exception occurred)!

**Technical Definition:** Any object with `__enter__` and `__exit__` works with the `with` statement:
- `__enter__(self)`: Runs at the start of the `with` block; its return value is bound to the `as var` target.
- `__exit__(self, exc_type, exc_val, exc_tb)`: Always runs when exiting the `with` block.
  - If no exception occurred, all three arguments are `None`.
  - If an exception occurred, returning a truthy value (`True`) **suppresses** the exception; returning `False` or `None` lets it propagate normally.

```python
import time

class Timer:
    def __enter__(self):
        self.start = time.perf_counter()
        return self

    def __exit__(self, exc_type, exc_val, exc_tb):
        self.elapsed = time.perf_counter() - self.start
        print(f"Elapsed: {self.elapsed:.4f}s")
        return False  # Do not suppress exceptions

with Timer() as t:
    sum(range(100_000))
```

---

### 3.17 Introspection with `dir`, `vars`, and `inspect`

**Everyday Analogy:** When debugging an unfamiliar machine:
- **`dir(obj)`** is the **table of contents**—lists every attribute and method name reachable on `obj` (including inherited ones).
- **`vars(obj)`** is **opening the backpack**—returns `obj.__dict__` (only the attributes stored directly on `obj`).
- **`inspect`** is the **X-ray machine**—lets you see function signatures, source code, whether something is a method vs. a function, and more.

**Technical Definition:**
- `dir(obj)`: Returns a sorted `list[str]` of attribute names (calls `obj.__dir__()` if defined).
- `vars(obj)`: Returns `obj.__dict__` (raises `TypeError` if `obj` has no `__dict__`, such as `int` or `__slots__` objects without `__dict__`).
- `inspect` module highlights:
  - `inspect.signature(fn)` → parameter names, defaults, and annotations.
  - `inspect.getsource(fn)` → original source code string.
  - `inspect.getmembers(obj, predicate)` → filter attributes (e.g., `inspect.ismethod`).

```python
import inspect

def greet(name: str, excited: bool = False) -> str:
    return f"Hi {name}{'!' if excited else '.'}"

print(inspect.signature(greet))  # (name: str, excited: bool = False) -> str
```

> **Note (`__instancecheck__`):** When you call `isinstance(obj, MyClass)`, Python delegates to `type(MyClass).__instancecheck__(MyClass, obj)` on the metaclass (ABCs also use it to customize `isinstance` behavior—you'll see this in Capstone Project 2!).

---

### 3.18 `__class_getitem__`

**Everyday Analogy:** Normally, square brackets `x[0]` work on an *instance* (`__getitem__`). But in Python type hints, you write `list[int]` or `Box[str]` directly on the **class itself** without creating an instance first! `__class_getitem__` is the special hook that lets a class respond to `MyClass[T]`.

**Technical Definition:**
- `__class_getitem__(cls, item)` is automatically treated as a class method (no `@classmethod` needed) and is invoked when you subscript a **class** (`MyClass[int]`), *not* an instance.
- Introduced in PEP 560 to make generic type hints (`list[int]`, `dict[str, float]`, custom `Box[T]`) clean and fast without requiring custom metaclasses. Built-in containers return a `types.GenericAlias` object.

```python
class Box:
    def __class_getitem__(cls, item_type):
        return f"{cls.__name__}[{item_type.__name__}]"

print(Box[int])   # Box[int]
print(list[str])  # list[str] (built-in types.GenericAlias)
```

---

## 4. Visual Diagrams

### The Attribute Lookup Algorithm (`obj.attr`)

```mermaid
flowchart TD
    Start["Lookup: obj.attr"] --> Step1["Search type(obj).__mro__ for attr"]
    Step1 --> IsData{"Found AND is Data Descriptor\n(__get__ + __set__/__delete__)?"}
    IsData -- Yes --> CallData["Call descr.__get__(obj, type(obj))"]
    IsData -- No --> Step2{"Is 'attr' in obj.__dict__?"}
    Step2 -- Yes --> ReturnInst["Return obj.__dict__['attr']"]
    Step2 -- No --> Step3{"Found in type(obj).__mro__?"}
    Step3 -- Yes --> IsNonData{"Is Non-Data Descriptor\n(__get__ only)?"}
    IsNonData -- Yes --> CallNonData["Call descr.__get__(obj, type(obj))"]
    IsNonData -- No --> ReturnCls["Return class attribute directly"]
    Step3 -- No --> Step4{"Does type(obj) define __getattr__?"}
    Step4 -- Yes --> CallGetAttr["Call __getattr__(obj, 'attr')"]
    Step4 -- No --> RaiseErr["Raise AttributeError"]
```

---

## 5. Step-by-Step Code Examples

### Example 1: Validated Model Using a Reusable Data Descriptor

This pattern is the foundation behind ORMs (like Django/SQLAlchemy) and validation libraries:

```python
class BoundedFloat:
    """Data descriptor enforcing min/max bounds on a float attribute."""
    def __init__(self, min_val: float, max_val: float):
        self.min_val = min_val
        self.max_val = max_val

    def __set_name__(self, owner, name: str):
        self.private_name = f"_{name}"

    def __get__(self, instance, owner=None):
        if instance is None:
            return self
        return getattr(instance, self.private_name)

    def __set__(self, instance, value: float):
        if not (self.min_val <= value <= self.max_val):
            raise ValueError(
                f"{self.private_name[1:]}={value} must be in [{self.min_val}, {self.max_val}]"
            )
        setattr(instance, self.private_name, float(value))


class Thermostat:
    target_temp = BoundedFloat(10.0, 32.0)

    def __init__(self, target_temp: float):
        self.target_temp = target_temp  # Runs BoundedFloat.__set__!

t = Thermostat(21.5)
print(t.target_temp)   # 21.5
# t.target_temp = 50   # ValueError: target_temp=50 must be in [10.0, 32.0]
```

### Example 2: A Mini Matrix Container with Dunder Protocols

```python
class Matrix2D:
    def __init__(self, rows: list[list[float]]):
        self._rows = [list(r) for r in rows]

    def __len__(self) -> int:
        return len(self._rows)

    def __getitem__(self, idx):
        return self._rows[idx]

    def __iter__(self):
        return iter(self._rows)

    def __eq__(self, other) -> bool:
        if not isinstance(other, Matrix2D):
            return NotImplemented
        return self._rows == other._rows

    def __repr__(self) -> str:
        return f"Matrix2D({self._rows!r})"

m = Matrix2D([[1, 2], [3, 4]])
print(len(m), m[1], list(m))  # 2 [3, 4] [[1, 2], [3, 4]]
```

---

## 6. Common Beginner Mistakes

1. **Infinite recursion inside `__getattribute__` or `__setattr__`:**
   - *Mistake:* Writing `return self.data[name]` inside `__getattribute__` or `self.x = val` inside `__setattr__`.
   - *Fix:* Always use `super().__getattribute__("data")` or `super().__setattr__("x", val)`.
2. **Storing a descriptor on an instance instead of the class:**
   - *Mistake:* Writing `self.age = PositiveInt()` inside `__init__`. Descriptors **only** trigger when placed on the *class*.
   - *Fix:* Define `age = PositiveInt()` in the class body.
3. **Forgetting that defining `__eq__` disables `__hash__`:**
   - *Mistake:* Adding `__eq__` to a class and then trying to use instances as `dict` keys or in a `set`, causing `TypeError: unhashable type`.
   - *Fix:* Implement `__hash__` consistently with `__eq__` (using only immutable fields), or use `@dataclass(frozen=True)`.
4. **Raising `TypeError` instead of returning `NotImplemented` in `__add__` or `__eq__`:**
   - *Mistake:* Raising `TypeError` in `__add__` when `other` is a different type—blocking `other.__radd__` from ever running!
   - *Fix:* Return `NotImplemented`.
5. **Relying on `__del__` for closing files or connections:**
   - *Mistake:* Closing a database connection inside `__del__` and wondering why connections leak.
   - *Fix:* Implement `__enter__` and `__exit__` and use `with`.

---

## 7. Real-World Usage

- **Web Frameworks & ORMs (SQLAlchemy, Django, Pydantic):** Model fields (`Column(Integer)`, `Field(...)`) are descriptors that intercept attribute access to track dirty fields, validate types, or lazy-load database relationships.
- **FastAPI & `contextlib`:** Request lifecycles and database sessions use the context-manager protocol (`__enter__`/`__exit__`, and async `__aenter__`/`__aexit__`).
- **PyTorch / NumPy:** Tensors and arrays implement `__getitem__`, `__add__`, `__radd__`, `__matmul__` (`@`), and `__call__` (`nn.Module` layers are callable objects!).
- **Typing & Generics:** `list[int]`, `dict[str, Any]`, and custom generic classes rely on `__class_getitem__`.

---

## 8. Quick Cheat Sheet

| Concept | Dunder / Tool | Key Rule |
| :--- | :--- | :--- |
| Identity / Type / Value | `id()`, `is`, `isinstance()` | `is` checks identity; `==` checks value |
| Lifecycle | `__new__`, `__init__`, `__del__` | `__new__` creates & returns; `__init__` returns `None` |
| Attribute hooks | `__getattribute__`, `__getattr__`, `__setattr__` | `__getattr__` is fallback only; use `super()` inside |
| Data descriptor | `__get__` + `__set__`/`__delete__` | Beats `obj.__dict__` (`property`) |
| Non-data descriptor | `__get__` only | Shadowed by `obj.__dict__` (functions, `classmethod`) |
| Bound methods | `func.__get__(obj, Cls)` | Functions are non-data descriptors |
| Containers | `__len__`, `__getitem__`, `__contains__`, `__iter__` | Powers `len()`, `[]`, `in`, `for` |
| Callables | `__call__(self, ...)` | Makes `obj(...)` work |
| Comparisons | `__eq__`, `__lt__`, `@total_ordering` | Return `NotImplemented` on unknown types |
| Hashing | `__hash__`, `__eq__` | Defining `__eq__` sets `__hash__ = None` |
| Reflected ops | `__radd__`, `__rmul__` | Called when left operand returns `NotImplemented` |
| Context manager | `__enter__`, `__exit__` | Return `True` from `__exit__` to suppress exceptions |
| Class subscript | `__class_getitem__(cls, item)` | Enables `MyClass[T]` syntax |

---

## 9. Practice Exercises

1. **Read-Only Attribute Descriptor:**
   Write a descriptor `ReadOnly(value)` that returns `value` on read (`__get__`) and raises `AttributeError("Read-only!")` on write (`__set__`). Attach it to a `Config` class and verify that `cfg.VERSION = "2.0"` fails even if you try to assign it.
2. **Trace the Lookup Order:**
   Create a class `Demo` with a non-data descriptor `x` (returning `"from descriptor"`), a data descriptor `y` (returning `"from data descriptor"`), and set `d.__dict__["x"] = "from instance"` and `d.__dict__["y"] = "from instance"`. Print `d.x` and `d.y` and verify which wins.
3. **Callable Rate Counter:**
   Write a class `CallCounter` whose instances wrap a function and track how many times it has been called via `counter.calls`, forwarding all `*args, **kwargs` inside `__call__`.
4. **Hashable `Color` Class:**
   Create a `Color(r, g, b)` class with `__eq__` and `__hash__` so that `{Color(255, 0, 0), Color(255, 0, 0)}` has length `1`.
5. **Custom Context Manager (`SuppressValueError`):**
   Write a context manager class that suppresses `ValueError` (returns `True` in `__exit__` when `exc_type is ValueError`) while letting other exceptions propagate.

<details>
<summary><strong>Click to reveal sample solutions</strong></summary>

```python
# 1. Read-Only Descriptor
class ReadOnly:
    def __init__(self, value):
        self.value = value
    def __get__(self, instance, owner=None):
        return self.value
    def __set__(self, instance, value):
        raise AttributeError("Read-only!")

class Config:
    VERSION = ReadOnly("1.0.0")

cfg = Config()
assert cfg.VERSION == "1.0.0"

# 2. Data vs Non-Data Priority
class NonData:
    def __get__(self, inst, owner=None): return "from non-data"

class Data:
    def __get__(self, inst, owner=None): return "from data"
    def __set__(self, inst, val): pass

class Demo:
    x = NonData()
    y = Data()

d = Demo()
d.__dict__["x"] = "from instance"
d.__dict__["y"] = "from instance"
assert d.x == "from instance"  # instance __dict__ beats non-data descriptor
assert d.y == "from data"      # data descriptor beats instance __dict__

# 3. Callable Rate Counter
class CallCounter:
    def __init__(self, fn):
        self.fn = fn
        self.calls = 0
    def __call__(self, *args, **kwargs):
        self.calls += 1
        return self.fn(*args, **kwargs)

# 4. Hashable Color
class Color:
    def __init__(self, r: int, g: int, b: int):
        self._rgb = (r, g, b)
    def __eq__(self, other):
        if not isinstance(other, Color):
            return NotImplemented
        return self._rgb == other._rgb
    def __hash__(self):
        return hash(self._rgb)

assert len({Color(255, 0, 0), Color(255, 0, 0)}) == 1

# 5. Context Manager
class SuppressValueError:
    def __enter__(self): return self
    def __exit__(self, exc_type, exc_val, exc_tb):
        return exc_type is ValueError

with SuppressValueError():
    int("not-a-number")  # Suppressed cleanly!
```

</details>

---

## 10. Mastery Checkpoint

Before moving on to Chapter 4, verify you can answer "Yes" to every question below:

- [ ] Can I explain identity (`is`), type (`isinstance`), and value (`==`), and how `__new__`, `__init__`, and `__del__` differ?
- [ ] Can I trace the exact attribute lookup order (`data descriptor` → `instance __dict__` → `non-data descriptor / class MRO` → `__getattr__`)?
- [ ] Can I explain why plain functions, `property`, `classmethod`, and `staticmethod` are all descriptors?
- [ ] Can I implement container protocols (`__len__`, `__getitem__`, `__contains__`, `__iter__`), callables (`__call__`), and context managers (`__enter__`, `__exit__`)?
- [ ] Do I know why defining `__eq__` disables `__hash__`, why operators return `NotImplemented` for `__radd__`, and what `__class_getitem__` does?

---

> **Next:** [Chapter 4: Namespaces, Scope and Name Binding →](./ch04-namespaces-scope-and-name-binding.md)
