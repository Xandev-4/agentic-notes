# Chapter 4: Structured Outputs

> **Navigation:** [← Chapter 3: Prompt Engineering](./ch03-prompt-engineering.md) | [Phase 13 Home](./README.md) | [Chapter 5: Function and Tool Calling →](./ch05-function-and-tool-calling.md)

---

## 1. Introduction

By default, an LLM is a text-in, text-out engine. If you ask it to extract an invoice total or classify a support ticket, it might reply with:

> *"Sure! Here is the JSON you asked for: ```json\n{\"total\": \"$42.50\"}\n``` Let me know if you need anything else!"*

That conversational wrapper breaks `json.loads()`, crashes your database insert, and leaves your frontend UI blank. In production **FastAPI** backends, you rarely want prose—you want **predictable, strongly typed data structures** that flow directly into Pydantic models, SQLAlchemy/PostgreSQL columns, React components, and downstream APIs.

In this chapter, you will learn how to guarantee that an LLM returns valid, schema-compliant JSON every time—combining **provider-level schema-constrained generation**, **Pydantic v2 validation**, **retry-with-error-feedback repair loops**, and **typed FastAPI boundaries**.

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **Chapter 1–3 of Phase 13** (LLM API basics, provider SDKs, prompt engineering).
- **Pydantic v2** (`BaseModel`, `Field`, `@model_validator`, `model_validate_json()`, `model_json_schema()`).
- **FastAPI** request/response models and async route handlers (`async def`).

---

## 3. Simple Point-by-Point Explanations

### Why Structured Outputs Matter (UI, DB Writes, APIs)
Think of free-form LLM text like a handwritten sticky note, and structured output like a **standardized customs declaration form**.
- **UI rendering:** A React dashboard needs `{ "sentiment": "negative", "score": 0.12 }` to render a red badge—not a three-paragraph essay.
- **Database writes:** PostgreSQL columns expect `DECIMAL(10, 2)` or `INT`, not `"around forty bucks"`.
- **Service-to-service APIs:** Downstream microservices expect deterministic contracts. If a field is missing or has the wrong type, your API returns `500 Internal Server Error` instead of `200 OK`.

### JSON Responses: `json_object` Mode vs. Strict Schema
Providers offer two very different levels of "JSON support":
1. **JSON Mode (`response_format={"type": "json_object"}`):**
   - *Analogy:* A blank sheet of lined paper with the rule *"Write valid JSON."*
   - The model is guaranteed to emit syntactically valid JSON, **but** it can invent any keys, omit required fields, or put strings where integers belong. You still must prompt it with the expected shape and validate everything yourself.
