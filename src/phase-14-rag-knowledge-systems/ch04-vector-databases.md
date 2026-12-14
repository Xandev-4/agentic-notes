# Chapter 4: Vector Databases

> **Navigation:** [← Chapter 3: Document Ingestion](./ch03-document-ingestion.md) | [Phase 14 Home](./README.md) | [Chapter 5: Retrieval Engineering →](./ch05-retrieval-engineering.md)

---

## 1. Introduction

In Chapter 2, you learned how to turn text chunks into high-dimensional **embedding vectors** (lists of 384 to 3,072 floating-point numbers). In Chapter 3, you learned how to split messy PDFs, HTML pages, and Markdown files into clean, metadata-rich chunks.

Now you face a practical systems problem: **where do you store millions of these vectors, and how do you search them in 10 milliseconds instead of 10 seconds?**

If you store 1 million 1536-dimensional vectors in a plain Python list or an unindexed SQL table and compare a user's query vector against every single row, your FastAPI endpoint will stall. That is where **vector databases** and **vector indexes** come in.

In this chapter, you will learn how vector storage and similarity search work under the hood, why **Approximate Nearest Neighbor (ANN)** indexes like **HNSW** and **IVF** trade a tiny sliver of recall for massive speedups, why naive **post-filtering** silently breaks `top_k` results, and how to build a production-grade vector search layer in **PostgreSQL (`pgvector`) + SQLAlchemy 2.0 + FastAPI**—alongside when to reach for dedicated engines like **Qdrant**, **FAISS**, **Chroma**, **MongoDB Atlas Vector Search**, or managed cloud stores (**Pinecone**, **Weaviate**, **Milvus**).

---

## 2. Prerequisites

Before starting this chapter, you should be comfortable with:
- **Chapter 2 & Chapter 3:** Dense embeddings, cosine similarity, and chunked documents with metadata.
- **SQLAlchemy 2.0 Async:** `AsyncSession`, `Mapped`, `mapped_column`, and `select()` queries.
- **FastAPI:** Dependency injection (`Depends`) and Pydantic response models.

---

## 3. Simple Point-by-Point Explanations

### 1. Vector Storage
A **vector store** persists two things together for every chunk:
1. The **embedding vector** (e.g., `float32[1536]`, ~6 KB per chunk).
2. The **payload** (chunk text + structured metadata like `tenant_id`, `doc_id`, `source_type`, `created_at`).

**Everyday Analogy:** Think of a library where every book is stamped with GPS coordinates representing its topic. Storing the book's text *and* its topic coordinates on the same index card lets you find relevant books by location and then immediately read their title and author.

### 2. Similarity Search & Exact Search (`k`-Nearest Neighbors / `k`-NN / Flat Scan)
**Similarity search** takes a query vector `q` and finds the `k` stored vectors closest to `q` (using cosine distance, inner product, or L2/Euclidean distance).

**Exact search** (also called **flat scan** or **brute-force `k`-NN**, *finding the exact `k` nearest neighbors*) compares `q` against *every single vector* in the database.
- **Guarantee:** 100% recall—it always finds the true mathematical top-`k`.
- **Problem:** Latency grows linearly (`O(N * D)`, *time grows proportionally to number of vectors `N` times dimensions `D`*). Fine for 5,000 chunks; painfully slow for 5,000,000 chunks.

**Everyday Analogy:** Finding the closest coffee shop by measuring the exact straight-line distance from your house to *every single coffee shop in the country* before picking the top 5.

### 3. Approximate Nearest Neighbor (ANN) Search
**ANN** algorithms build a smart data structure (a **vector index**) ahead of time so that at query time, the engine inspects only a tiny fraction of vectors—often <1%—and still finds 95%–99% of the true top-`k` results.

**The Core Trade-off:** **Recall vs. Latency (and RAM).**
- **Recall@k:** What percentage of the true exact top-`k` did the index actually return?
- **Latency:** How many milliseconds did the search take?

