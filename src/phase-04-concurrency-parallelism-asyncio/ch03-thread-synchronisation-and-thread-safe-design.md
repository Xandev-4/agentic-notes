# Chapter 3: Thread Synchronisation and Thread-Safe Design

> **Navigation:** [← Chapter 2: Threads and the GIL](./ch02-threads-and-the-gil.md) | [Phase 4 Home](./README.md) | [Chapter 4: Multiprocessing and Process Pools →](./ch04-multiprocessing-and-process-pools.md)

---

## 1. Introduction

In Chapter 2, you learned how threads let a Python program juggle multiple I/O tasks at once. The moment two threads **share and modify the same data** (a counter, a cache dictionary, a list of results, or a database connection), things can go silently and horribly wrong.

Even worse, threading bugs are **non-deterministic**: your code might pass 999 times in tests and corrupt data on the 1,000th run in production.

In this chapter, you will learn:
- Why seemingly simple lines like `counter += 1` are **not safe** across threads.
- How to coordinate threads using `Lock`, `RLock`, `Semaphore`, `BoundedSemaphore`, `Event`, `Condition`, and `Barrier`.
- How to build clean, lock-free pipelines using `queue.Queue` and the **producer-consumer pattern**.
- How to avoid **deadlocks**, **livelocks**, and **starvation**, and how to debug frozen programs with `faulthandler` and `py-spy`.
- What changes for thread safety in **free-threaded Python** (`3.13t` / `3.14t`).

---

## 2. Prerequisites

- [Chapter 1: Execution Models](./ch01-execution-models.md) — concurrency vs. parallelism, shared memory.
- [Chapter 2: Threads and the GIL](./ch02-threads-and-the-gil.md) — `threading.Thread`, `start()`, `join()`, context switching, and the GIL.

---

## 3. Simple Point-by-Point Explanations

### 3.1 Race Conditions

**Analogy:** Imagine you and your roommate share a fridge and a whiteboard. You look at the whiteboard: *"Milk: 1 carton."* You both independently decide to buy milk, or worse, you both see *"Balance: \$100"*, both withdraw \$80 at the exact same moment, and the bank lets you take \$160 out of a \$100 account.

**Exact Definition:** A **race condition** happens when the correctness of a program depends on the unpredictable timing or interleaving of multiple threads accessing shared mutable state.

Two classic patterns cause almost all race conditions:
1. **Read-Modify-Write:** Reading a value, computing a new one, and writing it back (`counter = counter + 1`).
2. **Check-Then-Act:** Checking a condition and acting on it (`if key not in cache: cache[key] = compute()`). Another thread can slip in between the check and the action!

---

### 3.2 Atomicity in Python (Why `counter += 1` Is Not Atomic)

**Analogy:** Updating a shared whiteboard is not one magic teleportation. You have to:
1. **Read** the number on the board (`10`).
2. **Add** `1` in your head (`11`).
3. **Write** `11` back on the board.

If Thread A reads `10` and pauses to sneeze before writing, Thread B also reads `10`, adds `1`, and writes `11`. Then Thread A wakes up and writes `11`. Two increments happened, yet the board says `11` instead of `12`! One update was **lost**.

**Exact Definition:** An operation is **atomic** if it completes in a single, indivisible step from the perspective of other threads—no thread can observe it half-finished.

In Python, `counter += 1` is **not atomic**. Under the hood, Python compiles it into multiple bytecode instructions:

```text
LOAD_GLOBAL / LOAD_FAST   counter   # 1. Read current value (e.g., 10)
LOAD_CONST                1         # 2. Load 1
BINARY_OP                 +=        # 3. Compute 10 + 1 -> 11
STORE_GLOBAL / STORE_FAST counter   # 4. Write 11 back
```

Even with the GIL enabled, Python can switch threads **between bytecode instructions** (every `sys.getswitchinterval()`, default 5 ms). In free-threaded Python (`3.13t`/`3.14t`), two threads can run those instructions at the exact same nanosecond on different CPU cores!

```mermaid
sequenceDiagram
    participant T1 as "Thread 1"
    participant Mem as "counter = 10"
    participant T2 as "Thread 2"

    Note over T1,T2: "Without a Lock (Lost Update)"
    T1->>Mem: "1. Read counter (gets 10)"
    T2->>Mem: "1. Read counter (gets 10)"
    T1->>T1: "2. Add 1 -> 11"
    T2->>T2: "2. Add 1 -> 11"
    T1->>Mem: "3. Write 11"
    T2->>Mem: "3. Write 11 (Overwrites!)"

    Note over T1,T2: "With a Lock (Safe)"
    T1->>Mem: "Acquire Lock -> Read 10 -> Write 11 -> Release"
    T2->>Mem: "Wait... -> Acquire Lock -> Read 11 -> Write 12 -> Release"
```

