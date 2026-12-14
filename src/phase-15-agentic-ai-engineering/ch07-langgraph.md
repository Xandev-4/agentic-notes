# Chapter 7: LangGraph

> **Navigation:** [← Chapter 6: Agent Orchestration](./ch06-agent-orchestration.md) | [Phase 15 Home](./README.md) | [Chapter 8: Agent Framework Ecosystem →](./ch08-agent-framework-ecosystem.md)

---

## 1. Introduction

In Chapter 6, you built a graph-based state machine from scratch in Python. **LangGraph** takes those exact primitives—nodes, edges, typed state, reducers, and checkpoints—and turns them into a production-ready runtime with **built-in cycles**, **PostgreSQL persistence**, **human-in-the-loop (HITL) interrupts**, **token-level streaming**, and **time-travel debugging**.

Why does LangGraph exist when we already have simple prompt chains? Because real agents loop, branch, pause for human approval for hours or days, and crash mid-flight. Trying to manage that inside ad-hoc `while` loops or linear chains quickly collapses into spaghetti state management. LangGraph makes every transition explicit, checkpointed, and inspectable.

---

## 2. Prerequisites

Before starting this chapter, you should be comfortable with:
- State machines, nodes, edges, and checkpointing from [Chapter 6](./ch06-agent-orchestration.md).
- Python `typing.Annotated`, `TypedDict`, and Pydantic `BaseModel`.
- `asyncio` and FastAPI `lifespan` / dependency injection.

---

## 3. Simple Point-by-Point Explanations

**Everyday Analogy:** Think of LangGraph like a **kitchen order ticket system** in a busy restaurant:

1. **Why LangGraph Exists:** Linear chains are like a vending machine (one coin in, one snack out). Agents need a kitchen where orders can loop back for corrections, pause for a manager's sign-off, and survive a power outage without losing the ticket.
2. **`StateGraph`:** The blueprint of your kitchen. You define the shared ticket format (`State`), add cooking stations (`nodes`), and draw the paths between them (`edges`), then call `.compile()`.
3. **State Schemas (`TypedDict` or Pydantic `BaseModel`):** The structured order ticket passed from station to station. Every node reads from it and returns only the fields it wants to update.
4. **Reducers (`Annotated[..., reducer]`):** Normally, returning `{"status": "done"}` overwrites `status`. A **reducer** tells LangGraph *how* to merge updates instead of overwriting:
   - `Annotated[list[AnyMessage], add_messages]` appends new messages (and updates existing ones by `id`).
   - `Annotated[list[str], operator.add]` concatenates lists from parallel branches.
5. **Nodes and Edges:**
   - **Nodes** are Python `async` functions `(state) -> dict` (or `Command`).
   - **Static Edges** (`add_edge("a", "b")`) always move from `a` to `b`.
   - **Conditional Edges** (`add_conditional_edges("a", router_fn)`) inspect `state` and pick the next node dynamically.
6. **`Command` and `Send`:**
   - **`Command(update=..., goto=...)`** lets a single node *both* update state *and* declare the next node—eliminating separate conditional edge boilerplate.
   - **`Send("worker", payload)`** dynamically fans out work (**Map-Reduce**—splitting a job into parallel tasks and combining their results): if a planner outputs 5 subtasks, you return 5 `Send` objects and LangGraph runs all 5 workers in parallel.
