# Chapter 6: Classes, Dataclasses and Typed OOP

> **Navigation:** [← Chapter 5: Advanced Typing](./ch05-advanced-typing.md) | [Phase 5 Home](./README.md) | [Chapter 7: Runtime Validation with Pydantic →](./ch07-runtime-validation-with-pydantic.md)

---

## 1. Introduction

Object-oriented Python is full of subtle traps for static type checkers:
- Is `timeout: int = 30` on a class a **shared class constant** or an **instance attribute default**?
- How do you make a `@dataclass` immutable, memory-efficient, keyword-only, or sortable?
- When should you choose an **`ABC`** (Abstract Base Class) versus a **`Protocol`**?
- How do you type a **mixin** that calls `self.id` without inheriting from the target class, or a **descriptor** that behaves differently on a class vs. an instance?

This chapter shows you how to write clean, idiomatic, fully typed object-oriented Python using modern Python 3.13/3.14 features.

By the end of this chapter, you will know how to:
- Distinguish **`ClassVar`** from instance attributes and type **`__slots__`**.
- Master **`@dataclass`** options: `field`, `frozen`, `slots`, `kw_only`, `InitVar`, `__post_init__`, `order`, and `unsafe_hash`.
- Recognize **`attrs`** and **`msgspec.Struct`** in typed codebases.
- Type **`Enum`**, **`StrEnum`**, **`IntEnum`**, and **`Literal`**.
- Choose between **ABCs** (nominal) and **Protocols** (structural) and use **structural subtyping in practice**.
- Write **generic base classes**, **`typing.NamedTuple`**, **typed mixins**, **typed `__init_subclass__`**, and **typed properties & descriptors**.

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **Chapters 1–5 of Phase 5** — `Protocol`, `Self`, `@override`, PEP 695 generics (`class Box[T]`), and `dataclass_transform`.
- **Object-Oriented Python** (Phase 2) — classes, inheritance, `@property`, and dunder methods (`__init__`, `__hash__`).

---

## 3. Simple Point-by-Point Explanations

### 3.1 Typing Class Attributes (`ClassVar` vs. Instance Attribute)

**Everyday Analogy: Classroom Whiteboard vs. Student Notebook**
In a classroom:
- A **class attribute** (`ClassVar`) is written on the **shared whiteboard** at the front of the room. Every student sees the exact same value, and you shouldn't overwrite it on an individual student's notebook.
- An **instance attribute** is written in each student's **personal notebook** (`self.name`).

In Python, writing `max_retries: int = 3` directly inside a class body is ambiguous:
- In a **regular class**, type checkers treat `max_retries: int = 3` as an *instance attribute with a default*, unless you mark it `ClassVar[int]`.
- In a **`@dataclass`**, `ClassVar[int]` is **excluded** from `__init__`—it stays on the class only!

```python
from dataclasses import dataclass
from typing import ClassVar


@dataclass
class RetryPolicy:
    max_retries: int = 3                   # Instance attribute (in __init__)
    default_timeout: ClassVar[float] = 5.0 # Shared class constant (NOT in __init__)


policy = RetryPolicy(max_retries=5)
print(RetryPolicy.default_timeout)  # 5.0
# policy.default_timeout = 10.0     # Type checker error: cannot assign to ClassVar on instance!
```

---

### 3.2 `__slots__` and Typing

**Everyday Analogy: A Molded Tool Tray vs. a Backpack**
By default, every Python object carries a flexible `dict` (`__dict__`) so you can attach new attributes at any time—like tossing random items into a backpack. `__slots__` replaces `__dict__` with a **molded tool tray** that holds *only* the exact slots you declare, saving significant memory when creating millions of objects.

To type `__slots__` on a regular class, annotate the attributes on the class body *and* list their names in `__slots__`:

```python
class Point2D:
    __slots__ = ("x", "y")
    x: float
    y: float

    def __init__(self, x: float, y: float) -> None:
        self.x = x
        self.y = y


p = Point2D(1.5, 2.5)
# p.z = 3.0  # Blocked by BOTH type checker and runtime AttributeError!
```

