# Chapter 1: RAG Fundamentals

> **Navigation:** [← Phase 14 Home](./README.md) | [Chapter 2: Embedding Models →](./ch02-embedding-models.md)

---

## 1. Introduction

Large Language Models (LLMs) are remarkably fluent, yet out of the box they are frozen in time and blind to your company's private data. If you ask a base LLM *"What is our refund policy for enterprise annual plans?"* or *"Which server incident happened two hours ago?"*, it either refuses to answer or—worse—confidently invents a plausible-sounding lie.

**Retrieval-Augmented Generation (RAG)** solves this problem by giving the LLM an **open-book exam** instead of forcing it to rely on memorization. Before the model generates an answer, your backend searches an external knowledge base for the most relevant snippets, injects those snippets into the prompt, and instructs the LLM to answer *only* from the provided evidence and cite its sources.

In this chapter, you will learn what RAG is, why it exists, how its two-phase architecture (Offline Ingestion + Online Query) works, when to choose RAG versus fine-tuning, where RAG breaks down, and how to build a minimal in-memory RAG pipeline and FastAPI `/ask` endpoint.

---

## 2. Prerequisites

Before starting this chapter, you should be comfortable with:
- **Python 3.11+**: Type hints, dataclasses/Pydantic models, `math`, and basic string manipulation.
- **FastAPI & Pydantic** (covered in Phase 6): Defining `POST` endpoints, request/response schemas, and `Depends(...)`.
- **LLM API Basics** (covered in Phase 13): System vs. user messages, context windows, temperature, and structured outputs.

---

## 3. Simple Point-by-Point Explanations

### 1. What Is RAG?
- **Everyday Analogy:** Imagine taking a closed-book exam versus an open-book exam. Without RAG, an LLM takes a closed-book exam—it can only rely on what it memorized during training. With RAG, you hand the LLM the exact textbook pages it needs right before asking the question.
- **In Software Terms:** RAG is a pattern where your application **retrieves** relevant external documents at query time and **augments** the LLM prompt with those documents before **generating** the final answer.

### 2. Why RAG Exists & LLM Knowledge Limitations
Even the largest frontier LLMs suffer from three fundamental knowledge limitations:
1. **Static Knowledge Cutoff:** An LLM's parametric memory (its trained weights) is frozen on the date training ended. It knows nothing about events, APIs, or regulations released afterward.
2. **No Access to Private Data:** Your internal runbooks, customer tickets, HR policies, SQL rows, and user-uploaded PDFs were never in the public training dataset.
3. **Hallucinations:** When an LLM lacks the true answer, next-token prediction still tries to produce fluent, statistically likely text. Without grounding evidence, it can fabricate dates, policy numbers, or code signatures with total confidence.

### 3. External Knowledge
- **Everyday Analogy:** Instead of trying to memorize every receipt in a shoebox, you keep a filing cabinet organized by topic and pull out only the folders you need when someone asks a question.
- **In Software Terms:** External knowledge lives *outside* the model's weights—in vector databases, PostgreSQL tables, search engines, or object storage. Because it is external, you can add, update, delete, or restrict access to facts in seconds without retraining the model.

### 4. Retrieval and Generation (The Two-Stage Pipeline)
Every RAG query executes two distinct stages in sequence:
1. **Stage 1 — Retrieval:** Convert the user's question into a search query, search the external knowledge base, and return the top-$k$ (e.g., top 3 or 5) most relevant text chunks (along with their source IDs and metadata).
2. **Stage 2 — Generation:** Stuff those retrieved chunks into the LLM's system/user prompt, instruct the model to ground its answer strictly in the provided context, and return both the answer and the cited source IDs.

