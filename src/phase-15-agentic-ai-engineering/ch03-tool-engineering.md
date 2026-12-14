# Chapter 3: Tool Engineering

> **Navigation:** [← Chapter 2: Agent Execution Loop](./ch02-agent-execution-loop.md) | [Phase 15 Home](./README.md) | [Chapter 4: Agent Planning →](./ch04-agent-planning.md)

---

## 1. Introduction

An LLM without tools can only talk; an LLM *with* tools can query PostgreSQL, call internal microservices, create support tickets, or trigger refunds. That power makes **tool engineering** the most critical safety and reliability layer in an agentic backend.

If your tools lack strict input schemas, permission checks, timeouts, or idempotency (safe-to-retry execution) guards, a confused or prompt-injected model can accidentally drop data, charge a customer twice, or leak internal network endpoints. In this chapter, you will learn how to design production-grade tools, validate LLM arguments with Pydantic v2, build a centralized `ToolRegistry` with RBAC (*Role-Based Access Control*) allowlists, enforce `asyncio.wait_for` timeouts, retry *only* idempotent tools, manage side effects, and prevent SSRF (Server-Side Request Forgery), SQL injection, path traversal, and shell injection.

---

## 2. Prerequisites

Before starting this chapter, you should be comfortable with:
- **Chapter 2: Agent Execution Loop** (tool execution, observations, error recovery).
- **Pydantic v2** (Phase 6): `BaseModel`, `Field`, `ValidationError`, and `model_json_schema()`.
- **FastAPI & `asyncio`**: `Depends(...)`, `asyncio.wait_for`, and async HTTP/DB patterns.

---

## 3. Simple Point-by-Point Explanations

### 1. Tool Definitions, Tool Schemas, and Function Calling
- **Everyday Analogy:** Think of a restaurant menu with clear dish names, descriptions, and required options (*"size: small | medium | large"*). The customer (LLM) reads the menu (**tool schema**) and places an order (**function call**), while the kitchen (your Python backend) validates the order and cooks it (**tool execution**).
- **In Software Terms:**
  - **Tool Definition:** A Python function paired with a name, concise description (written *for* the LLM), and metadata (`idempotent`, `mutating`, `timeout_s`, `allowed_roles`).
  - **Tool Schema:** A JSON Schema (generated automatically by `InputModel.model_json_schema()`) sent to the LLM API so it knows exact field names, types, and constraints.
  - **Function Calling:** The LLM emits `{"name": "...", "arguments": {...}}` instead of executing code itself.

### 2. Input Validation with Pydantic v2
Never trust raw JSON from an LLM—models routinely hallucinate extra fields, pass strings instead of integers, or omit required IDs.
- Validate arguments with `spec.input_model.model_validate(raw_args)`.
- When `ValidationError` is raised, **do not crash** and **do not leak internal Python tracebacks or raw `ctx` objects**. Return `exc.errors(include_context=False)` as a clean observation so the LLM can fix its arguments on the next step.

### 3. Execution & Output Serialization
- Tools should return **clean, compact JSON strings or bounded summaries**—never giant 50 KB raw HTML blobs, binary bytes, or unredacted stack traces.
- Truncate or summarize large lists (e.g., top 10 rows + `"total_count": 240`) so you don't blow up the LLM's context window.

### 4. Tool Registries & RBAC Permissions
A **ToolRegistry** is the single source of truth for all tools available to your agent:
- **Discovery:** Exports JSON schemas for only the tools the current user is allowed to see.
- **Authorization (RBAC / User-Scoped Allowlists):** Every execution checks `user.role in tool.allowed_roles` *and* passes `user_id` / `tenant_id` from the authenticated FastAPI request (never letting the LLM spoof `user_id` in tool arguments).

```mermaid
flowchart LR
    LLM["LLM Tool Call (name + raw args)"] --> REG["ToolRegistry.execute()"]
    REG --> AUTH{"1. RBAC & Allowlist Check"}
    AUTH -->|"Denied"| ERR1["Return Permission Error Observation"]
    AUTH -->|"Allowed"| VAL{"2. Pydantic v2 Validation"}
    VAL -->|"ValidationError"| ERR2["Return exc.errors(include_context=False)"]
    VAL -->|"Valid"| EXEC["3. asyncio.wait_for(timeout)"]
    EXEC -->|"Timeout / Transient Error"| RET{"4. idempotent == True?"}
    RET -->|"Yes & retries left"| EXEC
    RET -->|"No"| ERR3["Return Structured Error"]
    EXEC -->|"Success"| SER["5. Compact JSON Serialization"]
```

