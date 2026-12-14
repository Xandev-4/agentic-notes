# Chapter 6: Metaclasses, Descriptors and Metaprogramming

> **Navigation:** [← Chapter 5: Functional Patterns and Context Managers](./ch05-functional-patterns-and-context-managers.md) | [Phase 3 Home](./README.md) | [Chapter 7: Collections, Data Structures and Binary Data →](./ch07-collections-data-structures-and-binary-data.md)

---

## 1. Introduction

**Metaprogramming** simply means **writing code that reads, creates, or modifies other code** (usually classes and functions) at runtime. If you have ever wondered how Django turns a plain Python class into a database table, how Pydantic validates JSON from a few type annotations, or how `@dataclass` writes `__init__` and `__repr__` for you automatically—the answer is **metaprogramming**.

Because metaprogramming sits at a higher level of abstraction, it can feel mysterious at first. This chapter demystifies it step by step:
- First, you will see that **classes themselves are just objects**, built by Python's built-in class factory `type`.
- Next, you will learn the modern, beginner-friendly hooks (`__init_subclass__`, `__set_name__`, descriptors, and class decorators) that solve **90% of real-world problems** without needing a custom metaclass.
- Then, you will explore **metaclasses** (`__prepare__`, `__new__`, `__call__`), `ABCMeta`, `inspect`, `typing.get_type_hints`, proxies, monkey patching, and `ast` code generation—plus **when to avoid metaprogramming** altogether.

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **OOP and Inheritance** (Phase 2, Chapters 1 & 2) — classes, instances, `super()`, `isinstance()`, `issubclass()`, and MRO.
- **The Python Data Model** (Phase 2, Chapter 3) — `__new__` vs `__init__`, `__getattr__` vs `__getattribute__`, and the descriptor protocol (`__get__`, `__set__`).
- **Closures & Decorators** (Phase 2, Chapter 7) — function decorators and `@functools.wraps`.
- **Import System & AST basics** ([Chapter 4](./ch04-modules-packages-and-import-system.md)) — how Python compiles and executes modules.

---

## 3. Simple Point-by-Point Explanations

### 3.1 Classes Are Objects Created by `type`

**Everyday Analogy:** Think of an **instance** (like `my_car`) as a **car**, and a **class** (`class Car`) as the **car factory** that builds cars. Now ask: *who builds the car factory itself?* A **factory-for-factories**! In Python, that factory-for-factories is **`type`**.

**Technical Definition (Python 3.13 / 3.14):** In Python, a `class` statement is not a compile-time-only declaration—it is an **executable statement** that constructs a `type` object in memory at runtime. Just as `Car()` creates an instance of `Car`, `type(...)` creates the `Car` class object itself:

```python
class Car:
    wheels = 4

my_car = Car()

print(type(my_car))  # <class '__main__.Car'>
print(type(Car))     # <class 'type'>
print(type(type))    # <class 'type'>  (type is its own metaclass!)
```

Because `Car` is an object, you can pass it to functions, store it in a dict, attach attributes to it (`Car.country = "JP"`), or create it dynamically.

---

### 3.2 `type(name, bases, namespace)`

**Everyday Analogy:** Calling `type` with 3 arguments is like handing a **construction crew** three things:
1. A sign for the building (`name`),
2. Which older buildings to inherit wiring from (`bases`), and
3. A blueprint dictionary of rooms and tools (`namespace`).

**Technical Definition (Python 3.13 / 3.14):** `type` has two forms:
- **1-argument form:** `type(obj)` returns the class of `obj`.
- **3-argument form:** `type(name, bases, namespace)` dynamically constructs and returns a new class object:
  - `name`: `str` — the class name (`__name__`).
  - `bases`: `tuple[type, ...]` — base classes (`__bases__`), e.g. `(object,)` or `()`.
  - `namespace`: `dict[str, Any]` — attributes and methods of the class body.

```python
def honk(self) -> str:
    return f"{self.brand} goes beep!"

# Equivalent to: class Truck: wheels = 6; def honk(self): ...
Truck = type("Truck", (), {"wheels": 6, "honk": honk})

t = Truck()
t.brand = "Volvo"
print(t.wheels, t.honk())  # 6 Volvo goes beep!
```

---

### 3.3 Metaclasses: `__prepare__`, `__new__`, `__call__`

