# Chapter 6: RAG Pipeline

> **Navigation:** [← Chapter 5: Retrieval Engineering](./ch05-retrieval-engineering.md) | [Phase 14 Home](./README.md) | [Chapter 7: Advanced RAG →](./ch07-advanced-rag.md)

---

## 1. Introduction

In Chapters 2–5, you built the individual pieces of a RAG system: embeddings, document chunking, `pgvector` storage, hybrid retrieval, and reranking. Now it is time to wire them together into a single, reliable **end-to-end RAG pipeline** inside FastAPI.

Many beginners reach straight for a heavy orchestration framework on day one—and quickly get stuck debugging opaque abstractions when the LLM hallucinates citations, drops half the context, or streams broken tokens. In this chapter, you will build a **framework-free RAG pipeline** in pure Python + FastAPI + Pydantic, learn how to assemble context without losing information in the middle, enforce strict grounding rules, validate every citation before it reaches the user, and understand when libraries like LangChain, LlamaIndex, or Haystack actually help.

---

## 2. Prerequisites

Before starting this chapter, you should be comfortable with:
- **Chapters 3–5:** Chunking, `pgvector` + SQLAlchemy, hybrid search (BM25 + dense + RRF), and cross-encoder reranking.
- **FastAPI & Streaming:** Async endpoints, `StreamingResponse`, Server-Sent Events (SSE), and Pydantic v2 models.

---

## 3. Simple Point-by-Point Explanations

### 1. The End-to-End Pipeline Stages
Every production RAG system has two distinct pipelines:
- **Offline / Ingestion Pipeline:**
  1. **Document ingestion:** Extract text, clean noise, attach metadata (`doc_id`, `tenant_id`, `title`, `url`), and split into chunks.
  2. **Index creation:** Compute embeddings (and `tsvector` / BM25 indexes) and store chunks in `pgvector` / PostgreSQL.
- **Online / Query Pipeline:**
  3. **Query processing:** Clean, rewrite, or expand the user's question (e.g., resolving pronouns).
  4. **Retrieval:** Run hybrid search (dense + BM25 + metadata filters) to fetch `top_k` candidates (e.g., 20–50).
  5. **Reranking:** Score `[query, chunk]` pairs with a cross-encoder and keep the `top_n` (e.g., 5–8).
  6. **Context assembly:** Deduplicate, enforce a token budget, order strategically, and format into structured XML.
  7. **Prompt construction:** Combine system instructions (grounding rules) with the assembled context and user question.
  8. **LLM generation:** Stream tokens back to the client via FastAPI SSE.
  9. **Source attribution & citation validation:** Verify that every `[doc_id]` cited by the LLM actually exists in the retrieved chunks!

**Everyday Analogy:** Think of a courtroom trial. **Ingestion** is organizing all case files into an indexed evidence room weeks before trial. **Retrieval + Reranking** is a paralegal pulling the 5 most relevant pages when a question is asked. **Context assembly** is arranging those pages neatly in a binder. **Prompt construction + LLM generation** is the lawyer answering *only* from the binder, and **Citation validation** is the judge checking that every exhibit number the lawyer mentions is actually in the binder.

