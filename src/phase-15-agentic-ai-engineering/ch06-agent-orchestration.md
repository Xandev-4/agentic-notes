# Chapter 6: Agent Orchestration

> **Navigation:** [← Chapter 5: Agent State and Memory](./ch05-agent-state-and-memory.md) | [Phase 15 Home](./README.md) | [Chapter 7: LangGraph →](./ch07-langgraph.md)

---

## 1. Introduction

In Chapter 5, you learned how to store state and save checkpoints after each step. Now we need a clean way to **wire multiple steps together** into a reliable execution engine.

Real-world FastAPI AI backends rarely run a single linear chain. You might classify an incoming support ticket, branch to *billing* or *technical* handling, fan out three parallel lookups (`CRM`, `Stripe`, `logs`), merge the results, and recover cleanly if a worker times out mid-flight. **Agent orchestration** models these flows as explicit **state machines** and **graphs**—giving you predictable control over sequential steps, conditional routing, parallel branching, and crash recovery before you ever reach for a heavy framework like LangGraph (Chapter 7).

---

## 2. Prerequisites

Before starting this chapter, you should be comfortable with:
- Python `asyncio` (`async`/`await`, `asyncio.gather`).
- Typed dictionaries / Pydantic `BaseModel` state objects.
- Step-by-step checkpointing concepts from [Chapter 5](./ch05-agent-state-and-memory.md).
- FastAPI routers and dependency injection.

---

## 3. Simple Point-by-Point Explanations

**Everyday Analogy:** Think of orchestration like a **railway switching yard**:

1. **Sequential Workflows:** A single straight track—station A → station B → station C. Every run visits the exact same stations in the same order.
2. **Conditional Workflows:** A track switch that inspects the train's cargo and sends it left toward *Customs* or right toward *Express Delivery*.
3. **Graph-Based Execution:** Representing the entire workflow as a **directed graph** of stations and tracks instead of deeply nested `if/else` spaghetti.
4. **State Machines:** A strict rulebook saying: *"You are currently in state `X`, you can only transition to `Y` or `Z`, and every transition produces a new valid state."*
5. **Nodes and Edges:**
   - **Nodes** are the Python `async` functions that do work (call an LLM, query PostgreSQL, merge results) and return state updates.
   - **Edges** are the connections telling the engine which node runs next.
6. **Conditional Routing:** A lightweight Python router function `route(state) -> "next_node_name"` attached to an edge. It inspects the current state and picks the next branch deterministically.
7. **Branching:** Splitting execution into two or more paths—either **exclusive** (take *one* branch via conditional routing) or **concurrent** (take *multiple* branches at once).
8. **Parallel Execution (`asyncio.gather` Fan-Out / Fan-In):** Dispatching multiple independent nodes simultaneously (**fan-out**) and waiting until all of them finish before merging their outputs into the next node (**fan-in**).
9. **State Transitions:** Moving from `(current_node, old_state)` to `(next_node, new_state)`. Recording every transition makes debugging and auditing trivial.
10. **Workflow Recovery:** Because every state transition is checkpointed with `next_node` and `state`, if your server crashes or times out at node 3, a restarted worker loads the last checkpoint and resumes at node 3 without re-running nodes 1 and 2.

---

## 4. How It Works Under the Hood

### State Machine Graph with Conditional Routing & Parallel Fan-Out/Fan-In

In a graph engine, execution starts at an `entry_node` and loops until reaching the sentinel `END` (a special marker node indicating workflow completion). Each node receives the current state, returns a partial update (or new state), and the engine consults either a **static edge**, a **parallel fan-out list**, or a **conditional router** to determine the next node(s).

```mermaid
flowchart TD
    Start(["Entry: triage"]) --> Check{"Conditional Route: category?"}
    Check -->|"simple"| QuickReply["quick_reply"]
    Check -->|"complex"| FanOut["Parallel Fan-Out: asyncio.gather"]

    FanOut --> CRM["fetch_crm"]
    FanOut --> Billing["fetch_billing"]
    FanOut --> Logs["fetch_logs"]

    CRM --> Merge["Fan-In: synthesize_report"]
    Billing --> Merge
    Logs --> Merge

    QuickReply --> Done(["END"])
    Merge --> Done
```

