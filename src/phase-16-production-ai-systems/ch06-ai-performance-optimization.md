# Chapter 6: AI Performance Optimization

> **Navigation:** [← Chapter 5: Security and Governance](./ch05-security-and-governance.md) | [Phase 16 Home](./README.md) | [Chapter 7: Deployment and Scaling →](./ch07-deployment-and-scaling.md)

---

## 1. Introduction

A prototype AI endpoint that takes 8 seconds and costs \$0.06 per request feels fine for 5 test users. At 50,000 daily requests, that same endpoint burns **\$90,000/month** and creates a sluggish UI where users abandon the tab before the first word appears.

**AI Performance Optimization** is about systematically cutting **latency** (especially Time-to-First-Token, or TTFT) and **cost per request** without sacrificing accuracy. Instead of blindly swapping to a weaker model, you combine **prompt/context trimming**, **multi-tier caching** (prompt prefix, exact Redis, and tenant-scoped semantic caching), **smart model routing**, **batching**, **concurrency budgeting**, and **SSE streaming**.

---

## 2. Prerequisites

Before optimizing AI performance, you should be familiar with:
- **AI Observability** from [Chapter 3: AI Observability](./ch03-ai-observability.md) (measuring TTFT, tokens/sec, and cost per tenant).
- **Tenant isolation & guardrails** from [Chapter 5: Security and Governance](./ch05-security-and-governance.md) (so caches never leak data across tenants or **ACLs** [Access Control Lists—who is allowed to read which documents]).
- **Async Python** (`asyncio.Semaphore`, async generators, and FastAPI `StreamingResponse`).

---

## 3. Simple Point-by-Point Explanations

### 3.1 Token Optimization & Context Compression
**Analogy:** Packing only the clothes you need for a weekend trip instead of paying airline baggage fees for your entire closet.

Every input token costs money and slows down **prefill latency** (the initial pass where the model reads your entire prompt before generating the first output token):
- **Concise System Prompts & JSON Pruning:** Strip verbose instructions and prune unused metadata fields (`created_at`, `internal_uuid`, `raw_html`) from tool outputs and RAG chunks before sending them to the LLM.
- **Context Compression:** For long histories or huge RAG results, use **extractive compression** (keep only sentences/chunks above a **reranker** [a specialized scoring model that ranks retrieved chunks by relevance to the query] score) or **summary compression** (summarize older conversation turns with a cheap small model).

### 3.2 Prompt Caching (Prefix Stability)
**Analogy:** Bookmarking the first 100 pages of a manual so you don't have to re-read them every time someone asks a question from page 101.

Providers (Anthropic, OpenAI, Gemini) offer **50%–90% discounts** and faster TTFT when the **exact prefix** of your prompt repeats across requests.
- **Rule of Thumb:** Put static content first (`system prompt` -> `tool schemas` -> `shared few-shot examples` -> `cached docs`) and volatile content last (`current timestamp`, `user_id`, `latest query`). Putting `datetime.now()` on line 1 destroys prompt cache hit rates!

### 3.3 Exact Response Caching & Semantic Caching
**Analogy:** Exact caching is looking up a word in a dictionary; semantic caching is recognizing that *"How do I reset my password?"* and *"I forgot my login password, help"* need the exact same answer.

- **Exact Response Caching (Redis):** Hash `(tenant_id, model, temperature, normalized_prompt)` as the Redis key. Ideal for deterministic (`temperature=0`) queries, classification, and repeated dashboard summaries.
- **Semantic Caching (Vector Similarity):** Embed the incoming query and search a vector cache. Only return a cached answer if:
  1. It matches the exact **`tenant_id` + ACL permissions** (critical security boundary!).
  2. **Cosine similarity** (a `0.0` to `1.0` score measuring how closely two embedding vectors point in the same meaning direction) is **very high (`>= 0.95`)** so subtly different questions (*"cancel my plan"* vs. *"upgrade my plan"*) never collide.

