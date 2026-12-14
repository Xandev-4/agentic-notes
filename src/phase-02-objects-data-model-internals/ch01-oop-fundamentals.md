# Chapter 1: OOP Fundamentals

> **Navigation:** [Phase 2 Home](./README.md) | [Chapter 2: OOP Principles in Python →](./ch02-oop-principles-in-python.md)

---

## 1. Introduction

Imagine you are building a neighborhood of 50 houses. You wouldn't invent a brand-new floor plan from scratch for each house, and you wouldn't scatter the wiring diagram in one binder, the plumbing specs in a second, and the paint colors in a third. Instead, an architect draws **one master blueprint**. Every house built from that blueprint has the same structure—rooms, doors, windows—while each individual house can have its own paint color, furniture, and street address.

In Python, **Object-Oriented Programming (OOP)** works the exact same way. A **class** is the blueprint, and an **instance** (or **object**) is a real house built from that blueprint. Rather than keeping raw data in separate lists/dictionaries and passing them around to standalone functions, OOP bundles **data** (attributes) and the **behavior that operates on that data** (methods) together into a single cohesive unit.

Python is a multi-paradigm language—you can write quick procedural scripts, functional pipelines, or full object-oriented systems. Even when you write procedural code, *everything* in Python (integers, strings, lists, functions, and even classes themselves) is already an object under the hood. Learning OOP fundamentals unlocks how Python itself is built and gives you the tools to model complex real-world systems cleanly.

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **Variables, names, and mutability** ([Phase 1, Chapter 1](../phase-01-programming-fundamentals/ch01-variables-names-and-assignment.md)) — understanding that names are labels pointing to objects in memory.
- **Dictionaries** ([Phase 1, Chapter 9](../phase-01-programming-fundamentals/ch09-dictionaries-and-sets.md)) — how key-value lookups work (instances store their attributes in a dictionary by default).
- **Functions and scope** ([Phase 1, Chapter 10](../phase-01-programming-fundamentals/ch10-functions.md)) — `def`, parameters, arguments, `return`, and decorators (`@decorator` syntax preview).

---

## 3. Simple Point-by-Point Explanations

### 3.1 Procedural vs. Object-Oriented Programming

**Everyday Analogy:**
- **Procedural programming** is like a restaurant kitchen with a shared whiteboard of orders and a stack of loose recipe cards. Any cook can grab any order dictionary, modify it, and pass it to the next function. If someone changes the spelling of `"total"` to `"amount"` on the whiteboard, you have to hunt down every recipe card that touched it.
- **Object-Oriented Programming (OOP)** is like giving each order its own **smart order ticket** that knows its items, calculates its own total, validates its own discounts, and refuses invalid edits.

**Technical Definition:**
- **Procedural programming** organizes code as sequences of instructions (functions) operating on separate data structures (dicts, lists, tuples).
- **Object-Oriented Programming (OOP)** organizes code around **objects**—bundles that combine state (attributes) and behavior (methods) into self-contained units.

```python
# Procedural style: data and functions are separate
account = {"owner": "Ada", "balance": 100.0}

def deposit(acc, amount):
    acc["balance"] += amount

deposit(account, 50.0)

# OOP style: data and behavior live together
class BankAccount:
    def __init__(self, owner: str, balance: float = 0.0) -> None:
        self.owner = owner
        self.balance = balance

    def deposit(self, amount: float) -> None:
        if amount <= 0:
            raise ValueError("Deposit must be positive")
        self.balance += amount

ada_account = BankAccount("Ada", 100.0)
ada_account.deposit(50.0)
```

---

### 3.2 Classes and Instances; The `class` Statement

**Everyday Analogy:** A **class** is a cookie cutter (or architectural blueprint); an **instance** is an actual cookie (or house) stamped out from it. You can stamp out ten cookies from one cutter—each cookie is a separate object in memory, with its own frosting and sprinkles, even though all ten share the same shape.

**Technical Definition:**
- A **class** is a user-defined type created with the `class` statement. By convention (PEP 8), class names use `PascalCase` (e.g., `BankAccount`, `HttpRequest`).
- An **instance** is a concrete object created by calling the class like a function: `obj = MyClass(...)`.
- Calling `isinstance(obj, MyClass)` checks whether `obj` is an instance of `MyClass`.