### 5. Timeouts, Retries, and Idempotency
- **Timeouts (`asyncio.wait_for`):** Every tool call must have an explicit timeout (e.g., `5.0` seconds) so a hanging external API cannot stall the agent loop forever.
- **Retries (Only on Idempotent / Read-Only Tools!):** Retrying a failed `GET /orders/123` is safe. Retrying a timed-out `POST /payments/charge` can charge a customer **twice**. Only retry when `tool.idempotent is True`.
- **Idempotency Keys for Mutating Tools:** For mutating operations (creating tickets, charging cards, sending emails), require an `idempotency_key` (e.g., `f"{run_id}:{step}:{tool_name}"`) so the downstream service deduplicates accidental repeats.

### 6. Side-Effect Management
Classify every tool explicitly:
- **Read-Only (`mutating=False`):** Safe to run automatically and safe to retry (`search_docs`, `get_order`).
- **Mutating (`mutating=True`):** Changes state (`issue_refund`, `update_ticket`). Support a `dry_run: bool = False` flag or require human confirmation (covered in detail in Chapter 7 and Chapter 11) before committing side effects.

### 7. Tool Security (The Big Four Vulnerabilities)
Because untrusted user text—or poisoned web/RAG content—can steer LLM tool arguments, every tool must defend against:
1. **SSRF (*Server-Side Request Forgery*):** If a tool fetches a URL, block private/loopback/metadata IPs (`127.0.0.1`, `10.0.0.0/8`, `169.254.169.254`) and allow only `https://` to an approved domain allowlist.
2. **SQL Injection (SQLi):** Never format LLM strings into SQL (`f"SELECT * FROM orders WHERE id = '{order_id}'"`). Always use parameterized queries (`$1`, `:order_id`) and a read-only database role for search tools.
3. **Path Traversal:** If a tool reads files, resolve the canonical path (`Path(base_dir, filename).resolve()`) and verify `.is_relative_to(base_dir)` so `../../etc/passwd` is rejected.
4. **Shell Injection:** Never pass LLM arguments to `subprocess.run(..., shell=True)` or `os.system(...)`. Use typed Python libraries or fixed `argv` lists with `shell=False`.

---

## 4. How It Works Under the Hood

When FastAPI handles an agent request, the **ToolRegistry** sits between the `AgentLoop` and your actual backend services. Notice how **identity (`UserContext`) comes from FastAPI's auth dependency**, *not* from the LLM's JSON arguments.

> **Deep Dive (Optional / Skim for Now):**
> Why `exc.errors(include_context=False)` in Pydantic v2? By default, Pydantic's `exc.errors()` can include a `"ctx"` dictionary containing raw Python exception instances or internal values. Passing `include_context=False` guarantees JSON-serializable, clean error dictionaries (`loc`, `msg`, `type`) that are safe to feed directly back to the LLM without leaking internal details or failing `json.dumps()`.

---

## 5. Step-by-Step Code Examples

### Example 1: Production-Style `ToolRegistry` with Pydantic v2, RBAC, Timeouts, and Safe Retries

