# Chapter 3: AI Observability

> **Navigation:** [← Chapter 2: AI Workload Management](./ch02-ai-workload-management.md) | [Phase 16 Home](./README.md) | [Chapter 4: AI Evaluation Infrastructure →](./ch04-ai-evaluation-infrastructure.md)

---

## 1. Introduction

In traditional web backends, observability answers three questions: *Did the request return `200 OK`? How many milliseconds did the SQL query take? Which line threw an exception?*

In production AI systems built with **FastAPI**, those questions are no longer enough. An LLM endpoint can return `200 OK` in 1.8 seconds and still be completely broken: it may have hallucinated, burned \$0.45 on an unnecessary 4-step agent loop, leaked a customer's email address into third-party logs, or hit a silent `max_tokens` truncation (`finish_reason="length"`).

**AI Observability** extends standard distributed tracing, metrics, and structured logging into the probabilistic world of prompts, tokens, RAG retrievals, tool calls, and multi-step agent trajectories—while scrubbing sensitive data *before* a single byte leaves your FastAPI process.

---

## 2. Prerequisites

Before diving into AI observability, you should be comfortable with:
- **FastAPI middleware and dependency injection** (`Request`, `Response`, `BaseHTTPMiddleware` or pure ASGI [Asynchronous Server Gateway Interface — Python's async web server standard] middleware).
- **Python `contextvars`** (async-safe per-request storage) for propagating request-scoped metadata across `async`/`await` boundaries.
- **Basic OpenTelemetry concepts** (traces, spans, parent-child span relationships, attributes, and exporters).
- **Async background workers** from [Chapter 2: AI Workload Management](./ch02-ai-workload-management.md) (e.g., Arq or Celery workers executing long-running AI jobs).

---

## 3. Simple Point-by-Point Explanations

### 3.1 Request Tracing (Correlation Across FastAPI → Worker → LLM)
**Analogy:** Imagine ordering a custom cake at a bakery. The cashier writes order `#4821` on a ticket, hands it to the baker, who hands it to the decorator, who hands it to the delivery driver. No matter who you ask, `#4821` links every step together.

In a FastAPI AI backend, a single user request often hops from an HTTP endpoint → an Arq/Celery background worker → a vector database → an LLM gateway → external tool APIs. **Trace IDs** (and **Correlation IDs**) are that `#4821` ticket: generated at the FastAPI edge (or accepted from an upstream `traceparent` [W3C standard HTTP header carrying trace/span IDs] header) and propagated into every worker job, log line, and LLM call.

### 3.2 Model Call Tracing
**Analogy:** A flight data recorder ("black box") doesn't just log "the plane flew"; it logs altitude, airspeed, fuel burn, and why the landing gear deployed.

For every LLM call, a model span records:
- **Model & Parameters:** `model="gpt-4o-mini"`, `temperature=0.2`, `max_tokens=1024`.
- **TTFT (Time to First Token):** How long the user waited before seeing the *first* streamed token.
- **Total Latency:** How long until the final token arrived.
- **`finish_reason`:** Why generation stopped (`"stop"`, `"length"`, `"tool_calls"`, `"content_filter"`). A spike in `"length"` means responses are being silently cut off!

### 3.3 Prompt and Response Logging (with Opt-Out / Redaction)
**Analogy:** A bank records customer support calls for quality assurance, but pauses the recording—or beeps out the audio—when the customer reads their credit card number.

Logging raw prompts and completions makes debugging 10x faster, *but* prompts frequently contain PII (Personally Identifiable Information), secrets, or regulated data (HIPAA [healthcare], GDPR [EU privacy], PCI [payment cards]). Production AI backends must support:
1. **Automatic PII/secret scrubbing** before storage.
2. **Tenant-level or route-level opt-out** (e.g., `log_prompts=False` for Zero Data Retention enterprise tenants, logging only metadata like token counts and latency).

### 3.4 Token Usage (`input`, `output`, `cached_input`)
**Analogy:** Electricity billing where off-peak power is cheaper than peak power.

Modern LLM providers bill separately for:
- **`input_tokens`**: Fresh prompt tokens sent to the model.
- **`cached_input_tokens`**: Repeated system prompts or few-shot prefixes served from provider prompt cache (typically 50%–90% cheaper).
- **`output_tokens`**: Generated tokens (usually 3x–10x more expensive per token than input tokens).

Tracking all three separately is mandatory for accurate cost attribution and cache-hit optimization.

### 3.5 Cost Tracking (`Decimal` Microdollar Ledger)
**Analogy:** Counting every cent in an accounting ledger instead of rounding to the nearest dollar with floating-point approximations.

A single LLM call might cost `$0.000142`. Using Python `float` across millions of calls introduces binary rounding drift (`0.1 + 0.2 != 0.3`). Instead, production AI backends compute costs using Python's `decimal.Decimal` or integer **microdollars** (`1 USD = 1,000,000 microdollars`, i.e., `1e-6` USD) in an append-only usage ledger.

### 3.6 Latency Monitoring (`p50` / `p95` / `p99`, TTFT vs. TPOT)
**Analogy:** Average commute time lies if 9 days take 20 minutes and 1 day takes 3 hours. Percentiles tell the truth.

- **`p50` (median):** Typical experience for half your users.
- **`p95` / `p99`:** Tail latency—what your unluckiest 5% and 1% of users endure.
- **TTFT (Time to First Token):** Perceived responsiveness when streaming.
- **TPOT (Time Per Output Token):** Reading speed once streaming starts: `(total_latency - ttft) / max(output_tokens - 1, 1)`.

### 3.7 Tool Execution Tracing
**Analogy:** Tracking each pit stop during a race—how long it took to change tires versus refuel.

When an agent calls `search_knowledge_base()` or `query_orders_db()`, each tool invocation gets its own child span capturing tool name, sanitized arguments, execution duration, success/failure status, and output size.

### 3.8 Agent Trajectory Logging
**Analogy:** Recording the turn-by-turn GPS route a driver took, not just the starting address and destination.

Agents make dynamic decisions: *Think → Call Tool A → Observe Error → Retry Tool A → Call Tool B → Final Answer*. **Trajectory logging** captures the ordered sequence of steps, step count, loop detections, and reasoning/action transitions so you can diagnose *why* an agent wandered off course.

### 3.9 Error Classification
**Analogy:** A hospital triage nurse categorizes arrivals (cardiac, trauma, mild fever) instead of writing "sick person" on every chart.

Grouping every failure as HTTP `500` hides actionable patterns. AI telemetry classifies failures into explicit buckets:
- **`rate_limit`**: Upstream `429` / quota exhaustion (action: backoff, route to fallback provider).
- **`timeout`**: Model or tool exceeded deadline (action: tighten `max_tokens`, check streaming).
- **`validation_error`**: Structured output failed Pydantic schema validation (action: inspect prompt/schema).
- **`tool_error`**: External API/DB tool crashed or returned invalid payload (action: fix tool wrapper).

### 3.10 Sensitive-Data Redaction (In-Process Scrubbing)
**Analogy:** Shredding confidential documents *inside* your office before putting the bag on the curb for recycling.

Never rely on your observability vendor to redact PII *after* you send them the span. Scrubbing **must** happen inside your FastAPI/worker process *before* spans are exported over the network.

### 3.11 OpenTelemetry GenAI Semantic Conventions & Ecosystem Tools
**Analogy:** Universal shipping container dimensions—any crane at any port can lift them.

OpenTelemetry (OTel) defines standardized **GenAI Semantic Conventions** (`gen_ai.*` attributes) so your FastAPI spans work seamlessly with any OTel-compatible backend:
- `gen_ai.system` (e.g., `"openai"`, `"anthropic"`, `"vertex_ai"`)
- `gen_ai.request.model` (e.g., `"gpt-4o-mini"`)
- `gen_ai.usage.input_tokens`, `gen_ai.usage.output_tokens`
- `gen_ai.response.finish_reasons`

Popular AI observability platforms that ingest these traces include **Langfuse** (open-source, self-hostable, prompt/eval/cost-focused), **LangSmith** (deep LangChain/LangGraph tracing and dataset workflows), and **Arize Phoenix** (open-source OTel-native tracing, embeddings/RAG inspection, and evaluation).

---

## 4. How It Works Under the Hood

When a request enters FastAPI, an **ASGI middleware** extracts or creates a `trace_id` and stores it in a Python `contextvars.ContextVar`. Because `asyncio` automatically copies `ContextVar` state across `await` boundaries and `asyncio.create_task`, every downstream service—RAG retrieval, LLM gateway, and tool executor—inherits the active trace without passing `trace_id` manually through every function signature. When work is handed off to an Arq or Celery worker, the `trace_id` is serialized into the job payload and restored at worker startup.

### Diagram 1: Distributed GenAI Trace Tree (FastAPI → Worker → RAG → Agent → Tool)

```mermaid
flowchart TD
    Client["Client Request"] --> FastAPI["FastAPI Middleware (trace_id=tr_9f2a)"]
    FastAPI --> Queue["Arq / Celery Job Enqueue (propagates trace_id)"]
    Queue --> Worker["Background Worker Root Span"]
    Worker --> Agent["Agent Trajectory Span (steps=3)"]
    Agent --> RAG["RAG Retrieval Span (top_k=5, 42ms)"]
    Agent --> LLM1["Model Span: Plan (TTFT=210ms, in=850, out=95)"]
    Agent --> Tool["Tool Span: query_billing_db (118ms, status=ok)"]
    Agent --> LLM2["Model Span: Final Answer (TTFT=190ms, cached=600, out=240)"]
```

Before any span leaves the process, a **Span Processor** intercepts completed spans, runs regex + structural redaction across prompt/response/tool attributes, computes exact microdollar cost into a `Decimal` ledger, and exports only scrubbed telemetry.

### Diagram 2: PII-Redacted Telemetry Export Pipeline

```mermaid
flowchart LR
    App["FastAPI / Worker Span Emitter"] --> Proc["In-Process Span Processor"]
    Proc --> Check{"opt_out == true?"}
    Check -- Yes --> Strip["Drop prompt & response bodies"]
    Check -- No --> Scrub["Regex + Secret Redactor (Email, SSN, API Keys, JWT)"]
    Strip --> Cost["Decimal Microdollar Cost Ledger"]
    Scrub --> Cost
    Cost --> OTel["OTel Exporter (OTLP [OpenTelemetry Protocol] / HTTP)"]
    OTel --> Langfuse["Langfuse / LangSmith / Arize Phoenix"]
```

> **Deep Dive (Optional / Skim for Now):**
> In high-throughput FastAPI backends (>500 req/s), synchronous regex redaction on huge 100k-token prompts can block the `asyncio` event loop. Production systems mitigate this by: (1) truncating logged bodies above a configurable byte cap (e.g., 16 KB) before redaction, (2) using pre-compiled `re.Pattern` objects or Rust-backed Presidio/regex engines, and (3) exporting via OTel's `BatchSpanProcessor` in a dedicated background thread so network I/O never stalls FastAPI request handlers.

---

## 5. Step-by-Step Code Examples

### Example 1: In-Process PII Redactor, `Decimal` Microdollar Ledger & OTel GenAI Span Recorder

This self-contained module implements:
- Automatic in-process PII & API-key scrubbing (`sk-...`, emails, phone numbers, bearer tokens).
- Opt-out mode (`log_prompts=False`) for Zero Data Retention tenants.
- `Decimal` microdollar cost calculation supporting `input`, `cached_input`, and `output` tokens.
- OpenTelemetry GenAI semantic attributes (`gen_ai.system`, `gen_ai.request.model`, `gen_ai.usage.input_tokens`, etc.).
- Error classification (`rate_limit`, `timeout`, `validation_error`, `tool_error`).

```python
from __future__ import annotations

import re
import time
import uuid
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass, field
from decimal import Decimal, ROUND_HALF_UP
from typing import Any, Iterator

# ContextVar with default=None avoids sharing a mutable `{}` across contexts; read with `_trace_ctx.get() or {}`
_trace_ctx: ContextVar[dict[str, Any] | None] = ContextVar("trace_ctx", default=None)

# Pre-compiled patterns for fast in-process redaction BEFORE export
_REDACTION_RULES: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"\bsk-[A-Za-z0-9_-]{16,}\b"), "[REDACTED_API_KEY]"),
    (re.compile(r"\bBearer\s+[A-Za-z0-9._-]{16,}\b", re.IGNORECASE), "Bearer [REDACTED_TOKEN]"),
    (re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b"), "[REDACTED_EMAIL]"),
    (re.compile(r"\b\d{3}-\d{2}-\d{4}\b"), "[REDACTED_SSN]"),
]


def redact_sensitive_text(text: str, max_chars: int = 8000) -> str:
    """Scrub secrets and PII in-process before any telemetry leaves the server."""
    clipped = text[:max_chars]
    for pattern, replacement in _REDACTION_RULES:
        clipped = pattern.sub(replacement, clipped)
    return clipped


# Pricing per 1M tokens in USD (exact Decimal arithmetic)
MODEL_PRICING_PER_1M: dict[str, dict[str, Decimal]] = {
    "gpt-4o-mini": {
        "input": Decimal("0.15"),
        "cached_input": Decimal("0.075"),
        "output": Decimal("0.60"),
    },
    "claude-3-5-sonnet": {
        "input": Decimal("3.00"),
        "cached_input": Decimal("0.30"),
        "output": Decimal("15.00"),
    },
}

MICRODOLLARS_PER_USD = Decimal("1000000")


def calculate_microdollars(
    model: str,
    input_tokens: int,
    output_tokens: int,
    cached_input_tokens: int = 0,
) -> int:
    """Compute exact cost in integer microdollars (1 USD = 1,000,000 microdollars)."""
    prices = MODEL_PRICING_PER_1M.get(
        model,
        {"input": Decimal("1.00"), "cached_input": Decimal("0.50"), "output": Decimal("2.00")},
    )
    # Note: Anthropic's `input_tokens` excludes `cache_read_input_tokens`, so provider
    # adapters should normalize `input_tokens` to total input tokens before calling.
    billable_fresh_input = max(input_tokens - cached_input_tokens, 0)
    usd_cost = (
        (Decimal(billable_fresh_input) * prices["input"])
        + (Decimal(cached_input_tokens) * prices["cached_input"])
        + (Decimal(output_tokens) * prices["output"])
    ) / Decimal("1000000")
    # Round half-up to the nearest integer microdollar (0 decimal places)
    micros = (usd_cost * MICRODOLLARS_PER_USD).quantize(Decimal("1"), rounding=ROUND_HALF_UP)
    return int(micros)


def classify_ai_error(exc: Exception) -> str:
    """Map raw exceptions into actionable AI error categories."""
    msg = str(exc).lower()
    name = type(exc).__name__.lower()
    if "429" in msg or "rate" in msg:
        return "rate_limit"
    if isinstance(exc, TimeoutError) or "timeout" in name or "timed out" in msg:
        return "timeout"
    if "validation" in name or "schema" in msg:
        return "validation_error"
    if "tool" in name or "tool" in msg:
        return "tool_error"
    return "internal_error"


@dataclass
class GenAISpan:
    trace_id: str
    span_id: str
    parent_span_id: str | None
    name: str
    attributes: dict[str, Any] = field(default_factory=dict)
    duration_ms: float = 0.0
    status: str = "ok"
    error_category: str | None = None


class InMemoryTelemetrySink:
    """Collects redacted OTel-style spans and maintains a Decimal microdollar ledger."""

    def __init__(self) -> None:
        self.spans: list[GenAISpan] = []
        self.total_microdollars: int = 0

    def record_span(self, span: GenAISpan) -> None:
        # Enforce redaction on prompt/response/tool payloads right before export
        ctx = _trace_ctx.get() or {}
        opt_out = bool(ctx.get("opt_out_prompt_logging", False))

        for sensitive_key in ("gen_ai.prompt", "gen_ai.completion", "tool.arguments", "tool.output"):
            if sensitive_key in span.attributes:
                if opt_out:
                    span.attributes[sensitive_key] = "[REDACTED_BY_TENANT_OPT_OUT]"
                elif isinstance(span.attributes[sensitive_key], str):
                    span.attributes[sensitive_key] = redact_sensitive_text(
                        span.attributes[sensitive_key]
                    )

        cost_micros = span.attributes.get("gen_ai.cost.microdollars", 0)
        if isinstance(cost_micros, int):
            self.total_microdollars += cost_micros
        self.spans.append(span)

    # @contextmanager lets callers use `with sink.start_span(...) as span:` and auto-records on exit
    @contextmanager
    def start_span(self, name: str, parent_span_id: str | None = None) -> Iterator[GenAISpan]:
        ctx = _trace_ctx.get() or {}
        trace_id = ctx.get("trace_id") or f"tr_{uuid.uuid4().hex[:12]}"
        span = GenAISpan(
            trace_id=trace_id,
            span_id=f"sp_{uuid.uuid4().hex[:8]}",
            parent_span_id=parent_span_id,
            name=name,
        )
        start = time.perf_counter()
        try:
            # Pause here and hand `span` to the `with` block body; resume on exit or exception
            yield span
        except Exception as exc:
            span.status = "error"
            span.error_category = classify_ai_error(exc)
            span.attributes["error.type"] = type(exc).__name__
            span.attributes["error.category"] = span.error_category
            raise
        finally:
            span.duration_ms = round((time.perf_counter() - start) * 1000, 2)
            self.record_span(span)


if __name__ == "__main__":
    sink = InMemoryTelemetrySink()
    # `.set()` returns a reset token so `finally` restores the prior ContextVar state cleanly
    token = _trace_ctx.set({"trace_id": "tr_demo_001", "opt_out_prompt_logging": False})
    try:
        with sink.start_span("gen_ai.chat") as span:
            span.attributes["gen_ai.system"] = "openai"
            span.attributes["gen_ai.request.model"] = "gpt-4o-mini"
            span.attributes["gen_ai.prompt"] = (
                "Email alice@example.com using key sk-1234567890abcdef123456"
            )
            span.attributes["gen_ai.usage.input_tokens"] = 1200
            span.attributes["gen_ai.usage.cached_input_tokens"] = 800
            span.attributes["gen_ai.usage.output_tokens"] = 250
            span.attributes["gen_ai.response.finish_reasons"] = ["stop"]
            span.attributes["gen_ai.ttft_ms"] = 185.4
            span.attributes["gen_ai.cost.microdollars"] = calculate_microdollars(
                "gpt-4o-mini", input_tokens=1200, output_tokens=250, cached_input_tokens=800
            )
    finally:
        _trace_ctx.reset(token)

    recorded = sink.spans[0]
    print("Trace:", recorded.trace_id, "| Duration ms:", recorded.duration_ms)
    print("Sanitized prompt:", recorded.attributes["gen_ai.prompt"])
    print("Ledger microdollars:", sink.total_microdollars)
```

### Example 2: FastAPI Middleware + Agent Trajectory & Tool Tracing Endpoint

This runnable FastAPI app injects `X-Trace-Id` into every request, tracks an agent trajectory (`plan -> tool -> synthesize`), computes TPOT, and exposes `/metrics/latency` for `p50`/`p95`/`p99` monitoring.

```python
from __future__ import annotations

import asyncio
import math
import time
import uuid
from typing import Any

from fastapi import FastAPI, Request, Response
from pydantic import BaseModel

# Reuse helpers from Example 1 in real projects (inlined minimally for standalone run)
from contextvars import ContextVar

trace_id_var: ContextVar[str] = ContextVar("trace_id", default="")
app = FastAPI(title="Observable AI Backend")

# In-memory latency samples (ms) for percentile calculation
LATENCY_SAMPLES_MS: list[float] = []
TRAJECTORY_LOG: list[dict[str, Any]] = []


def percentile(values: list[float], pct: float) -> float:
    """Compute nearest-rank percentile (e.g., p50, p95, p99)."""
    if not values:
        return 0.0
    ordered = sorted(values)
    # Nearest-rank formula: ceil(pct/100 * N) converted to a clamped 0-based index
    idx = max(0, min(len(ordered) - 1, math.ceil((pct / 100.0) * len(ordered)) - 1))
    return round(ordered[idx], 2)


# Note: `@app.middleware("http")` uses BaseHTTPMiddleware under the hood; for SSE
# `StreamingResponse` routes, prefer pure ASGI middleware to avoid response buffering.
@app.middleware("http")
async def trace_context_middleware(request: Request, call_next: Any) -> Response:
    """Inject or propagate trace_id and record end-to-end request latency."""
    incoming_trace = request.headers.get("X-Trace-Id") or f"tr_{uuid.uuid4().hex[:12]}"
    token = trace_id_var.set(incoming_trace)
    start = time.perf_counter()
    try:
        response: Response = await call_next(request)
    finally:
        elapsed_ms = round((time.perf_counter() - start) * 1000, 2)
        LATENCY_SAMPLES_MS.append(elapsed_ms)
        trace_id_var.reset(token)

    response.headers["X-Trace-Id"] = incoming_trace
    return response


class AgentRequest(BaseModel):
    query: str
    tenant_opt_out: bool = False


async def traced_tool_call(tool_name: str, query: str) -> dict[str, Any]:
    """Simulate a traced tool execution."""
    start = time.perf_counter()
    await asyncio.sleep(0.02)
    duration_ms = round((time.perf_counter() - start) * 1000, 2)
    return {"tool": tool_name, "duration_ms": duration_ms, "hits": 3}


@app.post("/v1/agent/ask")
async def ask_agent(payload: AgentRequest) -> dict[str, Any]:
    """Execute a 2-step agent trajectory and emit structured observability telemetry."""
    trace_id = trace_id_var.get()
    trajectory: list[dict[str, Any]] = []

    # Step 1: Tool call
    tool_res = await traced_tool_call("kb_search", payload.query)
    trajectory.append({"step": 1, "action": "tool_call", "detail": tool_res})

    # Step 2: Simulated streamed LLM call with TTFT and TPOT
    llm_start = time.perf_counter()
    await asyncio.sleep(0.03)  # Time to first token
    ttft_ms = round((time.perf_counter() - llm_start) * 1000, 2)
    await asyncio.sleep(0.04)  # Remaining output tokens
    total_llm_ms = round((time.perf_counter() - llm_start) * 1000, 2)
    output_tokens = 120
    tpot_ms = round((total_llm_ms - ttft_ms) / max(output_tokens - 1, 1), 3)

    trajectory.append(
        {
            "step": 2,
            "action": "llm_synthesis",
            "model": "gpt-4o-mini",
            "ttft_ms": ttft_ms,
            "tpot_ms": tpot_ms,
            "finish_reason": "stop",
        }
    )

    TRAJECTORY_LOG.append(
        {
            "trace_id": trace_id,
            "prompt_logged": not payload.tenant_opt_out,
            "steps": trajectory,
        }
    )

    return {
        "trace_id": trace_id,
        "answer": f"Synthesized answer from {tool_res['hits']} documents.",
        "telemetry": {"ttft_ms": ttft_ms, "tpot_ms": tpot_ms, "steps": len(trajectory)},
    }


@app.get("/metrics/latency")
async def get_latency_metrics() -> dict[str, float | int]:
    """Expose p50, p95, and p99 request latencies."""
    return {
        "count": len(LATENCY_SAMPLES_MS),
        "p50_ms": percentile(LATENCY_SAMPLES_MS, 50),
        "p95_ms": percentile(LATENCY_SAMPLES_MS, 95),
        "p99_ms": percentile(LATENCY_SAMPLES_MS, 99),
    }
```

---

## 6. Common Beginner Mistakes

1. **Redacting *after* export (or forgetting tool arguments):** Teams scrub `gen_ai.prompt` but leave `tool.arguments={"email": "bob@corp.com"}` unredacted, leaking PII anyway. Scrub *all* text-bearing span attributes in-process before export.
2. **Using `float` for LLM cost aggregation:** Summing `$0.000012` in IEEE-754 floats (standard binary floating-point numbers) across millions of requests causes billing reconciliation drift. Always use `Decimal` or integer microdollars.
3. **Logging only `total_latency` without `TTFT` or `finish_reason`:** A 4-second streaming response feels instant if `TTFT` is 180 ms, whereas a 1.5-second non-streaming response feels sluggish. Similarly, missing `finish_reason="length"` hides silent answer truncation.
4. **Blocking the FastAPI event loop with synchronous telemetry HTTP calls:** Never `requests.post(...)` to Langfuse/OTel inside an `async def` route. Use async/batched exporters (`BatchSpanProcessor`).
5. **Tracking only `input_tokens` and ignoring `cached_input_tokens`:** Overstates spend by 2x–10x on prompt-cached workloads and hides cache-hit regressions.

---

## 7. Real-World Usage in FastAPI Backends

In production FastAPI deployments:
- **FastAPI Edge:** Pure ASGI middleware reads incoming `traceparent` / `X-Trace-Id`, sets `ContextVar`, and attaches `X-Trace-Id` to the HTTP response so frontend bug reports map directly to backend traces.
- **Background Workers:** When enqueuing an Arq or Celery job, serialize `trace_id` into job metadata and restore it in the worker's `on_job_start` hook.
- **Observability Stack:** Export OTel `gen_ai.*` spans via OTLP to **Langfuse**, **LangSmith**, or **Arize Phoenix** for trace waterfalls, while writing `Decimal` microdollar records to PostgreSQL for tenant billing and quota enforcement.

---

## 8. Quick Cheat Sheet

| Concept | What to Record / Do |
| :--- | :--- |
| **Request Tracing** | `trace_id` via `ContextVar` across FastAPI → Worker → LLM |
| **Model Span** | `gen_ai.system`, `gen_ai.request.model`, `TTFT`, `TPOT`, `finish_reason` |
| **Token Accounting** | `input_tokens`, `cached_input_tokens`, `output_tokens` |
| **Cost Ledger** | `Decimal` or integer microdollars (`1 USD = 1,000,000` micros) |
| **Latency Metrics** | `p50`, `p95`, `p99`; separate `TTFT` from `TPOT` |
| **Error Buckets** | `rate_limit`, `timeout`, `validation_error`, `tool_error` |
| **Redaction Rule** | Scrub PII/keys *in-process* before spans leave FastAPI |
| **Tools** | OpenTelemetry GenAI (`gen_ai.*`), Langfuse, LangSmith, Arize Phoenix |

---

## 9. Practice Exercises

1. **Extend the Redactor:** Add a regex rule to `redact_sensitive_text()` that redacts credit-card-like 16-digit numbers (`\b(?:\d[ -]*?){13,16}\b`) and verify with unit tests that normal integers like `2025` are untouched.
2. **Worker Trace Propagation:** Write a FastAPI endpoint that enqueues a simulated job dict `{"trace_id": trace_id_var.get(), "task": "summarize"}` and a worker coroutine that restores `trace_id_var` before logging a child span.
3. **Cache-Hit Ratio Metric:** Update `InMemoryTelemetrySink` to compute `cache_hit_ratio = cached_input_tokens / input_tokens` across all recorded model spans.

---

## 10. Mastery Checkpoint

You have mastered AI Observability when you can:
- [ ] Propagate a single `trace_id` across FastAPI, background workers, RAG, tools, and LLM calls.
- [ ] Emit OpenTelemetry `gen_ai.*` attributes including `TTFT`, `TPOT`, `finish_reason`, and `cached_input_tokens`.
- [ ] Scrub PII and API keys *in-process* before telemetry leaves your server, with per-tenant opt-out support.
- [ ] Track exact LLM spend using a `Decimal` microdollar ledger and classify errors into `rate_limit`, `timeout`, `validation_error`, and `tool_error`.
