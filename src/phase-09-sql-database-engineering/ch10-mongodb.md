# Chapter 10: MongoDB (with FastAPI)

> **Navigation:** [← Chapter 9: Python and PostgreSQL](./ch09-python-and-postgresql.md) | [Phase 9 Home](./README.md) | [Chapter 11: Redis Fundamentals →](./ch11-redis-fundamentals.md)

---

## 1. Introduction

Relational databases like PostgreSQL organize data into strict tables and rows linked by foreign keys. That works brilliantly for structured, interconnected business data—but what if you are storing product catalogs where a laptop has RAM/CPU fields, a t-shirt has size/color fields, and a book has ISBN/page-count fields? Or IoT sensor payloads and user activity feeds where the shape of the data evolves rapidly?

**MongoDB** is the world's most popular **document database**. Instead of splitting one entity across five normalized tables and joining them back together on every read, MongoDB stores an entire entity as a self-contained JSON-like document.

In this chapter, you will learn:
- **The Document Model & BSON:** why MongoDB uses Binary JSON under the hood (`ObjectId`, `Date`, `Decimal128`).
- **Collections, documents, CRUD, and query operators** (`$eq`, `$gt`, `$in`, `$and`, `$or`, `$set`, `$inc`, `$push`).
- **Indexes:** single-field, compound (ESR rule), text, and **TTL** indexes for auto-expiring data.
- **Aggregation pipeline:** `$match`, `$group`, `$sort`, `$lookup`, and `$project`.
- **Schema design (Embedding vs. Referencing):** the **16 MB document limit** and the **unbounded array trap**.
- **Transactions, Replica Sets, and Sharding:** multi-document ACID transactions, failover, and horizontal scaling.
- **Atlas Search & Vector Search** awareness for full-text and AI/RAG embeddings.
- **PyMongo (`MongoClient` & native `AsyncMongoClient`):** noting that **Motor is legacy/deprecated**.
- **ODMs & Pydantic integration:** Beanie (async) and MongoEngine (sync).
- **MongoDB vs. PostgreSQL:** how to choose the right tool for your backend.
- **Using MongoDB with FastAPI:** `lifespan` initializing `AsyncMongoClient` / Beanie `init_beanie` and `Depends(get_db)`.

---

## 2. Prerequisites

Before starting this chapter, you should understand:
- Relational modeling and normalization vs. denormalization ([Chapter 5](./ch05-database-design.md)).
- Indexing basics like B-trees ([Chapter 7](./ch07-indexing-and-query-execution.md)) and ACID transactions ([Chapter 8](./ch08-transactions-and-concurrency.md)).
- Python `async`/`await`, Pydantic `BaseModel`, and FastAPI `lifespan` + `Depends`.

---

## 3. Simple Point-by-Point Explanations

### 3.1 The Document Model

**Analogy:** A relational database is like a **filing cabinet with strict spreadsheets**—one sheet for Customers, one for Orders, one for Order Items, and you staple them together with IDs whenever you read. A document database is like a **folder per customer**: everything about that customer's order (items, shipping address, timestamps) lives inside one self-contained sheet of paper.

- **Database -> Collection -> Document** maps roughly to PostgreSQL's **Database -> Table -> Row**.
- Documents are **schema-flexible**: two documents in the same `products` collection can have different fields without running `ALTER TABLE`. (In production, you still enforce structure in Python with Pydantic or MongoDB JSON Schema validation!)

### 3.2 BSON (Binary JSON)

You write queries in JSON/Python `dict`s, but MongoDB stores and transmits **BSON (Binary JSON)**. Why not plain text JSON?
1. **Richer data types:** Plain JSON only has strings, numbers, booleans, arrays, objects, and `null`. BSON adds native **`ObjectId`**, **`Date` (UTC datetime)**, **`int32` / `int64`**, **`Decimal128`** (exact money math), and **`BinData`** (raw bytes).
2. **Faster traversal:** BSON prefixes every sub-document and field with its byte length, so MongoDB can jump straight to the 5th field without parsing the first 4 fields character-by-character.

### 3.3 Collections, Documents, and `_id`

Every document in a collection **must** have a unique `_id` field (created automatically if you omit it). By default, `_id` is a 12-byte **`ObjectId`** containing:
- **4 bytes:** Unix timestamp (seconds)—so `_id`s are roughly sorted by creation time!
- **5 bytes:** Random value unique to the machine/process.
- **3 bytes:** Incrementing counter.

Because clients/drivers generate `ObjectId`s locally without asking a central sequence, MongoDB scales horizontally across servers easily.