7. **State Updates (Partial Dicts):** Nodes never mutate `state` in place; they return a partial dict like `{"draft": "..."}` and LangGraph applies reducers cleanly.
8. **Checkpointers (`InMemorySaver` & `AsyncPostgresSaver`) & Threads:** Passing `config={"configurable": {"thread_id": "ticket-42"}}` tells the checkpointer to save a snapshot after every super-step. Use `InMemorySaver` in unit tests and `AsyncPostgresSaver` in FastAPI production.
9. **Interrupts (`interrupt(...)`) & Human-in-the-Loop (HITL):** Calling `interrupt({"action": "refund", "amount": 250})` inside a node **pauses** the graph, saves the checkpoint, and returns control to FastAPI. Hours later, an endpoint resumes it with `Command(resume={"approved": True})`.
10. **Time Travel (`aget_state_history` + `update_state`):** Because every step is saved, you can list past checkpoints for a `thread_id`, fork from an earlier checkpoint, edit state with `update_state`, and replay from there.
11. **Streaming Modes (`values`, `updates`, `messages`, `custom`):** Stream full state snapshots (`values`), only node diffs (`updates`), LLM token chunks (`messages`), or your own progress events (`custom` via `get_stream_writer()`).
12. **Subgraphs:** Compile a smaller `StateGraph` (e.g., a reusable research workflow) and add it as a single node inside a parent `StateGraph`.

---

## 4. How It Works Under the Hood

### LangGraph `StateGraph` with HITL `interrupt()` & `AsyncPostgresSaver`

