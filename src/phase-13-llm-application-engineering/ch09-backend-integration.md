# Chapter 9: Backend Integration

> **Navigation:** [← Chapter 8: Reliability and Cost](./ch08-reliability-and-cost.md) | [Phase 13 Home](./README.md) | [Capstone Project →](./capstone-project.md)

---

## 1. Introduction

Up to this point, you have learned all the building blocks of LLM engineering: provider SDKs, prompt templates, structured outputs, tool calling, SSE streaming, conversation management, and reliability/cost controls.

Now it is time to assemble those pieces into a **clean, production-ready FastAPI backend**. Beginners often cram `AsyncOpenAI()` calls directly inside FastAPI route functions—making endpoints impossible to unit-test without spending real API money, leaking HTTP connection pools, and blocking the async event loop. In this chapter, you will learn how to structure a clean **LLM Service Layer**, manage provider clients in FastAPI `lifespan`, wire dependencies with `Depends(...)`, stream SSE responses while persisting to PostgreSQL on completion, offload heavy AI jobs to **Arq/Celery** (*background job queues*), enforce per-user auth and quotas, and write fast, zero-cost tests using fake models and HTTP cassettes.

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **Chapters 1–8** (especially Streaming, Conversation Management, and Reliability/Cost).
- **FastAPI** routers (`APIRouter`), `lifespan`, and `Depends` dependency injection.
- **SQLAlchemy 2.0 async** (`AsyncSession`) or repository patterns.
- **`pytest`** and `fastapi.testclient.TestClient` / `httpx.AsyncClient`.

---

## 3. Simple Point-by-Point Explanations

### LLM Service Layer (Separating Routers from Orchestration)
*Everyday Analogy:* In a restaurant, the waiter (FastAPI router) takes your order, checks your table number, and brings your plate. The waiter does *not* fire up the grill or chop vegetables—that is the kitchen's (`LLMService`) job.

Your FastAPI router should only handle HTTP concerns: parsing the request body, checking auth/quotas, calling `llm_service.chat(...)`, and returning a Pydantic response or `StreamingResponse`. All prompt building, tool loops, retries, and cost calculation live in **`LLMService`**.

### Provider Clients via FastAPI `lifespan`
*Everyday Analogy:* Initializing your HTTP/LLM client in `lifespan` is like turning on the espresso machine once when the cafe opens and turning it off at closing—instead of buying and throwing away a new machine for every single customer.

Never instantiate `httpx.AsyncClient()` or `AsyncOpenAI()` inside a route handler—doing so creates a new TCP/TLS connection pool on every request and leaks sockets. Instead, create your provider clients once at startup inside FastAPI's `lifespan` context manager, store them on `app.state`, and close them cleanly on shutdown.

### Dependency Injection (`Depends`)
FastAPI's `Depends(...)` glues your layers together cleanly:
- `Depends(get_current_user)`: Validates JWT (*JSON Web Token*) or API key and returns the authenticated `User`.
- `Depends(get_db)`: Yields an async database session for the request.
- `Depends(get_llm_service)`: Pulls the shared provider client from `request.app.state` and injects `db` to construct `LLMService`.

Best of all, in tests you can swap `get_llm_service` or the underlying provider client using `app.dependency_overrides`—no monkeypatching (*temporarily replacing an object or function at runtime during tests*) required!

### Async Request Handling (Never Blocking the Event Loop)
FastAPI runs on an `asyncio` event loop. One synchronous `requests.post(...)`, `time.sleep(...)`, or heavy CPU-bound PDF parsing inside an `async def` route freezes **every** concurrent user on that worker.
- Always use `async` provider SDKs (`AsyncOpenAI`, `AsyncAnthropic`, `httpx.AsyncClient`).
- If you must call a synchronous library (e.g., `pypdf` or `tiktoken` on huge text), offload it with `await asyncio.to_thread(...)` or push it to a background worker.

### Streaming Endpoints (SSE + DB Persistence on Completion)
When streaming tokens with `StreamingResponse(..., media_type="text/event-stream")`, the route returns *before* the LLM finishes generating. That means:
1. You must accumulate the streamed text chunks and final `usage` inside the async generator.
2. Persist the assistant message and token usage log to PostgreSQL inside a `try ... finally` (or right after the stream finishes) using an explicit DB session—because FastAPI's request-scoped `Depends(get_db)` session may close or behave unexpectedly if the client disconnects mid-stream.

