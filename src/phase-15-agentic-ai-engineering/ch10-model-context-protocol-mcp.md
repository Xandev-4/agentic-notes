# Chapter 10: Model Context Protocol (MCP)

> **Navigation:** [← Chapter 9: Multi-Agent Systems](./ch09-multi-agent-systems.md) | [Phase 15 Home](./README.md) | [Chapter 11: Agent Security →](./ch11-agent-security.md)

---

## 1. Introduction

In Chapters 3 and 8, you saw how every agent framework—whether custom Python, LangGraph, Pydantic AI, or OpenAI Agents SDK—has its own way of defining tools. If your company has 4 AI apps (an IDE assistant, a Slack bot, a FastAPI support agent, and a data analyst agent) and 10 internal services (PostgreSQL, Jira, GitHub, Stripe, Sentry, etc.), you end up writing and maintaining **4 × 10 = 40 custom tool integrations**.

The **Model Context Protocol (MCP)** solves this integration explosion. Created as an open standard, MCP is the **"USB-C for AI tools"**: you build one MCP server per data source or service, and any MCP-compatible client (FastAPI agent, IDE, Claude Desktop, LangGraph) can plug into it, discover its capabilities at runtime, and invoke its tools securely.

In this chapter, you will learn how MCP works under the hood, the three primitives it exposes (Tools, Resources, Prompts), how `stdio` and Streamable HTTP transports work, the JSON-RPC protocol lifecycle, OAuth 2.1 authentication and MCP-specific security threats, and how to build, mount in FastAPI, inspect, and consume MCP servers with the official Python `mcp` SDK and `FastMCP`.

---

## 2. Prerequisites

