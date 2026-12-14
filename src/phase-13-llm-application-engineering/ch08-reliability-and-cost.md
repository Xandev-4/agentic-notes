# Chapter 8: Reliability and Cost

> **Navigation:** [← Chapter 7: Conversation Management](./ch07-conversation-management.md) | [Phase 13 Home](./README.md) | [Chapter 9: Backend Integration →](./ch09-backend-integration.md)

---

## 1. Introduction

In a local demo, calling an LLM feels simple: you send a prompt and get an answer a second later. In a production **FastAPI** backend, that external HTTP call is the most fragile and expensive part of your entire system.

LLM APIs routinely return `429 Too Many Requests`, stall for 30+ seconds, or suffer `500`/`503` outages. Worse, a single bug—like an uncached loop or an uncapped retry storm—can burn thousands of dollars in minutes. This chapter teaches you how to build a **resilient, cost-aware LLM gateway**: classifying errors, retrying safely with exponential backoff and full jitter, respecting `Retry-After` headers, bounding concurrency with `asyncio.Semaphore`, caching responses and prompt prefixes, failing over to secondary models, tracking token costs in `Decimal`, and offloading bulk jobs to 50%-cheaper Batch APIs.

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **Chapter 2: Provider Integration** (async HTTP calls with `httpx.AsyncClient` and provider SDKs).
- **Chapter 7: Conversation Management** (token budgets and message history).
- **Python `asyncio`** (`async def`, `await`, `asyncio.sleep`, `asyncio.Semaphore`).
- **FastAPI** basics and **Redis** (`redis.asyncio`) fundamentals.

---

## 3. Simple Point-by-Point Explanations

### Error Classification (`400` vs `401` vs `429` vs `500/503`)
*Everyday Analogy:* Imagine mailing a letter. If you forgot to put a stamp on it (`401` Unauthorized) or wrote a nonsense address (`400` Bad Request), dropping the exact same envelope into the mailbox five more times will not fix it. If the post office truck broke down (`500/503`) or the sorting desk is temporarily backed up (`429`), trying again a little later makes sense.

In LLM APIs, errors fall into two buckets:
- **Non-retryable (fail fast):** `400` Bad Request (invalid schema, context length exceeded), `401`/`403` Auth/Permission errors, `404` Model Not Found, `422` Unprocessable Entity. Fix your request or credentials—never retry automatically.
- **Retryable (transient):** `429` Rate Limit Exceeded, `408` Request Timeout, `500`/`502`/`503`/`504` Server/Gateway errors, and network read/connect timeouts.

### Retries, Exponential Backoff, and Full Jitter
*Everyday Analogy:* If a crowded coffee shop asks everyone in line to come back in *exactly* 5 seconds, all 50 people will rush the counter at the exact same moment 5 seconds later. Instead, each person should wait a slightly different random amount of time.

- **Exponential backoff** doubles the wait time after each failure (e.g., `1s -> 2s -> 4s -> 8s`).
- **Full jitter** picks a random delay between `0` and the current backoff cap (`random.uniform(0, base * 2**attempt)`). This spreads out retries across clients and prevents "thundering herd" retry storms.
- You can implement this cleanly with `tenacity` or a small custom async retry helper (which also lets you honor `Retry-After` headers).

### Handling `429` Responses and `Retry-After`
When a provider returns `429`, it often includes a `Retry-After` HTTP header (either seconds like `"12"` or an HTTP date). Your retry logic should read `Retry-After` and wait **at least** that long (plus a small random jitter) before trying again, capped at a sensible maximum so a FastAPI request does not hang forever.

### Timeouts (Connect vs. Read vs. Total)
*Everyday Analogy:* Waiting for a phone call has two phases: waiting for the other person to pick up (connect), and waiting while they pause between sentences (read).

With `httpx.Timeout`, always configure granular timeouts:
- **Connect timeout** (e.g., `5.0s`): How long to wait to establish the TCP/TLS connection.
- **Read timeout** (e.g., `30.0s`–`60.0s`): Max silence between bytes/chunks. Crucial for streaming and slow reasoning models.
- **Write/Pool timeout** (e.g., `5.0s`): Waiting to send the body or acquire a connection from the pool.
- **Total request budget** (via `asyncio.wait_for`): An outer ceiling across *all* retries and fallbacks so a user endpoint returns within SLA (*Service Level Agreement*).