### 3.4 Model Routing (Small vs. Large Models)
**Analogy:** Having a triage nurse handle routine checkups in 2 minutes and sending only complex cases to the specialist surgeon.

Not every prompt needs a frontier reasoning model:
- **Small, fast models** (`gpt-4o-mini`, `claude-3-5-haiku`, `gemini-2.5-flash`) handle intent classification, JSON extraction, summarization, and simple FAQs at **10x–30x lower cost** and sub-second latency.
- **Large frontier models** handle multi-step tool planning, complex code generation, and nuanced reasoning.
- A **Model Router** uses fast rules (token count, tool count, keyword/complexity signals) or a tiny classifier to route each request to the cheapest model that meets the quality bar.

### 3.5 Batching, Concurrency Limits & Streaming (TTFT)
**Analogy:** Carpooling commuters instead of sending 500 solo taxis, using traffic lights so the bridge doesn't jam, and serving appetizers immediately while the main course cooks.

- **Batching:**
  - **Online Micro-Batching:** Group concurrent embedding requests (e.g., 32 chunks at once) into a single API call.
  - **Offline Batch APIs:** For nightly evaluations, bulk document tagging, or synthetic dataset generation, use provider Batch APIs (24h **SLA** [Service-Level Agreement, guaranteed turnaround window]) for a **50% cost discount**.
- **Concurrency Limits (`asyncio.Semaphore` + Rate-Limit Budgeting):** Cap in-flight LLM calls per worker and track **RPM/TPM** (Requests Per Minute / Tokens Per Minute) budgets so burst traffic queues gracefully instead of triggering `429 Too Many Requests` storms.
- **Streaming (SSE):** Even if total generation takes 4 seconds, streaming tokens via Server-Sent Events (SSE) drops perceived **TTFT** to ~300ms.
- **Cost-Performance Trade-Offs:** Always benchmark changes against your Chapter 4 golden evals—cheaper/faster is only a win if accuracy stays above your regression gate.

> **Deep Dive (Optional / Skim for Now):**
> **Why `>= 0.95` cosine similarity for semantic caching?** At `0.85`, *"What is the refund policy for annual plans?"* and *"What is the refund policy for monthly plans?"* can score `0.89` and return the wrong policy! Always pair a strict `>= 0.95` threshold with metadata filters (`tenant_id`, `acl_groups`, `model`, `prompt_version`) and bypass semantic cache for queries containing user-specific entities, dates, or numbers.

---

## 4. How It Works Under the Hood

### Architecture 1: Multi-Tier AI Cache & Model Router Decision Flow

```mermaid
flowchart TD
    Req["Incoming Request (tenant_id + ACL + query)"] --> Trim["Prune JSON & Stabilize Prompt Prefix"]
    Trim --> Exact{"1. Redis Exact Cache Hit?"}
    Exact -- "Yes" --> FastOut["Return Cached Response (0 LLM cost)"]
    Exact -- "No" --> Sem{"2. Semantic Cache Hit (tenant + ACL, cos >= 0.95)?"}
    Sem -- "Yes" --> FastOut
    Sem -- "No" --> Router{"3. Complexity Model Router"}
    Router -- "Simple / Classification" --> Small["Small Fast Model (Flash / Mini / Haiku)"]
    Router -- "Complex / Multi-Tool" --> Large["Frontier Model (Pro / Sonnet / GPT-4o)"]
    Small --> SemGate["asyncio.Semaphore + TPM Budget"]
    Large --> SemGate
    SemGate --> Stream["SSE Stream + Write Back to Exact/Semantic Cache"]
```

### Architecture 2: Cost vs. Latency Optimization Levers

```mermaid
flowchart LR
    Levers["Optimization Levers"] --> Cost["Cost Reduction"]
    Levers --> Latency["Latency Reduction"]
    Cost --> C1["Prompt Caching (50-90% input discount)"]
    Cost --> C2["Model Routing (10-30x cheaper small models)"]
    Cost --> C3["Offline Batch APIs (50% discount)"]
    Cost --> C4["JSON Pruning & Context Compression"]
    Latency --> L1["SSE Streaming (Low TTFT)"]
    Latency --> L2["Exact & Semantic Cache (Sub-20ms hits)"]
    Latency --> L3["Small Models for Simple Tasks"]
    Latency --> L4["Micro-Batching Embeddings"]
```

