# Chapter 9: Dictionaries and Sets

> **Navigation:** [← Chapter 8: Lists and Tuples](./ch08-lists-and-tuples.md) | [Phase 1 Home](./README.md) | [Chapter 10: Functions →](./ch10-functions.md)

---

## 1. Introduction

Imagine you walk into a massive library with 100,000 books. If the books are piled in a single line (like a Python `list`), finding a specific book means checking them one by one until you get lucky. Now imagine instead you have a **library catalog**—or a real-world **dictionary**. You don't flip through every page from A to Z to find the word "python"; you jump straight to the "P" section and find the definition in seconds.

In Python, **dictionaries** (`dict`) and **sets** (`set`) are built for exactly that kind of instant lookup.
- A **dictionary** stores pairs of **keys** and **values** (like a word and its definition, a username and an email address, or a product ID and its price).
- A **set** stores a collection of **unique** items with no duplicates (like a guest list where no one can be listed twice, or a bag of unique tags).

Both `dict` and `set` are among the most frequently used tools in Python backend engineering—powering JSON APIs, database records, configuration settings, caches, and fast membership checks.

---

## 2. Prerequisites

Before diving into this chapter, make sure you are comfortable with:
- **Variables, objects, and mutability** ([Chapter 1](./ch01-variables-names-and-assignment.md)) — knowing what it means when an object can be modified in place.
- **Basic scalar types** ([Chapter 2](./ch02-built-in-scalar-types-and-values.md)) — `int`, `float`, `str`, `bool`, and `None`.
- **Loops and comprehensions** ([Chapter 7](./ch07-loops-and-iteration.md)) — `for` loops, unpacking, and list comprehensions.
- **Lists and tuples** ([Chapter 8](./ch08-lists-and-tuples.md)) — especially tuples (immutable sequences) and shallow vs. deep copying (`copy.copy`, `copy.deepcopy`).

---

## 3. Simple Point-by-Point Explanations

### 3.1 Dict Literals and `dict()`

**Everyday Analogy:** A physical address book has labels (names) paired with information (phone numbers). You write each entry as `Name -> Phone Number`.

**Technical Definition:** According to the official Python documentation, a dictionary (`dict`) is a mutable **mapping** object that maps **hashable** keys to arbitrary values.

You can create a dictionary in two main ways:

1. **Dictionary literals using curly braces `{}`:**
   ```python
   # An empty dictionary
   empty = {}

   # A dictionary with key: value pairs
   user = {
       "name": "Ada",
       "age": 36,
       "is_active": True,
   }
   ```
   > **Watch out:** `{}` creates an **empty dictionary**, *not* an empty set! (To create an empty set, you must call `set()`.)

2. **The `dict()` constructor:**
   ```python
   # Using keyword arguments (keys must be valid Python identifiers/strings)
   user = dict(name="Ada", age=36, is_active=True)

   # From a list/tuple of (key, value) pairs
   pairs = [("name", "Ada"), ("age", 36)]
   user_from_pairs = dict(pairs)

   # Combining two parallel lists using zip()
   keys = ["name", "age"]
   values = ["Ada", 36]
   user_zipped = dict(zip(keys, values))
   ```

---

### 3.2 Key Access, `get`, `setdefault`, and `KeyError`

**Everyday Analogy:** Looking up a friend's number in your contacts app:
- Direct lookup (`contacts["Bob"]`) is like demanding, *"Give me Bob's number right now!"* If Bob isn't in your contacts, Python panics and raises an error.
- `.get("Bob")` is like politely asking, *"If Bob is in there, give me his number; otherwise, just tell me `None` (or give me a fallback)."*
- `.setdefault("Bob", "555-0000")` is like saying, *"Look up Bob. If he's not there yet, write down `555-0000` for him and hand that back to me."*

**Technical Definition:**
- `d[key]` retrieves the value for `key`. If `key` is missing, Python raises a `KeyError`.
- `d.get(key, default=None)` returns the value for `key` if present, otherwise `default` (which defaults to `None`), without modifying `d`.
- `d.setdefault(key, default=None)` returns `d[key]` if `key` is in `d`; if not, it inserts `key` with value `default` and returns `default`.

```python
scores = {"alice": 95, "bob": 82}

# 1. Direct bracket access
print(scores["alice"])       # 95
# print(scores["charlie"])   # Raises KeyError: 'charlie'

# 2. Safe lookup with .get()
print(scores.get("charlie"))         # None
print(scores.get("charlie", 0))      # 0 (scores is NOT modified)

# 3. Lookup-or-insert with .setdefault()
charlie_score = scores.setdefault("charlie", 0)
print(charlie_score)                 # 0
print(scores)                        # {'alice': 95, 'bob': 82, 'charlie': 0}

# If the key already exists, setdefault() returns the existing value and leaves it unchanged
alice_score = scores.setdefault("alice", 100)
print(alice_score)                   # 95 (still 95, not 100!)
```