### Concurrency Control with `asyncio.Semaphore`
*Everyday Analogy:* A popular restaurant only has 10 tables. Even if 200 people arrive at once, a host seats 10 at a time and asks the rest to wait politely in the lobby.

`asyncio.Semaphore(max_in_flight)` caps how many simultaneous LLM HTTP requests your FastAPI worker makes at once. Without it, a traffic spike fires hundreds of concurrent requests, immediately triggering `429`s and exhausting `httpx` connection pools.

### Client-Side Rate Limiting (Token Bucket / Redis)
*Everyday Analogy:* Think of a token bucket like an arcade game dispenser that drops 1 token per second into a cup holding at most 10 tokens. You can spend a burst of 10 tokens at once, but after that you can only play as fast as new tokens drop in.

Semaphores limit *simultaneous* requests; **rate limiters** limit requests or tokens *per minute* (RPM / TPM).
- **Token Bucket (in-memory or Redis):** A bucket holds up to `capacity` tokens and refills at `rate` tokens/second. Each LLM call takes 1 request token (and/or estimated prompt tokens) before sending.
- **Redis rate limiter:** When running multiple FastAPI workers (e.g., 4 Uvicorn workers or multiple Kubernetes pods — *isolated container instances running your app*), an in-memory limiter only protects one process. Storing counters/buckets in **Redis** coordinates limits across your entire fleet.

### Caching (Exact, Semantic, and Provider Prompt Caching)
*Everyday Analogy:* Instead of solving the exact same math problem from scratch every time someone asks, you write the answer on a sticky note (**exact cache**), recognize rephrased versions of the same question (**semantic cache**), or keep the first 10 pages of the textbook open on your desk (**provider prompt caching**).

The fastest, cheapest LLM call is the one you do not make—or the one where the provider skips recomputing your prompt prefix:
1. **Exact Response Caching (Redis):** Hash `(model, system_prompt, messages, temperature=0)` into a cache key. Great for FAQ bots, classification, and deterministic extraction.
2. **Semantic Caching (Redis + Vector Similarity):** Embed the user query and check if a nearly identical question (e.g., cosine similarity — *a 0-to-1 score measuring how similar two text embeddings are* — > `0.95`) was answered recently.
3. **Provider Prompt Caching:** OpenAI, Anthropic, and Gemini cache long, repeated prompt prefixes (like a 10,000-token system prompt + tool definitions) on their servers, discounting cached input tokens by **50%–90%** and cutting time-to-first-token. Keep static instructions at the *top* of your messages and dynamic user data at the *bottom* to maximize prefix cache hits.

### Fallback Models & Circuit Breakers
- **Fallback Models:** If `primary_model` (e.g., `gpt-4.1` or `claude-sonnet-4-20250514`) fails with `429`, `5xx`, or timeout after retries, automatically fall back to a secondary model or provider (e.g., `gpt-4.1-mini` or another region/vendor). Never fall back on `400` validation errors!
- **Circuit Breaker:** *Everyday Analogy:* An electrical breaker in your house trips when there is a short circuit so your wires do not melt. If a provider fails 5 times in a row, the breaker **opens** for 30 seconds—immediately routing traffic to the fallback model without wasting time on doomed primary requests. After 30 seconds (**half-open**), it lets one probe request through; if it succeeds, the breaker **closes**.

### Token Accounting and Cost Estimation (`Decimal` / Microdollars)
Every LLM response reports `usage` with at least:
- `input_tokens` (total prompt tokens, including cached; note Anthropic reports non-cached separately)
- `cached_input_tokens` (prefix-cached prompt tokens, billed at a discount)
- `output_tokens` (completion tokens, usually 3x–5x more expensive than input)

**Never use Python `float` for money.** Binary floating-point math causes rounding drift (`0.1 + 0.2 == 0.30000000000000004`). Store pricing per 1M tokens using `decimal.Decimal` or integer **microdollars** (`$1.00 = 1_000_000` microdollars) in PostgreSQL `NUMERIC` or `BIGINT` columns.

