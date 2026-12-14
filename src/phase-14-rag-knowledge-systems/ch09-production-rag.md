# Chapter 9: Production RAG

> **Navigation:** [← Chapter 8: RAG Evaluation](./ch08-rag-evaluation.md) | [Phase 14 Home](./README.md) | [Capstone Project →](./capstone-project.md)

---

## 1. Introduction

A RAG prototype that works on your laptop with 10 PDFs and a single user is only 20% of the job. In production, users upload 80-page PDFs during peak traffic, edit or delete documents and expect the AI to forget them immediately, belong to different companies (`tenant_id`) and permission groups (`allowed_roles`), and expect sub-second answers—even when an external embedding API or reranker hiccups.

If you parse PDFs inside a FastAPI request handler, your event loop stalls. If you filter permissions *after* vector search, you leak data or return zero results. If you cache query answers globally, User B can read User A's private HR policy.

In this chapter, you will learn how to engineer a **production-grade RAG backend** with FastAPI, Arq/Celery ingestion workers, `content_hash` incremental indexing, zero-downtime `embedding_version` blue/green re-indexing, cascading deletes, SQL `WHERE` pre-filtered multi-tenant ACLs (Access Control Lists), tenant- and ACL-scoped caching, OpenTelemetry (*vendor-neutral standard for collecting traces, metrics, and logs*) monitoring, cost controls, and graceful failure handling.

---

## 2. Prerequisites

Before starting this chapter, you should be comfortable with:
- **Chapters 1–8 of Phase 14**: Chunking, `pgvector` indexing, hybrid retrieval, citations, and evaluation metrics.
- **SQLAlchemy 2.0 Async & PostgreSQL** (Phase 7): Declarative models, async sessions, and transactions.
- **Redis & Background Workers (Arq / Celery)** (Phase 8): Enqueuing jobs, worker processes, and TTL caches.
- **Auth & RBAC** (Phase 9): `tenant_id`, `user_id`, and `roles` / `group_ids` from JWT dependencies.

---

## 3. Simple Point-by-Point Explanations

### 1. Ingestion Workers (Arq / Celery)
- **Everyday Analogy:** At a busy coffee shop, the cashier (`FastAPI`) does not grind beans, steam milk, and bake croissants while making the next customer wait at the register. They hand a ticket to the kitchen (`Arq` / `Celery` worker) and immediately return a receipt (`202 Accepted` + `job_id`).
- **In Software Terms:** PDF parsing, OCR, chunking, and batch embedding calls are slow and CPU/network heavy. FastAPI validates the upload, saves the raw file to object storage (S3/MinIO), enqueues a background job in Redis, and returns immediately while **Arq** or **Celery** workers process the document asynchronously.

### 2. Incremental Indexing (`content_hash`)
- **Everyday Analogy:** When you edit one paragraph in a 50-page book, you don't reprint the entire library—you only replace the changed page.
- **In Software Terms:** Before calling the embedding API for a chunk, compute `content_hash = sha256(chunk_text)`. Compare the new chunk hashes against existing rows for that `document_id`:
  - **Unchanged hash:** Keep the existing vector—zero embedding API cost.
  - **New hash:** Embed and insert.
  - **Removed hash:** Delete the stale chunk.

### 3. Zero-Downtime Re-Indexing (Blue/Green & `embedding_version`)
- **Everyday Analogy:** Replacing a bridge while cars are still driving—you build the new lane beside the old one, verify it is solid, and flip the traffic sign in one instant.
- **In Software Terms:** When you upgrade your embedding model (e.g., `v1` 1536-dim to `v2` 1024-dim), you cannot mix `v1` and `v2` vectors in the same similarity search. Instead:
  - Keep an `embedding_version` column (or a blue/green table/index pair).
  - Queries continue reading `embedding_version = 1` while background workers backfill `embedding_version = 2`.
  - Once backfill reaches 100%, flip the active config flag to `2` with zero downtime, then drop `v1` rows later.

