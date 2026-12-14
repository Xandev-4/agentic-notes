# Chapter 9: Multi-Agent Systems

> **Navigation:** [← Chapter 8: Agent Framework Ecosystem](./ch08-agent-framework-ecosystem.md) | [Phase 15 Home](./README.md) | [Chapter 10: Model Context Protocol (MCP) →](./ch10-model-context-protocol-mcp.md)

---

## 1. Introduction

Up to this point, you have built single-agent systems that plan, call tools, and persist state. Sometimes, however, giving *one* agent 35 tools, 40 pages of instructions, and a 50,000-token conversation history degrades accuracy, bloats latency, and weakens security boundaries.

A **multi-agent system** splits a complex problem across **multiple specialized agents**—each with its own focused prompt, narrow toolset, and isolated context window—coordinated by a **Supervisor**, a **hierarchy**, or **peer handoffs**. At the same time, multi-agent systems introduce real trade-offs (cost explosion, latency, "telephone game" context loss, and harder debugging), so you will learn *when* to split—and how to isolate failures cleanly in FastAPI.

---

## 2. Prerequisites

Before starting this chapter, you should be comfortable with:
- Async fan-out/fan-in (`asyncio.gather`) from [Chapter 6](./ch06-agent-orchestration.md).
- LangGraph `Send` and subgraphs from [Chapter 7](./ch07-langgraph.md).
- Pydantic `BaseModel` schemas for structured contracts.

---

## 3. Simple Point-by-Point Explanations

**Everyday Analogy:** Think of a multi-agent system like a **hospital emergency department**—the triage desk acts as the **Supervisor** routing patients, while cardiologists and radiologists act as specialized **Workers**:

1. **What Is a Multi-Agent System?** Multiple independent LLM-driven workers collaborating to complete a goal that would overwhelm a single generalist agent.
2. **Why Multiple Agents?**
   - **Context Isolation:** A billing specialist doesn't need 40,000 tokens of Kubernetes error logs cluttering its context window.
   - **Specialized Tools & Prompts:** Giving a read-only research agent *only* `search_docs` and a billing agent *only* `issue_refund` enforces **least-privilege** security (each agent only gets the minimum permissions needed for its job).
   - **Separation of Duties:** One agent drafts a plan or code change; a separate reviewer agent critiques it without sharing the drafter's blind spots.
3. **Supervisor Architecture:** A central **Supervisor** receives the user request, delegates subtasks to specialized **Workers** (`billing`, `logs`, `docs`), collects their outputs, and synthesizes the final response.
4. **Hierarchical Agents:** A **supervisor-of-supervisors** for large orgs or domains (e.g., an Executive Router delegating to an Engineering Supervisor and a Finance Supervisor, each managing their own workers).
5. **Collaborative Agents (Peer Handoffs):** No central boss—Agent A finishes triage and hands control directly to Agent B (`handoff_to_billing`), which may hand off to Agent C.
6. **Agent Delegation (Scoped Context Passing):** Never dump 50K raw tokens into a sub-agent! Pass a **scoped task brief** (only the `ticket_id`, `user_tier`, and specific question the worker needs).
7. **Communication (Structured Handoff Contracts):** Agents communicate through typed Pydantic schemas (`WorkerTask`, `WorkerResult`) rather than vague free-form prose.
8. **Shared State (Scoped vs. Global State):** Keep a **global state** for the final report and `run_id`, and **scoped local state** inside each worker so workers don't overwrite each other's scratchpads.
9. **Coordination & Parallel Agents:** Run independent workers concurrently using `asyncio.gather(...)` or LangGraph `Send(...)` so total latency equals the *slowest* worker, not the sum of all workers.
10. **Failure Propagation & Isolation:** If the `logs` worker times out, it shouldn't crash the whole request. Catch exceptions per worker, enforce timeouts (`asyncio.wait_for`), and return **partial results** with explicit status flags.
11. **Multi-Agent Limitations:**
    - **Cost Explosion:** 5 agents × 4 turns each = 20× LLM calls.
    - **Latency:** Sequential handoffs compound response times.
    - **"Telephone Game" Context Loss:** Summarizing across 3 hops drops critical details.
    - **Debugging Difficulty:** Harder to trace which agent made a bad assumption without structured trajectory logging.

---

## 4. How It Works Under the Hood

### Supervisor vs. Hierarchical vs. Collaborative Topologies