### Background Processing with Arq or Celery
*Everyday Analogy:* Ordering an espresso takes 30 seconds (wait at the counter via SSE). Ordering a custom wedding cake takes hours (get a claim ticket and check status later).

Long-running AI workflows—like indexing 500 PDFs, running a multi-agent research pipeline, or polling a 24-hour Batch API—belong in **Arq** (lightweight, async-native Redis queue) or **Celery**:
1. `POST /jobs/summarize-doc` enqueues a job in Redis and returns `202 Accepted` with `{"job_id": "..."}`.
2. An Arq/Celery worker processes the job asynchronously and updates PostgreSQL (`pending -> running -> completed/failed`).
3. The client polls `GET /jobs/{job_id}` (or subscribes via SSE/WebSocket) for the result.

### Database Persistence, Authentication, and Usage Ledger
Production AI backends track three core tables:
- **`conversations` & `messages`**: Stores multi-turn history per `user_id` (from Chapter 7).
- **`usage_ledger`**: Append-only table recording `(user_id, org_id, model, input_tokens, cached_input_tokens, output_tokens, cost_usd, created_at)` for billing, analytics, and auditing.
- **Auth & Quotas**: Authenticate via JWT (`Authorization: Bearer ...`) or API key (`X-API-Key`). Before calling `LLMService`, check the user's monthly/daily quota (in Redis or `usage_ledger`) and return `429` or `402` if exceeded.

### Testing LLM Integrations (Zero Live API Spend)
*Everyday Analogy:* Testing with recorded HTTP cassettes is like practicing a play with a pre-recorded soundtrack—you get the exact same cues every rehearsal without paying a live orchestra each time.

Never hit live OpenAI/Anthropic APIs in your CI test suite—it is slow, flaky, non-deterministic, and costs money. Use three complementary techniques:
1. **Fake/Stubbed Clients (`FakeLLMClient`)**: Implement a `Protocol` / interface that returns deterministic responses, tool calls, or simulated errors (`429`, `503`) for fast unit and FastAPI `TestClient` tests.
2. **Recorded HTTP Cassettes (`respx` or `vcrpy`)**: `respx` mocks and replays `httpx` async requests directly in Python, while `vcrpy` records general HTTP interactions to YAML cassettes—letting you replay real provider responses deterministically in CI.
3. **Contract Tests**: Assert that your `LLMService` and routers correctly validate Pydantic schemas, execute tool calls, record `usage_ledger` rows, and reject malformed outputs—without spending a cent.

---

## 4. How It Works Under the Hood

Here is how a clean-architecture FastAPI AI backend separates HTTP, orchestration, persistence, and background workers:

```mermaid
flowchart TB
    Client["Client (Web / Mobile)"] --> Router["FastAPI Router"]
    Router --> Auth["Depends(get_current_user) + Quota Check"]
    Auth --> Service["Depends(get_llm_service) -> LLMService"]
    Service --> Adapter["Provider Adapter (OpenAI / Anthropic / Fake)"]
    Service --> DB[("PostgreSQL: Conversations + Usage Ledger")]
    Router -- "Long Job (202 Accepted)" --> Queue["Redis Queue (Arq / Celery)"]
    Queue --> Worker["Background Worker"]
    Worker --> Adapter
    Worker --> DB
```

Notice the clean dependency direction:
- **Routers** depend on `LLMService`, `User`, and `Queue`, never directly on `AsyncOpenAI`.
- **`LLMService`** depends on a **`LLMClient` Protocol** (which can be `OpenAIAdapter` in production or `FakeLLMClient` in tests) and a **Repository/DB session**.

> **Deep Dive (Optional / Skim for Now):**
> **Why `Protocol` + `app.dependency_overrides` Beats `unittest.mock.patch`**
> Patching module paths with `@patch("app.services.llm.AsyncOpenAI")` breaks whenever you rename a file or refactor an import. Defining a Python `typing.Protocol` (like `LLMClient`) and injecting it via `Depends(get_llm_service)` makes your fake client a first-class, type-checked citizen. `mypy`/`pyright` verifies that `FakeLLMClient` matches `OpenAIAdapter` method-for-method, and `app.dependency_overrides` swaps it cleanly in one line.

---

## 5. Step-by-Step Code Examples

