# Chapter 6: Distributed Systems Fundamentals

> **Navigation:** [← Chapter 5: Messaging Systems](./ch05-messaging-systems.md) | [Phase 11 Home](./README.md) | [Chapter 7: Docker and Containers →](./ch07-docker-and-containers.md)

---

## 1. Introduction

When your FastAPI app runs on a single laptop talking to a local SQLite file, life is simple: either the whole machine is on, or the whole machine is off. Once you deploy to production—with multiple FastAPI containers, a primary/replica Postgres cluster, Redis, and third-party APIs like Stripe—you are running a **distributed system**.

In a distributed system, things break in weird, partial ways: the network drops *only* the response packet (so you don't know if the payment succeeded or not), one slow downstream API exhausts all your HTTP connections, or **clock skew** (*clocks drifting out of sync* across servers) makes two nodes disagree on who holds a lock.

In this chapter, you'll learn the core mental models and **FastAPI resilience patterns** every backend engineer needs:
- Why single-machine assumptions break, **network & partial failures**, and **tail latency amplification**.
- **Consistency vs. Availability**, **CAP Theorem** & **PACELC**, **Replication**, **Partitioning (Consistent Hashing)**, and **Eventual Consistency**.
- **Distributed Locks** (Redis `SET NX PX` + **fencing tokens**).
- **Idempotency** (`Idempotency-Key` in FastAPI), **Retries + Jitter + Deadlines** (`tenacity`), **Circuit Breakers** (`pybreaker`), and **Bulkheads** (ship watertight compartments for FastAPI dependencies).

---

## 2. Prerequisites

Before diving into this chapter, make sure you are familiar with:
- **FastAPI dependency injection & `httpx.AsyncClient`** ([Phase 10, Chapter 3](../phase-10-backend-frameworks/ch03-dependency-injection-middleware-and-lifecycle.md)).
- **`asyncio` primitives (`asyncio.Semaphore`, `asyncio.wait_for`)** ([Phase 4](../phase-04-concurrency-parallelism-asyncio/README.md)).
- **Redis basics** ([Chapter 2: Caching Engineering](./ch02-caching-engineering.md)).

Install the resilience libraries used in this chapter with `uv`:

```bash
uv add fastapi "uvicorn[standard]" httpx redis tenacity pybreaker
```

---

## 3. Simple Point-by-Point Explanations

### 3.1 Distributed Systems & Why Single-Machine Assumptions Break

* **Analogy:** On a single computer, calling a function is like **talking to yourself**—instant, reliable, and ordered. In a distributed system, calling another service is like **mailing letters across a stormy ocean**: letters can be delayed, lost, arrive out of order, or be delivered twice, and you have no shared wristwatch (**no global clock**).
* **Exact Definition:** A **distributed system** is a collection of independent nodes communicating over an unreliable network that appear to users as a single coherent system. Classic "Fallacies of Distributed Computing": the network is *not* reliable, latency is *not* zero, and clocks are *not* synchronized.

### 3.2 Network Failures & Partial Failures

* **Analogy:** If your laptop's power cord is pulled, everything stops at once. In a distributed system, **half the kitchen can catch fire while the waiter keeps taking orders**: your FastAPI app is healthy, Postgres is healthy, but the Billing service times out—or worse, charges the card and crashes *before* sending back `200 OK`.
* **Exact Definition:** **Partial failure** means some components fail while others keep running. Because networks are asynchronous, a caller cannot distinguish between *"the server crashed before receiving my request"*, *"the server is just slow"*, and *"the server succeeded, but the response was lost"*.

### 3.3 Latency & Tail Latency Amplification

* **Analogy:** Imagine 10 friends going to dinner, and the whole table can't leave until *everyone* finishes eating. Even if 9 people finish in 15 minutes, if just 1 person takes 60 minutes, the whole table waits 60 minutes!
* **Exact Definition:** **Tail latency** (`p95`, `p99`) measures the slowest 5% or 1% of requests. If a FastAPI endpoint fans out in parallel to 10 microservices, each with a 1% chance of being slow (`p99 = 500ms`), the probability that *at least one* of the 10 calls is slow jumps to `1 - 0.99^10 ≈ 9.6%`—meaning **nearly 1 in 10 user requests** hits tail latency!

### 3.4 Consistency and Availability

* **Analogy:** Two bank tellers have separate ledgers. If the phone line between them snaps:
  * **Consistency** means refusing to let anyone withdraw money until the line is fixed so balances are never wrong.
  * **Availability** means letting customers withdraw money from whichever teller they reach, risking an overdraft that has to be reconciled later.
* **Exact Definition:**
  * **Consistency (Linearizability):** Every read receives the most recent write (or an error).
  * **Availability:** Every non-failing node returns a non-error response to every request (without guaranteeing it's the latest write).

### 3.5 CAP Theorem (and PACELC!)

* **Analogy:** During a network split (**Partition**), a distributed database must choose between **staying accurate (CP)** or **staying open for business (AP)**. And when there is *no* split (**Else**), it still trades off **speed (Latency)** vs. **accuracy (Consistency)**.
* **Exact Definition:**
  * **CAP Theorem:** In the presence of a **Network Partition (P)**, a distributed data store can guarantee **Consistency (C)** or **Availability (A)**, but not both. (You cannot "choose CA" in a real network because partitions always happen.)
  * **PACELC Extension:** If there is a **P**artition, choose **A** vs. **C**; **E**lse (normal operation), choose **L**atency vs. **C**onsistency. (Example: Dynamo/Cassandra are `PA/EL`; Postgres synchronous replication is `PC/EC`.)

### 3.6 Replication (Leader-Follower & Replication Lag)

* **Analogy:** A **head chef (Leader)** writes down every order and shouts updates to two **assistant chefs (Followers)**. Customers can read the menu from the assistants, but if an assistant is 2 seconds behind (**replication lag**), a customer who just changed their order might still see their old order for a moment!
* **Exact Definition:** **Leader-follower replication** sends all writes to one primary (leader) node, which streams **WAL** (*Write-Ahead Log*) / **binlog** (*binary log*) changes to read replicas (followers). Asynchronous replication is fast but causes **replication lag** (stale reads / "read-your-own-writes" anomalies).

### 3.7 Partitioning (Sharding by Consistent Hashing / Key)

* **Analogy:** Splitting a 10-million-page phonebook into 10 volumes (`A–C`, `D–F`, ...) so 10 librarians can work in parallel. With **consistent hashing**, if you add an 11th librarian, you only move ~1/11th of the books instead of re-sorting the entire library!
* **Exact Definition:** **Partitioning (Sharding)** splits a large dataset across multiple nodes by a shard key (e.g., `hash(tenant_id) % N` or **consistent hashing** on a hash ring). Consistent hashing minimizes key movement when nodes are added or removed.

### 3.8 Eventual Consistency

* **Analogy:** Updating your profile photo on a global social network—your friends in New York see the new photo immediately, while your friend in Tokyo sees the old cached photo for 3 seconds until the replicas sync up.
* **Exact Definition:** A weak consistency model guaranteeing that if no new writes occur, all replicas will *eventually* converge to the same value.

### 3.9 Distributed Locks (`SET NX PX` + Fencing Tokens)

* **Analogy:** A **single bathroom key** in a coffee shop (`SET lock:resource token NX PX 10000`). Only one person can grab it. **Wait—what if someone falls asleep holding the key for 11 seconds**, the lock expires, and Person B grabs the new key? When Person A wakes up, they still think they hold the key! A **fencing token** is a strictly increasing ticket number (`#41`, `#42`) stamped on the key—the storage server rejects `#41` if it has already seen `#42`.
* **Exact Definition:**
  * Acquire a Redis lock atomically with `SET key unique_token NX PX 10000` (set only if Not eXists, expire in 10,000 ms).
  * Release safely using a Lua script that checks `GET key == unique_token` before `DEL` (so you never delete someone else's lock).
  * For strict correctness against **GC** (*Garbage Collection*) / process pauses, pair locks with **monotonic fencing tokens** checked by the downstream resource/DB.

### 3.10 Idempotency (`Idempotency-Key` in FastAPI)

* **Analogy:** Pressing an **elevator call button** 5 times—the elevator still comes **once**. Pressing a "Pay \$50" button twice over flaky Wi-Fi should also charge the card **once**.
* **Exact Definition:** An operation `f` is **idempotent** if `f(f(x)) == f(x)`: applying it multiple times produces the same final state as applying it once. In FastAPI `POST` endpoints (which aren't naturally idempotent), clients send an `Idempotency-Key: <uuid>` header; the server stores the key + response in Redis/Postgres so retries return the **saved response** instead of re-executing side effects.

### 3.11 Retries and Timeouts (`tenacity` + Jitter + Deadline Propagation)

* **Analogy:**
  * **Timeout:** Never wait on hold forever—hang up after 2 seconds so your worker stays free.
  * **Retry + Jitter:** If a call fails transiently, try again after a short *randomized* pause so 1,000 clients don't retry at the exact same millisecond.
  * **Deadline Propagation:** If the user's overall budget is 3 seconds and Step 1 already took 2.5 seconds, tell Step 2 *"You only have 0.5 seconds left!"* instead of giving Step 2 a fresh 3-second timeout after the user already gave up.
* **Exact Definition:** Always set explicit connect/read timeouts on `httpx.AsyncClient`, retry *only* idempotent or safe operations on transient errors (`502/503/504`, timeouts) using `tenacity` with `wait_random_exponential`, and propagate remaining request deadlines via a header like `X-Request-Deadline`.

### 3.12 Circuit Breakers (`pybreaker`)

* **Analogy:** Your home's **electrical circuit breaker**. If a toaster shorts out, the breaker **trips Open** to stop electricity immediately instead of letting the wires melt and burn down the whole house. After a cooldown, it lets a tiny test current through (**Half-Open**) to see if the toaster is fixed.
* **Exact Definition:** A state machine wrapping calls to a failing downstream service with three states: **Closed** (normal traffic), **Open** (fail fast immediately without calling the downstream service), and **Half-Open** (allow a limited probe request after a reset timeout to test recovery).

### 3.13 Bulkheads

* **Analogy:** Modern ships have **watertight compartments (bulkheads)**. If an iceberg punches a hole in Compartment 1, the doors seal shut so only Compartment 1 floods—the rest of the ship stays afloat!
* **Exact Definition:** Isolating resources (**connection pools, thread pools, or `asyncio.Semaphore` concurrency limits**) per downstream dependency. If your Recommendations API hangs, it only fills the 20 slots in *its* bulkhead—leaving your FastAPI app's Checkout and Auth endpoints completely fast and healthy.

---

## 4. How It Works Under the Hood

### Circuit Breaker State Machine (`Closed` / `Open` / `Half-Open`)

```mermaid
stateDiagram-v2
    [*] --> Closed
    Closed --> Open : "Failures >= fail_max (trip breaker)"
    Open --> HalfOpen : "reset_timeout elapsed"
    HalfOpen --> Closed : "Probe request succeeds"
    HalfOpen --> Open : "Probe request fails"
```

> **Deep Dive (Optional / Skim for Now):** In `pybreaker` inside an `async` FastAPI app, remember that `pybreaker`'s standard decorator is synchronous unless you use `call_async` (with Tornado) or wrap the state check cleanly around `await` calls—or use a lightweight async state guard. Always keep the breaker **per downstream service** (not global across all endpoints!) so a broken Recommendations API doesn't trip the breaker for Payments.

---

## 5. Step-by-Step Code Examples

### Example 1: FastAPI `Idempotency-Key` Endpoint with Redis

This pattern guarantees that if a client retries `POST /payments` with the same `Idempotency-Key`, FastAPI returns the exact original response without charging the card twice.

```python
from __future__ import annotations

import json
from typing import Annotated

from fastapi import Depends, FastAPI, Header, HTTPException, status
from pydantic import BaseModel
import redis.asyncio as aioredis


app = FastAPI(title="Idempotent FastAPI Payments")
# Note: In production, initialize and close `redis_client` inside FastAPI's `lifespan` (see Ch 2 & Ch 4).
redis_client = aioredis.from_url("redis://localhost:6379/0", decode_responses=True)


def get_redis() -> aioredis.Redis:
    return redis_client


class PaymentRequest(BaseModel):
    order_id: str
    amount_cents: int


@app.post("/api/payments")
async def create_payment(
    payload: PaymentRequest,
    idempotency_key: Annotated[str, Header(alias="Idempotency-Key")],
    r: Annotated[aioredis.Redis, Depends(get_redis)],
) -> dict:
    cache_key = f"idemp:payment:{idempotency_key}"

    # 1. Return cached result if already completed
    cached = await r.get(cache_key)
    if cached:
        data = json.loads(cached)
        if data.get("status") == "in_progress":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Request with this Idempotency-Key is already in progress",
            )
        return data

    # 2. Atomically claim the key to block concurrent duplicate requests
    claimed = await r.set(cache_key, json.dumps({"status": "in_progress"}), nx=True, ex=60)
    if not claimed:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Concurrent duplicate request",
        )

    try:
        # 3. Execute side effect once (e.g., call Stripe)
        result = {
            "status": "succeeded",
            "order_id": payload.order_id,
            "amount_cents": payload.amount_cents,
        }
        # 4. Persist final response for 24 hours
        await r.set(cache_key, json.dumps(result), ex=86400)
        return result
    except Exception:
        await r.delete(cache_key)  # Allow retry if processing crashed
        raise
```

### Example 2: Redis Distributed Lock (`SET NX PX`) + Safe Lua Release + Fencing Token

```python
import uuid
import redis.asyncio as aioredis


RELEASE_LOCK_LUA = """
if redis.call("get", KEYS[1]) == ARGV[1] then
    return redis.call("del", KEYS[1])
else
    return 0
end
"""


async def run_with_distributed_lock(r: aioredis.Redis, resource: str) -> None:
    lock_key = f"lock:{resource}"
    token = str(uuid.uuid4())
    acquired = await r.set(lock_key, token, nx=True, px=10_000)
    if not acquired:
        raise RuntimeError(f"Could not acquire lock for {resource}")

    try:
        # Monotonic fencing token stored in Redis (passed to DB/storage to reject stale holders)
        fencing_token = await r.incr(f"fence:{resource}")
        print(f"Acquired lock with fencing_token={fencing_token}")
    finally:
        # Only delete if we still own the lock!
        await r.eval(RELEASE_LOCK_LUA, 1, lock_key, token)
```

### Example 3: FastAPI Retries (`tenacity` + Jitter), Deadline Propagation, Circuit Breaker (`pybreaker`), and Bulkhead (`asyncio.Semaphore`)

This example combines all four resilience patterns into a single FastAPI dependency client for calling an external Inventory service.

```python
from __future__ import annotations

import asyncio
import time

from fastapi import FastAPI, HTTPException, Request, status
import httpx
import pybreaker
from tenacity import retry, retry_if_exception_type, stop_after_attempt, wait_random_exponential


app = FastAPI(title="Resilient FastAPI Client")

# Bulkhead: cap concurrent calls to Inventory at 20 so it can't starve other routes
inventory_bulkhead = asyncio.Semaphore(20)

# Circuit Breaker: trips Open after 5 failures, probes Half-Open after 30s
# Note: `pybreaker` is synchronous; we use a tiny sync adapter below to update its state machine
# (or use `aiobreaker` if you want native `asyncio` support).
inventory_breaker = pybreaker.CircuitBreaker(fail_max=5, reset_timeout=30)


def _record_breaker_failure(exc: Exception) -> None:
    """Sync adapter so pybreaker.call() can record an async failure."""
    raise exc

http_client = httpx.AsyncClient(
    limits=httpx.Limits(max_connections=50, max_keepalive_connections=20),
    timeout=httpx.Timeout(connect=1.0, read=2.0, write=2.0, pool=1.0),
)


@retry(
    stop=stop_after_attempt(3),
    wait=wait_random_exponential(multiplier=0.2, max=2.0),  # Exponential backoff + jitter
    retry=retry_if_exception_type((httpx.TimeoutException, httpx.ConnectError)),
    reraise=True,
)
async def _fetch_inventory_with_retry(item_id: str, remaining_budget: float) -> dict:
    timeout = min(1.5, remaining_budget)
    if timeout <= 0.05:
        raise httpx.TimeoutException("Request deadline budget exhausted")

    resp = await http_client.get(
        f"https://inventory.internal/items/{item_id}",
        headers={"X-Deadline-Remaining": f"{timeout:.3f}"},
        timeout=timeout,
    )
    resp.raise_for_status()
    return resp.json()


@app.get("/api/items/{item_id}")
async def get_item(item_id: str, request: Request) -> dict:
    # Track overall request deadline (e.g., 3.0s total budget)
    deadline_at = getattr(request.state, "deadline_at", time.monotonic() + 3.0)

    if inventory_breaker.current_state == pybreaker.STATE_OPEN:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Inventory circuit breaker is open; failing fast",
        )

    # Bulkhead: fail fast if 20 Inventory calls are already in flight
    try:
        await asyncio.wait_for(inventory_bulkhead.acquire(), timeout=0.05)
    except asyncio.TimeoutError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Inventory bulkhead saturated",
        )

    try:
        remaining = deadline_at - time.monotonic()
        data = await _fetch_inventory_with_retry(item_id, remaining)
        inventory_breaker.close()  # Record success
        return data
    except pybreaker.CircuitBreakerError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Inventory circuit breaker tripped",
        )
    except Exception as exc:
        # Record failure in pybreaker's synchronous state machine via sync adapter
        try:
            inventory_breaker.call(_record_breaker_failure, exc)
        except (pybreaker.CircuitBreakerError, Exception):
            pass
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Inventory upstream error",
        )
    finally:
        inventory_bulkhead.release()
```

---

## 6. Common Beginner Mistakes

1. **Retrying non-idempotent `POST` requests without an `Idempotency-Key`:** If `POST /charge` times out after 2 seconds and `tenacity` retries 3 times, you just charged the customer's credit card 3 times!
2. **Retrying without jitter or timeouts:** Retrying immediately (`wait_fixed(1)`) turns a brief hiccup into a synchronized retry storm; omitting `timeout=` on `httpx.AsyncClient` leaks connections forever.
3. **Releasing a Redis lock with plain `await r.delete(lock_key)`:** If your worker paused for 12 seconds and its 10-second lock expired, calling `DEL` deletes *another worker's* active lock. Always check ownership with a Lua script (`GET == token` before `DEL`) and use fencing tokens for critical writes.
4. **Sharing one global `httpx.AsyncClient` without per-service bulkheads:** If a slow Analytics API holds 100 connections open, your Checkout API gets starved of connections and the entire FastAPI pod appears down.
5. **Claiming a system is "CA" in CAP:** Network partitions are a physical reality, not a configuration flag—every distributed system must handle `P` and choose `C` vs. `A` during a split.

---

## 7. Real-World Usage

| Pattern | When to Use It in FastAPI | Tooling |
| :--- | :--- | :--- |
| **Idempotency Keys** | Payments, order creation, webhook ingestion, email triggers | `Idempotency-Key` header + Redis/Postgres |
| **Retries + Jitter** | Transient `502`/`503`/`504` or connection timeouts on idempotent reads/writes | `tenacity` (`wait_random_exponential`) |
| **Circuit Breakers** | Failing downstream APIs where failing fast beats waiting 30s per request | `pybreaker` (per downstream service) |
| **Bulkheads** | Isolating slow dependencies so one bad service doesn't sink the whole app | `asyncio.Semaphore` + per-service `httpx.AsyncClient` |
| **Distributed Locks** | Preventing duplicate cron jobs or concurrent state mutations across pods | Redis `SET NX PX` + Lua release + fencing tokens |

---

## 8. Quick Cheat Sheet

| Concept | One-Line Summary |
| :--- | :--- |
| **Partial failure** | One service/link fails while others stay up; timeouts leave outcomes ambiguous. |
| **Tail latency** | `p99` across `N` parallel calls amplifies: `1 - (1 - p)^N`. |
| **CAP / PACELC** | On Partition -> `A` vs `C`; Else -> `L`atency vs `C`onsistency. |
| **Replication lag** | Follower reads may trail leader writes (eventual consistency). |
| **Consistent hashing** | Shards keys across nodes while minimizing data movement on resize. |
| **Fencing token** | Monotonic ID proving a lock holder isn't a stale zombie after TTL expiry. |
| **Circuit Breaker** | `Closed` (normal) -> `Open` (fail fast) -> `Half-Open` (probe recovery). |
| **Bulkhead** | Per-dependency semaphore/pool so one slow service doesn't drown the FastAPI app. |

---

## 9. Practice Exercises

1. **Idempotent FastAPI Endpoint:** Extend Example 1 so that if the client sends the *same* `Idempotency-Key` with a *different* `amount_cents`, FastAPI returns `422 Unprocessable Entity` (hash the request body and store it alongside the cached response).
2. **Tail Latency Calculation:** Write a small Python script that simulates 10 parallel `asyncio.sleep(...)` calls where each call takes `0.05s` 99% of the time and `1.0s` 1% of the time. Run 1,000 requests and print the observed `p50` and `p99` total request latency.
3. **Bulkhead Isolation Test:** In a FastAPI app, create two routes (`/fast` and `/slow-upstream`) where `/slow-upstream` is protected by an `asyncio.Semaphore(5)` bulkhead. Verify that saturating `/slow-upstream` with 20 concurrent requests does *not* slow down `/fast`.

---

## 10. Mastery Checkpoint

- [ ] Can I explain why single-machine assumptions break in distributed systems and give an example of partial failure?
- [ ] Do I understand tail latency amplification across parallel microservice calls?
- [ ] Can I explain CAP theorem and PACELC in plain words, along with replication lag and consistent hashing?
- [ ] Can I implement a Redis distributed lock with `SET NX PX`, safe Lua release, and explain why fencing tokens matter?
- [ ] Can I build an idempotent FastAPI endpoint using `Idempotency-Key`?
- [ ] Can I combine `tenacity` (retries + jitter + deadlines), `pybreaker` (Closed/Open/Half-Open), and `asyncio.Semaphore` bulkheads in FastAPI?

---

> **Next:** [Chapter 7: Docker and Containers →](./ch07-docker-and-containers.md)