Even better: for `@dataclass(slots=True)` (Python 3.10+), Python generates `__slots__` automatically from your typed fields!

---

### 3.3 Dataclasses: `field`, `frozen`, `slots`, `kw_only`, `InitVar`, `__post_init__`

**Everyday Analogy: A Smart Assembly Kit**
Instead of hand-writing `__init__`, `__repr__`, and `__eq__` for every data class, `@dataclass` builds them from your type annotations:

- **`field(default_factory=list)`**: Prevents the classic mutable-default bug (sharing one list across all instances). `field(repr=False, compare=False)` hides sensitive fields (like tokens) from logs and equality checks.
- **`frozen=True`**: Makes the instance immutable (raises `FrozenInstanceError` on mutation) and automatically generates `__hash__` so you can put instances in a `set` or use them as `dict` keys.
- **`slots=True`**: Uses `__slots__` under the hood for lower RAM and faster attribute access.
- **`kw_only=True`**: Forces callers to pass fields by name (`Order(id=1, total=50)`), preventing positional argument mix-ups and making inheritance with default fields painless.
- **`InitVar[T]` + `__post_init__`**: An `InitVar` is a **setup-only ingredient**—passed into `__init__` and forwarded to `__post_init__`, then discarded so it is *not* stored as an attribute on `self`.

```python
from dataclasses import InitVar, dataclass, field


@dataclass(frozen=True, slots=True, kw_only=True)
class UserAccount:
    username: str
    raw_password: InitVar[str]  # Setup-only: NOT stored on self!
    password_hash: str = field(init=False, repr=False)
    roles: list[str] = field(default_factory=list, compare=False)

    def __post_init__(self, raw_password: str) -> None:
        if len(raw_password) < 8:
            raise ValueError("Password too short")
        # Because frozen=True, __post_init__ uses object.__setattr__
        object.__setattr__(self, "password_hash", f"hashed:{raw_password}")


acct = UserAccount(username="alice", raw_password="supersecret")
print(acct.username)       # "alice"
# print(acct.raw_password) # AttributeError + Type error: InitVar is not stored!
```

---

### 3.4 Dataclass Ordering and Hashing (`order=True`, `unsafe_hash`)

- **`order=True`**: Generates `<`, `<=`, `>`, `>=` comparing fields from top to bottom like a tuple. You can use `sort_index: int = field(init=False, repr=False)` or `field(compare=False)` to control sort order.
- **`unsafe_hash=True`**: By default, a mutable dataclass (`frozen=False, eq=True`) sets `__hash__ = None` because mutating an object after inserting it into a `dict` or `set` corrupts the hash table! Only use `unsafe_hash=True` in rare cases where you need hashing on a non-frozen class and guarantee you will not mutate its compared fields. Prefer `frozen=True` whenever possible.

```python
from dataclasses import dataclass, field


@dataclass(order=True, frozen=True)
class PriorityTask:
    priority: int
    title: str = field(compare=False)


tasks = [PriorityTask(3, "Docs"), PriorityTask(1, "Fix outage")]
print(sorted(tasks))  # [PriorityTask(priority=1, title='Fix outage'), ...]
```

---

### 3.5 `attrs` and `msgspec` Awareness

Two popular third-party alternatives to `dataclasses` are worth recognizing in modern Python backends:

1. **`attrs` (`@attrs.define`, `@attrs.frozen`):** The library that originally inspired Python's `dataclasses`. It uses `slots=True` by default, supports built-in converters/validators, and works with `mypy`/`pyright` via PEP 681 (`dataclass_transform`).
2. **`msgspec` (`msgspec.Struct`):** A C-extension library for ultra-fast typed structs and zero-copy JSON/MessagePack parsing & validation—often 5–10x faster than standard `dataclasses` + `json` for high-throughput APIs, and also typed natively via `dataclass_transform`.

