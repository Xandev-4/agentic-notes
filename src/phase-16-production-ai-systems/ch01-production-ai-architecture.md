# Chapter 1: Production AI Architecture

> **Navigation:** [← Phase 16 Home](./README.md) | [Chapter 2: AI Workload Management →](./ch02-ai-workload-management.md)

---

## 1. Introduction

In Phases 13–15, you built LLM integrations, RAG pipelines, and tool-using agents. In a prototype, all of that often lives inside a single FastAPI route handler: you validate the request, embed a query, call OpenAI directly, run a loop, and return JSON.

In production, that prototype breaks quickly:
- **Provider lock-in & outages:** If OpenAI returns `429 Rate Limit` or `503 Service Unavailable`, your entire product goes down.
- **No cost control:** One noisy customer can burn \$5,000 of tokens over a weekend because every endpoint shares one raw API key.
- **Fat routers:** Mixing SQL queries, vector search, prompt templates, and agent loops inside `@router.post("/chat")` makes testing and refactoring painful.
- **Data leaks across customers:** Forgetting a single `WHERE tenant_id = ...` in a vector search or Redis cache leaks Customer A's private PDFs to Customer B.

This chapter shows how to structure a **production AI backend** with FastAPI: clean service layers, an **LLM Gateway** (both LiteLLM proxy and custom FastAPI gateway patterns), unified PostgreSQL + `pgvector` + Redis + S3 storage, and strict multi-tenant isolation from HTTP middleware down to S3 object prefixes.

---

## 2. Prerequisites

Before starting this chapter, you should be comfortable with:
- FastAPI routers, Pydantic v2 schemas, middleware, and `Depends(...)` dependency injection.
- Async Python (`async def`, `await`, `httpx.AsyncClient`).
- Relational databases (PostgreSQL + SQLAlchemy) and vector search (`pgvector` basics from Phase 14).
- Redis basics and object storage concepts (S3/R2 buckets and presigned URLs—temporary, signed upload/download links).

---

## 3. Simple Point-by-Point Explanations

### 3.1 AI Backend Architecture & Clean Service Layers
Think of a busy restaurant:
- **FastAPI Routers** are the **waiters**: they take the order (validate HTTP/Pydantic), check your table number (`tenant_id`), hand the ticket to the kitchen, and bring back the plate. They never cook.
- **Application Service Layer** is the **expediter**: it coordinates billing, user permissions, saving conversation history, and deciding whether a request needs RAG or an agent.
- **RAG Service Layer** is the **pantry & prep station**: it retrieves, filters, and reranks tenant-scoped document chunks.
- **Agent Service Layer** is the **head chef**: it runs multi-step reasoning, tool calls, and safety checks.
- **Model Provider Abstraction / LLM Gateway** is the **utility & supplier hub**: it routes requests to OpenAI, Anthropic, Gemini, or local vLLM, tracks budgets, and swaps suppliers automatically if one goes down.

### 3.2 Model Provider Abstraction & LLM Gateway
**Analogy:** A universal power adapter with surge protection—your appliances plug into one standard socket, even if the wall voltage or power supplier changes behind the scenes.

Calling `openai.AsyncOpenAI()` directly in 15 places couples your app to one vendor's SDK, error types, and rate limits.
- **Model Provider Abstraction** puts a unified Python interface (`complete()`, `stream()`, `embed()`) in front of multiple providers.
- **LLM Gateway** takes that one step further by centralizing **authentication (virtual keys)**, **per-tenant budgets**, **rate limiting**, **routing**, **fallbacks**, and **telemetry** in one place—either as a standalone proxy (like **LiteLLM Proxy**) or as an internal **FastAPI Gateway** service.

### 3.3 Database Architecture (PostgreSQL + `pgvector`)
**Analogy:** Keeping your customer ledger, filing cabinet index, and sticky-note checkpoints inside one bank vault instead of three separate buildings.

Instead of running three separate databases for users, vectors, and agent checkpoints on day one, production AI teams often start with **PostgreSQL + `pgvector`**:
- **OLTP (Online Transaction Processing — everyday app data) tables:** `tenants`, `users`, `conversations`, `messages`, `ai_jobs`, `usage_ledger`.
- **Vector tables:** `document_chunks` with `embedding vector(1536)` and HNSW/IVFFlat (fast approximate vector search) indexes.
- **Checkpoints:** `agent_checkpoints` storing serialized step state in `JSONB`.
Having all three in one ACID (all-or-nothing, reliable) database lets you join vector search results with permissions and update job state in a single transaction.