### Checkpoint-Based Workflow Recovery

To survive crashes and timeouts, the orchestration loop saves `(run_id, next_node, state)` to a checkpoint store **after each node (or fan-out layer) completes**. On recovery, the runner skips already-completed nodes and jumps straight to `next_node`.

```mermaid
flowchart LR
    Run["Start or Resume Run"] --> Load{"Checkpoint Exists?"}
    Load -->|"No"| Init["next_node = entry_node"]
    Load -->|"Yes"| Restore["Restore state and next_node"]
    Init --> Step["Execute Node or Fan-Out Layer"]
    Restore --> Step
    Step --> Save["Save Checkpoint: new state + next_node"]
    Save --> IsEnd{"next_node == END?"}
    IsEnd -->|"No"| Step
    IsEnd -->|"Yes"| Finish(["Return Final State"])
```

> **Deep Dive (Optional / Skim for Now):**
> When running **parallel fan-out** nodes, two nodes might try to write to the same key in `state` at the same time. To prevent race conditions, either give each parallel branch its own namespace key (e.g., `state["crm"]`, `state["billing"]`) or use an explicit **reducer** function (like `list.extend` or `dict.update`) during the **fan-in** step.

---

## 5. Step-by-Step Code Examples

### Example 1: Lightweight Pure-Python Async `WorkflowGraph` Engine

This self-contained `WorkflowGraph` supports sequential edges, conditional routing, parallel fan-out/fan-in, checkpointed state transitions, and crash recovery.

```python
from __future__ import annotations

import asyncio
from copy import deepcopy
from typing import Any, Awaitable, Callable
from pydantic import BaseModel, Field

END = "__END__"  # Sentinel marker signaling the graph has finished
NodeFn = Callable[[dict[str, Any]], Awaitable[dict[str, Any]]]
RouterFn = Callable[[dict[str, Any]], str]


class WorkflowCheckpoint(BaseModel):
    run_id: str
    next_node: str
    step_count: int
    state: dict[str, Any] = Field(default_factory=dict)


class InMemoryCheckpointStore:
    """Drop-in interface; swap with PostgreSQL AgentCheckpoint in production."""

    def __init__(self) -> None:
        self._store: dict[str, WorkflowCheckpoint] = {}

    async def load(self, run_id: str) -> WorkflowCheckpoint | None:
        cp = self._store.get(run_id)
        # Deep copy prevents callers from mutating stored checkpoint state
        return cp.model_copy(deep=True) if cp else None

    async def save(self, checkpoint: WorkflowCheckpoint) -> None:
        self._store[checkpoint.run_id] = checkpoint.model_copy(deep=True)


class WorkflowGraph:
    def __init__(self, entry_node: str) -> None:
        self.entry_node = entry_node
        self.nodes: dict[str, NodeFn] = {}
        self.edges: dict[str, str] = {}
        self.conditional_edges: dict[str, RouterFn] = {}
        self.parallel_fan_outs: dict[str, tuple[list[str], str]] = {}

    def add_node(self, name: str, fn: NodeFn) -> None:
        self.nodes[name] = fn

    def add_edge(self, source: str, target: str) -> None:
        self.edges[source] = target

    def add_conditional_edge(self, source: str, router: RouterFn) -> None:
        self.conditional_edges[source] = router

    def add_parallel_fan_out(
        self, source: str, branches: list[str], join_node: str
    ) -> None:
        """After `source` finishes, run `branches` concurrently, then jump to `join_node`."""
        self.parallel_fan_outs[source] = (branches, join_node)

    def _resolve_next(self, current_node: str, state: dict[str, Any]) -> str:
        if current_node in self.conditional_edges:
            return self.conditional_edges[current_node](state)
        return self.edges.get(current_node, END)

    async def run(
        self,
        run_id: str,
        initial_state: dict[str, Any],
        store: InMemoryCheckpointStore,
        max_steps: int = 25,
    ) -> WorkflowCheckpoint:
        checkpoint = await store.load(run_id)
        if checkpoint is None:
            checkpoint = WorkflowCheckpoint(
                run_id=run_id,
                next_node=self.entry_node,
                step_count=0,
                state=deepcopy(initial_state),
            )
            await store.save(checkpoint)

        while checkpoint.next_node != END:
            if checkpoint.step_count >= max_steps:
                raise RuntimeError(f"Workflow '{run_id}' exceeded max_steps={max_steps}.")

            node_name = checkpoint.next_node
            state = dict(checkpoint.state)

            if node_name in self.parallel_fan_outs:
                # Execute the fan-out starter node first
                updates = await self.nodes[node_name](state)
                state.update(updates)

                branches, join_node = self.parallel_fan_outs[node_name]
                branch_updates = await asyncio.gather(
                    # Shallow copy gives each branch its own top-level dict to avoid race conditions
                    *(self.nodes[b](dict(state)) for b in branches)
                )
                for upd in branch_updates:
                    state.update(upd)
                next_node = join_node
            else:
                updates = await self.nodes[node_name](state)
                state.update(updates)
                next_node = self._resolve_next(node_name, state)

            checkpoint = WorkflowCheckpoint(
                run_id=run_id,
                next_node=next_node,
                step_count=checkpoint.step_count + 1,
                state=state,
            )
            await store.save(checkpoint)

        return checkpoint
```