```python
class Dog:
    """Represents a dog with a name and breed."""
    pass  # An empty class is valid syntax

buddy = Dog()   # Create instance #1
luna = Dog()    # Create instance #2

print(type(buddy))              # <class '__main__.Dog'>
print(isinstance(buddy, Dog))   # True
print(buddy is luna)            # False (two distinct objects in memory)
```

---

### 3.3 `__init__` and `__new__`

**Everyday Analogy:** When a factory builds a custom car:
1. **`__new__`** is the **assembly line** that stamps out the blank metal chassis and allocates space for it in the lot. It *creates* and *returns* the new car object.
2. **`__init__`** is the **detailing bay** that paints the chassis, installs the leather seats, and sets the license plate. It does *not* create the car—it **initializes** the car that `__new__` just handed over.

**Technical Definition:**
- **`__init__(self, ...)`** (the *initializer*): Called automatically right after the instance is created. It sets initial attributes on `self` and **must return `None`** (returning anything else raises `TypeError`).
- **`__new__(cls, ...)`** (the *constructor*): A special static-like method called *before* `__init__` that actually allocates and returns the new instance. You rarely override `__new__` unless you are subclassing immutable built-in types (`int`, `str`, `tuple`), implementing singletons, or customizing object creation.

```python
class User:
    def __new__(cls, username: str):
        print(f"1. __new__: Allocating memory for {cls.__name__}")
        instance = super().__new__(cls)  # Calls object's creation machinery (super() is covered in Ch 2)
        return instance                  # Must return the new instance

    def __init__(self, username: str) -> None:
        print(f"2. __init__: Initializing {username}")
        self.username = username         # Sets attributes on the instance

u = User("ada_lovelace")
# Output:
# 1. __new__: Allocating memory for User
# 2. __init__: Initializing ada_lovelace
```

```mermaid
flowchart LR
    ClassCall["Dog('Rex')"] -->|"1. allocates"| NewStep["__new__(Dog, 'Rex'): builds empty Dog object in heap"]
    NewStep -->|"2. initializes"| InitStep["__init__(self, 'Rex'): fills in self.name = 'Rex'"]
    InitStep -->|"3. returns"| ReturnedObj["Ready Dog object"]
```

> **Deep Dive (Optional / Skim for Now):** Why does `__new__` exist if `__init__` handles setup? Because immutable objects like `str` or `tuple` cannot be modified after creation! By the time `__init__` runs, the object already exists. If you want a custom uppercase string subclass, you must transform the value inside `__new__`:
> ```python
> class UpperStr(str):
>     def __new__(cls, value: str):
>         return super().__new__(cls, value.upper())
>
> s = UpperStr("hello")
> print(s)  # HELLO
> ```

---

### 3.4 Instance Attributes vs. Class Attributes

**Everyday Analogy:**
- A **class attribute** is like the **company-wide Wi-Fi password** posted on the office wall—every employee shares that single value.
- An **instance attribute** is like each employee's **personal desk mug**—Alice's mug is blue, Bob's mug is green, and changing Alice's mug doesn't affect Bob's.

**Technical Definition:**
- **Class attributes** are defined directly inside the `class` body (outside methods). They live on the class object (`MyClass.__dict__`) and are shared across all instances.
- **Instance attributes** are usually assigned on `self` inside `__init__` (e.g., `self.name = name`). They live on each individual instance (`instance.__dict__`).
- **Lookup rule:** When you read `obj.attr`, Python checks `obj.__dict__` first (assuming no data descriptor on the class—see Chapter 3). If not found, it falls back to `type(obj).__dict__` (the class).
- **Shadowing trap:** Assigning `obj.class_attr = new_val` does **not** change the class attribute—it creates a new *instance* attribute on `obj` that shadows the class attribute! Worse, mutating a mutable class attribute (like `list.append()`) affects **all** instances.

```python
class Employee:
    company = "Acme Corp"  # Class attribute (shared)
    all_skills = []        # DANGER: mutable class attribute!

    def __init__(self, name: str) -> None:
        self.name = name   # Instance attribute (unique per instance)

alice = Employee("Alice")
bob = Employee("Bob")

print(alice.company, bob.company)  # Acme Corp Acme Corp

# Shadowing: creates an instance attribute ONLY on alice
alice.company = "Beta Inc"
print(alice.company)    # Beta Inc (from alice.__dict__)
print(bob.company)      # Acme Corp (still from Employee.__dict__)
print(Employee.company) # Acme Corp

# Mutable class attribute bug:
alice.all_skills.append("Python")
print(bob.all_skills)   # ['Python']  <-- Bob got Alice's skill!
```