```python
import asyncio
import json
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import Any
from urllib.parse import urlparse
from pydantic import BaseModel, Field, ValidationError


@dataclass(frozen=True)
class UserContext:
    user_id: str
    roles: frozenset[str]


@dataclass(frozen=True)
class ToolSpec:
    name: str
    description: str
    input_model: type[BaseModel]
    handler: Callable[[BaseModel, UserContext], Awaitable[Any]]
    # default_factory creates a fresh immutable set per instance
    allowed_roles: frozenset[str] = field(default_factory=lambda: frozenset({"user", "admin"}))
    timeout_s: float = 3.0
    idempotent: bool = True
    mutating: bool = False
    max_retries: int = 2


class ToolRegistry:
    def __init__(self) -> None:
        self._tools: dict[str, ToolSpec] = {}

    def register(self, spec: ToolSpec) -> None:
        self._tools[spec.name] = spec

    def schemas_for_user(self, user: UserContext) -> list[dict[str, Any]]:
        """Expose only tools the user is authorized to invoke."""
        schemas: list[dict[str, Any]] = []
        for spec in self._tools.values():
            if spec.allowed_roles & user.roles:  # & computes set intersection: True if user has at least one allowed role
                schemas.append(
                    {
                        "name": spec.name,
                        "description": spec.description,
                        "parameters": spec.input_model.model_json_schema(),
                    }
                )
        return schemas

    async def execute(self, name: str, raw_args: dict[str, Any], user: UserContext) -> str:
        spec = self._tools.get(name)
        if spec is None:
            return json.dumps({"ok": False, "error": f"Unknown tool: {name}"})

        # 1. RBAC Permission Check
        if not (spec.allowed_roles & user.roles):
            return json.dumps({"ok": False, "error": f"Permission denied for tool: {name}"})

        # 2. Pydantic v2 Input Validation
        try:
            validated_args = spec.input_model.model_validate(raw_args)
        except ValidationError as exc:
            return json.dumps(
                {
                    "ok": False,
                    "error": "Invalid tool arguments",
                    "details": exc.errors(include_context=False),
                }
            )

        # 3. Timeout + Retry (ONLY if idempotent=True)
        attempts = (spec.max_retries + 1) if spec.idempotent else 1
        last_error = "Unknown error"

        for attempt in range(1, attempts + 1):
            try:
                result = await asyncio.wait_for(
                    spec.handler(validated_args, user),
                    timeout=spec.timeout_s,
                )
                return self._serialize_output(result)
            except asyncio.TimeoutError:
                last_error = f"Tool '{name}' timed out after {spec.timeout_s}s (attempt {attempt})"
            except Exception as exc:
                last_error = f"Tool '{name}' failed: {exc}"
                if not spec.idempotent:
                    break

        return json.dumps({"ok": False, "error": last_error})

    @staticmethod
    def _serialize_output(result: Any, max_chars: int = 4000) -> str:
        # default=str converts non-JSON types (like datetime/UUID) to strings
        payload = json.dumps({"ok": True, "data": result}, default=str)
        if len(payload) > max_chars:
            return json.dumps(
                {"ok": True, "truncated": True, "preview": payload[:max_chars]}
            )
        return payload


# --- Example Tools (Read-Only + Mutating with Idempotency Key) ---
class OrderLookupInput(BaseModel):
    order_id: str = Field(..., pattern=r"^ORD-\d{3,6}$")


async def get_order_handler(args: OrderLookupInput, user: UserContext) -> dict[str, Any]:
    return {"order_id": args.order_id, "owner": user.user_id, "status": "shipped"}


class RefundInput(BaseModel):
    order_id: str = Field(..., pattern=r"^ORD-\d{3,6}$")
    idempotency_key: str = Field(..., min_length=8)
    dry_run: bool = False


async def issue_refund_handler(args: RefundInput, user: UserContext) -> dict[str, Any]:
    if args.dry_run:
        return {"dry_run": True, "order_id": args.order_id, "status": "would_refund"}
    return {
        "order_id": args.order_id,
        "idempotency_key": args.idempotency_key,
        "approved_by": user.user_id,
        "status": "refunded",
    }


def is_safe_public_url(url: str, allowed_hosts: set[str]) -> bool:
    """Basic SSRF guard: HTTPS only and explicit host allowlist.

    Standalone helper: call this inside any URL-fetching tool handler before
    opening an HTTP request.
    """
    parsed = urlparse(url)
    return parsed.scheme == "https" and (parsed.hostname or "") in allowed_hosts
```

### Example 2: FastAPI Dependency Injection with `ToolRegistry`

```python
import json
from typing import Any
from fastapi import Depends, FastAPI, Header
from pydantic import BaseModel

app = FastAPI(title="Phase 15 Ch3 - Tool Engineering")


def build_registry() -> ToolRegistry:
    registry = ToolRegistry()
    registry.register(
        ToolSpec(
            name="get_order",
            description="Look up an order status by ORD-### ID.",
            input_model=OrderLookupInput,
            handler=get_order_handler,
            allowed_roles=frozenset({"user", "admin"}),
            idempotent=True,
            mutating=False,
        )
    )
    registry.register(
        ToolSpec(
            name="issue_refund",
            description="Issue a refund for an order (admin only, requires idempotency_key).",
            input_model=RefundInput,
            handler=issue_refund_handler,
            allowed_roles=frozenset({"admin"}),
            idempotent=False,
            mutating=True,
        )
    )
    return registry


TOOL_REGISTRY = build_registry()


def get_registry() -> ToolRegistry:
    return TOOL_REGISTRY


def get_current_user(
    x_user_id: str = Header(default="usr-42"),
    x_user_role: str = Header(default="user"),
) -> UserContext:
    return UserContext(user_id=x_user_id, roles=frozenset({x_user_role}))


class ToolCallRequest(BaseModel):
    tool_name: str
    arguments: dict[str, Any]


@app.get("/tools/schemas")
async def list_tool_schemas(
    user: UserContext = Depends(get_current_user),
    registry: ToolRegistry = Depends(get_registry),
) -> list[dict[str, Any]]:
    return registry.schemas_for_user(user)


@app.post("/tools/execute")
async def execute_tool(
    req: ToolCallRequest,
    user: UserContext = Depends(get_current_user),
    registry: ToolRegistry = Depends(get_registry),
) -> dict[str, Any]:
    raw_json = await registry.execute(req.tool_name, req.arguments, user)
    return json.loads(raw_json)
```