```mermaid
flowchart TD
    subgraph SupervisorTopology["Supervisor Architecture"]
        S1["Supervisor"] --> W1["Billing Worker"]
        S1 --> W2["Logs Worker"]
        S1 --> W3["Docs Worker"]
    end

    subgraph HierarchicalTopology["Hierarchical Architecture"]
        Top["Top Supervisor"] --> SubA["Eng Supervisor"]
        Top --> SubB["Finance Supervisor"]
        SubA --> Eng1["Code Worker"]
        SubA --> Eng2["Test Worker"]
        SubB --> Fin1["Invoice Worker"]
    end

    subgraph CollaborativeTopology["Collaborative Peer Handoffs"]
        P1["Triage Agent"] -->|"Handoff"| P2["Billing Agent"]
        P2 -->|"Handoff"| P3["Escalation Agent"]
    end
```

### Scoped Delegation & Failure Isolation

When the Supervisor fans out tasks in parallel, each worker receives a **minimal `WorkerTask`**, runs under a strict `asyncio.wait_for(timeout=...)`, and returns a **`WorkerResult(ok=True/False, ...)`**. Using `asyncio.gather(..., return_exceptions=True)` ensures one worker crash becomes a structured partial failure instead of an unhandled 500 error.

```mermaid
flowchart LR
    Sup["Supervisor"] -->|"Scoped WorkerTask (no 50K history)"| G["Parallel asyncio.gather + timeouts"]
    G -->|"timeout=2s"| A["Billing Worker -> ok=True"]
    G -->|"timeout=2s"| B["Logs Worker -> TimeoutError"]
    G -->|"timeout=2s"| C["Docs Worker -> ok=True"]
    A --> Iso["Failure Isolator"]
    B -->|"Caught -> ok=False, error=timeout"| Iso
    C --> Iso
    Iso --> Synth["Synthesize Partial Results"]
```

> **Deep Dive (Optional / Skim for Now):** Rule of thumb: **start with a single agent** and split into multiple agents *only* when you observe tool-selection confusion (typically >10–15 tools), conflicting system prompt instructions, or strict security/RBAC isolation needs between toolsets.

---

## 5. Step-by-Step Code Examples

### Example 1: Async Supervisor + Parallel Workers with Pydantic Contracts & Failure Isolation

This runnable example demonstrates scoped context passing, structured `WorkerTask` / `WorkerResult` contracts, parallel `asyncio.gather`, and timeout isolation.

```python
import asyncio
from typing import Literal
from pydantic import BaseModel, Field


class WorkerTask(BaseModel):
    worker: Literal["billing", "logs", "docs"]
    scoped_query: str
    tenant_id: str


class WorkerResult(BaseModel):
    worker: str
    ok: bool
    summary: str = ""
    error: str | None = None


async def billing_worker(task: WorkerTask) -> WorkerResult:
    await asyncio.sleep(0.05)
    return WorkerResult(
        worker="billing",
        ok=True,
        summary=f"[{task.tenant_id}] Last invoice $199 paid; no chargebacks.",
    )


async def logs_worker(task: WorkerTask) -> WorkerResult:
    # Simulate a slow downstream service that will trigger timeout isolation
    await asyncio.sleep(1.5)
    return WorkerResult(worker="logs", ok=True, summary="No 5xx spikes.")


async def docs_worker(task: WorkerTask) -> WorkerResult:
    await asyncio.sleep(0.05)
    return WorkerResult(
        worker="docs",
        ok=True,
        summary="Service Level Agreement (SLA) guarantees 99.9% uptime with pro-rated credits.",
    )


WORKERS = {
    "billing": billing_worker,
    "logs": logs_worker,
    "docs": docs_worker,
}


async def run_isolated_worker(task: WorkerTask, timeout_s: float = 0.5) -> WorkerResult:
    fn = WORKERS[task.worker]
    try:
        return await asyncio.wait_for(fn(task), timeout=timeout_s)
    except asyncio.TimeoutError:
        return WorkerResult(
            worker=task.worker,
            ok=False,
            error=f"Timed out after {timeout_s}s",
        )
    except Exception as exc:
        return WorkerResult(worker=task.worker, ok=False, error=str(exc))


class InvestigationReport(BaseModel):
    tenant_id: str
    results: list[WorkerResult] = Field(default_factory=list)
    final_summary: str


async def supervisor_investigate(
    tenant_id: str, user_issue: str
) -> InvestigationReport:
    # Scoped delegation: each worker gets only the brief it needs
    tasks = [
        WorkerTask(
            worker="billing",
            scoped_query=f"Check invoice status for: {user_issue}",
            tenant_id=tenant_id,
        ),
        WorkerTask(
            worker="logs",
            scoped_query=f"Check recent 5xx errors for: {user_issue}",
            tenant_id=tenant_id,
        ),
        WorkerTask(
            worker="docs",
            scoped_query="Lookup SLA credit policy",
            tenant_id=tenant_id,
        ),
    ]

    # Unpack generator with * to run all isolated workers concurrently
    results = await asyncio.gather(*(run_isolated_worker(t) for t in tasks))
    succeeded = [f"{r.worker}: {r.summary}" for r in results if r.ok]
    degraded = [f"{r.worker} ({r.error})" for r in results if not r.ok]

    summary = " | ".join(succeeded)
    if degraded:
        summary += f" || Partial failures: {', '.join(degraded)}"

    return InvestigationReport(
        tenant_id=tenant_id,
        results=list(results),
        final_summary=summary,
    )


async def main() -> None:
    report = await supervisor_investigate("acme-42", "API outage during billing")
    # Serialize the Pydantic model into pretty-printed JSON
    print(report.model_dump_json(indent=2))


if __name__ == "__main__":
    asyncio.run(main())
```