When `graph.ainvoke(..., config)` runs, LangGraph executes in **super-steps** (synchronized execution rounds where all active nodes run before passing updates to the next round, inspired by Google's **Pregel** distributed graph-processing model). After each super-step, the checkpointer persists the state to PostgreSQL keyed by `thread_id` and `checkpoint_id`. When a node calls `interrupt()`, LangGraph raises an internal pause signal, persists the exact resumption point, and waits until `Command(resume=...)` is invoked on the same `thread_id`.

```mermaid
flowchart TD
    Start(["START"]) --> Draft["Node: draft_refund"]
    Draft -->|"Save Checkpoint 1"| Gate["Node: human_approval"]
    Gate -->|"interrupt(payload)"| Paused(["Paused in AsyncPostgresSaver"])
    Paused -->|"FastAPI POST /resume with Command(resume=...)"| Gate
    Gate -->|"Command(goto=execute)"| Execute["Node: execute_refund"]
    Gate -->|"Command(goto=END)"| EndNode(["END"])
    Execute -->|"Save Checkpoint 2"| EndNode
```

### Dynamic Map-Reduce Fan-Out and Fan-In with `Send`

A conditional edge can return a `list[Send]` instead of a single node name. LangGraph spawns one parallel branch per `Send`, merges their partial outputs using a reducer such as `operator.add`, and continues to the join node.

```mermaid
flowchart LR
    Planner["Node: split_tasks"] -->|"list of Send objects"| W1["worker (task 1)"]
    Planner -->|"list of Send objects"| W2["worker (task 2)"]
    Planner -->|"list of Send objects"| W3["worker (task 3)"]
    W1 -->|"operator.add reducer"| Join["Node: synthesize"]
    W2 -->|"operator.add reducer"| Join
    W3 -->|"operator.add reducer"| Join
    Join --> Done(["END"])
```

> **Deep Dive (Optional / Skim for Now):** Under the hood, `AsyncPostgresSaver` stores checkpoints in PostgreSQL tables (`checkpoints`, `checkpoint_blobs`, `checkpoint_writes`) created by `await checkpointer.setup()`. Pending writes from `interrupt()` are stored in `checkpoint_writes` so that when `Command(resume=value)` arrives, LangGraph replays only the interrupted node—returning `value` directly from the `interrupt(...)` call without re-running earlier nodes!

---

## 5. Step-by-Step Code Examples

### Example 1: `StateGraph` with Reducers, `Command`, `interrupt()`, and `Command(resume=...)`

This example demonstrates `TypedDict` state, `add_messages` + `operator.add` reducers, `Command` routing, `InMemorySaver` checkpointer, and pausing/resuming with `interrupt()`.

```python
import asyncio
import operator
from typing import Annotated, Literal, TypedDict

from langchain_core.messages import AIMessage, AnyMessage, HumanMessage
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.graph.message import add_messages
from langgraph.types import Command, interrupt


class RefundState(TypedDict):
    messages: Annotated[list[AnyMessage], add_messages]
    audit_log: Annotated[list[str], operator.add]
    amount: float
    status: str


async def draft_refund(state: RefundState) -> dict[str, object]:
    # Partial dict update: reducers append to messages and audit_log
    return {
        "messages": [AIMessage(content=f"Prepared refund for ${state['amount']:.2f}.")],
        "audit_log": ["draft_refund: prepared"],
        "status": "pending_approval",
    }


async def human_approval(
    state: RefundState,
) -> Command[Literal["execute_refund", "__end__"]]:  # Declares allowed target nodes for LangGraph routing
    # Pause execution and surface payload to the caller
    decision = interrupt(
        {
            "question": "Approve refund?",
            "amount": state["amount"],
        }
    )
    if decision.get("approved"):
        return Command(
            update={"audit_log": ["human_approval: approved"], "status": "approved"},
            goto="execute_refund",
        )
    return Command(
        update={
            "messages": [AIMessage(content="Refund rejected by reviewer.")],
            "audit_log": ["human_approval: rejected"],
            "status": "rejected",
        },
        goto=END,
    )


async def execute_refund(state: RefundState) -> dict[str, object]:
    return {
        "messages": [AIMessage(content=f"Executed refund of ${state['amount']:.2f}.")],
        "audit_log": ["execute_refund: completed"],
        "status": "completed",
    }


def build_refund_graph(checkpointer: InMemorySaver):
    builder = StateGraph(RefundState)
    builder.add_node("draft_refund", draft_refund)
    builder.add_node("human_approval", human_approval)
    builder.add_node("execute_refund", execute_refund)

    builder.add_edge(START, "draft_refund")
    builder.add_edge("draft_refund", "human_approval")
    builder.add_edge("execute_refund", END)
    return builder.compile(checkpointer=checkpointer)


async def main() -> None:
    checkpointer = InMemorySaver()
    graph = build_refund_graph(checkpointer)
    # thread_id groups all checkpoints for a single conversation or workflow run
    config = {"configurable": {"thread_id": "refund-thread-1"}}

    # 1. Start run -> pauses at interrupt()
    paused = await graph.ainvoke(
        {
            "messages": [HumanMessage(content="Please refund order #991.")],
            "audit_log": [],
            "amount": 120.0,
            "status": "new",
        },
        config=config,
    )
    print("Paused status:", paused["status"])
    # __interrupt__ contains the payload passed to interrupt() when paused
    print("Interrupt payload:", paused.get("__interrupt__"))

    # 2. Resume run with human decision
    resumed = await graph.ainvoke(
        Command(resume={"approved": True}),
        config=config,
    )
    print("Final status:", resumed["status"])
    print("Audit log:", resumed["audit_log"])


if __name__ == "__main__":
    asyncio.run(main())
```

### Example 2: Dynamic Map-Reduce with `Send`, Streaming Modes, and Subgraphs

Here we compose a reusable **subgraph**, fan out dynamically using `Send`, and stream both `updates` and `custom` progress events.

```python
import asyncio
import operator
from typing import Annotated, TypedDict

from langgraph.config import get_stream_writer
from langgraph.graph import END, START, StateGraph
from langgraph.types import Send


class SubCheckState(TypedDict):
    target: str
    finding: str


async def run_check(state: SubCheckState) -> dict[str, object]:
    writer = get_stream_writer()
    writer({"progress": f"Checking {state['target']}..."})
    return {"finding": f"{state['target']}: OK"}


def build_check_subgraph():
    sub = StateGraph(SubCheckState)
    sub.add_node("run_check", run_check)
    sub.add_edge(START, "run_check")
    sub.add_edge("run_check", END)
    return sub.compile()


# Compile subgraph once at module/startup scope so workers reuse it
sub_graph = build_check_subgraph()


class ParentState(TypedDict):
    targets: list[str]
    findings: Annotated[list[str], operator.add]
    summary: str


class WorkerInput(TypedDict):
    target: str


def fan_out_targets(state: ParentState) -> list[Send]:
    return [Send("check_worker", {"target": t}) for t in state["targets"]]


async def check_worker(state: WorkerInput) -> dict[str, list[str]]:
    # Invoke the pre-compiled subgraph for each fanned-out item
    out = await sub_graph.ainvoke({"target": state["target"], "finding": ""})
    return {"findings": [out["finding"]]}


async def summarize(state: ParentState) -> dict[str, str]:
    return {"summary": " | ".join(state["findings"])}


async def main() -> None:
    builder = StateGraph(ParentState)
    builder.add_node("check_worker", check_worker)
    builder.add_node("summarize", summarize)

    builder.add_conditional_edges(START, fan_out_targets, ["check_worker"])
    builder.add_edge("check_worker", "summarize")
    builder.add_edge("summarize", END)
    graph = builder.compile()

    async for mode, chunk in graph.astream(
        {"targets": ["auth", "billing", "db"], "findings": [], "summary": ""},
        stream_mode=["updates", "custom"],
    ):
        print(f"[{mode}] {chunk}")


if __name__ == "__main__":
    asyncio.run(main())
```

---

## 6. Common Beginner Mistakes

1. **Forgetting a reducer on list fields:** Without `Annotated[list[...], add_messages]` or `operator.add`, returning `{"findings": ["item2"]}` *overwrites* `["item1"]` instead of appending to it.
2. **Omitting `thread_id` in `config`:** Calling `graph.ainvoke(state)` without `{"configurable": {"thread_id": "..."}}` when a checkpointer is attached raises a `ValueError`—every persisted run needs a thread ID.
3. **Mutating `state["messages"].append(...)` in place:** Never mutate input state directly. Always return a new partial dictionary so LangGraph's checkpointer can diff and snapshot cleanly.
4. **Calling `interrupt()` after side effects:** If a node charges a credit card *before* calling `interrupt()`, resuming that node replays the node from its top and charges the card twice! Always place `interrupt()` *before* side effects, or isolate side effects in the next node.

---

## 7. Real-World Usage in FastAPI Backends

In production FastAPI services, initialize `AsyncPostgresSaver` inside FastAPI's `lifespan`, attach it to `app.state.graph`, and expose `/runs`, `/runs/{thread_id}/resume`, and `/runs/{thread_id}/history` (for time travel).

```python
from contextlib import asynccontextmanager
from fastapi import FastAPI, HTTPException
from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
from langgraph.types import Command
from pydantic import BaseModel

POSTGRES_URI = "postgresql://postgres:postgres@localhost:5432/agents"


class StartRunRequest(BaseModel):
    thread_id: str
    amount: float


class ResumeRunRequest(BaseModel):
    approved: bool


@asynccontextmanager
async def lifespan(app: FastAPI):
    async with AsyncPostgresSaver.from_conn_string(POSTGRES_URI) as checkpointer:
        await checkpointer.setup()
        # Reuse build_refund_graph(checkpointer) from Example 1
        app.state.checkpointer = checkpointer
        app.state.graph = build_refund_graph(checkpointer)
        # Hand control back to FastAPI while keeping the PostgreSQL pool open
        yield


app = FastAPI(lifespan=lifespan)


@app.post("/runs")
async def start_run(payload: StartRunRequest) -> dict[str, object]:
    config = {"configurable": {"thread_id": payload.thread_id}}
    result = await app.state.graph.ainvoke(
        {
            "messages": [],
            "audit_log": [],
            "amount": payload.amount,
            "status": "new",
        },
        config=config,
    )
    return {
        "thread_id": payload.thread_id,
        "status": result.get("status"),
        "interrupted": bool(result.get("__interrupt__")),
    }


@app.post("/runs/{thread_id}/resume")
async def resume_run(thread_id: str, payload: ResumeRunRequest) -> dict[str, object]:
    config = {"configurable": {"thread_id": thread_id}}
    snapshot = await app.state.graph.aget_state(config)
    if not snapshot.next:
        raise HTTPException(status_code=404, detail="No paused run found for thread_id")

    result = await app.state.graph.ainvoke(
        Command(resume={"approved": payload.approved}),
        config=config,
    )
    return {"thread_id": thread_id, "status": result.get("status")}


@app.get("/runs/{thread_id}/history")
async def get_history(thread_id: str) -> list[dict[str, object]]:
    config = {"configurable": {"thread_id": thread_id}}
    history = []
    async for state in app.state.graph.aget_state_history(config):
        history.append(
            {
                "checkpoint_id": state.config["configurable"].get("checkpoint_id"),
                "next": state.next,
                "status": state.values.get("status"),
            }
        )
    return history
```

> **Deep Dive (Optional / Skim for Now):** To **time-travel** and fork from an older checkpoint, pick a `checkpoint_id` from `aget_state_history(config)`, call `new_config = await graph.aupdate_state(old_config, {"amount": 50.0})`, and then `await graph.ainvoke(None, config=new_config)`. LangGraph replays forward from that exact historical snapshot without touching the original branch!

---

## 8. Quick Cheat Sheet

| Primitive | Purpose | Example |
| :--- | :--- | :--- |
| **`StateGraph(Schema)`** | Defines graph + typed state | `builder = StateGraph(RefundState)` |
| **Reducer** | Merges partial updates | `Annotated[list[AnyMessage], add_messages]` |
| **`Command`** | Update state + route in one return | `Command(update={...}, goto="next")` |
| **`Send`** | Dynamic map-reduce fan-out | `[Send("worker", {"x": i}) for i in items]` |
| **`AsyncPostgresSaver`** | Durable PostgreSQL checkpointer | `AsyncPostgresSaver.from_conn_string(uri)` |
| **`interrupt(payload)`** | Pause for human approval | `decision = interrupt({"amount": 100})` |
| **`Command(resume=...)`** | Resume a paused thread | `await graph.ainvoke(Command(resume=val), cfg)` |
| **`aget_state_history`** | Inspect / fork past checkpoints | `async for s in graph.aget_state_history(cfg):` |
| **`stream_mode`** | Stream state, diffs, tokens, custom | `["values", "updates", "messages", "custom"]` |

---

## 9. Practice Exercises

1. **Pydantic State Schema:** Convert `RefundState` in Example 1 from `TypedDict` to a Pydantic `BaseModel` and verify `StateGraph(RefundState)` validates field types at runtime.
2. **Time-Travel Fork:** In Example 1, after `execute_refund` completes, iterate `graph.aget_state_history(config)`, grab the checkpoint right before `human_approval`, call `await graph.aupdate_state(...)` to change `amount` to `25.0`, and resume the forked branch.
3. **Token Streaming:** Add `stream_mode="messages"` to a node that yields an LLM response and print chunks as they arrive in a FastAPI `StreamingResponse`.

---

## 10. Mastery Checkpoint

Before moving to Chapter 8, make sure you can answer:
- [ ] Why does `Annotated[list[AnyMessage], add_messages]` behave differently from a plain `list[AnyMessage]` field?
- [ ] How do `Command(update=..., goto=...)` and `Send(node, payload)` differ?
- [ ] Why must side effects never run *before* `interrupt(...)` inside the same node?
- [ ] How does `thread_id` enable both HITL resumption and time-travel debugging in PostgreSQL?

---

> **Navigation:** [← Chapter 6: Agent Orchestration](./ch06-agent-orchestration.md) | [Phase 15 Home](./README.md) | [Chapter 8: Agent Framework Ecosystem →](./ch08-agent-framework-ecosystem.md)