---

### 3.3 `Lock` and `RLock`

#### `threading.Lock` (Mutex)
**Analogy:** A single-stall coffee shop **bathroom key**. Only one person can hold the key at a time. Anyone else who wants to go in must wait in line until the holder comes out and hangs the key back on the hook.

**Exact Definition:** `threading.Lock` is a mutual-exclusion primitive with two states: *unlocked* and *locked*.
- `lock.acquire()`: If unlocked, locks it and proceeds. If already locked by *any* thread (even the current one!), blocks until unlocked.
- `lock.release()`: Unlocks it.
- Always use `with lock:` (a context manager) so the lock is **guaranteed** to be released even if an exception occurs inside the block.

```python
import threading

counter = 0
counter_lock = threading.Lock()

def increment():
    global counter
    with counter_lock:  # Acquires on enter, releases on exit
        counter += 1
```

#### `threading.RLock` (Reentrant Lock)
**Analogy:** A **VIP hotel keycard**. If you are already inside the VIP lounge (holding the lock), and there is an inner door requiring the *same* keycard, you can swipe your own card again without locking yourself out. You just have to exit through both doors before someone else can enter.

**Exact Definition:** `threading.RLock` remembers *which thread* owns it and maintains a **recursion count**.
- The owning thread can call `acquire()` multiple times without deadlocking.
- It must call `release()` the exact same number of times before another thread can acquire it.
- **When to use it:** When a locked method calls another method on the same object that also acquires the same lock (or in recursive functions). Otherwise, prefer plain `Lock` because it is slightly faster and catches accidental double-locking bugs.

---

### 3.4 `Semaphore` and `BoundedSemaphore`

**Analogy:** A **nightclub bouncer with `N` wristbands** (say, 3 wristbands). Three people can enter at once. When a 4th person arrives, they wait outside until someone leaves and hands back a wristband.

**Exact Definition:**
- `threading.Semaphore(value=1)` manages an internal counter initialized to `value`.
  - `acquire()` decrements the counter (blocking if it is `0`).
  - `release()` increments the counter.
- **The bug with plain `Semaphore`:** If you accidentally call `release()` more times than `acquire()`, the counter silently grows *above* the initial `value` (letting 4, 5, 6 people into a 3-person room!).
- `threading.BoundedSemaphore(value=1)` behaves identically, except calling `release()` when the counter is already at its initial maximum raises `ValueError("Semaphore released too many times")`.

**When to use it:** Limiting concurrent access to a finite resource pool—for example, allowing at most 5 simultaneous database connections or 10 concurrent outbound API calls.

---

### 3.5 `Event`, `Condition`, and `Barrier`

These three primitives help threads **coordinate timing** rather than just protecting data.

#### `threading.Event`
**Analogy:** A **starting pistol** or a **traffic light**. Runners wait at the line until the light turns green (`set()`). Once green, everyone waiting can go. You can turn it back to red with `clear()`.

**Exact Definition:** A simple boolean flag wrapper:
- `event.wait(timeout=None)`: Blocks until the internal flag is `True` (or timeout expires).
- `event.set()`: Sets the flag to `True` and wakes up **all** waiting threads.
- `event.clear()`: Resets the flag to `False`.
- `event.is_set()`: Checks the flag without blocking.
- **Common use:** Graceful shutdown signals (`stop_event.set()`).

#### `threading.Condition`
**Analogy:** A **restaurant buzzer** paired with a **waiting room**. You check if your table is ready (`while not table_ready:`). If not, you go to sleep (`cond.wait()`), which temporarily gives up your spot at the host stand so others can check or update the table list. When a table opens, the host buzzes one person (`notify()`) or everyone (`notify_all()`).

**Exact Definition:** `threading.Condition(lock=None)` combines a `Lock` (or `RLock`) with a wait queue:
- You **must** hold the condition's lock (`with cond:`) before calling `wait()`, `notify()`, or `notify_all()`.
- `cond.wait()` atomically releases the lock and sleeps until notified, then **re-acquires** the lock before returning.
- **Crucial rule:** Always check your condition in a `while` loop (`while not ready: cond.wait()`), never an `if` statement, because another thread may consume the state before your thread wakes up (or due to spurious wakeups—rare OS-level wakeups that happen even when no `notify()` was called).

