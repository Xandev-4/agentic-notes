# Chapter 7: Collections, Data Structures and Binary Data

> **Navigation:** [← Chapter 6: Metaclasses, Descriptors and Metaprogramming](./ch06-metaclasses-descriptors-and-metaprogramming.md) | [Phase 3 Home](./README.md) | [Chapter 8: Regular Expressions →](./ch08-regular-expressions.md)

---

## Learning Objectives

By the end of this chapter, you will be able to:
- Pick the right specialized container from `collections` (`deque`, `defaultdict`, `Counter`, `OrderedDict`, `ChainMap`, `UserDict`).
- Use `heapq`, `bisect`, and `queue` for priority queues, binary search on sorted lists, and thread-safe work queues.
- Work with low-level binary data using `bytes`, `bytearray`, `array`, `memoryview`, `struct`, `int.from_bytes` / `int.to_bytes`, and endianness.
- Encode, hash, and authenticate data with `base64`, `binascii`, `hashlib`, and `hmac`, and treat in-memory buffers like files with `io.BytesIO` and `io.StringIO`.
- Implement classic data structures (stacks, queues, linked lists, heaps, tries, graphs) and resolve dependency graphs with `graphlib.TopologicalSorter`.
- Reason about Big-O time complexity of Python's built-in structures, know when `sortedcontainers` helps, and safely choose between `copy`, `pickle` (understanding its security risks), `marshal`, `shelve`, `mmap`, and advanced `enum` patterns.

---

## 1. Specialized Containers in `collections`

Think of Python's built-in `list` and `dict` as a **multi-purpose Swiss Army knife**. They handle 80% of daily tasks well, but if you are chopping down a tree or tightening a watch screw, you want a dedicated tool. The `collections` module gives you specialized containers built for specific jobs.

### 1.1 `deque` (Double-Ended Queue)

**Analogy:** A **ticket line with two doors** — people can enter or leave from either the front or the back instantly, without making everyone else shuffle one step sideways.

In a Python `list`, `append()` and `pop()` at the right end are fast ($O(1)$), but `insert(0, x)` or `pop(0)` at the left end are slow ($O(n)$) because Python has to shift every other item in memory. `collections.deque` (pronounced "deck") is implemented as a doubly-linked list of blocks, so adding or removing from **both** ends is $O(1)$.

```python
from collections import deque

# Basic queue (FIFO) and stack (LIFO) operations
dq = deque(["b", "c", "d"])
dq.append("e")        # Right end: deque(['b', 'c', 'd', 'e'])
dq.appendleft("a")    # Left end:  deque(['a', 'b', 'c', 'd', 'e'])

right = dq.pop()      # 'e'
left = dq.popleft()   # 'a'

# Bounded deque: automatically drops items from the opposite end when full
recent_logs = deque(maxlen=3)
for msg in ["login", "click", "scroll", "logout"]:
    recent_logs.append(msg)

print(list(recent_logs))  # ['click', 'scroll', 'logout']

# Rotate items right (+n) or left (-n)
ring = deque([1, 2, 3, 4, 5])
ring.rotate(2)            # deque([4, 5, 1, 2, 3])
```

> **Note:** `deque` is fast at both ends ($O(1)$), but indexing in the middle (`dq[5000]`) is $O(n)$ because Python must walk through the blocks. Use `list` when you mostly need random index access.

---

### 1.2 `defaultdict`

**Analogy:** A **smart filing cabinet** that automatically creates an empty folder the moment you try to file a paper under a label that doesn't exist yet.

With a normal `dict`, accessing or appending to a missing key raises `KeyError`. `defaultdict(default_factory)` calls `default_factory()` (a zero-argument callable like `list`, `set`, `int`, or a `lambda`) whenever a key is missing.