---

### 3.5 Methods and `self`

**Everyday Analogy:** Imagine a fleet of identical delivery robots. When you press the "Deliver" button on Robot #7, how does the shared `deliver()` program know *which* robot's battery and cargo bay to use? Python automatically passes Robot #7 itself as the very first argument, and by universal convention we name that parameter **`self`**.

**Technical Definition:**
- A **method** is a function defined inside a `class` body.
- When you call `obj.method(arg1)`, Python automatically translates it to `ClassName.method(obj, arg1)`.
- **`self`** is not a Python keyword—it's a strong PEP 8 convention for the first parameter of an instance method, representing the instance on which the method was called.

```python
class Counter:
    def __init__(self, start: int = 0) -> None:
        self.count = start

    def increment(self, step: int = 1) -> None:
        self.count += step

c = Counter(10)
c.increment(5)          # Python binds `self` to `c`
print(c.count)          # 15

# Proof that c.increment(5) is syntactic sugar:
Counter.increment(c, 5) # Exact same call!
print(c.count)          # 20
```

---

### 3.6 `@classmethod` and `@staticmethod`

**Everyday Analogy:**
- **Instance method (`self`)**: A mechanic tuning **one specific car** (`my_car.tune()`). Needs the car instance.
- **`@classmethod` (`cls`)**: A **car factory** producing a car from a special order form (`Car.from_vin("1HGCM...")`). Needs the class blueprint (`cls`), not an existing car.
- **`@staticmethod` (neither `self` nor `cls`)**: A **unit converter chart** taped to the factory wall (`Car.km_to_miles(100)`). Logically related to cars, but doesn't need any car or the blueprint.

**Technical Definition:**
- **`@classmethod`**: Receives the **class** (`cls`) as its first argument instead of an instance. Commonly used for **alternative constructors** (factory methods) and accessing/modifying class-level state. Works cleanly with inheritance because `cls` is the actual subclass called.
- **`@staticmethod`**: Receives **no** automatic first argument (`self` or `cls`). It behaves like a plain function namespaced inside the class for organizational clarity.

```python
from datetime import date

class Person:
    def __init__(self, name: str, age: int) -> None:
        self.name = name
        self.age = age

    @classmethod
    def from_birth_year(cls, name: str, birth_year: int):
        """Alternative constructor using birth year."""
        age = date.today().year - birth_year
        return cls(name, age)  # Calls cls(...) so subclasses work too!

    @staticmethod
    def is_adult(age: int) -> bool:
        """Pure utility helper grouped under Person."""
        return age >= 18

p = Person.from_birth_year("Grace", 1995)
print(p.name, p.age)           # Grace 31 (depending on current year)
print(Person.is_adult(20))     # True
```

---

### 3.7 Properties (`@property`, setters, deleters)

**Everyday Analogy:** Think of a car's **speedometer and gas pedal**. You don't open the hood and manually spin the engine shaft (`car._rpm = 9000`). You read `car.speed` like a simple number, and if you try to set `car.speed = -50`, a safety governor rejects it. Properties let you expose **method logic** (validation, lazy computation) using **plain attribute syntax** (`obj.attr`).

**Technical Definition:**
- **`@property`** turns a method into a **getter** accessed like an attribute (`obj.temp`, no parentheses).
- **`@<name>.setter`** defines what happens when you assign (`obj.temp = 25`), allowing validation or side effects.
- **`@<name>.deleter`** defines what happens when you run `del obj.temp`.
- If you define only `@property` without a setter, the attribute becomes **read-only** (assigning raises `AttributeError`).

```python
class Celsius:
    def __init__(self, temperature: float = 0.0) -> None:
        self.temperature = temperature  # Triggers the setter right away!

    @property
    def temperature(self) -> float:
        return self._temperature

    @temperature.setter
    def temperature(self, value: float) -> None:
        if value < -273.15:
            raise ValueError("Temperature below absolute zero is impossible!")
        self._temperature = float(value)

    @temperature.deleter
    def temperature(self) -> None:
        print("Resetting temperature...")
        self._temperature = 0.0

    @property
    def fahrenheit(self) -> float:
        """Computed read-only property."""
        return (self._temperature * 9 / 5) + 32

t = Celsius(25)
print(t.temperature)   # 25.0
print(t.fahrenheit)    # 77.0
# t.temperature = -300 # Raises ValueError!
del t.temperature      # Resetting temperature...
```