### 3.4 Queue Architecture (Redis + Arq/Celery)
**Analogy:** A restaurant kitchen ticket rail—waiters clip long orders onto the rail and walk away, while line cooks pick them up one by one without blocking the front door.

Document ingestion (parsing 200-page PDFs, chunking, embedding) and multi-step agent runs take 30 seconds to 10 minutes. **Redis + Arq** (async-native, great with FastAPI) or **Celery** (mature, ecosystem-rich) moves heavy work off the HTTP request thread into background workers. Redis also powers rate-limit counters, response caches, and cooperative cancellation flags.

### 3.5 Storage Architecture (S3 / Cloudflare R2 + Presigned URLs)
**Analogy:** Instead of handing a 50-pound suitcase to a receptionist to carry to the warehouse, the receptionist hands you a one-time warehouse pass (**presigned URL**) so you drop it off directly.

Never store 50 MB PDFs or audio files inside PostgreSQL `BYTEA` (raw binary blob) columns or stream them through FastAPI memory.
- Store raw uploads, parsed markdown, and generated artifacts in **S3 or R2**.
- Issue short-lived **presigned URLs** (temporary, signed upload/download links) so clients upload directly to S3/R2, then send FastAPI only the `object_key` to enqueue processing.

### 3.6 Multi-Tenant Systems (`tenant_id` Everywhere)
**Analogy:** Apartment mailboxes—every tenant lives in the same building, but every letter, package, and storage locker is labeled with an apartment number (`tenant_id`) so mail never crosses doors.

In B2B AI SaaS, every piece of state must carry `tenant_id`:
- **PostgreSQL:** `tenant_id` column + composite indexes `(tenant_id, ...)` + optional Row-Level Security (RLS — database-enforced per-tenant row filtering).
- **Vector Index (`pgvector`):** Every similarity query filters `WHERE tenant_id = :tenant_id` (or uses partitioned/partial indexes).
- **Redis:** Every key is prefixed: `t:{tenant_id}:budget:{month}`, `t:{tenant_id}:cache:{hash}`.
- **S3/R2:** Every object key is prefixed: `tenants/{tenant_id}/documents/{doc_id}/raw.pdf`.

---

## 4. How It Works Under the Hood

### 4.1 Full Production AI Platform Architecture

Here is how all components fit together in a production FastAPI AI platform:

```mermaid
flowchart TB
    Client["Web / Mobile / API Client"] -->|HTTPS + JWT / Virtual Key| Edge["API Edge & Tenant Middleware"]
    Client -->|Direct Upload via Presigned URL| S3["S3 / R2 Object Storage"]

    Edge --> Router["FastAPI Routers (Thin HTTP Layer)"]
    Router --> AppSvc["Application Service Layer"]

    AppSvc --> RAGSvc["RAG Service Layer"]
    AppSvc --> AgentSvc["Agent Service Layer"]
    AppSvc --> Queue["Redis + Arq/Celery Queue"]

    RAGSvc --> Gateway["LLM Gateway (LiteLLM / FastAPI)"]
    AgentSvc --> Gateway
    Worker["Background AI Workers"] --> RAGSvc
    Worker --> AgentSvc
    Queue --> Worker

    Gateway -->|Primary| OpenAI["OpenAI API"]
    Gateway -->|Fallback| Anthropic["Anthropic API"]
    Gateway -->|Local / Private| vLLM["vLLM / Self-Hosted"]

    AppSvc --> PG["PostgreSQL + pgvector (OLTP + Vectors + Checkpoints)"]
    RAGSvc --> PG
    AgentSvc --> PG
    Worker --> S3
    Gateway --> Redis["Redis (Budgets, Rate Limits, Cache)"]
```

### 4.2 Custom FastAPI LLM Gateway vs. LiteLLM Proxy

When building an LLM Gateway, you have two main architectural choices:

1. **LiteLLM Proxy (Off-the-Shelf Sidecar/Service):**
   - Exposes an OpenAI-compatible `/v1/chat/completions` endpoint.
   - Supports 100+ providers, virtual keys (`sk-lt-...`), per-key budgets, fallbacks, and Spend Logs out of the box.
   - **Best when:** You want fast time-to-market, standard OpenAI schema, and built-in admin UI/virtual keys.