```python
from collections import defaultdict

# Grouping items without `if key not in d:` boilerplate
words = ["apple", "ant", "banana", "boat", "apricot"]
by_letter = defaultdict(list)

for word in words:
    by_letter[word[0]].append(word)

print(dict(by_letter))
# {'a': ['apple', 'ant', 'apricot'], 'b': ['banana', 'boat']}

# Nested defaultdict for 2D counts or graphs
matrix = defaultdict(lambda: defaultdict(int))
matrix["row1"]["col2"] += 1
```

> **Gotcha:** Simply *reading* `by_letter["z"]` inserts `"z": []` into the dictionary! If you only want to check whether `"z"` exists without creating it, use `"z" in by_letter` or `by_letter.get("z")`.

---

### 1.3 `Counter`

**Analogy:** A **tally clicker board** that keeps track of how many times each item appears.

`Counter` is a `dict` subclass for counting hashable objects. Missing keys return `0` instead of raising `KeyError`.

```python
from collections import Counter

votes = ["alice", "bob", "alice", "carol", "alice", "bob"]
tally = Counter(votes)

print(tally)                  # Counter({'alice': 3, 'bob': 2, 'carol': 1})
print(tally["dave"])          # 0 (no KeyError!)
print(tally.most_common(2))   # [('alice', 3), ('bob', 2)]

# Arithmetic on multisets (bags)
a = Counter(apples=3, bananas=1)
b = Counter(apples=1, bananas=2, cherries=4)
print(a + b)   # Counter({'apples': 4, 'cherries': 4, 'bananas': 3})
print(a - b)   # Counter({'apples': 2}) — keeps only positive counts
print(a & b)   # Counter({'apples': 1, 'bananas': 1}) — minimum of each
print(a | b)   # Counter({'cherries': 4, 'apples': 3, 'bananas': 2}) — maximum
```

---

### 1.4 `OrderedDict`

In Python 3.7+, standard `dict` **already preserves insertion order**. So why does `OrderedDict` still exist?

1. **Order-sensitive equality:** Two plain `dict`s are equal if they have the same key-value pairs, regardless of order. Two `OrderedDict`s are equal **only if their order also matches**.
2. **`move_to_end(key, last=True)` and `popitem(last=True)`:** `OrderedDict` makes it trivial to build an LRU (Least Recently Used) cache or reorder keys in $O(1)$ time.

```python
from collections import OrderedDict

print({"a": 1, "b": 2} == {"b": 2, "a": 1})                      # True
print(OrderedDict(a=1, b=2) == OrderedDict(b=2, a=1))            # False

cache = OrderedDict([("p1", 100), ("p2", 200), ("p3", 300)])
cache.move_to_end("p1")          # Move "p1" to the back (most recent)
oldest_key, _ = cache.popitem(last=False)  # Pop from the front: ('p2', 200)
```

---

### 1.5 `ChainMap`

**Analogy:** **Stacked transparent sheets** — when you look down from the top, you see the value on the highest sheet that defines a key, without copying or merging the sheets underneath.

`ChainMap` groups multiple dictionaries into a single view. Lookups search each dictionary in order; writes, updates, and deletes always affect **only the first dictionary**.

```python
from collections import ChainMap

defaults = {"theme": "light", "timeout": 30, "retries": 3}
env_vars = {"timeout": 10}
cli_args = {"theme": "dark"}

config = ChainMap(cli_args, env_vars, defaults)

print(config["theme"])    # 'dark' (from cli_args)
print(config["timeout"])  # 10 (from env_vars)
print(config["retries"])  # 3 (from defaults)

# New child scope (great for variable scopes in interpreters)
local_scope = config.new_child({"retries": 0})
print(local_scope["retries"])  # 0
print(config["retries"])       # 3 (original untouched)
```

---

### 1.6 `UserDict`

If you want to create a custom dictionary class by subclassing, subclassing built-in `dict` directly has a famous trap: C-level methods like `dict.update()` or `dict.get()` often bypass your overridden `__setitem__` or `__getitem__`.

`collections.UserDict` is a pure-Python wrapper around a real dictionary stored at `self.data`. Every method routes cleanly through your custom `__getitem__` / `__setitem__`, making it safe and predictable to subclass.

