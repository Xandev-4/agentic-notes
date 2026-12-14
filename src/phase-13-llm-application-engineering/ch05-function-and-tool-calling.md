# Chapter 5: Function and Tool Calling

> **Navigation:** [← Chapter 4: Structured Outputs](./ch04-structured-outputs.md) | [Phase 13 Home](./README.md) | [Chapter 6: Streaming →](./ch06-streaming.md)

---

## 1. Introduction

An LLM by itself is trapped in a sealed room: it only knows what was in its training data and what you put in the prompt. It cannot query your PostgreSQL database, check today's inventory, or send a refund request.

**Function and tool calling** solves this by letting the LLM ask your **FastAPI** backend to run functions on its behalf. Crucially, **the LLM never executes code**—it simply outputs a structured JSON request saying *"Please call `get_order_status` with `order_id="ORD-123"`."* Your FastAPI server validates the arguments, enforces permissions and security checks, executes the Python function, and sends the result back to the model so it can write the final answer.

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **Chapter 4: Structured Outputs** (Pydantic v2 `BaseModel`, `model_json_schema()`, `model_validate()`).
- **Python `asyncio`** (`async def`, `await`, `asyncio.gather()`).
- **FastAPI** dependency injection (`Depends`) and user authentication / Role-Based Access Control (RBAC) concepts.

---

## 3. Simple Point-by-Point Explanations

### Tool Calling Concepts: The LLM Does NOT Execute Code
*Everyday Analogy:* Imagine a chef (the LLM) in a kitchen who cannot leave the stove. When the chef needs fresh tomatoes from the walk-in cooler, they write a ticket (`get_ingredients(item="tomatoes")`) and hand it to a runner (your FastAPI server). The runner checks if tomatoes are allowed, fetches them, and hands them back to the chef.

The LLM **only emits text/JSON** describing which tool to call and with what arguments. Your Python code is 100% responsible for deciding whether to run it and how.

### Tool Definitions & Schemas from Pydantic (`model_json_schema()`)
Every tool you expose to an LLM needs three things:
1. **`name`**: A unique identifier (e.g., `lookup_order`).
2. **`description`**: Clear instructions telling the LLM *when* to use it.
3. **`parameters`**: A JSON Schema describing the expected arguments—which you generate automatically from a Pydantic model using `ArgsModel.model_json_schema()`.

### Tool Selection (`auto`, `required`, `none`, Specific Tool)
You control *how* the model chooses tools via `tool_choice`:
- **`"auto"` (default):** The model decides whether to reply directly or call one or more tools.
- **`"required"`:** The model *must* call at least one tool (great for forcing structured extraction or routing).
- **`"none"`:** The model is forbidden from calling tools and must reply with text (useful on the final turn after `max_steps`).
- **Specific tool** (e.g., `{"type": "function", "function": {"name": "lookup_order"}}`): Forces the model to call that exact tool.

### Arguments & Tool Execution (Local Registry Dispatch)
When the LLM responds with a tool call, it gives you:
- `id` (e.g., `"call_abc123"`)
- `function.name` (e.g., `"lookup_order"`)
- `function.arguments` (a JSON string like `'{"order_id": "ORD-42"}'`)

Your FastAPI backend looks up `"lookup_order"` in a **Tool Registry** (a Python dictionary mapping tool names to their Pydantic schema + async handler), validates the arguments with `ArgsModel.model_validate_json()`, and awaits the handler.

### Tool Results (`tool_call_id` Matching & Feeding Back)
After running the tool, you append a message with `role: "tool"` and the **exact matching `tool_call_id`** (`"call_abc123"`). Every tool call emitted by the assistant *must* receive a corresponding `tool` result message before the next LLM call, or the provider API will reject the request.

### Multi-Turn Tool Calls (ReAct Loop + `max_steps`)

**Everyday Analogy:** A ReAct loop with `max_steps` is like a **research assistant on a strict 5-errand budget**—they can run a lookup, check follow-up details, and come back with an answer, but after 5 trips they must stop so they don't wander forever.

Sometimes one tool call isn't enough. The model might:
1. Call `search_customer(email="alice@example.com")` -> get `customer_id="C-7"`.
2. Call `list_orders(customer_id="C-7")` -> get `order_id="ORD-99"`.
3. Finally reply to the user with the order details.