### Batch APIs for Offline Work
*Everyday Analogy:* Using a Batch API is like shipping a pallet of books via ground freight instead of overnight air—it takes up to 24 hours to arrive, but costs half as much.

If a task does not need a live HTTP response—such as nightly document summarization, bulk tagging, or evaluation runs—use the provider's **Batch API** (OpenAI Batch, Anthropic Message Batches, Gemini Batch):
- **50% cost discount** compared to real-time synchronous APIs.
- **24-hour SLA** (often completes much faster).
- **Workflow:** Write requests to a `.jsonl` (*JSON Lines*) file (each line has a `custom_id` + request payload), upload/submit the batch, poll status periodically from a background worker, and download the output `.jsonl`.

---

## 4. How It Works Under the Hood

A production FastAPI LLM call should pass through a layered resilience pipeline so cheap checks happen first and expensive network calls are protected:

```mermaid
flowchart LR
    Req["FastAPI Request"] --> Cache{"Redis Cache Hit?"}
    Cache -- "Yes" --> Return["Return Cached Response"]
    Cache -- "No" --> RL["Redis Rate Limiter"]
    RL --> Sem["asyncio.Semaphore"]
    Sem --> CB{"Circuit Breaker Open?"}
    CB -- "No" --> Primary["Primary Model + Retry/Jitter"]
    Primary -- "Success" --> Cost["Log Tokens & Decimal Cost"]
    Primary -- "429/5xx/Timeout" --> Fallback["Fallback Model"]
    CB -- "Yes (Fast Fail)" --> Fallback
    Fallback --> Cost
    Cost --> SaveCache["Store in Redis Cache"]
    SaveCache --> Return
```

Notice the ordering:
1. **Cache first:** Zero latency, zero cost, zero rate-limit consumption.
2. **Rate limiter + Semaphore:** Smooths bursts before packets leave your server.
3. **Circuit breaker + Primary with Retry/Jitter:** Protects against transient blips, but trips fast during full outages.
4. **Fallback + Cost Accounting:** Keeps the feature alive and records exact `Decimal` spend regardless of which model answered.

> **Deep Dive (Optional / Skim for Now):**
> **Why Full Jitter Beats Equal Jitter and Plain Exponential Backoff**
> In a classic AWS Architecture Blog study (*Exponential Backoff And Jitter*), Marc Brooker simulated hundreds of clients contending for a shared resource. Plain exponential backoff (`base * 2^attempt`) caused massive synchronized spikes. **Full jitter** (`random(0, min(cap, base * 2^attempt))`) reduced total server work and completion time dramatically because clients spread evenly across the entire `[0, cap]` interval instead of clustering in the upper half.

---

## 5. Step-by-Step Code Examples

### Example 1: Error Classification, `Retry-After` + Full Jitter, `asyncio.Semaphore`, and Fallback Model

This self-contained, runnable example demonstrates the core resilience engine: classifying errors, honoring `Retry-After`, bounding concurrency with `asyncio.Semaphore`, and failing over to a secondary model.