```python
from collections import UserDict

class LowerCaseDict(UserDict):
    """A dictionary that normalizes all string keys to lowercase."""
    def __setitem__(self, key, value):
        if isinstance(key, str):
            key = key.lower()
        super().__setitem__(key, value)

    def __getitem__(self, key):
        if isinstance(key, str):
            key = key.lower()
        return super().__getitem__(key)

headers = LowerCaseDict({"Content-Type": "application/json"})
print(headers["content-type"])  # 'application/json'
```

---

## 2. `heapq`, `bisect`, and `queue`

### 2.1 `heapq` (Min-Heap / Priority Queue)

**Analogy:** An **emergency room triage desk** — patients aren't seen in the order they walked in; the most urgent patient is always at the front of the line.

`heapq` turns a regular Python `list` into a **min-heap**, where the smallest item is always at index `0` (`heap[0]`). Pushing and popping take $O(\log n)$ time.

```python
import heapq

tasks = []
heapq.heappush(tasks, (2, "write docs"))
heapq.heappush(tasks, (1, "fix production outage"))
heapq.heappush(tasks, (3, "refactor tests"))

while tasks:
    priority, task = heapq.heappop(tasks)
    print(f"[{priority}] {task}")
# [1] fix production outage
# [2] write docs
# [3] refactor tests

# Top-K elements from a large stream in O(n log k)
scores = [42, 99, 15, 87, 64, 91, 23]
print(heapq.nlargest(3, scores))   # [99, 91, 87]
print(heapq.nsmallest(2, scores))  # [15, 23]
```

> **Tip:** Python's `heapq` is a **min-heap** only. To build a max-heap for numbers, negate them (`-x`) when pushing and negate again when popping. For custom objects that might tie on priority, push `(priority, tie_breaker_counter, item)` so Python never tries to compare two unorderable objects:
> ```python
> from itertools import count
> tie_breaker_counter = count()
> heapq.heappush(tasks, (1, next(tie_breaker_counter), custom_task_obj))
> ```

---

### 2.2 `bisect` (Binary Search on Sorted Lists)

**Analogy:** Looking up a word in a **paper dictionary** — you open to the middle, check if your word comes before or after, and cut the search space in half each step ($O(\log n)$).

```python
import bisect

# Grading brackets using bisect_left / bisect_right
breakpoints = [60, 70, 80, 90]
grades = ["F", "D", "C", "B", "A"]

def get_grade(score: int) -> str:
    idx = bisect.bisect_right(breakpoints, score)
    return grades[idx]

print(get_grade(80))  # 'B' (80 meets the 80 breakpoint -> index 3)
print(get_grade(59))  # 'F'

# Inserting while keeping the list sorted (note: list insertion itself is O(n))
sorted_nums = [10, 20, 40, 50]
bisect.insort(sorted_nums, 30)
print(sorted_nums)  # [10, 20, 30, 40, 50]
```

- `bisect_left(a, x)`: returns the first index where `x` can be inserted (before any existing `x`).
- `bisect_right(a, x)` (alias `bisect`): returns the index after any existing `x`.

---

### 2.3 The `queue` Module (Thread-Safe Queues)

While `collections.deque` is fast in single-threaded code, the `queue` module provides **thread-safe** queues with built-in locking and blocking (`get()` waits until an item arrives; `put()` waits if `maxsize` is reached):

- `queue.Queue(maxsize=0)` — FIFO (First-In, First-Out).
- `queue.LifoQueue(maxsize=0)` — LIFO (Stack).
- `queue.PriorityQueue(maxsize=0)` — Min-heap priority queue.
- `queue.SimpleQueue()` — Lighter FIFO queue without `task_done()`/`join()` tracking.

```python
import queue

q = queue.Queue(maxsize=2)
q.put("job-1")
q.put("job-2")

item = q.get()
print("Processing:", item)
q.task_done()  # Signals that this item's work is complete (used with q.join())
```