### 4. HNSW (Hierarchical Navigable Small World)
**HNSW** is the most popular vector index in production (`pgvector`, Qdrant, Weaviate, Milvus, FAISS). It builds a multi-layer proximity graph, similar to a **skip list** (*a layered linked list with express lanes that skip over intermediate items*) combined with a road network:
- **Top layers:** Sparse "express highways" with long-range connections between distant vectors.
- **Bottom layer (Layer 0):** Dense "local streets" containing every vector and its closest neighbors.

**Everyday Analogy:** Flying from New York to a specific café in Tokyo. You don't walk street-by-street across the globe. You take an international flight (top layer) to Tokyo, a subway train (middle layer) to Shibuya, and walk two blocks (bottom layer) to the café.

### 5. IVF (Inverted File Index)
**IVF** partitions the vector space into `lists` clusters (**Voronoi cells**, *regions around each cluster center*) using **`k`-means clustering** (*grouping vectors into `k` nearest-center buckets*) during index build:
- At query time, it finds the `probes` nearest cluster centroids to your query vector, and scans *only* the vectors inside those cells.

**Everyday Analogy:** Grouping all books in a warehouse into 100 labeled aisles (`lists = 100`). When someone asks for a Python book, you don't check all 100 aisles—you walk straight to the 3 most relevant aisles (`probes = 3`) and scan only those shelves.

### 6. Metadata Filtering (Pre- vs. Post- vs. Iterative)
- **Everyday Analogy:** Imagine asking a bookstore clerk for the top 5 mystery novels *published by Acme Press*. **Post-filtering** is grabbing the top 5 bestsellers in the whole store and throwing away 4 that aren't from Acme (leaving you with 1 book). **Iterative filtering** is checking only Acme shelves as you browse until you have 5 full recommendations.

