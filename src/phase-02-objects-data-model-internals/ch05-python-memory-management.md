# Chapter 5: Python Memory Management

> **Navigation:** [← Phase 2 Home](./README.md) | [← Chapter 4](./ch04-namespaces-scope-and-name-binding.md) | [Chapter 6 →](./ch06-python-execution-internals.md)

---

## 1. Introduction

Every variable you create, every list you append to, and every function you call takes up space in your computer's RAM. In languages like C or C++, you manually ask the operating system for memory and manually hand it back when you are done—forget to hand it back and you leak memory; hand it back too early and your program crashes.

Python takes that burden off your shoulders. You never call `malloc()` or `free()` yourself. Instead, Python runs an automated memory management system behind the scenes that allocates space for objects, tracks who is still using them, cleans up leftovers, and recycles small chunks of memory at high speed.

Understanding how this system works turns mysterious production bugs—like a web worker whose RAM climbs endlessly or a tight loop that allocates millions of tiny objects—into problems you can diagnose and fix with precision.

---

## 2. Prerequisites

Before reading this chapter, you should be comfortable with:
- **Variables as name bindings (labels, not boxes)** — covered in Phase 1, Chapter 1.
- **Objects, classes, and attributes (`__dict__`, `__slots__`)** — covered in Phase 2, Chapter 1.
- **Scopes and namespaces** — covered in Phase 2, Chapter 4.

---

## 3. Simple Point-by-Point Explanations

### 3.1 Memory Allocation Overview

Think of Python's memory manager as a **multi-tier warehouse**.
- When you need a huge pallet (a multi-megabyte NumPy buffer or giant string), the warehouse manager goes straight to the **city's central depot** (the operating system's `malloc` / `mmap`).
- When you need thousands of tiny cardboard boxes (integers, small tuples, class instances), going to the city depot every time would be painfully slow. So Python rents a few large **shipping containers** (arenas) from the city and runs its own fast, internal **box-dispensing system** (`pymalloc`) inside them.

### 3.2 Stack Frames vs. Heap Objects

Imagine a **chef's workbench** (the call stack) next to a **giant pantry** (the heap).
- **Stack frames:** When a function is called, Python creates a frame representing that function's active execution—its local variable slots, instruction pointer, and evaluation stack. In CPython, frames are allocated in a contiguous slab (one unbroken block of memory) for speed—specifically using lightweight `_PyInterpreterFrame` structs under the hood—and when the function returns, that frame disappears.
- **Heap objects:** Every Python *value*—every `int`, `str`, `list`, `dict`, `function`, and even `None`—lives on the **heap** (the giant pantry). Local variables inside a stack frame do **not** hold the object's bytes directly; they hold **pointers** (addresses) pointing to objects in the pantry.

Because objects live on the heap, returning an object from a function is cheap and safe: the workbench (stack frame) is cleared, while the object in the pantry (heap) stays alive as long as the caller holds a label pointing to it.

### 3.3 Everything Lives on the Heap: The `PyObject` Layout

Every Python object is stored in C as a struct that starts with a standard header called `PyObject`. Think of `PyObject` as a **shipping label** glued to the front of every box in the pantry. Regardless of whether the box holds an integer, a list, or a custom `User` instance, the shipping label always has two core fields:

1. **`ob_refcnt` (Reference Count):** How many labels/pointers currently point to this object.
2. **`ob_type` (Type Pointer):** A pointer to the object's class/type object (e.g., `int`, `str`, `list`), which tells Python what operations are valid on it and how big it is.

> **Deep Dive (Optional / Skim for Now):**
> In CPython's C headers (`Include/object.h`), a simplified view of `PyObject` looks like this:
> ```c
> typedef struct _object {
>     Py_ssize_t ob_refcnt;   // In 3.12+, part of a union with immortal/flags; in 3.13+ free-threaded, split into local/shared refcounts
>     PyTypeObject *ob_type;
> } PyObject;
> ```
> Variable-sized objects (like `str`, `bytes`, `tuple`, `list`) use `PyVarObject`, which adds a third field: `ob_size` (the number of items in the container). On a 64-bit machine, `ob_refcnt` (8 bytes) + `ob_type` (8 bytes) = **16 bytes of header overhead** on every single object before any payload data is even stored.