---

## 6. Common Beginner Mistakes

1. **Retrying mutating tools:** Setting `max_retries=3` on `send_email` or `charge_card` without an `idempotency_key` can spam users or double-charge them when a response is merely slow.
2. **Letting the LLM pass `user_id` or `role`:** If `get_order(user_id="usr-99")` trusts the LLM's `user_id`, a prompt injection can read another customer's orders. Always inject `UserContext` from FastAPI `Depends(...)`.
3. **Returning raw `ValidationError` tracebacks:** Unhandled exceptions crash the loop, while raw `exc.errors()` can fail JSON serialization if `ctx` holds an exception object. Always use `exc.errors(include_context=False)`.
4. **Exposing unrestricted `fetch_url` or `run_sql` tools:** Without SSRF host allowlists and parameterized read-only SQL, a single tool becomes a direct exploit vector.

---

## 7. Real-World Usage in FastAPI Backends

In production FastAPI backends:
- **Role-Filtered Schemas:** Never even send admin tool schemas to standard users—filter them out in `schemas_for_user(user)` *and* enforce RBAC again in `execute()`.
- **Idempotency Store:** Back mutating tools with a PostgreSQL `idempotency_keys` table (or Redis `SET NX`, set-if-not-exists) so repeated calls with the same key return the original result safely.
- **Dry-Run Previews:** For destructive actions, let the agent run with `dry_run=True` first to show the user what *would* change before requesting approval.

---

## 8. Quick Cheat Sheet

- **Validation:** `model.model_validate(raw_args)` → on error, return `exc.errors(include_context=False)`.
- **RBAC:** Check `spec.allowed_roles & user.roles` using server-side `UserContext`, never LLM-supplied IDs.
- **Timeouts:** Always wrap tool execution in `asyncio.wait_for(..., timeout=spec.timeout_s)`.
- **Retries:** Retry **only** when `spec.idempotent is True`.
- **Mutating Tools:** Require `idempotency_key` and support `dry_run` / confirmation.
- **Security:** Block SSRF (allowlist HTTPS hosts), SQLi (parameterized queries), path traversal (`resolve().is_relative_to()`), and shell injection (`shell=False`).

---

## 9. Practice Exercises

1. **Test RBAC & Validation:** Using FastAPI's `TestClient`, call `POST /tools/execute` for `issue_refund` with `X-User-Role: user` (expect permission denied), then with `X-User-Role: admin` and an invalid `order_id` (expect `include_context=False` validation details).
2. **Add a Path-Safe File Reader Tool:** Write a `read_runbook` tool using `Path` that rejects any filename escaping `/srv/runbooks` (e.g., `../secrets.env`).
3. **Add `idempotency_key` Deduplication:** Store seen `idempotency_key` values in an in-memory `dict` inside `issue_refund_handler` so calling it twice with the same key returns the cached response with `"deduplicated": True`.

---

## 10. Mastery Checkpoint

Before moving to Chapter 4, make sure you can answer:
- [ ] Why should `exc.errors(include_context=False)` be returned as an observation instead of raising an unhandled exception?
- [ ] Why must retries **never** be enabled blindly on mutating (`idempotent=False`) tools?
- [ ] Where should `user_id` and `roles` come from during tool execution, and why?
- [ ] How do you prevent **SSRF**, **SQL injection**, **path traversal**, and **shell injection** in agent tools?

---

> **Next:** [Chapter 4: Agent Planning →](./ch04-agent-planning.md)