---

### 3.6 Enum Typing (`Enum`, `StrEnum`, `IntEnum`, `Literal`)

**Everyday Analogy: Traffic Light Signals**
A traffic light cannot be `"kinda-orange"`—it is strictly `RED`, `YELLOW`, or `GREEN`.

- **`Enum`**: General named constants (members are *not* equal to raw strings/ints).
- **`StrEnum` (Python 3.11+)**: Each member *is* also a `str`, making it effortless for JSON/DB serialization while keeping strict Enum type checking!
- **`IntEnum`**: Each member *is* also an `int` (useful for exit codes or bit flags).
- **`Literal["pending", "paid"]`**: Lighter weight than an `Enum` when you just want a few allowed string values without creating a class—great for function parameters, though `StrEnum` is cleaner when you need methods or shared constants across modules.

```python
from enum import StrEnum
from typing import assert_never


class OrderStatus(StrEnum):
    PENDING = "pending"
    PAID = "paid"
    CANCELLED = "cancelled"


def status_badge(status: OrderStatus) -> str:
    match status:
        case OrderStatus.PENDING:
            return "Awaiting payment"
        case OrderStatus.PAID:
            return "Confirmed"
        case OrderStatus.CANCELLED:
            return "Cancelled"
        case _:
            assert_never(status)
```

---

### 3.7 ABCs vs. Protocols

**Everyday Analogy: Club Membership Card vs. "Can You Do the Job?"**
- **ABC (Nominal Subtyping):** Like a private club—you only belong if you explicitly signed the membership form (`class StripeGateway(PaymentGateway):`).
- **Protocol (Structural Subtyping):** Like hiring a freelance photographer—you don't care what school they graduated from, only that they have a `.take_photo()` method with the right signature.

```mermaid
flowchart TB
    subgraph Nominal["ABC (Nominal Subtyping)"]
        A["ABC: PaymentGateway"] -->|"Explicitly inherits"| B["StripeGateway(PaymentGateway)"]
        C["ThirdPartyPay (no inheritance)"] -.->|"Rejected by type checker"| A
    end

    subgraph Structural["Protocol (Structural Subtyping)"]
        P["Protocol: Chargeable"] -.->|"Has .charge() method"| S1["StripeGateway"]
        P -.->|"Has .charge() method"| S2["ThirdPartyPay (no inheritance)"]
    end
```

**Rule of thumb:**
- Use **`Protocol`** for **interfaces** (especially across module boundaries or when working with third-party classes you cannot modify).
- Use **`ABC`** when you want to **share concrete helper methods** in the base class or enforce subclassing at runtime when a class is instantiated.

---

### 3.8 Generic Base Classes

With PEP 695 (Python 3.12+), you can define generic base classes cleanly without manually declaring `TypeVar`:

```python
from abc import ABC, abstractmethod


class Repository[T](ABC):
    @abstractmethod
    def get(self, item_id: int) -> T | None: ...

    @abstractmethod
    def save(self, item: T) -> None: ...


class User:
    def __init__(self, user_id: int, name: str) -> None:
        self.user_id = user_id
        self.name = name


class UserRepository(Repository[User]):
    def __init__(self) -> None:
        self._store: dict[int, User] = {}

    def get(self, item_id: int) -> User | None:
        return self._store.get(item_id)

    def save(self, item: User) -> None:
        self._store[item.user_id] = item
```

Notice how `UserRepository` locks `T` to `User`, so `repo.get(1)` automatically returns `User | None`!

---

### 3.9 Typed Properties and Descriptors

> **Deep Dive (Optional / Skim for Now):** Most of the time, `@property` is all you need. Custom descriptors (`__get__`/`__set__`) are mainly used in ORMs and validation frameworks, where `@overload` handles the difference between accessing `MyClass.field` vs. `instance.field`.

Typing `@property` is straightforward—annotate the getter's return type, and annotate the setter's `value` parameter:

```python
class Temperature:
    def __init__(self, celsius: float) -> None:
        self._celsius = celsius

    @property
    def celsius(self) -> float:
        return self._celsius

    @celsius.setter
    def celsius(self, value: float) -> None:
        if value < -273.15:
            raise ValueError("Below absolute zero")
        self._celsius = value
```

For a **typed descriptor**, use `@overload` on `__get__`:
- When accessed on the **class** (`instance is None`), it returns the descriptor itself (`Self`).
- When accessed on an **instance**, it returns the underlying value type `T`.
- `owner: type[object]` represents the class object itself (e.g., `Product`), rather than an instance of it.

```python
from typing import Self, overload


class PositiveInt:
    def __set_name__(self, owner: type[object], name: str) -> None:
        self._storage_name = f"_{name}"

    @overload
    def __get__(self, instance: None, owner: type[object]) -> Self: ...

    @overload
    def __get__(self, instance: object, owner: type[object]) -> int: ...

    def __get__(self, instance: object | None, owner: type[object]) -> Self | int:
        if instance is None:
            return self
        val: int = getattr(instance, self._storage_name)
        return val

    def __set__(self, instance: object, value: int) -> None:
        if value <= 0:
            raise ValueError("Must be positive")
        setattr(instance, self._storage_name, value)


class Product:
    quantity = PositiveInt()

    def __init__(self, quantity: int) -> None:
        self.quantity = quantity
```

---

### 3.10 `typing.NamedTuple`

`typing.NamedTuple` creates an **immutable tuple subclass** with named attributes, default values, and full type annotations. Unlike `@dataclass(frozen=True)`, a `NamedTuple` can be unpacked (`x, y = point`) and uses minimal memory because it is a tuple at runtime.

```python
from typing import NamedTuple


class Coordinate(NamedTuple):
    lat: float
    lon: float
    label: str = "Unknown"


hq = Coordinate(37.422, -122.084, "Googleplex")
lat, lon, label = hq  # Tuple unpacking works!
```

---

### 3.11 Mixins and Typing

**Everyday Analogy: A Snap-On Bluetooth Module**
A mixin is a small helper class (like `AuditMixin` or `JsonMixin`) that adds extra methods to another class. The catch: the mixin often accesses attributes like `self.id` that belong to the *host* class, not the mixin itself!

If you write `self.id` inside `AuditMixin` without telling the type checker, `mypy` and `pyright` will complain: `"AuditMixin" has no attribute "id"`.

**The clean fix:** Use a `Protocol` (or `self: HasId` annotation on the mixin method) to declare what the host class must provide:

```python
from typing import Protocol


class HasId(Protocol):
    id: int


class AuditMixin:
    def audit_tag(self: HasId) -> str:
        return f"record:{self.id}"


class Invoice(AuditMixin):
    def __init__(self, id: int) -> None:
        self.id = id


inv = Invoice(101)
print(inv.audit_tag())  # "record:101" — type-checked cleanly!
```

---

### 3.12 Typed `__init_subclass__`

**Everyday Analogy: A Registration Desk for New Subclasses**
Whenever someone defines a subclass of `Plugin`, Python automatically calls `Plugin.__init_subclass__`—perfect for registering handlers or plugins without complex metaclasses.

Annotate `cls` (implicitly `type[Self]` or `type[Plugin]`), any custom keyword arguments, and `**kwargs: Any` forwarded to `super().__init_subclass__(**kwargs)`. Below, `type["EventHandler"]` means the class object itself (not an instance), and `"EventHandler"` is in quotes as a forward reference because `EventHandler` is still being defined inside its own class body:

```python
from typing import Any


class EventHandler:
    registry: dict[str, type["EventHandler"]] = {}

    def __init_subclass__(cls, *, event_name: str, **kwargs: Any) -> None:
        super().__init_subclass__(**kwargs)
        EventHandler.registry[event_name] = cls


class UserCreatedHandler(EventHandler, event_name="user.created"):
    pass
```

