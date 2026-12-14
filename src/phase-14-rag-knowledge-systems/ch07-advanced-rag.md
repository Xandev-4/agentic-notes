# Chapter 7: Advanced RAG

> **Navigation:** [← Chapter 6: RAG Pipeline](./ch06-rag-pipeline.md) | [Phase 14 Home](./README.md) | [Chapter 8: RAG Evaluation →](./ch08-rag-evaluation.md)

---

## 1. Introduction

A clean baseline RAG pipeline handles single-fact lookups well (*"What is our PTO policy?"*). Yet real-world users ask much harder questions:
- *"Compare our Q3 EU revenue to our Q3 US revenue and explain why the gap changed."*
- *"Which microservices depend on the auth token service that was deprecated last month?"*
- *"What does the architecture diagram on page 14 say about failover?"*

Standard top-`k` chunk retrieval fails on these because a single 300-token chunk rarely holds both sides of a comparison, multi-hop entity relationships, or visual charts. In this chapter, you will master **Advanced RAG** architectures: **Parent-Child Retrieval**, **Multi-Query RAG**, **Contextual Retrieval**, **Query Decomposition**, **Multi-Hop Retrieval**, **Agentic RAG**, **Graph RAG**, and **Multimodal RAG**.

---

## 2. Prerequisites

Before starting this chapter, you should be comfortable with:
- **Chapter 5 & Chapter 6:** Hybrid search, Reciprocal Rank Fusion (RRF), and the framework-free FastAPI `RAGPipeline`.
- **Async Python (`asyncio.gather`):** Running multiple retrieval calls concurrently without blocking FastAPI's event loop.

---

## 3. Simple Point-by-Point Explanations

### 1. Parent-Child Retrieval
There is a fundamental tension in chunking:
- **Small chunks (150–250 tokens)** embed very precisely because they stay focused on one idea—great for **search**.
- **Large sections (800–1,500 tokens)** give the LLM full surrounding context—great for **reasoning**.

**Parent-child retrieval** gives you both: you index small **child chunks** in `pgvector`, but each child stores a `parent_id` pointing to its larger **parent section**. At query time, you search the small children, deduplicate their `parent_id`s, and return the full parent sections to the LLM.

**Everyday Analogy:** Searching a textbook's back-of-book **index** (small, exact entries) to find the right **page**, then reading the entire **chapter section** (large parent context) before answering.

### 2. Multi-Query RAG
A single user question often uses different words than your documents. **Multi-Query RAG** asks a fast LLM to generate **3–5 alternative search perspectives** for the user's question, runs all of them in parallel (`asyncio.gather`), and merges the ranked lists using **Reciprocal Rank Fusion (RRF)**.

- **Everyday Analogy:** Trying three different search terms in Google (*"car won't start"*, *"dead battery symptoms"*, *"starter motor clicking"*) and combining the top results from all three tabs instead of relying on one phrasing.

### 3. Contextual Retrieval
When you split a 40-page financial report into 300-token chunks, a chunk like *"Revenue grew 12% YoY in this segment"* loses *which company*, *which year*, and *which segment* it belongs to!
**Contextual retrieval** (popularized by Anthropic) uses a cheap LLM during **ingestion** to prepend a 1–2 sentence summary of the document/section context to each chunk *before* computing its embedding and BM25 index:
`"[Context: Acme Corp 2025 Q3 Report, Cloud Division] Revenue grew 12% YoY in this segment..."`

- **Everyday Analogy:** Writing the book title and chapter name at the top of every torn-out photocopy page so anyone who picks up a single loose sheet still knows what it refers to.

### 4. Query Decomposition & Multi-Hop Retrieval
- **Query decomposition:** Splitting one complex question (*"Compare Plan A and Plan B pricing and SLA"*) into independent sub-queries (*"Plan A pricing and SLA"*, *"Plan B pricing and SLA"*), retrieving for each in parallel, and synthesizing one unified answer.
- **Multi-hop retrieval:** When you *cannot* know the second query until you read the first result! Example: *"Who manages the team that owns `billing-api`?"*
  - Hop 1: Retrieve *"Which team owns `billing-api`?"* → `"Payments Core"`.
  - Reason → Hop 2: Retrieve *"Who manages Payments Core?"* → `"Maya Lin"`.
- **Everyday Analogy:** **Query decomposition** is sending two friends to two different aisles of a grocery store at the same time; **Multi-hop** is a scavenger hunt where clue #1 tells you which locker holds clue #2.

### 5. Agentic RAG
Instead of running a rigid `retrieve → generate` pipeline on every request, **Agentic RAG** gives the LLM tools (`search_docs`, `query_sql`, `get_ticket_status`) and lets it decide:
1. **Whether** to retrieve at all (skip retrieval for *"Thanks!"* or *"Summarize what you just said"*).
2. **Which** index or tool to query.
3. **When to retry** with a refined query if the first search returned weak results.