2. **Custom FastAPI LLM Gateway (In-House Service or Module):**
   - You own the routing, custom tenant billing rules (e.g., credit packs, tiered quotas), custom PII redaction hooks, and proprietary fallbacks.
   - **Best when:** You need tight integration with your own PostgreSQL `tenants` / `usage_ledger` tables, custom auth claims, or specialized routing logic.

```mermaid
sequenceDiagram
    participant App as "Agent / RAG Service"
    participant MW as "Gateway Auth & Budget Middleware"
    participant GW as "LLMGateway Router"
    participant Redis as "Redis Budget & Rate Counter"
    participant P1 as "Primary Provider (OpenAI)"
    participant P2 as "Fallback Provider (Anthropic)"

    App->>MW: "POST /v1/complete (X-Virtual-Key, model_tier='smart')"
    MW->>Redis: "Check key validity & remaining tenant budget"
    Redis-->>MW: "OK ($42.10 remaining)"
    MW->>GW: "Forward request with tenant_id"
    GW->>P1: "Call primary model (gpt-4o)"
    P1-->>GW: "429 RateLimitError"
    GW->>P2: "Automatic fallback (claude-3-5-sonnet)"
    P2-->>GW: "200 OK + usage (1200 in, 350 out)"
    GW->>Redis: "INCRBYFLOAT tenant spend"
    GW-->>App: "Normalized LLMResponse + cost_usd"
```

> **Deep Dive (Optional / Skim for Now): PostgreSQL Row-Level Security (RLS) for Multi-Tenancy**
> Application-level `WHERE tenant_id = :tid` works well, but one missed query can cause a data leak. With PostgreSQL RLS, you set `SET LOCAL app.current_tenant_id = '...'` at the start of each SQLAlchemy transaction, and a database policy (`USING (tenant_id = current_setting('app.current_tenant_id')::uuid)`) enforces isolation at the storage engine level—even if a developer forgets the `WHERE` clause.

---

## 5. Step-by-Step Code Examples

Let's build a clean, runnable multi-tenant FastAPI architecture demonstrating:
1. **Virtual-key & tenant-budget middleware/dependency** (`TenantContext` + Redis-style in-memory store).
2. **Model Provider Abstraction + `LLMGateway`** with automatic fallback and cost accounting.
3. **Clean Service Layers** (`RAGService`, `AgentService`, `ApplicationService`) wired into a **thin FastAPI router** via `Depends(...)`.