### Example 2: Running Conditional Routing, Parallel Fan-Out, and Crash Recovery

```python
from __future__ import annotations

import asyncio
from typing import Any


async def triage_node(state: dict[str, Any]) -> dict[str, Any]:
    is_complex = "outage" in state["query"].lower()
    return {"complexity": "complex" if is_complex else "simple"}


def route_after_triage(state: dict[str, Any]) -> str:
    return "prepare_fan_out" if state["complexity"] == "complex" else "quick_reply"


async def quick_reply_node(state: dict[str, Any]) -> dict[str, Any]:
    return {"answer": f"Quick answer for: {state['query']}"}


async def prepare_fan_out_node(state: dict[str, Any]) -> dict[str, Any]:
    return {"fan_out_started": True}


async def fetch_crm_node(state: dict[str, Any]) -> dict[str, Any]:
    await asyncio.sleep(0.05)
    return {"crm": {"tier": "Enterprise"}}


async def fetch_billing_node(state: dict[str, Any]) -> dict[str, Any]:
    await asyncio.sleep(0.05)
    return {"billing": {"status": "active"}}


async def synthesize_node(state: dict[str, Any]) -> dict[str, Any]:
    if state.get("simulate_crash_once"):
        state["simulate_crash_once"] = False
        raise TimeoutError("Simulated timeout before synthesize finished!")
    return {
        "answer": f"Report for {state['crm']['tier']} ({state['billing']['status']})"
    }


async def demo_workflow() -> None:
    graph = WorkflowGraph(entry_node="triage")
    graph.add_node("triage", triage_node)
    graph.add_node("quick_reply", quick_reply_node)
    graph.add_node("prepare_fan_out", prepare_fan_out_node)
    graph.add_node("fetch_crm", fetch_crm_node)
    graph.add_node("fetch_billing", fetch_billing_node)
    graph.add_node("synthesize", synthesize_node)

    graph.add_conditional_edge("triage", route_after_triage)
    graph.add_edge("quick_reply", END)
    graph.add_parallel_fan_out(
        "prepare_fan_out", branches=["fetch_crm", "fetch_billing"], join_node="synthesize"
    )
    graph.add_edge("synthesize", END)

    store = InMemoryCheckpointStore()
    run_id = "run-outage-101"

    try:
        await graph.run(
            run_id,
            {"query": "Investigate enterprise outage", "simulate_crash_once": True},
            store,
        )
    except TimeoutError as exc:
        print(f"Crashed as expected: {exc}")

    # Disable crash flag in checkpointed state and resume from 'synthesize'
    saved = await store.load(run_id)
    assert saved is not None
    print(f"Resuming from checkpoint: next_node={saved.next_node}, step={saved.step_count}")
    saved.state["simulate_crash_once"] = False
    await store.save(saved)

    final_cp = await graph.run(run_id, {}, store)
    print(f"Recovered answer: {final_cp.state['answer']}")
```

