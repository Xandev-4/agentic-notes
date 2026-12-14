# Chapter 8: Agent Framework Ecosystem

> **Navigation:** [← Chapter 7: LangGraph](./ch07-langgraph.md) | [Phase 15 Home](./README.md) | [Chapter 9: Multi-Agent Systems →](./ch09-multi-agent-systems.md)

---

## 1. Introduction

Every few months a new AI agent framework promises to solve everything in five lines of code. As a FastAPI backend engineer, your job isn't to chase hype—it's to choose the right tool for your **control requirements, type safety, human-in-the-loop (HITL) needs, and durability**.

In this chapter, we map the modern agent framework ecosystem—from **LangGraph** and **Pydantic AI** to **OpenAI Agents SDK**, **Claude Agent SDK**, **Google Agent Development Kit (ADK)**, **CrewAI**, **AutoGen / Microsoft Agent Framework**, **`smolagents`**, **LlamaIndex**, and **Temporal** for multi-day durable execution. Just as importantly, we build a **minimal framework-free agent** in raw Python + FastAPI so you understand why frameworks are optional wrappers around the exact loop you already mastered in Chapters 2–6.

---

## 2. Prerequisites

Before starting this chapter, you should be comfortable with:
- The core agent execution loop (`decision -> tool -> observation`) from [Chapter 2](./ch02-agent-execution-loop.md).
- Graph-based orchestration and LangGraph from [Chapter 6](./ch06-agent-orchestration.md) and [Chapter 7](./ch07-langgraph.md).
- FastAPI dependency injection (`Depends`) and Pydantic `BaseModel`.

---

## 3. Simple Point-by-Point Explanations

**Everyday Analogy:** Think of agent frameworks like **vehicles**—you don't take a Formula 1 car to buy groceries, and you don't take a bicycle across an ocean:

1. **Building Without a Framework (Raw Python + FastAPI):** A simple `async` `while` loop with `httpx` / SDK calls and Pydantic tool validation. Zero lock-in, trivial to debug, and often the best choice for single-agent microservices.
2. **LangGraph:** Explicit state-machine graphs (`StateGraph`), PostgreSQL checkpointing, `interrupt()` HITL, and time-travel debugging. Best when you need **fine-grained control over cycles, branching, and approvals**.
3. **Pydantic AI:** Built by the Pydantic team for Python backend engineers. Uses `Agent(model, deps_type=..., result_type=...)` and `RunContext[Deps]` so your tools and outputs get full static type checking (`mypy`/`pyright`—Python static type checkers that catch type mismatches before runtime) and FastAPI-style dependency injection.
4. **OpenAI Agents SDK:** A lightweight, production-focused SDK centered on three primitives: **Agents**, **Handoffs** (delegating between specialized agents), **Guardrails** (input/output safety checks running in parallel), and **Sessions** (persistent conversation memory).
5. **Claude Agent SDK:** Designed around Anthropic's agentic coding loop—giving Claude first-class **code, bash, file-editing, and Model Context Protocol (MCP)** tools with built-in permission hooks and subagent spawning.
6. **Google Agent Development Kit (ADK):** Google's modular framework for building and evaluating hierarchical agents (`LlmAgent`, `SequentialAgent`, `ParallelAgent`) with native Gemini, tool/MCP support, and streaming UI/dev tooling.
7. **CrewAI:** Organizes work around **role-playing Crews** (agents with backstories, goals, and tasks) paired with **Flows** (event-driven Python workflows) for deterministic orchestration around crews.
8. **AutoGen & Microsoft Agent Framework:** Pioneers of conversational multi-agent patterns (agents chatting to solve tasks). Microsoft has evolved AutoGen alongside Semantic Kernel into the unified **Microsoft Agent Framework** for enterprise .NET/Python orchestration.
9. **`smolagents` (Hugging Face):** A minimal **code-as-action** framework where instead of emitting JSON tool calls, the LLM writes short Python snippets executed in a sandboxed interpreter.
10. **LlamaIndex Agents & Workflows:** Data- and **RAG-first** agentic workflows (`Workflow` with typed events and steps) tightly integrated with document ingestion, vector indexes, and query engines.
11. **Durable Execution (Temporal):** Normal FastAPI processes die on deploys or container restarts. **Temporal** persists every step's event history so an agent waiting **3 days for a human or webhook** replays deterministically onto any healthy worker without losing state.
12. **Framework Selection Criteria:** Evaluate every framework on four axes: **Control vs. Speed-to-Prototype**, **Static Typing**, **HITL Pause/Resume**, and **Crash Durability**.

