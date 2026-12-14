# Chapter 2: Caching Engineering

> **Navigation:** [← Chapter 1: Backend Architecture](./ch01-backend-architecture.md) | [Phase 11 Home](./README.md) | [Chapter 3: Background Jobs with Celery and Friends →](./ch03-background-jobs-with-celery-and-friends.md)

---

## 1. Introduction

Database queries are often the slowest part of a FastAPI request—reading a complex product catalog or user profile from Postgres might take 15–80 ms, while reading the same JSON from in-memory **Redis** takes under **1 ms**. Even more importantly, a database can only handle so many queries per second before CPU and disk I/O saturate.

Caching stores frequently requested data in a faster layer so your FastAPI app does less redundant work. But caching introduces the famous hard problem in computer science: **knowing when cached data is stale and preventing stampedes when it expires**. In this chapter, you will master caching strategies, TTL jitter, invalidation, stampede protection, `redis.asyncio` with FastAPI `Depends`, in-process cache pitfalls under multi-worker Uvicorn, and HTTP/CDN caching.

---

## 2. Prerequisites

- [Phase 10, Chapter 3: Dependency Injection, Middleware, and Lifecycle](../phase-10-backend-frameworks/ch03-dependency-injection-middleware-and-lifecycle.md) — `lifespan` startup/shutdown and `Annotated[..., Depends(...)]`.
- [Phase 10, Chapter 9: FastAPI Database Integration](../phase-10-backend-frameworks/ch09-fastapi-database-integration.md) — async SQLAlchemy queries.
- [Phase 7: HTTP Fundamentals](../phase-07-networking-web-fundamentals/README.md) — HTTP headers and status codes (`200`, `304`).

---

## 3. Simple Point-by-Point Explanations

### 3.1 Caching Fundamentals

**Everyday Analogy:** Imagine you're writing a research paper using books from a library across town (the **Database**). Instead of driving 30 minutes every time you need a quote, you keep the 5 most-used books on your **desk** (the **Cache**). Fetching from your desk takes 2 seconds (**Cache Hit**); if the book isn't on your desk (**Cache Miss**), you drive to the library, read it, and place it on your desk for next time.

**Technical Definition:** A **cache** is a high-speed, bounded-capacity data store (RAM in Redis, local process memory, or CDN edge servers) that holds a copy of expensive-to-compute or frequently read data.

- **Hit Ratio:** `cache_hits / (cache_hits + cache_misses)`. Higher is better (aim for 80–99% on hot read endpoints).
- **Eviction Policy:** Because RAM is finite, Redis evicts old keys when full—most commonly **`allkeys-lru`** (Least Recently Used) or **`volatile-ttl`** (keys closest to expiring).

---

### 3.2 Cache-Aside (Lazy Loading)

**Everyday Analogy:** You only buy milk when you open the fridge, see it's empty, and walk to the store. You don't pre-stock things nobody asks for.

**Technical Definition:** In **Cache-Aside**, your **FastAPI application code** manages both the cache and the database:

1. App checks Redis (`GET key`).
2. **Hit:** Return cached data immediately.
3. **Miss:** Query Postgres, write the result into Redis with a TTL (`SET key val EX 300`), and return it.

- **Pros:** Only requested data is cached; if Redis goes down, the app can still fall back to Postgres.
- **Cons:** The first request after a miss/expiration pays the full DB latency; data can become stale until TTL expires or you explicitly invalidate it.

---

### 3.3 Read-Through

**Everyday Analogy:** Hiring a **personal assistant** to fetch books. You always ask the assistant; if the book isn't on the desk, *the assistant* goes to the library, puts it on the desk, and hands it to you. You never talk to the library directly.