```mermaid
flowchart LR
    Upload["POST /documents"] --> API["FastAPI: Save to S3 and Enqueue Job"]
    API -->|"202 Accepted"| Client["Client Polls /jobs/id"]
    API --> Queue[("Redis Queue")]
    Queue --> Worker["Arq Ingestion Worker"]
    Worker --> Parse["Parse and Chunk Text"]
    Parse --> Hash["Compute SHA-256 content_hash"]
    Hash -->|"Unchanged Chunk"| Skip["Skip Embedding API"]
    Hash -->|"New or Changed Chunk"| Embed["Batch Embed and Upsert"]
    Embed --> DB[("PostgreSQL + pgvector")]
```

### 4. Document Updates & Cascading Deletion
- **Everyday Analogy:** Shredding a confidential contract means removing it from the filing cabinet, the photocopy tray, and the desk sticky notes—not just crossing out its title.
- **In Software Terms:**
  - **Updates:** Run an atomic transaction (replace chunks in a single `async with session.begin():` block, or soft-delete old chunks + insert new ones) so queries never see half-updated documents.
  - **Deletions:** A `DELETE /documents/{doc_id}` must cascade across **three** places: (1) PostgreSQL/`pgvector` chunks (`ON DELETE CASCADE`), (2) raw file in object storage (S3), and (3) any cached query results referencing that tenant/document.

### 5. Access Control (Document ACLs) & Pre-Filtering
- **Everyday Analogy:** A security guard checks your badge *before* letting you into the archive room—not after you have already grabbed five folders and are walking out the door.
- **In Software Terms:** Store ACL metadata on each document/chunk (`owner_id`, `allowed_roles`, `group_ids`) and enforce it in the SQL `WHERE` clause **before** `ORDER BY embedding <=> :query_vec LIMIT 5`.
  - **Never post-filter!** If you fetch top-5 globally and then drop 4 unauthorized chunks in Python, the user gets only 1 result (or 0)—and worse, if you forget a filter branch, you leak private data.

### 6. Tenant Isolation (`tenant_id` Partitioning & RLS)
- **Everyday Analogy:** Separate locked apartment units in one building rather than shared dorm shelves with sticky-note names.
- **In Software Terms:** Every table carries `tenant_id` indexed as the leading column of composite B-tree/partial indexes (or PostgreSQL **Row-Level Security (RLS)** policies + list partitioning by `tenant_id` at large scale). Even if application code has a bug, RLS prevents Tenant A from ever reading Tenant B's chunks.

```mermaid
flowchart TD
    Req["POST /ask with JWT: tenant_id, user_id, roles"] --> Cache{"Scoped Query Cache Hit?"}
    Cache -->|"Yes"| Return["Return Cached Answer"]
    Cache -->|"No"| Embed["Embed Query or Hit Embedding Cache"]
    Embed --> SQL["PostgreSQL + pgvector: WHERE tenant_id AND embedding_version AND ACL"]
    SQL -->|"Timeout or Error"| Fallback["Graceful Fallback: Keyword Search or Safe Message"]
    SQL -->|"Top-K Chunks"| Rerank["Optional Reranker with Timeout"]
    Rerank --> LLM["LLM Generation with Citations"]
    LLM --> Store["Store in Tenant+ACL Scoped Cache"]
    Store --> Return
```

### 7. Caching (Embedding Cache + Scoped Query Cache)
- **Everyday Analogy:** Keeping a calculator's last answer on scratch paper—useful for math, **dangerous** if you hand someone else's bank balance to the next customer.
- **In Software Terms:** Use two distinct caches:
  1. **Embedding Cache:** Keyed by `sha256(f"{model}:{text}")`. Safe to share across users/tenants because an embedding vector for `"What is the refund policy?"` is deterministic.
  2. **Query/Semantic Result Cache:** **MUST** be keyed by `(tenant_id, acl_scope_hash, embedding_version, normalized_query)`. Never share cached RAG answers across different tenants or permission sets.