---

### 3.8 `__repr__` and `__str__`

**Everyday Analogy:**
- **`__repr__`** is the **engineer's spec label** on the back of a TV (`SonyTV(model='X90L', inches=65)`). Unambiguous, exact, and ideally valid Python code you could paste to recreate the object.
- **`__str__`** is the **storefront display tag** (`65" Sony X90L Smart TV`). Clean, friendly, and meant for end users.

**Technical Definition:**
- **`__repr__(self) -> str`**: Official string representation for developers, debugging, `repr(obj)`, and interactive REPL output. Also used when an object is inside a container (like `[obj1, obj2]`).
- **`__str__(self) -> str`**: Informal, human-friendly representation used by `str(obj)`, `print(obj)`, and f-strings (`f"{obj}"`).
- **Fallback rule:** If `__str__` is not defined, Python falls back to `__repr__`. Because of this, **always implement `__repr__` first**; add `__str__` only if you want prettier user-facing output.

```python
class Point:
    def __init__(self, x: float, y: float) -> None:
        self.x = x
        self.y = y

    def __repr__(self) -> str:
        return f"Point(x={self.x!r}, y={self.y!r})"

    def __str__(self) -> str:
        return f"({self.x}, {self.y})"

p = Point(3, 4)
print(p)         # (3, 4)                  <-- calls __str__
print(repr(p))   # Point(x=3, y=4)         <-- calls __repr__
print([p])       # [Point(x=3, y=4)]       <-- containers ALWAYS use __repr__!
```

---

### 3.9 Encapsulation by Convention: `_protected` and `__mangled` Names

**Everyday Analogy:** In Python, there are no locked steel vaults—instead, Python uses **social etiquette and warning signs**:
- A single leading underscore (`_balance`) is a **"Staff Only" sign** on a door. You *can* walk through it, but you're told: *"Internal detail—do not touch from outside unless you know what you're doing."*
- A double leading underscore (`__secret`) is like **putting a custom prefix tag on your locker** (`_ClassName__secret`) so a child class doesn't accidentally overwrite your locker with one of the same name.

**Technical Definition:**
- **`_name` (single underscore):** Convention for "internal/protected". Python does not block access, though `from module import *` skips top-level `_names`.
- **`__name` (double leading underscore, no trailing double underscore):** Triggers **name mangling**. Python automatically rewrites `self.__name` inside class `Foo` to `self._Foo__name`. Its primary purpose is **preventing accidental attribute collisions in subclasses**, not cryptographic security.

```python
class Wallet:
    def __init__(self, owner: str) -> None:
        self.owner = owner          # Public
        self._currency = "USD"      # Protected by convention
        self.__pin = "1234"         # Name-mangled to _Wallet__pin

w = Wallet("Ada")
print(w._currency)       # USD (works, but discouraged outside class)
# print(w.__pin)         # AttributeError: 'Wallet' object has no attribute '__pin'
print(w._Wallet__pin)    # 1234 (still accessible if you know the mangled name!)
```

---

### 3.10 `__slots__`

**Everyday Analogy:** Normally, every Python instance carries a **flexible backpack (`__dict__`)** where you can stuff any new attribute at any time (`obj.whatever = 123`). That backpack is convenient, but if you're creating **1,000,000 tiny `Point(x, y)` objects**, carrying a dictionary backpack on every single point wastes a huge amount of RAM. **`__slots__`** replaces the backpack with a **fixed, molded tray** that has exact cutouts *only* for `x` and `y`.

**Technical Definition:**
- Defining `__slots__ = ("x", "y")` on a class tells Python **not** to create a per-instance `__dict__` (or `__weakref__`, covered in Chapter 5, unless `"__weakref__"` is included).
- **Benefits:** Significantly lower memory footprint per instance and slightly faster attribute access.
- **Trade-offs:** You cannot add arbitrary new attributes at runtime (`AttributeError`), and subclasses must also define `__slots__` (otherwise they get a `__dict__` again).