This is a **ReAct-style loop** (*Reason + Act*). Always guard it with a `max_steps` counter (e.g., `max_steps=5`) so a confused model cannot loop forever and burn your API budget.

### Parallel Tool Calls (`asyncio.gather`)
Modern LLMs can emit **multiple `tool_calls` in a single assistant message** (e.g., checking weather in Tokyo, London, and New York at once). Instead of running them one-by-one in a `for` loop, use `asyncio.gather()` to execute all tool calls concurrently, then append all `tool` result messages in order.

### Error Handling (Return Structured Errors, Don't Crash)
If a tool raises an exception (e.g., `OrderNotFound` or `ValidationError` on arguments), **do not crash the FastAPI request with a 500**. Instead, catch the error and return a structured JSON error string as the tool result:
`{"ok": false, "error": "Order ORD-999 not found. Ask the user to double-check the ID."}`
The LLM will read the error and either retry with corrected arguments or politely explain the problem to the user.

### Permissions (RBAC / User-Scoped Allowlists)

**Everyday Analogy:** RBAC and tool input validation are like **badge access + airport screening**—only authorized roles can even see admin doors (RBAC), and every argument coming through the door is still scanned for contraband (SQLi, SSRF, path traversal).

Never expose admin tools (like `delete_user` or `issue_refund`) to unauthenticated or standard-role users. Filter the tool list sent to the LLM **and** re-check permissions inside the tool registry before execution based on the authenticated `current_user`.

### Side Effects (Read-Only vs. Mutating, Idempotency, Human Confirmation)

**Everyday Analogy:** An **idempotency key** is like a **unique check number**—if a network retry sends the same payment request twice, the backend sees the same key and only charges the card once.

- **Read-only tools** (`get_order`, `search_docs`): Safe to run automatically.
- **Mutating tools** (`charge_card`, `cancel_subscription`, `send_email`): Require extra safeguards:
  - **Idempotency keys** (*unique per-operation IDs so retries only execute once*) so a retry doesn't charge a customer twice.
  - **Human-in-the-loop confirmation:** Return a pending action preview to the user's UI and only execute the mutation after the user clicks *Confirm*.

### Security (SQLi, SSRF, Path Traversal on LLM Arguments)
Treat **every argument from an LLM as untrusted user input** (prompt injection can trick an LLM into passing malicious arguments):
- **SQL Injection:** Never format LLM strings into raw SQL (`f"SELECT * FROM users WHERE id = '{arg}'"`). Always use parameterized queries.
- **SSRF (Server-Side Request Forgery):** If a tool fetches a URL, block private IP ranges (`127.0.0.1`, `169.254.169.254`—*cloud provider metadata IP*, `10.0.0.0/8`) and enforce an HTTPS domain allowlist.
- **Path Traversal:** If a tool reads files, resolve the path with `Path.resolve()` and verify `resolved.is_relative_to(BASE_DIR)` so `../../etc/passwd` is rejected.

---

## 4. How It Works Under the Hood

Here is the complete multi-turn sequence between a **Client**, your **FastAPI** server, the **LLM Provider**, and your **Tool Registry**:

```mermaid
sequenceDiagram
    participant Client
    participant FastAPI
    participant LLM
    participant Registry as Tool Registry

    Client->>FastAPI: POST /chat ("Where is my order ORD-42?")
    FastAPI->>FastAPI: Filter allowed tools by user RBAC
    FastAPI->>LLM: messages + tool schemas (tool_choice="auto")
    LLM-->>FastAPI: assistant message with tool_calls (id="call_1", lookup_order)
    FastAPI->>Registry: Validate args & check permissions/security
    Registry-->>FastAPI: ToolResult (status="shipped", eta="Tomorrow")
    FastAPI->>LLM: messages + assistant(tool_calls) + tool(tool_call_id="call_1")
    LLM-->>FastAPI: Final assistant text ("Your order ORD-42 shipped...")
    FastAPI-->>Client: 200 OK (final answer)
```

> **Deep Dive (Optional / Skim for Now):**
> Under the hood, tool definitions are serialized into the LLM's system/developer prompt in a provider-specific format, and the model is fine-tuned to emit special stop tokens and structured JSON when it wants to invoke a tool. When parallel tool calls happen, the assistant message contains a list of `tool_calls: [call_1, call_2]`. Your server must append **two** separate `role: "tool"` messages—one with `tool_call_id: "call_1"` and one with `tool_call_id: "call_2"`—before calling the LLM again.