### 8. Monitoring & Observability
- **Everyday Analogy:** A car dashboard—speedometer, engine temperature, and fuel gauge—so you notice overheating before the engine seizes.
- **In Software Terms:** Emit **OpenTelemetry** spans and structured metrics for every stage:
  - **Retrieval latency (`p50`, `p95`, `p99` — *median, 95th-percentile, and 99th-percentile response times*)** and **reranker latency**.
  - **Empty-retrieval rate:** Percentage of queries returning `0` chunks above similarity threshold (signals ingestion gaps or broken ACL filters).
  - **Citation failure rate:** Percentage of LLM answers failing Chapter 8's `check_citations()` check.

### 9. Cost Management
- **Everyday Analogy:** Turning off lights in empty rooms and buying bulk ingredients instead of single-serve packets.
- **In Software Terms:** Control RAG spend with four levers:
  1. **Deduplication:** `content_hash` skips re-embedding identical chunks.
  2. **Matryoshka Dimensions:** Use models that support truncated dimensions (e.g., 512 or 1024 instead of 3072) to cut vector memory and index scan cost by 3–6x with minimal recall loss.
  3. **Prompt Caching:** Keep the static system instructions + shared domain prefix at the top of the prompt so LLM providers cache those input tokens.
  4. **Cheaper Filter/Rerank Funnel:** Retrieve top-30 with fast vector/BM25 search, then rerank only top-10 with a cross-encoder or small model before calling the expensive generator.

### 10. Failure Handling (DLQs, Partial Status, Graceful Fallbacks)
- **Everyday Analogy:** If the elevator breaks, you take the stairs—you don't lock everyone in the lobby.
- **In Software Terms:**
  - **Dead-Letter Queues (DLQ):** If a corrupted PDF fails 3 retries in Arq/Celery, move it to a DLQ and mark the document `status = "failed"` with `error_message` instead of crashing the worker loop.
  - **Partial Ingestion Status:** Track `total_chunks` and `indexed_chunks` (`pending` → `processing` → `ready` / `partial` / `failed`).
  - **Graceful Fallbacks:** Wrap vector DB and reranker calls in strict timeouts (`asyncio.wait_for`). If the reranker times out, fall back to the raw vector/hybrid order; if the vector DB times out, return a polite `"search temporarily unavailable"` response instead of a `500` crash.

---

## 4. How It Works Under the Hood

### Why `pgvector` Pre-Filtering Needs Care
With an HNSW index on `embedding`, PostgreSQL traverses the vector graph and checks your `WHERE` conditions (`tenant_id = ... AND allowed_roles && ...`). If a tenant owns only 0.5% of the table, standard HNSW can discard too many candidates before finding `k` matches unless:
- You create **partial/partitioned indexes** per large tenant or use `pgvector` 0.8+ **iterative index scans** (`SET LOCAL hnsw.iterative_scan = strict_order;`).
- You also keep a B-tree index on `(tenant_id, embedding_version)` so PostgreSQL can switch plans cleanly for small tenants.

> **Deep Dive (Optional / Skim for Now):**
> **PostgreSQL Row-Level Security (RLS) for Defense-in-Depth**
>
> You can enable RLS on `document_chunks` with:
> `ALTER TABLE document_chunks ENABLE ROW LEVEL SECURITY;`
> `CREATE POLICY tenant_isolation ON document_chunks USING (tenant_id = current_setting('app.current_tenant')::text);`
> Inside each FastAPI DB dependency, execute `await session.execute(text("SET LOCAL app.current_tenant = :t"), {"t": tenant_id})`. Even if a developer forgets `.where(Chunk.tenant_id == tenant_id)` in a future endpoint, PostgreSQL enforces isolation at the storage layer.

---

## 5. Step-by-Step Code Examples

### Example 1: FastAPI Upload Endpoint + Arq Incremental Ingestion Worker (`content_hash`)

This example shows the FastAPI upload route enqueuing an Arq job, and the Arq worker computing `content_hash` so only new or modified chunks are sent to the embedding API.