**Technical Definition:** In **Read-Through**, the application talks **only to the cache provider**, and the cache layer itself knows how to load missing keys from the database on a miss. (Redis doesn't do this natively out of the box—you either use a cache library wrapper or a proxy/service like DynamoDB DAX.)

---

### 3.4 Write-Through

**Everyday Analogy:** Every time you update your address, you update your phone's contacts **and** your paper address book at the exact same moment before moving on.

**Technical Definition:** In **Write-Through**, every write goes to the **cache and the database synchronously** in the same request flow.

- **Pros:** Cache is always fresh (no stale reads for written keys).
- **Cons:** Higher write latency (two writes per mutation), and you may cache data that is never read again.

---

### 3.5 Write-Behind (Write-Back)

**Everyday Analogy:** Taking notes on a **scratchpad** during a fast meeting and typing them into the official company binder once every 5 minutes. Super fast, but if you spill coffee on the scratchpad before typing them up, those notes are lost.

**Technical Definition:** In **Write-Behind**, the app writes **only to the cache** and returns `200 OK` immediately. A background worker asynchronously flushes batched writes to Postgres later.

- **Pros:** Extreme write throughput (great for view counters, like counts, IoT telemetry).
- **Cons:** **Risk of data loss** if the cache crashes before flushing, and temporary inconsistency between cache and DB.

---

### 3.6 TTL (Time-To-Live) and Jitter

**Everyday Analogy:** Putting a **"Best By"** sticker on milk—except if 1,000 cartons all expire at 12:00:00 sharp, all 1,000 customers storm the store at 12:00:01. Adding a random ±10% offset spreads the rush out.

**Technical Definition:** **TTL** (`EX seconds` in Redis) automatically deletes a key after a fixed duration so stale data cannot live forever.

- **Synchronized Expiration Problem:** If you warm 10,000 product keys at startup with `EX 3600`, all 10,000 expire at the exact same second an hour later, hammering Postgres.
- **TTL Jitter:** Add a small random offset to every TTL:
  `ttl = base_ttl + random.randint(-jitter, jitter)` (e.g., `300 + random.randint(-30, 30)`).

---

### 3.7 Invalidation (Explicit `DEL` & Key Versioning / Prefixes)

**Everyday Analogy:** When a restaurant changes its menu prices, it either **throws away the old printed menus (`DEL`)** or prints **"Menu v2" (`key versioning`)** and stops handing out v1.

**Technical Definition:**
1. **Explicit `DEL`:** Whenever a FastAPI `PATCH`/`PUT`/`DELETE` endpoint updates a record in Postgres, it immediately calls `await redis.delete(f"product:{product_id}")`.
2. **Key Versioning / Prefixes:** Include a schema or epoch version in your key: `v2:product:{id}`. When you deploy a breaking Pydantic schema change or need to invalidate an entire category of keys at once, bump `v2` → `v3` instead of running a dangerous `KEYS *` scan in production!

---

### 3.8 Cache Stampedes (Dogpile Effect)

**Everyday Analogy:** A famous concert's ticket page goes down for 1 second. At 10:00:00, 5,000 fans all hit "Refresh" at once, crashing the box office server. If one person checks the box office while the other 4,999 wait 50 ms for that one answer, the server survives easily.

**Technical Definition:** A **cache stampede (dogpile)** happens when a hot key expires (or is deleted) and hundreds of concurrent FastAPI requests simultaneously get a cache miss, all running the same expensive Postgres query at once.

**Three Standard Defenses:**
1. **Singleflight / Distributed Lock:** On a miss, a request tries to acquire a short-lived Redis lock (`SET lock:{key} 1 NX EX 5`). The **winner** queries Postgres and populates the cache; **losers** wait briefly (`await asyncio.sleep(0.05)`) and retry reading from Redis.
2. **Probabilistic Early Expiration (XFetch):** Before a key's TTL actually hits 0, requests randomly refresh it *early* in the background with a probability that grows as expiration approaches—so only 1 request refreshes it before it ever expires.
3. **Background Refresh:** Keep a longer TTL in Redis and let a periodic worker refresh hot keys before they expire.

---

### 3.9 Cache Consistency (Stale Reads & Update/Delete Races)

**Everyday Analogy:** Person A reads the old price tag ($10) and walks to the register. Meanwhile, the manager updates the database to $12 and erases the chalkboard. Person A writes "$10" back onto the chalkboard—now the chalkboard is stuck showing $10!

**Technical Definition:** Even with explicit `DEL`, a classic **race condition** can happen between two concurrent requests:
1. Request 1 (Read) gets a cache miss and reads `price=10` from Postgres.
2. Request 2 (Write) updates Postgres to `price=12` and deletes the cache key.
3. Request 1 (Read) finishes slowly and writes its stale `price=10` into Redis!

**Mitigations:**
- Always **update DB first, then `DEL` cache** (Cache-Aside).
- Keep a reasonable **TTL** as a safety net so any rare race self-heals.
- For strict consistency, use **delayed double-delete** or **Change Data Capture (CDC / Outbox — covered in Ch 5)**—or don't cache that specific field (e.g., bank account balances during checkout).

---

### 3.10 Redis Caching Patterns with `redis-py` (`redis.asyncio`)

In FastAPI, **never** create a new Redis connection per request. Instead, create one `redis.asyncio.Redis` client (backed by an async connection pool) inside FastAPI's `lifespan`, store it on `app.state.redis`, and inject it into routes using `Annotated[Redis, Depends(get_redis)]`.

---

### 3.11 In-Process Caches (`cachetools`, `functools.cache`) & Multi-Worker Pitfalls

**Everyday Analogy:** Four cashiers each keep a sticky note on their own register with today's discount code. When the manager tells Cashier 1 to change the code, Cashiers 2, 3, and 4 still have the old sticky note!

**Technical Definition:** Python's `@functools.lru_cache` / `@functools.cache` and `cachetools.TTLCache` store data in **local Python process RAM** (nanosecond access, zero network hop).

- **The Multi-Worker Pitfall:** In production, you run `uvicorn app.main:app --workers 4` (or Gunicorn with 4 Uvicorn workers). That spawns **4 separate OS processes**, meaning **4 separate in-process caches**:
  1. Updating/invalidating a key in Worker 1 does **not** invalidate Workers 2, 3, or 4 (stale reads!).
  2. Memory usage is multiplied by 4.
  3. Cache warm-up happens 4 times.
- **When in-process cache IS safe:** Truly static/immutable data (e.g., country codes, compiled regexes, JWT public JWKS (*JSON Web Key Set*) keys with a short `TTLCache` of 60s), or as an ultra-fast **L1 cache** in front of Redis (**L2**) for tiny, hot config values.

---

### 3.12 HTTP Caching and CDNs (`Cache-Control`, `ETag`, `Vary`, Cloudflare/CloudFront)

**Everyday Analogy:** Instead of every customer flying to the factory in Germany (your FastAPI origin server), local warehouses in New York, Tokyo, and London (**CDN Edge Nodes**) keep copies of popular items and check a quick barcode (**`ETag`**) to see if anything changed.

**Technical Definition:** HTTP caching lets **browsers** and **CDNs** (Cloudflare, AWS CloudFront) serve responses **before the request even reaches FastAPI**:

- **`Cache-Control`:**
  - `public, max-age=60, s-maxage=300`: Browsers cache for 60s; CDNs (`s-maxage`) cache for 300s.
  - `private, no-store`: Never cache (use for `/me`, bank balances, tokens!).
  - `stale-while-revalidate=30`: Serve slightly stale response instantly while CDN refreshes in background.
- **`ETag` + `If-None-Match`:** Server sends `ETag: "abc123"` (a hash of the payload). On the next request, the client sends `If-None-Match: "abc123"`. If unchanged, FastAPI returns **`304 Not Modified`** with an empty body, saving bandwidth.
- **`Vary`:** Tells CDNs which request headers change the response (e.g., `Vary: Accept-Encoding, Accept-Language`). Never put `Authorization` in a public CDN-cached response!

> **Deep Dive (Optional / Skim for Now):** CDNs like Cloudflare and CloudFront also support **origin shielding** (collapsing cache misses from 100 edge POPs (*Points of Presence*) into a single regional shield node before hitting your FastAPI origin), which acts as a global stampede protector for public GET endpoints.

---

## 4. Visual / Mental Model

### Cache-Aside & Cache Stampede Singleflight Flow

```mermaid
flowchart TD
    Req["FastAPI GET /products/42"] --> Check{"Redis GET v1:product:42"}
    Check -->|"Cache Hit"| RetFast["Return JSON (under 1ms)"]
    Check -->|"Cache Miss"| Lock{"Acquire Redis Lock (SET NX EX 5)"}
    Lock -->|"Lock Acquired (Winner)"| DB["Query Postgres DB"]
    DB --> SetCache["Redis SET with TTL + Jitter"]
    SetCache --> Unlock["Release Lock (DEL)"]
    Unlock --> RetSlow["Return JSON"]
    Lock -->|"Lock Busy (Loser)"| Wait["Sleep 50ms & Retry Redis GET"]
    Wait --> Check
```

---

## 5. Complete Code Examples

### Example 1: Production `redis.asyncio` Setup with `lifespan` & `Annotated[Redis, Depends(get_redis)]`

```python
import json
import random
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException, Request
from pydantic import BaseModel
from redis.asyncio import Redis


class ProductOut(BaseModel):
    id: int
    name: str
    price_cents: int


@asynccontextmanager
async def lifespan(app: FastAPI):
    # One shared async Redis connection pool for the entire FastAPI worker
    redis_client = Redis.from_url(
        "redis://localhost:6379/0",
        encoding="utf-8",
        decode_responses=True,
        max_connections=50,
    )
    app.state.redis = redis_client
    try:
        yield
    finally:
        await redis_client.aclose()


app = FastAPI(lifespan=lifespan)


def get_redis(request: Request) -> Redis:
    return request.app.state.redis


RedisDep = Annotated[Redis, Depends(get_redis)]

CACHE_VERSION = "v1"


def product_key(product_id: int) -> str:
    return f"{CACHE_VERSION}:product:{product_id}"


def ttl_with_jitter(base_seconds: int = 300, jitter_seconds: int = 30) -> int:
    return base_seconds + random.randint(-jitter_seconds, jitter_seconds)


async def fake_db_get_product(product_id: int) -> ProductOut | None:
    if product_id <= 0:
        return None
    return ProductOut(id=product_id, name=f"Mechanical Keyboard #{product_id}", price_cents=12900)


@app.get("/products/{product_id}", response_model=ProductOut)
async def get_product(product_id: int, redis: RedisDep) -> ProductOut:
    key = product_key(product_id)

    # 1. Check cache
    cached = await redis.get(key)
    if cached is not None:
        return ProductOut.model_validate_json(cached)

    # 2. Cache miss -> query DB
    product = await fake_db_get_product(product_id)
    if product is None:
        raise HTTPException(status_code=404, detail="Product not found")

    # 3. Store with TTL + jitter
    await redis.set(key, product.model_dump_json(), ex=ttl_with_jitter(300, 30))
    return product


@app.patch("/products/{product_id}", response_model=ProductOut)
async def update_product_price(
    product_id: int,
    new_price_cents: int,
    redis: RedisDep,
) -> ProductOut:
    # 1. Update DB first
    updated = ProductOut(
        id=product_id,
        name=f"Mechanical Keyboard #{product_id}",
        price_cents=new_price_cents,
    )
    # 2. Explicit invalidation via DEL
    await redis.delete(product_key(product_id))
    return updated
```

---

### Example 2: Stampede Protection (Distributed Singleflight Lock) + HTTP `ETag` / `Cache-Control`

```python
import asyncio
import hashlib
import random
from typing import Annotated

from fastapi import APIRouter, Depends, Header, Request, Response, status
from redis.asyncio import Redis

router = APIRouter(prefix="/catalog", tags=["catalog"])


async def get_redis_stub(request: Request) -> Redis:
    # Shared pool initialized once in FastAPI lifespan (never call Redis.from_url() per request)
    return request.app.state.redis


async def expensive_catalog_query() -> str:
    await asyncio.sleep(0.2)  # Simulate slow DB aggregation
    return '{"featured": ["item-1", "item-2", "item-3"]}'


async def get_with_singleflight(
    redis: Redis,
    key: str,
    base_ttl: int = 120,
) -> str:
    """Prevent cache stampede using a short-lived Redis NX lock."""
    for _ in range(10):
        cached = await redis.get(key)
        if cached is not None:
            return cached

        lock_key = f"lock:{key}"
        acquired = await redis.set(lock_key, "1", nx=True, ex=5)
        if acquired:
            try:
                # Double-check after acquiring lock
                cached = await redis.get(key)
                if cached is not None:
                    return cached

                data = await expensive_catalog_query()
                ttl = base_ttl + random.randint(-15, 15)
                await redis.set(key, data, ex=ttl)
                return data
            finally:
                # Note: If work exceeds the 5s TTL, a naive DEL could release another worker's lock.
                # For critical sections, use Ch 6's Lua owner-token release script instead.
                await redis.delete(lock_key)
        else:
            # Another worker is rebuilding the cache; wait briefly and retry
            await asyncio.sleep(0.05)

    # Fallback if lock contention timed out
    return await expensive_catalog_query()


@router.get("/featured")
async def get_featured_catalog(
    redis: Annotated[Redis, Depends(get_redis_stub)],
    if_none_match: Annotated[str | None, Header()] = None,
) -> Response:
    payload = await get_with_singleflight(redis, "v1:catalog:featured")
    etag = f'"{hashlib.sha256(payload.encode()).hexdigest()[:16]}"'

    headers = {
        "Cache-Control": "public, max-age=30, s-maxage=120, stale-while-revalidate=30",
        "ETag": etag,
        "Vary": "Accept-Encoding",
    }

    if if_none_match == etag:
        return Response(status_code=status.HTTP_304_NOT_MODIFIED, headers=headers)

    return Response(content=payload, media_type="application/json", headers=headers)
```

---

### Example 3: Safe vs. Unsafe In-Process Caching (`cachetools.TTLCache`)

```python
from cachetools import TTLCache


# SAFE: Immutable/global config with short TTL (even across 4 Uvicorn workers)
_feature_flag_cache: TTLCache[str, bool] = TTLCache(maxsize=256, ttl=15)


def is_flag_enabled(flag_name: str) -> bool:
    if flag_name in _feature_flag_cache:
        return _feature_flag_cache[flag_name]
    # Simulate fetching from config/env
    value = flag_name == "new_checkout_ui"
    _feature_flag_cache[flag_name] = value
    return value


# UNSAFE IN MULTI-WORKER UVICORN:
# Caching mutable user sessions or shopping carts in TTLCache or @functools.cache!
# Worker 1 updates cart -> Worker 2 still serves old cart from its own RAM.
```

---

## 6. Common Beginner Mistakes

1. **Using `redis.Redis` (sync) inside `async def` FastAPI routes:** Sync Redis blocks the entire Uvicorn event loop while waiting for network I/O. Always use `redis.asyncio.Redis`.
2. **Creating a `Redis(...)` client inside every endpoint:** Opening a new TCP connection per request exhausts ports and kills latency. Create one pooled client in `lifespan`.
3. **Using `@functools.cache` for user-specific or mutable data:** First, it has no TTL (memory leak!). Second, with `--workers 4`, each worker has its own stale copy.
4. **Running `await redis.keys("product:*")` in production:** `KEYS` blocks the single-threaded Redis server while scanning millions of keys. Use **key versioning** (`v2:product:...`) or `SCAN` if you must iterate.
5. **Caching `None` / 404s carelessly (Cache Penetration):** Attackers requesting `/products/99999999` bypass the cache every time and hit Postgres. Cache negative results (`"__NULL__"`) with a short TTL (e.g., 30s) when needed.
6. **Setting `Cache-Control: public` on authenticated endpoints:** A CDN will cache User A's private profile and serve it to User B! Always use `Cache-Control: private, no-store` on user-specific endpoints.

---

## 7. Real-World Usage

- **API Read Scaling:** High-traffic FastAPI services (e-commerce product pages, leaderboards, user permissions) sit in front of Postgres with a Redis Cache-Aside layer + `s-maxage` CDN rules, cutting database CPU by 70–90%.
- **Rate Limiting & Session Stores:** Redis's atomic `INCR` + `EXPIRE` and `SET NX` primitives power both distributed rate limiters and singleflight locks.
- **CDN Offloading:** Static or semi-static JSON endpoints (`/api/v1/countries`, `/api/v1/catalog`) served with `Cache-Control: public, s-maxage=300` and `ETag` through Cloudflare/CloudFront absorb massive traffic spikes before a single packet reaches Uvicorn.

---

## 8. Quick Cheat Sheet

| Pattern / Tool | How It Works | Best For | Watch Out For |
| :--- | :--- | :--- | :--- |
| **Cache-Aside** | App reads Redis → miss → reads DB → writes Redis | General FastAPI reads | Stampedes, stale reads |
| **Read-Through** | Cache layer itself loads DB on miss | Abstracted data layers | Less control in Redis |
| **Write-Through** | App writes Cache + DB synchronously | Strong freshness needed | Slower writes |
| **Write-Behind** | App writes Cache; worker flushes DB later | Counters, analytics | Data loss on crash |
| **TTL + Jitter** | `base_ttl + random(-j, +j)` | Preventing mass expiry | Tuning TTL vs freshness |
| **Key Versioning** | `v1:user:42` → `v2:user:42` | Instant bulk invalidation | Old keys wait for LRU/TTL |
| **Singleflight (`SET NX`)** | Only 1 winner queries DB; losers wait | Hot keys under high QPS | Lock timeout / deadlock |
| **`cachetools.TTLCache`** | In-process RAM cache with TTL | Static/global config | 4 Uvicorn workers = 4 caches |
| **`Cache-Control` / `ETag`** | Browser & CDN edge caching | Public GETs, bandwidth | Never `public` for auth data |

---

## 9. Practice Exercises

1. **Add Jitter & Versioning:** Modify Example 1 to read `CACHE_VERSION` from a `pydantic-settings` `Settings` object and add a `/products/{id}` `DELETE` endpoint that invalidates the cache.
2. **Test Singleflight Concurrency:** Write an `asyncio.gather(*(get_with_singleflight(redis, "test:key") for _ in range(20)))` script and count how many times `expensive_catalog_query()` actually executes (it should be **1**, not 20!).
3. **Implement `ETag` 304:** Hit the `/catalog/featured` endpoint with `curl -i`, copy the `ETag` header, and send a second request with `-H 'If-None-Match: "<etag>"'` to verify FastAPI returns `304 Not Modified` with 0 body bytes.

---

## 10. Mastery Checkpoint

Before moving on, make sure you can answer:

- [ ] What is the difference between **Cache-Aside**, **Read-Through**, **Write-Through**, and **Write-Behind**?
- [ ] Why should you add **jitter** to Redis TTLs?
- [ ] What is a **cache stampede**, and how does **singleflight (`SET NX`)** stop it?
- [ ] Why does `@functools.cache` or `cachetools.TTLCache` break when you run Uvicorn with `--workers 4`?
- [ ] What do `Cache-Control: s-maxage=300`, `ETag`, and `Vary` tell a CDN like Cloudflare or CloudFront?

---

> **Next:** [Chapter 3: Background Jobs with Celery and Friends →](./ch03-background-jobs-with-celery-and-friends.md)