### 3.4 `sys.getsizeof` and Its Limits

`sys.getsizeof(obj)` asks an object: *"How many bytes do you, personally, occupy in memory?"*

```python
import sys

print(sys.getsizeof(0))       # 28 bytes (header + small digit payload)
print(sys.getsizeof([]))      # 56 bytes (empty list header + pointer array metadata)
print(sys.getsizeof({}))      # 64 bytes (empty dict header + table metadata)
```

**The crucial limit:** `sys.getsizeof()` is **shallow**. It measures the container *shell*, **not** the objects inside it!

Imagine weighing an empty cardboard envelope that contains three gift cards worth \$500 each, or a folder holding addresses to three houses. `sys.getsizeof([big_string_1, big_string_2])` only measures the list's array of pointers (~8 bytes per slot), **not** the megabytes inside `big_string_1` and `big_string_2`. To measure deep/recursive memory usage, you need a recursive walker (or tools like `pympler.asizeof` or `tracemalloc`).

### 3.5 Reference Counting

Reference counting is Python's primary, immediate cleanup mechanism.

Think of a **library book with a sign-out tally** on the cover:
- Every time someone checks out a reference to the object (assigning to a variable, appending to a list, passing to a function), the tally (`ob_refcnt`) goes **+1**.
- Every time a reference disappears (a variable goes out of scope, `del x`, a list item is overwritten, a function returns), the tally goes **-1**.
- The instant the tally hits **0**, nobody can possibly reach that object anymore. Python **immediately** runs its destructor and reclaims its memory.

**Pros:** Deterministic, instant cleanup (files/locks close right away when unreferenced), no sudden stop-the-world pauses for normal objects.
**Cons:**
1. Every assignment or function call has to increment/decrement a counter.
2. It **cannot** detect **reference cycles** (Object A points to Object B, and Object B points to Object A—both have refcount ≥ 1 even when nothing in your program can reach either of them!).

### 3.6 `sys.getrefcount`

You can inspect an object's current reference count with `sys.getrefcount(obj)`.

```python
import sys

a = [1, 2, 3]
print(sys.getrefcount(a))  # Prints 2, NOT 1!
```

**Why does it print 2 instead of 1?** Because passing `a` as an argument into `sys.getrefcount(a)` temporarily creates a **second** reference (the parameter inside `getrefcount`) for the duration of the call! As soon as `getrefcount` returns, the count drops back to 1.

### 3.7 Reference Cycles and the Cyclic Garbage Collector

Suppose two objects point to each other:

```python
a = []
b = []
a.append(b)
b.append(a)
del a
del b
```

Now `a` and `b` are unreachable from your program, yet `a`'s refcount is `1` (held by `b`) and `b`'s refcount is `1` (held by `a`). Reference counting alone will **never** free them!

To solve this, CPython includes a **cyclic garbage collector** (`gc` module). Think of it as a **nighttime building inspector**:
- It only tracks **container objects** that *could* possibly form cycles (`list`, `dict`, `set`, `tuple`, user-defined class instances, functions). Simple scalars like `int`, `float`, and `str` cannot hold references to other objects, so the cyclic GC completely ignores them.
- Periodically, the inspector walks through the tracked containers, tentatively subtracts internal references between tracked objects, and finds any isolated islands of objects that have **zero external references** from the rest of the program. Those islands are cyclic garbage and get collected.

```mermaid
flowchart LR
    P["Program Root (Stack / Globals)"] --> X["Live Object X (refcount = 1)"]
    subgraph CycleIsland ["Unreachable Cycle Island (Collected by Cyclic GC)"]
        direction LR
        A["List A (refcount = 1 from B)"] --> B["List B (refcount = 1 from A)"]
        B --> A
    end
```

### 3.8 Generational Collection, the `gc` Module, Thresholds, and `gc.collect`

Scanning *every* container in a huge Python application every few milliseconds would be slow. Python uses the **weak generational hypothesis**: *most objects die young* (temporary lists, dicts, and instances created inside a function usually become garbage right away).