```python
class SlottedPoint:
    __slots__ = ("x", "y")

    def __init__(self, x: float, y: float) -> None:
        self.x = x
        self.y = y

p = SlottedPoint(1.0, 2.0)
print(p.x, p.y)      # 1.0 2.0
# print(p.__dict__)  # AttributeError: 'SlottedPoint' object has no attribute '__dict__'
# p.z = 3.0          # AttributeError: 'SlottedPoint' object has no attribute 'z'
```

---

### 3.11 Dataclasses (`field`, `frozen`, `slots`, `kw_only`, `__post_init__`)

**Everyday Analogy:** Writing `__init__`, `__repr__`, and `__eq__` by hand for every data-holding class is like hand-typing the same 20-line address label every time you mail a package. **`@dataclass`** is a **rubber stamp** that automatically writes `__init__`, `__repr__`, and `__eq__` for you from your type-annotated attributes!

**Technical Definition:**
`dataclasses.dataclass` (standard library) is a class decorator that inspects class-level type annotations and generates boilerplate dunder methods. Key options:
- **`field(default_factory=list)`**: Required for mutable defaults (never write `items: list = []` in a dataclass—Python raises `ValueError` to save you from the shared-mutable-default bug!).
- **`frozen=True`**: Makes instances **immutable** (attempting `obj.x = 2` raises `FrozenInstanceError`) and auto-generates `__hash__` so instances can live in `set`s or as `dict` keys.
- **`slots=True`** (Python 3.10+): Automatically generates `__slots__` for memory savings.
- **`kw_only=True`** (Python 3.10+): Requires all fields (or specific `field(kw_only=True)`) to be passed by keyword, preventing argument-order bugs.
- **`__post_init__(self)`**: Hook called automatically right after the generated `__init__`, ideal for validation or derived fields.

```python
from dataclasses import dataclass, field

@dataclass(frozen=True, slots=True, kw_only=True)
class OrderItem:
    sku: str
    quantity: int
    unit_price: float
    tags: list[str] = field(default_factory=list)

    def __post_init__(self) -> None:
        if self.quantity <= 0:
            raise ValueError("quantity must be positive")

    @property
    def total(self) -> float:
        return self.quantity * self.unit_price

item = OrderItem(sku="KB-01", quantity=2, unit_price=49.99)
print(item)        # OrderItem(sku='KB-01', quantity=2, unit_price=49.99, tags=[])
print(item.total)  # 99.98
# item.quantity = 5  # FrozenInstanceError!
```

---

### 3.12 `attrs` Awareness

**Everyday Analogy:** If `@dataclass` is the reliable factory sedan built into Python's standard library, **`attrs`** is the pro-level sports car that inspired it.

**Technical Definition:**
- **`attrs`** (third-party package, `import attrs`) predated Python's `dataclasses` and directly inspired PEP 557.
- You'll see `@attrs.define` and `@attrs.frozen` in many production codebases (especially older or high-validation projects).
- **When to know it:** `attrs` offers extra features out of the box—like built-in validators (`validators.instance_of`, `validators.gt(0)`), automatic converters (`converter=int`), and `on_setattr` hooks—while `dataclasses` is zero-dependency and built into Python.

```python
# Quick taste of attrs (requires `pip install attrs`):
# import attrs
#
# @attrs.frozen
# class Config:
#     port: int = attrs.field(validator=attrs.validators.gt(0))
#     host: str = "localhost"
```

---

### 3.13 Classes Are Objects; `type` as the Default Metaclass

**Everyday Analogy:** A blueprint builds a house. But **who prints the blueprint**? A **drafting machine**. In Python, a class is a blueprint for instances—and **`type`** is the drafting machine (the **metaclass**) that creates class objects themselves!

**Technical Definition:**
- In Python, **classes are first-class objects** at runtime: you can store them in variables, pass them to functions, attach attributes to them, and inspect them with `type(MyClass)`.
- Calling `type(obj)` with **1 argument** returns the object's class.
- Calling `type(name, bases, dict)` with **3 arguments** dynamically creates a brand-new class object!
- **`type`** is Python's default **metaclass** (a class whose instances are classes).