---

## 3. Binary Data, Buffers, and `memoryview`

### 3.1 `bytes` and `bytearray`

Strings (`str`) in Python are sequences of **Unicode characters** (human text). Computers, networks, and files store **raw bytes** (integers from `0` to `255`).

- **`bytes`**: **Immutable** sequence of bytes (`b"hello"`, `bytes([72, 105])`). Can be used as dict keys.
- **`bytearray`**: **Mutable** sequence of bytes (`bytearray(b"hello")`). You can modify bytes in place without allocating a new object.

```python
raw = b"ABC"
print(list(raw))            # [65, 66, 67]
print(raw.decode("utf-8"))  # 'ABC'

buf = bytearray(b"hello")
buf[0] = ord("H")           # Mutate in place!
print(buf)                  # bytearray(b'Hello')
```

---

### 3.2 `array.array`

A Python `list` of 1,000,000 integers stores 1,000,000 separate Python `int` objects (each ~28 bytes + 8-byte pointer = ~36 MB). `array.array` stores raw C-style values packed tightly in contiguous memory (e.g., `'i'` for 4-byte signed ints = ~4 MB).

```python
from array import array

nums = array("i", [10, 20, 30, 40])  # 'i' = signed 4-byte integer
nums.append(50)
print(nums.tobytes())  # Raw contiguous bytes
```

---

### 3.3 `memoryview` (Zero-Copy Buffer Slices)

**Analogy:** Putting a **cardboard window frame** over a giant poster — you can look at (or even paint over) one section of the poster without photocopying the whole thing.

Normally, slicing a `bytes` or `bytearray` object (`data[1000:5000]`) **copies** those 4,000 bytes into a brand-new object. `memoryview` lets you slice and inspect buffers with **zero copying**.

```mermaid
flowchart LR
    BUF["bytearray (10 MB in memory)"]
    MV1["memoryview slice [0:1024] (Zero Copy)"]
    MV2["memoryview slice [1024:2048] (Zero Copy)"]
    BUF --> MV1
    BUF --> MV2
```

```python
data = bytearray(b"HEADER:PAYLOAD_DATA")
view = memoryview(data)

payload_view = view[7:]          # Zero-copy slice!
payload_view[0:7] = b"UPDATED"   # Modifies `data` directly in place!

print(data)  # bytearray(b'HEADER:UPDATED_DATA')
```

---

## 4. `struct`, Endianness, and `int.from_bytes` / `int.to_bytes`

When reading network packets, PNG headers, or binary file formats, data isn't stored as text like `"1024"`; it is packed as raw fixed-width binary numbers.

### 4.1 Endianness (Byte Order)

**Analogy:** Writing the number **1,234** on paper — in English we write the most significant digit first (`1234`). Some systems store the **most significant byte first** (**Big-Endian**), while others store the **least significant byte first** (**Little-Endian**).

Take the 32-bit integer `0x12345678`:

```mermaid
flowchart LR
    subgraph BE["Big-Endian ('>') — Network Standard"]
        direction LR
        B0["Addr 0: 0x12"] --> B1["Addr 1: 0x34"] --> B2["Addr 2: 0x56"] --> B3["Addr 3: 0x78"]
    end
    subgraph LE["Little-Endian ('<') — x86 / ARM CPUs"]
        direction LR
        L0["Addr 0: 0x78"] --> L1["Addr 1: 0x56"] --> L2["Addr 2: 0x34"] --> L3["Addr 3: 0x12"]
    end
```

- **Big-Endian (`>` or `!` for network order):** Most significant byte at the lowest address. Used in TCP/IP, PNG, and many protocols.
- **Little-Endian (`<`):** Least significant byte at the lowest address. Used natively by most modern x86-64 and ARM CPUs.

---

### 4.2 `struct` for Binary Packing

The `struct` module converts between Python values and C-style packed `bytes` using format strings:

| Format | C Type | Size (bytes) |
| :--- | :--- | :--- |
| `B` / `b` | unsigned / signed `char` | 1 |
| `H` / `h` | unsigned / signed `short` | 2 |
| `I` / `i` | unsigned / signed `int` | 4 |
| `Q` / `q` | unsigned / signed `long long` | 8 |
| `f` / `d` | `float` / `double` | 4 / 8 |
| `s` | `char[]` (e.g., `4s` = 4 bytes) | N |

Prefix the format string with `!` (network/big-endian), `>` (big-endian), or `<` (little-endian).

```python
import struct

# Pack a custom packet: 2-byte magic, 4-byte user_id, 4-byte float score (Big-Endian)
packet = struct.pack("!2sIf", b"PY", 42, 98.5)
print(packet)  # b'PY\x00\x00\x00*B\xc5\x00\x00'

magic, user_id, score = struct.unpack("!2sIf", packet)
print(magic, user_id, score)  # b'PY' 42 98.5
```

> **Deep Dive (Optional / Skim for Now): Alignment, Padding, and `struct.Struct`**
> If you omit the endianness prefix (`"IH"` instead of `"!IH"`), `struct` uses native byte order **and** native C struct alignment, which may insert invisible padding bytes between fields. Always specify `!`, `>`, or `<` when reading/writing files or network protocols so padding is disabled and sizes are portable. For hot loops, pre-compile a `fmt = struct.Struct("!2sIf")` object to avoid re-parsing the format string on every call.

---

### 4.3 `int.from_bytes` and `int.to_bytes`

For converting a single integer of **any** byte length (not just 2, 4, or 8 bytes), Python's `int` has built-in methods:

```python
num = 0x123456
raw_be = num.to_bytes(3, byteorder="big")     # b'\x124V'
raw_le = num.to_bytes(3, byteorder="little")  # b'V4\x12'

print(int.from_bytes(raw_be, "big") == 0x123456)     # True
print(int.from_bytes(raw_le, "little") == 0x123456)  # True

# Signed integers
neg = (-42).to_bytes(2, byteorder="big", signed=True)
print(int.from_bytes(neg, "big", signed=True))       # -42
```

---

## 5. Encoding, Hashing, HMAC, and In-Memory Streams

### 5.1 `base64` and `binascii`

- **`base64`**: Encodes arbitrary binary bytes into safe ASCII text (using `A-Z`, `a-z`, `0-9`, `+`, `/`, `=`) so binary data can travel through JSON, email, or URLs (`urlsafe_b64encode`).
- **`binascii`**: Low-level conversions between binary and ASCII hex (`hexlify` / `unhexlify`), plus CRC32. Note that `bytes.hex()` and `bytes.fromhex()` are built right into `bytes`.

```python
import base64
import binascii

secret_bytes = b"\x00\xff\x10\xab"

b64 = base64.b64encode(secret_bytes)
print(b64)                         # b'AP8Qqw=='
print(base64.b64decode(b64))       # b'\x00\xff\x10\xab'

hex_bytes = binascii.hexlify(secret_bytes)
print(hex_bytes)                   # b'00ff10ab'
print(secret_bytes.hex())          # '00ff10ab' (built-in str method)
```

---

### 5.2 `hashlib` and `hmac`

