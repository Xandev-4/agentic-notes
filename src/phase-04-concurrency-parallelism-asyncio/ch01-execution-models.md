# Chapter 1: Execution Models

> **Navigation:** [← Phase 3 Capstone](../phase-03-advanced-python/capstone-project.md) | [Phase 4 Home](./README.md) | [Chapter 2: Threads and the GIL →](./ch02-threads-and-the-gil.md)

---

## 1. Introduction

Up to Phase 3, almost every Python program you wrote executed **one instruction after another, from top to bottom**. When your script called `requests.get(...)` or `time.sleep(2)`, the entire program froze until that call finished. For a small CLI script, that is completely fine. For a backend service handling 500 concurrent users, calling an LLM API, querying Postgres, and resizing uploaded images, freezing the whole program on every wait is catastrophic.

Before you write a single `threading.Thread`, `multiprocessing.Process`, or `async def`, you need a rock-solid mental model of **how work can be scheduled and executed**. Concurrency terminology is notoriously overloaded—developers frequently mix up *synchronous* with *sequential*, or *concurrency* with *parallelism*.

By the end of this chapter, you will clearly understand:
- **Sequential, synchronous, and asynchronous** execution—and how they differ.
- **Concurrency vs. parallelism** (and why one CPU core can be concurrent without being parallel).
- **CPU-bound vs. I/O-bound** workloads, and **blocking vs. non-blocking** operations.
- **Latency vs. throughput** and **Amdahl's Law** (why throwing 64 CPU cores at a problem rarely makes it 64× faster).
- Why concurrency bugs (**race conditions** and **deadlocks**) are uniquely tricky.
- Python's three core concurrency tools (**threads**, **processes**, and **`asyncio`**) at a glance.

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **Functions, loops, and exceptions** (Phase 1) — writing functions, `for` loops, `try`/`except`.
- **Basic OS and hardware concepts** (Phase 0) — knowing what a CPU core, RAM, disk, and network socket are at a high level.
- **Context managers and generators** (Phase 3, [Chapter 2](../phase-03-advanced-python/ch02-generators.md) & [Chapter 5](../phase-03-advanced-python/ch05-functional-patterns-and-context-managers.md)) — helpful later for `asyncio` and resource cleanup.

---

## 3. Simple Point-by-Point Explanations

### 3.1 Sequential, Synchronous, and Asynchronous Execution

**Everyday Analogy: Cooking Dinner**
Imagine you need to make two dishes: **soup** (takes 20 minutes to simmer on the stove) and a **salad** (takes 5 minutes of chopping).

1. **Sequential execution:** You do one task from start to finish before starting the next. You put the soup on, stand there watching it for 20 minutes until it is completely done, and *only then* start chopping the salad. Total time: **25 minutes**.
2. **Synchronous execution:** When you ask a helper (or a function) to do something, you **wait right there until they hand you the result** before you take your next step. Notice that *sequential* describes the overall order of tasks (one after another), while *synchronous* describes **how a caller interacts with a call** (wait for the return value before moving on).
3. **Asynchronous execution:** You put the soup on the stove, set a **20-minute timer**, and immediately start chopping the salad while the soup simmers. When the timer rings, you pause whatever you are doing and handle the soup. Total time: **20 minutes**.

In Python terms:
- **Sequential:**

```python
user = fetch_user(user_id)      # Takes 100 ms
orders = fetch_orders(user_id)  # Takes 150 ms (starts only after fetch_user finishes)
# Total: 250 ms
```
- **Synchronous call:** Calling `fetch_user(user_id)` blocks the caller until the HTTP response comes back and the function returns.
- **Asynchronous call:** You *initiate* `fetch_user(user_id)` and `fetch_orders(user_id)` without waiting for the first to finish before starting the second. You get a handle (a `Future`, `Task`, or callback) representing the eventual result, and resume when each result arrives. Total time: **~150 ms** (the slower of the two).

> **Key Distinction:** *Sequential* is about **task ordering** (A, then B). *Synchronous vs. asynchronous* is about **whether the caller waits** at the call site. You can write asynchronous code that still runs sequentially if you immediately `await` every single call one by one!

---

### 3.2 Concurrency vs. Parallelism

People often use "concurrent" and "parallel" as synonyms. In systems engineering, they mean two different things:

**Everyday Analogy: One Chef with Timers vs. Two Chefs**
- **Concurrency (One Chef, Multiple Timers):** A single chef has only **one pair of hands** (1 CPU core). They cannot chop onions and stir soup at the *exact same nanosecond*. Instead, they put the soup on, chop onions while the soup heats up, stir the soup, check the oven, and finish the salad. Multiple tasks are **in progress at the same time** (overlapping lifetimes), even though only one thing is actively happening at any single instant.
- **Parallelism (Two Chefs in Two Stations):** You hire a second chef (a **2nd CPU core**). Chef A chops onions *at the exact same physical instant* that Chef B chops tomatoes. Multiple tasks are **actively executing simultaneously**.

```mermaid
flowchart LR
    subgraph Seq["Sequential (1 Core)"]
        direction LR
        S1["Task A"] --> S2["Task B"]
    end

    subgraph Conc["Concurrency (1 Core, Interleaved)"]
        direction LR
        C1["Task A (part 1)"] --> C2["Task B (part 1)"] --> C3["Task A (part 2)"] --> C4["Task B (part 2)"]
    end

    subgraph Par["Parallelism (2 Cores, Simultaneous)"]
        direction TB
        P1["Core 1: Task A (runs nonstop)"]
        P2["Core 2: Task B (runs nonstop)"]
    end
```

**Exact Definitions:**
- **Concurrency** is about **structure**—dealing with multiple tasks whose execution lifetimes overlap (via time-slicing or cooperative switching). It works even on a **1-core CPU**.
- **Parallelism** is about **execution**—physically running multiple computations at the exact same instant on **multiple CPU cores** (or multiple machines).

> **Rule of Thumb:** Concurrency is *making progress on multiple tasks*; parallelism is *doing multiple tasks at once*. Parallelism is a subset of concurrency—you can have concurrency without parallelism (`asyncio` on 1 core), and you can have both (4 worker processes each running an `asyncio` event loop!).

---

### 3.3 CPU-Bound vs. I/O-Bound Tasks

Before choosing any concurrency tool, you must ask one question: **What is my program waiting on?**

1. **CPU-bound tasks** spend almost all their time doing math and logic inside the processor. The CPU is at 100% utilization.
   - **Examples:** Hashing passwords with `bcrypt`/`argon2`, resizing images or transcoding video, parsing a 50 MB JSON payload, training or running local ML inference, compressing files, heavy regex matching.
   - **How to speed them up:** **Parallelism** across multiple CPU cores (e.g., `multiprocessing`, C extensions, or free-threaded Python), or faster algorithms / compiled code (NumPy, Rust, C).

2. **I/O-bound tasks** spend almost all their time **waiting** for something outside the CPU: a network packet, a disk sector, a database server, or an LLM API. During that wait, the CPU is 99% idle.
   - **Examples:** Calling OpenAI/Anthropic APIs, querying PostgreSQL or Redis, reading/writing files, scraping web pages, sending emails, microservice HTTP calls.
   - **How to speed them up:** **Concurrency** (`asyncio` or threads). While Task A waits 400 ms for a database reply, the CPU switches to Tasks B, C, and D so nobody sits idle.

| Property | CPU-Bound | I/O-Bound |
| :--- | :--- | :--- |
| **Bottleneck** | CPU speed & core count | Network, disk, or external API latency |
| **CPU Usage** | Near 100% on active cores | Very low (mostly idle waiting) |
| **Adding more threads (standard Python)** | No speedup (actually slower due to GIL) | Big speedup (GIL is released while waiting) |
| **Adding more CPU cores (processes)** | Big speedup (up to core count) | Little benefit if 1 core can already handle the I/O |
| **`asyncio` benefit** | None (blocks the single event loop!) | Huge speedup (thousands of concurrent waits) |

---

### 3.4 Blocking vs. Non-Blocking Operations

- **Blocking operation:** A function call that **freezes the current thread of execution** until the operation completes. The OS puts the thread to sleep (for I/O) or keeps it spinning on the CPU until done.
  - Examples: `time.sleep(2)`, `requests.get(url)`, `input()`, `open("big.txt").read()`, `conn.execute("SELECT ...")` in a sync driver.
- **Non-blocking operation:** A call that **returns immediately** instead of waiting.
  - At the OS socket level (`sock.setblocking(False)`), if no data has arrived yet, `sock.recv(1024)` immediately raises `BlockingIOError` (`EAGAIN` / `EWOULDBLOCK`, OS error codes meaning "no data is ready right now—try again later") so your code can go check another socket.
  - At the `asyncio` level, `await reader.read(1024)` *suspends only the current coroutine* and hands control back to the event loop, which runs other coroutines until the OS signals that bytes have arrived.