> **Deep Dive (Optional / Skim for Now):**
> Every `class Foo: ...` statement is really syntactic sugar that executes the class body in a temporary namespace and then calls `type("Foo", (), namespace)` to construct the `Foo` object in memory.
> ```python
> class Dog:
>     species = "Canis familiaris"
>
> print(type(Dog))  # <class 'type'>
>
> # Dynamically creating the exact same class using 3-arg type():
> DynamicDog = type("DynamicDog", (), {"species": "Canis familiaris"})
> d = DynamicDog()
> print(d.species)  # Canis familiaris
> ```
> You will rarely write custom metaclasses in day-to-day backend code (`__init_subclass__` or class decorators handle 95% of use cases cleanly), but understanding that `type` builds classes explains how ORMs (like SQLAlchemy/Django) and Pydantic work under the hood.
>
> **Preview:** You can hook into subclass creation cleanly with `def __init_subclass__(cls, **kwargs):`, or customize class construction itself with a custom metaclass (`class Meta(type):`). You'll see both patterns in the phase capstone!

---

### 3.14 Enums (`Enum`, `IntEnum`, `StrEnum`, `Flag`, `auto`)

**Everyday Analogy:** Instead of using magic strings like `"pending"`, `"PENDING"`, or `"pendng"` (a typo waiting to crash at 2 AM), an **Enum** is a **locked multiple-choice dropdown**: only valid, named choices exist.

**Technical Definition:**
The `enum` module provides fixed sets of symbolic constants:
- **`Enum`**: Base class. Members are compared by identity (`Status.OPEN is Status.OPEN`), not as raw strings or ints.
- **`IntEnum`**: Subclass of `int` and `Enum`; members can be compared directly with integers (useful for legacy integer codes).
- **`StrEnum`** (Python 3.11+): Subclass of `str` and `Enum`; members *are* strings (e.g., `str(Role.ADMIN) == "admin"`, great for JSON/APIs and databases).
- **`Flag`** (and `IntFlag`): Supports bitwise combinations (`|`, `&`, `~`) for permission masks (combining or checking on/off switches).
- **`auto()`**: Automatically assigns values (integers for `Enum`/`IntEnum`, powers of 2 for `Flag`, lowercase member name for `StrEnum`).

```python
from enum import Enum, IntEnum, StrEnum, Flag, auto

class OrderStatus(Enum):
    PENDING = auto()     # 1
    SHIPPED = auto()     # 2
    DELIVERED = auto()   # 3

class HttpStatus(IntEnum):
    OK = 200
    NOT_FOUND = 404

class Role(StrEnum):
    ADMIN = auto()       # "admin"
    EDITOR = auto()      # "editor"

class Permission(Flag):
    READ = auto()        # 1
    WRITE = auto()       # 2
    EXECUTE = auto()     # 4

user_perms = Permission.READ | Permission.WRITE
print(Permission.READ in user_perms)  # True
print(Role.ADMIN == "admin")          # True (StrEnum!)
print(HttpStatus.OK == 200)           # True (IntEnum!)
```

---

## 4. How It Works Under the Hood

When you create a class and an instance, Python builds two separate objects in memory, each with its own `__dict__` namespace (unless `__slots__` is used). The instance holds a hidden pointer (`__class__`) to its class.

```mermaid
flowchart LR
    subgraph Instance["Instance: alice (BankAccount)"]
        I_CLS["__class__ pointer"]
        I_DICT["alice.__dict__: {'owner': 'Alice', 'balance': 100.0}"]
    end

    subgraph ClassObj["Class Object: BankAccount"]
        C_META["__class__ -> type"]
        C_DICT["BankAccount.__dict__: {'bank_name': 'PyBank', 'deposit': function, '__init__': function}"]
    end

    I_CLS -->|"points to"| ClassObj
    C_META -->|"created by"| TYPE["Built-in Metaclass: type"]
```

When Python evaluates `alice.deposit(50)`:
1. Python checks `alice.__dict__` for `"deposit"` — not found.
2. Python follows `alice.__class__` to `BankAccount.__dict__` — finds the function `deposit`.
3. Because `deposit` is a function (a descriptor, covered in Chapter 3), Python wraps it into a **bound method** (also covered in Chapter 3) with `self` pre-filled as `alice`, and calls `deposit(alice, 50)`.

---

## 5. Step-by-Step Code Examples

Let's combine `__init__`, class attributes, `@property`, `@classmethod`, `@staticmethod`, `__repr__`, `__str__`, and `StrEnum` into a clean, realistic **Task Tracker** model.