CPython organizes tracked containers into **three generations**:
- **Generation 0 (Gen 0):** Newly allocated containers. Checked very frequently.
- **Generation 1 (Gen 1):** Survivors of Gen 0 collections. Checked less often.
- **Generation 2 (Gen 2):** Long-lived survivors (modules, globals, caches). Checked rarely.

*(Note: In Python 3.14, CPython introduced incremental collection for the oldest generation to reduce pause times while keeping the same `gc` API.)*

You can inspect and control the collector via the `gc` module:
- `gc.get_threshold()`: Returns `(threshold0, threshold1, threshold2)`—for example `(2000, 10, 0)` in Python 3.14, where `threshold2` is `0` because 3.14 replaced traditional Gen 2 sweeps with incremental collection of the old generation (historically `(700, 10, 10)` in older 3.x releases). When net allocations minus deallocations in Gen 0 exceed `threshold0`, Gen 0 is collected; after `threshold1` Gen 0 collections, Gen 1 is collected.
- `gc.get_count()`: Returns the current `(count0, count1, count2)` counters.
- `gc.collect(generation=2)`: Forces an immediate collection and returns the number of unreachable objects found and freed.
- `gc.disable()` / `gc.enable()`: Turns automatic cyclic GC off/on (reference counting still runs!).

### 3.9 `pymalloc`: Arenas, Pools, and Blocks

When Python needs a small object (≤ 512 bytes), it avoids calling the OS `malloc()` directly and uses **`pymalloc`**, its specialized small-object allocator.

Think of `pymalloc` as a **three-level apartment complex**:
1. **Arena (256 KiB, or 1 MiB on 64-bit systems in newer builds / historically 256 KiB; `KiB` = 1,024 bytes, `MiB` = 1,024 KiB):** A whole apartment building requested from the OS via `mmap` (Linux/macOS) or `VirtualAlloc` (Windows)—system calls that reserve raw memory pages directly from the operating system.
2. **Pool (4 KiB — typically 1 OS memory page):** Each floor of the building. Every pool is dedicated to **one specific size class** (e.g., 16-byte blocks, 32-byte blocks, 64-byte blocks—multiples of 8 or 16 bytes).
3. **Block:** An individual apartment unit of fixed size inside a pool. When you allocate a 40-byte object, `pymalloc` hands you one free 40-byte (or 48-byte) block from a matching pool in O(1) time.

```mermaid
flowchart TD
    OS["Operating System (mmap / malloc)"] -->|"Allocates large chunks"| Arena["Arena (256 KiB / 1 MiB)"]
    Arena -->|"Divided into 4 KiB pages"| Pool1["Pool A (4 KiB, 32-byte size class)"]
    Arena -->|"Divided into 4 KiB pages"| Pool2["Pool B (4 KiB, 64-byte size class)"]
    Pool1 --> B1["Block 1 (32 B)"]
    Pool1 --> B2["Block 2 (32 B)"]
    Pool2 --> B3["Block 1 (64 B)"]
    Pool2 --> B4["Block 2 (64 B)"]
```

**Important side effect:** When a small object is freed, its block goes back into its **Pool's free list** (a linked list of available empty slots waiting to be reused) so Python can hand it out again immediately. Python only returns memory to the OS when an **entire Arena** becomes completely empty! That is why a Python process's **RSS** (Resident Set Size—the actual physical RAM currently held by the process, as shown in `top` or `htop`) often stays high after a big temporary burst: Python is holding onto those arenas for future small objects rather than returning them to the OS.

### 3.10 Small-Object Allocator vs. System `malloc`

Python routes allocation requests based on size:
- **≤ 512 bytes:** Handled by `pymalloc` (fast, zero OS syscalls for individual objects, minimal fragmentation).
- **> 512 bytes:** Routed directly to the system `malloc()` (or `mmap()` for huge allocations). When freed, the system allocator can return large chunks directly to the OS.