---

## 6. Common Beginner Mistakes

1. **Mutating shared `state` in place inside parallel branches:** Two `asyncio.gather` tasks modifying the same nested list or dict can cause subtle race conditions. Pass `dict(state)` into each branch and merge disjoint keys cleanly.
2. **Omitting `max_steps` in a graph with cycles:** Any graph that allows loops (e.g., retry or reflection edges) must enforce a deterministic `max_steps` guard in Python.
3. **Putting business routing inside an LLM call when a simple Python rule works:** If you already have `state["complexity"] == "complex"`, route with a deterministic Python function—faster, free, and 100% testable.
4. **Checkpointing only at `END`:** If a 6-node workflow times out at node 5, you lose all 4 completed nodes unless you checkpoint after every transition.

---

## 7. Real-World Usage in FastAPI Backends

In FastAPI, expose a `POST /workflows/{run_id}/run` endpoint that either starts a new workflow or resumes an existing `run_id` from its last PostgreSQL checkpoint.

```python
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

router = APIRouter(prefix="/agents/workflows", tags=["orchestration"])
_demo_store = InMemoryCheckpointStore()


class WorkflowRunRequest(BaseModel):
    query: str = ""


@router.post("/{run_id}/run")
async def run_or_resume_workflow(
    run_id: str, payload: WorkflowRunRequest
) -> dict[str, object]:
    graph = WorkflowGraph(entry_node="triage")
    graph.add_node("triage", triage_node)
    graph.add_node("quick_reply", quick_reply_node)
    graph.add_conditional_edge("triage", lambda s: "quick_reply")
    graph.add_edge("quick_reply", END)

    try:
        result = await graph.run(run_id, {"query": payload.query}, _demo_store)
    except RuntimeError as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc

    return {
        "run_id": result.run_id,
        "step_count": result.step_count,
        "next_node": result.next_node,
        "answer": result.state.get("answer"),
    }
```

---

## 8. Quick Cheat Sheet

| Concept | Role in Orchestration | Python Primitive |
| :--- | :--- | :--- |
| **Node** | Executes one unit of work | `async def node(state) -> dict` |
| **Static Edge** | Always goes `A → B` | `graph.add_edge("A", "B")` |
| **Conditional Edge** | Routes dynamically based on state | `router(state) -> "node_name"` |
| **Fan-Out / Fan-In** | Runs independent nodes concurrently | `asyncio.gather(...)` + `join_node` |
| **Checkpoint** | Enables crash/timeout recovery | Save `(next_node, step_count, state)` |

---

## 9. Practice Exercises

1. **Add a Third Parallel Branch:** Add a `fetch_logs_node` to `add_parallel_fan_out` in Example 2 and include its output in `synthesize_node`.
2. **Loop Guard Test:** Wire `node_a → node_b → node_a` and verify `graph.run(..., max_steps=5)` raises `RuntimeError`.
3. **PostgreSQL Swap:** Replace `InMemoryCheckpointStore` with an async SQLAlchemy adapter backed by `AgentCheckpoint` from [Chapter 5](./ch05-agent-state-and-memory.md).

---

## 10. Mastery Checkpoint

Before moving to Chapter 7, make sure you can answer:
- [ ] How does a **state machine** differ from an ad-hoc `while` loop?
- [ ] Why does **parallel fan-out/fan-in** require disjoint state keys or a reducer?
- [ ] What exact fields must a checkpoint store so a crashed workflow can resume cleanly?

---

> **Navigation:** [← Chapter 5: Agent State and Memory](./ch05-agent-state-and-memory.md) | [Phase 15 Home](./README.md) | [Chapter 7: LangGraph →](./ch07-langgraph.md)
