# Chapter 5: Retrieval Engineering

> **Navigation:** [← Chapter 4: Vector Databases](./ch04-vector-databases.md) | [Phase 14 Home](./README.md) | [Chapter 6: RAG Pipeline →](./ch06-rag-pipeline.md)

---

## 1. Introduction

Storing vectors in `pgvector` or Qdrant is only half the battle. If you simply embed the user's raw message and grab `top_k = 5` chunks, your RAG system will quickly hit frustrating failure modes:
- A user asks *"What is the refund window for `ERR_402`?"* and dense embeddings miss the exact error code `ERR_402`.
- A user asks *"What's the weather in Tokyo?"* against an HR policy handbook, and `top_k = 5` still forces 5 irrelevant HR chunks into the LLM prompt!
- A user asks a follow-up *"How long does it take?"* and the retriever has no idea what *"it"* refers to.

**Retrieval engineering** is the discipline of turning a messy user query into high-precision, high-recall context. In this chapter, you will combine **dense retrieval**, **BM25 keyword search**, **Reciprocal Rank Fusion (RRF)**, **cross-encoder reranking**, **similarity thresholds**, **query rewriting**, and **HyDE** (*Hypothetical Document Embeddings*) inside a clean FastAPI service.

---

## 2. Prerequisites

Before starting this chapter, you should be comfortable with:
- **Chapter 2 & Chapter 4:** Dense embeddings, cosine similarity, and `pgvector` / vector indexes.
- **FastAPI & Pydantic:** Async endpoints, request validation, and dependency injection.

---

## 3. Simple Point-by-Point Explanations

### 1. Query Embeddings, Top-`k`, and Similarity Thresholds
- **Query embedding:** Converting the user's question into a vector using the **exact same embedding model** used during ingestion.
- **Top-`k` retrieval:** Fetching the `k` highest-scoring chunks (e.g., `k = 20` or `k = 50` for Stage 1 retrieval, then narrowing to `top_n = 5` for the LLM).
- **Similarity thresholds:** A minimum score cutoff (e.g., `similarity >= 0.35`). Without a threshold, `top_k` *always* returns `k` chunks—even if none of them are relevant!

**Everyday Analogy:** Asking a librarian for the 5 best books on quantum physics in a cookbook store. Without a threshold, they hand you 5 cookbooks anyway. A threshold lets them say: *"Nothing here clears the bar."*

### 2. Metadata Filters
Narrowing the search space using structured attributes (`tenant_id`, `doc_type == "policy"`, `updated_at >= "2025-01-01"`) *before* or *during* index traversal so you never retrieve stale, unauthorized, or wrong-category chunks.

### 3. Keyword Search (BM25) vs. Dense Retrieval
- **Dense retrieval:** Matches **meaning and synonyms** (*"terminate employment"* matches *"fire an employee"*), even when zero words overlap. Weak at exact SKUs, error codes (`ERR_402`), or rare proper nouns.
- **Keyword search (BM25):** Scores exact term frequency (`TF`) penalized by document length and boosted by rarity (`IDF`, *Inverse Document Frequency — boosts rare words*). Implemented in Python via `rank_bm25`, in PostgreSQL via `tsvector` (*PostgreSQL's preprocessed full-text search column type*) / `ts_rank_cd` (*PostgreSQL's keyword relevance scorer*), or in OpenSearch/Elasticsearch. Weak at synonyms.
- **Hybrid retrieval:** Running **both** BM25 and dense search in parallel and merging their results so you get both semantic understanding and exact-match precision.

**Everyday Analogy:** Dense search is a friend who understands what you *mean* even when you forget the exact word. BM25 is `Ctrl+F` that never misses an exact serial number. Hybrid search uses both.

### 4. Reciprocal Rank Fusion (RRF)
- **Everyday Analogy:** Imagine two judges—one grading on creativity (0–100) and one on grammar (1–10). Adding their raw scores lets the 0–100 judge dominate. Instead, you merge their **top-10 ranked lists** by giving points for 1st place, 2nd place, 3rd place—so a candidate ranked high by *both* judges wins.

Why can't we just add `bm25_score + cosine_similarity`? Because BM25 scores can range from `0` to `40+`, while cosine similarity lives between `-1` and `1`—BM25 would completely dominate!

**Reciprocal Rank Fusion (RRF)** ignores raw scores and fuses lists using only each document's **rank** (`1, 2, 3...`):
$$\text{RRF}(d) = \sum_{r \in \text{retrievers}} \frac{1}{k + \text{rank}_r(d)}$$
with standard constant `k = 60`. A chunk ranked `#1` in dense and `#3` in BM25 beats a chunk ranked `#1` in only one list.