```python
# Defer evaluation of type hints (allows modern `X | Y` and forward references)
from __future__ import annotations

import asyncio
import time
import uuid
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any

from fastapi import Depends, FastAPI, Header, HTTPException, status
from pydantic import BaseModel, Field


# =============================================================================
# 1. Multi-Tenant Auth & Budget Store (Redis / Postgres abstraction)
# =============================================================================

@dataclass
class TenantRecord:
    tenant_id: str
    plan: str
    monthly_budget_usd: float
    spent_usd: float = 0.0
    # default_factory creates a fresh set per instance (avoids shared mutable defaults)
    allowed_models: set[str] = field(default_factory=lambda: {"gpt-4o-mini", "claude-3-5-haiku"})


class TenantBudgetStore:
    """Simulates Redis + PostgreSQL virtual-key lookup and atomic spend tracking."""

    def __init__(self) -> None:
        self._virtual_keys: dict[str, str] = {
            "vk_acme_123": "tenant_acme",
            "vk_beta_456": "tenant_beta",
        }
        self._tenants: dict[str, TenantRecord] = {
            "tenant_acme": TenantRecord(
                tenant_id="tenant_acme",
                plan="pro",
                monthly_budget_usd=50.0,
                spent_usd=12.40,
                allowed_models={"gpt-4o-mini", "gpt-4o", "claude-3-5-haiku"},
            ),
            "tenant_beta": TenantRecord(
                tenant_id="tenant_beta",
                plan="free",
                monthly_budget_usd=1.0,
                spent_usd=0.99,  # Almost exhausted
                allowed_models={"gpt-4o-mini"},
            ),
        }
        # Async lock serializes concurrent spend updates in this single-process demo
        self._lock = asyncio.Lock()

    async def authenticate_and_check_budget(self, virtual_key: str) -> TenantRecord:
        # Note: In production Redis, checking & reserving budget must be an atomic
        # Lua script (or INCRBYFLOAT + check) so concurrent requests cannot overspend.
        tenant_id = self._virtual_keys.get(virtual_key)
        if not tenant_id:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid virtual API key",
            )
        tenant = self._tenants[tenant_id]
        if tenant.spent_usd >= tenant.monthly_budget_usd:
            raise HTTPException(
                status_code=status.HTTP_402_PAYMENT_REQUIRED,
                detail=f"Monthly AI budget exceeded for tenant '{tenant_id}'",
            )
        return tenant

    async def record_spend(self, tenant_id: str, cost_usd: float) -> float:
        async with self._lock:
            tenant = self._tenants[tenant_id]
            tenant.spent_usd = round(tenant.spent_usd + cost_usd, 6)
            return tenant.spent_usd


# =============================================================================
# 2. Model Provider Abstraction & LLM Gateway (Routing + Fallbacks)
# =============================================================================

@dataclass
class LLMResponse:
    content: str
    model: str
    provider: str
    input_tokens: int
    output_tokens: int
    cost_usd: float
    latency_ms: float


class BaseModelProvider(ABC):
    name: str

    @abstractmethod
    async def generate(self, model: str, prompt: str) -> tuple[str, int, int]:
        """Return (text, input_tokens, output_tokens)."""


class MockOpenAIProvider(BaseModelProvider):
    name = "openai"

    async def generate(self, model: str, prompt: str) -> tuple[str, int, int]:
        await asyncio.sleep(0.02)
        if "simulate_outage" in prompt:
            raise RuntimeError("OpenAI 503 Service Unavailable")
        return f"[OpenAI:{model}] Answer to: {prompt[:40]}", 120, 45


class MockAnthropicProvider(BaseModelProvider):
    name = "anthropic"

    async def generate(self, model: str, prompt: str) -> tuple[str, int, int]:
        await asyncio.sleep(0.02)
        return f"[Anthropic:{model}] Fallback answer to: {prompt[:40]}", 130, 50


# Cost per 1K tokens (simplified)
MODEL_PRICING_PER_1K: dict[str, tuple[float, float]] = {
    "gpt-4o-mini": (0.00015, 0.0006),
    "gpt-4o": (0.0025, 0.01),
    "claude-3-5-haiku": (0.0008, 0.004),
}


class LLMGateway:
    """Centralized gateway: model routing, fallback chain, and tenant spend tracking."""

    def __init__(self, budget_store: TenantBudgetStore) -> None:
        self._budget_store = budget_store
        self._providers: dict[str, BaseModelProvider] = {
            "openai": MockOpenAIProvider(),
            "anthropic": MockAnthropicProvider(),
        }
        self._routes: dict[str, list[tuple[str, str]]] = {
            "fast": [("openai", "gpt-4o-mini"), ("anthropic", "claude-3-5-haiku")],
            "smart": [("openai", "gpt-4o"), ("anthropic", "claude-3-5-haiku")],
        }

    async def complete(
        self,
        tenant: TenantRecord,
        tier: str,
        prompt: str,
    ) -> LLMResponse:
        candidates = self._routes.get(tier, self._routes["fast"])
        last_error: Exception | None = None

        for provider_name, model_name in candidates:
            if model_name not in tenant.allowed_models:
                continue

            provider = self._providers[provider_name]
            # High-resolution monotonic clock for accurate latency measurement
            start = time.perf_counter()
            try:
                text, in_tok, out_tok = await provider.generate(model_name, prompt)
                elapsed_ms = round((time.perf_counter() - start) * 1000, 2)
                in_rate, out_rate = MODEL_PRICING_PER_1K[model_name]
                cost = round((in_tok / 1000) * in_rate + (out_tok / 1000) * out_rate, 6)
                await self._budget_store.record_spend(tenant.tenant_id, cost)
                return LLMResponse(
                    content=text,
                    model=model_name,
                    provider=provider_name,
                    input_tokens=in_tok,
                    output_tokens=out_tok,
                    cost_usd=cost,
                    latency_ms=elapsed_ms,
                )
            except Exception as exc:
                last_error = exc
                continue

        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"All allowed providers failed or none permitted: {last_error}",
        )


# =============================================================================
# 3. Clean Service Layers (RAG, Agent, Application)
# =============================================================================

class RAGService:
    """Tenant-isolated retrieval service (wraps pgvector + S3 metadata)."""

    async def retrieve_context(self, tenant_id: str, query: str) -> list[str]:
        # In production: SELECT content FROM document_chunks
        # WHERE tenant_id = :tenant_id ORDER BY embedding <=> :q_vec LIMIT 3
        s3_prefix = f"tenants/{tenant_id}/documents/"
        return [
            f"[{s3_prefix}policy.pdf] Tenant {tenant_id} SLA is 99.9%.",
            f"[{s3_prefix}guide.pdf] Matched query: '{query[:30]}'.",
        ]


class AgentService:
    """Orchestrates multi-step reasoning using LLMGateway."""

    def __init__(self, gateway: LLMGateway) -> None:
        self._gateway = gateway

    async def run(
        self,
        tenant: TenantRecord,
        query: str,
        context_chunks: list[str],
        tier: str,
    ) -> dict[str, Any]:
        joined_context = "\n".join(context_chunks)
        prompt = f"Context:\n{joined_context}\n\nUser Question: {query}"
        llm_res = await self._gateway.complete(tenant=tenant, tier=tier, prompt=prompt)
        return {
            "answer": llm_res.content,
            "model_used": f"{llm_res.provider}/{llm_res.model}",
            "cost_usd": llm_res.cost_usd,
            "latency_ms": llm_res.latency_ms,
        }


class ApplicationService:
    """Coordinates persistence, RAG, and Agent execution."""

    def __init__(self, rag: RAGService, agent: AgentService) -> None:
        self._rag = rag
        self._agent = agent

    async def handle_chat(
        self,
        tenant: TenantRecord,
        query: str,
        use_rag: bool,
        tier: str,
    ) -> dict[str, Any]:
        request_id = str(uuid.uuid4())
        chunks = (
            await self._rag.retrieve_context(tenant.tenant_id, query)
            if use_rag
            else []
        )
        result = await self._agent.run(
            tenant=tenant,
            query=query,
            context_chunks=chunks,
            tier=tier,
        )
        return {
            "request_id": request_id,
            "tenant_id": tenant.tenant_id,
            "sources_count": len(chunks),
            **result,
        }


# =============================================================================
# 4. Thin FastAPI Router & Dependency Injection Wiring
# =============================================================================

app = FastAPI(title="Production AI Architecture Demo")

# Demo-only module globals; in production, initialize & close async clients/stores
# inside FastAPI's `lifespan(app)` context manager and store them on `app.state`.
_budget_store = TenantBudgetStore()
_gateway = LLMGateway(budget_store=_budget_store)
_rag_service = RAGService()
_agent_service = AgentService(gateway=_gateway)
_app_service = ApplicationService(rag=_rag_service, agent=_agent_service)


async def get_current_tenant(
    # Reads the `X-Virtual-Key` HTTP header (`...` marks it as required)
    x_virtual_key: str = Header(..., description="Tenant virtual API key"),
) -> TenantRecord:
    return await _budget_store.authenticate_and_check_budget(x_virtual_key)


def get_app_service() -> ApplicationService:
    return _app_service


class ChatRequest(BaseModel):
    query: str = Field(..., min_length=1, max_length=2000)
    use_rag: bool = True
    # Regex pattern restricts `tier` strictly to "fast" or "smart"
    tier: str = Field(default="fast", pattern="^(fast|smart)$")


class ChatResponse(BaseModel):
    request_id: str
    tenant_id: str
    sources_count: int
    answer: str
    model_used: str
    cost_usd: float
    latency_ms: float


@app.post("/v1/chat", response_model=ChatResponse)
async def chat_endpoint(
    payload: ChatRequest,
    tenant: TenantRecord = Depends(get_current_tenant),
    service: ApplicationService = Depends(get_app_service),
) -> dict[str, Any]:
    return await service.handle_chat(
        tenant=tenant,
        query=payload.query,
        use_rag=payload.use_rag,
        tier=payload.tier,
    )
```