You can also assign or update a key directly with `d[key] = value`, and remove a key with `del d[key]` (raises `KeyError` if missing) or `d.pop(key, default)`.

---

### 3.3 Hashability and the `__hash__` / `__eq__` Contract

**Everyday Analogy:** Imagine a coat check at a theater. You hand over your coat, and the attendant gives you a numbered ticket (`#42`) calculated from your coat's permanent tag. If you changed your coat's tag while it was hanging on the rack, the ticket `#42` wouldn't match anymore and the attendant couldn't find your coat! That's why keys in a dictionary must never change their identity/value while stored—they must be **hashable**.

**Technical Definition:** Per the Python Data Model, an object is **hashable** if it has a hash value that **never changes during its lifetime** (`__hash__()`), and it can be **compared to other objects** (`__eq__()`).

**The Golden Contract (`__hash__` and `__eq__`):**
> **If two objects are equal (`a == b`), they MUST have the same hash (`hash(a) == hash(b)`).**

> **Beginner Takeaway:** Simple rule: immutable things like strings, numbers, and tuples of strings/numbers can be keys; mutable things like lists, dicts, and sets cannot.

- **Hashable (valid dict keys / set elements):** `int`, `float`, `str`, `bytes`, `bool`, `None`, `tuple` (only if all its elements are also hashable!), `frozenset`.
- **Unhashable (cannot be dict keys / set elements):** `list`, `dict`, `set`, and tuples containing mutable objects like `([1, 2], 3)`.

```python
# Valid keys (immutable & hashable)
locations = {
    (40.7128, -74.0060): "New York",
    "LON": "London",
    42: "Meaning of life",
}

# Invalid keys (mutable & unhashable) -> TypeError: unhashable type: 'list'
# bad = {[1, 2]: "oops"}

# Special case: 1, 1.0, and True are equal in Python!
print(1 == 1.0 == True)                 # True
print(hash(1), hash(1.0), hash(True))   # All equal to 1!

# Because they are equal and have the same hash, a dict treats them as the SAME key:
d = {1: "int"}
d[True] = "bool"
print(d)  # {1: 'bool'} -> key stayed 1, value updated to 'bool'!
```

---

### 3.4 Insertion-Order Guarantee

**Everyday Analogy:** In older versions of Python (before 3.7), dictionaries were like tossing receipts into a shoebox—when you pulled them out, they came out in a scrambled order. Since Python 3.7, dictionaries are like a **neat binder**: new entries are always added to the end, and when you flip through the binder, they appear in the exact order you added them.

**Technical Definition:** As of Python 3.7 (guaranteed by the language specification), dictionaries **preserve insertion order**.
- Updating an existing key's value keeps its original position.
- Deleting a key and re-inserting it moves it to the end.

```python
menu = {}
menu["coffee"] = 3.50
menu["tea"] = 2.75
menu["muffin"] = 4.00

menu["tea"] = 3.00  # Updates value in place; "tea" stays 2nd
print(list(menu.keys()))  # ['coffee', 'tea', 'muffin']

del menu["coffee"]
menu["coffee"] = 3.75     # Re-inserted -> moves to the end
print(list(menu.keys()))  # ['tea', 'muffin', 'coffee']
```

---

### 3.5 Iterating Keys, Values, and Items

**Everyday Analogy:** When reading a restaurant menu, you might want to scan only the dish names (keys), only the prices (values), or each dish paired with its price (items).

**Technical Definition:**
- `for k in d:` (or `for k in d.keys():`) iterates over **keys**.
- `for v in d.values():` iterates over **values**.
- `for k, v in d.items():` iterates over `(key, value)` **tuples**, which you can unpack directly.

```python
prices = {"apple": 1.20, "banana": 0.50, "cherry": 2.50}

# Keys (default when iterating a dict)
for fruit in prices:
    print(fruit)

# Values
for price in prices.values():
    print(f"${price:.2f}")

# Both keys and values
for fruit, price in prices.items():
    print(f"{fruit}: ${price:.2f}")
```

---

### 3.6 Dictionary View Objects

**Everyday Analogy:** Think of `.keys()`, `.values()`, and `.items()` not as photocopies of your notebook, but as **live security camera feeds** pointed at your notebook. If you write a new line in the notebook, the camera feed shows it immediately without taking a new photo.