- **Everyday Analogy:** A research assistant who decides whether to answer from memory, check the company wiki, run a database lookup, or rephrase their search if the first folder was empty.

### 6. Graph RAG & Knowledge Graph Awareness
Vector similarity finds *similar text*, not *structural connections*. If a user asks *"What are the top 3 recurring themes across all 500 customer complaints?"* or *"Which services are 2 hops away from `auth-db`?"*, top-`k` vector chunks miss the global picture.
- **Property graphs (e.g., Neo4j) vs. Vector similarity:** Knowledge graphs store explicit `(Entity)-[RELATIONSHIP]->(Entity)` edges (e.g., `(ServiceA)-[:DEPENDS_ON]->(AuthDB)`).
- **Graph RAG:** Combines vector search (to locate entry-point entities) with graph traversal (1–2 hops or community summaries) to answer relational and global questions.
- **Everyday Analogy:** A subway map showing exact station-to-station connections rather than a pile of descriptions of individual neighborhoods.

### 7. Multimodal RAG
Real enterprise PDFs are full of **tables, architecture diagrams, and charts** that plain text extractors mangle.
- **Approach A (VLM Captioning at Ingestion):** Send extracted images/charts to a Vision-Language Model (VLM) to generate rich text descriptions and index those alongside text chunks.
- **Approach B (ColPali / Page-Image Embeddings):** Embed rendered PDF page images directly using **ColPali** (*a vision-document model that embeds PDF page images directly without OCR*) so retrieval matches visual layout, tables, and diagrams without brittle OCR!
- **Everyday Analogy:** Either having someone write detailed alt-text captions for every chart in a slide deck (VLM captioning), or searching by taking snapshots of the slides themselves (ColPali).

---

## 4. How It Works Under the Hood

### Parent-Child Retrieval vs. Standard Chunking

```mermaid
flowchart LR
    subgraph Standard["Standard Chunking"]
        SQ["Query"] --> SC["Search 500-token Chunks"]
        SC --> SL["Return Same 500-token Chunks to LLM"]
    end

    subgraph ParentChild["Parent-Child Retrieval"]
        PQ["Query"] --> PC["Search 180-token Child Chunks"]
        PC --> PD["Deduplicate parent_id"]
        PD --> PL["Fetch 1000-token Parent Sections for LLM"]
    end
```

### Query Decomposition, Multi-Hop & Graph RAG Flow

```mermaid
flowchart TD
    Q["Complex User Query"] --> DEC{"Need Decomposition or Graph?"}
    DEC -- "Independent Sub-Questions" --> SUB["Decompose into Sub-Queries"]
    SUB --> PAR["Parallel Hybrid Retrieval + RRF"]
    DEC -- "Sequential Dependency" --> HOP1["Hop 1: Retrieve + Reason"]
    HOP1 --> HOP2["Hop 2: Refined Query Retrieval"]
    DEC -- "Entity / Global Question" --> GR["Vector Entry + Graph Traversal"]
    PAR --> SYN["Synthesize Grounded Answer"]
    HOP2 --> SYN
    GR --> SYN
```

> **Deep Dive (Optional / Skim for Now): When Should You Actually Upgrade from Baseline RAG?**
> Advanced RAG patterns add latency and LLM cost:
> - **Contextual Retrieval** adds one cheap LLM call per chunk *once at ingestion* (and zero query-time latency)—almost always worth it!
> - **Parent-Child Retrieval** adds zero LLM cost and ~2ms DB lookup—use it whenever chunks feel "cut off."
> - **Multi-Query & Query Decomposition** add 1 fast LLM call (~200–400ms) before retrieval—enable them selectively for complex queries or via an intent router.
> - **Agentic RAG & Graph RAG** add multiple round-trips and operational complexity—only adopt them after your evaluation suite (Chapter 8) proves baseline + hybrid + reranking falls short.

---

## 5. Step-by-Step Code Examples

### Example 1: Parent-Child Store & Retriever

Here is a clean, framework-free `ParentChildRetriever` that indexes small child chunks for sharp vector matching while returning deduplicated parent sections to the LLM.