---

### 3.13 Structural Subtyping in Practice

In real backend architectures, **structural subtyping (`Protocol`)** shines when you want your business logic to stay 100% decoupled from databases, caches, or third-party SDKs. Your service defines the `Protocol` it needs; any class with matching methods satisfies it—no inheritance required!

```python
from typing import Protocol


class KeyValueStore(Protocol):
    def get(self, key: str) -> str | None: ...
    def set(self, key: str, value: str) -> None: ...


class InMemoryStore:
    def __init__(self) -> None:
        self._data: dict[str, str] = {}

    def get(self, key: str) -> str | None:
        return self._data.get(key)

    def set(self, key: str, value: str) -> None:
        self._data[key] = value


def cache_user_theme(store: KeyValueStore, user_id: int, theme: str) -> None:
    store.set(f"theme:{user_id}", theme)


mem = InMemoryStore()
cache_user_theme(mem, 42, "dark")  # Works even though InMemoryStore never inherits KeyValueStore!
```

---

## 4. How It Works Under the Hood

- **`@dataclass`** inspects `__annotations__` at class creation time and dynamically synthesizes `__init__`, `__repr__`, `__eq__`, and (optionally) `__hash__` and ordering methods. Because `ClassVar[T]` and `InitVar[T]` are special markers in `typing` / `dataclasses`, `@dataclass` skips `ClassVar` when building `__init__`, and passes `InitVar` to `__post_init__` without storing it as a field.
- **`Protocol`** checks compatibility **statically** (at type-check time) by comparing method signatures and attribute types. Unless you decorate a `Protocol` with `@runtime_checkable`, `isinstance(obj, MyProtocol)` raises `TypeError`—and even with `@runtime_checkable`, Python only checks that method *names* exist, not their parameter types.
- **Descriptors (`__get__` / `__set__`)** are the mechanism behind `@property`, `staticmethod`, `classmethod`, and SQLAlchemy columns. Overloading `__get__` for `instance: None` vs. `instance: object` mirrors Python's own descriptor protocol.

---

## 5. Step-by-Step Code Examples

Let's combine **ABCs/Protocols**, **generic base classes**, **`@dataclass(frozen=True, slots=True, kw_only=True)`**, **`StrEnum`**, and **`ClassVar`** in a clean, decoupled notification system:

```python
from dataclasses import dataclass, field
from enum import StrEnum
from typing import ClassVar, Protocol


class Channel(StrEnum):
    EMAIL = "email"
    SMS = "sms"


@dataclass(frozen=True, slots=True, kw_only=True)
class Notification:
    recipient: str
    message: str
    channel: Channel
    tags: tuple[str, ...] = field(default=())


class Notifier(Protocol):
    def send(self, note: Notification) -> bool: ...


class ConsoleNotifier:
    prefix: ClassVar[str] = "[NOTIFY]"

    def send(self, note: Notification) -> bool:
        print(f"{self.prefix} ({note.channel}) -> {note.recipient}: {note.message}")
        return True


def dispatch_welcome(notifier: Notifier, email: str) -> bool:
    note = Notification(
        recipient=email,
        message="Welcome aboard!",
        channel=Channel.EMAIL,
    )
    return notifier.send(note)


dispatch_welcome(ConsoleNotifier(), "alice@example.com")
```

---

## 6. Common Beginner Mistakes

1. **Forgetting `ClassVar` on class constants:** Writing `count: int = 0` on a regular class tells type checkers every instance has a `count` attribute. Use `ClassVar[int] = 0` for shared class state.
2. **Using mutable defaults in `@dataclass`:** `items: list[str] = []` raises `ValueError` at runtime. Always use `items: list[str] = field(default_factory=list)`.
3. **Mutating a `frozen=True` dataclass inside `__post_init__` with `self.x = ...`:** This raises `FrozenInstanceError`. Use `object.__setattr__(self, "x", value)`.
4. **Assuming `@runtime_checkable` checks argument types:** `isinstance(x, MyProtocol)` only checks that attributes/methods exist by name—it never validates their parameter or return types at runtime.
5. **Accessing `self.id` in a mixin without typing `self`:** Annotate `self: HasIdProtocol` on mixin methods so type checkers know what the host class provides.