---

## 4. How It Works Under the Hood

### Agent Framework Selection Decision Tree

```mermaid
flowchart TD
    Start(["New Agentic Backend Requirement"]) --> Q1{"Need multi-day durable waits or replay across deploys?"}
    Q1 -->|"Yes"| Temporal["Temporal Workflow + Raw Python or Pydantic AI"]
    Q1 -->|"No"| Q2{"Complex branching, cycles, or HITL pause/resume?"}
    Q2 -->|"Yes"| LangGraph["LangGraph with AsyncPostgresSaver"]
    Q2 -->|"No"| Q3{"Need strict Python typing + FastAPI Dependency Injection (DI)?"}
    Q3 -->|"Yes"| PydanticAI["Pydantic AI or Framework-Free Python"]
    Q3 -->|"No"| Q4{"Primary focus?"}
    Q4 -->|"Coding / Bash Loop"| ClaudeSDK["Claude Agent SDK"]
    Q4 -->|"OpenAI Handoffs / Guardrails"| OpenAISDK["OpenAI Agents SDK"]
    Q4 -->|"RAG / Document Workflows"| LlamaIndex["LlamaIndex Workflows"]
    Q4 -->|"Role-Play Prototyping"| CrewAI["CrewAI / Google ADK / AutoGen"]
```

### Temporal Durable Execution vs. Standard FastAPI Process

In a standard FastAPI background task, if a pod restarts while an agent is sleeping or waiting for an external API, in-memory state is lost. In **Temporal**, the workflow code is **replayed** from an append-only event log, and already-completed `Activity` calls (like LLM calls or DB writes) return their cached results immediately without re-executing.

```mermaid
sequenceDiagram
    participant API as FastAPI Endpoint
    participant Temp as Temporal Server
    participant W1 as Worker 1
    participant W2 as Worker 2 (After Restart)

    API->>Temp: Start AgentWorkflow (run_id)
    Temp->>W1: Execute Step 1 (LLM Plan Activity)
    W1-->>Temp: Record ActivityCompleted(plan)
    W1--xW1: Pod Crashes / Redeploys!
    Temp->>W2: Replay Event History
    Note over W2: Step 1 cached -> skipped!
    Temp->>W2: Execute Step 2 (Tool Call Activity)
    W2-->>Temp: Record ActivityCompleted(result)
```

> **Deep Dive (Optional / Skim for Now):** Knowing how to write a raw 50-line `async` agent loop in Python is your best insurance policy against framework churn. Most frameworks (OpenAI Agents SDK, Pydantic AI, `smolagents`) are thin ergonomic layers over `while step < max_steps: call_llm -> validate_pydantic -> run_tool`. When a framework's abstraction leaks or breaks, you can always drop down to raw Python + FastAPI.

---

## 5. Step-by-Step Code Examples

### Example 1: Minimal Framework-Free Agent (Zero Lock-In)

This 45-line agent uses nothing but Python's standard library and Pydantic—no agent framework required. Swapping LLM providers or adding custom logging takes seconds.