**Everyday Analogy:** A **custom metaclass** is a **custom factory-for-factories**. Suppose you want *every* new car factory built in your company to automatically have a safety inspection checklist, use a special blueprint notebook, and control how cars roll off the assembly line. You subclass `type` to customize how classes are created and called.

**Technical Definition (Python 3.13 / 3.14):** A **metaclass** is a subclass of `type` specified via `class MyClass(metaclass=MyMeta):`. Three methods control its lifecycle:

1. **`__prepare__(mcs, name, bases, **kwargs)`** *(classmethod, optional)*:
   - Runs **before** the class body executes.
   - Must return a mapping (usually a `dict` or custom `dict` subclass) that serves as the local namespace while Python executes the class body. Useful for detecting duplicate attribute definitions or recording definition order/metadata.
2. **`__new__(mcs, name, bases, namespace, **kwargs)`**:
   - Runs **after** the class body finishes.
   - Receives the populated `namespace` dictionary, can inspect/modify/validate attributes, and calls `super().__new__(mcs, name, bases, namespace)` to actually allocate and return the new class object.
3. **`__call__(cls, *args, **kwargs)`**:
   - Runs when **someone instantiates the class** (`MyClass(x)`), *not* when the class is defined!
   - Controls how instances are created (by default, `type.__call__` calls `cls.__new__` and then `cls.__init__`). Ideal for Singletons, instance caching, or intercepting construction.

> **Deep Dive (Optional / Skim for Now):**
> ```python
> class StrictMeta(type):
>     @classmethod
>     def __prepare__(mcs, name, bases, **kwargs):
>         # Return a dict that forbids redefining the same attribute twice
>         class NoDuplicateDict(dict):
>             def __setitem__(self, key, value):
>                 if key in self:
>                     raise TypeError(f"Duplicate definition of {key!r} in {name}")
>                 super().__setitem__(key, value)
>         return NoDuplicateDict()
>
>     def __new__(mcs, name, bases, namespace, **kwargs):
>         # Inject a class attribute or validate methods
>         ns = dict(namespace)
>         ns["_created_by"] = "StrictMeta"
>         return super().__new__(mcs, name, bases, ns)
>
>     def __call__(cls, *args, **kwargs):
>         print(f"Instantiating {cls.__name__}...")
>         return super().__call__(*args, **kwargs)
> ```

---

### 3.4 `__init_subclass__`

**Everyday Analogy:** Instead of building a whole custom factory-for-factories (metaclass), imagine a **parent class with a built-in welcome desk**: every time a child class inherits from it, the parent's `__init_subclass__` automatically runs to register or validate the new child.

**Technical Definition (Python 3.13 / 3.14):** Introduced in **PEP 487 (Python 3.6+)**, `__init_subclass__(cls, **kwargs)` is an automatic classmethod on a base class that Python calls **every time a subclass is created**. It replaces ~80% of use cases that previously required a metaclass (like plugin registries, required class attributes, or keyword arguments in `class Child(Base, role="admin"):`).

```python
class Plugin:
    registry: dict[str, type["Plugin"]] = {}

    def __init_subclass__(cls, *, plugin_name: str, **kwargs) -> None:
        super().__init_subclass__(**kwargs)
        cls.registry[plugin_name] = cls

class AuthPlugin(Plugin, plugin_name="auth"):
    pass

class CachePlugin(Plugin, plugin_name="cache"):
    pass

print(Plugin.registry)  # {'auth': <class 'AuthPlugin'>, 'cache': <class 'CachePlugin'>}
```

---

### 3.5 `__set_name__`

**Everyday Analogy:** When you move an unmarked smart thermostat into a wall slot named `living_room_temp`, the wall automatically whispers to the thermostat: *"By the way, your name is `'living_room_temp'`."*

**Technical Definition (Python 3.13 / 3.14):** Also from **PEP 487**, if a class attribute (typically a descriptor) defines `__set_name__(self, owner, name)`, Python calls it automatically right after the owning class `owner` is created, passing the attribute name string `name`. Before `__set_name__`, descriptors had to be passed their own name twice (`age = PositiveInt("age")`) or discovered by a metaclass!

