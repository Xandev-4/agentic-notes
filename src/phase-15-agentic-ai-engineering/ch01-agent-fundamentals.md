# Chapter 1: Agent Fundamentals

> **Navigation:** [← Phase 15 Home](./README.md) | [Chapter 2: Agent Execution Loop →](./ch02-agent-execution-loop.md)

---

## 1. Introduction

In Phase 13 and Phase 14, you built LLM-powered endpoints that take a prompt, optionally retrieve context from a vector database, and return a single response. That request-response pattern is powerful, but it has a hard ceiling: **the model cannot take actions on its own, inspect the result, and decide what to do next.**

An **AI agent** removes that ceiling. Instead of calling an LLM once and returning its text, your backend places the LLM inside a **control loop** with **tools** and **memory**. The model observes the user's goal, decides which action to take, runs a Python tool, reads the tool's output, and repeats until the goal is achieved—or a safety limit stops it.

In this chapter, you will learn what an AI agent actually is, how it differs from a chatbot and a deterministic workflow, the five core components of every agent, the autonomy spectrum, why agents fail in production, and when a boring deterministic workflow is the smarter engineering choice.

---

## 2. Prerequisites

Before starting this chapter, you should be comfortable with:
- **Python 3.11+**: Type hints, `dataclasses`, `async`/`await`, and `enum`.
- **FastAPI & Pydantic** (Phase 6): `APIRouter`/`FastAPI`, `BaseModel`, `Depends(...)`, and HTTP status codes.
- **LLM API Basics** (Phase 13): System vs. user messages, JSON/structured outputs, and tool/function calling concepts.

---

## 3. Simple Point-by-Point Explanations

### 1. What Is an AI Agent?
- **Everyday Analogy:** Think of the difference between asking a reference librarian a single question (*"What is the capital of France?"*) versus hiring a research assistant (*"Find out why our shipping costs spiked last Tuesday, check the carrier invoices, and draft a summary for the ops team"*). The librarian gives one answer and stops. The research assistant looks up data, follows leads, hits dead ends, tries another source, and comes back only when the job is done.
- **In Software Terms:** An **AI agent** is an LLM-powered system that uses a model to **dynamically decide its own control flow**—choosing which tools to call, in what order, and when to stop—based on observations from its environment.

### 2. Agent vs. Chatbot vs. Workflow
Beginners often call any LLM feature an "agent." In backend engineering, the distinction comes down to **who controls the next step**:

| System Type | Who Decides the Next Step? | Typical Pattern | Example |
| :--- | :--- | :--- | :--- |
| **Chatbot** | No branching—one prompt, one reply | `User → LLM → User` | Q&A assistant, text summarizer, RAG (Retrieval-Augmented Generation) `/ask` |
| **Deterministic Workflow** | Your Python code (`if`/`else`, DAG (Directed Acyclic Graph), state machine) | `Step A → Step B → LLM → Step C` | Invoice parser: OCR (Optical Character Recognition) → extract JSON → save to PostgreSQL |
| **AI Agent** | The LLM inside a loop | `Goal → (LLM ↔ Tools)* → Answer` | Support triage agent that queries DB, checks logs, and drafts a fix |

```mermaid
flowchart LR
    subgraph Chatbot["Chatbot (Single Turn)"]
        C_U["User Prompt"] --> C_M["LLM"]
        C_M --> C_A["Final Reply"]
    end

    subgraph Workflow["Deterministic Workflow (Code Controls Flow)"]
        W_U["Input"] --> W_1["Step 1: Fetch DB"]
        W_1 --> W_2["Step 2: Call LLM"]
        W_2 --> W_3["Step 3: Save Result"]
    end

    subgraph Agent["AI Agent (LLM Controls Flow)"]
        A_U["User Goal"] --> A_L["LLM Decides"]
        A_L -->|"Pick Tool"| A_T["Execute Tool"]
        A_T -->|"Observation"| A_L
        A_L -->|"Done"| A_F["Final Answer"]
    end
```

### 3. The Autonomy Spectrum (Agent vs. Workflow)
Autonomy is not a binary switch; it is a spectrum of how much control you hand over from Python code to the LLM:

