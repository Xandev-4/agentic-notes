# Chapter 2: OOP Principles in Python

> **Navigation:** [← Chapter 1: OOP Fundamentals](./ch01-oop-fundamentals.md) | [Phase 2 Home](./README.md) | [Chapter 3: The Python Data Model →](./ch03-the-python-data-model.md)

---

## 1. Introduction

In Chapter 1, you learned how to build individual classes—your blueprints for objects. Now imagine you are designing an entire software system: an e-commerce platform with `User`, `AdminUser`, `GuestUser`, `CreditCardPayment`, `PayPalPayment`, and `ShoppingCart`. If you copy-paste shared logic into every class, your codebase becomes a fragile tangle.

This chapter covers the **core principles of Object-Oriented Programming** and how Python puts its own idiomatic spin on them. While languages like Java or C++ enforce rigid interfaces and strict access modifiers, Python favors **flexibility, trust, and duck typing**—backed up by powerful tools like `super()`, C3 Method Resolution Order (MRO), `abc.ABC`, `typing.Protocol`, and composition.

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **OOP Fundamentals** ([Chapter 1](./ch01-oop-fundamentals.md)) — classes, instances, `self`, `__init__`, `@property`, `_protected` / `__mangled` naming, and `__repr__`.
- **Functions and arguments** ([Phase 1, Chapter 10](../phase-01-programming-fundamentals/ch10-functions.md)) — `*args` and `**kwargs` forwarding.

---

## 3. Simple Point-by-Point Explanations

### 3.1 Encapsulation

**Everyday Analogy:** Think of a **coffee machine**. Inside, there's a high-pressure boiler, a water pump, and heating coils. You don't manually wire the heating coil to make an espresso—you press the **"Brew"** button on the outside. The machine **encapsulates** its messy internal parts behind a safe, simple control panel.

**Technical Definition:**
**Encapsulation** is bundling an object's data (state) and the methods that manipulate it together, while hiding internal implementation details behind a clean public interface.
- In Python, we use `@property` (for validation) and `_protected` naming conventions rather than strict `private` keywords.
- Benefits: Prevents callers from putting an object into an invalid state and lets you change internal storage later without breaking callers.

```python
class Thermostat:
    def __init__(self, target_c: float = 21.0) -> None:
        self._target_c = target_c  # Internal state

    @property
    def target_c(self) -> float:
        return self._target_c

    def set_temperature(self, value: float) -> None:
        if not 10.0 <= value <= 32.0:
            raise ValueError("Safe thermostat range is 10°C to 32°C")
        self._target_c = value
```

---

### 3.2 Abstraction

**Everyday Analogy:** Think of a **TV remote control**. You press the **Volume Up** button and the TV gets louder. You don't need to know whether the TV uses infrared LEDs, Bluetooth, or internal DSP chips—the remote **abstracts away** the complexity and exposes only *what* it does, not *how*.

**Technical Definition:**
**Abstraction** means exposing only essential, high-level operations to the user while hiding complex underlying mechanics.
- Encapsulation is *hiding the internal state/wiring*; Abstraction is *providing a simplified conceptual model* (e.g., `payment_gateway.charge(amount)` instead of 40 lines of HTTP signing and TLS retries).

---

### 3.3 Inheritance and `super()`

**Everyday Analogy:** In a **family tree**, a child inherits traits from a parent—like eye color or last name—without having to re-invent them, while also developing their own unique skills.

**Technical Definition:**
- **Inheritance** allows a **child class** (subclass) to reuse and extend attributes and methods from a **parent class** (base/superclass) using `class Child(Parent):`.
- **`super()`** returns a temporary proxy object that delegates method calls to the next class in the **Method Resolution Order (MRO)**—usually the parent class—so you don't hardcode `Parent.__init__(self, ...)` by name.
- Check relationships with `issubclass(Child, Parent)` and `isinstance(obj, Parent)`.