```python
import hashlib
from dataclasses import dataclass
from typing import Protocol
from uuid import uuid4

from fastapi import FastAPI, HTTPException, status
from pydantic import BaseModel


class QueueBackend(Protocol):
    async def enqueue_job(self, function_name: str, **kwargs: object) -> str: ...


class UploadRequest(BaseModel):
    tenant_id: str
    owner_id: str
    allowed_roles: list[str]
    title: str
    raw_text: str


class UploadResponse(BaseModel):
    document_id: str
    job_id: str
    status: str


app = FastAPI(title="Production RAG Ingestion API")


# In production, inject an ArqRedis pool via FastAPI lifespan/Depends
class InMemoryArqMock:
    async def enqueue_job(self, function_name: str, **kwargs: object) -> str:
        return f"job_{uuid4().hex[:10]}"


arq_pool: QueueBackend = InMemoryArqMock()


@app.post(
    "/documents",
    response_model=UploadResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def upload_document(payload: UploadRequest) -> UploadResponse:
    """Validate upload, persist metadata, and offload chunking/embedding to Arq."""
    if not payload.raw_text.strip():
        raise HTTPException(status_code=400, detail="Document text cannot be empty.")

    doc_id = f"doc_{uuid4().hex[:12]}"
    job_id = await arq_pool.enqueue_job(
        "ingest_document_task",
        document_id=doc_id,
        tenant_id=payload.tenant_id,
        owner_id=payload.owner_id,
        allowed_roles=payload.allowed_roles,
        raw_text=payload.raw_text,
        embedding_version=2,
    )
    return UploadResponse(document_id=doc_id, job_id=job_id, status="queued")


def compute_content_hash(text: str) -> str:
    """Deterministic SHA-256 hash used for incremental chunk indexing."""
    normalized = " ".join(text.split())
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


@dataclass
class ChunkPlan:
    to_insert: list[tuple[int, str, str]]  # (chunk_index, text, content_hash)
    to_delete_hashes: set[str]
    unchanged_count: int


def plan_incremental_update(
    new_chunks: list[str],
    existing_hashes: set[str],
) -> ChunkPlan:
    """Diff new chunk hashes against existing DB hashes to skip unchanged embeddings."""
    hashed_chunks = [
        (idx, text, compute_content_hash(text))
        for idx, text in enumerate(new_chunks)
    ]
    new_hash_set = {h for _, _, h in hashed_chunks}

    to_insert = [
        (idx, text, h)
        for idx, text, h in hashed_chunks
        if h not in existing_hashes
    ]
    to_delete_hashes = existing_hashes - new_hash_set
    unchanged_count = len(hashed_chunks) - len(to_insert)

    return ChunkPlan(
        to_insert=to_insert,
        to_delete_hashes=to_delete_hashes,
        unchanged_count=unchanged_count,
    )
```

### Example 2: SQLAlchemy 2.0 `pgvector` Tenant/ACL Pre-Filtered Query & `embedding_version` Switch

This example defines the SQLAlchemy 2.0 `DocumentChunk` model with `tenant_id`, `owner_id`, `allowed_roles`, `content_hash`, and `embedding_version`, and builds a pre-filtered cosine-distance query.