#### `threading.Barrier`
**Analogy:** A **tour bus** or **escape room**. The bus has 4 seats. As each tourist arrives, they board and wait. The bus does **not** leave until all 4 tourists are on board; then everyone departs together.

**Exact Definition:** `threading.Barrier(parties)` blocks calling threads at `barrier.wait()` until `parties` threads have all called `wait()`. At that moment, all of them are released simultaneously, and the barrier resets for the next round.

---

### 3.6 `queue.Queue`, `LifoQueue`, `PriorityQueue`

**Analogy:** A **kitchen order ticket rail**. Waiters (producers) clip tickets onto the rail; chefs (consumers) pull tickets off the rail. Waiters and chefs never grab a ticket out of each other's hands—the rail handles all the synchronization safely.

**Exact Definition:** Python's `queue` module provides thread-safe, lock-managed queues out of the box:

| Queue Class | Ordering | Everyday Analogy |
| :--- | :--- | :--- |
| `queue.Queue(maxsize=0)` | **FIFO** (First-In, First-Out) | A grocery checkout line |
| `queue.LifoQueue(maxsize=0)` | **LIFO** (Last-In, First-Out) | A stack of cafeteria trays |
| `queue.PriorityQueue(maxsize=0)` | **Lowest item first** (uses `heapq`, e.g., `(priority, data)`) | Hospital ER triage |