**Technical Definition:** `d.keys()`, `d.values()`, and `d.items()` return **dictionary view objects** (`dict_keys`, `dict_values`, `dict_items`). They are dynamic, memory-efficient views into the dictionary—they reflect changes made to the dictionary in real time, and `dict_keys` / `dict_items` (when values are hashable) even support set-like operations (`&`, `|`, `-`, `^`).

```python
inventory = {"pens": 10, "notebooks": 5}
keys_view = inventory.keys()

print(keys_view)  # dict_keys(['pens', 'notebooks'])

inventory["erasers"] = 20
print(keys_view)  # dict_keys(['pens', 'notebooks', 'erasers']) -> updated automatically!

# Set-like operations on dict_keys
required = {"pens", "staplers"}
print(keys_view & required)  # {'pens'} (common keys)
print(required - keys_view)  # {'staplers'} (missing keys)
```

> **Note:** Because views are live, you should **never add or delete keys** from a dictionary *while* iterating over it directly (`RuntimeError: dictionary changed size during iteration`). Iterate over a copy like `list(d.keys())` if you need to mutate keys mid-loop.

---

### 3.7 Dict Comprehensions

**Everyday Analogy:** Just like an assembly line can transform a box of raw parts into finished products (list comprehension), a dict comprehension transforms a sequence of inputs into a brand-new dictionary in one clean expression.

**Technical Definition:** A dict comprehension has the syntax `{key_expr: value_expr for item in iterable if condition}`.

```python
# Map numbers 1..5 to their squares
squares = {n: n ** 2 for n in range(1, 6)}
print(squares)  # {1: 1, 2: 4, 3: 9, 4: 16, 5: 25}

# Filter and transform an existing dict (apply 10% discount to items over $1.00)
prices = {"apple": 1.20, "banana": 0.50, "cherry": 2.50}
discounted = {
    fruit: round(price * 0.9, 2)
    for fruit, price in prices.items()
    if price > 1.00
}
print(discounted)  # {'apple': 1.08, 'cherry': 2.25}
```

---

### 3.8 Merging Dictionaries (`|`, `|=`, `**` Unpacking, `update`)

**Everyday Analogy:** You have a dictionary of default app settings and a dictionary of user-specific overrides. Merging them combines both, letting the user's overrides win whenever both specify the same setting.

**Technical Definition:** Python offers four idiomatic ways to merge dictionaries. In all of them, **later/right-hand keys overwrite earlier/left-hand keys**.

| Syntax | Modifies in place? | Python Version | Example |
| :--- | :--- | :--- | :--- |
| `d1 \| d2` | No (returns new dict) | 3.9+ | `merged = defaults \| overrides` |
| `d1 \|= d2` | Yes (updates `d1`) | 3.9+ | `defaults \|= overrides` |
| `{**d1, **d2}` | No (returns new dict) | 3.5+ | `merged = {**defaults, **overrides}` |
| `d1.update(d2)` | Yes (updates `d1`) | All | `defaults.update(overrides)` |

```python
defaults = {"theme": "light", "timeout": 30, "retries": 3}
user_prefs = {"theme": "dark", "timeout": 60}

# 1. Union operator | (creates a new dict, leaves originals untouched)
config = defaults | user_prefs
print(config)    # {'theme': 'dark', 'timeout': 60, 'retries': 3}
print(defaults)  # {'theme': 'light', 'timeout': 30, 'retries': 3}

# 2. Dict unpacking ** (also creates a new dict; works in older Python 3.5+)
config2 = {**defaults, **user_prefs, "debug": True}

# 3. In-place union |= or .update()
working = defaults.copy()
working |= user_prefs          # Same as working.update(user_prefs)
print(working)                 # {'theme': 'dark', 'timeout': 60, 'retries': 3}
```

---

### 3.9 Specialized Dictionaries in `collections`

The standard `collections` module provides four specialized dictionary-like tools that solve common everyday problems cleanly:

1. **`collections.defaultdict` — Auto-initializing dictionary:**
   - **Analogy:** A filing cabinet that automatically creates a fresh empty folder the moment you ask for a label that doesn't exist yet.
   - **How it works:** You pass a *factory function* (like `list`, `int`, or `set`) to `defaultdict(factory)`. Accessing a missing key calls `factory()` and stores the result.
   ```python
   from collections import defaultdict

   words = ["apple", "apricot", "banana", "blueberry", "avocado"]
   by_letter = defaultdict(list)

   for word in words:
       by_letter[word[0]].append(word)  # No KeyError, no manual if-check!

   print(dict(by_letter))
   # {'a': ['apple', 'apricot', 'avocado'], 'b': ['banana', 'blueberry']}
   ```