```python
from enum import StrEnum, auto


class Priority(StrEnum):
    LOW = auto()
    MEDIUM = auto()
    HIGH = auto()


class Task:
    # Class attribute: tracks total tasks created across all instances
    total_created: int = 0

    def __init__(self, title: str, priority: Priority = Priority.MEDIUM) -> None:
        self.title = title              # Calls @title.setter for validation!
        self.priority = priority
        self._completed = False         # Protected by convention
        Task.total_created += 1

    @property
    def title(self) -> str:
        return self._title

    @title.setter
    def title(self, value: str) -> None:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Task title cannot be empty")
        self._title = cleaned

    @property
    def completed(self) -> bool:
        return self._completed

    def mark_done(self) -> None:
        self._completed = True

    @classmethod
    def urgent(cls, title: str) -> "Task":  # Quotes = forward reference (class isn't finished yet; auto-deferred in Python 3.14 via PEP 649, Ch 4)
        """Factory method for high-priority tasks."""
        return cls(title=title, priority=Priority.HIGH)

    @staticmethod
    def is_valid_title(text: str) -> bool:
        return bool(text and text.strip())

    def __repr__(self) -> str:
        return (
            f"Task(title={self._title!r}, priority={self.priority!r}, "
            f"completed={self._completed!r})"
        )

    def __str__(self) -> str:
        box = "[x]" if self._completed else "[ ]"
        return f"{box} ({self.priority.upper()}) {self._title}"


# Step-by-step usage:
t1 = Task("  Write unit tests  ")
t2 = Task.urgent("Fix production outage")
t1.mark_done()

print(t1)                     # [x] (MEDIUM) Write unit tests
print(repr(t2))               # Task(title='Fix production outage', priority=<Priority.HIGH: 'high'>, completed=False)
print(Task.total_created)     # 2
print(Task.is_valid_title(""))  # False
```

---

## 6. Common Beginner Mistakes

1. **Forgetting `self` in a method definition:**
   ```python
   class Greeter:
       def say_hi():  # Missing `self`!
           print("Hi!")
   Greeter().say_hi()  # TypeError: Greeter.say_hi() takes 0 positional arguments but 1 was given
   ```
   **Fix:** Always include `self` as the first parameter of instance methods (or use `@staticmethod` if no instance is needed).

2. **Using a mutable default in a class attribute or `__init__` parameter:**
   ```python
   class Bag:
       items = []  # Shared across ALL Bag instances!
   ```
   **Fix:** Initialize mutable attributes inside `__init__` (`self.items = []`) or use `field(default_factory=list)` in a `@dataclass`.

3. **Returning a value from `__init__`:**
   `__init__` only initializes `self`; returning anything other than `None` raises `TypeError: __init__() should return None`.

4. **Infinite recursion inside `@property` setters:**
   ```python
   @property
   def age(self):
       return self.age  # BUG: calls the property getter forever -> RecursionError!
   ```
   **Fix:** Store the backing value in a private-by-convention attribute like `self._age`.

5. **Confusing `class` body execution time with instance time:**
   Code directly inside `class Foo:` runs **once** when the class is defined, not each time `Foo()` is instantiated.

---

## 7. Real-World Usage

- **Web Frameworks & APIs (FastAPI, Django, SQLAlchemy):** Database models, request/response schemas, and configuration objects are classes—often using `@dataclass`, Pydantic `BaseModel`, or `Enum`/`StrEnum` for status codes and roles.
- **High-Throughput Services:** Using `__slots__` (or `@dataclass(slots=True)`) on millions of parsed log records, AST nodes, or financial ticks can cut memory usage by 40–60%.
- **Alternative Constructors (`@classmethod`):** Standard library classes use this everywhere—`dict.fromkeys()`, `datetime.fromtimestamp()`, `Path.home()`.

---

## 8. Quick Cheat Sheet

| Concept | Syntax / Example | Purpose |
| :--- | :--- | :--- |
| Class & Instance | `class Dog:` / `d = Dog()` | Blueprint vs. created object |
| Initializer | `def __init__(self, x):` | Sets initial attributes on `self` |
| Constructor | `def __new__(cls, *a):` | Allocates & returns the new instance |
| Class vs Instance attr | `Dog.legs = 4` vs `self.name = "Rex"` | Shared on class vs. unique per instance |
| Instance method | `def bark(self):` | Operates on one instance (`self`) |
| Class method | `@classmethod def from_x(cls):` | Factory method receiving class (`cls`) |
| Static method | `@staticmethod def helper():` | Utility function inside class namespace |
| Property | `@property` / `@x.setter` | Computed/validated attribute access |
| Representations | `__repr__` / `__str__` | Dev debug string / user display string |
| Convention privacy | `_internal` / `__mangled` | "Staff only" / subclass collision guard |
| Memory optimization | `__slots__ = ("a", "b")` | Drops per-instance `__dict__` |
| Dataclass | `@dataclass(frozen=True, slots=True)` | Auto-generates boilerplate dunders |
| Metaclass | `type(name, bases, ns)` | Default factory that creates classes |
| Enums | `Enum`, `IntEnum`, `StrEnum`, `Flag`, `auto` | Fixed, safe named constants |