Key methods:
- `q.put(item, block=True, timeout=None)`: Adds an item. If `maxsize > 0` and the queue is full, blocks until space opens (providing **backpressure** so producers don't exhaust RAM), or raises `queue.Full` if `block=False` / timeout expires.
- `q.get(block=True, timeout=None)`: Removes and returns an item. Blocks if empty, or raises `queue.Empty`.
- `q.task_done()` + `q.join()`: A consumer calls `task_done()` after finishing an item. The main thread can call `q.join()` to block until every item put into the queue has been marked done.

> **Tip for `PriorityQueue`:** If two items have the same priority `(1, task_a)` and `(1, task_b)`, Python compares `task_a < task_b`. If `task_a` is a dict or custom object that doesn't support `<`, Python raises `TypeError`! Break ties with a monotonic sequence number: `(priority, next(counter), task)`.

---

### 3.7 The Producer-Consumer Pattern

The **producer-consumer pattern** separates *generating work* (producers) from *doing work* (consumers) using a thread-safe `Queue` in the middle.

Why is it so popular in backend systems?
1. **No manual locks needed** in your business logic—the `Queue` handles all locking.
2. **Smooths out traffic spikes:** Fast producers can buffer work in the queue while consumers process at a steady pace.
3. **Clean shutdown:** Producers send a special sentinel value (like `None` or a `_STOP = object()`), and each consumer exits cleanly when it sees the sentinel.

---

### 3.8 Deadlocks, Lock Ordering, and Livelock

#### Deadlock
**Analogy:** Two stubborn cooks in a kitchen. Cook 1 grabs the **knife** and waits for the **cutting board**. Cook 2 grabs the **cutting board** and waits for the **knife**. Neither will let go until they finish, so both starve forever.

**Exact Definition:** A **deadlock** occurs when two or more threads are permanently blocked, each waiting for a resource held by another thread in the cycle.

```mermaid
flowchart LR
    T1["Thread 1"] -->|"holds"| LA["Lock A"]
    T2["Thread 2"] -->|"holds"| LB["Lock B"]
    T1 -.->|"waits for"| LB
    T2 -.->|"waits for"| LA
```

#### Fixing Deadlocks with Lock Ordering
If both cooks agree on a strict rule—*"Always pick up the **knife** first, then the **cutting board**"*—the cycle becomes impossible. In code, assign every lock a consistent global order (e.g., always acquire `lock_a` before `lock_b`, or sort account IDs `min(a, b)` before `max(a, b)` when transferring money).

#### Livelock
**Analogy:** Two polite strangers walking toward each other in a narrow hallway. Both step left at the same time, blocking each other. Both apologize and step right at the same time, still blocking each other. They are **actively moving** (burning CPU!), yet making **zero progress**.

**Exact Definition:** Unlike a deadlock (where threads are asleep/blocked), in a **livelock** threads continuously change state in response to each other without ever moving forward. Adding randomized backoff (`time.sleep(random.uniform(0.01, 0.05))`) breaks the symmetry.

---

### 3.9 Starvation

**Analogy:** A busy restaurant where VIPs keep walking in and getting seated immediately, while a regular customer who arrived an hour ago never gets a table.

**Exact Definition:** **Starvation** occurs when a thread is perpetually denied access to a lock or CPU time because other threads continuously jump ahead of it. In Python, `threading.Lock` is not guaranteed to be strictly fair (FIFO) across OS platforms—a thread releasing and immediately re-acquiring a lock can sometimes starve waiting threads.

---

### 3.10 Lock Timeouts

If a thread tries to acquire a lock that is deadlocked or held by a hung I/O call, `with lock:` will wait **forever**. You can prevent infinite hangs using `timeout`:

```python
if lock.acquire(timeout=2.0):
    try:
        # critical section
        pass
    finally:
        lock.release()
else:
    print("Could not acquire lock within 2s; aborting or retrying")
```

Notice that `with lock:` does **not** accept a timeout argument directly. If you want `with` syntax with a timeout, wrap it in a small `@contextmanager` helper!

---

### 3.11 Thread-Safe Data Structures

A common beginner trap is thinking *"Python's `list` and `dict` are thread-safe because of the GIL."*

Here is the exact truth:
- **Individual atomic-looking C operations** (like `my_list.append(x)` or `d[k] = v`) are protected from internal memory corruption by the GIL in standard CPython.
- **Compound operations are NEVER thread-safe without a lock:**
  - `if k not in d: d[k] = compute()` (check-then-act race!)
  - `d[k] += 1` (read-modify-write race!)
  - Iterating over a `dict` or `list` while another thread mutates it (`RuntimeError: dictionary changed size during iteration`).
- **Truly thread-safe out of the box:** `queue.Queue`, `queue.LifoQueue`, `queue.PriorityQueue`, `queue.SimpleQueue` (lock-free C implementation for basic `put`/`get`), and `logging` handlers.

---

### 3.12 Immutability and Message Passing as Alternatives to Locks

The easiest way to avoid lock bugs is **don't share mutable state at all**:
1. **Immutability:** Pass read-only objects (`tuple`, `str`, `frozenset`, `NamedTuple`, `@dataclass(frozen=True)`) between threads. If nobody can mutate an object, no lock is needed to read it!
2. **Message Passing:** Instead of threads mutating a shared dictionary, let one dedicated "owner" thread hold the dictionary and receive update messages via a `queue.Queue`. (This is the core idea behind the Actor model and Go's *"Don't communicate by sharing memory; share memory by communicating."*)

---

### 3.13 Debugging Hangs with `faulthandler` and `py-spy dump`

> **Deep Dive (Optional / Skim for Now):** When a multi-threaded Python process freezes in production (0% CPU, no logs), you don't have to guess where it's stuck. You can inspect every thread's live call stack!

1. **`faulthandler` (Built into the Python Standard Library):**
   - **Auto-dump after a timeout:** `faulthandler.dump_traceback_later(10, repeat=True)` prints all thread stack traces to `stderr` if the process runs longer than 10 seconds (cancel with `faulthandler.cancel_dump_traceback_later()`).
   - **On-demand signal dump (POSIX):**

```python
import faulthandler, signal
faulthandler.register(signal.SIGUSR1)
```

     When the app hangs, run `kill -SIGUSR1 <PID>` in your terminal (`SIGUSR1` is a Unix user-defined signal, POSIX-only; `<PID>` is the process ID)—Python immediately prints the exact line every thread is stuck on!
2. **`py-spy dump` (External Profiler, Zero Code Changes):**
   - Install `py-spy` (`pip install py-spy`), then attach to any running or hung Python process by PID (*process ID*):
     ```bash
     py-spy dump --pid 12345
     ```
   - `py-spy` reads the process memory from outside without pausing or modifying your code, showing every thread's stack trace and whether it's waiting on the GIL or a `Lock.acquire`.

---

### 3.14 Thread Safety Expectations in Free-Threaded Builds

In **free-threaded Python** (`python3.13t` and `python3.14t`, PEP 703, where the GIL is disabled):
- Multiple threads genuinely execute Python bytecode **in parallel across CPU cores**.
- **What CPython still guarantees:** Internal interpreter structures (reference counts, `dict`/`list` internal resizing) are protected by per-object locks and critical sections so the interpreter won't segfault.
- **What CPython does NOT guarantee:** Your application-level invariants! Compound operations (`counter += 1`, `if k not in d`, reading a shared `list` while sorting it) will race **much more frequently** than under the GIL because true hardware parallelism removes the 5 ms switch interval cushion.
- **Rule of thumb:** Write code as if the GIL does not exist—always protect shared mutable state with `Lock` or `queue.Queue`.

---

## 4. How It Works Under the Hood *(Deep Dive — Optional / Skim for Now)*

1. **`threading.Lock` is an OS-level primitive:** Under the hood on Linux, `Lock` wraps a POSIX `pthread_mutex` / `futex` (fast userspace mutex). When a thread blocks on `lock.acquire()`, it **releases the GIL** and asks the OS kernel to put it to sleep until the lock is released—meaning blocked threads consume **0% CPU**.
2. **`Condition` uses a wait queue:** Calling `cond.wait()` puts a temporary per-thread `Lock` onto an internal `deque` of waiters, releases the main lock, and blocks on that temporary lock. `cond.notify()` pops one waiter from the `deque` and releases its temporary lock.
3. **`queue.Queue` is built on `Condition`:** Inside CPython's `Lib/queue.py`, `Queue` uses a `collections.deque` protected by a `threading.Lock` and two `Condition` objects: `not_empty` (for `get()`) and `not_full` (for `put()`).

---

## 5. Step-by-Step Code Examples

### Example 1: Fixing a Race Condition with `Lock`

```python
import threading

class SafeCounter:
    def __init__(self) -> None:
        self._value = 0
        self._lock = threading.Lock()

    def increment(self) -> None:
        with self._lock:
            self._value += 1

    @property
    def value(self) -> int:
        with self._lock:
            return self._value

counter = SafeCounter()

def worker(n: int) -> None:
    for _ in range(n):
        counter.increment()

threads = [threading.Thread(target=worker, args=(100_000,)) for _ in range(4)]
for t in threads:
    t.start()
for t in threads:
    t.join()

print("Final count:", counter.value)  # Always 400000
```

### Example 2: Producer-Consumer Pipeline with `queue.Queue` and Sentinel Shutdown

```python
import queue
import threading
import time

STOP = object()  # Unique sentinel object

def producer(q: queue.Queue, items: list[str]) -> None:
    for item in items:
        q.put(item)  # Blocks if queue hits maxsize
        print(f"[Producer] queued {item}")
    q.put(STOP)      # Signal consumer to stop

def consumer(q: queue.Queue) -> None:
    while True:
        item = q.get()
        try:
            if item is STOP:
                print("[Consumer] shutting down")
                break
            time.sleep(0.05)  # Simulate I/O work
            print(f"[Consumer] processed {item}")
        finally:
            q.task_done()

work_queue: queue.Queue = queue.Queue(maxsize=3)
t_prod = threading.Thread(target=producer, args=(work_queue, ["job-1", "job-2", "job-3", "job-4"]))
t_cons = threading.Thread(target=consumer, args=(work_queue,))

t_prod.start()
t_cons.start()
work_queue.join()  # Wait until all items (including STOP) are marked task_done()
t_prod.join()
t_cons.join()
```

### Example 3: Avoiding Deadlocks with Consistent Lock Ordering

```python
import threading

class BankAccount:
    def __init__(self, account_id: int, balance: int) -> None:
        self.id = account_id
        self.balance = balance
        self.lock = threading.Lock()

def transfer(src: BankAccount, dst: BankAccount, amount: int) -> None:
    if src.id == dst.id:
        return
    # Always acquire locks in ascending account ID order!
    first, second = (src, dst) if src.id < dst.id else (dst, src)
    with first.lock:
        with second.lock:
            if src.balance >= amount:
                src.balance -= amount
                dst.balance += amount
```

---

## 6. Common Beginner Mistakes

1. **Calling `lock.acquire()` without `try...finally` or `with lock:`:** If an exception is raised before `lock.release()`, the lock stays locked forever and every other thread hangs.
2. **Using `if` instead of `while` with `Condition.wait()`:** Another thread can steal the condition between `notify()` and your thread resuming. Always write `while not condition_met: cond.wait()`.
3. **Assuming `dict` / `list` compound operations are thread-safe:** `if k not in d: d[k] = v` is a classic race condition, especially under free-threaded Python (`3.13t`/`3.14t`).
4. **Creating a new `Lock()` inside the worker function:** If each thread creates its own local `lock = threading.Lock()`, they are locking different bathroom doors! The lock must be **shared** across all threads accessing the resource.
5. **Forgetting `q.task_done()` when using `q.join()`:** `q.join()` will hang forever if consumers forget to call `q.task_done()` in a `finally:` block.

---

## 7. Real-World Usage

- **Connection Pools (`Semaphore` / `Queue`):** Libraries like `urllib3`, `SQLAlchemy`, and `psycopg` use a thread-safe `Queue` or `BoundedSemaphore` to cap active database/HTTP connections.
- **In-Memory Caches (`Lock`):** A thread-safe TTL cache wraps dictionary lookups and evictions in a `Lock` or `RLock`.
- **Background Logging & Telemetry (`Queue`):** Python's `logging.handlers.QueueHandler` and `QueueListener` offload slow disk/network log writes to a dedicated consumer thread so request threads never block.
- **Graceful Service Shutdown (`Event`):** Web workers listen on `shutdown_event.is_set()` to finish in-flight requests and exit cleanly on `SIGTERM`.

---

## 8. Quick Cheat Sheet

| Primitive | Purpose | Key Methods / Gotcha |
| :--- | :--- | :--- |
| `Lock` | Mutual exclusion (1 thread at a time) | Use `with lock:`; deadlocks if same thread re-acquires. |
| `RLock` | Re-entrant mutual exclusion | Same thread can re-acquire; must release equal times. |
| `Semaphore(n)` | Allow up to `n` concurrent threads | `release()` above `n` silently increases limit. |
| `BoundedSemaphore(n)` | Safe `Semaphore(n)` | Raises `ValueError` if `release()` exceeds `n`. |
| `Event` | One-to-many boolean signal | `set()`, `clear()`, `wait()`, `is_set()`. |
| `Condition` | Wait for a state change | Always hold `with cond:` and loop with `while`. |
| `Barrier(n)` | Sync `n` threads at a checkpoint | All `n` threads wait until the `n`th arrives. |
| `queue.Queue` | Thread-safe FIFO work queue | `put()`, `get()`, `task_done()`, `join()`. |
| `faulthandler` / `py-spy` | Debug hung threads | `SIGUSR1` or `py-spy dump --pid <PID>`. |

---

## 9. Practice Exercises

1. **Thread-Safe LRU/TTL Cache:** Write a `ThreadSafeCache` class supporting `get(key)` and `set(key, value)` using `threading.Lock`. Spawn 8 threads that read and write keys concurrently and verify no `RuntimeError` or lost updates occur.
2. **Bounded Rate Limiter:** Use `threading.BoundedSemaphore(3)` to simulate 10 worker threads calling a rate-limited API where at most 3 calls can run simultaneously. Print timestamps to verify concurrency never exceeds 3.
3. **Multi-Consumer Pipeline:** Extend Example 2 to have **2 producers** and **3 consumers** sharing one `queue.Queue(maxsize=5)`. Ensure all 3 consumers shut down cleanly without hanging.
4. **Deadlock & Fix:** Write a small script that intentionally deadlocks two threads using `Lock A` and `Lock B`, then fix it using **lock ordering**. (Bonus: trigger `faulthandler.dump_traceback_later(2)` on the deadlocked version to see the exact stack trace!)

---

## 10. Mastery Checkpoint

Before moving on to Chapter 4, make sure you can answer **yes** to every item:

- [ ] Can I explain why `counter += 1` is not atomic in Python bytecode?
- [ ] Do I know when to use `Lock` vs. `RLock` vs. `BoundedSemaphore`?
- [ ] Can I explain the difference between `Event`, `Condition` (with `while`), and `Barrier`?
- [ ] Can I build a producer-consumer pipeline using `queue.Queue`, `task_done()`, and `join()`?
- [ ] Can I identify a deadlock cycle and prevent it with lock ordering or timeouts?
- [ ] Do I know how `faulthandler` and `py-spy dump` help diagnose a frozen multi-threaded process?
- [ ] Do I understand why free-threaded Python (`3.13t`/`3.14t`) still requires explicit locks for application state?

---

> **Next:** [Chapter 4: Multiprocessing and Process Pools →](./ch04-multiprocessing-and-process-pools.md)