```python
class PositiveInt:
    def __set_name__(self, owner: type, name: str) -> None:
        self.private_name = f"_{name}"

    def __get__(self, obj, objtype=None):
        if obj is None:  # when accessed on the class itself, not an instance
            return self
        return getattr(obj, self.private_name)

    def __set__(self, obj, value: int) -> None:
        if not isinstance(value, int) or value <= 0:
            raise ValueError(f"{self.private_name[1:]} must be a positive int")
        setattr(obj, self.private_name, value)

class Product:
    price = PositiveInt()  # No need to repeat "price"!
```

---

### 3.6 Descriptors Revisited

**Everyday Analogy:** A **smart power outlet** sitting inside a class. Whenever someone reads (`obj.x`), writes (`obj.x = 5`), or deletes (`del obj.x`) that attribute, the outlet intercepts the request and runs custom validation, lazy computation, or database loading.

**Technical Definition (Python 3.13 / 3.14):** Remember from Phase 2, Chapter 3:
- **Data descriptor** (defines `__set__` or `__delete__`, usually with `__get__`): takes **highest priority** in attribute lookup—even above `obj.__dict__`! (`property` is a data descriptor).
- **Non-data descriptor** (defines only `__get__`): `obj.__dict__` takes priority over it—used for **methods**, `classmethod`, `staticmethod`, and `functools.cached_property`.

Descriptors + `__set_name__` are the backbone of ORMs (Django fields, SQLAlchemy `Column`/`mapped_column`) and validation libraries.

---

### 3.7 Class Decorators vs Metaclasses

**Everyday Analogy:**
- A **class decorator** is like **customizing a finished car** after it leaves the factory (adding racing stripes or swapping tires).
- A **metaclass** is **redesigning the factory itself**—and every child factory that inherits from it.

| Feature | Class Decorator (`@dec`) | Metaclass (`metaclass=M`) |
| :--- | :--- | :--- |
| **When it runs** | *After* the class is already created | *During* class creation (`__prepare__` / `__new__`) |
| **Inheritance** | Does **not** automatically apply to subclasses | **Automatically** inherited by all subclasses |
| **Composition** | Easy to stack (`@dec1` `@dec2`) | Hard—combining two metaclasses causes `TypeError: metaclass conflict` |
| **Best for** | `@dataclass`, registering a single class, adding methods | Framework-wide DSLs, `ABCMeta`, custom `__call__` or `__prepare__` |

**Rule of thumb:** Prefer **class decorators** or **`__init_subclass__`** first; reach for a **metaclass** only when you truly need inheritance-wide control over `__prepare__`, `__new__`, or `__call__`.

---

### 3.8 `__getattr__`-Based Proxies

**Everyday Analogy:** A **personal assistant** standing in front of a busy executive. If you ask the assistant for their own badge (`proxy.name`), they answer directly. If you ask for anything else (`proxy.send_email()`), the assistant doesn't have it, so `__getattr__` kicks in and forwards the request to the executive (`self._target`).

**Technical Definition (Python 3.13 / 3.14):** `__getattr__(self, name)` is called **only as a fallback** when normal attribute lookup (`__getattribute__`, instance `__dict__`, class, MRO) fails. This makes it ideal for **lazy proxies**, **wrappers**, and **RPC/API clients**:

```python
class LoggingProxy:
    def __init__(self, target: object) -> None:
        self._target = target

    def __getattr__(self, name: str):
        print(f"[PROXY] Accessing {name!r}")
        return getattr(self._target, name)

p = LoggingProxy([1, 2, 3])
p.append(4)   # [PROXY] Accessing 'append'
print(p._target)  # [1, 2, 3, 4]
```

*(Note: Special dunder lookups like `len(p)` or `p[0]` bypass `__getattr__` and look directly on the class `LoggingProxy`, so proxies that forward operators must explicitly delegate dunders like `__len__` or `__getitem__`.)*

---

### 3.9 `ABCMeta` Internals, `__subclasshook__`, and `__instancecheck__`

**Everyday Analogy:** Most clubs check membership by looking at your ID card ("Are you literally a `Duck`?"). `ABCMeta` lets a club use **duck-typing rules**: *"If you can `.quack()` and `.swim()`, you count as a `Duck`, even if you never inherited from `Duck`!"*