---

## 6. Common Beginner Mistakes

1. **Passing raw provider API keys to the frontend or storing them per-user:**
   Never expose `OPENAI_API_KEY` to clients. Issue **virtual keys** (`vk_...`) that map to a `tenant_id` and budget in your gateway.
2. **Putting `pgvector`, S3, and LLM calls directly in FastAPI route handlers:**
   Fat routes cannot be reused by background Arq/Celery workers. Keep routers thin so both HTTP endpoints and background workers call the exact same `ApplicationService` / `RAGService` / `AgentService`.
3. **Forgetting `tenant_id` in Redis cache keys or S3 paths:**
   If your semantic/prompt cache key is `cache:{sha256(prompt)}` instead of `t:{tenant_id}:cache:{sha256(prompt)}`, Tenant B can receive Tenant A's cached confidential answer.
4. **Storing uploaded PDFs in PostgreSQL or local container disk:**
   Container disks are ephemeral (wiped on every deploy), and large `BYTEA` blobs bloat database backups. Always use S3/R2 + presigned URLs.

---

## 7. Real-World Usage in FastAPI Backends

In a real production FastAPI repository, your folder layout mirrors these exact layers:

```text
app/
├── api/v1/
│   ├── chat.py          # Thin FastAPI routers
│   └── documents.py     # Issues S3 presigned URLs + enqueues Arq jobs
├── core/
│   ├── auth.py          # Virtual key & JWT tenant extraction
│   └── config.py        # Pydantic Settings
├── gateway/
│   ├── llm_gateway.py   # Routing, fallbacks, LiteLLM or custom httpx client
│   └── providers.py     # OpenAI / Anthropic / vLLM adapters
├── services/
│   ├── app_service.py   # Orchestration & persistence
│   ├── rag_service.py   # pgvector + reranking (always filtered by tenant_id)
│   └── agent_service.py # Multi-step tool execution
├── db/
│   └── models.py        # SQLAlchemy + pgvector models (OLTP + vectors + checkpoints)
└── workers/
    └── tasks.py         # Arq / Celery workers reusing services/
```