2. **`collections.Counter` — Counting frequencies:**
   - **Analogy:** A tally-mark clicker for every unique item in a stream.
   - **How it works:** A `dict` subclass for counting hashable objects. Missing items return `0` instead of raising `KeyError`.
   ```python
   from collections import Counter

   votes = ["alice", "bob", "alice", "charlie", "alice", "bob"]
   tally = Counter(votes)

   print(tally)                   # Counter({'alice': 3, 'bob': 2, 'charlie': 1})
   print(tally["dave"])           # 0 (no KeyError!)
   print(tally.most_common(2))    # [('alice', 3), ('bob', 2)]
   ```

   > **Deep Dive / Optional:** You rarely need `OrderedDict` or `ChainMap` as a beginner—regular `dict` covers almost all everyday cases. Skim these two if you're curious!

3. **`collections.OrderedDict` — Order-sensitive dictionary:**
   - **Analogy:** Before Python 3.7, `OrderedDict` was the only way to keep insertion order. Today, regular `dict` keeps insertion order too—so why does `OrderedDict` still exist?
   - **Key differences:**
     1. Equality (`==`) in `OrderedDict` checks **order too** (`OrderedDict(a=1, b=2) != OrderedDict(b=2, a=1)`), whereas regular `dict` ignores order in `==`.
     2. It has `.move_to_end(key, last=True)` and `.popitem(last=True)`—super handy for building **LRU caches**.
   ```python
   from collections import OrderedDict

   od1 = OrderedDict([("a", 1), ("b", 2)])
   od2 = OrderedDict([("b", 2), ("a", 1)])
   print(od1 == od2)        # False (order matters!)
   print({"a": 1, "b": 2} == {"b": 2, "a": 1})  # True for regular dicts

   od1.move_to_end("a")     # Moves 'a' to the end -> OrderedDict([('b', 2), ('a', 1)])
   ```

4. **`collections.ChainMap` — Layered lookup without copying:**
   - **Analogy:** Looking through stacked transparent sheets of glass. You look down from the top sheet (CLI flags) → middle sheet (environment variables) → bottom sheet (default config). The first sheet that has the key wins, and you never have to copy everything into one big dictionary.
   ```python
   from collections import ChainMap

   defaults = {"color": "blue", "port": 8000}
   env_vars = {"port": 9000}
   cli_args = {"color": "green"}

   settings = ChainMap(cli_args, env_vars, defaults)
   print(settings["color"])  # 'green' (from cli_args)
   print(settings["port"])   # 9000 (from env_vars)
   ```

---

### 3.10 Sets, Uniqueness, and Set Algebra

**Everyday Analogy:** A `set` is like a club membership roster:
- You are either on the roster or you aren't—being listed twice makes no sense.
- The roster has no concept of "first place" or "index 0" (unordered).
- You can easily compare two club rosters: who is in *both* clubs? Who is in Club A *but not* Club B?

**Technical Definition:** A `set` is an **unordered**, mutable collection of **distinct, hashable** objects.

```python
# Creating sets
tags = {"python", "backend", "api", "python"}  # Duplicate 'python' is automatically dropped
print(tags)  # {'python', 'backend', 'api'} (order may vary)

empty_set = set()  # MUST use set(), because {} creates an empty dict!
from_list = set([1, 2, 2, 3, 3, 3])  # {1, 2, 3}

# Adding and removing
tags.add("sql")
tags.discard("nonexistent")  # Safe: does nothing if missing
# tags.remove("nonexistent") # Raises KeyError if missing!
```

**Set Algebra (Venn Diagram Operations):**
Let `a = {1, 2, 3, 4}` and `b = {3, 4, 5, 6}`:

| Operation | Operator | Method | Result | Meaning |
| :--- | :--- | :--- | :--- | :--- |
| **Union** | `a \| b` | `a.union(b)` | `{1, 2, 3, 4, 5, 6}` | In `a` OR `b` (or both) |
| **Intersection** | `a & b` | `a.intersection(b)` | `{3, 4}` | In BOTH `a` AND `b` |
| **Difference** | `a - b` | `a.difference(b)` | `{1, 2}` | In `a`, NOT in `b` |
| **Symmetric Diff** | `a ^ b` | `a.symmetric_difference(b)` | `{1, 2, 5, 6}` | In `a` OR `b`, NOT both |
| **Subset** | `a <= b` | `a.issubset(b)` | `False` | All of `a` is inside `b` |
| **Superset** | `a >= b` | `a.issuperset(b)` | `False` | `a` contains all of `b` |
| **Disjoint** | — | `a.isdisjoint(b)` | `False` | No elements in common |

---

### 3.11 `frozenset` and Set Comprehensions