```python
class Animal:
    def __init__(self, name: str) -> None:
        self.name = name

    def speak(self) -> str:
        return "..."

class Dog(Animal):
    def __init__(self, name: str, breed: str) -> None:
        super().__init__(name)  # Delegates name setup to Animal.__init__
        self.breed = breed

    def bark(self) -> str:
        return f"{self.name} says Woof!"

rex = Dog("Rex", "Labrador")
print(rex.bark())                  # Rex says Woof!
print(isinstance(rex, Animal))     # True
print(issubclass(Dog, Animal))     # True
```

---

### 3.4 Method Overriding

**Everyday Analogy:** A general **"Employee"** handbook says `calculate_bonus()` returns 5% of salary. For a **"SalesManager"**, the company overrides that rule with a specialized formula that includes commission.

**Technical Definition:**
**Method overriding** occurs when a subclass defines a method with the **exact same name** as a method in its parent class, replacing (or extending via `super()`) the parent's behavior.

```python
class Notification:
    def send(self, message: str) -> str:
        return f"[Generic] {message}"

class EmailNotification(Notification):
    def send(self, message: str) -> str:
        base = super().send(message)  # Optionally reuse parent logic
        return f"EMAIL -> {base}"

n = EmailNotification()
print(n.send("Welcome!"))  # EMAIL -> [Generic] Welcome!
```

---

### 3.5 Polymorphism and Duck Typing

**Everyday Analogy:** Think of a **universal power outlet** or a **Play button**. Whether you plug in a lamp, a toaster, or a laptop charger, the outlet works the same way. Or as the famous saying goes:
> *"If it walks like a duck and quacks like a duck, then it must be a duck."*

**Technical Definition:**
- **Polymorphism** ("many forms") means different classes can be used interchangeably through the same interface (e.g., calling `.area()` on `Circle`, `Rectangle`, or `Triangle`).
- **Duck Typing** is Python's dynamic style of polymorphism: Python doesn't care *what class* an object inherits from—it only cares whether the object **has the required method or attribute** at runtime.

```python
class FileLogger:
    def write(self, msg: str) -> None:
        print(f"Writing to file: {msg}")

class MemoryLogger:
    def __init__(self) -> None:
        self.logs: list[str] = []

    def write(self, msg: str) -> None:
        self.logs.append(msg)

def process_order(logger) -> None:
    # Works with ANY object that has a .write(msg) method!
    logger.write("Order #101 processed")

process_order(FileLogger())
process_order(MemoryLogger())
```

---

### 3.6 Multiple Inheritance

**Everyday Analogy:** A **smartphone** is both a **Phone** (can make calls) and a **Camera** (can take photos). It inherits capabilities from *two* parents at once.

**Technical Definition:**
Python supports **multiple inheritance**, where a class lists more than one parent: `class SmartPhone(Phone, Camera):`.
While powerful, multiple inheritance introduces a classic question when two parents share a common ancestor (the **Diamond Problem**): *If both `B` and `C` inherit from `A`, and `D` inherits from `(B, C)`, which `greet()` method does `D().greet()` call?*

---

### 3.7 The Method Resolution Order (MRO) and C3 Linearization

**Everyday Analogy:** Imagine asking your parents for permission. You check Mom (`B`) first, then Dad (`C`), and only if neither has an answer do you ask Grandparent (`A`)—never asking Grandparent *before* Dad has had a chance!

**Technical Definition:**
- **Method Resolution Order (MRO)** is the exact, deterministic list of classes Python searches when looking up a method or attribute. You can inspect it anytime with `MyClass.__mro__` or `MyClass.mro()`.
- Python uses the **C3 Linearization** algorithm to compute the MRO. C3 guarantees two crucial rules:
  1. **Local precedence:** Subclasses always appear before their parents, and parents appear in the order listed (`class D(B, C)` checks `B` before `C`).
  2. **Monotonicity:** If class `X` precedes `Y` in one class's MRO, `X` will never suddenly appear *after* `Y` in a subclass's MRO (if an inheritance hierarchy violates this, Python raises `TypeError: Cannot create a consistent method resolution order`).