---

## 5. Step-by-Step Code Examples

### Example 1: Token Pruning & Stable Prompt Prefix Builder

Trim bloated tool/RAG JSON objects and keep static instructions at the start of the prompt to maximize provider prompt caching.

```python
from typing import Any


ALLOWED_CHUNK_FIELDS = {"doc_id", "title", "snippet", "score"}


def prune_rag_chunks(raw_chunks: list[dict[str, Any]], max_chunks: int = 5) -> list[dict[str, Any]]:
    """Keep only LLM-relevant fields and top-ranked chunks to cut input tokens."""
    sorted_chunks = sorted(raw_chunks, key=lambda c: float(c.get("score", 0.0)), reverse=True)
    pruned: list[dict[str, Any]] = []
    for chunk in sorted_chunks[:max_chunks]:
        pruned.append({k: v for k, v in chunk.items() if k in ALLOWED_CHUNK_FIELDS})
    return pruned


def build_cache_friendly_messages(
    static_system_prompt: str,
    pruned_context: list[dict[str, Any]],
    user_query: str,
) -> list[dict[str, str]]:
    """Place static instructions first for prompt-prefix caching; volatile query last."""
    context_block = "\n".join(f"[{c.get('doc_id')}] {c.get('snippet', '')}" for c in pruned_context)
    return [
        {"role": "system", "content": static_system_prompt},
        {"role": "user", "content": f"Context:\n{context_block}\n\nQuestion: {user_query}"},
    ]
```

### Example 2: Tenant-Scoped Exact + Semantic Cache

Notice how both exact and semantic lookups strictly scope by `tenant_id` and `acl_scope`, and enforce a cosine similarity threshold of `>= 0.95`.

```python
import hashlib
import math
from dataclasses import dataclass


def cosine_similarity(vec_a: list[float], vec_b: list[float]) -> float:
    # Measure angle similarity between two embeddings (1.0 = identical direction, 0.0 = unrelated)
    dot = sum(a * b for a, b in zip(vec_a, vec_b))
    norm_a = math.sqrt(sum(a * a for a in vec_a))
    norm_b = math.sqrt(sum(b * b for b in vec_b))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return dot / (norm_a * norm_b)


@dataclass
class SemanticEntry:
    tenant_id: str
    acl_scope: str
    model: str
    embedding: list[float]
    response: str


class HybridAICache:
    """Two-tier tenant-isolated cache: exact hash lookup + >= 0.95 semantic similarity."""

    def __init__(self, similarity_threshold: float = 0.95) -> None:
        self.similarity_threshold = similarity_threshold
        self._exact_store: dict[str, str] = {}
        self._semantic_store: list[SemanticEntry] = []

    @staticmethod
    def _exact_key(tenant_id: str, acl_scope: str, model: str, query: str) -> str:
        # Lowercase and collapse whitespace so minor formatting differences still hit the exact cache
        normalized = " ".join(query.lower().split())
        # Hash the scoped prompt into a fixed-length, collision-safe Redis key
        digest = hashlib.sha256(f"{tenant_id}:{acl_scope}:{model}:{normalized}".encode()).hexdigest()
        return f"ai_cache:{tenant_id}:{digest}"

    def get(
        self,
        tenant_id: str,
        acl_scope: str,
        model: str,
        query: str,
        query_embedding: list[float],
    ) -> tuple[str | None, str]:
        # Tier 1: Exact match
        key = self._exact_key(tenant_id, acl_scope, model, query)
        if key in self._exact_store:
            return self._exact_store[key], "exact_hit"

        # Tier 2: Tenant + ACL + model scoped semantic match
        best_score = 0.0
        best_response: str | None = None
        for entry in self._semantic_store:
            if entry.tenant_id != tenant_id or entry.acl_scope != acl_scope or entry.model != model:
                continue
            score = cosine_similarity(query_embedding, entry.embedding)
            if score >= self.similarity_threshold and score > best_score:
                best_score = score
                best_response = entry.response

        if best_response is not None:
            return best_response, "semantic_hit"
        return None, "miss"

    def set(
        self,
        tenant_id: str,
        acl_scope: str,
        model: str,
        query: str,
        query_embedding: list[float],
        response: str,
    ) -> None:
        key = self._exact_key(tenant_id, acl_scope, model, query)
        self._exact_store[key] = response
        self._semantic_store.append(
            SemanticEntry(
                tenant_id=tenant_id,
                acl_scope=acl_scope,
                model=model,
                embedding=query_embedding,
                response=response,
            )
        )
```

