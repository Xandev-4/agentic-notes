# How Memory Works in Python: A Visual Beginner’s Guide

**Goal:** Understand what happens inside your computer’s memory (RAM) for every Python concept in Phase 1 — explained from scratch with everyday analogies and visual diagrams.

> **No prior knowledge needed!** If you've ever wondered *"Where do variables actually live?"*, *"Why did changing `b` also change `a`?"*, or *"What is a pointer?"*, this guide shows you the exact picture.

---

## 1. What Is Computer Memory (RAM) in General?

Think of **RAM (Random Access Memory)** like a **giant building full of numbered storage lockers**:
- Every locker has a unique **address** (a number like `0x1000`, `0x1008`, `0x1010`).
- Inside each locker, the computer can only store **1 byte** (8 tiny on/off switches, called **bits**, like `01000001`).
- Bigger things (like a 64-bit number or a word) take up **multiple lockers next to each other**.

```text
RAM (The Giant Locker Building)
┌────────────┬────────────────────────┐
│ Address    │ What's Inside (Bytes)  │
├────────────┼────────────────────────┤
│ 0x1000     │ 00101010  (1 byte)     │
│ 0x1001     │ 00000000               │
│ 0x1002     │ ...                    │
└────────────┴────────────────────────┘
```

In **C or C++**, a variable is like **owning a locker** and putting a number directly inside it.  
In **Python**, variables work differently — **objects** live in the warehouse, and **names** are sticky notes pointing to their locker addresses!

---

## 2. Stack vs. Heap (The Desk vs. The Warehouse)

Python splits your program’s memory into two main areas:

1. **The Call Stack (Your Desk):**
   - Fast, small, temporary workspace.
   - Holds **frames** (one sheet of paper per running function) and **local variable names** (sticky notes with addresses written on them).
   - When a function finishes, its sheet of paper is thrown away automatically.

2. **The Private Heap (The Warehouse):**
   - Huge storage area where **all Python objects live** (`int`, `str`, `list`, `dict`, functions, everything!).
   - Objects stay in the warehouse as long as at least one sticky note (or another object) is still pointing to them.

```mermaid
flowchart LR
    subgraph Stack["Call Stack (Your Desk)"]
        F1["Frame: main"]
        N1["name: x -> 0x2000"]
        N2["name: nums -> 0x3050"]
        F1 --> N1
        F1 --> N2
    end

    subgraph Heap["Private Heap (The Warehouse)"]
        O1["0x2000: int object (value: 42)"]
        O2["0x3050: list object ([1, 2, 3])"]
    end

    N1 -. "points to" .-> O1
    N2 -. "points to" .-> O2
```

---

## 3. What Every Python Object Looks Like in Memory (`PyObject`)

In CPython (standard Python), **nothing** is just a raw number in RAM. Every single value is wrapped in a box called a **`PyObject`** that has:
1. **Reference Count (`ob_refcnt`):** How many sticky notes are currently pointing to this object? When it hits `0`, Python deletes it and frees the memory!
2. **Type Pointer (`ob_type`):** Points to the blueprint (`int`, `str`, `list`, etc.) so Python knows what operations are allowed.
3. **Value / Payload:** The actual data (like `42` or `"hello"`).

```mermaid
flowchart LR
    Obj["PyObject at 0x2000"] --> RC["refcount = 2"]
    Obj --> TP["type = int"]
    Obj --> VAL["value = 42"]
```

---

## 4. Variables, Name Binding, and Rebinding (`x = 10`, `y = x`, `x = 20`)

Because Python names are **sticky notes**, assigning `y = x` does **not** copy the object `10`! It just puts a second sticky note on the **same** object.

```python
x = 10
y = x      # Both x and y point to the SAME 10 object (refcount = 2)
x = 20     # x moves to a NEW 20 object; y STILL points to 10!
```

```mermaid
flowchart LR
    subgraph Step1["Step 1: x = 10, y = x"]
        X1["x"] --> Obj10["int 10 (refcount=2)"]
        Y1["y"] --> Obj10
    end

    subgraph Step2["Step 2: x = 20 (Rebinding)"]
        X2["x"] --> Obj20["int 20 (refcount=1)"]
        Y2["y"] --> Obj10b["int 10 (refcount=1)"]
    end
```

- **Rebinding (`x = 20`):** Moving the sticky note `x` to a different box. `y` is unaffected.
- **`id(x)`:** Shows the warehouse address of the box `x` points to.
- **`x is y`:** Checks *"Do `x` and `y` point to the exact same box?"*
- **`x == y`:** Checks *"Do the boxes contain equal values?"*

---

## 5. Mutability vs. Immutability & Aliasing (`a = [1, 2]`, `b = a`)

- **Immutable objects** (`int`, `float`, `str`, `tuple`, `bool`, `None`): The box is **locked in glass**. You can never change what's inside; you can only create a new box and move your sticky note.
- **Mutable objects** (`list`, `dict`, `set`): The box is an **open whiteboard**. You can add/remove items *inside* the existing box!

If two names point to the **same mutable box** (called **aliasing**), changing the box through `b` also changes what `a` sees:

```python
a = [1, 2]
b = a          # Aliasing: a and b share the SAME list box!
b.append(3)    # Mutates the shared box in place
print(a)       # [1, 2, 3]
```

```mermaid
flowchart LR
    A["a"] --> ListBox["list at 0x4000: [1, 2, 3]"]
    B["b"] --> ListBox
```

---

## 6. How Numbers Are Stored (`int`, `float`, Small-Int Cache)