### Example 1: Clean Architecture FastAPI App (`LLMClient` Protocol, `LLMService`, `lifespan`, `Depends`, and `FakeLLMClient`)

This complete, runnable script shows the full layered architecture in one file: a `Protocol`, `LLMService` with `Decimal` cost accounting, FastAPI `lifespan`, `Depends` injection, a non-streaming endpoint, and an SSE streaming endpoint.

```python
import json
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from decimal import Decimal
from typing import AsyncIterator, Protocol

from fastapi import Depends, FastAPI, HTTPException, Request, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel


# --- 1. Domain & Protocol Layer ---

@dataclass(frozen=True)
class LLMResult:
    text: str
    model: str
    input_tokens: int
    output_tokens: int


class LLMClient(Protocol):
    # Ellipsis (...) marks a Protocol method stub without an implementation
    async def generate(self, prompt: str, model: str) -> LLMResult: ...
    def stream(self, prompt: str, model: str) -> AsyncIterator[str]: ...
    async def close(self) -> None: ...


class FakeLLMClient:
    """Deterministic stub for tests and local dev without API keys."""

    def __init__(self, canned_reply: str = "Hello from FakeLLM!") -> None:
        self.canned_reply = canned_reply
        self.calls: list[tuple[str, str]] = []
        self.closed = False

    async def generate(self, prompt: str, model: str) -> LLMResult:
        self.calls.append((model, prompt))
        return LLMResult(
            text=f"{self.canned_reply} (prompt={prompt})",
            model=model,
            input_tokens=10,
            output_tokens=8,
        )

    async def stream(self, prompt: str, model: str) -> AsyncIterator[str]:
        self.calls.append((model, prompt))
        for word in self.canned_reply.split():
            yield word + " "

    async def close(self) -> None:
        self.closed = True


# --- 2. Persistence / Ledger Stub ---

@dataclass
class InMemoryStore:
    usage_logs: list[dict] = field(default_factory=list)
    user_spend: dict[str, Decimal] = field(default_factory=dict)

    def record_usage(self, user_id: str, model: str, cost: Decimal) -> None:
        self.usage_logs.append({"user_id": user_id, "model": model, "cost": str(cost)})
        self.user_spend[user_id] = self.user_spend.get(user_id, Decimal("0")) + cost


# --- 3. LLM Service Layer ---

class LLMService:
    def __init__(self, client: LLMClient, store: InMemoryStore) -> None:
        self.client = client
        self.store = store

    def _estimate_cost(self, input_tokens: int, output_tokens: int) -> Decimal:
        # Example rate: $0.40 / 1M input, $1.60 / 1M output
        in_cost = (Decimal(input_tokens) / Decimal("1000000")) * Decimal("0.40")
        out_cost = (Decimal(output_tokens) / Decimal("1000000")) * Decimal("1.60")
        return (in_cost + out_cost).quantize(Decimal("0.000001"))

    async def chat(self, user_id: str, prompt: str, model: str = "gpt-4.1-mini") -> LLMResult:
        result = await self.client.generate(prompt=prompt, model=model)
        cost = self._estimate_cost(result.input_tokens, result.output_tokens)
        self.store.record_usage(user_id=user_id, model=result.model, cost=cost)
        return result

    async def stream_chat(
        self, user_id: str, prompt: str, model: str = "gpt-4.1-mini"
    ) -> AsyncIterator[str]:
        chunks: list[str] = []
        try:
            async for chunk in self.client.stream(prompt=prompt, model=model):
                chunks.append(chunk)
                yield f"data: {json.dumps({'delta': chunk})}\n\n"
            yield "data: [DONE]\n\n"
        finally:
            # Persist usage/message even if client disconnects mid-stream
            if chunks:
                cost = self._estimate_cost(input_tokens=10, output_tokens=len(chunks))
                self.store.record_usage(user_id=user_id, model=model, cost=cost)


# --- 4. FastAPI Lifespan & Dependencies ---

@asynccontextmanager
async def lifespan(app: FastAPI):
    # In production, initialize AsyncOpenAI / httpx.AsyncClient here
    app.state.llm_client = FakeLLMClient()
    app.state.store = InMemoryStore()
    yield
    await app.state.llm_client.close()


app = FastAPI(title="Clean AI Backend", lifespan=lifespan)


@dataclass(frozen=True)
class CurrentUser:
    user_id: str
    monthly_quota_usd: Decimal


def get_current_user() -> CurrentUser:
    # In production, decode JWT or validate X-API-Key header
    return CurrentUser(user_id="user_42", monthly_quota_usd=Decimal("5.00"))


def get_store(request: Request) -> InMemoryStore:
    return request.app.state.store


def get_llm_service(
    request: Request,
    store: InMemoryStore = Depends(get_store),
) -> LLMService:
    return LLMService(client=request.app.state.llm_client, store=store)


# --- 5. HTTP Router ---

class ChatRequest(BaseModel):
    prompt: str


class ChatResponse(BaseModel):
    reply: str
    model: str


@app.post("/v1/chat", response_model=ChatResponse)
async def chat_endpoint(
    body: ChatRequest,
    user: CurrentUser = Depends(get_current_user),
    store: InMemoryStore = Depends(get_store),
    llm: LLMService = Depends(get_llm_service),
) -> ChatResponse:
    spent = store.user_spend.get(user.user_id, Decimal("0"))
    if spent >= user.monthly_quota_usd:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Monthly AI quota exceeded",
        )

    result = await llm.chat(user_id=user.user_id, prompt=body.prompt)
    return ChatResponse(reply=result.text, model=result.model)


@app.post("/v1/chat/stream")
async def chat_stream_endpoint(
    body: ChatRequest,
    user: CurrentUser = Depends(get_current_user),
    llm: LLMService = Depends(get_llm_service),
) -> StreamingResponse:
    return StreamingResponse(
        llm.stream_chat(user_id=user.user_id, prompt=body.prompt),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "X-Accel-Buffering": "no",
        },
    )
```