### 2. Context Assembly: Ordering, Deduplication, Token Budget & "Lost in the Middle"
Once you have your `top_n` reranked chunks, do **not** just `"\n".join(chunks)`!
- **Deduplication:** Adjacent chunks with overlap (e.g., `chunk_4` and `chunk_5`) or duplicate copies of the same document waste precious context tokens. Remove near-duplicates before counting tokens.
- **Token budget:** Reserve tokens for the system prompt, user question, and expected output (e.g., `max_context_tokens = 3000`). Stop adding chunks once the budget is full—never silently truncate mid-sentence!
- **"Lost in the Middle" placement:** Research shows LLMs pay the strongest attention to the **beginning** and **end** of the prompt, and often miss facts buried in the middle. Instead of sorting strictly `[1, 2, 3, 4, 5]` (where #5 is at the end and #2–#4 are in the middle), place the highest-ranked chunks at the **start and end** (`[1, 3, 5, 4, 2]`).
- **XML `<context><doc id="...">` formatting:** Wrapping each chunk in explicit XML tags gives the LLM clear boundaries and an unambiguous `id` to cite.

### 3. Prompt Construction & Strict Grounding
Your system prompt must set an explicit boundary:
- *"Answer ONLY using the facts inside `<context>`. Do not use outside knowledge."*
- *"Cite every claim using `[doc_id]` matching the `<doc id="...">` attribute."*
- *"If the `<context>` does not contain enough information to answer, reply: `I don't know based on the provided documents.`"*

### 4. Source Attribution & Citation Validation
LLMs sometimes **hallucinate citations**—for example, inventing `[doc_99]` when only `doc_1` through `doc_5` were retrieved, or citing `doc_2` for a claim that isn't supported.
- **Citation validation** extracts all `[doc_id]` markers from the LLM's output using regex and verifies via Pydantic that every cited ID is in the set of `retrieved_ids`.
- If an invalid citation appears, you can strip/flag it, retry generation, or mark the response as `unverified` before returning the final source metadata.

### 5. Framework-Free Python vs. Orchestration Libraries
Libraries like **LangChain**, **LlamaIndex**, and **Haystack** offer pre-built connectors, text splitters, and chain abstractions.
- **When they help:** Rapid prototyping, connecting to 20+ third-party SaaS data sources (Notion, Slack, Confluence) via community loaders, or standardizing interfaces across many experiments.
- **When they add magic:** In production FastAPI backends, deep inheritance hierarchies and implicit prompt templates hide *what exact string* was sent to the LLM, make async SQLAlchemy/`pgvector` session management awkward, and complicate custom SSE streaming or per-tenant ACL (Access Control List) checks.
- **Rule of thumb:** Build your core pipeline in **pure Python + FastAPI + SQLAlchemy/`pgvector`** first (~150 lines of readable code). Once you understand every byte flowing through it, you can selectively adopt a loader or tool if it saves real time.

---

## 4. How It Works Under the Hood

### End-to-End Framework-Free RAG Pipeline

```mermaid
flowchart LR
    U["User Query"] --> QP["Query Processing"]
    QP --> RET["Hybrid Retrieval (pgvector + BM25)"]
    RET --> RER["Cross-Encoder Reranker"]
    RER --> ASM["Context Assembler (Dedup, Budget, Lost-in-Middle, XML)"]
    ASM --> PRM["Grounding Prompt Builder"]
    PRM --> LLM["LLM Stream (SSE)"]
    LLM --> VAL["Citation Validator (Regex + Pydantic)"]
    VAL --> OUT["FastAPI Response + Verified Sources"]
```

### Citation Validation Flow

```mermaid
flowchart TD
    RAW["LLM Generated Answer"] --> REGEX["Extract Citations via Regex"]
    REGEX --> CHECK{"All IDs in retrieved_ids?"}
    CHECK -- "Yes" --> MAP["Map IDs to Source Metadata"]
    MAP --> PASS["Return Verified Answer + Citations"]
    CHECK -- "No" --> FLAG["Flag Invalid IDs / Retry or Strip"]
    FLAG --> WARN["Return Answer with Warning or Fallback"]
```

> **Deep Dive (Optional / Skim for Now): Streaming + Citation Validation**
> When streaming tokens over Server-Sent Events (`text/event-stream`), the user sees words before the full response finishes. How do you validate citations while streaming?
> 1. **Stream text tokens immediately** as `event: token` so Time-To-First-Token (TTFT) stays under ~300ms.
> 2. **Buffer the full text** on the server as chunks arrive.
> 3. Once the LLM finishes (`[DONE]`), run the **Citation Validator** on the complete text and emit a final `event: sources` payload containing verified `sources`, `invalid_citations` (if any), and `is_verified: bool`. The frontend can then render clickable footnotes or show a subtle unverified warning!

---

## 5. Step-by-Step Code Examples

### Example 1: Context Assembler, Grounding Prompt & Citation Validator

This standalone module implements deduplication, token budgeting, "Lost in the Middle" reordering, XML formatting, prompt construction, and Pydantic-backed citation validation—with zero framework dependencies.

```python
import re
from typing import Iterable
from pydantic import BaseModel, Field


class RetrievedChunk(BaseModel):
    doc_id: str
    title: str
    url: str | None = None
    content: str
    score: float


class CitationReport(BaseModel):
    cited_ids: list[str]
    valid_ids: list[str]
    invalid_ids: list[str]
    is_valid: bool


def estimate_tokens(text: str) -> int:
    """Fast heuristic (~4 chars/token) when tiktoken isn't required."""
    return max(1, len(text) // 4)


def reorder_lost_in_middle(chunks: list[RetrievedChunk]) -> list[RetrievedChunk]:
    """Place highest-ranked chunks at the start and end; weaker ones in the middle."""
    if len(chunks) <= 2:
        return chunks
    left: list[RetrievedChunk] = []
    right: list[RetrievedChunk] = []
    # Interleave even/odd ranks so top chunks sit at the start and end (reversed)
    for idx, chunk in enumerate(chunks):
        if idx % 2 == 0:
            left.append(chunk)
        else:
            right.append(chunk)
    return left + list(reversed(right))


class ContextAssembler:
    def __init__(self, max_tokens: int = 3000) -> None:
        self.max_tokens = max_tokens

    def assemble(self, chunks: list[RetrievedChunk]) -> tuple[str, list[RetrievedChunk]]:
        seen_signatures: set[str] = set()
        selected: list[RetrievedChunk] = []
        used_tokens = 0

        for chunk in chunks:
            # Simple normalization to catch exact/near-duplicate content
            signature = " ".join(chunk.content.lower().split())[:200]
            if signature in seen_signatures:
                continue

            formatted = (
                f'<doc id="{chunk.doc_id}" title="{chunk.title}">\n'
                f"{chunk.content.strip()}\n"
                f"</doc>"
            )
            cost = estimate_tokens(formatted)
            if used_tokens + cost > self.max_tokens:
                break

            seen_signatures.add(signature)
            selected.append(chunk)
            used_tokens += cost

        ordered = reorder_lost_in_middle(selected)
        xml_blocks = [
            f'<doc id="{c.doc_id}" title="{c.title}">\n{c.content.strip()}\n</doc>'
            for c in ordered
        ]
        context_xml = "<context>\n" + "\n".join(xml_blocks) + "\n</context>"
        return context_xml, selected


def build_rag_prompt(query: str, context_xml: str) -> tuple[str, str]:
    system_prompt = (
        "You are a precise knowledge assistant. Follow these rules strictly:\n"
        "1. Answer ONLY using the facts inside <context>.\n"
        "2. Cite every factual claim inline using [doc_id] matching the <doc id=\"...\"> tag.\n"
        "3. If the answer is not in <context>, reply exactly: "
        "\"I don't know based on the provided documents.\"\n"
        "4. Never invent document IDs or extrapolate beyond the text."
    )
    user_prompt = f"{context_xml}\n\nQuestion: {query}"
    return system_prompt, user_prompt


# Match [doc_id] tokens, including colons/dots for page or section IDs (e.g. [doc_1:p3])
CITATION_PATTERN = re.compile(r"\[([a-zA-Z0-9_\-:.]+)\]")


def validate_citations(
    answer: str,
    retrieved_chunks: Iterable[RetrievedChunk],
) -> CitationReport:
    allowed_ids = {c.doc_id for c in retrieved_chunks}
    found = CITATION_PATTERN.findall(answer)
    # Deduplicate while preserving first-seen order (dict.fromkeys keeps insertion order)
    cited_ids = list(dict.fromkeys(found))
    valid_ids = [cid for cid in cited_ids if cid in allowed_ids]
    invalid_ids = [cid for cid in cited_ids if cid not in allowed_ids]

    return CitationReport(
        cited_ids=cited_ids,
        valid_ids=valid_ids,
        invalid_ids=invalid_ids,
        is_valid=len(invalid_ids) == 0,
    )


if __name__ == "__main__":
    sample_chunks = [
        RetrievedChunk(
            doc_id="pol_12",
            title="Refund Policy",
            content="Customers can request a full refund within 30 days of purchase.",
            score=0.92,
        ),
        RetrievedChunk(
            doc_id="pol_18",
            title="Shipping SLA",
            content="Standard shipping takes 3-5 business days.",
            score=0.78,
        ),
    ]
    assembler = ContextAssembler(max_tokens=1500)
    xml_ctx, kept = assembler.assemble(sample_chunks)
    sys_p, usr_p = build_rag_prompt("What is the refund window?", xml_ctx)
    print(usr_p)

    fake_llm_answer = "You can request a refund within 30 days [pol_12] or 60 days [pol_99]."
    report = validate_citations(fake_llm_answer, kept)
    print("Citation Report:", report.model_dump())
```

### Example 2: Framework-Free `RAGPipeline` + FastAPI `/query` & SSE Streaming

This example wires `RAGPipeline` into a FastAPI app with both a standard JSON `/query` endpoint and an SSE `/query/stream` endpoint. Notice how every stage is explicit, async, and easy to log or test.

```python
import json
from typing import AsyncIterator, Protocol
from fastapi import Depends, FastAPI, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field


class Retriever(Protocol):
    async def search(self, query: str, tenant_id: str, top_k: int) -> list[RetrievedChunk]: ...


class Reranker(Protocol):
    async def rerank(
        self, query: str, chunks: list[RetrievedChunk], top_n: int
    ) -> list[RetrievedChunk]: ...


class LLMClient(Protocol):
    async def generate(self, system_prompt: str, user_prompt: str) -> str: ...
    async def stream(self, system_prompt: str, user_prompt: str) -> AsyncIterator[str]: ...


class QueryRequest(BaseModel):
    query: str = Field(min_length=2, max_length=1000)
    tenant_id: str
    top_k: int = Field(default=20, ge=1, le=100)
    top_n: int = Field(default=5, ge=1, le=20)


class SourceOut(BaseModel):
    doc_id: str
    title: str
    url: str | None = None
    score: float


class QueryResponse(BaseModel):
    answer: str
    sources: list[SourceOut]
    citation_report: CitationReport


class RAGPipeline:
    def __init__(
        self,
        retriever: Retriever,
        reranker: Reranker,
        llm: LLMClient,
        max_context_tokens: int = 3000,
    ) -> None:
        self.retriever = retriever
        self.reranker = reranker
        self.llm = llm
        self.assembler = ContextAssembler(max_tokens=max_context_tokens)

    async def _prepare_prompt(
        self, req: QueryRequest
    ) -> tuple[str, str, list[RetrievedChunk]]:
        clean_query = req.query.strip()
        candidates = await self.retriever.search(
            query=clean_query, tenant_id=req.tenant_id, top_k=req.top_k
        )
        if not candidates:
            return "", "", []

        reranked = await self.reranker.rerank(
            query=clean_query, chunks=candidates, top_n=req.top_n
        )
        context_xml, kept = self.assembler.assemble(reranked)
        system_prompt, user_prompt = build_rag_prompt(clean_query, context_xml)
        return system_prompt, user_prompt, kept

    async def run(self, req: QueryRequest) -> QueryResponse:
        system_prompt, user_prompt, kept = await self._prepare_prompt(req)
        if not kept:
            return QueryResponse(
                answer="I don't know based on the provided documents.",
                sources=[],
                citation_report=CitationReport(
                    cited_ids=[], valid_ids=[], invalid_ids=[], is_valid=True
                ),
            )

        answer = await self.llm.generate(system_prompt, user_prompt)
        report = validate_citations(answer, kept)
        if not report.is_valid:
            # Strip fabricated citations or handle via retry/logging
            for bad_id in report.invalid_ids:
                answer = answer.replace(f"[{bad_id}]", "")

        sources = [
            SourceOut(doc_id=c.doc_id, title=c.title, url=c.url, score=c.score)
            for c in kept
            if c.doc_id in report.valid_ids
        ]
        return QueryResponse(answer=answer.strip(), sources=sources, citation_report=report)

    async def run_stream(self, req: QueryRequest) -> AsyncIterator[str]:
        system_prompt, user_prompt, kept = await self._prepare_prompt(req)
        if not kept:
            payload = {"type": "token", "text": "I don't know based on the provided documents."}
            # SSE (Server-Sent Events) framing requires "data: <json>\n\n" per event
            yield f"data: {json.dumps(payload)}\n\n"
            empty_report = CitationReport(
                cited_ids=[], valid_ids=[], invalid_ids=[], is_valid=True
            ).model_dump()
            yield f"data: {json.dumps({'type': 'done', 'sources': [], 'citation_report': empty_report})}\n\n"
            return

        buffer: list[str] = []
        async for token in self.llm.stream(system_prompt, user_prompt):
            buffer.append(token)
            yield f"data: {json.dumps({'type': 'token', 'text': token})}\n\n"

        full_answer = "".join(buffer)
        report = validate_citations(full_answer, kept)
        sources = [
            {"doc_id": c.doc_id, "title": c.title, "url": c.url, "score": c.score}
            for c in kept
            if c.doc_id in report.valid_ids
        ]
        yield f"data: {json.dumps({'type': 'done', 'sources': sources, 'citation_report': report.model_dump()})}\n\n"


app = FastAPI(title="Framework-Free RAG Service")


def get_pipeline() -> RAGPipeline:
    # In production, inject real pgvector retriever, cross-encoder, and OpenAI/Gemini client
    raise HTTPException(
        status_code=501,
        detail="Wire concrete Retriever, Reranker, and LLMClient here",
    )


@app.post("/query", response_model=QueryResponse)
async def query_endpoint(
    req: QueryRequest,
    pipeline: RAGPipeline = Depends(get_pipeline),
) -> QueryResponse:
    return await pipeline.run(req)


@app.post("/query/stream")
async def query_stream_endpoint(
    req: QueryRequest,
    pipeline: RAGPipeline = Depends(get_pipeline),
) -> StreamingResponse:
    return StreamingResponse(
        pipeline.run_stream(req),
        media_type="text/event-stream",
        # Disable Nginx/proxy response buffering so SSE tokens stream immediately
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
```

---

## 6. Common Beginner Mistakes

1. **Passing raw `top_k = 20` chunks directly to the LLM:** Without reranking and a token budget, you waste money, slow down Time-To-First-Token, and trigger "Lost in the Middle" misses.
2. **Skipping citation validation:** Trusting `[doc_id]` strings blindly lets hallucinated source links slip into your UI, destroying user trust.
3. **Forgetting `X-Accel-Buffering: no` on SSE endpoints:** Nginx and reverse proxies buffer SSE responses by default, making your "streaming" endpoint appear frozen until generation finishes.
4. **Adopting a heavy framework before understanding the basics:** Wrapping SQLAlchemy + `pgvector` inside opaque framework chains makes debugging `tenant_id` leaks or prompt regressions 5x harder.

---

## 7. Real-World Usage in FastAPI Backends

In production FastAPI services:
- **Dependency injection (`Depends`):** Keep a single `AsyncEngine` / `pgvector` pool and a shared HTTP client (`httpx.AsyncClient`) on `app.state`, injected into `RAGPipeline` per request.
- **Observability:** Log `query_id`, `retrieved_ids`, `reranked_ids`, `token_count`, `invalid_citations`, and latency per stage (`retrieve_ms`, `rerank_ms`, `ttft_ms`) as structured JSON.
- **Graceful fallback:** If `candidates` is empty or below your similarity threshold, **short-circuit before calling the LLM**—saving 100% of generation cost and guaranteeing zero hallucination on out-of-domain queries.

---

## 8. Quick Cheat Sheet

| Stage | Goal | Key Technique |
| :--- | :--- | :--- |
| **Ingestion & Index** | Clean, searchable chunks | Metadata + `pgvector` + `tsvector` |
| **Query & Retrieve** | High recall (`k = 20..50`) | Query rewrite + hybrid RRF |
| **Rerank** | High precision (`n = 5..8`) | Cross-encoder (`bge-reranker` / Cohere) |
| **Context Assembly** | Fit budget & maximize attention | Dedup + token cap + Lost-in-Middle + XML |
| **Prompt & Generate** | Grounded, low-latency answer | Strict `<context>` rule + FastAPI SSE |
| **Validate Citations** | Zero fake references | Regex extract + Pydantic `allowed_ids` check |

---

## 9. Practice Exercises

1. **Token-Exact Budgeting:** Replace `estimate_tokens()` in `ContextAssembler` with `tiktoken` (or your model's tokenizer) and write a unit test proving `used_tokens <= max_tokens`.
2. **Strict Citation Retry:** Modify `RAGPipeline.run()` so that if `report.is_valid` is `False`, it logs a warning and performs one corrective LLM call asking it to remove unsupported citations.
3. **SSE Client Test:** Write a small `httpx` async script (or FastAPI `TestClient`) using a mock `Retriever`, `Reranker`, and `LLMClient` to verify `/query/stream` emits `token` events followed by a `done` event with verified `sources`.

---

## 10. Mastery Checkpoint

Before moving to Chapter 7, make sure you can answer:
- [ ] Why should we reorder reranked chunks (`[1, 3, 5, 4, 2]`) instead of sending them in strict descending order?
- [ ] How does XML `<doc id="...">` formatting + regex/Pydantic validation prevent hallucinated citations?
- [ ] Why is building a framework-free FastAPI + `pgvector` pipeline recommended before adopting LangChain or LlamaIndex?
- [ ] How do you validate citations when streaming tokens over SSE?
