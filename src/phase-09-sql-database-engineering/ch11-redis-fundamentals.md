# Chapter 11: Redis Fundamentals (with FastAPI)

> **Navigation:** [← Chapter 10: MongoDB (with FastAPI)](./ch10-mongodb.md) | [Phase 9 Home](./README.md) | [Phase 9 Capstone Project →](./capstone-project.md)

---

## 1. Introduction

PostgreSQL and MongoDB are built to keep your data safe on disk for years. Even with great indexes and connection pools, a disk-backed database query typically takes a few milliseconds (and complex joins or aggregations can take tens or hundreds of milliseconds). When thousands of users hit `GET /products/42` or `GET /leaderboard` every second, hitting your primary database for the exact same answer wastes CPU, connections, and time.

**Redis** (and its Linux Foundation open-source fork, **Valkey**) is an **in-memory data structure store** that responds in **sub-millisecond** time (often 0.1–0.5 ms over a local network). Think of it as the ultra-fast working memory sitting right in front of PostgreSQL.

In this chapter, you will learn:
- **Redis Architecture:** in-memory storage, single-threaded command event loop + I/O threads, and why it is sub-millisecond.
- **Key-Value Model & Naming Conventions:** structuring keys cleanly like `user:42:profile`.
- **Core Data Structures:** Strings, Hashes, Lists, Sets, Sorted Sets (leaderboards & sliding-window rate limiting), and Streams.
- **TTL, Expiration & Eviction:** `EX`, `PX`, `TTL`, lazy vs. active expiration, and eviction policies like `allkeys-lru`.
- **Persistence:** RDB snapshots and AOF (Append-Only File) durability trade-offs.
- **Caching & Invalidation:** Cache-aside, write-through, cache stampede (dogpile) protection, and TTL + explicit `DEL`.
- **Pub/Sub vs. Streams:** Fire-and-forget messaging vs. persistent consumer-group logs.
- **Transactions & Lua Scripting:** `MULTI`/`EXEC`/`WATCH` and atomic check-and-delete scripts.
- **Distributed Locking:** `SET lock_key token NX PX 10000`, Lua safe unlock, and Redlock awareness.
- **Python & `redis-py`:** Sync `redis.Redis`, async `redis.asyncio.Redis`, connection pools, and `hiredis`.
- **Valkey Awareness:** Why the ecosystem forked and how it stays wire-compatible with `redis-py`.
- **Using Redis with FastAPI:** `lifespan` connection pool setup, `Annotated[Redis, Depends(get_redis)]`, cache-aside endpoints with explicit invalidation, and a sorted-set sliding-window rate limiter.

---

## 2. Prerequisites

Before starting this chapter, you should understand:
- Why disk I/O and database connections are precious ([Chapter 6](./ch06-postgresql-internals.md) and [Chapter 9](./ch09-python-and-postgresql.md)).
- Basic HTTP/REST endpoints in **FastAPI** (`async def`, `Depends`, `lifespan`, `HTTPException`).
- Python `async`/`await`, `json`, and `uuid`.

---

## 3. Simple Point-by-Point Explanations

### 3.1 Redis Architecture & Why It's Sub-Millisecond

**Analogy:** Imagine you are cooking in a restaurant kitchen. **PostgreSQL** is the **organized warehouse down the hall**: it has every ingredient safely cataloged on heavy shelves, guaranteed not to be lost even if the power goes out—but walking there and back takes time. **Redis** is a **sticky-note whiteboard right on the kitchen counter**: you can read or jot down an answer in a fraction of a second without leaving your station.

Why is Redis so fast?
1. **Everything lives in RAM:** Accessing RAM takes nanoseconds, whereas reading from an SSD takes tens to hundreds of microseconds (plus query planning, MVCC visibility checks, and disk flushes in Postgres).
2. **Single-threaded command execution:** Redis processes commands one at a time in a single event loop (using `epoll`/`kqueue`, the OS event-notification APIs on Linux/macOS). Because there are no locks or mutexes between threads fighting over shared memory, there is zero lock contention and zero context-switching overhead for data structures.
3. **Threaded I/O (Redis 6+):** While the command execution itself stays single-threaded, Redis can offload **reading from and writing to network sockets** onto background **I/O threads**, so network parsing doesn't bottleneck the main loop.