### 3.4 CRUD Operations

In PyMongo, every collection exposes clean CRUD methods:
- **`insert_one(doc)` / `insert_many(docs)`:** Creates one or more documents and returns `inserted_id` / `inserted_ids`.
- **`find_one(filter)` / `find(filter)`:** `find_one` returns a single `dict` or `None`; `find` returns a lazy **cursor** that streams matching documents in batches.
- **`update_one(filter, update)` / `update_many(...)`:** Modifies matching documents using atomic update operators like `$set` (never pass a raw dict without `$set`, or you will overwrite/fail!).
- **`delete_one(filter)` / `delete_many(filter)`:** Deletes matching documents.

### 3.5 Query and Update Operators

MongoDB operators always start with `$`:

| Category | Operator | Meaning | Example |
| :--- | :--- | :--- | :--- |
| **Comparison** | `$eq`, `$gt`, `$lt`, `$in` | Equal, greater than, less than, in list | `{"age": {"$gt": 18}, "role": {"$in": ["admin", "editor"]}}` |
| **Logical** | `$and`, `$or` | Combine conditions (fields in a dict are implicitly `$and`) | `{"$or": [{"status": "urgent"}, {"priority": {"$gt": 3}}]}` |
| **Update** | `$set` | Set/replace specific fields without touching others | `{"$set": {"is_done": True}}` |
| **Update** | `$inc` | Atomically increment/decrement a number | `{"$inc": {"views": 1}}` |
| **Update** | `$push` / `$pull` | Append to or remove from an array field | `{"$push": {"tags": "python"}}` |

### 3.6 Indexes (Single, Compound, Text, TTL)

Just like PostgreSQL, MongoDB uses **B-tree indexes**; without an index, MongoDB performs a slow **Collection Scan (`COLLSCAN`)**.
- **Single-field index:** `await col.create_index("email", unique=True)`
- **Compound index (ESR Rule):** Order fields as **E**quality -> **S**ort -> **R**ange (e.g., `[("owner_id", 1), ("created_at", -1), ("priority", 1)]`).
  Putting **Sort** before **Range** lets MongoDB read matching documents already in sorted order from the index; if **Range** comes first, the range splits the sort order and forces an expensive in-memory sort.
  *Bad (E -> R -> S):* `[("owner_id", 1), ("priority", 1), ("created_at", -1)]` for `find({"owner_id": "u1", "priority": {"$gt": 2}}).sort("created_at", -1)` -> triggers in-memory `SORT`. *Good (E -> S -> R):* `[("owner_id", 1), ("created_at", -1), ("priority", 1)]` -> index-backed sort!
- **Text index:** Tokenizes words for keyword search (`[("title", "text"), ("body", "text")]`).
- **TTL (Time-To-Live) index:** Automatically deletes documents after a set number of seconds! Perfect for **sessions, OTP codes, password-reset tokens, and temporary logs**:
  `await col.create_index("expires_at", expireAfterSeconds=0)` (deletes when `expires_at` passes).

### 3.7 Aggregation Pipeline

**Analogy:** A factory assembly line. Raw documents enter Stage 1 (filter), move on a conveyor belt to Stage 2 (group and sum), and exit Stage 3 (sort and reshape).

The **Aggregation Pipeline** (`col.aggregate([...])`) processes documents through an ordered list of stages:
- **`$match`:** Filters documents early (put this **first** so it uses indexes!).
- **`$group`:** Groups by a key (like SQL `GROUP BY`) and computes `$sum`, `$avg`, `$count`.
- **`$sort`:** Orders results (`1` ascending, `-1` descending).
- **`$lookup`:** Performs a `LEFT OUTER JOIN` to another collection.
- **`$project`:** Selects, renames, or computes output fields.

### 3.8 Schema Design: Embedding vs. Referencing

The #1 design question in MongoDB is: **Should I embed related data inside the same document, or store it in a separate collection and reference its `_id`?**

```mermaid
flowchart LR
    subgraph Embed["Embedding (1:Few, Read Together)"]
        E1["Order Doc: _id, total, items: [item1, item2]"]
    end
    subgraph Ref["Referencing (1:Many / Unbounded)"]
        R1["User Doc: _id=u1, name=Alice"]
        R2["Post Doc: _id=p1, author_id=u1"]
        R3["Post Doc: _id=p2, author_id=u1"]
        R1 --- R2
        R1 --- R3
    end
```