- **`hashlib`** computes one-way cryptographic fingerprints (SHA-256, SHA-512, BLAKE2b). Changing even 1 bit of input completely scrambles the digest.
- **`hmac`** (Hash-based Message Authentication Code) combines a hash with a **shared secret key** to prove both **integrity** (data wasn't altered) and **authenticity** (it came from someone who knows the key), like webhook signatures.

```python
import hashlib
import hmac

# 1. File/data integrity fingerprint with hashlib
digest = hashlib.sha256(b"important payload").hexdigest()
print(digest)

# 2. Authenticating a message with a shared secret key
secret_key = b"super-secret-webhook-key"
message = b'{"event":"payment.succeeded"}'

signature = hmac.new(secret_key, message, hashlib.sha256).hexdigest()

# ALWAYS use hmac.compare_digest() to prevent timing attacks!
expected = hmac.new(secret_key, message, hashlib.sha256).hexdigest()
is_valid = hmac.compare_digest(signature, expected)
print("Valid signature:", is_valid)
```

> **Warning:** Never compare cryptographic hashes or HMAC signatures with `==`. Standard `==` stops at the first mismatched byte, leaking timing clues to attackers. Always use `hmac.compare_digest()`. Also, never use raw SHA-256 for password storage—use a slow password KDF (Key Derivation Function) like `hashlib.scrypt` or `argon2`.

---

### 5.3 `io.BytesIO` and `io.StringIO`

**Analogy:** A **RAM disk** — an in-memory buffer that pretends to be an open file (`read()`, `write()`, `seek()`, `getvalue()`).

Great for unit testing functions that expect a file object, or building CSV/ZIP/image data in memory without touching the hard drive.

```python
import io
import csv

text_buf = io.StringIO()
writer = csv.writer(text_buf)
writer.writerow(["name", "score"])
writer.writerow(["Alice", 95])

print(text_buf.getvalue())
# name,score
# Alice,95

bin_buf = io.BytesIO(b"PNGDATA")
print(bin_buf.read(3))  # b'PNG'
bin_buf.seek(0)         # Rewind to start
```

---

## 6. Classic Data Structures & `graphlib.TopologicalSorter`

Python gives you the building blocks to implement classic structures cleanly:

- **Stack (LIFO):** Use `list` (`append` / `pop`) or `collections.deque` (`append` / `pop`).
- **Queue (FIFO):** Use `collections.deque` (`append` / `popleft`).
- **Heap (Priority Queue):** Use `heapq` on a `list`.
- **Linked List:** Nodes holding `value` and `next` pointer:

```python
from dataclasses import dataclass
from typing import Optional

@dataclass
class Node:
    value: int
    next: Optional["Node"] = None

head = Node(1, Node(2, Node(3)))
```

- **Trie (Prefix Tree):** Nested dictionaries where each character leads to the next dict, with a special sentinel key (like `"*"` or `None`) marking the end of a word:

```python
class Trie:
    def __init__(self):
        self.root = {}

    def insert(self, word: str) -> None:
        node = self.root
        for ch in word:
            node = node.setdefault(ch, {})
        node["*"] = True

    def starts_with(self, prefix: str) -> bool:
        node = self.root
        for ch in prefix:
            if ch not in node:
                return False
            node = node[ch]
        return True
```

- **Graph (Adjacency List):** `defaultdict(list)` or `dict[node, list[node]]`, traversed with BFS (Breadth-First Search, using `deque`) or DFS (Depth-First Search, using recursion or a stack).

### 6.1 `graphlib.TopologicalSorter`

**Analogy:** Figuring out **what order to put on clothes** — socks before shoes, shirt before jacket.

When tasks or packages have dependencies (a Directed Acyclic Graph, or DAG), `graphlib.TopologicalSorter` computes a valid execution order and automatically raises `graphlib.CycleError` if there is a circular dependency.

```python
from graphlib import TopologicalSorter

# Mapping: node -> iterable of predecessors (dependencies)
tasks = {
    "deploy": {"build", "test"},
    "test": {"build"},
    "build": {"install_deps"},
    "install_deps": set(),
}

sorter = TopologicalSorter(tasks)
print(list(sorter.static_order()))
# ['install_deps', 'build', 'test', 'deploy']
```

---

## 7. Big-O Complexity & `sortedcontainers`

### 7.1 Big-O of Built-in Structures

| Operation | `list` | `deque` | `dict` / `set` | `heapq` (on `list`) |
| :--- | :--- | :--- | :--- | :--- |
| Index / Key lookup | $O(1)$ | $O(n)$ | $O(1)$ avg | $O(1)$ for min (`[0]`) |
| Append / Push right | $O(1)$ amortized | $O(1)$ | — | $O(\log n)$ (`heappush`) |
| Pop right | $O(1)$ | $O(1)$ | — | $O(\log n)$ (`heappop`) |
| Insert / Pop left | $O(n)$ | $O(1)$ | — | — |
| Membership (`x in c`) | $O(n)$ | $O(n)$ | $O(1)$ avg | $O(n)$ |
| Sort / Heapify | $O(n \log n)$ | — | — | $O(n)$ (`heapify`) |

### 7.2 `sortedcontainers` Awareness

Python's standard library does **not** include a self-balancing binary search tree (like C++ `std::map` or Java `TreeMap`). If you ever need a list, dict, or set that stays **automatically sorted** with $O(\log n)$ inserts, deletes, and range queries (`irange`), the widely used third-party package **`sortedcontainers`** (`SortedList`, `SortedDict`, `SortedSet`) is pure Python and remarkably fast.

---

## 8. Copying, Serialization, `mmap`, and Advanced `enum`

### 8.1 `copy`: Shallow vs Deep Copy

- **Assignment (`b = a`)**: Both names point to the exact same object.
- **Shallow copy (`copy.copy(a)` or `a.copy()`)**: Creates a new outer container, but inner nested objects are **shared**.
- **Deep copy (`copy.deepcopy(a)`)**: Recursively copies the outer container **and** all nested objects.

```python
import copy

original = [[1, 2], [3, 4]]
shallow = copy.copy(original)
deep = copy.deepcopy(original)

original[0].append(99)
print(shallow)  # [[1, 2, 99], [3, 4]] — inner list was shared!
print(deep)     # [[1, 2], [3, 4]]     — completely independent
```

---

### 8.2 `pickle` (and Its Security Risks), `marshal`, and `shelve`

| Module | Purpose | Key Warning / Fact |
| :--- | :--- | :--- |
| **`pickle`** | Serializes almost any Python object to bytes. | **CRITICAL SECURITY RISK:** Never unpickle data from untrusted sources! Unpickling can execute arbitrary Python code (`__reduce__`) and compromise your machine. Use JSON for untrusted data. |
| **`marshal`** | Internal format Python uses for `.pyc` bytecode files. | Not guaranteed compatible across Python versions; also unsafe for untrusted data. |
| **`shelve`** | Persistent `dict`-like key-value file store on disk. | Uses `pickle` under the hood—same security warning applies; not safe for concurrent multi-process writes. |

```python
import pickle

data = {"user": "abhi", "roles": ["admin", "dev"]}
blob = pickle.dumps(data)
restored = pickle.loads(blob)  # Only do this on data YOU created and trust!
```

---

### 8.3 `mmap` Introduction

**Analogy:** Instead of reading a 2 GB book into your backpack (`file.read()`), you **lay the book open on a table** and look straight at page 500.

`mmap` maps a file on disk directly into your process's virtual memory space. The OS loads pages lazily as you slice or search them, letting you scan huge files with minimal RAM.

> **Deep Dive (Optional / Skim for Now): `mmap` Example**
> ```python
> import mmap
>
> with open("large.log", "rb") as f:
>     with mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ) as mm:
>         pos = mm.find(b"ERROR")
>         if pos != -1:
>             print("First error at byte:", pos)
> ```
> Remember: `mmap` treats the file as a mutable/readable byte array, and you cannot `mmap` an empty (0-byte) file.

---

### 8.4 Advanced `enum` Usage

Enums prevent "magic strings" and "magic numbers". Beyond basic `Enum`, Python's `enum` module offers:

- **`IntEnum` / `StrEnum` (Python 3.11+):** Behave like `int` or `str` directly (great for JSON serialization and HTTP status codes).
- **`Flag` / `IntFlag`:** Combine permissions with bitwise `|`, `&`, `~`.
- **`auto()` & `@unique`:** Auto-assign values and guarantee no two members share the same value.

```python
from enum import StrEnum, Flag, auto, unique

@unique
class HttpMethod(StrEnum):
    GET = auto()   # 'get'
    POST = auto()  # 'post'

class Permission(Flag):
    READ = auto()
    WRITE = auto()
    EXECUTE = auto()
    RW = READ | WRITE

user_perms = Permission.READ | Permission.WRITE
print(Permission.READ in user_perms)  # True
print(user_perms == Permission.RW)    # True
```

---

## Common Pitfalls

1. **Using `list.pop(0)` in a loop:** Shifting elements costs $O(n)$ per pop ($O(n^2)$ total). Switch to `collections.deque.popleft()`.
2. **Reading a `defaultdict` key just to check it:** `if my_dd["missing"]:` silently inserts `"missing"` with a default value. Use `"missing" in my_dd`.
3. **Unpickling untrusted bytes:** `pickle.loads(untrusted)` is an instant Remote Code Execution (RCE) vulnerability. Use `json` or `struct` for external input.
4. **Comparing hashes with `==`:** Use `hmac.compare_digest()` to avoid timing side-channel leaks.

---

## Practice Exercises

1. **LRU Cache with `OrderedDict`:** Implement a small `LRUCache(capacity)` class using `OrderedDict` with `get(key)` and `put(key, value)` in $O(1)$ time.
2. **Binary Packet Parser:** Use `struct.pack` and `struct.unpack` with network byte order (`!`) to encode and decode a sensor reading: `(sensor_id: uint16, timestamp: uint32, temperature: float32)`.
3. **Build Pipeline:** Given a dictionary of build targets and their dependencies, use `graphlib.TopologicalSorter` to print a valid build order, and test what happens when you introduce a cycle.

---

## Key Takeaways

- Pick specialized containers (`deque`, `defaultdict`, `Counter`, `ChainMap`) over forcing `list` and `dict` to do everything.
- Use `heapq` for priority queues, `bisect` for binary search on sorted lists, and `queue` for thread-safe producer-consumer pipelines.
- Use `bytes`, `bytearray`, `memoryview`, `struct`, and explicit endianness (`!` / `>` / `<`) for zero-copy, portable binary protocols.
- Never unpickle untrusted data, and always compare secrets/HMACs with `hmac.compare_digest()`.

---

## Quick Cheat Sheet

| Use Case | Recommended Tool |
| :--- | :--- |
| Fast append/pop on both ends ($O(1)$) | `collections.deque` |
| Frequency counting | `collections.Counter` |
| Layered config / scopes without copying | `collections.ChainMap` |
| Priority queue (min-heap) | `heapq` (with `itertools.count()` tie-breaker) |
| Binary search / insertion in sorted list | `bisect.bisect_left` / `bisect.insort` |
| Thread-safe producer-consumer queue | `queue.Queue` |
| Zero-copy slice of `bytes` / `bytearray` | `memoryview` |
| Pack/unpack fixed binary protocol | `struct.pack` / `struct.unpack` with `!` |
| Constant-time hash / HMAC check | `hmac.compare_digest()` |
| Dependency ordering (DAG) | `graphlib.TopologicalSorter` |

---

## Mastery Checkpoint

Before moving on to Chapter 8, make sure you can answer **yes** to every item:

- [ ] Can I choose between `list`, `deque`, `defaultdict`, `Counter`, and `ChainMap` based on their Big-O trade-offs?
- [ ] Can I implement a priority queue with `heapq` and avoid tie-breaker comparison errors on custom objects?
- [ ] Do I know how `memoryview` avoids copying bytes and how `struct` handles endianness (`!`, `>`, `<`)?
- [ ] Do I understand why `hmac.compare_digest()` and slow KDFs (`scrypt`, `argon2`) matter for security, and why `pickle` must never be used on untrusted data?
- [ ] Can I resolve a dependency graph and detect cycles using `graphlib.TopologicalSorter`?

---

> **Next:** [Chapter 8: Regular Expressions →](./ch08-regular-expressions.md)