```python
import asyncio
import random
from dataclasses import dataclass
from typing import Any


class LLMError(Exception):
    """Base error for LLM gateway calls."""


class NonRetryableLLMError(LLMError):
    """400/401/403/404 errors that must fail immediately."""


class RetryableLLMError(LLMError):
    """429/5xx/timeout errors eligible for retry and fallback."""

    def __init__(self, message: str, retry_after: float | None = None) -> None:
        super().__init__(message)
        self.retry_after = retry_after


def classify_http_error(status_code: int, retry_after_header: str | None = None) -> LLMError:
    """Map HTTP status codes to retryable vs. non-retryable exceptions."""
    retry_after: float | None = None
    if retry_after_header is not None:
        try:
            retry_after = max(0.0, float(retry_after_header))
        except ValueError:
            retry_after = None

    if status_code == 429:
        return RetryableLLMError("Rate limit exceeded (429)", retry_after=retry_after)
    if status_code in (408, 500, 502, 503, 504):
        return RetryableLLMError(f"Transient provider error ({status_code})")
    if 400 <= status_code < 500:
        return NonRetryableLLMError(f"Client error ({status_code}): fix request or auth")
    return RetryableLLMError(f"Unexpected status ({status_code})")


@dataclass
class GatewayResponse:
    model_used: str
    text: str
    attempts: int


class ResilientLLMGateway:
    def __init__(self, max_concurrency: int = 5, max_retries: int = 3) -> None:
        self._semaphore = asyncio.Semaphore(max_concurrency)
        self._max_retries = max_retries

    async def _call_provider(self, model: str, prompt: str, attempt: int) -> str:
        """Simulated provider call: primary fails with 429/503, fallback succeeds."""
        await asyncio.sleep(0.02)
        if model == "gpt-4.1" and attempt == 1:
            raise classify_http_error(429, retry_after_header="0.05")
        if model == "gpt-4.1":
            raise classify_http_error(503)
        return f"[{model}] Answer to: {prompt}"

    async def _call_with_retry(self, model: str, prompt: str) -> tuple[str, int]:
        base_delay = 0.05
        max_delay = 1.0
        last_error: RetryableLLMError | None = None

        for attempt in range(1, self._max_retries + 1):
            try:
                async with self._semaphore:
                    text = await asyncio.wait_for(
                        self._call_provider(model, prompt, attempt),
                        timeout=5.0,
                    )
                return text, attempt
            except asyncio.TimeoutError as exc:
                last_error = RetryableLLMError(f"Timeout calling {model}")
                last_error.__cause__ = exc  # Preserve original TimeoutError in exception chain
            except NonRetryableLLMError:
                raise  # Never retry 400/401/404
            except RetryableLLMError as exc:
                last_error = exc

            if attempt == self._max_retries:
                break

            # Exponential backoff with full jitter, respecting Retry-After
            cap = min(max_delay, base_delay * (2 ** (attempt - 1)))
            jitter_delay = random.uniform(0.0, cap)
            wait_seconds = max(jitter_delay, last_error.retry_after or 0.0)
            await asyncio.sleep(wait_seconds)

        assert last_error is not None  # Narrow type: loop always sets last_error before breaking
        raise last_error

    async def generate(
        self,
        prompt: str,
        primary_model: str = "gpt-4.1",
        fallback_model: str = "gpt-4.1-mini",
    ) -> GatewayResponse:
        try:
            text, attempts = await self._call_with_retry(primary_model, prompt)
            return GatewayResponse(model_used=primary_model, text=text, attempts=attempts)
        except RetryableLLMError:
            text, attempts = await self._call_with_retry(fallback_model, prompt)
            return GatewayResponse(
                model_used=fallback_model,
                text=text,
                attempts=self._max_retries + attempts,
            )


async def main() -> None:
    gateway = ResilientLLMGateway(max_concurrency=4, max_retries=2)
    result = await gateway.generate("Explain idempotency in 1 sentence.")
    print(result)


if __name__ == "__main__":
    asyncio.run(main())
```

---

### Example 2: Token Accounting & `Decimal` Cost Calculator

Always calculate costs with `Decimal` using a per-1M-token pricing table that separates `input`, `cached_input`, and `output` tokens.