> **Deep Dive (Optional / Skim for Now):**
> CPython actually exposes three allocator domains in `Include/cpython/pymem.h`:
> - `PyMem_RawMalloc`: Thin wrapper over OS `malloc` (thread-safe without the GIL).
> - `PyMem_Malloc`: General-purpose Python memory (uses `pymalloc` for small sizes).
> - `PyObject_Malloc`: Object allocator (also backed by `pymalloc` for ≤ 512 bytes).
> Under free-threaded builds (PEP 703, Python 3.13t/3.14t), `pymalloc` is replaced by **mimalloc**, a high-performance thread-safe allocator, because traditional `pymalloc` relied on the GIL for lock-free pool access.

### 3.11 Interning and the Small-Integer Cache

To save memory and speed up equality checks on very common immutable values, CPython reuses pre-built or cached objects:
- **Small-integer cache:** Integers from **`-5` to `256`** are pre-allocated at interpreter startup. Whenever you compute `10 + 5`, Python hands you a reference to the existing `15` object instead of allocating a new one.
- **String interning:** Short identifier-like strings (such as variable names, dictionary keys, and compile-time string literals made of ASCII letters, digits, and underscores) are often **interned**—stored in a global intern table so identical strings share the same memory address. You can also request this explicitly with `sys.intern(s)`.

*Warning:* Interning is an **implementation optimization**, not a language guarantee! Always compare values with `==`, never `is` (except for singletons like `None`, `True`, `False`).

### 3.12 Immortal Objects (PEP 683)

Before Python 3.12, even `None`, `True`, `False`, small integers (`-5` to `256`), and interned strings had normal reference counts—meaning every time any function used `None`, Python had to increment and decrement `None`'s `ob_refcnt`.

**PEP 683 (Python 3.12+)** solved this with **Immortal Objects**. An immortal object has a special sentinel bit pattern in `ob_refcnt`. When `Py_INCREF` or `Py_DECREF` sees that an object is immortal, it **skips modifying `ob_refcnt` completely**. `None`, `True`, `False`, small ints `-5..256`, and static types are immortal—they live forever and never get freed.

> **Deep Dive (Optional / Skim for Now):**
> Skipping `ob_refcnt` updates on immortal objects also solved two subtle multi-core and multi-process performance problems:
> 1. **Copy-on-write (CoW) breakage in multi-process servers (`fork`):** Worker processes shared read-only memory pages with the parent until they incremented `None`'s refcount—dirtying the page and forcing the OS to copy it!
> 2. **Multi-core cache-line bouncing:** In subinterpreters or multi-threaded code, millions of threads modifying `None`'s refcount fought over the same CPU cache line.

### 3.13 Weak References (`weakref`, `WeakValueDictionary`, `WeakSet`)

Normally, holding a reference to an object keeps it alive (`ob_refcnt >= 1`). A **weak reference** is like writing down a friend's **hotel room number** without putting your name on the hotel reservation: you can visit them if they are still checked in, but you don't stop the hotel from checking them out when everyone else leaves.

- `weakref.ref(obj)`: Creates a weak reference. Calling `r()` returns `obj` if it is still alive, or `None` if it has been garbage-collected.
- `weakref.WeakValueDictionary()`: A dictionary where values are held weakly. Great for **caches**: if the rest of your program drops an object, it automatically vanishes from the cache instead of leaking memory!
- `weakref.WeakSet()`: A set of weak references (useful for observer/listener registries so dead listeners don't stay pinned in memory).

*(Note: Built-in `int`, `str`, `list`, `dict`, and `tuple` do not support weak references directly, though custom classes and subclasses of `list`/`dict` do unless they define `__slots__` without `'__weakref__'`.)*

### 3.14 Memory Leaks in Python

Wait—if Python has automatic reference counting *and* a cyclic garbage collector, how can a Python program leak memory?

A **Python memory leak** happens whenever objects stay **reachable** (so Python *cannot* free them) even though your code will never use them again:
1. **Unbounded globals & module-level lists/dicts:** Appending request logs or events to a global list and never clearing it.
2. **Unbounded caches:** Using `@functools.lru_cache(maxsize=None)` or `@functools.cache` on functions called with unique user IDs or timestamps—the cache grows forever.
3. **Closures capturing large objects:** A small callback function stored long-term (e.g., an event handler) that accidentally captures a 50 MB DataFrame in its enclosing scope.
4. **Reference cycles with problematic finalizers or uncollectable C objects:** Historically (pre-PEP 442 in Python 3.4), cycles with `__del__` couldn't be collected at all; today Python handles most `__del__` cycles, *unless* a finalizer resurrects the object or a C extension holds a cycle without `tp_traverse` (the C-level helper that lists an object's references so the cyclic GC can trace them).
5. **C extensions:** C/C++ libraries (database drivers, image processors) that allocate raw `malloc()` memory and forget to `free()` it, or forget `Py_DECREF`.

