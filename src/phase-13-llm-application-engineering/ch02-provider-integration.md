# Chapter 2: Provider Integration

> **Navigation:** [← Chapter 1: LLM API Fundamentals](./ch01-llm-api-fundamentals.md) | [Phase 13 Home](./README.md) | [Chapter 3: Prompt Engineering →](./ch03-prompt-engineering.md)

---

## 1. Introduction

In Chapter 1, you saw that calling an LLM is just an HTTP POST request. In practice, though, every major provider—OpenAI, Anthropic, Google Gemini, and self-hosted engines—has its own SDK, payload shape, authentication style, and response format.

If you scatter `openai.AsyncOpenAI()` calls directly across 15 FastAPI route handlers, switching from OpenAI to Anthropic—or falling back to a local Ollama model during an outage—becomes a painful rewrite.

In this chapter, you will learn how the major provider APIs differ (including OpenAI's **Responses API** vs. **Chat Completions API**), when to use official async SDKs vs. `httpx` vs. LiteLLM, how to manage model config with `pydantic-settings`, and how to decouple your FastAPI app using a clean **Protocol-based adapter pattern**.

---

## 2. Prerequisites

- **Chapter 1:** Endpoints, Bearer/header auth, message roles, `httpx.AsyncClient`, and token usage.
- **Python typing & OOP:** `typing.Protocol`, `abc.ABC`, dataclasses / Pydantic models.
- **FastAPI:** Dependency injection (`Depends`), `app.state`, and `pydantic-settings` (`BaseSettings`).

---

## 3. Simple Point-by-Point Explanations

### OpenAI APIs: Responses API vs. Chat Completions API

**Everyday Analogy:** The **Chat Completions API** is like a **classic flip phone**—simple, universal, and supported by almost every carrier on earth. The **Responses API** is like a **modern smartphone**—built for multi-step agents, built-in tools, and richer state, with a cleaner interface.

OpenAI currently offers two primary text-generation endpoints:

1. **Chat Completions API (`POST /v1/chat/completions`):**
   - The longtime industry standard. Takes `messages: [{"role": "system"|"user"|"assistant", ...}]` and returns `choices[0].message.content`.
   - **Why it still matters:** Virtually every third-party provider and local inference server (Ollama, vLLM, Groq, Together, OpenRouter) implements this exact shape.
2. **Responses API (`POST /v1/responses`):**
   - OpenAI's newer, primary API for new projects. Uses `instructions` (top-level system prompt) + `input` (string or structured item list), and returns typed `output` items and `output_text`.
   - **Key differences from Chat Completions:**
     - Native support for OpenAI's built-in hosted tools (web search, file search, computer use).
     - Optional server-side conversation state (`previous_response_id`) and cleaner reasoning/tool-call item separation.
     - Usage fields use `input_tokens` and `output_tokens` instead of `prompt_tokens` and `completion_tokens`.

---

### Anthropic APIs (Messages API)

**Everyday Analogy:** Anthropic's **Messages API** (`POST /v1/messages`) is like a strict restaurant order form: the chef's prep notes (**`system`**) go in a separate box at the top of the ticket, not mixed into the customer's dialogue.

Key characteristics of Anthropic's API (using `anthropic.AsyncAnthropic`):
- **Auth headers:** `x-api-key` + `anthropic-version` (instead of `Authorization: Bearer`).
- **Top-level `system` parameter:** System instructions are passed as `system="..."`, separate from `messages` (which only contain `user` and `assistant` turns).
- **`max_tokens` is required:** Unlike OpenAI, Anthropic rejects requests that omit `max_tokens`.
- **Content blocks:** Responses return `content` as a list of typed blocks (e.g., `[{"type": "text", "text": "..."}]`) rather than a plain string.

---

### Gemini APIs (`google-genai` SDK)

**Everyday Analogy:** Google's `google-genai` SDK is like a **two-way radio with a channel switch**: the same handset talks to either the public Gemini Developer API or your private Google Cloud Vertex AI project.

Google's current unified Python SDK is **`google-genai`** (`from google import genai`), which replaces the legacy `google-generativeai` package.

- **Auth:** `x-goog-api-key` header (or `GEMINI_API_KEY` env var).
- **Async support in FastAPI:** The `genai.Client()` exposes async methods under `client.aio.models.generate_content(...)`.
- **Same SDK, two backends:** `google-genai` can target either the **Gemini Developer API** (using an API key) or **Google Vertex AI** (using Google Cloud IAM—*Identity and Access Management*—credentials) just by changing client initialization flags.

---

### Official Provider SDKs: Sync vs. Async Clients

**Everyday Analogy:** A **sync client** (`OpenAI()`) is like a single-lane drive-thru where the cashier stands frozen waiting for the kitchen to cook each order before taking the next car. An **async client** (`AsyncOpenAI()`) hands out buzzers and serves hundreds of waiting customers concurrently.

In FastAPI:
- Your `async def` route handlers run on a single-threaded `asyncio` event loop.
- Calling a **synchronous** SDK method (`client.chat.completions.create(...)`) inside `async def` **blocks the entire event loop**—no other requests, health checks, or streams can progress until that LLM call finishes (often 2–10 seconds!).
- Always use the **async** client (`AsyncOpenAI`, `AsyncAnthropic`, `genai.Client().aio`, or `httpx.AsyncClient`).

---

### `httpx`-Based Direct Integrations & OpenAI-Compatible Endpoints

**Everyday Analogy:** Using `httpx` directly against OpenAI-compatible endpoints is like using a **standard USB-C cable**—one lightweight cable works with laptops, phones, and chargers from dozens of different brands.

You don't *have* to install five heavy SDKs if all your targets speak the **OpenAI Chat Completions format**:
- **Ollama** (`http://localhost:11434/v1`) — local open-weights models on your laptop/server.
- **vLLM** (`http://vllm-host:8000/v1`) — high-throughput GPU serving in production.
- **Groq** (`https://api.groq.com/openai/v1`) — ultra-fast LPU (*Language Processing Unit*) inference.
- **OpenRouter** (`https://openrouter.ai/api/v1`) — unified gateway to 100+ models.

Using `httpx.AsyncClient` directly (or `AsyncOpenAI(base_url=..., api_key=...)`) lets one codebase talk to any of them by changing two config values: `base_url` and `model`.

---

### LiteLLM and Provider Abstraction

**Everyday Analogy:** **LiteLLM** is a **universal travel power adapter**. You plug your app's standard request into one side (`litellm.acompletion(model="anthropic/claude-3-5-sonnet-latest", ...)`), and LiteLLM translates the voltage and prongs to OpenAI, Anthropic, Gemini, Bedrock, or Ollama on the other side.

- **Pros:** Rapid prototyping, built-in model routing/fallbacks, unified `usage` object across 100+ providers.
- **Trade-offs:** Adds a large dependency and an extra abstraction layer that can lag behind brand-new provider features (like OpenAI's Responses API or provider-specific beta headers). Many production FastAPI teams prefer a thin, explicit **Protocol adapter** they own.

---

### Model Configuration (`pydantic-settings`) & Avoiding Tight Coupling

**Everyday Analogy:** Tightly coupling your business logic to `AsyncOpenAI` is like soldering your toaster's power cord directly into the kitchen wall. Using a **`Protocol` adapter** + `pydantic-settings` is installing a **standard wall outlet**—you can swap appliances without tearing open the drywall.

- **`pydantic-settings` (`BaseSettings`):** Reads `LLM_PROVIDER`, `LLM_MODEL`, `LLM_BASE_URL`, `LLM_API_KEY`, and `LLM_TIMEOUT_SECONDS` from `.env` or environment variables with type validation at startup.
- **Protocol / ABC Adapter Pattern:** Define a small `LLMClient` interface (e.g., `async def generate(self, request: LLMRequest) -> LLMResponse`) that your FastAPI services depend on. Concrete adapters (`OpenAICompatibleAdapter`, `AnthropicAdapter`, `FakeTestAdapter`) implement that interface behind the scenes.

---

### Cloud-Hosted Access Awareness (Bedrock, Vertex AI, Azure OpenAI)

**Everyday Analogy:** Calling a public LLM API is like working in a **public coworking space**, whereas Bedrock, Vertex AI, and Azure OpenAI are like **renting a private, badge-locked office floor** inside your own cloud building.

When enterprises deploy LLMs in production, they often **cannot** send data to public `api.openai.com` or `api.anthropic.com` with raw API keys due to compliance (SOC2/HIPAA security standards and VPC network isolation—*Virtual Private Cloud*). Instead, they use cloud-hosted endpoints:

- **AWS Bedrock:** Hosts Claude, Llama, Nova, and Mistral inside your AWS account; authenticated via **AWS IAM** roles/SigV4 (*AWS cryptographic request-signing protocol*, so no static API key lives in `.env`).
- **Google Vertex AI:** Hosts Gemini and partner models (like Claude) in GCP; authenticated via **GCP Service Accounts / ADC** (Application Default Credentials).
- **Azure OpenAI:** Hosts OpenAI models in your Azure subscription; authenticated via **Microsoft Entra ID (IAM)** or regional resource endpoints (`https://<resource>.openai.azure.com/...`).

---

## 4. How It Works Under the Hood

Compare what happens when routes call providers directly versus routing through a **Provider Adapter**:

```mermaid
flowchart LR
    subgraph Tightly_Coupled["Tightly Coupled (Avoid)"]
        R1["FastAPI Route A"] --> SDK1["AsyncOpenAI"]
        R2["FastAPI Route B"] --> SDK2["AsyncAnthropic"]
    end

    subgraph Adapter_Pattern["Provider Adapter Architecture (Recommended)"]
        R3["FastAPI Routes & Services"] --> P["LLMClient Protocol"]
        P --> A1["OpenAICompatibleAdapter (httpx)"]
        P --> A2["AnthropicAdapter"]
        P --> A3["FakeLLMClient (pytest)"]
    end
```

At startup, FastAPI reads `Settings` via `pydantic-settings`, constructs the right adapter once inside `lifespan`, and injects it into routes via `Depends(get_llm_client)`. Your routes never import `openai` or `anthropic`!

> **Deep Dive (Optional / Skim for Now):**
> Why choose `typing.Protocol` over `abc.ABC` in Python? `Protocol` uses **structural subtyping** (static duck typing): any class with a matching `async def generate(...)` signature satisfies the interface without needing to inherit from a base class. That makes writing lightweight test fakes in `pytest` effortless while still giving `mypy` and `pyright` (*Python static type checkers*) full type safety.

---

## 5. Step-by-Step Code Examples

### Example 1: Configuration with `pydantic-settings` and a `Protocol` Interface

Let's define our internal, provider-agnostic models (`LLMRequest`, `LLMResponse`), our `LLMClient` protocol, and our `Settings` class.

```python
from typing import Literal, Protocol
from pydantic import BaseModel, Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class LLMMessage(BaseModel):
    role: Literal["system", "user", "assistant"]
    content: str


class LLMRequest(BaseModel):
    messages: list[LLMMessage]
    temperature: float = Field(default=0.2, ge=0.0, le=2.0)
    max_tokens: int = Field(default=512, ge=1, le=8192)


class LLMResponse(BaseModel):
    text: str
    model: str
    input_tokens: int
    output_tokens: int
    provider: str


class LLMClient(Protocol):
    async def generate(self, request: LLMRequest) -> LLMResponse:
        ...  # Ellipsis marks a method stub in a typing.Protocol interface


class LLMSettings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="LLM_", env_file=".env", extra="ignore")

    provider: Literal["openai_compat", "anthropic", "fake"] = "openai_compat"
    model: str = "gpt-4o-mini"
    base_url: str = "https://api.openai.com/v1"
    api_key: SecretStr = SecretStr("test-key")
    timeout_seconds: float = 30.0
```

Using `SecretStr` ensures that even if `LLMSettings` is accidentally printed or logged, the API key renders as `**********` instead of leaking in plain text.

---

### Example 2: Concrete Adapters (`httpx` OpenAI-Compatible + Anthropic + Test Fake)

Here are three interchangeable adapters implementing `LLMClient`. Notice how the **OpenAI-compatible** adapter works with OpenAI, Groq, OpenRouter, vLLM, and Ollama just by changing `LLM_BASE_URL` and `LLM_MODEL`.

```python
import httpx


class OpenAICompatibleAdapter:
    """Works with OpenAI Chat Completions, Ollama, vLLM, Groq, and OpenRouter."""

    def __init__(
        self,
        http_client: httpx.AsyncClient,
        *,  # Forces keyword-only arguments for the configuration parameters below
        base_url: str,
        api_key: str,
        model: str,
        provider_name: str = "openai_compat",
    ) -> None:
        self._http = http_client
        self._endpoint = f"{base_url.rstrip('/')}/chat/completions"
        self._api_key = api_key
        self._model = model
        self._provider_name = provider_name

    async def generate(self, request: LLMRequest) -> LLMResponse:
        payload = {
            "model": self._model,
            "temperature": request.temperature,
            "max_tokens": request.max_tokens,
            "messages": [m.model_dump() for m in request.messages],
        }
        headers = {"Authorization": f"Bearer {self._api_key}"}

        resp = await self._http.post(self._endpoint, headers=headers, json=payload)
        resp.raise_for_status()
        data = resp.json()
        usage = data.get("usage", {})

        return LLMResponse(
            text=data["choices"][0]["message"]["content"],
            model=data.get("model", self._model),
            input_tokens=usage.get("prompt_tokens", 0),
            output_tokens=usage.get("completion_tokens", 0),
            provider=self._provider_name,
        )


class AnthropicAdapter:
    """Targets Anthropic's /v1/messages endpoint directly via httpx."""

    def __init__(
        self,
        http_client: httpx.AsyncClient,
        *,  # Forces keyword-only arguments for the configuration parameters below
        api_key: str,
        model: str = "claude-3-5-sonnet-latest",
        base_url: str = "https://api.anthropic.com/v1",
    ) -> None:
        self._http = http_client
        self._endpoint = f"{base_url.rstrip('/')}/messages"
        self._api_key = api_key
        self._model = model

    async def generate(self, request: LLMRequest) -> LLMResponse:
        # Anthropic separates top-level system prompt from user/assistant turns
        system_parts = [m.content for m in request.messages if m.role == "system"]
        turns = [m.model_dump() for m in request.messages if m.role != "system"]

        payload: dict[str, object] = {
            "model": self._model,
            "max_tokens": request.max_tokens,
            "temperature": request.temperature,
            "messages": turns,
        }
        if system_parts:
            payload["system"] = "\n\n".join(system_parts)

        headers = {
            "x-api-key": self._api_key,
            "anthropic-version": "2023-06-01",
            "Content-Type": "application/json",
        }
        resp = await self._http.post(self._endpoint, headers=headers, json=payload)
        resp.raise_for_status()
        data = resp.json()
        usage = data.get("usage", {})
        text_blocks = [b["text"] for b in data["content"] if b.get("type") == "text"]

        return LLMResponse(
            text="".join(text_blocks),
            model=data.get("model", self._model),
            input_tokens=usage.get("input_tokens", 0),
            output_tokens=usage.get("output_tokens", 0),
            provider="anthropic",
        )


class FakeLLMClient:
    """Zero-cost deterministic adapter for local dev and unit tests."""

    async def generate(self, request: LLMRequest) -> LLMResponse:
        # Walk backward to find the most recent user message, defaulting to "" if none exists
        last_user = next(
            (m.content for m in reversed(request.messages) if m.role == "user"),
            "",
        )
        return LLMResponse(
            text=f"[fake-reply] Received: {last_user[:80]}",
            model="fake-model-v1",
            input_tokens=10,
            output_tokens=8,
            provider="fake",
        )
```

---

### Example 3: Switching Providers via FastAPI Dependency Injection

Now let's wire `LLMSettings` and our adapters into FastAPI's `lifespan` and `Depends(...)`. Switching from OpenAI to Anthropic, Ollama, or `fake` requires **zero code changes**—only environment variables.

```python
from contextlib import asynccontextmanager
from fastapi import Depends, FastAPI, Request
from pydantic import BaseModel


def build_llm_client(settings: LLMSettings, http_client: httpx.AsyncClient) -> LLMClient:
    if settings.provider == "fake":
        return FakeLLMClient()
    if settings.provider == "anthropic":
        return AnthropicAdapter(
            http_client,
            api_key=settings.api_key.get_secret_value(),
            model=settings.model,
        )
    return OpenAICompatibleAdapter(
        http_client,
        base_url=settings.base_url,
        api_key=settings.api_key.get_secret_value(),
        model=settings.model,
    )


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = LLMSettings()
    timeout = httpx.Timeout(connect=5.0, read=settings.timeout_seconds, write=10.0, pool=5.0)
    http_client = httpx.AsyncClient(timeout=timeout)
    app.state.llm_client = build_llm_client(settings, http_client)
    try:
        yield
    finally:
        await http_client.aclose()


app = FastAPI(title="Provider-Agnostic AI Backend", lifespan=lifespan)


def get_llm_client(request: Request) -> LLMClient:
    return request.app.state.llm_client


class SummarizeIn(BaseModel):
    text: str


@app.post("/api/v1/summarize", response_model=LLMResponse)
async def summarize(
    body: SummarizeIn,
    llm: LLMClient = Depends(get_llm_client),
) -> LLMResponse:
    req = LLMRequest(
        messages=[
            LLMMessage(role="system", content="Summarize the user text in 2 sentences."),
            LLMMessage(role="user", content=body.text),
        ],
        temperature=0.1,
        max_tokens=150,
    )
    return await llm.generate(req)
```

---

## 6. Common Beginner Mistakes

1. **Importing `OpenAI` instead of `AsyncOpenAI` in FastAPI:**
   Sync clients block the asyncio event loop, destroying concurrency under load.
2. **Mixing up Responses API and Chat Completions fields:**
   Chat Completions uses `messages` and returns `choices[0].message.content` + `prompt_tokens`/`completion_tokens`. Responses API uses `input`/`instructions` and returns `output_text` + `input_tokens`/`output_tokens`.
3. **Forgetting `max_tokens` when switching to Anthropic:**
   OpenAI makes `max_tokens` optional, whereas Anthropic's Messages API returns `400 Bad Request` if `max_tokens` is missing.
4. **Hardcoding provider names inside business logic:**
   Checking `if model.startswith("claude"): ...` inside every route handler creates brittle spaghetti code. Keep provider translation strictly inside adapter classes.
5. **Logging `LLMSettings` directly without `SecretStr`:**
   Plain `str` API keys get dumped into startup logs or error tracebacks.

---

## 7. Real-World Usage in FastAPI Backends

- **Local Development vs. Production:** Developers run `LLM_PROVIDER=openai_compat LLM_BASE_URL=http://localhost:11434/v1 LLM_MODEL=llama3.2` (Ollama) or `LLM_PROVIDER=fake` locally for free, while staging/production uses OpenAI, Anthropic, or Vertex/Bedrock.
- **FastAPI `dependency_overrides` for Testing:** Because `/api/v1/summarize` depends on `get_llm_client`, your `pytest` suite can swap in `FakeLLMClient` via `app.dependency_overrides[get_llm_client] = lambda: FakeLLMClient()`—zero network calls, instant Continuous Integration (CI) runs.
- **Enterprise Cloud Deployments:** When moving to AWS Bedrock or GCP Vertex AI, you simply add a `BedrockAdapter` or `VertexAdapter` implementing `LLMClient` without touching any FastAPI route.

---

## 8. Quick Cheat Sheet

| Provider / Tool | Endpoint / SDK | Auth Mechanism | Key Quirk |
| :--- | :--- | :--- | :--- |
| **OpenAI Responses** | `POST /v1/responses` (`AsyncOpenAI`) | `Bearer` token | `instructions` + `input`; built-in tools & `output_text` |
| **OpenAI Chat Completions** | `POST /v1/chat/completions` | `Bearer` token | Universal standard across Ollama, vLLM, Groq, OpenRouter |
| **Anthropic Messages** | `POST /v1/messages` (`AsyncAnthropic`) | `x-api-key` + `anthropic-version` | Top-level `system`; `max_tokens` is required |
| **Google Gemini** | `google-genai` (`client.aio`) | `x-goog-api-key` or GCP ADC | Same SDK supports Gemini API & Vertex AI |
| **LiteLLM** | `litellm.acompletion()` | Env vars per provider | Quick multi-provider wrapper; heavier dependency |
| **Bedrock / Vertex / Azure** | Cloud SDKs / endpoints | IAM / Entra ID / ADC | No raw API keys; enterprise VPC & compliance |

---

## 9. Practice Exercises

1. **Swap Providers via Environment Variables:**
   Run the FastAPI app from Example 3 with `LLM_PROVIDER=fake` and call `POST /api/v1/summarize`. Then point it at a local Ollama instance (`LLM_PROVIDER=openai_compat`, `LLM_BASE_URL=http://localhost:11434/v1`) and verify the route code didn't change at all.
2. **Add a `GeminiAdapter`:**
   Write a `GeminiAdapter` class implementing `LLMClient` using `httpx.AsyncClient` against `https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent` (or `google-genai`'s `client.aio`), and register it in `build_llm_client`.
3. **Write a `pytest` Test with `dependency_overrides`:**
   Use FastAPI's `TestClient` (or `httpx.AsyncClient` with `ASGITransport`) and `app.dependency_overrides[get_llm_client]` to assert `/api/v1/summarize` returns `200` and expected `LLMResponse` fields without hitting the internet.

---

## 10. Mastery Checkpoint

- [ ] Can I explain the difference between OpenAI's **Responses API** and **Chat Completions API**?
- [ ] Do I know why sync SDK clients (`OpenAI()`, `requests`) hurt FastAPI concurrency compared to `AsyncOpenAI` / `httpx.AsyncClient`?
- [ ] Can I connect to Ollama, vLLM, Groq, or OpenRouter using a single OpenAI-compatible adapter?
- [ ] Can I use `pydantic-settings` + `SecretStr` + a `Protocol` adapter to switch providers via configuration without editing route handlers?
- [ ] Do I understand when enterprises use AWS Bedrock, Google Vertex AI, or Azure OpenAI (IAM/ADC auth) instead of raw API keys?