> **Backend Trap:** Calling a **blocking** function (like `time.sleep(5)` or `requests.get()`) inside an `async def` coroutine blocks the *entire* event loop thread—freezing every single concurrent user on that server! (We will solve this in Chapters 5 and 6.)

---

### 3.5 Latency vs. Throughput

Two metrics govern every backend system, and concurrency affects them differently:

- **Latency:** How long **one single task** takes from start to finish (measured in milliseconds or seconds, e.g., `p95 latency = 180 ms`—95th percentile: 95% of requests finish faster than this).
- **Throughput:** How many **tasks per unit of time** the system completes (measured in requests/sec, tokens/sec, or jobs/min, e.g., `throughput = 1,200 req/s`).

**Everyday Analogy: A Coffee Shop**
- Brewing one espresso shot takes **30 seconds** (latency).
- If one barista serves customers one at a time, throughput is **2 coffees/minute**.
- If you add a second espresso machine and barista (parallelism), **one** customer's espresso still takes **30 seconds** (latency is unchanged!), but the shop now serves **4 coffees/minute** (throughput doubled!).
- Concurrency works the same way for I/O: if an LLM API takes 2 seconds to respond, running 50 requests concurrently via `asyncio` does **not** make a single request faster than 2 seconds—but it raises your throughput from **0.5 req/s** to **25 req/s**.