> **Deep Dive (Optional / Skim for Now):**
> How does C3 linearization compute `L[D]` for `class D(B, C)`?
> `L[D] = [D] + merge(L[B], L[C], [B, C])`
> In the `merge` step, Python picks the **first head** of a list that does **not** appear in the *tail* (any position after index 0) of any other list, removes it from all lists, and repeats.
> For the diamond `A` (root), `B(A)`, `C(A)`, `D(B, C)`:
> - `L[A] = [A, object]`
> - `L[B] = [B, A, object]`
> - `L[C] = [C, A, object]`
> - `L[D] = [D] + merge([B, A, object], [C, A, object], [B, C])`
>   - `B` is not in any tail → pick `B`
>   - `A` *is* in the tail of `[C, A, object]` → skip `A`, check next list: `C` is not in any tail → pick `C`
>   - Now `A` is safe → pick `A`, then `object`.
> - Final MRO: **`[D, B, C, A, object]`**!

---

### 3.8 Cooperative Multiple Inheritance

**Everyday Analogy:** Imagine a **relay race** where every runner passes the baton to the next runner in line (`super()`). If one runner drops the baton (hardcodes `Parent.method(self)` or forgets `super()`), the rest of the team never gets to run!

**Technical Definition:**
In **cooperative multiple inheritance**, every class in the hierarchy calls `super().method(...)` (often forwarding `*args, **kwargs`). Because `super()` follows the **MRO**—not just a single hardcoded parent—each class in the diamond runs **exactly once** in MRO order.

```python
class Base:
    def setup(self) -> None:
        print("Base.setup")

class Left(Base):
    def setup(self) -> None:
        print("Left.setup")
        super().setup()

class Right(Base):
    def setup(self) -> None:
        print("Right.setup")
        super().setup()

class Child(Left, Right):
    def setup(self) -> None:
        print("Child.setup")
        super().setup()

Child().setup()
# Output (follows MRO: Child -> Left -> Right -> Base):
# Child.setup
# Left.setup
# Right.setup
# Base.setup
```

---

### 3.9 Mixins

**Everyday Analogy:** Think of **ice cream toppings** (sprinkles, hot fudge, whipped cream). You don't have a standalone bowl of "sprinkles" as a meal—you *mix them in* to add a specific capability to an existing flavor.

**Technical Definition:**
A **Mixin** is a small, focused class designed **only** to be combined via multiple inheritance to add a single reusable capability (e.g., `JsonSerializableMixin`, `TimestampMixin`, `LoggingMixin`).
- Mixins are **not** meant to be instantiated on their own.
- By convention, their names end with `Mixin` and they are placed **to the left** of the main base class: `class User(JsonMixin, BaseModel):`.

```python
import json

class JsonMixin:
    def to_json(self) -> str:
        return json.dumps(self.__dict__)

class BaseModel:
    pass

class Product(JsonMixin, BaseModel):
    def __init__(self, name: str, price: float) -> None:
        self.name = name
        self.price = price

p = Product("Keyboard", 79.99)
print(p.to_json())  # {"name": "Keyboard", "price": 79.99}
```

---

### 3.10 Abstract Base Classes (`abc.ABC`, `abstractmethod`)

**Everyday Analogy:** A **franchise contract** from a coffee chain says: *"Every store MUST have a `brew_coffee()` counter and a `process_payment()` register. You cannot open a store until you implement both!"*

**Technical Definition:**
An **Abstract Base Class (ABC)** defines a formal contract that subclasses **must** fulfill.
- Inherit from `abc.ABC` and decorate required methods with `@abstractmethod`.
- You **cannot instantiate** an ABC directly (or any subclass that forgets to implement all `@abstractmethod`s)—Python raises `TypeError` at instantiation time.

```python
from abc import ABC, abstractmethod

class PaymentProcessor(ABC):
    @abstractmethod
    def charge(self, amount: float) -> bool:
        """Process a payment and return True on success."""
        ...  # Ellipsis: a valid empty-body placeholder just like pass

class StripeProcessor(PaymentProcessor):
    def charge(self, amount: float) -> bool:
        print(f"Charging ${amount:.2f} via Stripe")
        return True

# PaymentProcessor()  # TypeError: Can't instantiate abstract class PaymentProcessor
s = StripeProcessor()
s.charge(29.99)
```