> **Important Rule:** Because one thread executes all commands sequentially, **never run `O(N)` blocking commands** like `KEYS *` or huge `SMEMBERS` on a million-item set in production—while Redis is busy scanning a million keys, *every other client waits*. Use `SCAN` instead of `KEYS`.

---

### 3.2 Key-Value Model & Key Naming Conventions

At its core, Redis is a giant dictionary mapping **binary-safe string keys** to **structured values** (not just plain strings, but hashes, lists, sets, sorted sets, and streams).

Because Redis has no "tables" (only flat keyspaces), teams use **colon-separated namespaces** so keys stay readable and collision-free:

```text
<app>:<entity>:<id>:<attribute>

Examples:
user:42:profile          -> Hash or JSON string of user 42
user:42:session          -> String (session token)
project:7:tasks          -> String (cached JSON list of tasks)
rate_limit:ip:203.0.113.5 -> Sorted set of request timestamps
lock:invoice:9001        -> String (distributed lock token)
```

---

### 3.3 Valkey Awareness (Open-Source Fork)

In 2024, Redis changed its license from BSD-3-Clause to a dual source-available license (RSALv2/SSPLv1). In response, major cloud providers and contributors under the **Linux Foundation** created **Valkey**—a truly open-source (BSD-3-Clause) drop-in fork of Redis 7.2.

- **Wire-compatible:** Valkey speaks the exact same RESP (Redis Serialization Protocol). Your `redis-py` code, FastAPI dependencies, and Redis commands (`SET`, `HSET`, `ZADD`, `XADD`) work identically against both Redis and Valkey.
- **Docker:** You can run `valkey/valkey:8-alpine` or `redis:7-alpine` interchangeably in local dev and CI.

---

### 3.4 Strings

A Redis **String** holds any binary-safe value up to **512 MB** (text, JSON, serialized bytes, or integers).

- `SET key value` / `GET key`: Store and retrieve a value.
- `INCR key` / `DECR key`: Atomically increment or decrement an integer stored as a string (great for page views or counters—no race conditions!).
- `SET key value EX 60 NX`: Store `value` with a 60-second TTL **only if the key does not already exist** (`NX` = Not eXists). This single atomic command is the foundation of distributed locks and idempotency keys.

```text
SET user:42:name "Alice" EX 300
GET user:42:name                 -> "Alice"
INCR stats:homepage:views        -> 1
INCR stats:homepage:views        -> 2
SET lock:job:1 "abc-123" NX PX 10000  -> OK (or nil if already locked)
```

---

### 3.5 Hashes

**Analogy:** A Redis **Hash** is like a **Python `dict` stored under a single key**. Instead of serializing an entire JSON blob just to update one field, you can read or increment a single field inside the hash.

- `HSET key field value [field value ...]`: Set one or more fields.
- `HGET key field`: Read one field.
- `HGETALL key`: Read all fields and values.
- `HINCRBY key field increment`: Atomically increment an integer field inside the hash.

```text
HSET user:42:profile name "Alice" role "admin" logins 5
HGET user:42:profile name        -> "Alice"
HINCRBY user:42:profile logins 1 -> 6
HGETALL user:42:profile          -> {"name": "Alice", "role": "admin", "logins": "6"}
```

---

### 3.6 Lists

A Redis **List** is a **doubly linked list of strings** ordered by insertion. Pushing and popping from either end is `O(1)`—making Lists ideal for **simple FIFO queues** and **recent-activity feeds**.