### Integers (`int`)
- Unlike C (where integers are fixed 32-bit or 64-bit and overflow), Python `int`s grow dynamically! Inside the `PyObject`, Python stores an array of 30-bit chunks (`ob_digit`).
- **Small-Integer Caching (`-5` to `256`):** Python pre-creates `-5` through `256` at startup and reuses them so common numbers don't waste memory.

### Floats (`float`)
- Stored as **64-bit IEEE 754 doubles**: `1` sign bit + `11` exponent bits + `52` significand (fraction) bits.
- Because computers use base-2 (binary), fractions like `0.1` cannot be represented finitely — just like `1/3` (`0.3333...`) in base-10! That's why `0.1 + 0.2 == 0.30000000000000004`.

---

## 7. How Strings (`str`) and `bytes` Are Stored

- **`bytes`:** A raw sequence of 8-bit numbers (`0`–`255`). Good for files, images, and network packets.
- **`str`:** A sequence of **Unicode code points** (characters). Under PEP 393, Python automatically picks the smallest storage width per string:
  - **1 byte/char** if all characters are ASCII/Latin-1 (like `"hello"`).
  - **2 bytes/char** if it has characters like `"€"` or `"α"`.
  - **4 bytes/char** if it has emojis like `"🚀"`.

```text
String: "cat" (1 byte per char)      String: "hi🚀" (4 bytes per char!)
┌─────┬─────┬─────┐                  ┌──────┬──────┬──────┐
│ 'c' │ 'a' │ 't' │                  │ 'h'  │ 'i'  │ '🚀' │
│ 99  │ 97  │ 116 │                  │ 104  │ 105  │128640│
└─────┴─────┴─────┘                  └──────┴──────┴──────┘
```

---

## 8. How Lists and Tuples Are Stored

### Lists (`list`) — Dynamic Array of Pointers
A Python `list` does **not** store the objects directly inside it! It stores a **contiguous array of memory addresses (pointers)** to objects on the heap.

```mermaid
flowchart TB
    List["list at 0x5000 (size=3, capacity=4)"]
    List --> S0["slot 0: 0x2001"]
    List --> S1["slot 1: 0x2090"]
    List --> S2["slot 2: 0x2140"]
    List --> S3["slot 3: (extra spare room!)"]

    S0 -.-> O0["int 10"]
    S1 -.-> O1["str 'hi'"]
    S2 -.-> O2["float 3.14"]
```

- **Why extra spare slots?** When you `.append()`, Python over-allocates extra capacity so most appends are instant **$O(1)$** without copying the whole array every time.
- **Why `[[0] * 3] * 3` is a trap:** Multiplying a list copies the **pointer** 3 times, not the inner list! All 3 rows point to the **same** inner list.

### Shallow Copy vs. Deep Copy
- **Shallow copy (`a.copy()`):** Creates a new outer list, but copies the **same inner pointers** (so nested lists are still shared!).
- **Deep copy (`copy.deepcopy(a)`):** Recursively builds brand-new inner lists too.

```mermaid
flowchart LR
    subgraph Shallow["Shallow Copy: b = a.copy()"]
        OA["a (0x5000)"] --> Inner1["shared inner list [1, 2]"]
        OB["b (0x6000)"] --> Inner1
    end

    subgraph Deep["Deep Copy: c = copy.deepcopy(a)"]
        OA2["a (0x5000)"] --> InnerA["inner list A [1, 2]"]
        OC2["c (0x7000)"] --> InnerC["inner list C [1, 2]"]
    end
```

### Tuples (`tuple`)
- Stored just like a list (an array of pointers), **except** its size is fixed forever and it has **no spare slots** — making tuples slightly smaller and faster than lists.

---

## 9. How Dictionaries (`dict`) and Sets (`set`) Are Stored

A `dict` doesn't search keys one by one! It uses a **Hash Table** so looking up `"alice"` takes **$O(1)$** (instant) time whether there are 10 keys or 10 million keys.

In modern Python (3.7+), a `dict` uses two compact arrays:
1. **`indices` (sparse hash table):** `hash(key) % size` jumps straight to an index slot, which stores the row number in `entries`.
2. **`entries` (dense array):** Stores `(hash, key_pointer, value_pointer)` in **insertion order**!

```mermaid
flowchart LR
    Key["Key: 'age'"] --> Hash["hash('age') -> slot 3"]
    Hash --> Indices["indices[3] = 0"]
    Indices --> Entries["entries[0]: (hash, -> 'age', -> 25)"]
```

- A **`set`** works the exact same way, just without a `value_pointer` (only keys!).
- That is why **keys in a `dict` and items in a `set` must be hashable** (immutable, with a consistent `__hash__` and `__eq__`).

---

## 10. How Functions, Call Stack Frames, and Closures Work in Memory

Every time you call a function, Python creates a new **Frame** on the **Call Stack** to hold that function's local variables.

```python
def add_one(n):
    result = n + 1
    return result

ans = add_one(5)
```

```mermaid
flowchart TB
    subgraph CallStack["Call Stack (Top = Currently Running)"]
        F2["Frame: add_one | n -> 5, result -> 6"]
        F1["Frame: module (main) | add_one -> func, ans -> (waiting)"]
        F2 --> |"returns 6, then pops!"| F1
    end
```

- **Recursion limit:** Because each nested call adds another frame to the stack, infinite recursion fills the stack and raises `RecursionError` (default limit: `1000` frames).
- **Closures (`cell` objects):** When an inner function remembers a variable from an outer function after the outer function returns, Python moves that variable into a tiny **heap `cell` object** so it survives even after the outer stack frame is popped!