---

### 3.11 Protocols and Structural Subtyping Introduction

**Everyday Analogy:**
- **ABC (Nominal Subtyping)** is like a **club membership card**: you only get in if you explicitly signed up (`class Foo(MyABC):`).
- **Protocol (Structural Subtyping)** is like a **dress code**: *"We don't care which club you belong to—if you're wearing a suit and tie (have `.read()` and `.close()`), you're in!"*

**Technical Definition:**
`typing.Protocol` (Python 3.8+) brings **static duck typing** to type checkers (like `mypy` and `pyright`).
- Any class that implements the methods/attributes listed in a `Protocol` automatically satisfies it—**without needing to inherit from it**!
- Add `@runtime_checkable` if you also want `isinstance(obj, MyProtocol)` to work at runtime (checks method presence, not signatures).

```python
from typing import Protocol

class Printable(Protocol):
    def render(self) -> str: ...  # Ellipsis: valid empty-body placeholder just like pass

class Invoice:  # Notice: does NOT inherit from Printable!
    def render(self) -> str:
        return "Invoice #42: $100.00"

def print_document(doc: Printable) -> None:
    print(doc.render())

print_document(Invoice())  # Type-checks cleanly AND runs!
```

---

### 3.12 Composition vs. Inheritance

**Everyday Analogy:**
- **Inheritance ("is-a"):** A `SportsCar` **is a** `Car`.
- **Composition ("has-a"):** A `Car` **has an** `Engine`, **has** `Wheels`, and **has a** `Transmission`. You can swap out a `GasEngine` for an `ElectricEngine` without rewriting the `Car`!

**Technical Definition:**
- **Inheritance** creates tight coupling: changes in a parent class can unexpectedly break subclasses (the *fragile base class* problem).
- **Composition** builds complex objects by storing instances of other helper classes as attributes and delegating work to them.
- **Golden rule of OOP design:** *"Favor composition over inheritance."* Use inheritance for true "is-a" specializations; use composition for "has-a" capabilities and swappable strategies.

```python
class Engine:
    def start(self) -> str:
        return "Engine purring..."

class Car:
    def __init__(self, engine: Engine) -> None:
        self.engine = engine  # Composition: Car HAS-A Engine

    def drive(self) -> str:
        return f"{self.engine.start()} Moving forward!"

my_car = Car(Engine())
print(my_car.drive())
```

```mermaid
flowchart LR
    subgraph Inh["Inheritance ('is-a')"]
        ECar["ElectricCar"] -->|"is-a (inherits from)"| BaseCar["Car"]
    end

    subgraph Comp["Composition ('has-a')"]
        CompCar["Car"] -->|"has-a"| Eng["Engine"]
        CompCar -->|"has-a"| Bat["Battery"]
    end
```

---

### 3.13 Aggregation and Association

**Everyday Analogy:** Think about relationships between objects and their lifetimes:
- **Association ("uses-a"):** A `Doctor` treats a `Patient`. Both exist completely independently; neither owns the other.
- **Aggregation ("has-a", weak ownership):** A `Playlist` contains `Song`s. If you delete the `Playlist`, the `Song`s still exist in your music library.
- **Composition ("owns-a", strong ownership):** A `House` contains `Room`s. If you demolish the `House`, the `Room`s cease to exist too.

**Technical Definition:**
- **Association:** A general link where one object interacts with or references another (e.g., passing an object to a method).
- **Aggregation:** A "has-a" relationship where the contained objects are created *outside* the container and can outlive it (e.g., `Team(players=[p1, p2])`).
- **Composition:** A strict "part-of" relationship where the container creates and exclusively owns the lifetime of its parts.

---

### 3.14 Operator Overloading Through Dunder Methods in Practice

**Everyday Analogy:** When you write `a + b` for numbers, Python adds them; for strings, it joins them. **Operator overloading** lets *your* custom classes (like `Money`, `Vector`, or `Matrix`) use `+`, `-`, `==`, `<`, and `len()` naturally too!