1. **Fixed Code (0% LLM Autonomy):** Pure Python functions and SQL queries. Predictable, fast, zero LLM cost.
2. **Router (Low Autonomy):** An LLM classifies the user's intent (e.g., `"billing"` vs. `"technical"`), and your Python `if`/`match` statement routes to a fixed handler.
3. **State Machine (Medium Autonomy):** Your code defines allowed states and transitions, while an LLM fills in parameters or chooses among pre-approved next transitions.
4. **Autonomous Loop (High Autonomy):** The LLM decides the full sequence of tool calls, retries, and stopping point inside a `while` loop bounded by guardrails.

```mermaid
flowchart LR
    S1["Fixed Code (0% Autonomy)"] -->|"Add LLM classification"| S2["Router (Low Autonomy)"]
    S2 -->|"Add controlled transitions"| S3["State Machine (Medium Autonomy)"]
    S3 -->|"LLM picks tools in a loop"| S4["Autonomous Loop (High Autonomy)"]
```

### 4. LLM-Powered Systems & The Five Agent Components
Every production agent—whether built from scratch or with a framework like LangGraph—consists of the same five building blocks:

1. **Model (The Brain):** The LLM that reasons over the current state, selects tools, and synthesizes the final response.
2. **Tools (The Hands):** Typed Python functions (e.g., `search_orders`, `run_sql_readonly`, `send_slack_alert`) that let the agent read or mutate external systems.
3. **Memory (The Notebook):** Short-term working state (the current conversation/observations in the loop) and long-term memory (facts or checkpoints stored in PostgreSQL).
4. **Planning / Control Loop (The Conductor):** The Python `while` loop that feeds observations back to the model, tracks step count, and enforces stopping conditions.
5. **Guardrails (The Seatbelt):** Hard limits enforced by *code* (not prompts)—`max_steps`, token/cost budgets, RBAC (Role-Based Access Control) tool permissions, input validation, and human approval gates.

### 5. Autonomy and Control Flow
- **Autonomy** means the agent can choose *how* to reach a goal without every branch being hardcoded upfront.
- **Control Flow** is the execution order of operations. In traditional FastAPI backends, *you* write the control flow (`try/except`, `if/else`, `for`). In an agentic system, the **LLM proposes the next branch** and your **control loop validates and executes it**.

### 6. Agent Limitations
Giving an LLM control over execution introduces four real engineering costs:
- **Latency:** Each iteration requires a full LLM round-trip plus tool execution. A 6-step agent can easily take 8–20 seconds instead of 800 ms.
- **Cost Compounding:** Every step sends the growing conversation history (system prompt + tool schemas + prior observations) back to the LLM. Five steps can cost 5–10x a single call.
- **Non-Determinism:** Even at `temperature=0`, small prompt or data changes can cause the model to pick a different tool order or wording on the next run.
- **Error Compounding:** If Step 1 has a 95% success rate and Step 2 has 95%, a 10-step chain succeeds only $0.95^{10} \approx 60\%$ of the time unless you build verification and recovery into each step.

### 7. When Agents Are Appropriate vs. When Workflows Are Better
- **Use an AI Agent when:**
  - The task is **open-ended** and the exact number of steps is unknown upfront (e.g., investigating a production incident across logs, metrics, and docs).
  - You need **dynamic branching** based on intermediate results (e.g., *"If the customer's region is EU, check GDPR (General Data Protection Regulation) rules; otherwise check standard SLA (Service Level Agreement)"*).
  - The user's request combines multiple tools in unpredictable ways.
- **Use a Deterministic Workflow when:**
  - You have **fixed business rules** (e.g., checkout, billing, tax calculation, password reset).
  - You require **strict compliance or auditability** where every step must execute in an exact, guaranteed order.
  - You need **predictable low latency** (sub-second API responses) and tightly bounded cost.

---

## 4. How It Works Under the Hood

Under the hood, an "autonomous" agent is still just a regular Python `async` function running in your FastAPI process. The LLM never executes code directly—it only emits structured JSON saying *which* function it wants to call and *with what arguments*.

```text
[FastAPI Request]
       │
       ▼
  while step < max_steps:
       ├──► Call LLM with (system prompt + goal + history + tool schemas)
       ├──◄ LLM returns JSON: {"action": "tool_call", "tool": "get_order", "args": {"order_id": "ORD-42"}}
       ├──► Your Python code validates args, checks permissions, runs get_order("ORD-42")
       └──► Append observation {"order_id": "ORD-42", "status": "delayed"} to history
```

> **Deep Dive (Optional / Skim for Now):**
> Why do we say **"LLM proposes, code disposes"**? Because an LLM has zero runtime authority. It cannot open a socket, touch PostgreSQL, or bypass an `if` check. Every action the LLM requests passes through your Python control loop, where you can reject invalid arguments, block unauthorized tools, enforce timeouts, or pause for human approval before anything actually executes.