- **Embed** when data is **1-to-1** or **1-to-few** and always read together (e.g., an Order and its 3 line items, or a User's shipping addresses). One disk read fetches everything!
- **Reference** when data is **1-to-many (unbounded)** or **many-to-many** (e.g., a celebrity User with 10 million Followers, or a Product with 50,000 Reviews).

> **Deep Dive (Optional / Skim for Now):** **Two Hard Traps to Avoid!**
> 1. **16 MB Document Limit:** Every MongoDB document is capped at **16 MB**.
> 2. **The Unbounded Array Trap:** If you embed comments or log events into an array inside a `Post` document, the array grows forever, triggers expensive document relocations on disk, and eventually crashes when it hits 16 MB. Always reference (or bucket) unbounded children!

### 3.9 Replica Sets & Multi-Document ACID Transactions

A standalone MongoDB server is a single point of failure. In production, MongoDB runs as a **Replica Set** (usually 3 nodes):
- **Primary:** Receives all writes and records them in the **oplog** (operations log).
- **Secondaries (2+):** Continuously replicate the oplog from the Primary.
- **Automatic Failover:** If the Primary crashes, the Secondaries hold an election and promote a new Primary in seconds.

```mermaid
flowchart LR
    App["FastAPI App (AsyncMongoClient)"] -->|"Writes & Reads"| P["Primary Node (Writes + Oplog)"]
    P -->|"Replicates Oplog"| S1["Secondary Node 1"]
    P -->|"Replicates Oplog"| S2["Secondary Node 2"]
```

**Transactions:** Single-document writes in MongoDB have always been atomic. Since MongoDB 4.0, **multi-document ACID transactions** (`await client.start_session()` -> `async with await session.start_transaction():`) work across multiple documents and collections—**but they require a Replica Set** (even in local dev, run a 1-node replica set if you need transactions!).

### 3.10 Sharding Introduction

When a single Replica Set's disk, RAM, or write throughput hits its limit, MongoDB scales horizontally via **Sharding**:
- Data is split across multiple independent Replica Sets (**Shards**) based on a **Shard Key** (e.g., `tenant_id` or hashed `user_id`).
- Your app connects to **`mongos` (Query Routers)**, which consult **Config Servers** to route queries to the right shard(s).
- **Choosing a bad shard key** (like a monotonically increasing—always-increasing, like timestamps—`created_at` field) sends 100% of new writes to a single "hot" shard!

### 3.11 Atlas Search & Vector Search Awareness

On MongoDB Atlas (managed cloud), you get two built-in search engines without running Elasticsearch or Pinecone separately:
- **Atlas Search (`$search`):** Apache Lucene-powered full-text search with fuzzy matching, autocomplete, and relevance scoring.
- **Atlas Vector Search (`$vectorSearch`):** Stores AI embedding vectors right inside your documents for **RAG (Retrieval-Augmented Generation)** and semantic similarity search.

### 3.12 PyMongo: Sync (`MongoClient`) & Native Async (`AsyncMongoClient`)

> **Important Update:** For years, Python developers used `motor` for async MongoDB. **Motor is now legacy/deprecated!** PyMongo 4.9+ includes **native async support** via **`AsyncMongoClient`** directly inside the official `pymongo` package (`pip install pymongo`).

- **Sync:** `from pymongo import MongoClient` -> `client = MongoClient(uri)`
- **Async (FastAPI):** `from pymongo import AsyncMongoClient` -> `client = AsyncMongoClient(uri)` (manages an async connection pool automatically!).

### 3.13 ODMs and Pydantic Integration (Beanie & MongoEngine)

- **Beanie (Recommended for FastAPI):** Async ODM built directly on **Pydantic v2** and PyMongo. Your document class *is* a Pydantic model (`class Task(Document): title: str`), giving you validation, IDE autocomplete, and clean async queries (`await Task.find(Task.is_done == False).to_list()`).
- **MongoEngine:** Older synchronous ODM inspired by Django ORM; avoid in new async FastAPI services.

### 3.14 Choosing MongoDB vs. PostgreSQL

| Criteria | Choose **PostgreSQL** | Choose **MongoDB** |
| :--- | :--- | :--- |
| **Data Structure** | Relational, strict schema, many joins (banking, ERP, orders, auth) | Polymorphic/evolving shapes, self-contained trees (catalogs, CMS, IoT) |
| **Transactions** | Default strength across many tables | Supported on replica sets, best when kept rare via embedding |
| **Flexible JSON** | Has `JSONB` + GIN indexes (great for occasional flexible fields!) | Native end-to-end document model + horizontal sharding |

**Rule of thumb:** Default to **PostgreSQL** for most business backends. Choose **MongoDB** when your domain is genuinely document-centric, polymorphic, or needs effortless horizontal sharding.

---

## 4. How It Works Under the Hood: FastAPI + MongoDB

Just like SQLAlchemy's `AsyncEngine`, **`AsyncMongoClient`** maintains an internal connection pool. You must:
1. Create **one** `AsyncMongoClient` (and optionally call `init_beanie(...)`) inside FastAPI's **`lifespan`** at startup, storing it on `app.state`.
2. Close it cleanly on shutdown with `await client.close()`.
3. Inject the `AsyncDatabase` via `Depends(get_db)` in your routes.

---

## 5. Step-by-Step Code Examples

### Example 1: Sync PyMongo CRUD, Operators & Aggregation

```python
from datetime import datetime, timedelta, timezone
from pymongo import MongoClient

client = MongoClient("mongodb://localhost:27017")
db = client["appdb"]
tasks = db["tasks"]

# 1. Create + TTL Index (auto-delete expired tokens)
db["tokens"].create_index("expires_at", expireAfterSeconds=0)
db["tokens"].insert_one({
    "user_id": "u1",
    "expires_at": datetime.now(timezone.utc) + timedelta(minutes=15),
})

# 2. CRUD & Operators ($set, $inc, $push, $in)
res = tasks.insert_one({"title": "Learn MongoDB", "priority": 2, "tags": ["db"], "done": False})
tasks.update_one(
    {"_id": res.inserted_id},
    {"$set": {"done": True}, "$inc": {"priority": 1}, "$push": {"tags": "python"}},
)

# 3. Aggregation Pipeline ($match -> $group -> $sort)
pipeline = [
    {"$match": {"done": True}},
    {"$group": {"_id": "$priority", "total": {"$sum": 1}}},
    {"$sort": {"_id": -1}},
]
summary = list(tasks.aggregate(pipeline))
client.close()
```

### Example 2: Complete Runnable FastAPI + Native `AsyncMongoClient` CRUD

> **FastAPI Preview:** You'll learn FastAPI in depth in Phase 10; for now, notice how `lifespan` opens **one** `AsyncMongoClient` connection pool on startup and closes it on shutdown, while `Depends(get_db)` injects the database handle into each route.

Save as `mongo_app.py` and run with `uvicorn mongo_app:app --reload`:

```python
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from typing import Annotated

from bson import ObjectId
from fastapi import APIRouter, Depends, FastAPI, HTTPException, Request, status
from pydantic import BaseModel, Field
from pymongo import AsyncMongoClient
from pymongo.asynchronous.database import AsyncDatabase

MONGO_URI = "mongodb://localhost:27017"


class TaskCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    tags: list[str] = Field(default_factory=list)
    is_done: bool = False


class TaskOut(TaskCreate):
    id: str


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    # Create ONE AsyncMongoClient pool at startup
    client = AsyncMongoClient(MONGO_URI, maxPoolSize=50)
    app.state.mongo_client = client
    app.state.mongo_db = client["appdb"]
    # Ensure indexes exist
    await app.state.mongo_db["tasks"].create_index("title")
    yield
    await client.close()


def get_db(request: Request) -> AsyncDatabase:
    return request.app.state.mongo_db


MongoDB = Annotated[AsyncDatabase, Depends(get_db)]
router = APIRouter(prefix="/tasks", tags=["tasks"])


def _serialize(doc: dict) -> TaskOut:
    return TaskOut(
        id=str(doc["_id"]),
        title=doc["title"],
        tags=doc.get("tags", []),
        is_done=doc.get("is_done", False),
    )


@router.post("", response_model=TaskOut, status_code=status.HTTP_201_CREATED)
async def create_task(payload: TaskCreate, db: MongoDB) -> TaskOut:
    doc = payload.model_dump()
    result = await db["tasks"].insert_one(doc)
    doc["_id"] = result.inserted_id
    return _serialize(doc)


@router.get("", response_model=list[TaskOut])
async def list_tasks(db: MongoDB, limit: int = 20) -> list[TaskOut]:
    cursor = db["tasks"].find().limit(limit)
    docs = await cursor.to_list(length=limit)
    return [_serialize(d) for d in docs]


@router.get("/{task_id}", response_model=TaskOut)
async def get_task(task_id: str, db: MongoDB) -> TaskOut:
    if not ObjectId.is_valid(task_id):
        raise HTTPException(status_code=400, detail="Invalid ObjectId")
    doc = await db["tasks"].find_one({"_id": ObjectId(task_id)})
    if doc is None:
        raise HTTPException(status_code=404, detail="Task not found")
    return _serialize(doc)


@router.delete("/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_task(task_id: str, db: MongoDB) -> None:
    if not ObjectId.is_valid(task_id):
        raise HTTPException(status_code=400, detail="Invalid ObjectId")
    res = await db["tasks"].delete_one({"_id": ObjectId(task_id)})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Task not found")


app = FastAPI(title="MongoDB FastAPI", lifespan=lifespan)
app.include_router(router)
```

### Example 3: FastAPI + Beanie ODM (`init_beanie` in `lifespan`)

```python
from contextlib import asynccontextmanager
from beanie import Document, init_beanie
from fastapi import FastAPI
from pydantic import BaseModel
from pymongo import AsyncMongoClient


class ProductCreate(BaseModel):
    name: str
    price_cents: int
    tags: list[str] = []


class Product(Document):
    name: str
    price_cents: int
    tags: list[str] = []

    class Settings:
        name = "products"


@asynccontextmanager
async def beanie_lifespan(app: FastAPI):
    client = AsyncMongoClient("mongodb://localhost:27017")
    await init_beanie(database=client["appdb"], document_models=[Product])
    yield
    await client.close()


beanie_app = FastAPI(lifespan=beanie_lifespan)


@beanie_app.post("/products")
async def create_product(payload: ProductCreate) -> Product:
    product = Product(**payload.model_dump())
    await product.insert()
    return product
```

---

## 6. Common Beginner Mistakes

1. **Using `motor` in new projects:** Motor is legacy/deprecated now that PyMongo ships native `AsyncMongoClient`.
2. **Creating `AsyncMongoClient()` inside a route or `get_db()`:** Always create one client in `lifespan` so connection pooling works.
3. **Unbounded embedded arrays:** Putting `comments: [...]` or `logs: [...]` inside a single document until it hits the **16 MB limit**.
4. **Updating without `$set`:** Passing `{"title": "New"}` instead of `{"$set": {"title": "New"}}` raises an error in `update_one`.
5. **Passing raw string IDs to `_id`:** `_id` is an `ObjectId(...)`, not a plain string—always validate with `ObjectId.is_valid(id_str)` and wrap with `ObjectId(id_str)`.

---

## 7. Real-World Usage

- **User/Event Profiles & CMS:** Storing polymorphic content blocks or third-party webhook payloads where schemas change weekly.
- **TTL-backed Ephemeral Stores:** Storing verification tokens or audit logs with `expireAfterSeconds` so MongoDB cleans them up automatically.
- **AI / RAG Backends:** Storing chunked text + vector embeddings side-by-side in Atlas Vector Search.

---

## 8. Quick Cheat Sheet

| Concept | Key Rule / Command |
| :--- | :--- |
| **Data Format** | BSON (`ObjectId`, `Date`, `Decimal128`); **16 MB max** per document |
| **Async Driver** | `from pymongo import AsyncMongoClient` (replaces legacy Motor) |
| **Operators** | Query: `$eq`, `$gt`, `$in`, `$and`, `$or` — Update: `$set`, `$inc`, `$push` |
| **Index Rule** | Compound indexes follow **ESR** (Equality -> Sort -> Range); **TTL** auto-deletes |
| **Aggregation** | `$match` (first!) -> `$group` -> `$sort` -> `$lookup` -> `$project` |
| **Schema Design** | Embed 1:few read together; Reference 1:many/unbounded |
| **FastAPI** | `lifespan` creates `AsyncMongoClient` / `init_beanie`; `Depends(get_db)` injects DB |

---

## 9. Practice Exercises

1. **TTL Index:** Create a `sessions` collection with a TTL index on `expires_at` (`expireAfterSeconds=0`) and insert a document that expires 30 seconds in the future.
2. **Aggregation Pipeline:** Write a pipeline on `tasks` that filters `is_done: True`, unwinds `tags` (`$unwind`), groups by tag to count how many done tasks each tag has, and sorts descending.
3. **Schema Refactor:** You have a `BlogPost` document with an embedded `comments` array. Explain why this fails at 100,000 comments and refactor it into a `posts` + `comments` referenced design.

---

## 10. Mastery Checkpoint

Before moving to Chapter 11, make sure you can answer:
- [ ] Why does MongoDB use BSON instead of plain JSON, and what is the maximum document size?
- [ ] When should you embed vs. reference, and what is the unbounded array trap?
- [ ] Why is `AsyncMongoClient` preferred over `motor` in modern Python/FastAPI?
- [ ] What does the **ESR rule** stand for when designing compound indexes?

---

> **Next:** [Chapter 11: Redis Fundamentals →](./ch11-redis-fundamentals.md)