### Example 3: Complexity-Based Model Router & Concurrency Limiter

Routes simple queries to a fast, low-cost model and complex reasoning/code/multi-tool queries to a frontier model, bounded by `asyncio.Semaphore`.

```python
import asyncio
from dataclasses import dataclass


@dataclass(frozen=True)
class ModelChoice:
    tier: str
    model_name: str
    estimated_cost_per_1k_tokens: float


SMALL_MODEL = ModelChoice(tier="small", model_name="gpt-4o-mini", estimated_cost_per_1k_tokens=0.00015)
LARGE_MODEL = ModelChoice(tier="large", model_name="gpt-4o", estimated_cost_per_1k_tokens=0.00250)


class ComplexityModelRouter:
    """Routes easy requests to small models and hard requests to frontier models."""

    _COMPLEX_KEYWORDS = ("architect", "debug", "refactor", "compare", "multi-step", "sql", "security")

    def route(self, query: str, requires_tools: bool = False, context_tokens: int = 0) -> ModelChoice:
        lowered = query.lower()
        is_long = len(query) > 600 or context_tokens > 4_000
        has_complex_intent = any(kw in lowered for kw in self._COMPLEX_KEYWORDS)

        if requires_tools or is_long or has_complex_intent:
            return LARGE_MODEL
        return SMALL_MODEL


class RateLimitedExecutor:
    """Caps concurrent in-flight LLM requests per worker to prevent 429 storms."""

    def __init__(self, max_concurrency: int = 20) -> None:
        self._semaphore = asyncio.Semaphore(max_concurrency)

    async def run_with_budget(self, model: ModelChoice, prompt: str) -> str:
        async with self._semaphore:
            await asyncio.sleep(0.01)  # Simulated async provider call
            return f"[{model.model_name}] Answer for: {prompt[:60]}"
```

---

## 6. Common Beginner Mistakes

1. **Sharing a semantic cache across tenants or ACLs:** If Tenant A asks *"What is our Q4 revenue?"* and Tenant B asks the same question, a global semantic cache leaks confidential financials across tenants!
2. **Setting the semantic cache threshold too low (`0.80`):** Low thresholds cause false cache hits on opposite questions (e.g., *"enable MFA"* vs. *"disable MFA"*). Keep it at `>= 0.95`.
3. **Putting timestamps or `request_id` at the top of the system prompt:** Even one changing character at byte 0 invalidates provider prompt caching for the entire prompt.
4. **Using `asyncio.gather()` over 500 prompts without a semaphore:** Firing 500 concurrent requests instantly trips provider RPM/TPM rate limits and triggers cascading retries.

---

## 7. Real-World Usage in FastAPI Backends

Here is a complete FastAPI router combining the **HybridAICache**, **ComplexityModelRouter**, **RateLimitedExecutor**, and **SSE streaming** for fast TTFT:

```python
import asyncio
from collections.abc import AsyncIterator
from fastapi import APIRouter, Header
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

router = APIRouter(prefix="/v1/optimized", tags=["performance"])

_cache = HybridAICache(similarity_threshold=0.95)
_router = ComplexityModelRouter()
_executor = RateLimitedExecutor(max_concurrency=20)


class OptimizeQueryRequest(BaseModel):
    query: str
    embedding: list[float]
    requires_tools: bool = False


@router.post("/ask")
async def ask_optimized(
    body: OptimizeQueryRequest,
    # In production, derive tenant_id and acl_scope from a verified JWT/auth dependency (per Ch 5), not raw headers
    x_tenant_id: str = Header(..., alias="X-Tenant-Id"),
    x_acl_scope: str = Header("default", alias="X-Acl-Scope"),
) -> dict[str, str]:
    model_choice = _router.route(body.query, requires_tools=body.requires_tools)

    cached, cache_status = _cache.get(
        tenant_id=x_tenant_id,
        acl_scope=x_acl_scope,
        model=model_choice.model_name,
        query=body.query,
        query_embedding=body.embedding,
    )
    if cached is not None:
        return {"answer": cached, "model": model_choice.model_name, "cache": cache_status}

    answer = await _executor.run_with_budget(model_choice, body.query)
    _cache.set(
        tenant_id=x_tenant_id,
        acl_scope=x_acl_scope,
        model=model_choice.model_name,
        query=body.query,
        query_embedding=body.embedding,
        response=answer,
    )
    return {"answer": answer, "model": model_choice.model_name, "cache": "miss"}


@router.post("/stream")
async def stream_optimized(body: OptimizeQueryRequest) -> StreamingResponse:
    model_choice = _router.route(body.query, requires_tools=body.requires_tools)

    async def event_stream() -> AsyncIterator[str]:
        words = (await _executor.run_with_budget(model_choice, body.query)).split(" ")
        for word in words:
            # SSE (Server-Sent Events) requires each event to start with "data: " and end with a blank line ("\n\n")
            yield f"data: {word}\n\n"
            await asyncio.sleep(0.01)
        yield "data: [DONE]\n\n"

    return StreamingResponse(event_stream(), media_type="text/event-stream")
```

---

## 8. Quick Cheat Sheet

| Optimization Lever | Primary Benefit | Key Guardrail / Rule |
| :--- | :--- | :--- |
| **JSON Pruning & Compression** | Fewer input tokens & lower prefill latency | Keep only fields the LLM needs |
| **Prompt Caching** | 50%–90% input discount + faster TTFT | Keep static prefix identical across calls |
| **Exact Redis Cache** | Sub-10ms response, \$0 LLM cost | Scope key by `tenant_id`, `acl`, `model`, `params` |
| **Semantic Cache** | Catches rephrased repeat queries | Require `tenant_id` + ACL match & cosine `>= 0.95` |
| **Model Routing** | 10x–30x savings on easy queries | Validate routing against golden evals |
| **Batching & Semaphores** | 50% offline discount & zero `429` storms | Use `asyncio.Semaphore` + Batch APIs for async jobs |
| **SSE Streaming** | Cuts perceived TTFT to ~300ms | Stream tokens incrementally to client |

---

## 9. Practice Exercises

1. **Micro-Batching Embeddings:** Write an async `EmbeddingBatcher` class that buffers incoming texts for up to `25ms` or `32` items (whichever comes first) before making a single batched embedding call.
2. **Cache-Bypass Rules:** Update `HybridAICache.get()` so queries containing time-sensitive words (`"today"`, `"now"`, `"latest"`) bypass both exact and semantic caches.
3. **Router Evaluation:** Using the golden dataset pattern from [Chapter 4](./ch04-ai-evaluation-infrastructure.md), compare accuracy and total cost of routing 100% of queries to `LARGE_MODEL` vs. using `ComplexityModelRouter`.

---

## 10. Mastery Checkpoint

Before moving to Chapter 7, confirm you can answer:
- Why does putting `datetime.now()` at the top of a system prompt break provider prompt caching?
- What two security and accuracy guards must every semantic cache enforce?
- How does `asyncio.Semaphore` protect your FastAPI backend during traffic spikes?
- When should you choose an offline Batch API instead of real-time SSE streaming?