In real FastAPI apps, you rarely search *all* vectors—you filter by `tenant_id`, `department`, or `status == "published"`.
- **Post-filtering:** Run ANN top-`k` first, *then* apply `WHERE tenant_id = 'acme'`. **Danger:** If you ask for `top_k = 10` and only 1 of those 10 belongs to `'acme'`, you return 1 result instead of 10!
- **Pre-filtering:** Filter by `tenant_id = 'acme'` first, then search. Great if you have a small subset, *unless* the index wasn't built to traverse only filtered nodes (which can break graph connectivity in HNSW).
- **Iterative / In-index filtering:** Modern engines (`pgvector 0.8+` iterative scan, Qdrant's filterable HNSW) evaluate metadata filters *while* traversing the index, dynamically expanding the search until `k` valid matches are found.

---

## 4. How It Works Under the Hood

### Exact Scan vs. HNSW Multi-Layer Graph

```mermaid
flowchart LR
    subgraph Exact["Exact Flat Scan (O(N))"]
        Q1["Query Vector q"] --> C1["Compare to All N Vectors"]
        C1 --> S1["Sort N Distances"]
        S1 --> R1["Exact Top-k (100% Recall, High Latency)"]
    end

    subgraph HNSW["HNSW Multi-Layer Graph (O(log N))"]
        Q2["Query Vector q"] --> L2["Layer 2: Coarse Express Jumps"]
        L2 --> L1["Layer 1: Regional Neighborhood"]
        L1 --> L0["Layer 0: Fine Local Search (ef_search)"]
        L0 --> R2["Approximate Top-k (98% Recall, Low Latency)"]
    end
```

### Tuning HNSW and IVF Parameters

When creating or querying an index, three HNSW parameters control memory, build time, and accuracy:
- **`m`** (default `16` in `pgvector` / Qdrant): Maximum number of bidirectional links per node in each layer. Higher `m` improves recall on high-dimensional data at the cost of RAM and build time.
- **`ef_construction`** (default `64` in `pgvector`, `100–200` in Qdrant): Size of the dynamic candidate list during index construction. Higher `ef_construction` builds a cleaner graph (better recall) without hurting query speed, though indexing takes longer.
- **`ef_search`** (default `40` in `pgvector`): Size of the candidate list explored *at query time*. Higher `ef_search` = higher recall and slightly higher latency. You can tune `ef_search` per-query!

For **IVF** (`ivfflat` in `pgvector` or `IndexIVFFlat` in FAISS):
- **`lists`**: Number of Voronoi clusters (`sqrt(N)` is a common starting point for `N <= 1M`).
- **`probes`**: Number of clusters scanned at query time (`probes = 1` is fastest; `probes = 10` gives much higher recall).

> **Deep Dive (Optional / Skim for Now):**
> **Why `float32` Memory Math Matters for HNSW:**
> HNSW keeps the graph structure (and ideally the vectors) in RAM for fast random traversal.
> - 1,000,000 vectors × 1536 dimensions × 4 bytes (`float32`) ≈ **6.14 GB** just for raw vectors.
> - Add HNSW graph edges (`m = 16` links × 2 × 4 bytes ≈ 128 bytes/node across layers) + PostgreSQL row overhead → ~**8–10 GB RAM**.
> - To shrink RAM 4×–32×, engines use **Scalar Quantization (`int8` / `halfvec` `float16`)** or **Product Quantization (PQ)** / **Binary Quantization** (`bit` vectors in `pgvector`), often followed by rescoring the top candidates with full-precision vectors.

### Why Post-Filtering Breaks `top_k`

```mermaid
flowchart TD
    subgraph PostFilter["Post-Filtering (Broken Top-k)"]
        PF_Q["Query + Filter: tenant = 'acme'"] --> PF_ANN["HNSW Returns Global Top-5"]
        PF_ANN --> PF_RES["Matches: [other, other, acme, other, other]"]
        PF_RES --> PF_DROP["Apply Filter After Search"]
        PF_DROP --> PF_OUT["Result: Only 1 Chunk Returned! (Expected 5)"]
    end

    subgraph Iterative["In-Index / Iterative Filtering (Correct Top-k)"]
        IF_Q["Query + Filter: tenant = 'acme'"] --> IF_SCAN["Traverse Index Checking Filter at Each Hop"]
        IF_SCAN --> IF_EXP["Keep Expanding Until 5 'acme' Chunks Found"]
        IF_EXP --> IF_OUT["Result: Full 5 'acme' Chunks Returned"]
    end
```

Notice the failure mode: if `'acme'` owns only 5% of your database and a user asks for `top_k = 5`, naive post-filtering fetches 5 global neighbors and throws away ~95% of them—returning 0 or 1 result!

In `pgvector` (v0.8.0+), enabling iterative index scans lets PostgreSQL automatically continue scanning the HNSW/IVF graph until `LIMIT k` filtered rows are satisfied:
```sql
SET LOCAL hnsw.iterative_scan = strict_order;
```

---

## 5. Step-by-Step Code Examples

### Example 1: PostgreSQL `pgvector` + SQLAlchemy 2.0 Async Model & Pre-Filtered Query

This example defines a `DocumentChunk` table using `pgvector-python` (`pgvector.sqlalchemy.Vector`), creates an HNSW index using cosine distance (`vector_cosine_ops`), and runs an async similarity query with a `tenant_id` filter and `hnsw.iterative_scan`.

Install dependencies:
```bash
pip install sqlalchemy[asyncio] asyncpg pgvector fastapi uvicorn
```

```python
import uuid
from datetime import datetime
from typing import Any

from pgvector.sqlalchemy import Vector
from sqlalchemy import DateTime, Index, String, Text, func, select, text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


class DocumentChunk(Base):
    __tablename__ = "document_chunks"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    tenant_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    doc_id: Mapped[str] = mapped_column(String(128), nullable=False, index=True)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    # Named metadata_ in Python to avoid clashing with SQLAlchemy's Base.metadata attribute
    metadata_: Mapped[dict[str, Any]] = mapped_column(
        "metadata", JSONB, nullable=False, default=dict
    )
    # 1536 dimensions (e.g., OpenAI text-embedding-3-small)
    embedding: Mapped[list[float]] = mapped_column(Vector(1536), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    __table_args__ = (
        Index(
            "ix_document_chunks_embedding_hnsw",
            embedding,
            postgresql_using="hnsw",
            postgresql_with={"m": 16, "ef_construction": 64},
            postgresql_ops={"embedding": "vector_cosine_ops"},
        ),
    )


async def search_chunks_pgvector(
    session: AsyncSession,
    tenant_id: str,
    query_embedding: list[float],
    top_k: int = 5,
    ef_search: int = 64,
) -> list[tuple[DocumentChunk, float]]:
    """Run a tenant-isolated cosine similarity search using pgvector HNSW."""
    # SET LOCAL applies these settings only for the current database transaction
    await session.execute(text(f"SET LOCAL hnsw.ef_search = {int(ef_search)}"))
    await session.execute(text("SET LOCAL hnsw.iterative_scan = strict_order"))

    distance_expr = DocumentChunk.embedding.cosine_distance(query_embedding)
    similarity_expr = (1.0 - distance_expr).label("similarity")

    stmt = (
        select(DocumentChunk, similarity_expr)
        .where(DocumentChunk.tenant_id == tenant_id)
        .order_by(distance_expr)
        .limit(top_k)
    )

    result = await session.execute(stmt)
    return [(row[0], float(row[1])) for row in result.all()]


async def init_db(database_url: str) -> async_sessionmaker[AsyncSession]:
    """Create the pgvector extension and tables on startup."""
    engine = create_async_engine(database_url, echo=False)
    async with engine.begin() as conn:
        await conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
        await conn.run_sync(Base.metadata.create_all)
    return async_sessionmaker(engine, expire_on_commit=False)
```

> **Note on `cosine_distance`:** In `pgvector`, `cosine_distance` returns `1 - cosine_similarity` (range `0.0` for identical vectors to `2.0` for opposite vectors). Sorting `ORDER BY distance_expr` ascending puts the most similar chunks first, and `1.0 - distance_expr` converts it back to familiar cosine similarity (`-1.0` to `1.0`).

---

### Example 2: Comparing Qdrant (Filterable HNSW) and FAISS (In-Memory Index)

When you don't use PostgreSQL—or when you need a dedicated vector engine or local in-memory benchmark—here is how **Qdrant** and **FAISS** look side-by-side.

```python
from typing import Any


def search_with_qdrant(
    query_vector: list[float],
    tenant_id: str,
    top_k: int = 5,
) -> list[dict[str, Any]]:
    """Example Qdrant query using filterable HNSW payload filtering."""
    from qdrant_client import QdrantClient
    from qdrant_client.models import FieldCondition, Filter, MatchValue

    client = QdrantClient(url="http://localhost:6333")
    response = client.query_points(
        collection_name="document_chunks",
        query=query_vector,
        query_filter=Filter(
            must=[
                FieldCondition(
                    key="tenant_id",
                    match=MatchValue(value=tenant_id),
                )
            ]
        ),
        limit=top_k,
        with_payload=True,
    )
    return [
        {"id": point.id, "score": point.score, "payload": point.payload}
        for point in response.points
    ]


def demo_faiss_hnsw_vs_flat(dim: int = 128, num_vectors: int = 2000) -> dict[str, Any]:
    """Build and query both exact (IndexFlatIP) and ANN (IndexHNSWFlat) in FAISS."""
    import faiss
    import numpy as np

    rng = np.random.default_rng(42)
    vectors = rng.random((num_vectors, dim), dtype="float32")
    faiss.normalize_L2(vectors)  # Normalize so inner product == cosine similarity

    query = rng.random((1, dim), dtype="float32")
    faiss.normalize_L2(query)

    # 1. Exact brute-force Inner Product index (with normalized vectors, IP == cosine similarity)
    flat_index = faiss.IndexFlatIP(dim)
    flat_index.add(vectors)
    flat_scores, flat_ids = flat_index.search(query, k=5)

    # 2. HNSW approximate index (m=16)
    hnsw_index = faiss.IndexHNSWFlat(dim, 16, faiss.METRIC_INNER_PRODUCT)
    hnsw_index.hnsw.efConstruction = 64
    hnsw_index.hnsw.efSearch = 32
    hnsw_index.add(vectors)
    hnsw_scores, hnsw_ids = hnsw_index.search(query, k=5)

    exact_set = set(flat_ids[0].tolist())
    ann_set = set(hnsw_ids[0].tolist())
    recall_at_5 = len(exact_set & ann_set) / 5.0

    return {
        "exact_ids": flat_ids[0].tolist(),
        "hnsw_ids": hnsw_ids[0].tolist(),
        "recall_at_5": recall_at_5,
        "top_exact_score": float(flat_scores[0][0]),
        "top_hnsw_score": float(hnsw_scores[0][0]),
    }
```

---

### Vector Database Ecosystem & Decision Matrix

Before writing your production architecture, understand where each major tool fits:

| Engine | Architecture | Best For | Metadata Filtering |
| :--- | :--- | :--- | :--- |
| **PostgreSQL + `pgvector`** | Postgres extension (HNSW, IVFFlat, `halfvec`, `bit`) | FastAPI + Postgres teams (< 10M–50M vectors) wanting ACID (*Atomic, Consistent, Isolated, Durable*) transactions, joins, and zero new infra | SQL `WHERE` + `hnsw.iterative_scan` |
| **Qdrant** | Dedicated Rust vector DB (HNSW + payload indexes) | High-QPS (*Queries Per Second*), heavy metadata filtering, multi-tenancy, sparse+dense hybrid search | Filterable HNSW (payload-indexed) |
| **MongoDB Atlas Vector Search** | Managed Lucene (*Java full-text search engine library*)/HNSW sidecar on MongoDB collections | Teams already storing documents in MongoDB Atlas | Pre-filter via Atlas Search indexes |
| **Chroma** | Lightweight embedded/client-server Python DB | Local prototyping, notebooks, small single-node apps | `where` dict filter |
| **FAISS** | C++/Python library (not a database—no persistence/ACL [*Access Control Lists*]/WAL [*Write-Ahead Log for crash recovery*]) | Offline benchmarks, custom ML pipelines, static read-only indexes | None built-in (manual ID mapping) |
| **Pinecone** | Fully managed serverless cloud vector DB | Zero-ops scaling to billions of vectors | Built-in metadata pre-filtering |
| **Weaviate / Milvus** | Distributed dedicated vector DBs | Massive scale (100M–1B+ vectors), enterprise clusters | Built-in inverted/bitmask filtering |

**Rule of Thumb for FastAPI Teams:**
- **Start with PostgreSQL + `pgvector`** if you already run Postgres. You get ACID writes (insert chunk + metadata + vector in one transaction), relational joins (e.g., joining `users` or `acl_permissions`), and one database to back up.
- **Move to a dedicated vector DB (like Qdrant, Milvus, or Pinecone)** when your vector dataset exceeds ~20M–50M vectors, your Postgres RAM budget is saturated by HNSW indexes, or you need sub-10ms p99 (*99th-percentile slowest*) latency at very high QPS.

---

## 6. Common Beginner Mistakes

1. **Forgetting `CREATE EXTENSION IF NOT EXISTS vector`:**
   Running Alembic migrations or `Base.metadata.create_all()` on a fresh Postgres database will fail with `type "vector" does not exist` unless the extension is enabled first.
2. **Using `vector_l2_ops` when your embeddings are normalized for cosine similarity:**
   If you index with `vector_l2_ops` (`<->`) but query with `cosine_distance` (`<=>`), PostgreSQL **cannot use the HNSW index** and silently falls back to a slow sequential scan! Always match the index operator class (`vector_cosine_ops`) to the query distance function (`cosine_distance`).
3. **Treating FAISS or Chroma in-memory mode as a production database:**
   FAISS has no crash recovery, no concurrent write locking, and no built-in metadata filtering. Use it as a search *library*, not a transactional store.
4. **Relying on post-filtering for tenant isolation:**
   Never run `top_k = 10` globally and filter `tenant_id` in Python afterward. You will return fewer than `k` results—and risk leaking data if you forget a check.

---

## 7. Real-World Usage in FastAPI Backends

Here is a clean FastAPI router wiring `AsyncSession` and `search_chunks_pgvector` together with Pydantic request/response schemas:

```python
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

router = APIRouter(prefix="/vectors", tags=["vectors"])


class VectorSearchRequest(BaseModel):
    tenant_id: str = Field(..., min_length=1, max_length=64)
    query_embedding: list[float] = Field(..., min_length=1536, max_length=1536)
    top_k: int = Field(default=5, ge=1, le=50)


class VectorSearchHit(BaseModel):
    chunk_id: str
    doc_id: str
    content: str
    similarity: float


async def get_db_session() -> AsyncSession:
    """Placeholder dependency — replace with your app's async_sessionmaker."""
    raise NotImplementedError("Wire your async_sessionmaker dependency here.")


@router.post("/search", response_model=list[VectorSearchHit])
async def search_vectors(
    payload: VectorSearchRequest,
    session: AsyncSession = Depends(get_db_session),
) -> list[VectorSearchHit]:
    if sum(x * x for x in payload.query_embedding) == 0:
        raise HTTPException(status_code=400, detail="Query embedding cannot be a zero vector.")

    hits = await search_chunks_pgvector(
        session=session,
        tenant_id=payload.tenant_id,
        query_embedding=payload.query_embedding,
        top_k=payload.top_k,
    )
    return [
        VectorSearchHit(
            chunk_id=str(chunk.id),
            doc_id=chunk.doc_id,
            content=chunk.content,
            similarity=round(score, 4),
        )
        for chunk, score in hits
    ]
```

---

## 8. Quick Cheat Sheet

- **Exact `k`-NN (`IndexFlatIP` / no index):** 100% recall, `O(N)` latency. Fine under ~10k–20k vectors.
- **HNSW (`m=16, ef_construction=64, ef_search=40–100`):** Best general-purpose ANN index. Fast queries, high recall, higher RAM usage.
- **IVF (`lists=sqrt(N), probes=1–20`):** Lower RAM than HNSW, faster index build, slightly lower recall/speed unless tuned.
- **`pgvector` operators:**
  - `<=>` (`cosine_distance`) ↔ `vector_cosine_ops`
  - `<->` (`l2_distance`) ↔ `vector_l2_ops`
  - `<#>` (`max_inner_product`) ↔ `vector_ip_ops`
- **Selective metadata filters:** Use `SET LOCAL hnsw.iterative_scan = strict_order` in `pgvector 0.8+` or Qdrant's filterable HNSW to avoid truncated `top_k` results.

---

## 9. Practice Exercises

1. **HNSW Recall vs. `ef_search` Experiment:** Modify `demo_faiss_hnsw_vs_flat` to test `efSearch` values of `8`, `16`, `32`, and `128` on 10,000 random vectors. Measure both `recall_at_5` and query latency (`time.perf_counter()`).
2. **Mismatched Index Trap:** In a local PostgreSQL + `pgvector` container, create an HNSW index with `vector_cosine_ops`, insert 1,000 rows, and run `EXPLAIN ANALYZE` on a query using `cosine_distance()` vs. `l2_distance()`. Observe which one triggers `Index Scan using ...` vs. `Seq Scan`.
3. **Post-Filter Failure Reproduction:** Write a small script that returns top-5 global results and filters for a tag present in only 10% of documents. Verify how often you receive fewer than 5 results, then switch to pre-filtering / iterative scanning.

---

## 10. Mastery Checkpoint

Before moving to Chapter 5, make sure you can answer:
- [ ] Why does exact flat scan fail to scale, and what do ANN indexes trade off to achieve millisecond latency?
- [ ] How do `m`, `ef_construction`, and `ef_search` affect an HNSW index?
- [ ] How does IVF partition vector space, and what do `lists` and `probes` control?
- [ ] Why does naive post-filtering break `top_k` guarantees, and how do `pgvector` iterative scans / Qdrant filterable HNSW solve it?
- [ ] When should a FastAPI team choose PostgreSQL `pgvector` vs. a dedicated vector database like Qdrant or Pinecone?