When does parallelism reduce **latency**? Only when you can **split one big task into smaller parallel chunks** (e.g., resizing 100 pages of one PDF across 8 cores reduces the single job's wall-clock latency from 8 seconds to ~1 second).

---

### 3.6 Amdahl's Law and the Limits of Parallel Speedup

If 1 core runs a job in 100 seconds, can 100 cores run it in 1 second? Almost never. Every real program has some **sequential bottleneck**—reading input, initializing state, acquiring a shared lock, or combining final results. Think of it like cleaning a house: even 100 cleaners can't finish a house faster than the 20-minute washing machine cycle.

> **Deep Dive (Optional / Skim for Now):** **Amdahl's Law**
>
> Formulated by computer architect Gene Amdahl in 1967, the theoretical maximum speedup $S$ of a program when speeding up its parallelizable fraction $p$ by a factor $s$ (e.g., $s$ CPU cores) is:
>
> $$S(s) = \frac{1}{(1 - p) + \frac{p}{s}}$$
>
> Where:
> - $p$ = fraction of total execution time that **can** be parallelized ($0 \le p \le 1$).
> - $1 - p$ = fraction that is **strictly sequential**.
> - $s$ = speedup factor of the parallel portion (e.g., number of cores).
>
> **What happens as $s \to \infty$ (infinite cores)?** The $\frac{p}{s}$ term vanishes to $0$, leaving:
>
> $$S_{\max} = \frac{1}{1 - p}$$
>
> | Parallelizable Fraction ($p$) | Sequential Fraction ($1 - p$) | Max Speedup with 4 Cores | Max Speedup with 64 Cores | Theoretical Limit ($\infty$ Cores) |
> | :---: | :---: | :---: | :---: | :---: |
> | 50% (`0.50`) | 50% (`0.50`) | 1.60× | 1.97× | **2.0×** |
> | 80% (`0.80`) | 20% (`0.20`) | 2.50× | 4.71× | **5.0×** |
> | 95% (`0.95`) | 5% (`0.05`) | 3.48× | 15.42× | **20.0×** |
> | 99% (`0.99`) | 1% (`0.01`) | 3.88× | 39.26× | **100.0×** |
>
> **Lesson for Backend Engineers:** If 20% of your request handler is a single-threaded lock or a slow sequential database transaction, adding 64 cores only gets you 4.71× faster—never 64×. Always profile and shrink the sequential bottleneck first!

---

### 3.7 Why Concurrency Bugs Are Hard: Races and Deadlocks

Sequential bugs are **deterministic**: run the same input twice, get the same crash on line 42. Concurrency bugs are **non-deterministic** (often called *Heisenbugs*): they depend on the exact microsecond-level timing of the OS scheduler. A bug might happen once in 50,000 requests in production and vanish the moment you attach a debugger.

Two classic concurrency bugs dominate:

1. **Race Condition:** The correctness of your program depends on the uncontrollable timing/interleaving of two tasks accessing shared mutable state.
   ```python
   # Shared bank balance = 100
   # Thread A and Thread B both run: balance = balance + 10
   # Step 1: Thread A reads balance -> 100
   # Step 2: Thread B reads balance -> 100  (before A writes!)
   # Step 3: Thread A writes 110
   # Step 4: Thread B writes 110
   # Expected: 120. Actual: 110! One update was silently lost.
   ```
   *(We will examine how Python bytecode interleaving causes this and how to fix it with locks in Chapter 3.)*

2. **Deadlock:** Two or more tasks wait for each other in a cycle, so **none of them can ever proceed**.
   - **Analogy:** You hold the **pepper** and wait for your friend to pass the **salt**; your friend holds the **salt** and waits for you to pass the **pepper**. Both starve forever.
   - In code: Thread A acquires `lock_1` and tries to acquire `lock_2`; simultaneously, Thread B acquires `lock_2` and tries to acquire `lock_1`. Both hang indefinitely.

3. **Starvation & Livelock (briefly):**
   - *Starvation:* A low-priority task never gets CPU time or a lock because greedy tasks keep jumping ahead.
   - *Livelock:* Two polite people in a hallway keep stepping left and right in sync to let each other pass—both are busy moving, but neither makes progress.

---

### 3.8 Python's Concurrency Options at a Glance

Python gives you three primary concurrency models in the standard library. Choosing the right one is half the battle:

| Model | Module | How It Works | Memory Model | Standard GIL Impact (3.13/3.14) | Best For |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Threads** | `threading` | OS-managed threads; preemptive switching | Shared memory (same process) | **1 thread runs Python bytecode at a time** (unless free-threaded `3.13t`/`3.14t`) | Blocking I/O with sync libraries (e.g., `requests`, legacy DB drivers) |
| **Processes** | `multiprocessing` | Separate OS processes, each with its own Python interpreter | Isolated memory (requires IPC / pickling) | **Bypasses the GIL completely** (true multi-core parallelism) | CPU-bound work (data crunching, image/video, parsing) |
| **Asyncio** | `asyncio` | Single-threaded event loop; cooperative `await` switching | Shared memory (single thread!) | Runs in **one thread**; no multi-core parallelism by itself | High-concurrency I/O (1,000s of HTTP/LLM/DB/WebSocket connections) |

*(Note: Python 3.13 introduced experimental free-threaded builds `3.13t` under PEP 703 [Python Enhancement Proposal], promoted to officially supported in Python `3.14t`, and Python 3.14 also adds `concurrent.interpreters` under PEP 734—we will explore both in Chapter 2!)*

---

## 4. Real-World Backend Example: Sequential vs. Concurrent I/O Timing

Let's simulate a backend endpoint that needs to call **three external services** (Auth service, User Profile DB, and Recommendations API), each taking ~0.5 seconds of network wait.

```python
import time
import threading


def call_service(name: str, delay: float) -> str:
    """Simulate a blocking network/API call."""
    print(f"[{name}] starting...")
    time.sleep(delay)  # Simulates waiting on network I/O
    print(f"[{name}] finished in {delay:.2f}s")
    return f"{name}-ok"


def run_sequential() -> None:
    start = time.perf_counter()
    call_service("auth", 0.5)
    call_service("profile", 0.5)
    call_service("recommendations", 0.5)
    elapsed = time.perf_counter() - start
    print(f"Sequential total: {elapsed:.2f}s\n")


def run_concurrent_threads() -> None:
    start = time.perf_counter()
    threads = [
        threading.Thread(target=call_service, args=("auth", 0.5)),
        threading.Thread(target=call_service, args=("profile", 0.5)),
        threading.Thread(target=call_service, args=("recommendations", 0.5)),
    ]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    elapsed = time.perf_counter() - start
    print(f"Concurrent threads total: {elapsed:.2f}s")


if __name__ == "__main__":
    run_sequential()
    run_concurrent_threads()
```

**Expected Output:**
```text
[auth] starting...
[auth] finished in 0.50s
[profile] starting...
[profile] finished in 0.50s
[recommendations] starting...
[recommendations] finished in 0.50s
Sequential total: 1.50s

[auth] starting...
[profile] starting...
[recommendations] starting...
[auth] finished in 0.50s
[profile] finished in 0.50s
[recommendations] finished in 0.50s
Concurrent threads total: 0.50s
```

Notice how **no extra CPU cores were needed** to cut the total wait from `1.50s` to `0.50s`—because all three tasks were **I/O-bound**, overlapping their waiting time!

---

## 5. Common Pitfalls & Anti-Patterns

1. **Confusing concurrency with parallelism:** Thinking `asyncio` or Python threads will automatically use all 8 CPU cores for pure-Python math. (In standard CPython, only `multiprocessing` or free-threaded `3.13t`/`3.14t` achieves true multi-core Python parallelism.)
2. **Writing `async` code that runs sequentially:** Putting `await` inside a `for` loop (`for url in urls: await fetch(url)`) waits for each request to finish before starting the next—losing all concurrency!
3. **Blocking the event loop:** Calling `time.sleep()` or `requests.get()` inside `async def` stalls every other concurrent task on that thread.
4. **Ignoring Amdahl's Law:** Throwing 32 worker processes at a pipeline when 50% of the time is spent sequentially writing to one unbuffered file or waiting on a single lock.
5. **Assuming "it passed my local test" means thread-safe:** Race conditions often appear only under heavy load or specific CPU scheduling interleavings.

---

## 6. Quick Cheat Sheet

| Concept | One-Line Meaning | Example |
| :--- | :--- | :--- |
| **Sequential** | One task finishes before the next starts | `a(); b()` |
| **Synchronous** | Caller blocks until call returns | `data = requests.get(url)` |
| **Asynchronous** | Caller starts work, continues, handles result later | `task = asyncio.create_task(fetch(url))` |
| **Concurrency** | Overlapping task lifetimes (1+ cores) | 1 chef with timers; `asyncio`, `threading` |
| **Parallelism** | Simultaneous execution (2+ cores) | 2 chefs; `multiprocessing` |
| **CPU-bound** | Limited by processor math | Hashing, image resize, JSON parsing |
| **I/O-bound** | Limited by network/disk wait | HTTP calls, SQL queries, LLM APIs |
| **Latency vs. Throughput** | Time per 1 task vs. tasks per second | 200 ms latency vs. 1,000 req/s |
| **Amdahl's Law** | $S_{\max} = \frac{1}{1 - p}$ | 20% sequential code caps speedup at 5× |
| **Race / Deadlock** | Timing-dependent corruption / circular wait | Lost `x += 1` / two locks held in opposite order |

---

## 7. Practice Exercises

1. **Classify the Workload:** Label each task as **CPU-bound** or **I/O-bound**, and pick the best Python model (`threading`, `multiprocessing`, or `asyncio`):
   - (a) Calling an LLM streaming API for 200 users simultaneously.
   - (b) Generating SHA-256 hashes of 10,000,000 passwords.
   - (c) Reading 500 small files from a local SSD using a synchronous third-party SDK.
2. **Amdahl's Law Calculation:** Your data-processing script takes 100 seconds. Profiling shows **10 seconds** are spent reading/parsing startup config sequentially, and **90 seconds** are independent image transformations. What is the maximum theoretical speedup with **4 CPU cores**? What is the absolute ceiling with **infinite cores**?
3. **Spot the Sequential Async Bug:** Explain why the following code takes ~3 seconds instead of ~1 second, even though it uses `async`/`await`:

```python
async def main():
    a = await fetch("https://example.com/1")  # takes 1s
    b = await fetch("https://example.com/2")  # takes 1s
    c = await fetch("https://example.com/3")  # takes 1s
```

---

## 8. Mastery Checkpoint

Before moving on to Chapter 2, make sure you can answer **yes** to every item:

- [ ] Can I explain the difference between **sequential**, **synchronous**, and **asynchronous** execution?
- [ ] Can I explain **concurrency vs. parallelism** using the one-chef vs. two-chefs analogy?
- [ ] Can I classify a backend task as **CPU-bound** or **I/O-bound** and explain **blocking vs. non-blocking**?
- [ ] Do I understand **latency vs. throughput** and how **Amdahl's Law** limits parallel speedup?
- [ ] Can I describe what a **race condition** and a **deadlock** are, and why concurrency bugs are hard to reproduce?
- [ ] Do I know the high-level trade-offs between Python's **threads**, **processes**, and **`asyncio`**?

---

> **Next:** [Chapter 2: Threads and the GIL →](./ch02-threads-and-the-gil.md)