**Technical Definition:**
Python maps built-in operators to special **dunder (double-underscore)** methods:
- `+` → `__add__(self, other)`
- `==` → `__eq__(self, other)`
- `<` → `__lt__(self, other)`
- `len(obj)` → `__len__(self)`
- If your `__add__` doesn't recognize the type of `other`, return **`NotImplemented`** (not `raise TypeError`) so Python can try `other.__radd__(self)`! *(Note: `NotImplemented` is a special **return value** for unsupported operations, whereas `NotImplementedError` is an **exception** you `raise`.)*

```python
class Money:
    def __init__(self, amount: int, currency: str = "USD") -> None:
        self.amount = amount  # Stored in cents!
        self.currency = currency

    def __add__(self, other: object) -> "Money":
        if not isinstance(other, Money):
            return NotImplemented
        if self.currency != other.currency:
            raise ValueError("Cannot add different currencies")
        return Money(self.amount + other.amount, self.currency)

    def __eq__(self, other: object) -> bool:
        if not isinstance(other, Money):
            return NotImplemented
        return self.amount == other.amount and self.currency == other.currency

    def __repr__(self) -> str:
        return f"Money({self.amount / 100:.2f} {self.currency})"

m1 = Money(500)
m2 = Money(250)
print(m1 + m2)        # Money(7.50 USD)
print(m1 == Money(500))  # True
```

---

### 3.15 Liskov Substitution Awareness (LSP)

**Everyday Analogy:** If a recipe calls for **"a Bird that can fly"**, and you hand it a **Penguin** (which technically *is a* Bird, but crashes with `NotImplementedError("Penguins can't fly!")` when `.fly()` is called), your substitution broke the kitchen! *(Remember: `NotImplementedError` is an **exception** you `raise`, unlike `NotImplemented`, which is a special **return value**.)*