```python
import asyncio
from typing import Awaitable, Callable
from pydantic import BaseModel


class ToolCall(BaseModel):
    name: str
    query: str


class AgentDecision(BaseModel):
    final_answer: str | None = None
    tool_call: ToolCall | None = None


class MinimalDeps(BaseModel):
    tenant_id: str


async def search_docs(deps: MinimalDeps, query: str) -> str:
    return f"[tenant={deps.tenant_id}] Found policy for '{query}': 30-day refund."


async def mock_llm(messages: list[dict[str, str]]) -> AgentDecision:
    # Simulated structured LLM output: first call tool, then answer
    if len(messages) == 1:
        return AgentDecision(tool_call=ToolCall(name="search_docs", query="refund"))
    return AgentDecision(final_answer=f"Answer based on tool: {messages[-1]['content']}")


async def run_minimal_agent(
    user_prompt: str,
    deps: MinimalDeps,
    tools: dict[str, Callable[[MinimalDeps, str], Awaitable[str]]],
    max_steps: int = 5,
) -> str:
    messages: list[dict[str, str]] = [{"role": "user", "content": user_prompt}]
    for _ in range(max_steps):
        decision = await mock_llm(messages)
        if decision.final_answer is not None:
            return decision.final_answer
        if decision.tool_call is not None:
            fn = tools[decision.tool_call.name]
            observation = await fn(deps, decision.tool_call.query)
            messages.append({"role": "tool", "content": observation})
    raise RuntimeError("Agent exceeded max_steps without a final answer.")


async def main() -> None:
    deps = MinimalDeps(tenant_id="acme-corp")
    answer = await run_minimal_agent(
        "What is our refund policy?",
        deps=deps,
        tools={"search_docs": search_docs},
    )
    print(answer)


if __name__ == "__main__":
    asyncio.run(main())
```

### Example 2: Pydantic AI-Style Typed Dependency Injection (`deps_type` + `result_type`)

Notice how **Pydantic AI** formalizes the exact pattern from Example 1: a generic `Agent[DepsT, ResultT]` with `RunContext[DepsT]` passed to every `@agent.tool`, ensuring your database pool, HTTP client, and tenant context are strictly typed.

```python
from dataclasses import dataclass
from typing import Generic, TypeVar
from pydantic import BaseModel

# TypeVar placeholders let TypedAgent stay strongly typed for any Deps/Result pair
DepsT = TypeVar("DepsT")
ResultT = TypeVar("ResultT", bound=BaseModel)


@dataclass
class SupportDeps:
    user_id: str
    db_dsn: str


class SupportReply(BaseModel):
    ticket_category: str
    reply: str
    escalate: bool


class RunContext(Generic[DepsT]):
    def __init__(self, deps: DepsT) -> None:
        self.deps = deps


class TypedAgent(Generic[DepsT, ResultT]):  # Generic binds DepsT and ResultT per agent instance
    """Mirrors Pydantic AI's Agent(deps_type=..., result_type=...) interface."""

    def __init__(self, deps_type: type[DepsT], result_type: type[ResultT]) -> None:
        self.deps_type = deps_type
        self.result_type = result_type
        self._tools: dict[str, object] = {}

    def tool(self, fn):
        # Decorator method that registers a tool function and returns it unchanged
        self._tools[fn.__name__] = fn
        return fn

    async def run(self, prompt: str, deps: DepsT) -> ResultT:
        ctx = RunContext(deps=deps)
        lookup = self._tools.get("fetch_account_tier")
        tier = await lookup(ctx) if lookup else "free"
        return self.result_type(
            ticket_category="billing",
            reply=f"Handled '{prompt}' for user={deps.user_id} (tier={tier}).",
            escalate=(tier == "enterprise"),
        )


support_agent = TypedAgent(deps_type=SupportDeps, result_type=SupportReply)


@support_agent.tool
async def fetch_account_tier(ctx: RunContext[SupportDeps]) -> str:
    # Access strictly-typed dependencies via ctx.deps
    return "enterprise" if ctx.deps.user_id.startswith("ent_") else "standard"
```

---

## 6. Common Beginner Mistakes

1. **Picking a heavy framework for a 1-step LLM call:** If you just need `prompt -> Pydantic JSON`, a single `AsyncOpenAI` / `anthropic.AsyncAnthropic` call is faster, cheaper, and simpler than LangGraph or CrewAI.
2. **Confusing CrewAI role-play with production reliability:** Giving agents colorful backstories ("You are a world-class detective") is fun for demos, but production backends need deterministic schemas, timeouts, and RBAC—not role-play.
3. **Ignoring durable execution for multi-day waits:** Using `asyncio.sleep(86400)` in FastAPI for a 24-hour follow-up will vanish on the next Kubernetes deploy. Use **LangGraph + PostgreSQL** or **Temporal** for long-lived waits.
4. **Vendor lock-in via framework-specific types everywhere:** Keep your core business logic and FastAPI schemas in plain Pydantic models, and isolate the agent framework inside a dedicated service module.

---

## 7. Real-World Usage in FastAPI Backends