---

## 5. Step-by-Step Code Examples

### Example 1: Pydantic-Based `ToolRegistry` with RBAC & Security Checks
Let's build a clean, reusable `ToolRegistry` that generates OpenAI-compatible tool schemas from Pydantic v2 models, enforces role-based allowlists, and validates paths against traversal attacks.

```python
import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Awaitable, Callable
from pydantic import BaseModel, Field, ValidationError


@dataclass
class UserContext:
    user_id: str
    role: str  # e.g., "viewer" or "admin"


@dataclass
class RegisteredTool:
    name: str
    description: str
    args_model: type[BaseModel]
    handler: Callable[[BaseModel, UserContext], Awaitable[dict[str, Any]]]
    allowed_roles: set[str]
    is_mutating: bool = False

    def to_openai_schema(self) -> dict[str, Any]:
        return {
            "type": "function",
            "function": {
                "name": self.name,
                "description": self.description,
                "parameters": self.args_model.model_json_schema(),
            },
        }


class ToolRegistry:
    def __init__(self) -> None:
        self._tools: dict[str, RegisteredTool] = {}

    def register(
        self,
        *,
        name: str,
        description: str,
        args_model: type[BaseModel],
        allowed_roles: set[str],
        is_mutating: bool = False,
    ) -> Callable:
        def decorator(  # Decorator factory: captures tool metadata, then registers the wrapped function
            fn: Callable[[BaseModel, UserContext], Awaitable[dict[str, Any]]],
        ) -> Callable:
            self._tools[name] = RegisteredTool(
                name=name,
                description=description,
                args_model=args_model,
                handler=fn,
                allowed_roles=allowed_roles,
                is_mutating=is_mutating,
            )
            return fn

        return decorator

    def get_schemas_for_user(self, user: UserContext) -> list[dict[str, Any]]:
        return [
            tool.to_openai_schema()
            for tool in self._tools.values()
            if user.role in tool.allowed_roles
        ]

    async def execute(self, name: str, raw_args: str, user: UserContext) -> str:
        tool = self._tools.get(name)
        if tool is None:
            return json.dumps({"ok": False, "error": f"Unknown tool: {name}"})

        if user.role not in tool.allowed_roles:
            return json.dumps({
                "ok": False,
                "error": f"Permission denied: role '{user.role}' cannot call '{name}'",
            })

        try:
            parsed_args = tool.args_model.model_validate_json(raw_args)
        except ValidationError as exc:
            # include_context=False drops raw ValueError objects in ctx that can crash json.dumps()
            return json.dumps({
                "ok": False,
                "error": f"Invalid arguments for '{name}': {exc.errors(include_context=False)}",
            })

        try:
            result = await tool.handler(parsed_args, user)
            return json.dumps({"ok": True, "data": result})
        except Exception as exc:
            # Return structured error to the LLM instead of crashing the server
            return json.dumps({"ok": False, "error": str(exc)})
```

### Example 2: Parallel Tool Execution + Multi-Turn ReAct Loop (`max_steps`)
Now let's register two tools (one read-only, one security-hardened file reader) and run a complete multi-turn async tool loop with parallel `asyncio.gather()` execution.