---

### Example 2: Contract Testing with `pytest` and `TestClient` (Zero Live API Spend)

This test file verifies the FastAPI router, dependency injection, quota enforcement, and usage ledger without making a single external HTTP call. (Assuming Example 1 is saved as `app_module.py`.)

```python
from decimal import Decimal
from fastapi.testclient import TestClient

# In a real project: from app.main import app, FakeLLMClient, InMemoryStore, CurrentUser, ...


def test_chat_endpoint_records_usage_without_live_api() -> None:
    # Using the app defined in Example 1 when placed in the same test/module scope
    # Entering the context manager triggers FastAPI's lifespan startup/shutdown
    with TestClient(app) as client:
        response = client.post("/v1/chat", json={"prompt": "Summarize FastAPI DI"})
        assert response.status_code == 200
        data = response.json()
        assert data["model"] == "gpt-4.1-mini"
        assert "Summarize FastAPI DI" in data["reply"]

        # Verify usage ledger recorded the call
        store = app.state.store
        assert len(store.usage_logs) == 1
        assert store.usage_logs[0]["user_id"] == "user_42"


def test_quota_exceeded_returns_429() -> None:
    # Entering the context manager triggers FastAPI's lifespan startup/shutdown
    with TestClient(app) as client:
        # Simulate user already at their $5.00 quota
        app.state.store.user_spend["user_42"] = Decimal("5.00")
        response = client.post("/v1/chat", json={"prompt": "Should be blocked"})
        assert response.status_code == 429
        assert "quota" in response.json()["detail"].lower()
```

---

### Example 3: Background Job Pattern with Arq (Enqueuing & Polling)

For long-running AI tasks (e.g., summarizing a 100-page PDF), enqueue the job to **Arq** and let the client poll a status endpoint:

```python
from typing import Any


# ctx is Arq's shared worker context dictionary populated at worker startup
async def process_document_job(ctx: dict[str, Any], job_id: str, doc_url: str) -> dict[str, str]:
    """Arq worker task: runs outside the FastAPI request/response cycle."""
    llm_service = ctx["llm_service"]
    result = await llm_service.chat(user_id="system", prompt=f"Summarize: {doc_url}")
    # In production, update PostgreSQL jobs table: status='completed', result=result.text
    return {"job_id": job_id, "status": "completed", "summary": result.text}


class WorkerSettings:
    """Arq worker configuration (run with: arq app.worker.WorkerSettings)."""
    functions = [process_document_job]
    max_jobs = 10
    job_timeout = 300
```

---

## 6. Common Beginner Mistakes