**Technical Definition (Python 3.13 / 3.14):** `abc.ABC` uses `abc.ABCMeta` as its metaclass:
- `ABCMeta.__new__` collects all methods marked `@abstractmethod` into `cls.__abstractmethods__` (a `frozenset`). Trying to instantiate a class with a non-empty `__abstractmethods__` raises `TypeError`.
- `ABCMeta` overrides **`__instancecheck__`** and **`__subclasscheck__`** so `isinstance(x, MyABC)` and `issubclass(Sub, MyABC)` support:
  1. **Virtual subclasses** via `MyABC.register(UnrelatedClass)`.
  2. **Structural checks** via `__subclasshook__(cls, subclass)` (which `collections.abc.Sized`, `Iterable`, etc. use to check for `__len__` or `__iter__` without requiring inheritance!).

```python
from abc import ABC, abstractmethod
import types

class Drawable(ABC):
    @abstractmethod
    def draw(self) -> None: ...

    @classmethod
    def __subclasshook__(cls, C: type) -> bool | types.NotImplementedType:
        if cls is Drawable:
            if any("draw" in B.__dict__ for B in C.__mro__):
                return True
        return NotImplemented  # return value (not the NotImplementedError exception)

class Circle:  # Does NOT inherit from Drawable!
    def draw(self) -> None:
        print("O")

print(isinstance(Circle(), Drawable))  # True!
```

*(Note: `NotImplemented` is a special singleton **return value** signaling "fall back to normal subclass/register checks"—do not confuse it with `raise NotImplementedError`, which is an **exception**.)*

---

### 3.10 `inspect` and `typing.get_type_hints`

**Everyday Analogy:** An **X-ray machine** for live Python objects. Instead of guessing what parameters a function takes or what types a class expects, `inspect` and `get_type_hints` scan the object and give you a structured report.

**Technical Definition (Python 3.13 / 3.14):**
- **`inspect.signature(func)`:** Returns a `Signature` object listing every parameter, its kind (`POSITIONAL_ONLY`, `KEYWORD_ONLY`, etc.), default value, and annotation. Also useful: `inspect.getsource()`, `inspect.iscoroutinefunction()`, `inspect.getmembers()`.
- **`typing.get_type_hints(obj, include_extras=False)`:** Resolves type annotations on functions, classes, and modules—crucially **evaluating stringized/deferred annotations** (like `from __future__ import annotations` or PEP 649 lazy annotations in Python 3.14, where annotations are evaluated on demand rather than at class-definition time) into real type objects.

```python
import inspect
from typing import get_type_hints

class User:
    id: int
    name: str

def greet(user: User, excited: bool = False) -> str:
    return f"Hi {user.name}"

print(get_type_hints(User))          # {'id': <class 'int'>, 'name': <class 'str'>}
print(inspect.signature(greet))      # (user: __main__.User, excited: bool = False) -> str
```

---

### 3.11 Dynamic Attribute and Class Creation

**Everyday Analogy:** Building **flat-pack furniture on demand** from a JSON blueprint received over the network—instead of hardcoding every class in `.py` files beforehand.

**Technical Definition (Python 3.13 / 3.14):**
- **Dynamic attributes:** `getattr(obj, name[, default])`, `setattr(obj, name, val)`, `hasattr(obj, name)`, `delattr(obj, name)`.
- **Dynamic classes:** `type(name, bases, namespace)` or `types.new_class(name, bases, kwds, exec_body)` (which properly supports metaclasses and `__prepare__`), or `dataclasses.make_dataclass("Point", [("x", float), ("y", float)])`.

---

### 3.12 Monkey Patching and Its Dangers

**Everyday Analogy:** **Swapping out a car's brake pads while it is driving down the highway.** It might fix an emergency in one place, or it might cause a pile-up somewhere else you didn't expect.

**Technical Definition (Python 3.13 / 3.14):** **Monkey patching** means modifying a class or module at runtime from the outside (e.g., `json.loads = my_custom_loads` or `User.save = mocked_save`).
- **Legitimate use:** Unit testing (`unittest.mock.patch`, pytest `monkeypatch`) where patches are scoped and **automatically undone** after each test.
- **Dangers in production:**
  1. **Silent global side effects:** Every library in the process sees the patch.
  2. **Brittle upgrades:** Patching private internals breaks silently when a dependency updates.
  3. **Hard-to-debug stack traces:** Errors point to patched code that isn't in the source file on disk.

---

### 3.13 `ast` Manipulation and Code Generation

**Everyday Analogy:** Instead of editing a house by painting over the walls (string manipulation), you edit the **architect's 3D CAD blueprint** (`ast`), and then print a brand-new, syntactically guaranteed-valid house from that blueprint.