**Technical Definition:**
The **Liskov Substitution Principle (LSP)**—the "L" in SOLID—states:
> *If `S` is a subtype of `T`, you should be able to replace any `T` with an `S` without breaking the program's correctness or expectations.*
- Classic Python violation: `Square(Rectangle)` where setting `square.width = 5` secretly mutates `height` too, breaking code that expects `rect.width` and `rect.height` to be independent.
- **Rule of thumb:** Never strengthen preconditions or weaken postconditions (don't be pickier about inputs or deliver less than the parent promised), or raise unexpected exceptions in an overridden method.

---

### 3.16 Interfaces by Convention

**Everyday Analogy:** Before formal `ABC`s or `Protocol`s existed in Python, developers agreed on simple **handshake rules**: *"If you want your object to work with `for` loops, give it `__iter__` and `__next__`. If you want it to be file-like, give it `.read()` and `.close()`."*

**Technical Definition:**
**Interfaces by convention** (informal interfaces) are undocumented or docstring-documented expectations that a class implements certain methods without inheriting from a shared base class or `Protocol`.
- Much of Python's standard library (`json`, `pickle`, file-like objects with `.read()`/`.write()`) relies on informal interfaces.
- In modern Python (3.13/3.14), `typing.Protocol` formalizes these informal interfaces so static type checkers can verify them automatically.

---

## 4. How It Works Under the Hood

When `D` inherits from `B` and `C`, and both inherit from `A` (the Diamond Problem), C3 Linearization flattens the graph into a single linear search path:

```mermaid
flowchart TD
    D["Class D (Child)"] -->|"inherits from"| B["Class B (Left)"]
    D -->|"inherits from"| C["Class C (Right)"]
    B -->|"inherits from"| A["Class A (Base)"]
    C -->|"inherits from"| A
    A -->|"inherits from"| OBJ["object (Root)"]

    MRO["Lookup Order (C3 MRO): D -> B -> C -> A -> object"]
```

Notice why `D -> B -> C -> A -> object` is so clever:
1. `B` is checked before `C` (left-to-right order).
2. `A` is **not** checked immediately after `B`—`C` gets its turn first, so `A` only runs **once** at the end!
3. Every `super()` call inside `D`, `B`, or `C` simply steps one node forward along that exact MRO list.

---

## 5. Step-by-Step Code Examples

Let's bring **ABC**, **Protocol**, **Composition**, **Mixins**, and **LSP** together in a clean **Notification Service**.

```python
from abc import ABC, abstractmethod
from typing import Protocol


class TimestampMixin:
    def format_with_tag(self, text: str) -> str:
        return f"[2026-12-11] {text}"


class Transport(Protocol):
    """Structural interface: any object with .deliver(recipient, body) works."""
    def deliver(self, recipient: str, body: str) -> None: ...  # Placeholder body (same as pass)


class ConsoleTransport:  # No inheritance from Transport!
    def deliver(self, recipient: str, body: str) -> None:
        print(f"To {recipient}: {body}")


class Notifier(ABC):
    def __init__(self, transport: Transport) -> None:
        self.transport = transport  # Composition: Notifier HAS-A Transport

    @abstractmethod
    def format_message(self, text: str) -> str: ...

    def notify(self, recipient: str, text: str) -> None:
        formatted = self.format_message(text)
        self.transport.deliver(recipient, formatted)


class AlertNotifier(TimestampMixin, Notifier):
    def format_message(self, text: str) -> str:
        return self.format_with_tag(f"ALERT: {text}")


# Usage:
notifier = AlertNotifier(transport=ConsoleTransport())
notifier.notify("ops@example.com", "CPU usage above 90%")
# Output: To ops@example.com: [2026-12-11] ALERT: CPU usage above 90%
```

---

## 6. Common Beginner Mistakes

1. **Calling `Parent.__init__(self)` instead of `super().__init__()`:**
   Hardcoding the parent name breaks cooperative multiple inheritance and can cause `Base.__init__` to run twice in a diamond. Always use `super()`.

2. **Overusing inheritance when composition is cleaner:**
   Making `class ShoppingCart(list):` inherits *every* list method (`sort`, `reverse`, `clear`) whether you want it or not. Instead, make `ShoppingCart` **have** a `self._items: list[Item] = []` (composition).

3. **Returning `False` (or raising `TypeError`) instead of `NotImplemented` in `__add__` / `__eq__`:**
   ```python
   def __eq__(self, other):
       if not isinstance(other, Money):
           return False  # Slightly rude—prevents other.__eq__ from running!
   ```
   **Fix:** Return `NotImplemented` (the special **return value**, *not* the `NotImplementedError` **exception**) when `other` is an unknown type; Python automatically falls back to `other`'s reflected method or `False` for `==`.

4. **Violating Liskov Substitution in subclasses:**
   If a parent method returns `list[str]`, don't override it to return `None` or raise `NotImplementedError`.

---

## 7. Real-World Usage

- **Django Class-Based Views (CBVs):** Heavily use Mixins (`LoginRequiredMixin`, `PermissionRequiredMixin`) + C3 MRO (`class ProfileView(LoginRequiredMixin, DetailView):`).
- **FastAPI / Pydantic / Typing:** Uses `Protocol` for dependency injection and testing mocks without forcing test doubles to inherit from production base classes.
- **Scientific & Financial Python (`numpy`, `decimal`, `pathlib`):** Operator overloading (`Path("src") / "main.py"`, `vector_a + vector_b`) makes domain code read like natural math.

---

## 8. Quick Cheat Sheet

| Principle / Tool | Key Idea | Python Idiom / Syntax |
| :--- | :--- | :--- |
| Encapsulation | Hide state behind clean methods | `_attr` + `@property` |
| Abstraction | Expose *what*, hide *how* | Clean public methods / `ABC` |
| Inheritance | "Is-a" reuse & extension | `class Dog(Animal):` + `super()` |
| Method Overriding | Replace/extend parent method | Redefine method in child |
| Duck Typing | Care about behavior, not class | Call `obj.method()` directly |
| MRO / C3 | Deterministic lookup order | `Cls.__mro__` / `Cls.mro()` |
| Mixin | Small reusable capability | `class User(JsonMixin, Base):` |
| ABC | Enforce contract at instantiation | `class Base(ABC): @abstractmethod` |
| Protocol | Structural subtyping (static duck typing) | `class Reader(Protocol):` |
| Composition | "Has-a" delegation (preferred!) | `self.engine = Engine()` |
| Operator Overloading | Custom `+`, `==`, `<` | `__add__`, `__eq__`, `NotImplemented` |
| Liskov Substitution | Subclass safely replaces parent | Preserve behavior & contracts |

---

## 9. Practice Exercises

### Exercise 1: Composition + `Protocol` (Swappable Discount Engine)
Create a `DiscountStrategy(Protocol)` with a method `apply(self, total: float) -> float`.
Implement two classes without inheriting from `DiscountStrategy`:
- `NoDiscount` (returns `total` unchanged).
- `PercentageDiscount(percent: float)` (returns `total * (1 - percent / 100)`).
Then create a `Cart` class that takes a `DiscountStrategy` via composition and has a `checkout(subtotal: float) -> float` method.

<details>
<summary>Show Solution</summary>

```python
from typing import Protocol


class DiscountStrategy(Protocol):
    def apply(self, total: float) -> float: ...


class NoDiscount:
    def apply(self, total: float) -> float:
        return total


class PercentageDiscount:
    def __init__(self, percent: float) -> None:
        if not 0 <= percent <= 100:
            raise ValueError("Percent must be between 0 and 100")
        self.percent = percent

    def apply(self, total: float) -> float:
        return round(total * (1 - self.percent / 100), 2)


class Cart:
    def __init__(self, discount: DiscountStrategy) -> None:
        self.discount = discount

    def checkout(self, subtotal: float) -> float:
        return self.discount.apply(subtotal)


print(Cart(NoDiscount()).checkout(100.0))             # 100.0
print(Cart(PercentageDiscount(20)).checkout(100.0))   # 80.0
```

</details>

### Exercise 2: Diamond MRO & Operator Overloading
1. Create a diamond hierarchy `A -> B(A), C(A) -> D(B, C)` where each class defines `ping(self) -> list[str]` using `super().ping()` to append its class name. Print `D().ping()` and `D.mro()`.
2. Create a `Vector2D(x, y)` class supporting `+` (`__add__`) and `==` (`__eq__`), returning `NotImplemented` for non-`Vector2D` operands.

<details>
<summary>Show Solution</summary>

```python
class A:
    def ping(self) -> list[str]:
        return ["A"]

class B(A):
    def ping(self) -> list[str]:
        return ["B"] + super().ping()

class C(A):
    def ping(self) -> list[str]:
        return ["C"] + super().ping()

class D(B, C):
    def ping(self) -> list[str]:
        return ["D"] + super().ping()

print(D().ping())  # ['D', 'B', 'C', 'A']


class Vector2D:
    def __init__(self, x: float, y: float) -> None:
        self.x = x
        self.y = y

    def __add__(self, other: object) -> "Vector2D":
        if not isinstance(other, Vector2D):
            return NotImplemented
        return Vector2D(self.x + other.x, self.y + other.y)

    def __eq__(self, other: object) -> bool:
        if not isinstance(other, Vector2D):
            return NotImplemented
        return self.x == other.x and self.y == other.y

    def __repr__(self) -> str:
        return f"Vector2D({self.x}, {self.y})"

print(Vector2D(1, 2) + Vector2D(3, 4))  # Vector2D(4, 6)
```

</details>

---

## 10. Mastery Checkpoint

Before moving to Chapter 3, verify you can answer these without looking back:
1. How do **encapsulation** and **abstraction** differ, and how does Python implement encapsulation without `private` keywords?
2. Why is `super()` essential in multiple inheritance, and how does C3 Linearization order a diamond `D(B, C)`?
3. What is the difference between an `abc.ABC` (nominal subtyping) and a `typing.Protocol` (structural subtyping)?
4. Why should you usually **favor composition over inheritance**?
5. What is the difference between **association**, **aggregation**, and **composition**?
6. Why should `__add__` and `__eq__` return `NotImplemented` instead of raising `TypeError` for unknown types?

---

> **Next:** [Chapter 3: The Python Data Model →](./ch03-the-python-data-model.md)