```python
from sqlalchemy import Index, Integer, String, Text, select, text
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column
from pgvector.sqlalchemy import Vector


class Base(DeclarativeBase):
    pass


class DocumentChunk(Base):
    """Multi-tenant, ACL-aware, versioned vector chunk table."""

    __tablename__ = "document_chunks"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    document_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    tenant_id: Mapped[str] = mapped_column(String(64), nullable=False)
    owner_id: Mapped[str] = mapped_column(String(64), nullable=False)
    allowed_roles: Mapped[list[str]] = mapped_column(ARRAY(String), nullable=False)
    content_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    embedding_version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    chunk_text: Mapped[str] = mapped_column(Text, nullable=False)
    # Fixed Vector(1024) handles same-dimension upgrades via embedding_version.
    # For dimension-changing upgrades, use a blue/green table or an unparameterized
    # Vector() column with partial HNSW indexes (WHERE embedding_version = 2) cast
    # to (embedding::vector(1024)).
    embedding: Mapped[list[float]] = mapped_column(Vector(1024), nullable=False)

    __table_args__ = (
        Index("ix_chunks_tenant_version", "tenant_id", "embedding_version"),
        # HNSW index for fast approximate cosine similarity (see Chapter 4)
        Index(
            "ix_chunks_embedding_hnsw",
            "embedding",
            postgresql_using="hnsw",
            postgresql_with={"m": 16, "ef_construction": 64},
            postgresql_ops={"embedding": "vector_cosine_ops"},
        ),
    )


async def search_authorized_chunks(
    session: AsyncSession,
    *,
    tenant_id: str,
    user_id: str,
    user_roles: list[str],
    query_embedding: list[float],
    active_embedding_version: int,
    top_k: int = 5,
) -> list[DocumentChunk]:
    """Pre-filter by tenant_id, embedding_version, and ACL BEFORE vector similarity."""
    # Prevent sparse-tenant pre-filtering from returning fewer than top_k results
    await session.execute(text("SET LOCAL hnsw.iterative_scan = strict_order"))

    acl_filter = (
        (DocumentChunk.owner_id == user_id)
        # PostgreSQL && operator: true if allowed_roles and user_roles share at least one role
        | (DocumentChunk.allowed_roles.overlap(user_roles))
    )

    stmt = (
        select(DocumentChunk)
        .where(
            DocumentChunk.tenant_id == tenant_id,
            DocumentChunk.embedding_version == active_embedding_version,
            acl_filter,
        )
        .order_by(DocumentChunk.embedding.cosine_distance(query_embedding))
        .limit(top_k)
    )
    result = await session.execute(stmt)
    return list(result.scalars().all())
```

### Example 3: Scoped Cache Key & Graceful Timeout Fallback

```python
import asyncio
import hashlib
import json


def make_embedding_cache_key(model_name: str, text: str) -> str:
    """Global embedding cache key (safe across tenants because embeddings are deterministic)."""
    digest = hashlib.sha256(f"{model_name}:{text}".encode("utf-8")).hexdigest()
    return f"emb:{digest}"


def make_query_cache_key(
    *,
    tenant_id: str,
    user_roles: list[str],
    embedding_version: int,
    query: str,
) -> str:
    """Scoped query-result cache key: NEVER omit tenant_id or ACL roles."""
    acl_sig = ",".join(sorted(set(user_roles)))
    raw = json.dumps(
        {
            "tenant_id": tenant_id,
            "acl": acl_sig,
            "emb_v": embedding_version,
            "q": " ".join(query.lower().split()),
        },
        sort_keys=True,
    )
    digest = hashlib.sha256(raw.encode("utf-8")).hexdigest()
    return f"rag_ans:{tenant_id}:{digest}"


async def retrieve_with_fallback(
    # Unawaited coroutine (e.g. search_authorized_chunks(...)) so wait_for can enforce a timeout
    vector_coro,
    keyword_fallback_coro,
    timeout_seconds: float = 1.5,
) -> tuple[list[str], str]:
    """Gracefully degrade to keyword search if vector DB times out."""
    try:
        chunks = await asyncio.wait_for(vector_coro, timeout=timeout_seconds)
        return chunks, "vector"
    except (asyncio.TimeoutError, ConnectionError):
        fallback_chunks = await keyword_fallback_coro
        return fallback_chunks, "keyword_fallback"
```

---

## 6. Common Beginner Mistakes

1. **Post-Filtering ACLs in Python:** Running `LIMIT 5` globally and then filtering `if chunk.tenant_id == user.tenant_id`. You either leak unauthorized data or return empty results when the top 5 belong to other tenants. Always pre-filter in SQL `WHERE`.
2. **Global Query Caching Across Tenants:** Keying Redis by `hash(query)` alone. If Tenant A asks *"What is our acquisition price?"* and Tenant B asks the same question, Tenant B receives Tenant A's confidential answer.
3. **Running PDF Parsing Inside `async def upload()`:** Blocking the FastAPI event loop with `pypdf` or OCR freezes every other endpoint. Always offload ingestion to Arq/Celery.
4. **Mixing Embedding Versions in One Search:** Upgrading from `model-v1` to `model-v2` in place without an `embedding_version` filter corrupts cosine similarity until every single document finishes re-embedding.
5. **Forgetting Cache Invalidation on Delete:** Deleting a document from PostgreSQL while leaving its answers cached in Redis for 24 hours.