```python
import math
from dataclasses import dataclass, field


@dataclass
class ParentSection:
    parent_id: str
    doc_id: str
    title: str
    content: str


@dataclass
class ChildChunk:
    child_id: str
    parent_id: str
    content: str
    embedding: list[float]


def cosine_similarity(a: list[float], b: list[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    norm_a = math.sqrt(sum(x * x for x in a))
    norm_b = math.sqrt(sum(y * y for y in b))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return dot / (norm_a * norm_b)


class ParentChildStore:
    def __init__(self) -> None:
        self.parents: dict[str, ParentSection] = {}
        self.children: list[ChildChunk] = []

    def add_parent_with_children(
        self,
        parent: ParentSection,
        child_texts: list[str],
        embed_fn,
    ) -> None:
        self.parents[parent.parent_id] = parent
        for idx, text in enumerate(child_texts):
            child = ChildChunk(
                child_id=f"{parent.parent_id}_c{idx}",
                parent_id=parent.parent_id,
                content=text,
                embedding=embed_fn(text),
            )
            self.children.append(child)

    def retrieve_parents(
        self,
        query_embedding: list[float],
        top_k_children: int = 8,
        top_n_parents: int = 3,
    ) -> list[tuple[ParentSection, float]]:
        scored_children = [
            (child, cosine_similarity(query_embedding, child.embedding))
            for child in self.children
        ]
        scored_children.sort(key=lambda item: item[1], reverse=True)

        # Deduplicate by parent_id while keeping the highest child score
        best_parent_scores: dict[str, float] = {}
        for child, score in scored_children[:top_k_children]:
            if child.parent_id not in best_parent_scores:
                best_parent_scores[child.parent_id] = score

        results: list[tuple[ParentSection, float]] = []
        for parent_id, score in best_parent_scores.items():
            results.append((self.parents[parent_id], score))
            if len(results) >= top_n_parents:
                break
        return results


if __name__ == "__main__":
    # Toy 3-dim embeddings for demonstration
    def toy_embed(text: str) -> list[float]:
        t = text.lower()
        return [
            1.0 if "refund" in t else 0.1,
            1.0 if "shipping" in t else 0.1,
            1.0 if "warranty" in t else 0.1,
        ]

    store = ParentChildStore()
    store.add_parent_with_children(
        parent=ParentSection(
            parent_id="sec_returns",
            doc_id="policy_v2",
            title="Returns & Refunds",
            content=(
                "Full refunds are issued within 30 days of delivery. "
                "Items must be unused. Return shipping is free for defective goods."
            ),
        ),
        child_texts=[
            "Full refunds are issued within 30 days of delivery.",
            "Return shipping is free for defective goods.",
        ],
        embed_fn=toy_embed,
    )

    hits = store.retrieve_parents(toy_embed("refund window"), top_k_children=4, top_n_parents=2)
    for parent, score in hits:
        print(f"[{parent.parent_id}] score={score:.3f} -> {parent.content}")
```

### Example 2: Query Decomposition + Multi-Query RRF Pipeline in FastAPI

This example combines **Query Decomposition** (breaking a complex question into sub-queries) with **parallel async retrieval** and **Reciprocal Rank Fusion (RRF)**—ready to plug into a FastAPI endpoint.

```python
import asyncio
from collections import defaultdict
from typing import Protocol
from fastapi import FastAPI
from pydantic import BaseModel, Field


class SearchHit(BaseModel):
    doc_id: str
    content: str
    rank_score: float = 0.0


class QueryPlannerLLM(Protocol):
    async def decompose_and_expand(self, query: str) -> list[str]: ...


class AsyncRetriever(Protocol):
    async def search(self, query: str, top_k: int) -> list[SearchHit]: ...


def reciprocal_rank_fusion(
    ranked_lists: list[list[SearchHit]],
    k: int = 60,
    top_n: int = 8,
) -> list[SearchHit]:
    rrf_scores: dict[str, float] = defaultdict(float)
    hit_by_id: dict[str, SearchHit] = {}

    for results in ranked_lists:
        for rank_idx, hit in enumerate(results, start=1):
            rrf_scores[hit.doc_id] += 1.0 / (k + rank_idx)
            if hit.doc_id not in hit_by_id:
                hit_by_id[hit.doc_id] = hit

    fused: list[SearchHit] = []
    for doc_id, score in sorted(rrf_scores.items(), key=lambda x: x[1], reverse=True)[:top_n]:
        original = hit_by_id[doc_id]
        fused.append(
            SearchHit(doc_id=original.doc_id, content=original.content, rank_score=score)
        )
    return fused


class AdvancedRetriever:
    def __init__(self, planner: QueryPlannerLLM, retriever: AsyncRetriever) -> None:
        self.planner = planner
        self.retriever = retriever

    async def retrieve(self, user_query: str, per_query_k: int = 10, top_n: int = 6) -> list[SearchHit]:
        sub_queries = await self.planner.decompose_and_expand(user_query)
        # Include the original query first and deduplicate while preserving order
        all_queries = list(dict.fromkeys([user_query, *sub_queries]))

        tasks = [self.retriever.search(q, top_k=per_query_k) for q in all_queries]
        ranked_lists = await asyncio.gather(*tasks)
        return reciprocal_rank_fusion(ranked_lists, k=60, top_n=top_n)


class AdvancedQueryRequest(BaseModel):
    query: str = Field(min_length=3, max_length=1000)
    top_n: int = Field(default=6, ge=1, le=20)


app = FastAPI(title="Advanced RAG Retrieval Service")


@app.post("/retrieve/multi-query")
async def multi_query_endpoint(req: AdvancedQueryRequest) -> dict:
    # Demo stub showing expected shape; wire real planner + pgvector retriever via Depends
    return {
        "query": req.query,
        "strategy": "query_decomposition + parallel_rrf",
        "top_n": req.top_n,
    }
```