---

## 9. Practice Exercises

### Exercise 1: Validated `BankAccount` with `@property` and `@classmethod`
Create a `BankAccount` class with:
- `owner` (str) and `_balance` (float, default `0.0`).
- A `@property` for `balance` (read-only! Trying `acc.balance = 999` should fail).
- `deposit(amount)` and `withdraw(amount)` methods that raise `ValueError` on non-positive amounts or insufficient funds.
- A `@classmethod` `from_starting_bonus(cls, owner, bonus)` that creates an account with `bonus` already deposited.
- A clean `__repr__` and `__str__`.

<details>
<summary>Show Solution</summary>

```python
class BankAccount:
    def __init__(self, owner: str, balance: float = 0.0) -> None:
        if balance < 0:
            raise ValueError("Initial balance cannot be negative")
        self.owner = owner
        self._balance = float(balance)

    @property
    def balance(self) -> float:
        return self._balance

    def deposit(self, amount: float) -> None:
        if amount <= 0:
            raise ValueError("Deposit amount must be positive")
        self._balance += amount

    def withdraw(self, amount: float) -> None:
        if amount <= 0:
            raise ValueError("Withdrawal amount must be positive")
        if amount > self._balance:
            raise ValueError("Insufficient funds")
        self._balance -= amount

    @classmethod
    def from_starting_bonus(cls, owner: str, bonus: float = 25.0) -> "BankAccount":  # Forward reference (see Ch 4 / PEP 649)
        return cls(owner=owner, balance=bonus)

    def __repr__(self) -> str:
        return f"BankAccount(owner={self.owner!r}, balance={self._balance!r})"

    def __str__(self) -> str:
        return f"{self.owner}'s Account: ${self._balance:.2f}"
```

</details>

### Exercise 2: Immutable `FeatureFlags` with `@dataclass` and `Flag`
Define a `Feature(Flag)` enum with `DARK_MODE`, `BETA_SEARCH`, and `EXPORT_CSV` using `auto()`. Then create a `@dataclass(frozen=True, slots=True, kw_only=True)` named `UserSession` with `user_id: int`, `features: Feature`, and `tags: list[str] = field(default_factory=list)`. Use `__post_init__` to ensure `user_id > 0`.

<details>
<summary>Show Solution</summary>

```python
from dataclasses import dataclass, field
from enum import Flag, auto


class Feature(Flag):
    DARK_MODE = auto()
    BETA_SEARCH = auto()
    EXPORT_CSV = auto()


@dataclass(frozen=True, slots=True, kw_only=True)
class UserSession:
    user_id: int
    features: Feature = Feature(0)
    tags: list[str] = field(default_factory=list)

    def __post_init__(self) -> None:
        if self.user_id <= 0:
            raise ValueError("user_id must be positive")


session = UserSession(
    user_id=42,
    features=Feature.DARK_MODE | Feature.EXPORT_CSV,
)
print(Feature.DARK_MODE in session.features)  # True
```

</details>

---

## 10. Mastery Checkpoint

Before moving to Chapter 2, verify you can answer these without looking back:
1. What is the difference between `__new__` and `__init__`, and why must `__init__` return `None`?
2. Why is `items = []` dangerous as a class attribute, and how do you fix it in regular classes vs. `@dataclass`?
3. When should you choose `@classmethod` over `@staticmethod`?
4. How do `__repr__` and `__str__` differ, and which one does Python use inside a `list`?
5. What does `__slots__` save you, and what flexibility does it trade away?
6. What is the difference between `Enum`, `IntEnum`, `StrEnum`, and `Flag`?

---

> **Next:** [Chapter 2: OOP Principles in Python →](./ch02-oop-principles-in-python.md)