### 5. Reranking (Bi-Encoder vs. Cross-Encoder)
- **Everyday Analogy:** A **bi-encoder** is like screening 1,000 resumes by keyword/summary in 10 seconds to pick the top 20. A **cross-encoder** is like interviewing those 20 finalists in depth—way too slow for 1,000 people, but far more accurate on the shortlist.
- **Bi-encoder (Fast Stage 1):** Encodes query and document *separately* into vectors. Pre-computable and millisecond-fast over millions of chunks, but the query and chunk never "see" each other token-by-token.
- **Cross-encoder (Accurate Stage 2):** Feeds `[query + chunk]` *together* into a transformer (e.g., `BAAI/bge-reranker-base` or hosted **Cohere Rerank**). Every query token attends to every document token, yielding much higher accuracy—but it's too slow to run on 1,000,000 chunks, so we run it only on the top 20–50 candidates!

### 6. Query Rewriting, Query Expansion, and HyDE
- **Everyday Analogy (HyDE):** If you want to find a cookbook recipe, searching for *"What goes well with salmon?"* looks nothing like a recipe page. Instead, you sketch a fake 2-sentence recipe (*"Pan-seared salmon with lemon, dill, and garlic..."*) and search for real recipes that look like your sketch.
- **Query rewriting:** Using a fast LLM call to resolve pronouns (*"How long does it take?"* → *"How long does a wire transfer refund take?"*) and strip conversational fluff (*"Hey, sorry to bother you, quick question..."*).
- **Query expansion:** Generating 2–3 alternative phrasings or sub-queries to boost recall.
- **HyDE (Hypothetical Document Embeddings):** Asking an LLM to write a short, *hypothetical* answer to the user's question, and embedding **that hypothetical answer** instead of the short question. Why? Because questions (*"Why did my pod crash?"*) look structurally different from documentation answers (*"OOMKilled occurs when container memory exceeds limits..."*)—embedding a hypothetical answer puts your query vector right into the "answer neighborhood" of vector space!

---

## 4. How It Works Under the Hood

### The Hybrid Search + RRF + Rerank Funnel

```mermaid
flowchart TD
    Q["User Query"] --> QR["Query Rewriter / HyDE"]
    QR --> D["Dense Search (pgvector Top-25)"]
    QR --> B["BM25 / tsvector Search (Top-25)"]
    D --> RRF["Reciprocal Rank Fusion (k=60)"]
    B --> RRF
    RRF --> TH["Threshold Filter + Top-20 Candidates"]
    TH --> CE["Cross-Encoder Reranker (bge-reranker / Cohere)"]
    CE --> OUT["Final Top-5 Chunks to LLM"]
```

### Bi-Encoder vs. Cross-Encoder Architecture

```mermaid
flowchart LR
    subgraph Bi["Stage 1: Bi-Encoder (Fast, Pre-Indexed)"]
        BQ["Query"] --> BE1["Encoder"] --> BV["Query Vector"]
        BD["Chunk"] --> BE2["Encoder (Offline)"] --> DV["Stored Vector"]
        BV --> COS["Cosine Similarity (Microseconds)"]
        DV --> COS
    end

    subgraph Cross["Stage 2: Cross-Encoder (Accurate, Top-N Only)"]
        CQ["Query"] --> CAT["Concatenate: [CLS] Query [SEP] Chunk [SEP]"]
        CD["Chunk"] --> CAT
        CAT --> TR["Full Cross-Attention Transformer"]
        TR --> SC["Relevance Score (0.0 to 1.0)"]
    end
```

> **Deep Dive (Optional / Skim for Now):**
> **PostgreSQL Native Hybrid Search (`tsvector` + `pgvector`):**
> You don't necessarily need OpenSearch for BM25-style keyword search if you are already on PostgreSQL. You can add a generated `TSVECTOR` column with a `GIN` index to `DocumentChunk`:
> ```sql
> ALTER TABLE document_chunks
> ADD COLUMN tsv tsvector GENERATED ALWAYS AS (to_tsvector('english', content)) STORED;
> CREATE INDEX ix_chunks_tsv ON document_chunks USING GIN (tsv);
> ```
> Then query with `websearch_to_tsquery('english', :query)` and `ts_rank_cd(tsv, ...)` in one SQL CTE (*Common Table Expression — a named temporary query block using `WITH`*), and fuse it with `pgvector` cosine distance using RRF directly in SQL or Python!