### 3.15 `__slots__` for Memory Savings

By default, every instance of a Python class stores its attributes in a per-instance dictionary (`obj.__dict__`). A `dict` is flexible, but an empty `dict` takes **64 bytes** (plus the `PyObject` and hash table overhead—often 100+ bytes per instance!).

If you have 1,000,000 `Point(x, y)` instances, 1,000,000 dictionaries waste over 100 MB of RAM.

Adding `__slots__ = ("x", "y")` tells Python: *"Do not create a `__dict__` for each instance. Instead, store `x` and `y` in fixed, compact slots directly inside the object's C struct."*

- **Savings:** Typically cuts per-instance memory by **40%–60%** and speeds up attribute access slightly.
- **Trade-off:** Instances cannot have arbitrary new attributes added at runtime unless `'__dict__'` is included in `__slots__`, and weak references require `'__weakref__'` in `__slots__`.

### 3.16 `tracemalloc` and Snapshot Diffs

Python's built-in `tracemalloc` module tracks **where** memory was allocated (exact file and line number). Think of it as an **accounting ledger** that records the receipt for every allocation.

Typical workflow:
1. `tracemalloc.start()`
2. Take a baseline snapshot: `snap1 = tracemalloc.take_snapshot()`
3. Run the suspicious workload.
4. Take a second snapshot: `snap2 = tracemalloc.take_snapshot()`
5. Compare them: `diff = snap2.compare_to(snap1, "lineno")` and print the top 10 offenders.

### 3.17 `objgraph`, `pympler`, and `memray` Awareness

When built-in tools aren't enough, the Python ecosystem has three standout memory tools:
- **`objgraph`:** Visualizes object reference graphs—great for answering *"Why is this object still alive? What is pointing to it?"* (`objgraph.show_backrefs()`).
- **`pympler`:** Provides `asizeof()` for **deep** recursive object sizing and `SummaryTracker` to see which types (`dict`, `str`, `User`) grew between two points.
- **`memray` (by Bloomberg):** A high-speed profiler for Linux/macOS that tracks **both Python and native C/C++ allocations** (e.g., inside NumPy or C extensions) with **flamegraphs** (stacked visual charts showing which call paths consumed the most memory) and leak tables.

### 3.18 The `resource` Module and Memory Limits

On Unix/Linux systems, the standard-library `resource` module lets a process inspect or cap its own resource usage (like `RLIMIT_AS` for the **virtual address space** limit—the total memory range the OS lets a process map—or `getrusage(RUSAGE_SELF).ru_maxrss` for peak resident memory).

```python
import resource

# Peak RSS in kilobytes on Linux (bytes on macOS)
peak_kb = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
print(f"Peak RSS: {peak_kb} KB")
```

Setting a hard cap (`resource.setrlimit(resource.RLIMIT_AS, (limit, limit))`) causes `MemoryError` when exceeded—useful in sandboxes or worker processes so one runaway job doesn't **OOM-kill** (Out-Of-Memory kill, where the OS kernel forcibly terminates processes when system RAM runs out) the entire server.

### 3.19 Object Lifetime and Finalization

An object's lifetime follows a clear lifecycle:
1. **Creation:** `__new__` allocates the object (refcount starts at 1).
2. **Initialization:** `__init__` populates its attributes.
3. **Active life:** References are copied, passed around, and dropped (`ob_refcnt` rises and falls).
4. **Death & Finalization:** When `ob_refcnt` hits 0 (or the cyclic GC breaks an unreachable cycle), Python runs `__del__(self)` if defined, then deallocates the object's memory.