### 5. RAG Architecture (Offline Ingestion + Online Query)
A production RAG system is split into two independent pipelines:
- **Offline Ingestion Pipeline:** Runs asynchronously (on upload, on a schedule, or via a background worker). It loads raw documents (PDFs, Markdown, HTML, DB rows), extracts and cleans text, splits text into chunks, computes embeddings, and stores chunks + vectors + metadata in a searchable index.
- **Online Query Pipeline:** Runs synchronously on every user request (`POST /ask`). It embeds or analyzes the user's question, searches the index, optionally reranks results, builds the grounded prompt, calls the LLM, and returns the answer with citations.

```mermaid
flowchart LR
    subgraph Offline["Offline Ingestion Pipeline"]
        D["Raw Docs (PDF, MD, DB)"] --> E["Extract and Clean"]
        E --> C["Chunk Text"]
        C --> M1["Embedding Model"]
        M1 --> VDB[("Vector + Metadata Index")]
    end

    subgraph Online["Online Query Pipeline"]
        Q["User Question"] --> M2["Embed or Analyze Query"]
        M2 --> R["Retrieve Top-K Chunks"]
        VDB --> R
        R --> P["Assemble Grounded Prompt"]
        P --> LLM["LLM Generation"]
        LLM --> A["Answer + Source IDs"]
    end
```

### 6. RAG vs. Fine-Tuning
Beginners often ask: *"Should I fine-tune an LLM on my company docs or use RAG?"* They solve completely different problems:

| Dimension | RAG | Fine-Tuning |
| :--- | :--- | :--- |
| **Best For** | Facts, freshness, citations, private data | Style, tone, domain formatting, specialized reasoning |
| **Data Freshness** | Instant (update/delete index in seconds) | Slow & expensive (requires re-training) |
| **Permissions / ACLs (*Access Control Lists*)** | Easy (filter retrieved chunks by `tenant_id` / `role`) | Impossible (weights cannot hide facts per user) |
| **Hallucination Control** | High (grounded in retrieved context + citations) | Low (model still relies on parametric memory) |
| **Cost Profile** | Per-query retrieval + slightly longer prompts | Upfront GPU training + custom model hosting |

- **When to Combine Them:** Use **fine-tuning** to teach the model *how* to speak (e.g., concise legal-brief tone, strict custom JSON schema, medical terminology) and **RAG** to supply *what* facts to speak about (the latest case law, patient chart, or product catalog).

```mermaid
flowchart TD
    Start["Need LLM to handle domain task"] --> Q1{"Does the task require fresh, private, or citable facts?"}
    Q1 -->|Yes| Q2{"Does it also need a strict custom style, tone, or format?"}
    Q1 -->|No| Q3{"Is prompt engineering enough for style/format?"}
    Q2 -->|Yes| Both["Combine Fine-Tuning + RAG"]
    Q2 -->|No| UseRAG["Use RAG"]
    Q3 -->|Yes| Prompt["Use Prompt Engineering Only"]
    Q3 -->|No| UseFT["Use Fine-Tuning"]
```

### 7. RAG Limitations
RAG is powerful, not magic. Know its four main failure modes:
1. **Retrieval Failures:** If the retriever misses the right chunk (vocabulary mismatch, bad chunking, poor top-$k$), the LLM never sees the answer. *"You cannot generate what you did not retrieve."*
2. **Stale Index:** If your source database updates a price or policy but your ingestion pipeline hasn't re-indexed it, RAG will confidently serve outdated facts.
3. **Multi-Hop & Aggregation Limits:** Standard top-$k$ RAG struggles with questions like *"Count all contracts signed in Q3"* or *"Compare clause 4 across 50 PDFs"*, because top-$k$ only fetches a handful of snippets rather than scanning the entire dataset.
4. **"Garbage In, Garbage Out":** If ingested PDFs have garbled OCR (*Optical Character Recognition*), broken tables, or conflicting duplicate drafts, the LLM will faithfully echo that garbage.

---

## 4. How It Works Under the Hood

When `POST /ask` hits your FastAPI server, the RAG runtime performs four concrete steps:

1. **Query Representation:** The user's question (`"How many days for a refund?"`) is converted into a searchable representation—either a dense vector embedding (Chapter 2), a lexical/BM25 (*classic keyword-ranking*) query, or both.
2. **Similarity Scoring & Filtering:** The retriever compares the query against stored chunks (applying any tenant/permission filters first) and selects the top-$k$ chunks with the highest relevance scores.
3. **Context Assembly:** Your backend formats those chunks into a deterministic prompt block with explicit source identifiers (e.g., `[doc_1#c0] ...`), keeping total tokens within the LLM's context budget.
4. **Grounded Generation:** The LLM receives a strict system instruction: *"Answer using ONLY the provided context. Cite source IDs like `[doc_1#c0]`. If the context does not contain the answer, say you do not know."*

> **Deep Dive (Optional / Skim for Now):**
> Notice that RAG shifts the bottleneck from **parametric capacity** (how much the LLM memorized) to **information retrieval quality** (precision—how many retrieved chunks are relevant—and recall—how many relevant chunks were found—of the top-$k$ chunks). If your retriever achieves 95% recall in the top 5 chunks, even a smaller, cheaper LLM can produce accurate, cited answers. Conversely, if retrieval recall is 40%, upgrading to the most expensive frontier LLM will not fix the missing facts.

---

## 5. Step-by-Step Code Examples

### Example 1: Minimal In-Memory RAG Pipeline from Scratch

This self-contained script implements both stages of RAG—**Offline Ingestion** (indexing documents into token-frequency vectors) and **Online Query** (cosine similarity retrieval + grounded prompt assembly + mock/pluggable generation)—using only Python's standard library.

```python
from dataclasses import dataclass
import math
import re
from typing import Callable


@dataclass(frozen=True)
class DocumentChunk:
    chunk_id: str
    source: str
    text: str


@dataclass(frozen=True)
class RetrievedChunk:
    chunk: DocumentChunk
    score: float


def tokenize(text: str) -> list[str]:
    """Lowercase alphanumeric tokenization for lightweight lexical matching."""
    return re.findall(r"[a-z0-9]+", text.lower())


def term_frequency_vector(text: str) -> dict[str, float]:
    """Build a normalized term-frequency vector in pure Python."""
    tokens = tokenize(text)
    if not tokens:
        return {}
    counts: dict[str, float] = {}
    for token in tokens:
        counts[token] = counts.get(token, 0.0) + 1.0
    # Euclidean length (L2 norm) so we can scale the vector to unit length 1.0
    norm = math.sqrt(sum(v * v for v in counts.values()))
    return {k: v / norm for k, v in counts.items()}


def cosine_similarity(vec_a: dict[str, float], vec_b: dict[str, float]) -> float:
    """Compute cosine similarity between two sparse L2-normalized vectors."""
    # Iterate over the shorter sparse dict so lookups stay fast
    if len(vec_a) > len(vec_b):
        vec_a, vec_b = vec_b, vec_a
    return sum(val * vec_b.get(key, 0.0) for key, val in vec_a.items())


class InMemoryRAG:
    """Minimal two-stage RAG pipeline (Offline Ingestion + Online Query)."""

    def __init__(self, llm_fn: Callable[[str, str], str]) -> None:
        self._llm_fn = llm_fn
        self._index: list[tuple[DocumentChunk, dict[str, float]]] = []

    def ingest(self, chunks: list[DocumentChunk]) -> None:
        """Offline stage: vectorize and store chunks in memory."""
        for chunk in chunks:
            vec = term_frequency_vector(chunk.text)
            self._index.append((chunk, vec))

    def retrieve(self, query: str, top_k: int = 2) -> list[RetrievedChunk]:
        """Online stage 1: score all chunks and return top-k matches."""
        query_vec = term_frequency_vector(query)
        scored = [
            RetrievedChunk(chunk=chunk, score=cosine_similarity(query_vec, vec))
            for chunk, vec in self._index
        ]
        scored.sort(key=lambda item: item.score, reverse=True)
        return [item for item in scored[:top_k] if item.score > 0.0]

    def ask(self, question: str, top_k: int = 2) -> dict[str, object]:
        """Online stage 2: assemble grounded prompt and generate answer."""
        matches = self.retrieve(question, top_k=top_k)
        if not matches:
            return {
                "answer": "I do not have enough information in the knowledge base to answer that.",
                "source_ids": [],
            }

        context_lines = [
            f"[{m.chunk.chunk_id}] (source: {m.chunk.source}): {m.chunk.text}"
            for m in matches
        ]
        system_prompt = (
            "You are a factual assistant. Answer ONLY using the provided context. "
            "Cite source IDs in brackets like [doc-1#0]. If unsure, say you do not know."
        )
        user_prompt = f"Context:\n" + "\n".join(context_lines) + f"\n\nQuestion: {question}"
        answer = self._llm_fn(system_prompt, user_prompt)
        return {
            "answer": answer,
            "source_ids": [m.chunk.chunk_id for m in matches],
        }


def simple_extractive_llm(_system_prompt: str, user_prompt: str) -> str:
    """Deterministic local stand-in for an LLM call."""
    # Extract the top retrieved line as a deterministic mock answer (no API call needed)
    context_block = user_prompt.split("\n\nQuestion:")[0].replace("Context:\n", "")
    first_line = context_block.splitlines()[0]
    return f"Based on the retrieved policy: {first_line}"


if __name__ == "__main__":
    rag = InMemoryRAG(llm_fn=simple_extractive_llm)
    rag.ingest([
        DocumentChunk("refund#0", "billing_policy.md", "Annual enterprise plans are eligible for a full refund within 30 days."),
        DocumentChunk("sla#0", "sla_terms.md", "Production API uptime SLA is 99.95% measured monthly."),
        DocumentChunk("auth#0", "security.md", "All API keys expire after 90 days and must be rotated."),
    ])

    result = rag.ask("What is the refund window for enterprise plans?")
    print(result)
```