In FastAPI, wire your typed agent dependencies (`SupportDeps`) through `Depends()` so tests can swap in fake repositories cleanly.

```python
from fastapi import APIRouter, Depends

router = APIRouter(prefix="/agents", tags=["ecosystem"])


def get_support_deps(user_id: str = "ent_42") -> SupportDeps:
    return SupportDeps(
        user_id=user_id,
        db_dsn="postgresql://postgres:postgres@localhost:5432/app",
    )


class SupportRequest(BaseModel):
    prompt: str


@router.post("/support", response_model=SupportReply)
async def handle_support_ticket(
    payload: SupportRequest,
    deps: SupportDeps = Depends(get_support_deps),
) -> SupportReply:
    return await support_agent.run(payload.prompt, deps=deps)
```

### Framework Comparison Matrix

| Framework | Core Strength | Typing | HITL / Persistence | Best Fit |
| :--- | :--- | :--- | :--- | :--- |
| **Raw Python + FastAPI** | Zero lock-in, full control | Native Pydantic | DIY (PostgreSQL) | Simple loops, strict microservices |
| **LangGraph** | Explicit state graphs & cycles | `TypedDict` / Pydantic | Built-in (`interrupt`, Postgres) | Complex workflows, HITL, branching |
| **Pydantic AI** | FastAPI-like `RunContext` DI | Best-in-class | External / DIY | Typed single/tool agents |
| **OpenAI Agents SDK** | Handoffs, guardrails, sessions | Pydantic | Sessions | OpenAI-first multi-agent apps |
| **Claude Agent SDK** | Bash, file, code, MCP loop | Typed hooks | Session / hooks | Coding & ops automation |
| **Google ADK** | Modular Gemini agents & evals | Python typed | Session services | GCP / Gemini ecosystems |
| **CrewAI** | Role-playing Crews + Flows | Pydantic Flows | Flow state | Rapid multi-role prototyping |
| **AutoGen / MS Agent** | Conversational multi-agent | Python / .NET | Checkpoints | Enterprise Microsoft stack |
| **`smolagents`** | Code-as-action minimal loop | Minimal | Minimal | Research & sandboxed code tools |
| **LlamaIndex** | RAG & data-first `Workflow` | Typed Events | Workflow context | Document-heavy RAG agents |
| **Temporal** | Replayable multi-day durability | Strict Python | Event-sourced (state rebuilt from an append-only event log) | Multi-day, mission-critical agents |

---

## 8. Quick Cheat Sheet

- **Need zero lock-in & simple loop?** → Framework-free Python (`while step < max_steps`) + Pydantic.
- **Need strict DI & static typing?** → **Pydantic AI** (`Agent`, `RunContext`, `deps_type`, `result_type`).
- **Need cycles, HITL `interrupt()`, and PostgreSQL checkpoints?** → **LangGraph**.
- **Need multi-day reliability across server restarts?** → **Temporal** durable workflows.
- **Need code/bash/file automation?** → **Claude Agent SDK** or **`smolagents`** (sandboxed).

---

## 9. Practice Exercises

1. **Swap the Mock LLM:** Update `mock_llm` in Example 1 to call your preferred LLM API with structured JSON output and enforce `max_steps=3`.
2. **Add a Guardrail:** Add an input guardrail function in Example 2's `TypedAgent.run()` that rejects prompts containing `"DROP TABLE"` before calling any tool.
3. **Framework Evaluation:** Pick a real workflow from your project (e.g., invoice approval) and score LangGraph vs. Pydantic AI vs. Temporal across typing, HITL, and durability.

---

## 10. Mastery Checkpoint

Before moving to Chapter 9, make sure you can answer:
- [ ] Why is building a minimal framework-free agent first valuable before adopting a framework?
- [ ] What problem does **Temporal** solve that an in-memory FastAPI background task cannot?
- [ ] How does **Pydantic AI**'s `RunContext[Deps]` mirror FastAPI's `Depends()` pattern?
- [ ] When should you choose **LangGraph** over **OpenAI Agents SDK** or **CrewAI**?

---

> **Navigation:** [← Chapter 7: LangGraph](./ch07-langgraph.md) | [Phase 15 Home](./README.md) | [Chapter 9: Multi-Agent Systems →](./ch09-multi-agent-systems.md)