```python
import asyncio
import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any
from pydantic import BaseModel, Field

# Re-use UserContext & ToolRegistry concepts in a standalone runnable script
SAFE_DOCS_DIR = Path("/tmp/safe_docs").resolve()


class OrderLookupArgs(BaseModel):
    order_id: str = Field(description="Order ID such as ORD-100")


class ReadDocArgs(BaseModel):
    filename: str = Field(description="Relative filename inside the docs folder")


@dataclass
class ToolCall:
    id: str
    name: str
    arguments: str


@dataclass
class AssistantTurn:
    content: str | None
    tool_calls: list[ToolCall]


async def lookup_order(args: OrderLookupArgs) -> dict[str, Any]:
    await asyncio.sleep(0.05)  # Simulate async DB query
    fake_db = {"ORD-100": {"status": "shipped", "eta": "2026-12-15"}}
    if args.order_id not in fake_db:
        raise ValueError(f"Order {args.order_id} not found")
    return fake_db[args.order_id]


async def read_safe_doc(args: ReadDocArgs) -> dict[str, Any]:
    # Security: Prevent path traversal (e.g. "../../etc/passwd")
    target = (SAFE_DOCS_DIR / args.filename).resolve()
    if not target.is_relative_to(SAFE_DOCS_DIR):
        raise PermissionError("Access denied: path traversal detected")
    return {"filename": args.filename, "preview": "Return policy: 30 days."}


async def dispatch_single_tool(call: ToolCall) -> dict[str, str]:
    try:
        if call.name == "lookup_order":
            parsed = OrderLookupArgs.model_validate_json(call.arguments)
            data = await lookup_order(parsed)
            output = json.dumps({"ok": True, "data": data})
        elif call.name == "read_safe_doc":
            parsed = ReadDocArgs.model_validate_json(call.arguments)
            data = await read_safe_doc(parsed)
            output = json.dumps({"ok": True, "data": data})
        else:
            output = json.dumps({"ok": False, "error": f"Unknown tool: {call.name}"})
    except Exception as exc:
        output = json.dumps({"ok": False, "error": str(exc)})

    return {
        "role": "tool",
        "tool_call_id": call.id,
        "content": output,
    }


async def run_agent_loop(user_prompt: str, max_steps: int = 5) -> str:
    messages: list[dict[str, Any]] = [{"role": "user", "content": user_prompt}]
    step = 0

    async def fake_llm(msgs: list[dict[str, Any]]) -> AssistantTurn:
        nonlocal step
        step += 1
        if step == 1:
            # Turn 1: LLM requests TWO tools in parallel!
            return AssistantTurn(
                content=None,
                tool_calls=[
                    ToolCall(
                        id="call_1",
                        name="lookup_order",
                        arguments='{"order_id": "ORD-100"}',
                    ),
                    ToolCall(
                        id="call_2",
                        name="read_safe_doc",
                        arguments='{"filename": "../../etc/passwd"}',  # Malicious!
                    ),
                ],
            )
        # Turn 2: LLM reads both tool results and replies
        return AssistantTurn(
            content="Order ORD-100 is shipped (ETA 2026-12-15). I could not read that file due to security restrictions.",
            tool_calls=[],
        )

    for turn in range(max_steps):
        assistant_msg = await fake_llm(messages)

        if not assistant_msg.tool_calls:
            return assistant_msg.content or ""

        # Record the assistant's tool_calls message
        messages.append({
            "role": "assistant",
            "content": assistant_msg.content,
            "tool_calls": [
                {
                    "id": tc.id,
                    "type": "function",
                    "function": {"name": tc.name, "arguments": tc.arguments},
                }
                for tc in assistant_msg.tool_calls
            ],
        })

        # Execute all tool calls in parallel and preserve order
        tool_results = await asyncio.gather(
            *(dispatch_single_tool(tc) for tc in assistant_msg.tool_calls)  # * unpacks generator items as positional args
        )
        messages.extend(tool_results)
        print(f"[Turn {turn + 1}] Executed {len(tool_results)} tools in parallel.")

    return "Reached maximum tool iterations without a final answer."


print(asyncio.run(run_agent_loop("Check ORD-100 and read ../../etc/passwd")))
```

### Example 3: FastAPI Endpoint with User-Scoped Tool Calling
Here is how the `ToolRegistry` integrates cleanly into a FastAPI route using `Depends`:

```python
from fastapi import Depends, FastAPI, Header
from pydantic import BaseModel, Field

app = FastAPI(title="Tool-Calling Assistant API")


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=2000)


class ChatResponse(BaseModel):
    reply: str
    available_tools: list[str]


def get_current_user(x_user_role: str = Header(default="viewer")) -> dict[str, str]:  # FastAPI maps x_user_role to X-User-Role header
    # In production, decode a JWT and return user_id + role
    return {"user_id": "user-42", "role": x_user_role}


@app.post("/assistant/chat", response_model=ChatResponse)
async def assistant_chat(
    payload: ChatRequest,
    user: dict[str, str] = Depends(get_current_user),
) -> ChatResponse:
    # Filter tools by RBAC before calling the LLM
    all_tools = {
        "lookup_order": {"roles": {"viewer", "admin"}},
        "refund_order": {"roles": {"admin"}},
    }
    allowed = [
        name for name, meta in all_tools.items() if user["role"] in meta["roles"]
    ]
    # Next step in production: pass `allowed` schemas to your async tool loop
    return ChatResponse(
        reply=f"Processed '{payload.message}' for role '{user['role']}'.",
        available_tools=allowed,
    )
```