### Example 2: FastAPI `/ask` Endpoint Returning Grounded Answer + Source IDs

In a real FastAPI backend, you wire the RAG service as a dependency, validate inputs/outputs with Pydantic, and return structured citations so the frontend can render clickable source badges.

```python
from fastapi import Depends, FastAPI, HTTPException
from pydantic import BaseModel, Field


class AskRequest(BaseModel):
    question: str = Field(..., min_length=3, max_length=500)
    top_k: int = Field(default=3, ge=1, le=10)


class SourceReference(BaseModel):
    chunk_id: str
    source: str
    score: float


class AskResponse(BaseModel):
    answer: str
    source_ids: list[str]
    sources: list[SourceReference]


class KnowledgeService:
    """In-memory service stand-in for a vector-backed RAG engine."""

    def __init__(self) -> None:
        self._docs = [
            ("refund#0", "billing_policy.md", "Annual enterprise plans have a 30-day refund window."),
            ("sla#0", "sla_terms.md", "Production API uptime SLA is 99.95% per calendar month."),
            ("support#0", "support_guide.md", "Priority P1 incidents receive a 15-minute initial response."),
        ]

    def answer_question(self, question: str, top_k: int) -> AskResponse:
        q_terms = set(question.lower().split())
        scored: list[tuple[str, str, str, float]] = []
        for chunk_id, source, text in self._docs:
            d_terms = set(text.lower().replace(".", "").split())
            # Count shared words between the query and this document
            overlap = len(q_terms & d_terms)
            if overlap > 0:
                score = round(overlap / max(len(q_terms), 1), 3)
                scored.append((chunk_id, source, text, score))

        scored.sort(key=lambda item: item[3], reverse=True)
        top_matches = scored[:top_k]

        if not top_matches:
            return AskResponse(
                answer="I could not find relevant information in the knowledge base.",
                source_ids=[],
                sources=[],
            )

        best_id, _best_src, best_text, _best_score = top_matches[0]
        return AskResponse(
            answer=f"{best_text} [{best_id}]",
            source_ids=[item[0] for item in top_matches],
            sources=[
                SourceReference(chunk_id=item[0], source=item[1], score=item[3])
                for item in top_matches
            ],
        )


app = FastAPI(title="Phase 14 RAG API")
_knowledge_service = KnowledgeService()


def get_knowledge_service() -> KnowledgeService:
    return _knowledge_service


@app.post("/ask", response_model=AskResponse)
def ask_endpoint(
    payload: AskRequest,
    service: KnowledgeService = Depends(get_knowledge_service),
) -> AskResponse:
    if not payload.question.strip():
        raise HTTPException(status_code=400, detail="Question cannot be blank.")
    return service.answer_question(payload.question, payload.top_k)
```