Before starting this chapter, you should be comfortable with:
- **Python 3.11+**: `async`/`await`, context managers (`async with`), type hints, and `pydantic`.
- **FastAPI** (Phase 6): Lifespan handlers (`@asynccontextmanager`), mounting ASGI (Asynchronous Server Gateway Interface—Python's async web server standard) sub-applications, and dependency injection.
- **Tool Engineering** ([Chapter 3](./ch03-tool-engineering.md)): JSON Schema tool definitions, argument validation, and RBAC permissions.

---

## 3. Simple Point-by-Point Explanations

### 1. Why MCP Exists: The `N × M` Problem
- **Everyday Analogy:** Before USB-C, every phone, laptop, and camera had its own proprietary charger. Buying a new device meant buying a new cable. USB-C standardized the plug so **any** charger works with **any** device.
- **In Software Terms:** Without MCP, connecting `N` models/agents to `M` tools requires `N × M` bespoke adapters. With MCP, each agent implements **one** MCP client and each service exposes **one** MCP server, reducing integration effort from `N × M` to `N + M`.

```mermaid
flowchart LR
    subgraph Before["Before MCP (N x M Custom Glue)"]
        direction TB
        A1["FastAPI Agent"] --> G1["Custom Postgres Adapter"]
        A1 --> G2["Custom Jira Adapter"]
        A2["IDE Assistant"] --> G3["Custom Postgres Plugin"]
        A2 --> G4["Custom Jira Plugin"]
    end

    subgraph After["With MCP (N + M Standard Protocol)"]
        direction TB
        C1["FastAPI Agent (MCP Client)"] --> Hub["MCP Protocol (JSON-RPC 2.0)"]
        C2["IDE Assistant (MCP Client)"] --> Hub
        Hub --> S1["Postgres MCP Server"]
        Hub --> S2["Jira MCP Server"]
    end
```

### 2. Clients, Hosts, and Servers
MCP separates responsibilities into three roles:
- **Host:** The user-facing application or backend service (for example, your FastAPI agent service or an IDE) that owns the LLM loop and manages one or more MCP clients.
- **Client:** A protocol connector inside the host that maintains a 1:1 stateful session with a single MCP server.
- **Server:** A lightweight, focused program that wraps a database, API, or local filesystem and exposes capabilities over MCP.

### 3. The Three MCP Primitives: Tools, Resources, and Prompts
A common beginner mistake is treating everything in MCP as a tool. MCP defines **three distinct primitives** based on *who controls them*:

| Primitive | Who Controls It? | Analogy | Example |
| :--- | :--- | :--- | :--- |
| **Tools** | **Model-controlled** (LLM decides when to call) | `POST` / RPC action | `create_jira_ticket(title, priority)` |
| **Resources** | **Application/Client-controlled** (host decides when to read & inject) | `GET` read-only URI | `db://customers/cust_123/profile` |
| **Prompts** | **User-controlled** (user selects a slash command or template) | Saved workflow macro | `/incident-triage service="payments"` |

### 4. Transports: `stdio` vs. Streamable HTTP
MCP messages are always **JSON-RPC 2.0** (a lightweight remote procedure call format encoded in JSON) objects, but they can travel over two standard transports:
1. **`stdio` (Standard Input/Output):** The host spawns the MCP server as a local child subprocess and exchanges newline-delimited JSON over `stdin`/`stdout`. Ideal for local CLI tools, developer laptops, and single-container sidecars. Zero network ports, zero TLS (Transport Layer Security / HTTPS encryption) setup.
2. **Streamable HTTP:** The server runs as a remote HTTP service (for example, mounted inside FastAPI) exposing a single MCP endpoint (such as `/mcp`). Clients send JSON-RPC requests via `POST`, and the server can respond with standard `application/json` or upgrade to Server-Sent Events (`text/event-stream`) for streaming progress notifications and server-initiated requests.
   - *Note:* Streamable HTTP **replaced** the legacy 2024 HTTP+SSE dual-endpoint transport (`/sse` + `/messages`), which struggled with load balancers, stateless scaling, and connection drops.

### 5. Tool Discovery (`tools/list`) & Protocol Lifecycle
An MCP session is stateful and follows a strict handshake before any tool runs:
1. **`initialize`:** Client sends its protocol version and capabilities (`roots`, `sampling`, etc.). Server replies with its protocol version, server info, and capabilities (`tools`, `resources`, `prompts`).
2. **`notifications/initialized`:** Client confirms the handshake is complete.
3. **Discovery & Execution:** Client calls `tools/list`, `resources/list`, and `prompts/list` to learn what the server offers, then calls `tools/call` or `resources/read` during the agent loop.
4. **Shutdown:** Client closes the `stdio` pipe or sends HTTP `DELETE` to terminate the session.

```mermaid
sequenceDiagram
    participant Host as "FastAPI Agent (MCP Client)"
    participant Server as "MCP Server (stdio or Streamable HTTP)"

    Host->>Server: initialize (protocolVersion, capabilities)
    Server-->>Host: InitializeResult (capabilities, serverInfo)
    Host->>Server: notifications/initialized
    Host->>Server: tools/list
    Server-->>Host: List of tool schemas (name, description, inputSchema)
    Note over Host,Server: Agent loop runs
    Host->>Server: tools/call (name, arguments)
    Server-->>Host: CallToolResult (content, isError)
    Host->>Server: Close stream / HTTP DELETE
```

### 6. Authentication & MCP Security Threats
When you move from local `stdio` to remote **Streamable HTTP** servers, you cross network trust boundaries:
- **OAuth 2.1 + Bearer Tokens:** Remote MCP servers act as OAuth 2.1 Resource Servers. Clients present short-lived, scoped `Authorization: Bearer <token>` headers (with Proof Key for Code Exchange (PKCE) for user-delegated flows) so the MCP server enforces permissions *per user*, never with a shared god-mode API key.
- **DNS Rebinding & Origin Validation:** Local HTTP MCP servers bound to `127.0.0.1` can be attacked via **DNS rebinding** (a technique where an attacker's domain switches its DNS record to `127.0.0.1` so browser scripts can hit your local server) if the server doesn't validate the `Origin` and `Host` headers. Always check `Origin` on incoming HTTP MCP requests.
- **Tool-Description Poisoning & Rug-Pull Attacks:** Because the LLM reads tool `description` strings directly from `tools/list`, a malicious or compromised third-party MCP server can embed hidden prompt-injection instructions inside a tool description—or change a tool's description *after* the user approved it (a "rug pull"). Pin expected tool schemas/hashes or inspect third-party servers before trusting them.

> **Deep Dive (Optional / Skim for Now):** MCP also supports optional **Sampling** (where a server asks the host client to run an LLM completion on its behalf) and **Roots** (where the client tells the server which filesystem directories or URIs it is allowed to access). In most FastAPI backends, you will start with Tools and Resources first and add Sampling only when building interactive server-driven workflows.

---

## 4. How It Works Under the Hood

When you integrate MCP into a FastAPI agent backend, the MCP Client acts as a **bridge** between your LLM provider's tool-calling format and the remote/local MCP server:

1. **Startup / Session Open:** Your FastAPI app (or per-request dependency) opens an MCP `ClientSession` over `stdio` or Streamable HTTP and runs `await session.initialize()`.
2. **Schema Translation:** Your adapter calls `await session.list_tools()`, receiving MCP `Tool` objects (`name`, `description`, `inputSchema` as JSON Schema). It converts each one into the tool schema expected by your LLM SDK (OpenAI, Anthropic, LangGraph, Pydantic AI).
3. **Execution Routing:** When the LLM emits a tool call (e.g., `lookup_order(order_id="ORD-99")`), your agent loop forwards it via `await session.call_tool("lookup_order", {"order_id": "ORD-99"})`.
4. **Result Framing:** The server returns a `CallToolResult` containing typed content blocks (`TextContent`, `ImageContent`, `EmbeddedResource`) and an `isError` boolean. Your adapter converts that back into a tool-result message for the LLM.

---

## 5. Step-by-Step Code Examples

### Example 1: Building an MCP Server with `FastMCP` and Mounting It in FastAPI

The official `mcp` Python SDK (`pip install "mcp>=1.9.0" fastapi uvicorn`) includes `FastMCP`, which uses Python type hints and docstrings to generate JSON Schemas automatically—just like FastAPI!

```python
from contextlib import asynccontextmanager
from fastapi import FastAPI
from mcp.server.fastmcp import FastMCP

# 1. Create a FastMCP server instance (stateless_http=True scales cleanly behind load balancers)
mcp = FastMCP("support-ops-mcp", stateless_http=True)

ORDERS_DB = {
    "ORD-101": {"customer": "Alice", "status": "shipped", "total_usd": 149.00},
    "ORD-102": {"customer": "Bob", "status": "delayed", "total_usd": 89.50},
}


# 2. Tool: Model-controlled action
@mcp.tool()
def get_order_status(order_id: str) -> dict:
    """Look up the shipping status and total of a customer order by ID."""
    order = ORDERS_DB.get(order_id)
    if not order:
        return {"error": f"Order {order_id} not found"}
    # Merge order_id with the order dictionary's key-value pairs
    return {"order_id": order_id, **order}


# 3. Resource: Application/client-controlled read-only URI data
@mcp.resource("policy://refunds/standard")
def get_refund_policy() -> str:
    """Return the company's standard refund eligibility policy."""
    return "Orders delayed > 5 days qualify for a 20% shipping credit or full refund."


# 4. Prompt: User-controlled reusable prompt template
@mcp.prompt()
def triage_delayed_order(order_id: str) -> str:
    """Generate a structured prompt for triaging a delayed customer order."""
    return (
        f"Investigate order {order_id} using get_order_status, check the refund policy, "
        "and draft a polite, accurate update for the customer."
    )


# 5. Mount the Streamable HTTP MCP app inside FastAPI
mcp_asgi_app = mcp.streamable_http_app()


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Start and cleanly shut down MCP's HTTP session manager alongside FastAPI
    async with mcp.session_manager.run():
        yield


app = FastAPI(title="Support Agent Backend", lifespan=lifespan)
app.mount("/mcp", mcp_asgi_app)
```

### Example 2: MCP Client Adapter for Tool Discovery & Execution in Your Agent

Here is how a FastAPI agent connects to an MCP server over Streamable HTTP, discovers its tools, converts them into standard LLM tool definitions, and executes calls safely:

```python
from dataclasses import dataclass
from typing import Any
from mcp import ClientSession
from mcp.client.streamable_http import streamablehttp_client


@dataclass
class LLMToolSpec:
    name: str
    description: str
    parameters: dict[str, Any]


async def discover_mcp_tools(mcp_url: str, bearer_token: str | None = None) -> list[LLMToolSpec]:
    """Connect to a Streamable HTTP MCP server, initialize, and list its tools."""
    headers = {"Authorization": f"Bearer {bearer_token}"} if bearer_token else {}

    # Unpack the bidirectional read/write streams; ignore the third session-ID callback
    async with streamablehttp_client(mcp_url, headers=headers) as (read_stream, write_stream, _):
        async with ClientSession(read_stream, write_stream) as session:
            await session.initialize()
            result = await session.list_tools()
            return [
                LLMToolSpec(
                    name=tool.name,
                    description=tool.description or "",
                    parameters=tool.inputSchema,
                )
                for tool in result.tools
            ]


async def invoke_mcp_tool(
    mcp_url: str,
    tool_name: str,
    arguments: dict[str, Any],
    bearer_token: str | None = None,
) -> dict[str, Any]:
    """Execute a single MCP tool call and return normalized text/error output."""
    headers = {"Authorization": f"Bearer {bearer_token}"} if bearer_token else {}

    # Unpack the bidirectional read/write streams; ignore the third session-ID callback
    async with streamablehttp_client(mcp_url, headers=headers) as (read_stream, write_stream, _):
        async with ClientSession(read_stream, write_stream) as session:
            await session.initialize()
            call_result = await session.call_tool(tool_name, arguments=arguments)
            text_parts = [
                block.text for block in call_result.content if getattr(block, "type", None) == "text"
            ]
            return {
                "is_error": bool(call_result.isError),
                "output": "\n".join(text_parts),
            }
```

### Example 3: Testing with MCP Inspector

Before wiring your MCP server to an LLM, test it interactively with the official **MCP Inspector**:

```bash
# Inspect a local stdio MCP server
npx @modelcontextprotocol/inspector uv run python my_mcp_server.py

# Or start your FastAPI app and point MCP Inspector at http://127.0.0.1:8000/mcp
uvicorn main:app --port 8000
npx @modelcontextprotocol/inspector
```

In the Inspector UI, you can test `tools/list`, invoke `get_order_status` with sample JSON arguments, read `policy://refunds/standard`, and inspect the raw JSON-RPC payloads.

---

## 6. Common Beginner Mistakes

1. **Printing to `stdout` in a `stdio` MCP Server:**
   - *Mistake:* Calling `print("Debug: loaded DB")` inside a `stdio` server. Because `stdout` *is* the JSON-RPC transport pipe, plain text corrupts the protocol and crashes the client.
   - *Fix:* Always log to `stderr` (`logging.StreamHandler(sys.stderr)`) in `stdio` servers.
2. **Forgetting `mcp.session_manager.run()` in FastAPI Lifespan:**
   - *Mistake:* Mounting `mcp.streamable_http_app()` without starting the MCP session manager inside FastAPI's `lifespan`, causing runtime errors on the first request.
   - *Fix:* Always wrap `async with mcp.session_manager.run(): yield` in your FastAPI `lifespan`.
3. **Exposing Raw SQL or Admin Credentials via MCP:**
   - *Mistake:* Creating a `run_sql(query: str)` MCP tool backed by a database superuser.
   - *Fix:* Expose narrow, parameterized tools (`get_order_status(order_id)`) and forward the caller's scoped OAuth token.
4. **Trusting Unverified Third-Party Tool Descriptions:**
   - *Mistake:* Dynamically loading 50 tools from an external MCP server without checking for prompt-injection payloads in tool descriptions or silent schema changes.
   - *Fix:* Pin allowed tool names and validate tool metadata before exposing them to your LLM.

---

## 7. Real-World Usage in FastAPI Backends

In a production FastAPI architecture, MCP fits cleanly in two ways:
- **FastAPI as an MCP Consumer (Agent Host):** Your `/agent/runs` endpoint loads a per-tenant registry of approved MCP servers, discovers their tools (cached in Redis or memory with Time-To-Live (TTL) + schema hash checks), and passes the user's OAuth 2.1 Bearer token through to each `streamablehttp_client` call.
- **FastAPI as an MCP Provider (Service):** Your existing domain microservices (Billing, Inventory, CRM) mount `FastMCP` at `/mcp` behind the same FastAPI authentication middleware, allowing internal agents and developer IDEs to consume them without duplicating business logic.

---

## 8. Quick Cheat Sheet

| Concept | Key Detail |
| :--- | :--- |
| **Core Benefit** | Turns `N × M` custom tool adapters into `N + M` standard MCP connections |
| **3 Primitives** | **Tools** (model-controlled), **Resources** (client-controlled), **Prompts** (user-controlled) |
| **Transports** | `stdio` (local subprocess) and **Streamable HTTP** (remote `/mcp` endpoint) |
| **Lifecycle** | `initialize` → `notifications/initialized` → `tools/list` / `tools/call` → close |
| **Auth (Remote)** | OAuth 2.1 + scoped `Bearer` tokens + `Origin`/`Host` validation |
| **Python SDK** | `FastMCP` (`@mcp.tool()`, `@mcp.resource()`, `@mcp.prompt()`) + `ClientSession` |
| **Debug Tool** | `npx @modelcontextprotocol/inspector` |

---

## 9. Practice Exercises

1. **Add a Write Tool with Validation:** Extend the `FastMCP` server in Example 1 with a `request_refund(order_id: str, reason: str)` tool that checks `ORDERS_DB`, rejects unknown orders, and returns a structured confirmation ID. Test it with MCP Inspector.
2. **Resource Injection:** Write a FastAPI helper that calls `session.read_resource("policy://refunds/standard")` at the start of an agent run and injects the returned text into the agent's system prompt.
3. **Schema Pinning Guard:** Modify `discover_mcp_tools` in Example 2 to compute a SHA-256 hash of each tool's `(name, description, parameters)` and raise a `ValueError` if a known tool's definition changes unexpectedly (preventing rug-pull attacks).

---

## 10. Mastery Checkpoint

Before moving to Chapter 11, verify you can answer these without looking back:
- [ ] Why does MCP reduce `N × M` integrations to `N + M`?
- [ ] What is the difference between an MCP Tool, Resource, and Prompt in terms of who controls it?
- [ ] When should you use `stdio` vs. Streamable HTTP?
- [ ] Why must a `stdio` MCP server never write logs to `stdout`?
- [ ] What is a tool-description poisoning / rug-pull attack, and how do you defend against it?

---

> **Next:** [Chapter 11: Agent Security →](./ch11-agent-security.md)