---

## 6. Common Beginner Mistakes

1. **Dumping the entire conversation history into every worker:** Passing 50K tokens of unrelated chat to a specialized worker wastes money, increases latency, and confuses the worker. Always construct a **scoped `WorkerTask`**.
2. **Using a multi-agent crew for a single-agent task:** If one agent with 3 tools can solve the problem in 2 steps, adding a Supervisor + 3 Workers triples latency and cost for zero gain.
3. **Letting one worker exception crash `asyncio.gather`:** Calling `await asyncio.gather(*coros)` without per-task `try/except` or `return_exceptions=True` discards the successful work of all sibling workers when one API flakes.
4. **Unbounded peer-to-peer handoffs:** In collaborative topologies, Agent A → Agent B → Agent A can loop forever. Always pass a `hop_count` / `max_hops` counter in the handoff contract.

---

## 7. Real-World Usage in FastAPI Backends

In FastAPI, expose a `/multi-agent/investigate` endpoint that runs the Supervisor, returns `200 OK` with **partial results** when non-critical workers degrade, and logs per-worker status for observability.

```python
from fastapi import APIRouter
from pydantic import BaseModel

router = APIRouter(prefix="/multi-agent", tags=["multi-agent"])


class InvestigateRequest(BaseModel):
    tenant_id: str
    issue: str


@router.post("/investigate", response_model=InvestigationReport)
async def investigate_issue(payload: InvestigateRequest) -> InvestigationReport:
    return await supervisor_investigate(
        tenant_id=payload.tenant_id,
        user_issue=payload.issue,
    )
```

---

## 8. Quick Cheat Sheet

| Pattern | Control Flow | Best Used When |
| :--- | :--- | :--- |
| **Supervisor** | Central router → Workers → Central router | Clear task decomposition + synthesis |
| **Hierarchical** | Top Supervisor → Sub-Supervisors → Workers | Large multi-domain enterprise workflows |
| **Collaborative** | Peer A → Peer B → Peer C (handoffs) | Sequential triage (sales → support → billing) |
| **Parallel Fan-Out** | `asyncio.gather` / LangGraph `Send` | Independent lookups (`CRM` + `logs` + `docs`) |
| **Failure Isolation** | `asyncio.wait_for` + `WorkerResult(ok=False)` | Returning partial results instead of 500s |

---

## 9. Practice Exercises

1. **Max Hops Guard:** Write a small collaborative handoff loop (`triage -> billing -> escalation`) with a `HandoffEnvelope(hop_count: int, max_hops: int = 4)` that raises `RuntimeError` if agents ping-pong past `max_hops`.
2. **LangGraph `Send` Port:** Port `supervisor_investigate` from Example 1 to a LangGraph `StateGraph` using `Send` for parallel fan-out and an `operator.add` reducer to collect `WorkerResult`s.
3. **Critical vs. Optional Workers:** Update `supervisor_investigate` so `billing` is marked `critical=True` (failing the request if it fails) while `logs` is optional (degrading gracefully).

---

## 10. Mastery Checkpoint

Before moving to Chapter 10, make sure you can answer:
- [ ] What are the three main reasons to split a single agent into a multi-agent system?
- [ ] Why is **scoped context passing** critical when delegating to a worker agent?
- [ ] How do **Supervisor**, **Hierarchical**, and **Collaborative** topologies differ?
- [ ] What are the four major limitations of multi-agent systems (cost, latency, telephone game, debugging)?

---

> **Navigation:** [← Chapter 8: Agent Framework Ecosystem](./ch08-agent-framework-ecosystem.md) | [Phase 15 Home](./README.md) | [Chapter 10: Model Context Protocol (MCP) →](./ch10-model-context-protocol-mcp.md)