> **Deep Dive / Optional:** `frozenset` is handy for advanced cases like using a set as a dictionary key; regular `set` and set comprehensions are what you'll use day-to-day.

- **`frozenset`:** Just like `tuple` is the immutable cousin of `list`, `frozenset` is the **immutable, hashable** cousin of `set`. Because it cannot be modified after creation (no `.add()` or `.remove()`), a `frozenset` can be used as a **dictionary key** or as an **element inside another set**!
  ```python
  read_only_perms = frozenset(["read", "list"])
  role_descriptions = {
      read_only_perms: "Viewer role",
      frozenset(["read", "write"]): "Editor role",
  }
  print(role_descriptions[frozenset(["list", "read"])])  # 'Viewer role'
  ```

- **Set comprehensions:** Like list/dict comprehensions, using `{expr for item in iterable if condition}` (with no `:` colon):
  ```python
  words = ["Hello", "world", "hello", "Python"]
  unique_lower = {w.lower() for w in words}
  print(unique_lower)  # {'hello', 'world', 'python'}
  ```

---

### 3.12 Hash Table Internals Preview

**Everyday Analogy:** Imagine a hotel with 1,000 numbered rooms. Instead of writing guest names in a long ledger and scanning from line 1 to line 1,000, the receptionist runs the guest's name through a magic formula (e.g., `"Ada"` → room `#417`) and goes *straight* to room `#417`. Whether the hotel has 10 guests or 10,000 guests, looking up `"Ada"` takes **one step**!

**Technical Definition:** Under the hood, Python `dict` and `set` are implemented as **hash tables**.
- Searching for an item in a `list` takes **$O(n)$** (linear) time—twice as many items means twice as slow.
- Searching for a key in a `dict` or element in a `set` (`key in d`, `item in s`) takes **$O(1)$ average time** (constant time)—virtually instant regardless of size.