**Best practice:** Never rely on `__del__` for critical cleanup like closing files, sockets, or database connections! In Python, `__del__` timing is not guaranteed for cyclic objects or at interpreter shutdown. Always use **`with` statements (context managers)** or `weakref.finalize()` for deterministic cleanup.

---

## 4. How It Works Under the Hood

Let's trace what happens in CPython when you execute:

```python
def make_pair(n):
    items = [n, n + 1]
    return items
```

1. **Frame setup:** Calling `make_pair(1000)` pushes an interpreter frame onto CPython's contiguous frame stack.
2. **Small-int vs. heap int:** `1000` is outside the `-5..256` small-int cache, so it was allocated as a 28-byte `PyLongObject` (starting with `PyObject` header: `ob_refcnt` + `ob_type`) inside a 32-byte `pymalloc` block.
3. **List creation:** `items = [n, n + 1]` requests a `PyListObject` (56 bytes, also from `pymalloc`) plus a small pointer array of 2 `PyObject *` slots (16 bytes on 64-bit).
4. **Refcounts updated:** Both `1000` and `1001` have their `ob_refcnt` incremented because the list's pointer array now points to them.
5. **Return:** `make_pair` returns `items` to the caller. The frame is popped, its local reference to `items` is dropped, and the caller now holds the reference—so `items`, `1000`, and `1001` stay alive on the heap.

---

## 5. Step-by-Step Code Examples

### Example 1: `sys.getsizeof` vs. Deep Size & `sys.getrefcount`

```python
import sys

big_str = "x" * 100_000
container = [big_str]

print("Shallow size of container:", sys.getsizeof(container), "bytes")
print("Size of big_str itself:", sys.getsizeof(big_str), "bytes")

x = [1, 2, 3]
print("Refcount inside getrefcount:", sys.getrefcount(x))  # 2 (x + getrefcount arg)
y = x
print("Refcount after y = x:", sys.getrefcount(x))         # 3
del y
print("Refcount after del y:", sys.getrefcount(x))         # 2
```

### Example 2: Breaking Reference Cycles with `gc`

```python
import gc

class Node:
    def __init__(self, name):
        self.name = name
        self.partner = None

a = Node("A")
b = Node("B")
a.partner = b
b.partner = a  # Reference cycle!

del a, b       # Refcounts are still 1 each!

collected = gc.collect()
# Often prints 4 (the 2 Node instances + their 2 __dict__ objects) rather than 2!
print("Unreachable cyclic objects collected:", collected)
```

### Example 3: `__slots__` Memory Savings

```python
import sys

class RegularPoint:
    def __init__(self, x, y):
        self.x = x
        self.y = y

class SlottedPoint:
    __slots__ = ("x", "y")
    def __init__(self, x, y):
        self.x = x
        self.y = y

p1 = RegularPoint(1, 2)
p2 = SlottedPoint(1, 2)

print("RegularPoint + __dict__:", sys.getsizeof(p1) + sys.getsizeof(p1.__dict__))
print("SlottedPoint (no __dict__):", sys.getsizeof(p2))
```

### Example 4: Weak References for a Self-Cleaning Cache

```python
import weakref

class ExpensiveAsset:
    def __init__(self, name):
        self.name = name

cache = weakref.WeakValueDictionary()

asset = ExpensiveAsset("hero_texture.png")
cache["hero"] = asset
print("In cache while alive:", "hero" in cache)  # True

del asset  # Last strong reference dropped!
print("In cache after del:", "hero" in cache)    # False (auto-removed!)
```

### Example 5: Finding Allocations with `tracemalloc`

```python
import tracemalloc

tracemalloc.start()
snap1 = tracemalloc.take_snapshot()

# Simulate a leak/large allocation
leaked = [f"item-{i}" for i in range(50_000)]

snap2 = tracemalloc.take_snapshot()
top_stats = snap2.compare_to(snap1, "lineno")

for stat in top_stats[:3]:
    print(stat)

tracemalloc.stop()
```

---

## 6. Common Beginner Mistakes