---

## 5. Step-by-Step Code Examples

### Example 1: Minimal Workflow vs. Minimal Agent Comparison

Notice how in the **workflow**, Python `if`/`else` logic decides every step. In the **agent**, a `while` loop asks the model (simulated here with a deterministic mock so it runs offline with zero API keys) what tool to call next until it returns `"finish"`.

```python
from dataclasses import dataclass, field
from typing import Any


# --- Shared Mock Tools ---
def lookup_order(order_id: str) -> dict[str, Any]:
    orders = {
        "ORD-101": {"order_id": "ORD-101", "status": "delayed", "carrier": "FastShip"},
        "ORD-102": {"order_id": "ORD-102", "status": "delivered", "carrier": "QuickPost"},
    }
    return orders.get(order_id, {"error": f"Order {order_id} not found"})


def lookup_carrier_status(carrier: str) -> dict[str, Any]:
    return {"carrier": carrier, "incident": "Weather delay in hub", "eta_hours": 12}


# --- 1. Deterministic Workflow (Fixed Control Flow) ---
def run_order_workflow(order_id: str) -> dict[str, Any]:
    order = lookup_order(order_id)
    if "error" in order:
        return {"mode": "workflow", "answer": order["error"]}

    # Python code hardcodes the exact next step
    if order["status"] == "delayed":
        carrier_info = lookup_carrier_status(order["carrier"])
        return {
            "mode": "workflow",
            "answer": f"Order {order_id} is delayed: {carrier_info['incident']}.",
        }

    return {"mode": "workflow", "answer": f"Order {order_id} is {order['status']}."}


# --- 2. Minimal Agent (LLM-Driven Control Flow) ---
@dataclass
class AgentState:
    goal: str
    observations: list[dict[str, Any]] = field(default_factory=list)


def mock_llm_decide(state: AgentState) -> dict[str, Any]:
    """Simulates an LLM deciding the next action from current observations."""
    if not state.observations:
        return {"type": "tool", "name": "lookup_order", "args": {"order_id": "ORD-101"}}

    last_obs = state.observations[-1]
    if last_obs.get("status") == "delayed" and len(state.observations) == 1:
        return {
            "type": "tool",
            "name": "lookup_carrier_status",
            "args": {"carrier": last_obs["carrier"]},
        }

    carrier_obs = state.observations[-1]
    return {
        "type": "finish",
        "answer": f"Order ORD-101 is delayed due to: {carrier_obs.get('incident', 'unknown')}.",
    }


def run_minimal_agent(goal: str, max_steps: int = 5) -> dict[str, Any]:
    tools = {
        "lookup_order": lookup_order,
        "lookup_carrier_status": lookup_carrier_status,
    }
    state = AgentState(goal=goal)

    for step in range(1, max_steps + 1):
        decision = mock_llm_decide(state)
        if decision["type"] == "finish":
            return {"mode": "agent", "steps": step, "answer": decision["answer"]}

        tool_fn = tools[decision["name"]]
        result = tool_fn(**decision["args"])  # ** unpacks the dict into keyword arguments
        state.observations.append(result)

    return {"mode": "agent", "steps": max_steps, "answer": "Stopped: max_steps reached."}


if __name__ == "__main__":
    print(run_order_workflow("ORD-101"))
    print(run_minimal_agent("Why is order ORD-101 late?"))
```

### Example 2: FastAPI `/agent/decide` Endpoint (Router + Guardrailed Loop)

In a real FastAPI backend, you expose an endpoint that accepts a user goal, runs a bounded decision loop (or routes to a deterministic workflow when appropriate), and returns both the final answer and the execution trace.