```python
from dataclasses import dataclass
from decimal import Decimal, ROUND_HALF_UP


@dataclass(frozen=True)
class ModelPricing:
    """USD price per 1,000,000 tokens."""
    input_per_1m: Decimal
    cached_input_per_1m: Decimal
    output_per_1m: Decimal


PRICING_TABLE: dict[str, ModelPricing] = {
    "gpt-4.1": ModelPricing(
        input_per_1m=Decimal("2.00"),
        cached_input_per_1m=Decimal("0.50"),
        output_per_1m=Decimal("8.00"),
    ),
    "gpt-4.1-mini": ModelPricing(
        input_per_1m=Decimal("0.40"),
        cached_input_per_1m=Decimal("0.10"),
        output_per_1m=Decimal("1.60"),
    ),
    "claude-sonnet-4-20250514": ModelPricing(
        input_per_1m=Decimal("3.00"),
        cached_input_per_1m=Decimal("0.30"),
        output_per_1m=Decimal("15.00"),
    ),
}

ONE_MILLION = Decimal("1000000")


@dataclass(frozen=True)
class TokenUsage:
    input_tokens: int
    cached_input_tokens: int
    output_tokens: int


def calculate_cost_usd(
    model: str,
    usage: TokenUsage,
    is_batch: bool = False,
) -> Decimal:
    """Compute exact USD cost (rounded to 6 decimal places / microdollars)."""
    if model not in PRICING_TABLE:
        raise ValueError(f"Unknown model pricing: {model}")

    pricing = PRICING_TABLE[model]
    uncached_input = max(0, usage.input_tokens - usage.cached_input_tokens)

    input_cost = (Decimal(uncached_input) / ONE_MILLION) * pricing.input_per_1m
    cached_cost = (Decimal(usage.cached_input_tokens) / ONE_MILLION) * pricing.cached_input_per_1m
    output_cost = (Decimal(usage.output_tokens) / ONE_MILLION) * pricing.output_per_1m

    total = input_cost + cached_cost + output_cost
    if is_batch:
        total *= Decimal("0.5")  # 50% Batch API discount

    # Round Decimal to 6 decimal places (microdollars) using standard half-up rounding
    return total.quantize(Decimal("0.000001"), rounding=ROUND_HALF_UP)


if __name__ == "__main__":
    usage = TokenUsage(input_tokens=12_000, cached_input_tokens=10_000, output_tokens=500)
    realtime_cost = calculate_cost_usd("gpt-4.1", usage, is_batch=False)
    batch_cost = calculate_cost_usd("gpt-4.1", usage, is_batch=True)
    print(f"Real-time cost: ${realtime_cost}")
    print(f"Batch API cost: ${batch_cost}")
```

---

### Example 3: Client-Side Token Bucket + Circuit Breaker

Here is a clean, lightweight in-memory Token Bucket and Circuit Breaker (for multi-worker FastAPI deployments, back the bucket and breaker state with Redis).

```python
import time


class TokenBucket:
    """Client-side rate limiter using the token bucket algorithm."""

    def __init__(self, capacity: float, refill_per_second: float) -> None:
        self.capacity = capacity
        self.refill_per_second = refill_per_second
        self.tokens = capacity
        # Monotonic clock never jumps backward (unlike wall-clock time), ideal for intervals
        self.last_refill = time.monotonic()

    def allow(self, cost: float = 1.0) -> bool:
        now = time.monotonic()
        elapsed = now - self.last_refill
        self.tokens = min(self.capacity, self.tokens + elapsed * self.refill_per_second)
        self.last_refill = now
        if self.tokens >= cost:
            self.tokens -= cost
            return True
        return False


class CircuitBreaker:
    """Trips open after consecutive failures to avoid hammering a down provider."""

    def __init__(self, failure_threshold: int = 5, recovery_seconds: float = 30.0) -> None:
        self.failure_threshold = failure_threshold
        self.recovery_seconds = recovery_seconds
        self.failures = 0
        self.opened_at: float | None = None

    def is_open(self) -> bool:
        if self.opened_at is None:
            return False
        if (time.monotonic() - self.opened_at) >= self.recovery_seconds:
            return False  # Half-open: allow a probe request
        return True

    def record_success(self) -> None:
        self.failures = 0
        self.opened_at = None

    def record_failure(self) -> None:
        self.failures += 1
        if self.failures >= self.failure_threshold:
            self.opened_at = time.monotonic()


if __name__ == "__main__":
    bucket = TokenBucket(capacity=2, refill_per_second=1.0)
    print("Allowed 1:", bucket.allow())
    print("Allowed 2:", bucket.allow())
    print("Allowed 3:", bucket.allow())  # False until refill

    cb = CircuitBreaker(failure_threshold=2, recovery_seconds=10.0)
    cb.record_failure()
    cb.record_failure()
    print("Circuit open:", cb.is_open())
```

---

## 6. Common Beginner Mistakes

1. **Retrying `400` or `401` errors:** Retrying an invalid JSON schema or expired API key wastes latency and can get your IP/account temporarily blocked. Only retry `429`, `408`, `5xx`, and network timeouts.
2. **Retrying without jitter:** Fixed `await asyncio.sleep(2)` causes all failed requests to slam the provider at the exact same millisecond.
3. **Using `float` for cost tracking:** `float` introduces precision errors when summing millions of tiny per-request costs. Always use `Decimal` or integer microdollars.
4. **Ignoring `cached_input_tokens`:** Billing cached prompt tokens at the full input rate overstates your actual spend by 2x–10x and hides the ROI of prompt caching.
5. **Using synchronous Batch work in a live endpoint:** Never poll a Batch API job inside a FastAPI request handler—Batch APIs have up to a 24-hour SLA. Submit and poll them from background workers.
6. **Putting dynamic data at the top of the prompt:** If you put `Current time: ...` or `user_id` at line 1 of the system prompt, you break **provider prompt caching** on every single request.