1. **Creating `AsyncOpenAI()` inside a route handler:** Leaks TCP connections and skips connection pooling. Always initialize in `lifespan`.
2. **Calling `requests.post()` or sync SDKs in `async def` routes:** Blocks the entire Uvicorn event loop, freezing all other users.
3. **Using `Depends(get_db)` inside a `StreamingResponse` generator:** If the client disconnects early or the response finishes after the dependency teardown, the DB session may already be closed. Open a dedicated `async with session_factory() as db:` inside the generator's `finally:` block.
4. **Skipping `usage_ledger` writes on streaming endpoints:** Teams often log costs on `/chat` but forget `/chat/stream`, leaving half their AI spend invisible.
5. **Testing against live OpenAI/Anthropic APIs in CI:** Causes flaky tests, slow pipelines, and surprise bills. Use `FakeLLMClient` for unit/contract tests and `respx`/`vcrpy` cassettes for HTTP adapter tests.

---

## 7. Real-World Usage in FastAPI Backends

In a real production codebase, your folder layout mirrors these responsibilities:
- `app/core/lifespan.py`: Initializes `httpx.AsyncClient`, Redis pool, and SQLAlchemy `async_sessionmaker`.
- `app/clients/llm_protocol.py` & `app/clients/openai_client.py`: Provider adapters implementing `LLMClient` (plus `respx` cassette tests for the adapter).
- `app/services/llm_service.py`: Orchestrates prompts, tool loops, retries/fallbacks (Chapter 8), and `usage_ledger` writes.
- `app/api/v1/chat.py`: Thin FastAPI router with `Depends(get_current_user)` and `Depends(get_llm_service)`.
- `app/workers/arq_worker.py`: Background Arq worker for document ingestion and Batch API polling.

---

## 8. Quick Cheat Sheet

| Concern | Production Pattern | Why It Matters |
| :--- | :--- | :--- |
| **Client Lifecycle** | FastAPI `lifespan` + `app.state` | Reuses HTTP connection pools; clean shutdown |
| **Orchestration** | `LLMService` class | Keeps routers thin and business logic testable |
| **Wiring** | `Depends(get_llm_service)` | Clean DI (*Dependency Injection*) + easy `app.dependency_overrides` in tests |
| **Event Loop Safety** | `async` SDKs / `asyncio.to_thread` | Prevents one slow call from freezing all users |
| **SSE Persistence** | `try ... finally` in async generator | Saves messages & usage even on partial streams |
| **Heavy AI Jobs** | Arq or Celery + `202 Accepted` | Avoids HTTP timeouts on multi-minute tasks |
| **Quotas & Billing** | Auth + `usage_ledger` (`Decimal`) | Prevents abuse and tracks per-user/org spend |
| **CI Testing** | `FakeLLMClient` + `respx`/`vcrpy` | Fast, deterministic, \$0 test runs |

---

## 9. Practice Exercises

1. **Swap in a Failing Stub:** Create a `FailingFakeLLMClient` that raises a simulated `429` error and inject it via `app.dependency_overrides[get_llm_service]` in a `pytest` test to verify your router returns a clean `503` or `429` JSON error instead of a `500` traceback.
2. **Test the SSE Endpoint:** Write a `pytest` test using `TestClient` that calls `POST /v1/chat/stream`, asserts `response.headers["content-type"].startswith("text/event-stream")`, collects all `data:` lines, and verifies `app.state.store.usage_logs` has 1 entry.
3. **Add `respx` Cassette Verification:** Using `respx`, mock an `httpx.AsyncClient` POST to `https://api.openai.com/v1/chat/completions` returning a `200` JSON payload and verify your adapter parses `usage.prompt_tokens` and `usage.completion_tokens` accurately.

---

## 10. Mastery Checkpoint

Before moving to the Capstone Project, confirm you can answer yes to all of these:
- [ ] Can I explain why HTTP routers should delegate all AI orchestration to an `LLMService`?
- [ ] Do I know how to initialize and close provider clients cleanly using FastAPI `lifespan`?
- [ ] Can I wire `get_current_user`, `get_db`, and `get_llm_service` with `Depends(...)`?
- [ ] Do I know how to persist streamed SSE responses and token usage safely when a stream finishes or disconnects?
- [ ] Can I decide when to use SSE streaming vs. an Arq/Celery background job?
- [ ] Can I test my entire FastAPI AI backend with `FakeLLMClient` and HTTP cassettes at zero API cost?