```python
from typing import Literal
from fastapi import FastAPI
from pydantic import BaseModel, Field

app = FastAPI(title="Phase 15 Ch1 - Agent Fundamentals")


class DecideRequest(BaseModel):
    goal: str = Field(..., min_length=3, max_length=500)  # ... marks goal as a required field
    max_steps: int = Field(default=4, ge=1, le=10)


class StepRecord(BaseModel):
    step: int
    action_type: Literal["tool", "finish"]
    detail: str


class DecideResponse(BaseModel):
    route: Literal["workflow", "agent"]
    answer: str
    trace: list[StepRecord]


def classify_route(goal: str) -> Literal["workflow", "agent"]:
    """Simple router: deterministic rules for fixed tasks, agent for open-ended queries."""
    fixed_keywords = ("reset password", "billing invoice", "cancel subscription")
    if any(k in goal.lower() for k in fixed_keywords):
        return "workflow"
    return "agent"


@app.post("/agent/decide", response_model=DecideResponse)
async def agent_decide(payload: DecideRequest) -> DecideResponse:
    route = classify_route(payload.goal)
    if route == "workflow":
        return DecideResponse(
            route="workflow",
            answer="Routed to deterministic compliance workflow for standard account action.",
            trace=[StepRecord(step=1, action_type="finish", detail="fixed_workflow_executed")],
        )

    # Bounded agent loop (simulated tool call + finish)
    trace: list[StepRecord] = []
    for step in range(1, payload.max_steps + 1):
        if step == 1:
            trace.append(StepRecord(step=step, action_type="tool", detail="search_knowledge_base"))
        else:
            trace.append(StepRecord(step=step, action_type="finish", detail="synthesized_answer"))
            return DecideResponse(
                route="agent",
                answer=f"Completed goal '{payload.goal}' in {step} steps.",
                trace=trace,
            )

    return DecideResponse(
        route="agent",
        answer="Stopped safely after reaching max_steps.",
        trace=trace,
    )
```

---

## 6. Common Beginner Mistakes

1. **Using an agent for a deterministic workflow:** Wrapping a fixed 3-step pipeline (e.g., *parse PDF → validate fields → insert into Postgres*) in an autonomous loop adds latency, cost, and non-determinism for zero benefit.
2. **Omitting `max_steps`:** An unbounded `while True:` loop around an LLM will happily burn through your API budget in seconds if the model gets confused and keeps calling the same tool.
3. **Trusting prompt-only guardrails:** Writing *"Never delete production rows"* in a system prompt is not a security control. Enforce permissions and read-only constraints in Python code.
4. **Ignoring error compounding:** Assuming a 10-step agent is reliable just because each single LLM call looks good in isolation.

---

## 7. Real-World Usage in FastAPI Backends

In production FastAPI services, the most reliable architecture is **hybrid**:
- Use a **Router** at the API boundary (`POST /assistant/query`) to send predictable, high-volume, or compliance-heavy requests to **deterministic workflows**.
- Reserve the **autonomous agent loop** for open-ended investigations, multi-tool research, and dynamic troubleshooting.
- Always return a structured `trace` (or log it to PostgreSQL/OpenTelemetry (distributed tracing/observability standard)) so engineers can debug *why* the agent chose each step.

---

## 8. Quick Cheat Sheet

- **Chatbot:** 1 prompt → 1 response (no tool loop).
- **Workflow:** Code controls the path (`if`/`else`, DAG, state machine).
- **Agent:** LLM controls the path inside a bounded loop (`Goal → Decide → Act → Observe`).
- **5 Components:** Model (brain), Tools (hands), Memory (notebook), Control Loop (conductor), Guardrails (seatbelt).
- **4 Limitations:** Latency, cost compounding, non-determinism, error compounding.
- **Golden Rule:** Use the **least autonomous** architecture that reliably solves the problem.

---

## 9. Practice Exercises

1. **Classify the Architecture:** Decide whether each task should be a **Chatbot**, **Deterministic Workflow**, or **AI Agent**, and explain why:
   - Processing a Stripe webhook and updating an invoice status in PostgreSQL.
   - Answering *"What are our office hours?"* from a single FAQ page.
   - Investigating why a customer's API integration is failing by checking recent error logs, reading their plan tier, and testing a sandbox endpoint.
2. **Extend `/agent/decide`:** Add a `budget_tokens: int` field to `DecideRequest` and stop the loop early if simulated token usage exceeds the budget.
3. **Add a Router Branch:** Update `classify_route` so that `"refund"` requests route to `"workflow"` (for strict compliance) while `"investigate"` requests route to `"agent"`.

---

## 10. Mastery Checkpoint

Before moving to Chapter 2, make sure you can answer:
- [ ] What is the core difference between a deterministic workflow and an AI agent in terms of **control flow**?
- [ ] What are the four stages of the **autonomy spectrum**?
- [ ] Can you name all **five components** of an AI agent and what each one does?
- [ ] Why does **error compounding** happen in multi-step agents, and why are **code-level guardrails** mandatory?

---

> **Next:** [Chapter 2: Agent Execution Loop →](./ch02-agent-execution-loop.md)