---

## 7. Real-World Usage in FastAPI Backends

A complete production RAG backend ties these pieces together via FastAPI dependencies and lifespan hooks:
- **Lifespan:** Initializes the `AsyncEngine`, Redis/Arq pool, and OpenTelemetry tracer once at startup.
- **Auth Dependency (`get_current_principal`):** Extracts `(tenant_id, user_id, roles)` from the JWT on every `/documents` and `/ask` call.
- **Config / Feature Flag (`ACTIVE_EMBEDDING_VERSION`):** Read from environment/Redis so blue/green re-index cutovers happen without redeploying code.
- **Background Worker (`arq worker.WorkerSettings`):** Runs in a separate container, processes `ingest_document_task`, records `indexed_chunks` progress, and routes repeated failures to a DLQ.

---

## 8. Quick Cheat Sheet

| Concern | Production Pattern | Key Implementation Detail |
| :--- | :--- | :--- |
| **Responsive API** | Offload to Arq / Celery | `POST /documents` returns `202` + `job_id` |
| **Incremental Indexing** | Chunk `content_hash` (SHA-256) | Skip embedding API for unchanged chunks |
| **Model Upgrades** | Blue/Green or `embedding_version` | Backfill `v2` in background, flip query flag |
| **Updates & Deletes** | Atomic replace + cascading delete | DB (`ON DELETE CASCADE`) + S3 + Redis invalidation |
| **Multi-Tenant ACLs** | SQL `WHERE` pre-filter (+ RLS) | Filter `tenant_id` + `owner_id`/`allowed_roles` *before* `LIMIT` |
| **Caching** | Two-tier cache | Embedding cache (`text+model`), Query cache (`tenant+ACL+query`) |
| **Observability** | OpenTelemetry + RAG metrics | Track `p95` latency, empty-retrieval rate, citation failure rate |
| **Resilience** | Timeouts + DLQ + fallbacks | `asyncio.wait_for` -> keyword fallback; failed jobs -> DLQ |

---

## 9. Practice Exercises

1. **Add `embedding_version` Backfill Job:** Write an Arq task function `backfill_embedding_version(doc_id: str, target_version: int)` that reads existing chunks for `doc_id`, computes new embeddings for `target_version`, and inserts them without touching `v1` rows.
2. **Cascading Delete Endpoint:** Write a `DELETE /documents/{document_id}` FastAPI route that (a) verifies `tenant_id` and `owner_id`, (b) deletes DB chunks inside an `async with session.begin():` transaction, (c) deletes the S3 object, and (d) invalidates the tenant's Redis query cache prefix.
3. **OpenTelemetry Span Wrapper:** Wrap `search_authorized_chunks` with an OpenTelemetry span recording `rag.tenant_id`, `rag.retrieval_count`, and `rag.empty_retrieval` (`True` when `len(chunks) == 0`).

---

## 10. Mastery Checkpoint

Before moving on to the Capstone Project, make sure you can answer **yes** to all of these:
- [ ] Why must PDF parsing and batch embeddings run in Arq/Celery workers instead of inside FastAPI request handlers?
- [ ] How does `content_hash` prevent wasted embedding API calls during document updates?
- [ ] Why is SQL `WHERE` pre-filtering mandatory for `tenant_id` and `allowed_roles`, and what goes wrong with post-filtering?
- [ ] What must be included in a RAG query-result cache key to prevent cross-tenant or cross-role data leaks?
- [ ] How do `embedding_version` and `asyncio.wait_for` fallbacks keep production RAG available during upgrades and partial outages?