---

## 6. Common Beginner Mistakes

1. **Thinking the LLM runs your Python code:**
   - The LLM only returns JSON with `name` and `arguments`. You must parse, validate, and execute it in your FastAPI server.
2. **Omitting `tool_call_id` or dropping a parallel tool result:**
   - Every `tool_call.id` in the assistant message must have a matching `{"role": "tool", "tool_call_id": ...}` message. Missing even one causes a `400 Bad Request` from the LLM API.
3. **No `max_steps` guard on the tool loop:**
   - If a tool keeps returning an error and the LLM keeps retrying, an unbounded `while True:` loop will spin until you hit rate limits or huge bills.
4. **Trusting LLM-supplied arguments in SQL, URLs, or file paths:**
   - Prompt injection in an email or webpage can trick the LLM into passing `../../etc/passwd` or `http://169.254.169.254/latest/meta-data/` to your tool. Always validate inputs inside the tool!
5. **Crashing the HTTP endpoint when a tool fails:**
   - Letting a `ValueError` bubble out of a tool kills the whole chat turn. Catch expected tool errors and return `{"ok": false, "error": "..."}` so the LLM can recover.

---

## 7. Real-World Usage in FastAPI Backends

In production FastAPI services:
- **Keep tool execution async and non-blocking:** Use `httpx.AsyncClient` and async DB drivers (`asyncpg` / SQLAlchemy async) inside tools so `asyncio.gather()` truly runs parallel tool calls concurrently.
- **Add per-tool timeouts:** Wrap external HTTP/DB tool calls in `asyncio.wait_for(..., timeout=5.0)` so one slow third-party API doesn't stall the entire chat request.
- **Separate read-only from mutating tools:** Auto-execute read-only tools in the loop, but pause and return a confirmation payload to the frontend for mutating actions (refunds, deletions, emails) with an idempotency key.
- **Log every tool call:** Record `user_id`, `tool_name`, sanitized arguments, latency, and `ok/error` status for auditability and debugging.

---

## 8. Quick Cheat Sheet

| Concept | Purpose | Key Pattern |
| :--- | :--- | :--- |
| **Schema Generation** | Convert Pydantic args to JSON Schema | `ArgsModel.model_json_schema()` |
| **Tool Selection** | Control when LLM calls tools | `tool_choice="auto"` / `"required"` / `"none"` |
| **Result Matching** | Link tool output to LLM request | `{"role": "tool", "tool_call_id": tc.id, "content": ...}` |
| **Parallel Execution** | Run multiple tool calls at once | `await asyncio.gather(*(run(tc) for tc in tool_calls))` |
| **Loop Safety** | Prevent infinite ReAct loops | `for step in range(max_steps):` |
| **Error Recovery** | Let LLM self-correct on failure | Return `json.dumps({"ok": False, "error": ...})` |
| **Security** | Block SQLi, SSRF, path traversal | Parameterized SQL, IP allowlists, `Path.is_relative_to()` |

---

## 9. Practice Exercises

1. **Add a Mutating Tool with Confirmation:** Extend `ToolRegistry` in Example 1 so that if `tool.is_mutating` is `True` and `confirmed` is `False`, `execute()` returns `{"ok": False, "requires_confirmation": True, "action": name}` instead of running the handler.
2. **SSRF Guard:** Write an async `fetch_url(url: str)` tool that parses the hostname with `urllib.parse.urlparse`, rejects non-`https` schemes, and blocks `localhost` / `127.0.0.1` / `169.254.169.254`.
3. **Max-Steps Fallback:** Modify `run_agent_loop` in Example 2 so that when `max_steps` is reached, it makes one final LLM call with `tool_choice="none"` asking the model to summarize what it found so far.

---

## 10. Mastery Checkpoint

Before moving to Chapter 6, confirm you can answer these questions:
- [ ] Who actually executes a tool function—the LLM provider or your FastAPI server?
- [ ] How do you match tool execution results back to parallel `tool_calls` from the assistant?
- [ ] Why should tools return structured JSON error strings instead of raising unhandled exceptions?
- [ ] What security checks are required when a tool accepts SQL filters, URLs, or file paths from an LLM?