---

## 7. Real-World Usage

- **Domain Models & DTOs:** `@dataclass(frozen=True, slots=True, kw_only=True)` is the gold standard for internal domain events, value objects, and config snapshots in Python 3.10+ services.
- **Hexagonal / Clean Architecture:** `Protocol` defines repository and gateway ports (`EmailSender`, `PaymentGateway`), while concrete adapters (`SendGridSender`, `FakeEmailSender` in tests) satisfy them structurally without coupling.
- **High-Throughput APIs:** `msgspec.Struct` and `attrs` appear frequently in performance-critical microservices and async workers.
- **Enums & Exhaustiveness:** `StrEnum` + `match` + `assert_never` ensures every status or state transition is handled explicitly.

---

## 8. Quick Cheat Sheet

| Concept | Syntax / Tool | When to Use |
| :--- | :--- | :--- |
| Shared class constant | `rate: ClassVar[float] = 1.5` | Value belongs to the class, not instances |
| Memory-efficient class | `@dataclass(slots=True)` or `__slots__` | Many instances, prevent dynamic attributes |
| Immutable & hashable dataclass | `@dataclass(frozen=True)` | Value objects, dict keys, sets |
| Setup-only init argument | `secret: InitVar[str]` + `__post_init__` | Validate/transform input without storing it |
| String-compatible enum | `class Status(StrEnum): ...` | Fixed choices that serialize cleanly to JSON |
| Nominal interface | `class Base(ABC): ...` | Share concrete methods or enforce inheritance |
| Structural interface | `class Port(Protocol): ...` | Decouple dependencies, duck typing with safety |
| Typed mixin | `def helper(self: HasId) -> str:` | Mixin depends on attributes of host class |

---

## 9. Practice Exercises

1. **Immutable `OrderItem` Dataclass:** Create a `@dataclass(frozen=True, slots=True, kw_only=True, order=True)` `OrderItem` with `sku: str = field(compare=False)`, `unit_price_cents: int`, `quantity: int`, and a computed `@property` `total_cents -> int`.
2. **Typed Mixin:** Create a `TimestampedProtocol` requiring `created_at: str`, and a `SummaryMixin` with `def summary(self: TimestampedProtocol) -> str`. Attach it to a `BlogPost` class and verify with `mypy` or `pyright`.
3. **Protocol-Based Storage:** Define a `BlobStorage(Protocol)` with `save(self, key: str, data: bytes) -> None` and `load(self, key: str) -> bytes | None`, and implement two independent classes (`MemoryBlobStorage` and `NullBlobStorage`) without inheriting from `BlobStorage`.

---

## 10. Mastery Checkpoint

Before moving on to Chapter 7, make sure you can answer **yes** to every item:

- [ ] Can I explain the difference between `ClassVar[T]` and an instance attribute annotation?
- [ ] Do I know how `field(default_factory=...)`, `frozen=True`, `slots=True`, `kw_only=True`, `InitVar`, `order=True`, and `unsafe_hash=True` work on dataclasses?
- [ ] Can I choose between `StrEnum`, `IntEnum`, `Enum`, and `Literal`?
- [ ] Can I explain when to use an `ABC` (nominal) vs. a `Protocol` (structural)?
- [ ] Can I write a generic base class, a `typing.NamedTuple`, a typed mixin, and a typed `__init_subclass__`?
- [ ] Do I understand how `@property` and `@overload`-ed descriptors (`__get__`) are typed?

---

> **Next:** [Chapter 7: Runtime Validation with Pydantic →](./ch07-runtime-validation-with-pydantic.md)