---

## 5. Step-by-Step Code Examples

### Example 1: Reciprocal Rank Fusion (`rrf_fuse`) + `rank_bm25` + Dense Hybrid Retriever

This self-contained example demonstrates:
1. Tokenizing and scoring chunks with `rank_bm25` (`BM25Okapi`).
2. Scoring dense similarity with NumPy cosine similarity (standing in for `pgvector`).
3. Fusing both ranked lists with `rrf_fuse(..., k=60)` and applying a minimum threshold.

Install dependencies:
```bash
pip install rank-bm25 numpy fastapi pydantic
```

```python
import re
from dataclasses import dataclass
from typing import Sequence

import numpy as np
from rank_bm25 import BM25Okapi


@dataclass(frozen=True)
class ChunkRecord:
    chunk_id: str
    content: str
    tenant_id: str
    embedding: list[float]


@dataclass(frozen=True)
class RetrievedChunk:
    chunk_id: str
    content: str
    rrf_score: float
    dense_rank: int | None
    bm25_rank: int | None


def _tokenize(text: str) -> list[str]:
    """Simple alphanumeric tokenizer preserving error codes like err_402."""
    return re.findall(r"[a-z0-9_]+", text.lower())


def rrf_fuse(
    ranked_lists: Sequence[Sequence[str]],
    k: int = 60,
    weights: Sequence[float] | None = None,
) -> dict[str, float]:
    """Combine multiple ranked ID lists using Reciprocal Rank Fusion: 1 / (k + rank)."""
    if weights is None:
        weights = [1.0] * len(ranked_lists)
    if len(weights) != len(ranked_lists):
        raise ValueError("weights length must match ranked_lists length.")

    scores: dict[str, float] = {}
    for weight, doc_ids in zip(weights, ranked_lists):
        for rank_idx, doc_id in enumerate(doc_ids, start=1):
            scores[doc_id] = scores.get(doc_id, 0.0) + weight * (1.0 / (k + rank_idx))
    return scores


class HybridRetriever:
    """In-memory hybrid retriever combining BM25 and dense cosine similarity."""

    def __init__(self, chunks: list[ChunkRecord]) -> None:
        if not chunks:
            raise ValueError("chunks cannot be empty")
        self.chunks = {c.chunk_id: c for c in chunks}
        self._ordered_ids = [c.chunk_id for c in chunks]
        tokenized_corpus = [_tokenize(c.content) for c in chunks]
        self._bm25 = BM25Okapi(tokenized_corpus)

        # Normalize embeddings once for fast cosine similarity via dot product
        matrix = np.array([c.embedding for c in chunks], dtype=np.float32)
        # Compute each row's Euclidean length (axis=1) and clamp to 1e-12 to prevent division by zero
        norms = np.linalg.norm(matrix, axis=1, keepdims=True)
        self._norm_matrix = np.divide(matrix, np.maximum(norms, 1e-12))

    def search(
        self,
        query_text: str,
        query_embedding: list[float],
        tenant_id: str,
        candidate_k: int = 20,
        top_k: int = 5,
        min_dense_similarity: float = 0.25,
    ) -> list[RetrievedChunk]:
        # 1. Dense ranking (filtered by tenant_id + similarity threshold)
        q_vec = np.array(query_embedding, dtype=np.float32)
        q_norm = q_vec / max(float(np.linalg.norm(q_vec)), 1e-12)
        # Matrix-vector dot product computes cosine similarity against all chunks at once
        dense_sims = self._norm_matrix @ q_norm

        dense_candidates: list[tuple[str, float]] = []
        for idx, cid in enumerate(self._ordered_ids):
            if self.chunks[cid].tenant_id != tenant_id:
                continue
            sim = float(dense_sims[idx])
            if sim >= min_dense_similarity:
                dense_candidates.append((cid, sim))
        dense_candidates.sort(key=lambda item: item[1], reverse=True)
        dense_ranked_ids = [cid for cid, _ in dense_candidates[:candidate_k]]

        # 2. BM25 keyword ranking (filtered by tenant_id + score > 0)
        bm25_scores = self._bm25.get_scores(_tokenize(query_text))
        bm25_candidates: list[tuple[str, float]] = []
        for idx, cid in enumerate(self._ordered_ids):
            if self.chunks[cid].tenant_id != tenant_id:
                continue
            score = float(bm25_scores[idx])
            if score > 0.0:
                bm25_candidates.append((cid, score))
        bm25_candidates.sort(key=lambda item: item[1], reverse=True)
        bm25_ranked_ids = [cid for cid, _ in bm25_candidates[:candidate_k]]

        # 3. Reciprocal Rank Fusion
        fused = rrf_fuse([dense_ranked_ids, bm25_ranked_ids], k=60)
        dense_rank_map = {cid: i for i, cid in enumerate(dense_ranked_ids, start=1)}
        bm25_rank_map = {cid: i for i, cid in enumerate(bm25_ranked_ids, start=1)}

        sorted_ids = sorted(fused.keys(), key=lambda cid: fused[cid], reverse=True)[:top_k]
        return [
            RetrievedChunk(
                chunk_id=cid,
                content=self.chunks[cid].content,
                rrf_score=round(fused[cid], 6),
                dense_rank=dense_rank_map.get(cid),
                bm25_rank=bm25_rank_map.get(cid),
            )
            for cid in sorted_ids
        ]
```