**Technical Definition (Python 3.13 / 3.14):** Python's `ast` module parses source code into an **Abstract Syntax Tree (AST)**—a tree of Python objects (`ast.Module`, `ast.FunctionDef`, `ast.BinOp`, etc.):
- `ast.parse(source)` → returns an `ast.Module`.
- `ast.NodeTransformer` → subclass to visit and rewrite/replace AST nodes.
- `ast.fix_missing_locations(tree)` → fills in `lineno`/`col_offset` for newly generated nodes.
- `compile(tree, filename="<ast>", mode="exec")` + `exec(...)` → compiles and runs the modified AST, or `ast.unparse(tree)` turns it back into readable Python source code!

> **Deep Dive (Optional / Skim for Now):**
> ```python
> import ast
>
> tree = ast.parse("result = 2 + 3")
>
> class AddToMultiply(ast.NodeTransformer):
>     def visit_Add(self, node: ast.Add):
>         return ast.Mult()  # Swap '+' for '*'
>
> new_tree = ast.fix_missing_locations(AddToMultiply().visit(tree))
> print(ast.unparse(new_tree))  # result = 2 * 3
>
> ns = {}
> exec(compile(new_tree, "<ast>", "exec"), ns)
> print(ns["result"])  # 6
> ```
> Tools like `pytest` (rewriting `assert a == b` to show rich diffs), `flake8`/`ruff` linters, and template engines use `ast` inspection and rewriting under the hood.

---

### 3.14 Case Studies: Django Models, SQLAlchemy, and Pydantic

Real-world Python frameworks combine these exact tools—here is how the "magic" works:

1. **Django Models (`ModelBase` metaclass + Descriptors):**
   - `models.Model` uses `ModelBase` (a custom metaclass). When you write `class Article(models.Model): title = models.CharField(...)`, `ModelBase.__new__` pulls all `Field` descriptors out of the class namespace, builds a `_meta` schema object, registers the model, and attaches descriptors so `article.title` reads/writes the column value cleanly.
2. **SQLAlchemy 2.0 (`DeclarativeBase` + `mapped_column` + Descriptors):**
   - `DeclarativeBase` uses a metaclass (`DeclarativeAttributeIntercept`) + `__init_subclass__` + `typing.get_type_hints` to inspect `Mapped[str]` annotations and `mapped_column()` descriptors, building the SQL table mapping and instrumenting attributes (`InstrumentedAttribute` descriptors) to track dirty state and generate SQL expressions like `User.name == "Alice"`.
3. **Pydantic v2 (`ModelMetaclass` + `get_type_hints` + Rust core):**
   - `BaseModel` uses `ModelMetaclass.__new__` + `typing.get_type_hints` to collect field annotations, defaults, and `Field(...)` metadata, builds a high-speed validation schema in `pydantic-core` (Rust), and attaches `__pydantic_validator__` to the class.

---

### 3.15 When to Avoid Metaprogramming

Tim Peters' **Zen of Python** says: *"Simple is better than complex"* and *"Readability counts."* Avoid metaprogramming when:
1. **A plain function, class, or inheritance works:** Don't write a metaclass to solve a problem a 5-line function or `@dataclass` solves.
2. **Code readability & IDE autocomplete suffer:** Dynamic `setattr` and `__getattr__` proxies hide attributes from static type checkers (`mypy`, `pyright`) and IDE autocomplete.
3. **Debugging becomes a treasure hunt:** If teammates cannot `Ctrl+Click` to a method definition, think twice before generating it dynamically.

> **Famous Quote (Tim Peters):** *"Metaclasses are deeper magic than 99% of users should ever worry about. If you wonder whether you need them, you don't."*

---

## 4. How It Works Under the Hood

### 4.1 Metaclass (`type`) → Class → Instance Creation Chain

When Python executes `class Dog(Animal, metaclass=Meta): ...` and then `d = Dog("Rex")`, here is the exact two-stage pipeline:

```mermaid
flowchart TD
    subgraph Stage1["Stage 1: Class Creation (at import/def time)"]
        A["Python encounters 'class Dog(Animal, metaclass=Meta):'"] --> B["Resolve effective metaclass (Meta)"]
        B --> C["ns = Meta.__prepare__('Dog', (Animal,))"]
        C --> D["Execute class body statements inside ns"]
        D --> E["Dog = Meta.__new__(Meta, 'Dog', (Animal,), ns)"]
        E --> F["Call Animal.__init_subclass__(Dog) and descriptor.__set_name__(Dog, attr)"]
    end

    subgraph Stage2["Stage 2: Instance Creation (at 'd = Dog(`Rex`)')"]
        G["Call Meta.__call__(Dog, 'Rex')"] --> H["d = Dog.__new__(Dog, 'Rex')"]
        H --> I["If isinstance(d, Dog): Dog.__init__(d, 'Rex')"]
        I --> J["Return instance d"]
    end

    F --> G
```

Notice the clean separation:
- **Stage 1** runs **once** when the `class` block is executed, producing the `Dog` class object.
- **Stage 2** runs **every time** you call `Dog(...)`, producing a new `Dog` instance `d`.

---

## 5. Step-by-Step Code Examples

### Example 1: A Mini-ORM / Validated Model Using `__init_subclass__`, Descriptors, and `get_type_hints` (Zero Metaclasses!)

```python
from typing import get_type_hints

class TypedField:
    def __init__(self, expected_type: type) -> None:
        self.expected_type = expected_type

    def __set_name__(self, owner: type, name: str) -> None:
        self.name = name
        self.storage = f"_{name}"

    def __get__(self, obj, objtype=None):
        if obj is None:
            return self
        return getattr(obj, self.storage)

    def __set__(self, obj, value) -> None:
        if not isinstance(value, self.expected_type):
            raise TypeError(
                f"{self.name} expected {self.expected_type.__name__}, "
                f"got {type(value).__name__}"
            )
        setattr(obj, self.storage, value)

class SchemaModel:
    def __init_subclass__(cls, **kwargs) -> None:
        super().__init_subclass__(**kwargs)
        hints = get_type_hints(cls)
        cls._fields = tuple(hints.keys())
        for field_name, field_type in hints.items():
            if field_name not in cls.__dict__:
                descriptor = TypedField(field_type)
                descriptor.__set_name__(cls, field_name)
                setattr(cls, field_name, descriptor)

    def __init__(self, **kwargs) -> None:
        for field in self._fields:
            setattr(self, field, kwargs[field])

class User(SchemaModel):
    id: int
    username: str

u = User(id=1, username="alice")
print(u.id, u.username)  # 1 alice
# u.id = "not-an-int"    # TypeError: id expected int, got str
```

### Example 2: Singleton Metaclass via `__call__`

```python
class SingletonMeta(type):
    _instances: dict[type, object] = {}

    def __call__(cls, *args, **kwargs):
        if cls not in SingletonMeta._instances:
            SingletonMeta._instances[cls] = super().__call__(*args, **kwargs)
        return SingletonMeta._instances[cls]

class AppConfig(metaclass=SingletonMeta):
    def __init__(self, env: str = "prod") -> None:
        self.env = env

a = AppConfig("dev")
b = AppConfig("prod")
print(a is b, b.env)  # True dev
```

---

## 6. Common Beginner Mistakes

1. **Writing a custom metaclass when `__init_subclass__` or a class decorator suffices:**
   - *Symptom:* Over-engineered code and `TypeError: metaclass conflict` when mixing with `ABC` or another library's metaclass.
   - *Fix:* Use `__init_subclass__` + `__set_name__` or `@dataclass`/class decorators first.

2. **Forgetting `if obj is None: return self` in Descriptor `__get__`:**
   - *Symptom:* Accessing `MyClass.my_field` on the *class* crashes with `AttributeError: 'NoneType' object has no attribute ...`.
   - *Fix:* Always handle `obj is None` by returning `self`.

3. **Infinite recursion in `__getattr__` or `__setattr__`:**
   - *Symptom:* `RecursionError` when accessing `self._target` inside `__getattr__` before `_target` is set (or assigning `self.x = y` inside `__setattr__`).
   - *Fix:* Use `super().__setattr__(name, value)` or `object.__setattr__(self, ...)` inside `__setattr__`, and ensure `_target` is initialized via `object.__setattr__` if needed:

```python
def __setattr__(self, name: str, value: object) -> None:
    object.__setattr__(self, name, value)  # bypasses custom __setattr__
```

4. **Using `obj.__annotations__` directly instead of `typing.get_type_hints(obj)`:**
   - *Symptom:* Breaks when `from __future__ import annotations` is active because annotations are strings (`"int"`) rather than types (`int`), and misses inherited annotations.
   - *Fix:* Always use `typing.get_type_hints(cls)`.