---

## 7. Real-World Usage in FastAPI Backends

In a production FastAPI service:
- **Lifespan `httpx.AsyncClient`:** Create one shared `httpx.AsyncClient` in FastAPI's `lifespan` with explicit `httpx.Timeout(connect=5.0, read=45.0, write=5.0, pool=5.0)` and `httpx.Limits(max_connections=100, max_keepalive_connections=20)`.
- **Redis Exact Cache:** Before calling the LLM, hash `(model, normalized_messages, temperature)` with SHA-256 and check `await redis.get(cache_key)`. Set a TTL (e.g., `3600` seconds) when `temperature == 0`.
- **Batch API Pipeline:** Expose `POST /jobs/bulk-summarize` that writes a `.jsonl` file (one line per item with `custom_id`), uploads it to `/v1/batches`, saves the `batch_id` in PostgreSQL, and returns `202 Accepted`. A scheduled Arq/Celery cron job polls `/v1/batches/{batch_id}` every few minutes and persists results once `status == "completed"`.

---

## 8. Quick Cheat Sheet

| Mechanism | What Problem It Solves | Key Rule |
| :--- | :--- | :--- |
| **Error Classification** | Wasting time retrying permanent bugs | Retry `429`/`5xx`/timeout; fail fast on `400`/`401`/`404` |
| **Backoff + Full Jitter** | Thundering herd retry storms | `random.uniform(0, min(cap, base * 2**attempt))` |
| **`Retry-After` Header** | Hitting `429` repeatedly during cooldown | Sleep `max(jitter_delay, retry_after)` |
| **`asyncio.Semaphore`** | Flooding provider with too many concurrent calls | Bound in-flight calls per worker |
| **Redis Rate Limiter** | Exceeding org-wide RPM/TPM across pods | Share token bucket state in Redis |
| **Response + Prompt Cache** | Paying repeatedly for identical prefixes/queries | Static instructions first; cache `temp=0` in Redis |
| **Circuit Breaker + Fallback** | Primary model/provider outage | Open after N failures; route to secondary model |
| **`Decimal` Accounting** | Floating-point money drift | Track `input`, `cached_input`, `output` per 1M tokens |
| **Batch APIs** | Expensive offline bulk processing | 50% discount, 24h SLA, JSONL upload + worker poll |

---

## 9. Practice Exercises

1. **Extend `ResilientLLMGateway` with a `CircuitBreaker`:** Wire the `CircuitBreaker` class from Example 3 into `ResilientLLMGateway.generate()` so that if `primary_model` is open, it skips directly to `fallback_model`.
2. **Redis Exact Cache Wrapper:** Write an async helper `cached_generate(redis, key_payload, fn)` that hashes `key_payload` with `hashlib.sha256`, checks Redis, and stores the JSON response with a 10-minute TTL on cache miss.
3. **JSONL Batch Generator:** Write a Python function that takes a list of `{"id": str, "text": str}` items and writes a valid `.jsonl` file formatted for an LLM Batch API, then computes the estimated 50%-discounted cost using `calculate_cost_usd(..., is_batch=True)`.

---

## 10. Mastery Checkpoint

Before moving to Chapter 9, confirm you can answer yes to all of these:
- [ ] Can I explain why `400` and `401` errors must never be retried, while `429` and `503` should be?
- [ ] Can I implement exponential backoff with full jitter that also respects `Retry-After`?
- [ ] Do I know the difference between `connect` timeout, `read` timeout, and an overall `asyncio.wait_for` budget?
- [ ] Can I explain how `asyncio.Semaphore`, a Redis token bucket, and a circuit breaker protect a FastAPI backend in different ways?
- [ ] Can I compute exact LLM costs in `Decimal` accounting for `input`, `cached_input`, `output`, and Batch API 50% discounts?