1. **Trusting `sys.getsizeof()` on containers:** Beginners run `sys.getsizeof(my_list)` and think a list of 10,000 dicts only uses 80 KB—forgetting it only counts the pointer array, not the 10,000 dicts.
2. **Using `is` to check integer or string equality:** `a = 257; b = 257; a is b` can be `False` in the REPL because `257` is outside the `-5..256` cache. Always use `==` for value equality.
3. **Expecting RSS memory to drop immediately after `del big_list`:** `pymalloc` keeps freed small-object pools inside its arenas for reuse. High RSS doesn't always mean a leak—check whether memory keeps growing on repeated runs.
4. **Relying on `__del__` to close files or DB connections:** Use `with` context managers; `__del__` may run late or behave unpredictably during interpreter shutdown.
5. **Forgetting `'__weakref__'` in `__slots__`:** If you use `__slots__` and later try to put instances into a `WeakValueDictionary` or `WeakSet`, Python raises `TypeError: cannot create weak reference` unless `'__weakref__'` is listed in `__slots__`.

---

## 7. Real-World Usage

- **Web servers (`gunicorn`, `uvicorn`):** Pre-loading code before `fork()` takes advantage of PEP 683 immortal objects so worker processes don't copy-on-write shared memory pages just by touching `None` or `True`.
- **High-volume data pipelines & ORMs:** Libraries like `SQLAlchemy`, `Pydantic`, and `attrs` use `__slots__` on millions of row/model objects to cut RAM usage in half.
- **Production leak hunting:** Engineers enable `tracemalloc` on staging or run `memray` in production-like loads to pinpoint exact lines of code—or native C extensions—holding onto memory.

---

## 8. Quick Cheat Sheet

| Concept / Tool | What It Does | Key Gotcha / Note |
| :--- | :--- | :--- |
| `PyObject` | Base C header (`ob_refcnt`, `ob_type`) | 16 bytes overhead on 64-bit |
| `sys.getsizeof(x)` | Shallow byte size of `x` | Does **not** include referenced children |
| `sys.getrefcount(x)` | Current reference count | Always +1 higher due to call argument |
| `gc.collect()` | Runs cyclic garbage collector | Only needed for reference cycles |
| `pymalloc` | Arenas → Pools → Blocks (≤ 512 B) | Keeps arenas until completely empty |
| Small-int cache | Pre-allocates `-5` to `256` | Use `==`, never `is`, for numbers |
| PEP 683 Immortals | Objects with frozen `ob_refcnt` | `None`, `True`, `False`, small ints |
| `weakref` | Non-owning reference | Auto-clears when strong refs hit 0 |
| `__slots__` | Replaces per-instance `__dict__` | Saves ~40–60% RAM on many instances |
| `tracemalloc` | Tracks Python allocation lines | Use `snap2.compare_to(snap1, "lineno")` |

---

## 9. Practice Exercises

1. **Refcount Detective:** Write a short script that creates a list `nums = [10, 20]`, prints `sys.getrefcount(nums)`, appends `nums` to another list `outer = [nums]`, prints the refcount again, and then deletes `outer` to watch it drop back down.
2. **Cycle Breaker:** Create two class instances that reference each other, disable automatic GC with `gc.disable()`, delete both variables, and verify with `gc.collect()` that the cycle is still there until you collect it manually. Re-enable GC afterward with `gc.enable()`.
3. **`__slots__` Benchmark:** Create 100,000 instances of a 3-attribute class with and without `__slots__`, and use `tracemalloc` to measure the exact peak memory difference.
4. **Leak Finder:** Write a function that accidentally appends strings to a module-level cache list on every call. Use `tracemalloc` snapshots before and after 10,000 calls to pinpoint the exact line causing the growth.

---

## 10. Mastery Checkpoint

Before moving to Chapter 6, make sure you can answer these without peeking:
- [ ] Why does `sys.getsizeof(my_list)` underreport the true memory used by a list of strings?
- [ ] What problem does the cyclic garbage collector solve that reference counting cannot?
- [ ] How do `pymalloc` arenas, pools, and blocks work together for objects ≤ 512 bytes?
- [ ] Why were immortal objects (PEP 683) introduced in Python 3.12+?
- [ ] Name three common ways a Python program can leak memory despite having garbage collection.

---

> **Next:** [Chapter 6: Python Execution Internals →](./ch06-python-execution-internals.md)