5. **Monkey-patching in production without cleanup:**
   - *Symptom:* Intermittent, impossible-to-reproduce bugs across unrelated modules.
   - *Fix:* Restrict monkey patching to tests (`unittest.mock.patch` / pytest `monkeypatch`) and use dependency injection or subclassing in production.

---

## 7. Real-World Usage

- **Web Frameworks & ORMs:** Django (`ModelBase`), SQLAlchemy (`DeclarativeBase`), and Pydantic (`ModelMetaclass`) use metaclasses, descriptors, and `get_type_hints` to turn clean class definitions into SQL tables and JSON validators.
- **Plugin Architectures:** Frameworks like pytest, FastAPI extensions, and CLI tools use `__init_subclass__` to auto-register subclasses as soon as a module is imported.
- **Static Analysis & Code Formatters:** `ruff`, `mypy`, `pytest` assertion rewriting, and `black` rely heavily on `ast` parsing and transformation.

---

## 8. Quick Cheat Sheet

| Tool / Hook | When It Runs | Primary Use Case |
| :--- | :--- | :--- |
| `type(name, bases, ns)` | Dynamically on call | Build a class object from scratch |
| `Meta.__prepare__` | Before class body executes | Custom namespace mapping (e.g., duplicate-key checks) |
| `Meta.__new__` | After class body finishes | Inspect/modify class namespace & create class |
| `Meta.__call__` | On `MyClass(...)` | Control instance creation (Singleton, caching) |
| `__init_subclass__` | When a subclass is defined | Auto-registration, subclass validation (prefer over metaclass!) |
| `__set_name__` | Right after owner class creation | Tell a descriptor its attribute name automatically |
| `__get__` / `__set__` | On attribute read / write | Reusable validated/computed attributes (descriptors) |
| Class decorator (`@dec`) | Right after class creation | Modify/wrap a single class (`@dataclass`) |
| `__getattr__` | Fallback when lookup fails | Delegation / lazy proxy objects |
| `ABCMeta` / `__subclasshook__` | `isinstance` / `issubclass` | Abstract base classes & structural duck-typing checks |
| `inspect.signature` / `get_type_hints` | Runtime introspection | Read function parameters & resolved type annotations |
| `ast.parse` / `NodeTransformer` | Source/AST inspection | Linters, code rewriting, safe code generation |

---

## 9. Practice Exercises

1. **Plugin Registry with `__init_subclass__`:** Build an `Exporter` base class where any subclass with `format_name="..."` is automatically registered in `Exporter.formats`. Raise a `TypeError` if two subclasses register the same `format_name`.
2. **Validated Descriptor with `__set_name__`:** Write a `RangeChecked(min_val, max_val)` descriptor using `__set_name__` and test it on a `Sensor` class with `temperature` (`-50` to `150`) and `humidity` (`0` to `100`).
3. **Class Decorator vs Metaclass:** Write a `@freeze_attributes` class decorator that prevents adding new attributes to instances after `__init__` (by wrapping `__setattr__`), and explain why a class decorator is simpler here than a metaclass.
4. **AST Inspector:** Using `ast.parse` and `ast.NodeVisitor`, write a small script that scans a Python source string and prints the names and line numbers of all functions that do not have a docstring.

---

## 10. Mastery Checkpoint

Before moving on, verify you can answer "yes" to every item:
- [ ] I understand that classes are objects created by `type`, and I can create a class dynamically with `type(name, bases, namespace)`.
- [ ] I can trace the two-stage lifecycle of a metaclass (`__prepare__` → `__new__` for class creation, `__call__` for instantiation).
- [ ] I know how `__init_subclass__` and `__set_name__` replace most custom metaclasses cleanly.
- [ ] I can choose between class decorators, `__init_subclass__`, and metaclasses, and explain why metaclasses are rarely needed.
- [ ] I understand `__getattr__`-based proxies, `ABCMeta` (`__subclasshook__`, `__instancecheck__`), `inspect.signature`, and `typing.get_type_hints`.
- [ ] I know the risks of monkey patching, how `ast` manipulation works at a high level, and when to avoid metaprogramming.

---

> **Next:** [Chapter 7: Collections, Data Structures and Binary Data →](./ch07-collections-data-structures-and-binary-data.md)