- `LPUSH key value` / `RPUSH key value`: Add to the left (head) or right (tail).
- `LPOP key` / `RPOP key`: Remove and return from the left or right.
- `BLPOP key timeout` / `BRPOP key timeout`: **Blocking pop**—waits up to `timeout` seconds until an item arrives (workers use this so they don't spin in a busy loop).
- `LRANGE key start stop`: Read a slice (e.g., `LRANGE logs 0 9` for the first 10 items; `0 -1` for all items).

```text
LPUSH queue:emails "welcome:42"
LPUSH queue:emails "receipt:99"
RPOP queue:emails                -> "welcome:42"  (FIFO!)
BLPOP queue:emails 5             -> ("queue:emails", "receipt:99")
```

---

### 3.7 Sets

A Redis **Set** is an **unordered collection of unique strings**. Adding, removing, and checking membership are `O(1)`.

- `SADD key member ...`: Add unique members (duplicates are ignored).
- `SMEMBERS key`: Return all members (careful on huge sets—use `SSCAN` instead).
- `SISMEMBER key member`: Check if a member exists (`1` or `0`).
- `SINTER key1 key2`: Compute the **intersection** of two sets (e.g., mutual friends, shared tags).

```text
SADD user:1:tags "python" "fastapi" "redis"
SADD user:2:tags "python" "postgres" "redis"
SISMEMBER user:1:tags "fastapi"  -> 1
SINTER user:1:tags user:2:tags   -> {"python", "redis"}
```

---

### 3.8 Sorted Sets (`ZSET`)

A Redis **Sorted Set** is like a Set where every unique member has a floating-point **score**, and Redis keeps the members automatically sorted by score (`O(log N)` insert/lookup).

Two killer real-world uses:
1. **Real-time Leaderboards:** Member = `user:42`, Score = `1500` points.
2. **Sliding-Window Rate Limiting:** Member = unique request ID, Score = Unix timestamp in milliseconds!

Key commands:
- `ZADD key score member`: Add or update a member's score.
- `ZRANGE key start stop [WITHSCORES]`: Lowest-to-highest slice.
- `ZREVRANGE key start stop [WITHSCORES]`: Highest-to-lowest slice (top 10 leaderboard!).
- `ZREM key member` / `ZREMRANGEBYSCORE key min max`: Remove specific members or all members in a score range (like timestamps older than 60 seconds).
- `ZCOUNT key min max` / `ZCARD key`: Count members in a score range or total members.

```text
ZADD leaderboard 1200 "alice" 1550 "bob" 980 "charlie"
ZREVRANGE leaderboard 0 1 WITHSCORES  -> [("bob", 1550), ("alice", 1200)]
ZCOUNT leaderboard 1000 2000          -> 2
```

---

### 3.9 Streams

**Analogy:** If a Redis List is a conveyor belt where once a worker grabs a box it's gone forever, a Redis **Stream** is an **append-only logbook** (similar to Apache Kafka) where messages stay recorded, get unique timestamp-based IDs (`1700000000000-0`), and multiple independent **consumer groups** can read and acknowledge them reliably.

- `XADD mystream * field1 val1 field2 val2`: Append an event (`*` auto-generates the ID).
- `XREAD COUNT 10 STREAMS mystream 0`: Read entries starting from ID `0` (or `$` for only new entries).
- `XREADGROUP GROUP workers worker-1 COUNT 5 STREAMS mystream >`: Read new, unallocated messages as part of a consumer group (`>` means "only new, undelivered messages never sent to another consumer").
- `XACK mystream workers <entry-id>`: Mark an entry as successfully processed so it isn't redelivered.

---

### 3.10 TTL, Expiration, and Eviction Policies

Because RAM is expensive and finite, you rarely want data sitting in Redis forever without bounds.

- **`EX seconds` / `PX milliseconds`**: Set expiration when writing (`SET k v EX 60`), or later with `EXPIRE k 60`.
- **`TTL key` / `PTTL key`**: Check remaining lifetime (`-1` = no expiration, `-2` = key doesn't exist).
- **How Redis expires keys (Lazy + Active):**
  1. **Lazy expiration:** When a client tries to `GET` a key, Redis checks if it is past its TTL; if so, it deletes it immediately and returns `nil`.
  2. **Active expiration:** A background timer periodically samples random keys with TTLs and deletes expired ones so dead keys that nobody reads anymore don't waste RAM.
- **Eviction Policies (`maxmemory-policy`):** What happens when RAM fills up to `maxmemory`?
  - `noeviction` (default): Rejects new writes with an error (safe for queues/locks, bad for pure caches).
  - `allkeys-lru`: Evicts the **Least Recently Used** keys across all keys (the standard choice for a dedicated cache!).
  - `volatile-lru`: Evicts LRU keys *only* among keys that have a TTL set.

---

### 3.11 Persistence: RDB vs. AOF

Since Redis lives in RAM, a server reboot would wipe everything unless persistence is enabled:

- **RDB (Redis Database Snapshot):** Periodically forks a child process and dumps a compact point-in-time binary snapshot (`dump.rdb`) to disk (e.g., every 5 minutes if 100 keys changed). Fast restarts, minimal runtime overhead, **but** you can lose minutes of recent writes on a crash.
- **AOF (Append-Only File):** Appends every write command (`SET`, `HSET`, `ZADD`) to a log file (`appendonly.aof`), similar to PostgreSQL's WAL. With `appendfsync everysec`, at most ~1 second of data is lost on a crash.

> **Deep Dive (Optional / Skim for Now): RDB + AOF Hybrid Persistence**
> In production, Redis 7+ enables **both** RDB and AOF (`aof-use-rdb-preamble yes`). When the AOF grows too large, Redis rewrites it by writing a compact RDB snapshot at the start of the file followed by only the newest AOF commands. For a **pure cache**, you can disable persistence (`save ""` and `appendonly no`) for maximum speed—if Redis restarts, FastAPI simply warms the cache from PostgreSQL again.

---

### 3.12 Caching Patterns & Cache Invalidation

#### 1. Cache-Aside (Lazy Loading) — Most Common
The application talks to Redis first, and only falls back to PostgreSQL on a **cache miss**:
- **Read:** Check Redis (`GET project:7`).
  - **Hit:** Return cached JSON immediately.
  - **Miss:** Query PostgreSQL, store result in Redis with a TTL (`SET project:7 <json> EX 300`), and return it.
- **Write:** Update PostgreSQL first, then **explicitly invalidate** Redis (`DEL project:7`) so the next read fetches fresh data.

#### 2. Write-Through
The application writes to **both** the cache and the database on every write. Reads are always warm, **but** you pay write latency and store data in RAM that might never be read.

#### 3. Cache Invalidation (TTL + Explicit `DEL`)
> *"There are only two hard things in Computer Science: cache invalidation and naming things."* — Phil Karlton

Never rely *only* on `DEL` (what if the app crashes right after committing to Postgres and before calling `DEL`?), and never rely *only* on a long TTL (users hate seeing stale edits for 10 minutes). **Combine both:**
- Set a reasonable **TTL** (e.g., 60–300 seconds) as a safety net.
- Call **explicit `DEL`** right after a successful Postgres write/update/delete.

#### 4. Cache Stampede (Dogpile) Protection
Suppose `GET /trending` takes 800 ms in Postgres, and its Redis key expires at 12:00:00. If 500 users request `/trending` at 12:00:00.01, **all 500 requests** see a cache miss and slam PostgreSQL simultaneously!
How to prevent a stampede:
- **Per-key lock / single-flight:** Only the first request acquires `SET lock:trending 1 NX EX 5`, queries Postgres, populates the cache, and releases the lock; other requests wait briefly (50 ms) and retry Redis.
- **Jittered TTL:** Add random seconds to the TTL (`300 + random.randint(0, 60)`) so keys don't expire all at once.

---

### 3.13 Pub/Sub vs. Redis Streams

- **Pub/Sub (`PUBLISH` / `SUBSCRIBE`):** **Fire-and-forget radio broadcast.** If a subscriber is disconnected for 2 seconds when a message is published, **that message is gone forever**. Great for ephemeral live UI notifications (e.g., pushing WebSocket updates to connected FastAPI workers), terrible for background job queues.
- **Streams (`XADD` / `XREADGROUP` / `XACK`):** **Persistent inbox.** Messages are stored in Redis until consumed and acknowledged. If a worker crashes, another worker in the consumer group can claim and retry the unacknowledged message.

---

### 3.14 Transactions (`MULTI`/`EXEC`/`WATCH`) and Lua Scripting

- **`MULTI` / `EXEC`:** Queues multiple commands and executes them **sequentially as one atomic block** (no other client's commands can interleave in the middle). Note: Unlike Postgres, Redis `MULTI`/`EXEC` does **not** roll back earlier commands if a later command fails a runtime type error.
- **`WATCH key`:** Optimistic locking—tells Redis to abort `EXEC` (returning `nil`) if `key` was modified by another client before `EXEC` ran.
- **Lua Scripting (`EVAL` / `EVALSHA`):** Runs a small Lua script **directly inside Redis's single thread**. The entire script—reading a value, checking an `if` condition, and deleting or updating it—executes **100% atomically** in a single network round-trip!

---

### 3.15 Distributed Locking

When two FastAPI workers or cron pods might run the same critical job (e.g., charging an invoice), you need a **distributed lock**:

1. **Acquire:** `SET lock:invoice:9001 <random_uuid_token> NX PX 10000`
   - `NX`: Only succeeds if nobody else holds the lock.
   - `PX 10000`: Auto-expires after 10 seconds so a crashed worker never deadlocks the system forever.
   - `<random_uuid_token>`: Proves **who** owns the lock!
2. **Release safely (never plain `DEL`!):** What if Worker A paused for 11 seconds (garbage collection or slow I/O), its lock expired, and Worker B acquired the lock? If Worker A blindly runs `DEL lock:invoice:9001`, it deletes **Worker B's** lock!

> **Deep Dive (Optional / Skim for Now): Atomic Check-and-Delete with Lua**
> To release a lock safely, you must check that the stored token matches *your* token and delete it in one atomic step—using a Lua script:
> ```lua
> if redis.call("GET", KEYS[1]) == ARGV[1] then
>     return redis.call("DEL", KEYS[1])
> else
>     return 0
> end
> ```
> Because Redis executes Lua scripts atomically, no other client can sneak in between `GET` and `DEL`.

> **Deep Dive (Optional / Skim for Now): Redlock Awareness**
> A single Redis instance is a single point of failure for locks. **Redlock** is an algorithm proposed for acquiring locks across $N$ independent Redis masters (e.g., 5 nodes, requiring quorum $\ge 3$). In practice, Redlock is controversial for strict correctness (e.g., clock drift / GC pauses without fencing tokens). For most backends, a single primary + replica with fencing tokens (monotonic IDs checked by Postgres) is simpler and safer.

---

### 3.16 `redis-py`, Connection Pools, and `hiredis`

In Python, **`redis-py`** (`pip install "redis[hiredis]"`) is the official client for both Redis and Valkey:
- **Sync:** `from redis import Redis` (for scripts, Celery tasks, or sync apps).
- **Async:** `from redis.asyncio import Redis, ConnectionPool` (essential for **FastAPI** `async def` endpoints so you never block the event loop!).
- **Connection Pools:** Opening a new TCP socket per HTTP request adds latency and exhausts file descriptors. Always create **one shared `ConnectionPool`** at startup and reuse it across requests.
- **`hiredis`:** A C-extension parser for the Redis protocol. Installing `redis[hiredis]` makes `redis-py` automatically use `hiredis` under the hood—giving up to 5–10x faster response parsing for large lists/hashes/pipelines.

---

## 4. How It Works Under the Hood: FastAPI + Redis

Here is how **Cache-Aside Read/Write/Invalidate** and **FastAPI + `redis.asyncio` + PostgreSQL** work together on every request:

```mermaid
flowchart LR
    Client["Client (Browser / API)"] --> FastAPI["FastAPI Endpoint"]
    FastAPI -->|"1. GET project:7"| Redis[("Redis / Valkey (RAM)")]
    Redis -->|"2a. Cache Hit (JSON)"| FastAPI
    FastAPI -->|"2b. Cache Miss (nil)"| PG[("PostgreSQL (Disk)")]
    PG -->|"3. Row Data"| FastAPI
    FastAPI -->|"4. SET project:7 EX 300"| Redis
```

And when a **write** (`PATCH` / `POST` / `DELETE`) happens, you update the source of truth first and invalidate the cache:

```mermaid
sequenceDiagram
    participant C as "Client"
    participant F as "FastAPI"
    participant P as "PostgreSQL"
    participant R as "Redis (redis.asyncio)"

    C->>F: "PATCH /projects/7 (new name)"
    F->>P: "UPDATE projects SET name = ... WHERE id = 7"
    P-->>F: "COMMIT OK"
    F->>R: "DEL project:7"
    R-->>F: "1 (deleted)"
    F-->>C: "200 OK (updated project)"
```

---

## 5. Step-by-Step Code Examples

### 5.1 Sync vs. Async `redis-py` & Core Data Structures

Install `redis` with the fast `hiredis` C parser:
```bash
pip install "redis[hiredis]" fastapi uvicorn
```

Here is a runnable async script demonstrating Strings, Hashes, Lists, Sets, Sorted Sets, Streams, and Pipelines:

```python
import asyncio
from redis.asyncio import Redis


async def main() -> None:
    # decode_responses=True returns str instead of bytes
    r = Redis.from_url("redis://localhost:6379/0", decode_responses=True)

    # 1. Strings + Atomic Counters + NX/EX
    await r.set("user:42:name", "Alice", ex=300)
    views = await r.incr("stats:homepage:views")
    acquired = await r.set("lock:daily_report", "worker-1", nx=True, px=10000)
    print("Name:", await r.get("user:42:name"), "Views:", views, "Lock:", acquired)

    # 2. Hashes
    await r.hset("user:42:profile", mapping={"role": "admin", "logins": 1})
    new_logins = await r.hincrby("user:42:profile", "logins", 1)
    print("Profile:", await r.hgetall("user:42:profile"), "Logins:", new_logins)

    # 3. Lists (FIFO queue)
    await r.lpush("queue:jobs", "send_email:42", "resize_img:99")
    job = await r.rpop("queue:jobs")
    print("Popped job:", job)

    # 4. Sets
    await r.sadd("user:1:tags", "python", "fastapi", "redis")
    await r.sadd("user:2:tags", "python", "postgres", "redis")
    shared = await r.sinter("user:1:tags", "user:2:tags")
    print("Shared tags:", shared)

    # 5. Sorted Sets (Leaderboard)
    await r.zadd("leaderboard", {"alice": 1200, "bob": 1550, "charlie": 980})
    top_two = await r.zrevrange("leaderboard", 0, 1, withscores=True)
    print("Top 2:", top_two)

    # 6. Streams
    msg_id = await r.xadd("events:orders", {"order_id": "1001", "status": "paid"})
    entries = await r.xread({"events:orders": "0"}, count=5)
    print("Stream ID:", msg_id, "Entries:", entries)

    await r.aclose()


if __name__ == "__main__":
    asyncio.run(main())
```

> **Tip (Sync `redis.Redis`):** For synchronous scripts or CLI tools, swap `from redis.asyncio import Redis` for `from redis import Redis`, drop `await`, and call `r.close()` at the end.

---

### 5.2 Distributed Lock with Safe Lua Unlock

Never unlock with a bare `r.delete(lock_key)`. Always pass a unique `token` and release with an atomic Lua script:

```python
import uuid
from redis.asyncio import Redis

UNLOCK_LUA = """
if redis.call("GET", KEYS[1]) == ARGV[1] then
    return redis.call("DEL", KEYS[1])
else
    return 0
end
"""


async def run_with_lock(r: Redis, resource_key: str) -> bool:
    token = str(uuid.uuid4())
    acquired = await r.set(resource_key, token, nx=True, px=10000)
    if not acquired:
        return False

    try:
        # Critical section (e.g., charge invoice or rebuild cache)
        return True
    finally:
        # Atomic check-and-delete: 1 = number of KEYS, followed by KEYS[1] and ARGV[1].
        # In high-throughput production, pre-register with `unlock = r.register_script(UNLOCK_LUA)`
        # so Redis caches the script and uses EVALSHA instead of resending the Lua string.
        await r.eval(UNLOCK_LUA, 1, resource_key, token)
```

---

### 5.3 Dedicated Section: Using Redis with FastAPI

> **FastAPI Preview:** You'll master FastAPI in Phase 10; for now, focus on how `lifespan` creates one shared `ConnectionPool` + `Redis` client on startup and `Depends(get_redis)` injects it into each route.

In production FastAPI apps, you:
1. Create a **`redis.asyncio.ConnectionPool`** and **`Redis`** client once inside FastAPI's **`lifespan`** context manager (and close it cleanly on shutdown).
2. Inject the client into route handlers via **`Annotated[Redis, Depends(get_redis)]`**.
3. Implement **cache-aside** reads with **explicit invalidation** on writes.
4. Use a **Redis Sorted Set (`ZSET`)** inside a dependency to enforce a **sliding-window rate limiter** (using a Redis `pipeline` so all 4 commands happen in one network round-trip!).

```python
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
import json
import time
from typing import Annotated
import uuid

from fastapi import Depends, FastAPI, HTTPException, Request, status
from pydantic import BaseModel
from redis.asyncio import ConnectionPool, Redis


# --- 1. Lifespan: Create and close the Redis ConnectionPool ---
@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    pool = ConnectionPool.from_url(
        "redis://localhost:6379/0",
        max_connections=20,
        decode_responses=True,
    )
    app.state.redis = Redis(connection_pool=pool)
    try:
        await app.state.redis.ping()
        yield
    finally:
        await app.state.redis.aclose()
        await pool.disconnect()


app = FastAPI(title="FastAPI + Redis Demo", lifespan=lifespan)


# --- 2. Dependency: Inject Redis into endpoints ---
def get_redis(request: Request) -> Redis:
    return request.app.state.redis


RedisDep = Annotated[Redis, Depends(get_redis)]


# --- Fake PostgreSQL store for demonstration ---
FAKE_POSTGRES_PROJECTS: dict[int, dict[str, str | int]] = {
    7: {"id": 7, "name": "TaskFlow Backend", "owner": "alice"},
}


class ProjectUpdate(BaseModel):
    name: str


# --- 3. Sliding-Window Rate Limiter using Sorted Sets ---
async def rate_limit_user(
    request: Request,
    r: RedisDep,
    limit: int = 10,
    window_seconds: int = 60,
) -> None:
    client_ip = request.client.host if request.client else "unknown"
    key = f"rate_limit:ip:{client_ip}"
    now_ms = int(time.time() * 1000)
    window_start_ms = now_ms - (window_seconds * 1000)
    member = f"{now_ms}:{uuid.uuid4()}"

    async with r.pipeline(transaction=True) as pipe:
        pipe.zremrangebyscore(key, 0, window_start_ms)
        # zadd runs before checking request_count > limit, so blocked 429s also count against the window (intentional strict abuse protection)
        pipe.zadd(key, {member: now_ms})
        pipe.zcard(key)
        pipe.expire(key, window_seconds)
        _, _, request_count, _ = await pipe.execute()

    if request_count > limit:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Rate limit exceeded ({limit} requests per {window_seconds}s)",
        )


# --- 4. Cache-Aside Read Endpoint ---
@app.get("/projects/{project_id}", dependencies=[Depends(rate_limit_user)])
async def get_project(project_id: int, r: RedisDep) -> dict[str, str | int]:
    cache_key = f"project:{project_id}"

    # Step 1: Try Redis first
    cached = await r.get(cache_key)
    if cached is not None:
        return json.loads(cached)

    # Step 2: Cache miss -> query PostgreSQL
    project = FAKE_POSTGRES_PROJECTS.get(project_id)
    if project is None:
        raise HTTPException(status_code=404, detail="Project not found")

    # Step 3: Populate Redis with a 300s TTL safety net
    await r.set(cache_key, json.dumps(project), ex=300)
    return project


# --- 5. Write Endpoint with Explicit Cache Invalidation ---
@app.patch("/projects/{project_id}")
async def update_project(
    project_id: int,
    payload: ProjectUpdate,
    r: RedisDep,
) -> dict[str, str | int]:
    project = FAKE_POSTGRES_PROJECTS.get(project_id)
    if project is None:
        raise HTTPException(status_code=404, detail="Project not found")

    # Step 1: Update source of truth (PostgreSQL)
    project["name"] = payload.name

    # Step 2: Explicitly invalidate the stale cache entry
    await r.delete(f"project:{project_id}")
    return project
```

---

## 6. Common Beginner Mistakes

1. **Running `KEYS *` in production:** `KEYS *` scans the entire keyspace in one blocking `O(N)` command, freezing Redis for all other FastAPI requests. Always use `SCAN` (`r.scan_iter("project:*")`).
2. **Creating a new `Redis()` client inside every FastAPI route:** Opening and closing TCP connections per request destroys Redis's sub-millisecond advantage. Always use a shared `ConnectionPool` created in `lifespan`.
3. **Forgetting `EX` (TTL) on cache keys:** Without a TTL, old keys accumulate forever until Redis hits `maxmemory` and either evicts important data or rejects writes.
4. **Using `DEL` alone to release a distributed lock:** If your worker pauses past the lock's TTL, `DEL` can delete *another* worker's lock. Always use a unique token + Lua check-and-delete.
5. **Using Pub/Sub when you need durability:** Pub/Sub drops messages if a consumer is offline. Use **Redis Streams** (`XADD` / `XREADGROUP` / `XACK`) for reliable background job processing.

---

## 7. Real-World Usage

- **API Response & Session Caching:** Cache expensive `GET` queries (product catalogs, user profiles, permissions) with `SET ... EX` + explicit `DEL` on `PATCH`/`DELETE`.
- **Rate Limiting & Abuse Prevention:** Sliding-window rate limiters with `ZSET`s (`ZREMRANGEBYSCORE` + `ZADD` + `ZCARD`) protect login, OTP, and AI endpoints.
- **Leaderboards & Counters:** Gaming/social leaderboards with `ZADD`/`ZREVRANGE`, and real-time analytics counters with `INCR`/`HINCRBY`.
- **Background Queues & Event Streams:** Celery/ARQ task brokers (Lists) and microservice event pipelines (Streams with consumer groups).
- **Distributed Locks & Idempotency:** Preventing double-charging or duplicate cron runs with `SET ... NX PX` + Lua unlock.

---

## 8. Quick Cheat Sheet

| Structure / Feature | Key Commands | Typical Use Case |
| :--- | :--- | :--- |
| **String** | `SET`, `GET`, `INCR`, `DECR`, `SET ... EX NX` | Caching JSON, counters, simple locks |
| **Hash** | `HSET`, `HGET`, `HGETALL`, `HINCRBY` | User profiles, per-field updates |
| **List** | `LPUSH`, `RPOP`, `BLPOP`, `LRANGE` | FIFO queues, recent activity feeds |
| **Set** | `SADD`, `SMEMBERS`, `SISMEMBER`, `SINTER` | Unique tags, mutual friends |
| **Sorted Set (`ZSET`)** | `ZADD`, `ZRANGE`, `ZREVRANGE`, `ZREM`, `ZCOUNT` | Leaderboards, sliding-window rate limits |
| **Stream** | `XADD`, `XREAD`, `XREADGROUP`, `XACK` | Persistent event logs, consumer groups |
| **TTL & Eviction** | `EX`, `PX`, `TTL`, `allkeys-lru` | Bounding memory, auto-expiring caches |
| **Persistence** | RDB (snapshots), AOF (append-only log) | Crash recovery & durability |
| **Atomicity** | `MULTI`/`EXEC`/`WATCH`, `EVAL` (Lua) | Optimistic locking, safe lock release |

---

## 9. Practice Exercises

1. **Key Naming & TTL:** Design Redis keys for an e-commerce app's shopping cart (Hash), flash-sale inventory counter (String), and recently viewed items (List, capped at 10 items with `LTRIM`).
2. **Sliding-Window Rate Limiter:** Modify `rate_limit_user` in Section 5.3 to key by authenticated `user_id` instead of IP address, and return a `Retry-After` header when `429` is raised.
3. **Cache Stampede Protection:** Wrap `get_project` with a short `SET lock:project:{id} <token> NX PX 3000` guard so only one request queries PostgreSQL on a cold cache miss.

---

## 10. Mastery Checkpoint

Before moving on to the Phase 9 Capstone Project, make sure you can answer:
- [ ] Why can a single-threaded Redis command loop still handle 100,000+ operations per second in sub-millisecond time?
- [ ] When should you choose a **Sorted Set** over a **Set**, and **Streams** over **Pub/Sub**?
- [ ] Why do production caches combine **both** a TTL (`EX`) and explicit `DEL` on write?
- [ ] Why is `DEL lock_key` unsafe for releasing a distributed lock, and how does Lua fix it?
- [ ] How do you wire `redis.asyncio.ConnectionPool` into FastAPI `lifespan` and `Depends` without leaking connections?

---

> **Next:** [Phase 9 Capstone Project →](./capstone-project.md)