---

## 6. Common Beginner Mistakes

1. **Returning duplicate parent sections in Parent-Child Retrieval:** If 4 child chunks from the same parent match `top_k_children`, failing to deduplicate by `parent_id` wastes 75% of your context window on the exact same text.
2. **Running Multi-Query sequentially:** Awaiting 5 sub-queries in a `for` loop multiplies latency by 5x. Always use `asyncio.gather()`.
3. **Unbounded Multi-Hop / Agentic loops:** Without a strict `max_hops = 3` or `max_tool_calls = 4` guard, an agentic loop can spin forever burning tokens when a document doesn't exist.
4. **Building a Knowledge Graph when `pgvector` + SQL joins would suffice:** If your relationships are already in PostgreSQL tables (`users`, `teams`, `services`), query them directly with SQL or a FastAPI tool instead of standing up a separate Neo4j cluster prematurely.

---

## 7. Real-World Usage in FastAPI Backends

In production FastAPI applications:
- **Intent / Complexity Routing:** Use a tiny classifier or fast LLM call to route simple queries straight to your Chapter 6 baseline pipeline (~400ms), and reserve **Query Decomposition** or **Multi-Hop** for multi-part questions.
- **Ingestion-time Contextual Retrieval:** Run contextual summary generation inside your background ingestion worker (e.g., ARQ/Celery — *async/distributed background job queues*) with prompt caching enabled so prepending section context costs pennies per thousand chunks.
- **Timeouts on Agentic Tools:** Wrap every agent tool call in `asyncio.wait_for(..., timeout=5.0)` and enforce `max_steps` so slow external indexes never hang a FastAPI worker.

---

## 8. Quick Cheat Sheet

| Pattern | Solves What Problem? | Extra Cost / Latency |
| :--- | :--- | :--- |
| **Parent-Child** | Small chunks lack context; large chunks dilute search | ~0 LLM cost; tiny DB lookup |
| **Contextual Retrieval** | Isolated chunks lose doc/section identity | Cheap LLM call *once at ingestion* |
| **Multi-Query + RRF** | User phrasing differs from document phrasing | +1 fast LLM call; parallel search |
| **Query Decomposition** | Multi-part / comparison questions | +1 LLM call; parallel sub-queries |
| **Multi-Hop** | Answer to step 1 is needed to ask step 2 | 2–3 sequential retrieve + reason steps |
| **Agentic RAG** | Need to choose tools, skip retrieval, or retry | Variable (cap with `max_steps`) |
| **Graph RAG** | Multi-hop entity paths & global dataset themes | Graph DB / community index overhead |
| **Multimodal RAG** | Tables, charts, and diagrams in PDFs | VLM captioning or ColPali embeddings |

---

## 9. Practice Exercises

1. **Contextual Chunking Helper:** Write an async function `contextualize_chunk(doc_title: str, doc_summary: str, chunk: str) -> str` that prepends a concise `[Context: ...]` header before embedding and `tsvector` indexing.
2. **Multi-Hop Loop with Guardrails:** Implement a 2-hop retriever `async def multi_hop_retrieve(query: str, max_hops: int = 2)` that inspects retrieved chunks, asks an LLM whether a follow-up query is needed (`{"sufficient": bool, "next_query": str | None}`), and stops cleanly at `max_hops`.
3. **Parent-Child + RRF:** Extend `ParentChildStore` in Example 1 so it accepts results from *both* dense search and BM25, fuses child hits with RRF, and returns deduplicated `ParentSection` objects.

---

## 10. Mastery Checkpoint

Before moving to Chapter 8, make sure you can answer:
- [ ] Why does Parent-Child retrieval index small chunks but return large sections to the LLM?
- [ ] What is the difference between **Query Decomposition** and **Multi-Hop Retrieval**?
- [ ] How does **Contextual Retrieval** improve *both* dense vector search and BM25 keyword search?
- [ ] When does **Graph RAG** beat pure vector similarity, and what are two ways to handle **Multimodal RAG**?