---

### Example 2: Query Rewriting & HyDE Prompt Helpers

Before calling `retriever.search(...)`, you can optionally rewrite conversational queries or generate a hypothetical document for HyDE using an async LLM client:

```python
from typing import Protocol


# Structural interface (duck typing): any async client with .complete() satisfies this
class AsyncChatClient(Protocol):
    async def complete(self, system_prompt: str, user_prompt: str) -> str: ...


REWRITE_SYSTEM_PROMPT = (
    "You rewrite user messages into standalone search queries. "
    "Resolve pronouns using the conversation history, remove greetings/fluff, "
    "and preserve exact error codes, IDs, or product names. "
    "Return ONLY the rewritten search query."
)

HYDE_SYSTEM_PROMPT = (
    "Write a concise, factual 2-3 sentence documentation excerpt that directly "
    "answers the user's question. Do not add disclaimers or greetings."
)


async def rewrite_query(
    llm: AsyncChatClient,
    latest_message: str,
    recent_history: list[str],
) -> str:
    """Resolve pronouns and strip chat fluff into a standalone search query."""
    history_block = "\n".join(recent_history[-4:]) if recent_history else "None"
    user_prompt = (
        f"Recent conversation:\n{history_block}\n\n"
        f"Latest message: {latest_message}"
    )
    rewritten = await llm.complete(REWRITE_SYSTEM_PROMPT, user_prompt)
    return rewritten.strip() or latest_message


async def build_hyde_passage(llm: AsyncChatClient, standalone_query: str) -> str:
    """Generate a hypothetical answer passage to embed for dense retrieval."""
    passage = await llm.complete(HYDE_SYSTEM_PROMPT, standalone_query)
    return passage.strip() or standalone_query
```

---

### Example 3: Cross-Encoder Reranking Interface

After RRF produces the top 20 candidates, a cross-encoder reranker scores `(query, chunk)` pairs jointly:

```python
def rerank_with_cross_encoder(
    query: str,
    candidates: list[RetrievedChunk],
    top_n: int = 5,
    model_name: str = "BAAI/bge-reranker-base",
) -> list[tuple[RetrievedChunk, float]]:
    """Score (query, chunk) pairs using a local SentenceTransformers CrossEncoder."""
    if not candidates:
        return []

    from sentence_transformers import CrossEncoder

    reranker = CrossEncoder(model_name)
    pairs = [(query, c.content) for c in candidates]
    scores = reranker.predict(pairs)

    ranked = sorted(
        zip(candidates, [float(s) for s in scores]),
        key=lambda item: item[1],
        reverse=True,
    )
    return ranked[:top_n]
```

*(In production FastAPI, instantiate `CrossEncoder` once in the app `lifespan`—never inside the request handler—or call a hosted API like Cohere Rerank via `httpx.AsyncClient`.)*

---

## 6. Common Beginner Mistakes

1. **Adding raw BM25 and cosine scores directly:**
   BM25 is unbounded (`0` to `30+`), while cosine similarity is bounded (`-1` to `1`). Raw addition lets BM25 drown out semantic matches. Always use **RRF** (or min-max/z-score normalization).
2. **Omitting a similarity threshold:**
   If you don't filter out low-similarity chunks, an off-topic question like *"Who won the World Cup?"* still injects 5 random company chunks into your LLM prompt, increasing hallucinations.
3. **Running a cross-encoder on the entire database:**
   Cross-encoders require a full transformer forward pass *per candidate chunk*. Running one on 10,000 chunks takes tens of seconds. Always use **two-stage retrieval**: fast bi-encoder/BM25 (`top_k = 20–50`) → cross-encoder (`top_n = 5`).