---

## 6. Common Beginner Mistakes

1. **Treating RAG as Fine-Tuning:** Trying to fine-tune an LLM on daily-changing product docs or per-user private records. Fine-tuning bakes data into static weights and cannot enforce per-user permissions.
2. **Skipping the "Say I Don't Know" Fallback:** If retrieval returns 0 relevant chunks (or low scores) and you still ask the LLM to answer, it will fall back to guessing from parametric memory.
3. **Not Returning Source IDs:** Returning only a raw text string makes it impossible for users or automated tests to verify whether the answer actually came from your knowledge base.
4. **Dumping Entire Documents into the Prompt:** Passing 50-page PDFs instead of focused chunks blows up token cost, latency, and "lost-in-the-middle" attention degradation (LLMs tend to overlook facts buried in the middle of very long prompts).

---

## 7. Real-World Usage in FastAPI Backends

In production FastAPI applications:
- **Ingestion runs out-of-band** (e.g., an async worker triggered by `POST /documents` or a cron job) so user requests never wait for PDF parsing or embedding generation.
- **`POST /ask` stays fast and stateless**: it validates the user's `tenant_id` from auth middleware, runs retrieval filtered to that tenant, calls the LLM with a strict timeout, and logs `(question, retrieved_chunk_ids, answer, latency_ms)` for evaluation (Chapter 8).

---

## 8. Quick Cheat Sheet

| Concept | Key Takeaway |
| :--- | :--- |
| **RAG** | Retrieve external facts at query time + augment prompt + generate grounded answer |
| **LLM Limits** | Static cutoff, no private data, hallucinations without evidence |
| **Offline Ingestion** | Load → clean → chunk → embed → store in index |
| **Online Query** | Embed query → retrieve top-$k$ → assemble prompt → LLM → answer + citations |
| **RAG vs. Fine-Tuning** | RAG = facts/freshness/ACLs; Fine-tuning = style/tone/format |
| **Main Failure Modes** | Missed retrieval, stale index, multi-hop/aggregation limits, garbage in/out |

---

## 9. Practice Exercises

1. **Extend `InMemoryRAG`:** Add a `min_score: float = 0.15` threshold to `retrieve()` so weak matches are filtered out instead of polluting the prompt.
2. **Add Tenant Filtering:** Add a `tenant_id: str` field to `DocumentChunk` and `AskRequest`, and update `retrieve()` so a query from `tenant_a` can never retrieve chunks belonging to `tenant_b`.
3. **Test `/ask` with `TestClient`:** Write a `pytest` test using `fastapi.testclient.TestClient` that asserts `/ask` returns `source_ids` for a known question and an empty `source_ids` list for an out-of-scope question like `"Who won the 1998 World Cup?"`.

---

## 10. Mastery Checkpoint

You are ready for Chapter 2 when you can answer:
- [ ] What three LLM limitations does RAG directly solve?
- [ ] What happens during **Offline Ingestion** versus **Online Query**?
- [ ] Why is fine-tuning the wrong tool for enforcing per-user document permissions?
- [ ] Name three reasons a RAG system can still give a wrong answer even with a frontier LLM.

---

> **Navigation:** [← Phase 14 Home](./README.md) | [Chapter 2: Embedding Models →](./ch02-embedding-models.md)