Notice how `workers/tasks.py` and `api/v1/chat.py` share the exact same `services/` and `gateway/` modules—zero duplicated business logic.

---

## 8. Quick Cheat Sheet

| Layer | Responsibility | Production Technology |
| :--- | :--- | :--- |
| **HTTP Edge** | Validation, auth, `tenant_id` extraction | FastAPI + Pydantic v2 + Middleware |
| **Application Service** | Billing, permissions, history, orchestration | Pure Python async classes + DI |
| **RAG Service** | Tenant-scoped retrieval, hybrid search, rerank | `pgvector` + SQLAlchemy |
| **Agent Service** | Planning, tool calls, state transitions | Python async loop + Pydantic tools |
| **LLM Gateway** | Virtual keys, budgets, routing, fallbacks | LiteLLM Proxy or FastAPI Gateway |
| **OLTP + Vectors** | Users, jobs, embeddings, checkpoints | PostgreSQL + `pgvector` |
| **Queues & Cache** | Async jobs, rate limits, cancellation flags | Redis + Arq (or Celery) |
| **Object Storage** | Raw PDFs, images, exports via presigned URLs | AWS S3 or Cloudflare R2 |

---

## 9. Practice Exercises

1. **Add Per-Tenant Rate Limiting:** Extend `TenantBudgetStore` with a sliding-window or fixed-minute counter (`requests_this_minute`) so a tenant exceeding 20 requests/minute receives `429 Too Many Requests` with a `Retry-After` header.
2. **Add Presigned Upload Endpoint:** Add a `POST /v1/documents/upload-url` FastAPI route that validates `tenant_id` and returns a deterministic tenant-scoped S3 key `tenants/{tenant_id}/documents/{doc_id}/{filename}`.
3. **Wire LiteLLM Proxy Adapter:** Replace `MockOpenAIProvider` with an `httpx.AsyncClient` adapter that calls a local LiteLLM proxy (`http://localhost:4000/v1/chat/completions`) and forwards `x-tenant-id` metadata.

---

## 10. Mastery Checkpoint

Before moving to Chapter 2, make sure you can answer:
- Why should FastAPI routers stay thin while business logic lives in `ApplicationService`, `RAGService`, and `AgentService`?
- What problems does an LLM Gateway solve that direct SDK calls (`openai.AsyncOpenAI`) cannot?
- How do you guarantee `tenant_id` isolation across PostgreSQL, `pgvector`, Redis, and S3?
- Why is PostgreSQL + `pgvector` often preferred over a separate vector-only database for multi-tenant SaaS?

---

> **Navigation:** [← Phase 16 Home](./README.md) | [Chapter 2: AI Workload Management →](./ch02-ai-workload-management.md)