4. **Using HyDE for exact-identifier lookups:**
   If a user searches `ERR_402` or a specific invoice number, HyDE might hallucinate generic text that dilutes the exact keyword. Use HyDE for **conceptual dense queries**, and keep the **original/rewritten query** for BM25!

---

## 7. Real-World Usage in FastAPI Backends

Here is a complete FastAPI search endpoint combining hybrid retrieval (with RRF and similarity thresholding) and clean Pydantic schemas:

```python
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

router = APIRouter(prefix="/retrieval", tags=["retrieval"])


class HybridSearchRequest(BaseModel):
    query: str = Field(..., min_length=1, max_length=1000)
    tenant_id: str = Field(..., min_length=1, max_length=64)
    top_k: int = Field(default=5, ge=1, le=20)
    min_similarity: float = Field(default=0.25, ge=0.0, le=1.0)


class HybridSearchItem(BaseModel):
    chunk_id: str
    content: str
    rrf_score: float
    dense_rank: int | None
    bm25_rank: int | None


async def get_hybrid_retriever() -> HybridRetriever:
    """Placeholder dependency — return app-scoped retriever initialized at startup."""
    raise NotImplementedError("Wire your HybridRetriever dependency here.")


async def embed_query(text: str) -> list[float]:
    """Placeholder dependency — call your embedding model/API here."""
    raise NotImplementedError("Wire your embedding function here.")


@router.post("/hybrid", response_model=list[HybridSearchItem])
async def hybrid_search(
    payload: HybridSearchRequest,
    retriever: HybridRetriever = Depends(get_hybrid_retriever),
) -> list[HybridSearchItem]:
    query_vec = await embed_query(payload.query)
    results = retriever.search(
        query_text=payload.query,
        query_embedding=query_vec,
        tenant_id=payload.tenant_id,
        top_k=payload.top_k,
        min_dense_similarity=payload.min_similarity,
    )
    return [
        HybridSearchItem(
            chunk_id=r.chunk_id,
            content=r.content,
            rrf_score=r.rrf_score,
            dense_rank=r.dense_rank,
            bm25_rank=r.bm25_rank,
        )
        for r in results
    ]
```

---

## 8. Quick Cheat Sheet

- **Two-Stage Retrieval:** Stage 1 (Dense + BM25, `k = 20–50`) → RRF (`k = 60`) → Stage 2 (Cross-Encoder Reranker, `top_n = 5`).
- **RRF Formula:** `score += 1 / (60 + rank)` (1-indexed rank; scale-invariant across retrievers).
- **BM25 Options:** `rank_bm25` (in-memory Python), PostgreSQL `tsvector` + `ts_rank_cd` (SQL), OpenSearch/Elasticsearch (dedicated search engine).
- **Noise Control:** Apply metadata filters (`tenant_id`, `status`) + a minimum similarity threshold (`min_dense_similarity`).
- **Query Transforms:**
  - *Query Rewriting:* Fixes pronouns and removes chat fluff.
  - *HyDE:* Embeds a hypothetical answer for conceptual questions (keep raw query for BM25).

---

## 9. Practice Exercises

1. **RRF Weight Tuning:** Modify `HybridRetriever.search()` to pass `weights=[1.5, 1.0]` (favoring dense) vs. `[1.0, 1.5]` (favoring BM25) into `rrf_fuse()`. Test on both a conceptual query (*"how do I get my money back?"*) and an exact-code query (*"ERR_402"*) to see how ranks shift.
2. **Threshold Guardrail:** Test `HybridRetriever.search()` with `min_dense_similarity = 0.7` on an unrelated query. Verify that `search()` returns `[]` instead of forcing irrelevant chunks.
3. **Cross-Encoder Latency Benchmark:** Measure the latency of `rerank_with_cross_encoder()` on `5` candidates vs. `50` candidates to observe why cross-encoders belong strictly in Stage 2.

---

## 10. Mastery Checkpoint

Before moving to Chapter 6, make sure you can answer:
- [ ] Why does `top_k` retrieval without a similarity threshold cause hallucinations on out-of-domain queries?
- [ ] What types of queries does BM25 catch that dense embeddings miss, and vice versa?
- [ ] How does Reciprocal Rank Fusion (`1 / (k + rank)`) solve the score-scaling problem between BM25 and cosine similarity?
- [ ] What is the speed vs. accuracy trade-off between a bi-encoder and a cross-encoder reranker?
- [ ] When should you apply query rewriting vs. HyDE?