*(We'll explore the exact mechanics of hash tables in Section 4: How It Works Under the Hood.)*

---

### 3.13 JSON with `json.dumps` and `json.loads`

**Everyday Analogy:** Python dictionaries live inside Python's memory. To send that data over the internet to a web browser or save it to a `.json` file, you need to translate it into a universal plain-text format called **JSON** (JavaScript Object Notation)—like packing furniture into a flat-pack box for shipping, and unpacking it on arrival.

**Technical Definition:** Python's built-in `json` module converts between Python objects and JSON strings:
- `json.dumps(obj)` (**dump s**tring): Python `dict`/`list` → JSON `str` (serialization).
- `json.loads(s)` (**load s**tring): JSON `str` → Python `dict`/`list` (deserialization).

```python
import json

user = {
    "id": 101,
    "name": "Ada",
    "roles": ["admin", "dev"],
    "active": True,
    "bio": None,
}

# Python dict -> JSON string (note: True -> true, None -> null, single quotes -> double quotes)
json_text = json.dumps(user, indent=2)
print(json_text)

# JSON string -> Python dict
parsed_user = json.loads(json_text)
print(parsed_user["roles"][0])  # 'admin'
```

> **Important JSON Limitations:**
> - JSON keys **must be strings** (an `int` key like `{1: "a"}` becomes `{"1": "a"}` after `dumps` → `loads`).
> - JSON does **not** support `set`, `tuple` (becomes `list`), or custom Python objects out of the box.

---

### 3.14 Nested Data Structures

**Everyday Analogy:** Real-world data isn't flat—a company has departments, each department has a list of employees, and each employee has a dictionary of contact details.

**Technical Definition:** Dictionaries can contain lists, sets, or other dictionaries as values, and lists can contain dictionaries. You chain indexing (`[]`) or `.get()` calls to drill down.

```python
api_response = {
    "status": "ok",
    "data": {
        "users": [
            {"id": 1, "name": "Ada", "skills": ["python", "math"]},
            {"id": 2, "name": "Grace", "skills": ["cobol", "compilers"]},
        ]
    },
}

# Accessing Grace's second skill:
second_skill = api_response["data"]["users"][1]["skills"][1]
print(second_skill)  # 'compilers'

# Safe nested access with .get() when keys might be missing
# (Note: [0] assumes the "users" list is non-empty when present):
first_user_email = (
    api_response.get("data", {})
    .get("users", [{}])[0]
    .get("email", "no-email@example.com")
)
print(first_user_email)  # 'no-email@example.com'
```

---

### 3.15 Read-Only Views with `types.MappingProxyType`

> **Deep Dive / Optional:** `MappingProxyType` is mainly used in library/framework internals to expose read-only config. Feel free to skim this for now!

**Everyday Analogy:** Putting a museum painting behind glass: visitors can look at every detail, and if the curator swaps the painting behind the glass, visitors see the update—but visitors cannot touch or scribble on it.

**Technical Definition:** `types.MappingProxyType(mapping)` wraps an existing dictionary in a **read-only proxy**. Attempting to set, update, or delete keys through the proxy raises a `TypeError`. However, it is a live view: changes to the underlying original dictionary are still visible through the proxy.

```python
from types import MappingProxyType

_secret_config = {"api_version": "v2", "max_connections": 100}
read_only_config = MappingProxyType(_secret_config)

print(read_only_config["api_version"])  # 'v2'

# Trying to mutate raises TypeError: 'mappingproxy' object does not support item assignment
# read_only_config["api_version"] = "v3"

# Mutating the original dict is reflected in the proxy:
_secret_config["max_connections"] = 200
print(read_only_config["max_connections"])  # 200
```

---

### 3.16 Shallow vs. Deep Copies of Nested Dicts

**Everyday Analogy:**
- A **shallow copy** (`d.copy()`) is like photocopying the table of contents of a binder, while both binders still point to the *same* inner folders. If you scribble inside an inner folder, *both* binders show the scribble!
- A **deep copy** (`copy.deepcopy(d)`) photocopies the table of contents *and* every single inner folder recursively, making them 100% independent.

**Technical Definition:**
- `d.copy()` or `copy.copy(d)` creates a new outer `dict`, but the values inside are **references to the same objects**.
- `copy.deepcopy(d)` recursively clones the outer `dict` and all mutable objects nested inside it.

```python
import copy

original = {"user": "Ada", "scores": [10, 20]}

# Shallow copy
shallow = original.copy()
shallow["user"] = "Grace"        # Only changes shallow (top-level key)
shallow["scores"].append(30)     # Mutates the SHARED list!

print(original)  # {'user': 'Ada', 'scores': [10, 20, 30]}  <-- OOPS! scores changed!

# Deep copy
original2 = {"user": "Ada", "scores": [10, 20]}
deep = copy.deepcopy(original2)
deep["scores"].append(99)

print(original2) # {'user': 'Ada', 'scores': [10, 20]}      <-- Completely untouched!
print(deep)      # {'user': 'Ada', 'scores': [10, 20, 99]}
```

---

## 4. How It Works Under the Hood

> **Deep Dive / Optional:** Understanding hash table probing and CPython's sparse/dense arrays isn't required to use dicts and sets—read this when you're curious why lookups are $O(1)$.

Why is looking up a key in a `dict` with 1,000,000 entries almost as fast as looking up a key in a `dict` with 5 entries?

Here is what CPython (standard Python) actually does when you run `d["apple"] = 1.20`:

1. **Hashing the Key:** Python calls `hash("apple")`, which produces a large integer (say, `73829104218`).
2. **Finding a Slot:** Python takes the last few bits of that hash (using a bitmask based on the table's current size, e.g., size 8) to compute a **slot index** (say, index `3`).
3. **Handling Collisions:** What if another key already landed on index `3`? That's called a **hash collision**. CPython uses **open addressing with pseudo-random probing**—it steps through a deterministic sequence of other slots until it finds an empty one.
4. **Compact Dict Design (Python 3.6+):**
   Historically, hash tables wasted a lot of memory and scrambled insertion order. Since Python 3.6, CPython uses a **two-array compact layout**:
   - A **sparse `indices` array** (stores small integer indices into the entries array).
   - A **dense `entries` array** (stores `[hash, key, value]` rows strictly in the order they were inserted).
   This is why dictionaries both **use ~20–25% less memory** than older Python versions *and* **preserve insertion order** naturally!
5. **Resizing:** When the table becomes ~2/3 full, Python allocates a larger table and re-inserts the entries so lookups stay $O(1)$ without getting bogged down by collisions.

A `set` works the exact same way—just without the `value` column!

```mermaid
flowchart LR
    K["Key: 'apple'"] --> H["hash('apple') = 73829104218"]
    H --> M["Mask last bits -> slot 3"]

    subgraph Sparse["Sparse indices array (size 8)"]
        S0["0: empty"]
        S3["3: 0 (entry index)"]
        S7["7: 1 (entry index)"]
    end

    subgraph Dense["Dense entries array (insertion order)"]
        E0["Entry 0: (hash, key_ptr -> 'apple', val_ptr -> 1.20)"]
        E1["Entry 1: (hash, key_ptr -> 'banana', val_ptr -> 0.80)"]
    end

    M --> S3
    S3 -. "points to row 0" .-> E0
    S7 -. "points to row 1" .-> E1
```

---

## 5. Step-by-Step Code Examples

### Example 1: Building a Word Frequency & Unique Vocabulary Analyzer

Let's combine `dict`, `set`, `Counter`, and comprehensions to analyze a short paragraph.

```python
from collections import Counter

text = "Python is fun and Python is powerful. Learning Python fundamentals is rewarding!"

# Step 1: Clean and split into lowercase words
cleaned = text.lower().replace(".", "").replace("!", "")
words = cleaned.split()

# Step 2: Unique words using a set
unique_words = set(words)
print(f"Total words: {len(words)}, Unique words: {len(unique_words)}")

# Step 3: Count frequencies using Counter
counts = Counter(words)
print("Top 3 words:", counts.most_common(3))

# Step 4: Filter words that appear more than once using a dict comprehension
repeated = {word: count for word, count in counts.items() if count > 1}
print("Repeated words:", repeated)
```

**Output:**
```text
Total words: 12, Unique words: 8
Top 3 words: [('python', 3), ('is', 3), ('fun', 1)]
Repeated words: {'python': 3, 'is': 3}
```

### Example 2: Merging Configs & Exporting Safe JSON

```python
import json
from types import MappingProxyType

base_config = {
    "app_name": "InventoryAPI",
    "port": 8080,
    "features": {"caching": True, "dark_mode": False},
}

prod_overrides = {
    "port": 443,
    "debug": False,
}

# Step 1: Merge top-level settings
final_config = base_config | prod_overrides

# Step 2: Freeze top-level config for safe read-only sharing across modules
readonly_config = MappingProxyType(final_config)
print("Running on port:", readonly_config["port"])  # 443

# Step 3: Serialize to JSON for logging or saving to disk
# Note: MappingProxyType is not directly JSON-serializable, so convert with dict()
json_payload = json.dumps(dict(readonly_config), indent=2)
print(json_payload)
```

---

## 6. Common Beginner Mistakes

1. **Using `{}` to create an empty set:**
   - *Mistake:* `s = {}` then `s.add(1)` → `AttributeError: 'dict' object has no attribute 'add'`.
   - *Fix:* Always use `s = set()` for an empty set.

2. **Mutating a dict while iterating over it:**
   - *Mistake:*
     ```python
     d = {"a": 1, "b": 2}
     for k in d:
         if d[k] == 1:
             del d[k]  # RuntimeError: dictionary changed size during iteration!
     ```
   - *Fix:* Iterate over `list(d.keys())` or build a new dict with a comprehension: `d = {k: v for k, v in d.items() if v != 1}`.

3. **Using a mutable object (like a `list`) as a dict key or set element:**
   - *Mistake:* `visited = {[0, 0]}` → `TypeError: unhashable type: 'list'`.
   - *Fix:* Convert it to an immutable `tuple`: `visited = {(0, 0)}`.

4. **Assuming `d.setdefault(k, expensive_or_mutable())` is lazy:**
   - *Mistake:* Python evaluates the arguments to `setdefault()` *before* checking if `k` exists. If you pass `d.setdefault(k, create_something())`, `create_something()` runs every single time even when `k` is already in `d`!
   - *Fix:* Use `collections.defaultdict`, or check `if k not in d:`.

5. **Forgetting that `d.copy()` is shallow on nested dicts/lists:**
   - *Mistake:* Modifying `copy_d["nested_list"].append(1)` and accidentally mutating the original dict.
   - *Fix:* Use `copy.deepcopy(d)` when nested mutable values will be modified.

---

## 7. Real-World Usage

- **Web APIs & Microservices:** Almost every REST API sends and receives JSON payloads, which Python parses directly into nested `dict` and `list` structures via `json.loads()` and `json.dumps()`.
- **Caching & Memoization:** Dictionaries map function inputs (tuples of arguments) to previously computed outputs for $O(1)$ instant retrieval.
- **Data Deduplication & Access Control:** Sets check in $O(1)$ time whether a user ID has already seen a notification (`if user_id not in seen_users:`) or whether a user's permissions intersect with required permissions (`user_perms & required_perms`).
- **Configuration Layering:** `ChainMap` and `MappingProxyType` let frameworks layer CLI flags → environment variables → defaults, and expose read-only settings to plugins.

---

## 8. Quick Cheat Sheet

| Task | Idiomatic Python | Time Complexity (Avg) |
| :--- | :--- | :--- |
| Create empty dict / set | `d = {}` / `s = set()` | $O(1)$ |
| Safe lookup with fallback | `val = d.get("k", default)` | $O(1)$ |
| Lookup or insert default | `val = d.setdefault("k", [])` | $O(1)$ |
| Check membership | `"k" in d` / `x in s` | $O(1)$ |
| Iterate key-value pairs | `for k, v in d.items():` | $O(n)$ |
| Merge dicts (new dict) | `d1 \| d2` (3.9+) or `{**d1, **d2}` | $O(n + m)$ |
| Merge dicts (in place) | `d1 \|= d2` or `d1.update(d2)` | $O(m)$ |
| Auto-default values | `defaultdict(list)` | $O(1)$ |
| Count occurrences | `Counter(iterable)` | $O(n)$ |
| Read-only dict view | `MappingProxyType(d)` | $O(1)$ |
| Deep copy nested dict | `copy.deepcopy(d)` | $O(\text{nodes})$ |
| Dict ↔ JSON string | `json.dumps(d)` / `json.loads(s)` | $O(n)$ |

---

## 9. Practice Exercises

1. **Inventory Merger:**
   You have two warehouse dictionaries:
   `w1 = {"apples": 10, "bananas": 5}` and `w2 = {"bananas": 7, "oranges": 12}`.
   Write code to produce a **combined** dictionary where shared items have their quantities **added together** (`{"apples": 10, "bananas": 12, "oranges": 12}`). *(Hint: Try `Counter` or a loop with `.get()`!)*

2. **Mutual Friends Finder (Sets):**
   Given `alice_friends = {"Bob", "Charlie", "Diana", "Eve"}` and `bob_friends = {"Alice", "Charlie", "Eve", "Frank"}`:
   - Find friends they have in common.
   - Find friends Alice has that Bob doesn't.
   - Find all unique friends across both lists.

3. **Group By Category (`defaultdict`):**
   Given `items = [("fruit", "apple"), ("veg", "carrot"), ("fruit", "pear"), ("veg", "broccoli")]`, use `collections.defaultdict(list)` to group them into `{"fruit": ["apple", "pear"], "veg": ["carrot", "broccoli"]}`.

4. **JSON Round-Trip:**
   Create a nested dictionary representing a book (`title`, `author`, `tags` as a list, `in_stock` as a boolean). Convert it to a pretty-printed JSON string with `indent=2`, parse it back with `json.loads()`, and verify the parsed object equals the original.

<details>
<summary><strong>Click to reveal sample solutions</strong></summary>

```python
# 1. Inventory Merger
from collections import Counter
w1 = {"apples": 10, "bananas": 5}
w2 = {"bananas": 7, "oranges": 12}
combined = dict(Counter(w1) + Counter(w2))
print(combined)  # {'apples': 10, 'bananas': 12, 'oranges': 12}

# 2. Mutual Friends Finder
alice_friends = {"Bob", "Charlie", "Diana", "Eve"}
bob_friends = {"Alice", "Charlie", "Eve", "Frank"}
print("Common:", alice_friends & bob_friends)
print("Only Alice:", alice_friends - bob_friends)
print("All unique:", alice_friends | bob_friends)

# 3. Group By Category
from collections import defaultdict
items = [("fruit", "apple"), ("veg", "carrot"), ("fruit", "pear"), ("veg", "broccoli")]
grouped = defaultdict(list)
for category, name in items:
    grouped[category].append(name)
print(dict(grouped))

# 4. JSON Round-Trip
import json
book = {"title": "Fluent Python", "author": "Luciano Ramalho", "tags": ["python", "deep-dive"], "in_stock": True}
raw = json.dumps(book, indent=2)
restored = json.loads(raw)
assert restored == book
```

</details>

---

## 10. Mastery Checkpoint

Before moving on to Chapter 10, verify you can answer "Yes" to every question below:

- [ ] Can I explain why `{}` is a `dict` and why an empty set requires `set()`?
- [ ] Do I know the difference between `d[k]`, `d.get(k, default)`, and `d.setdefault(k, default)`?
- [ ] Can I explain **hashability** and the `__hash__` / `__eq__` contract (why `list` can't be a key, while `tuple` of `str`s can)?
- [ ] Do I know that Python 3.7+ dicts preserve insertion order, and what `dict_keys` / `dict_values` / `dict_items` views do?
- [ ] Can I merge dicts with `|`, `|=`, `**`, and `.update()`, and choose between `defaultdict`, `Counter`, `OrderedDict`, and `ChainMap`?
- [ ] Can I perform set algebra (`|`, `&`, `-`, `^`) and explain when to use `frozenset`?
- [ ] Can I convert dicts to/from JSON strings using `json.dumps` and `json.loads`?
- [ ] Do I know when to use `MappingProxyType` and `copy.deepcopy()` on nested dicts?

---

> **Next:** [Chapter 10: Functions →](./ch10-functions.md)