2. **Strict Structured Outputs (`json_schema` with `strict: true`):**
   - *Analogy:* A printed Scantron bubble sheet where **only** valid boxes can be filled in.
   - You supply a **JSON Schema**, and the inference engine constrains the token sampler so it is mathematically impossible for the model to emit invalid keys, wrong types, or missing required fields (assuming it doesn't hit `max_tokens` or refuse).

### JSON Schema Basics (`type`, `properties`, `required`, `additionalProperties: false`, `enum`)
JSON Schema is a standard dictionary describing the shape of JSON data:
- `type`: `"object"`, `"array"`, `"string"`, `"integer"`, `"number"`, `"boolean"`, or `"null"`.
- `properties`: Maps each field name to its sub-schema.
- `required`: List of field names that **must** be present. (In OpenAI's strict mode, **every** property must be listed in `required`; optional fields use `"type": ["string", "null"]`).
- `additionalProperties: false`: Forbids the model from inventing extra keys not in `properties`. Strict mode requires this on every object!
- `enum`: Restricts a field to an exact list of allowed values (e.g., `["low", "medium", "high"]`).

### Schema-Constrained Generation

**Everyday Analogy:** Schema-constrained generation is like a **fill-in-the-blank form with dropdown menus**—the model literally cannot type an invalid key or option because illegal choices are greyed out.

How does a model "know" it cannot emit an invalid key? It isn't just reading your prompt harder—the serving engine actively **masks out** illegal tokens at every decoding step using a finite-state machine (FSM) or context-free grammar (*formal syntax rules defining valid JSON structure*).

### Pydantic Integration (SDK `.parse()`, `response_schema`, and `instructor`)
You don't have to hand-write verbose JSON Schemas. You define a Python `BaseModel` with Pydantic v2, and let your SDK convert it to JSON Schema and parse the response back into a Python object:
- **OpenAI SDK:** `client.chat.completions.parse(..., response_format=MyModel)` (`client.beta.chat.completions.parse` was the older alias) or `client.responses.parse(..., text_format=MyModel)`.
- **Google Gemini SDK (`google-genai`):** `config=types.GenerateContentConfig(response_mime_type="application/json", response_schema=MyModel)`.
- **Anthropic SDK:** Uses tool-calling with a single tool schema (or `instructor` / structured output beta) to enforce a Pydantic model.
- **`instructor` library:** A popular provider-agnostic wrapper around OpenAI, Anthropic, Gemini, and LiteLLM that handles schema conversion, Pydantic validation, and **automatic retries with error feedback**.

### Validation (`model_validate_json` & Business-Rule `@model_validator`)
Even when the JSON syntax and types match your schema, **semantic/business rules** can still fail:
- Schema says `discount_percent` is an `int` and `price` is a `float`.
- Business logic says `discount_price <= original_price`, or `end_date > start_date`, or `items` list cannot be empty.
Pydantic's `model_validate_json(raw_text)` checks types, while `@model_validator(mode="after")` enforces cross-field business rules.

### Invalid Outputs: Truncation, Refusals, and Wrong Types
Things can still go wrong in production:
1. **Truncation (`finish_reason == "length"`):** The response hit `max_tokens` mid-JSON, leaving `{"items": [{"name": "Widg`—invalid JSON even under strict mode!
2. **Safety Refusals:** In OpenAI strict mode, if the model refuses a harmful request, `message.refusal` is populated instead of `message.parsed`.
3. **Wrong Types / Semantic Errors:** In non-strict `json_object` mode (or with weaker local models), the model might output `"price": "$19.99"` instead of `19.99`, or violate a business rule.

### Retry and Repair Strategies

**Everyday Analogy:** Retry and repair is like a **form validator highlighting the exact red-underlined field**—instead of rejecting the whole user request, you hand the model the specific `ValidationError` and let it fix only the broken field.

When Pydantic raises a `ValidationError`, don't immediately fail the user's HTTP request. Append the model's invalid output and the exact `ValidationError` message to the conversation and ask the model to fix only the broken fields. Most frontier models self-correct on the first retry.

### Typed Application Boundaries

**Everyday Analogy:** Typed application boundaries are like **airport customs checkpoints**—what the user sends in (HTTP request), what the LLM extracts (LLM output model), and what your API returns (HTTP response) each have their own distinct schema.

Keep a clean separation in FastAPI between:
- **HTTP Request Model** (what your client sends, e.g., `TicketAnalyzeRequest`),
- **LLM Output Model** (what the LLM produces, e.g., `TicketExtraction`), and
- **HTTP Response Model** (what your API returns, e.g., `TicketAnalyzeResponse`—which may include `ticket_id`, `created_at`, and `extraction` enriched from your database).

### Constrained Decoding Libraries Awareness
When you self-host open-weights models (Llama, Qwen, Mistral) with vLLM, SGLang, or llama.cpp (*open-source LLM inference servers*), these libraries power strict JSON and grammar generation under the hood:
- **Outlines:** Pioneered FSM-based regex and JSON Schema token masking in Python.
- **Guidance:** Microsoft's library for interleaved generation and grammar constraints.
- **xgrammar:** High-performance C++ context-free grammar engine used by vLLM and SGLang for near-zero-overhead structured decoding.
- **llguidance:** Rust-based ultra-fast structured output engine used in modern inference servers.

---

## 4. How It Works Under the Hood

### Schema-Constrained Decoding (FSM / Grammar Masking)
> **Deep Dive (Optional / Skim for Now):**
> Normally, an LLM produces a probability distribution (logits—*raw, unnormalized next-token scores*) over its entire vocabulary (e.g., 100,000+ tokens) and samples the next token. With **constrained decoding**, the inference server compiles your JSON Schema into a **Finite-State Machine (FSM)** or **Pushdown Automaton (CFG)** (*a grammar-aware state machine that tracks nested brackets and braces*) *before* generation begins.
>
> At each token step:
> 1. The FSM tracks the current parser state (e.g., *"just emitted `{`, now expecting a property key quote `"` or `}`"*).
> 2. A **token mask** sets the probability of every token that would violate the grammar to `-infinity` (0% chance).
> 3. The sampler can **only** pick from valid next tokens.

```mermaid
flowchart LR
    Schema["JSON Schema"] --> FSM["Compile to FSM / Grammar"]
    LLM["LLM Logits (100k+ vocab)"] --> Mask["Apply Grammar Mask (-inf to illegal tokens)"]
    FSM --> Mask
    Mask --> Sample["Sample Valid Next Token"]
    Sample --> Append["Append Token & Advance FSM State"]
    Append --> Check{"End of JSON?"}
    Check -- "No" --> LLM
    Check -- "Yes" --> Out["Guaranteed Valid JSON"]
```

> **Deep Dive (Optional / Skim for Now):**
> Compiling a complex JSON Schema into an FSM/grammar takes time on the very first request (tens to hundreds of milliseconds). Production APIs and engines like `xgrammar` **cache compiled grammars** by schema hash so subsequent requests have near-zero latency overhead. Also note that OpenAI's strict mode supports a *subset* of JSON Schema (no `minLength`, `pattern` restrictions in some versions, `additionalProperties: false` required on all objects, and all fields listed in `required`).

### The Validation + Retry/Repair Loop
Even with strict decoding, you still need a validation layer for business rules, truncation (`finish_reason == "length"`), and refusals. Here is the production flow inside a FastAPI service:

```mermaid
flowchart TD
    Req["FastAPI Request"] --> Call["Call LLM with Schema"]
    Call --> Finish{"finish_reason == length or refusal?"}
    Finish -- "Refusal" --> Err422["Return 422 / Safe Fallback"]
    Finish -- "Truncated" --> RetryCheck{"Retries left?"}
    Finish -- "stop" --> Val["Pydantic model_validate_json() + @model_validator"]
    Val -- "Valid" --> Resp["Return Typed FastAPI Response"]
    Val -- "ValidationError" --> RetryCheck
    RetryCheck -- "Yes" --> Repair["Append Error Feedback to Messages"]
    Repair --> Call
    RetryCheck -- "No" --> Err502["Raise 502 Bad Gateway / Log Alert"]
```

---

## 5. Step-by-Step Code Examples

### Example 1: Pydantic v2 Schema Generation + Business-Rule Validation
Let's define a strict Pydantic model for extracting an e-commerce order summary, inspect the generated JSON Schema, and test `model_validate_json()` with a `@model_validator`.

```python
import json
from typing import Literal
from pydantic import BaseModel, Field, ValidationError, model_validator


class LineItem(BaseModel):
    model_config = {"extra": "forbid"}  # Translates to additionalProperties: false

    sku: str = Field(description="Product SKU code, e.g. 'SKU-101'")
    quantity: int = Field(ge=1, description="Number of units ordered")
    unit_price: float = Field(gt=0, description="Price per single unit in USD")


class OrderExtraction(BaseModel):
    model_config = {"extra": "forbid"}

    order_id: str = Field(description="Order identifier")
    priority: Literal["standard", "express", "overnight"]
    items: list[LineItem] = Field(min_length=1)
    subtotal: float = Field(ge=0)
    discount_amount: float = Field(ge=0)
    total: float = Field(ge=0)

    @model_validator(mode="after")  # Runs after fields are parsed to enforce cross-field business rules
    def check_totals_match(self) -> "OrderExtraction":
        expected_subtotal = round(
            sum(item.quantity * item.unit_price for item in self.items), 2
        )
        if abs(self.subtotal - expected_subtotal) > 0.01:
            raise ValueError(
                f"subtotal ({self.subtotal}) does not match sum of items ({expected_subtotal})"
            )
        expected_total = round(self.subtotal - self.discount_amount, 2)
        if expected_total < 0:
            raise ValueError("discount_amount cannot exceed subtotal")
        if abs(self.total - expected_total) > 0.01:
            raise ValueError(
                f"total ({self.total}) must equal subtotal - discount_amount ({expected_total})"
            )
        return self


# 1. Inspect the JSON Schema sent to an LLM provider
schema = OrderExtraction.model_json_schema()
print("Generated JSON Schema keys:", list(schema.keys()))
print("additionalProperties:", schema.get("additionalProperties"))

# 2. Validate a valid JSON string from an LLM
good_json = json.dumps({
    "order_id": "ORD-9001",
    "priority": "express",
    "items": [{"sku": "SKU-101", "quantity": 2, "unit_price": 15.0}],
    "subtotal": 30.0,
    "discount_amount": 5.0,
    "total": 25.0,
})
order = OrderExtraction.model_validate_json(good_json)
print("Validated order:", order.order_id, "total:", order.total)

# 3. Catch a business-rule violation
bad_math_json = json.dumps({
    "order_id": "ORD-9001",
    "priority": "express",
    "items": [{"sku": "SKU-101", "quantity": 2, "unit_price": 15.0}],
    "subtotal": 30.0,
    "discount_amount": 5.0,
    "total": 99.0,  # Wrong total!
})
try:
    OrderExtraction.model_validate_json(bad_math_json)
except ValidationError as exc:
    print("Caught business rule error:", exc.errors()[0]["msg"])
```

### Example 2: Provider SDK `.parse()` / `response_schema` Patterns (Reference)
Here is how you pass that exact `OrderExtraction` model to the major SDKs and `instructor`:

```python
# --- OpenAI Python SDK (Chat Completions .parse) ---
# from openai import AsyncOpenAI
# client = AsyncOpenAI()
# completion = await client.chat.completions.parse(  # (beta.chat.completions.parse was the older alias)
#     model="gpt-4o-mini",
#     messages=[{"role": "user", "content": raw_email_text}],
#     response_format=OrderExtraction,
# )
# if completion.choices[0].message.refusal:
#     raise ValueError(f"Model refused: {completion.choices[0].message.refusal}")
# parsed: OrderExtraction = completion.choices[0].message.parsed

# --- Google Gemini SDK (google-genai) ---
# from google import genai
# from google.genai import types
# gemini_client = genai.Client()
# resp = gemini_client.models.generate_content(
#     model="gemini-2.5-flash",
#     contents=raw_email_text,
#     config=types.GenerateContentConfig(
#         response_mime_type="application/json",
#         response_schema=OrderExtraction,
#     ),
# )
# parsed = OrderExtraction.model_validate_json(resp.text)

# --- Instructor (Provider-agnostic with auto-retry on ValidationError) ---
# import instructor
# from openai import AsyncOpenAI
# inst_client = instructor.from_openai(AsyncOpenAI())
# parsed = await inst_client.chat.completions.create(
#     model="gpt-4o-mini",
#     response_model=OrderExtraction,
#     max_retries=2,
#     messages=[{"role": "user", "content": raw_email_text}],
# )
```

### Example 3: Simulated Retry-with-Error-Feedback Repair Loop
Let's build a runnable async repair loop that detects `finish_reason == "length"`, refusals, and Pydantic `ValidationError`s, and feeds the exact error back to the LLM so it can self-correct.

```python
import asyncio
import json
from dataclasses import dataclass
from typing import Any, Callable, Awaitable
from pydantic import BaseModel, Field, ValidationError, model_validator


class SupportTicket(BaseModel):
    model_config = {"extra": "forbid"}

    category: str = Field(description="One of: billing, technical, account")
    urgency: int = Field(ge=1, le=5)
    summary: str = Field(min_length=5)

    @model_validator(mode="after")
    def validate_category(self) -> "SupportTicket":
        allowed = {"billing", "technical", "account"}
        if self.category not in allowed:
            raise ValueError(f"category must be one of {sorted(allowed)}, got '{self.category}'")
        return self


@dataclass
class MockLLMResponse:
    content: str | None
    finish_reason: str = "stop"
    refusal: str | None = None


async def extract_with_repair(
    llm_call: Callable[[list[dict[str, str]]], Awaitable[MockLLMResponse]],  # Async fn: messages -> response
    user_text: str,
    model_cls: type[BaseModel],
    max_retries: int = 2,
) -> BaseModel:
    messages: list[dict[str, str]] = [
        {"role": "system", "content": "Extract structured ticket JSON."},
        {"role": "user", "content": user_text},
    ]

    last_error: str = "Unknown error"
    for attempt in range(1, max_retries + 2):  # 1 initial attempt + max_retries retries
        resp = await llm_call(messages)

        if resp.refusal:
            raise PermissionError(f"LLM refused request: {resp.refusal}")

        if resp.finish_reason == "length":
            last_error = "Output was truncated (finish_reason=length). Return a shorter JSON."
            messages.append({"role": "assistant", "content": resp.content or ""})
            messages.append({"role": "user", "content": f"Error: {last_error}"})
            continue

        try:
            return model_cls.model_validate_json(resp.content or "")
        except ValidationError as exc:
            last_error = str(exc)
            print(f"[Attempt {attempt}] Validation failed, sending error feedback...")
            messages.append({"role": "assistant", "content": resp.content or ""})
            messages.append({
                "role": "user",
                "content": (
                    f"Your JSON failed validation with this error:\n{last_error}\n"
                    "Please fix ONLY the invalid fields and return valid JSON."
                ),
            })

    raise ValueError(f"Failed after {max_retries + 1} attempts. Last error: {last_error}")


async def main() -> None:
    call_count = 0

    async def fake_llm(messages: list[dict[str, str]]) -> MockLLMResponse:
        nonlocal call_count  # Lets this inner function increment call_count from main()
        call_count += 1
        if call_count == 1:
            # First attempt: wrong category and out-of-range urgency
            return MockLLMResponse(
                content=json.dumps({
                    "category": "refunds",
                    "urgency": 99,
                    "summary": "Cannot pay invoice",
                })
            )
        # Second attempt: LLM reads the ValidationError and repairs its output
        return MockLLMResponse(
            content=json.dumps({
                "category": "billing",
                "urgency": 4,
                "summary": "Cannot pay invoice",
            })
        )

    ticket = await extract_with_repair(fake_llm, "I can't pay my invoice!", SupportTicket)
    print("Repaired & validated ticket:", ticket.model_dump())


asyncio.run(main())
```

### Example 4: FastAPI Endpoint with Typed Application Boundaries
This complete FastAPI example separates the HTTP request/response models from the internal LLM extraction model.

```python
from datetime import datetime, timezone
import json
from typing import Literal
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field, ValidationError

app = FastAPI(title="Structured Output Service")


# 1. HTTP Request Boundary
class TicketClassifyRequest(BaseModel):
    customer_id: str = Field(min_length=1)
    message: str = Field(min_length=5, max_length=2000)


# 2. Internal LLM Output Boundary
class LLMClassification(BaseModel):
    model_config = {"extra": "forbid"}

    department: Literal["billing", "support", "sales"]
    priority: Literal["low", "medium", "high"]
    requires_human: bool
    short_reason: str = Field(max_length=120)


# 3. HTTP Response Boundary (enriched with server metadata)
class TicketClassifyResponse(BaseModel):
    customer_id: str
    classified_at: datetime
    classification: LLMClassification


async def call_llm_structured(prompt: str) -> str:
    # Simulated LLM response; replace with OpenAI/Gemini/Anthropic SDK call
    return json.dumps({
        "department": "billing",
        "priority": "high",
        "requires_human": True,
        "short_reason": "Customer reports duplicate charge on credit card.",
    })


@app.post("/tickets/classify", response_model=TicketClassifyResponse)
async def classify_ticket(payload: TicketClassifyRequest) -> TicketClassifyResponse:
    raw_json = await call_llm_structured(payload.message)
    try:
        llm_result = LLMClassification.model_validate_json(raw_json)
    except ValidationError as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Upstream LLM returned invalid schema: {exc.error_count()} errors",
        ) from exc

    return TicketClassifyResponse(
        customer_id=payload.customer_id,
        classified_at=datetime.now(timezone.utc),
        classification=llm_result,
    )
```

---

## 6. Common Beginner Mistakes

1. **Using `json.loads()` without Pydantic validation:**
   - `json.loads()` only checks syntax. It will happily accept `{"age": "twenty"}` or `{}` and blow up later in your database layer. Always use `MyModel.model_validate_json(raw_text)`.
2. **Forgetting `extra="forbid"` (`additionalProperties: false`):**
   - Without `model_config = {"extra": "forbid"}`, OpenAI strict mode rejects your schema, and non-strict models may sneak in hallucinated keys.
3. **Mixing up `json_object` mode with `json_schema` strict mode:**
   - `{"type": "json_object"}` does **not** enforce field names or types. Use `json_schema` (or `.parse()` / `response_schema`) whenever your provider supports it.
4. **Ignoring `finish_reason == "length"` and `refusal`:**
   - If you hit `max_tokens`, the JSON is cut in half. Check `finish_reason` and `refusal` *before* calling `model_validate_json()`.
5. **Directly returning the LLM model as your FastAPI response:**
   - Coupling your public API contract directly to the LLM's extraction schema makes versioning painful. Keep separate Request, LLM, and Response models.

---

## 7. Real-World Usage in FastAPI Backends

In production FastAPI applications:
- **Centralize extraction in a service dependency:** Create an `ExtractorService` injected via `Depends(...)` that encapsulates the provider client, retry-with-repair loop, and latency/token logging.
- **Keep schemas shallow and flat:** Deeply nested recursive schemas can slow down grammar compilation or hit provider nesting limits. Prefer flat models with `Literal` enums and clear `Field(description=...)` hints.
- **Set generous `max_tokens` for structured outputs:** JSON punctuation, keys, and whitespace consume tokens. Running out of `max_tokens` mid-object forces a full retry.
- **Use `instructor` or a custom repair loop for local/open models:** Even with `xgrammar` or `Outlines`, business-rule `@model_validator` checks still need a 1–2 retry repair loop.

---

## 8. Quick Cheat Sheet

| Concept | Purpose | Key Code / Setting |
| :--- | :--- | :--- |
| **JSON Mode** | Syntax-only valid JSON | `response_format={"type": "json_object"}` |
| **Strict Schema** | Grammar-enforced keys & types | `client.chat.completions.parse(..., response_format=Model)` (`beta` was older alias) |
| **Forbid Extra Keys** | Required by strict JSON Schema | `model_config = {"extra": "forbid"}` |
| **Validate JSON** | Parse + type check in one step | `Model.model_validate_json(raw_str)` |
| **Business Rules** | Cross-field semantic checks | `@model_validator(mode="after")` |
| **Repair Loop** | Self-correct `ValidationError` | Append `str(exc)` as user message and retry |
| **OSS Engines** | Local constrained decoding | `Outlines`, `Guidance`, `xgrammar`, `llguidance` |

---

## 9. Practice Exercises

1. **Schema & Validator Design:** Create a Pydantic v2 `EventExtraction` model with `title: str`, `start_hour: int` (0–23), `end_hour: int` (0–23), and `tags: list[Literal["work", "personal", "urgent"]]`. Add a `@model_validator(mode="after")` that ensures `end_hour > start_hour` and `len(tags) >= 1`.
2. **Repair Loop Test:** Modify Example 3 so that the fake LLM returns a truncated JSON string (`finish_reason="length"`) on attempt 1, a `ValidationError` on attempt 2, and a valid JSON string on attempt 3. Verify `extract_with_repair` succeeds on attempt 3.
3. **FastAPI Endpoint:** Add a `POST /orders/extract` endpoint to Example 4 that accepts raw order text, validates it with `OrderExtraction`, and returns a `502` HTTP error if the LLM refuses or fails validation after 2 retries.

---

## 10. Mastery Checkpoint

Before moving to Chapter 5, confirm you can answer these questions:
- [ ] What is the difference between `json_object` mode and strict `json_schema` mode?
- [ ] How does constrained decoding (FSM/grammar masking) guarantee valid JSON tokens?
- [ ] Why do you still need `@model_validator` and a retry/repair loop even when using strict JSON Schema?
- [ ] Which three failure modes (`finish_reason`, `refusal`, `ValidationError`) must a production FastAPI endpoint handle?
