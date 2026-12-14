# Chapter 2: Agent Execution Loop

> **Navigation:** [← Chapter 1: Agent Fundamentals](./ch01-agent-fundamentals.md) | [Phase 15 Home](./README.md) | [Chapter 3: Tool Engineering →](./ch03-tool-engineering.md)

---

## 1. Introduction

In Chapter 1, you saw that an AI agent is an LLM placed inside a control loop. That loop is the **heartbeat** of every agentic system. Whether you use raw Python, LangGraph, or the OpenAI Agents SDK (Software Development Kit), the runtime behavior is always the same: take a user goal, assemble context, ask the model for a decision, execute an action, observe the result, feed it back, and repeat until a stopping condition fires.

Without a well-engineered execution loop, agents spiral out of control—retrying broken tools forever, burning token budgets, or crashing the entire FastAPI request on the first tool exception. In this chapter, you will master every stage of the execution loop, stopping conditions, `max_steps` caps, repeated-action loop detection, and structured `StepTrace` logging.

---

## 2. Prerequisites

Before starting this chapter, you should be comfortable with:
- **Chapter 1: Agent Fundamentals** (control flow, agent components, guardrails).
- **Python `async`/`await`**: `asyncio`, `dataclasses`, `hashlib`/`json`, and structured logging.
- **FastAPI & Pydantic**: `BaseModel`, `POST` endpoints, and dependency injection.

---

## 3. Simple Point-by-Point Explanations

### 1. The Nine Stages of the Execution Loop
- **Everyday Analogy:** Imagine troubleshooting a dark room with a flashlight. You have a **goal** (*find the circuit breaker*), you look around (**context**), decide where to walk (**decision generation & action selection**), take a step (**tool execution**), see what's in front of you (**observation**), update your mental map (**feedback**), and repeat (**iteration**) until you flip the switch (**completion**).
- **In Software Terms:** Every iteration of an agent loop moves through these stages:
  1. **User Goal:** The initial task or question from the caller (e.g., *"Check why invoice #882 failed and summarize the cause"*).
  2. **Context:** The working state sent to the LLM—system instructions, tool schemas, prior steps, and observations.
  3. **Decision Generation:** The LLM reasons over the context and produces either a tool request or a final answer.
  4. **Action Selection:** Your runtime parses the LLM's output and identifies the exact tool name and arguments (or final response).
  5. **Tool Execution:** Python runs the selected tool safely (with validation, timeouts, and permissions).
  6. **Observation:** The tool's return value—or a structured error message—is captured as a string/JSON payload.
  7. **Feedback:** The observation is appended to the agent's context so the model sees what happened on the next turn.
  8. **Iteration:** The step counter increments, loop/budget checks run, and control returns to **Context → Decision Generation**.
  9. **Completion:** A stopping condition triggers and the loop returns a structured response to FastAPI.

```mermaid
flowchart TD
    G["1. User Goal"] --> C["2. Assemble Context"]
    C --> D["3. Decision Generation (LLM)"]
    D -->|"Tool Call Selected"| E["4. Action Selection & Validation"]
    E --> T["5. Tool Execution"]
    T --> O["6. Capture Observation"]
    O --> F["7. Feedback to Context"]
    F -->|"step < max_steps"| C
    D -->|"Final Answer / finish Tool"| S["9. Completion"]
    F -->|"max_steps or Loop Detected"| GD["Graceful Degradation"]
    GD --> S
```

### 2. Stopping Conditions
A production loop needs **explicit, deterministic exit ramps**. Common stopping conditions include:
1. **Final Answer / No Tool Calls:** The LLM returns plain text (or a structured response) with zero tool calls.
2. **Explicit `finish` Tool:** The model calls a dedicated `finish(answer=..., citations=...)` tool, which forces a clean, typed exit schema.
3. **Budget or Confidence Reached:** Token usage, wall-clock timeout, or cost exceeds the request's budget, or the model reports high confidence.
4. **Hard Cap (`max_steps`):** A strict integer limit (e.g., `max_steps=8`) enforced by Python so the loop can *never* run infinitely.

### 3. Failure Handling & Loop Detection
Things go wrong in real backends: APIs time out, databases return empty rows, and LLMs get stuck.
- **Tool Error Observations:** Never let a tool exception crash the whole agent loop if the model can recover. Catch expected errors, format them as a clear observation (e.g., `{"error": "Order ID not found"}`), and feed them back so the LLM can try a different approach.
- **Repeated-Action Loop Detection:** Sometimes an LLM calls `search_docs(query="refund")` five times in a row with the exact same arguments. Hash `(tool_name, normalized_args)` on each step; if the same signature repeats $N$ times (e.g., 2 or 3), break the loop early.
- **Graceful Degradation:** When `max_steps`, a timeout, or a repeated-action loop triggers, return a helpful partial summary and `status="incomplete"` instead of a generic HTTP 500.

---

## 4. How It Works Under the Hood

At runtime, the execution loop maintains two parallel data structures:
1. **Conversation / Working Context (`messages` or `observations`):** What the LLM sees on each turn.
2. **Execution Trace (`list[StepTrace]`):** What *engineers* see—step number, latency in milliseconds, tool name, arguments hash, success/error status, and termination reason.

```mermaid
sequenceDiagram
    participant API as FastAPI Endpoint
    participant Loop as AgentLoop
    participant LLM as LLM Client
    participant Tool as Python Tool

    API->>Loop: run(goal, max_steps=5)
    loop step = 1 .. max_steps
        Loop->>LLM: decide(goal, context)
        LLM-->>Loop: tool_call("get_metrics", {"service": "auth"})
        Loop->>Loop: Check repeated-action detector
        Loop->>Tool: execute("get_metrics", {"service": "auth"})
        Tool-->>Loop: Observation (latency_ms=420, errors=12)
        Loop->>Loop: Append observation + StepTrace
    end
    Loop-->>API: AgentResult(status, answer, traces)
```

> **Deep Dive (Optional / Skim for Now):**
> Why use an explicit `finish` tool instead of relying solely on "no tool calls"? When an LLM is configured with `tool_choice="required"` or when you want the final answer to strictly match a Pydantic schema (e.g., `summary`, `confidence`, `sources`), making `finish` a tool forces the model to produce validated JSON on exit rather than free-form prose.

---

## 5. Step-by-Step Code Examples

### Example 1: Async `AgentLoop` with `max_steps`, Loop Detector, and `StepTrace`

This self-contained `async` implementation demonstrates every concept from the chapter: clean `StepTrace` logging, repeated-action detection via argument hashing, tool error observation recovery, and graceful degradation.

```python
import asyncio
import hashlib
import json
import time
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import Any, Literal


@dataclass
class StepTrace:
    step: int
    action: str
    args: dict[str, Any]
    status: Literal["ok", "tool_error", "loop_detected", "finished"]
    duration_ms: float
    observation_preview: str


@dataclass
class AgentResult:
    status: Literal["completed", "max_steps_reached", "loop_detected"]
    answer: str
    traces: list[StepTrace] = field(default_factory=list)


class AgentLoop:
    def __init__(
        self,
        llm_decide: Callable[[str, list[dict[str, Any]]], Awaitable[dict[str, Any]]],
        tools: dict[str, Callable[..., Awaitable[Any]]],
        max_steps: int = 6,
        max_repeats: int = 2,
    ) -> None:
        self.llm_decide = llm_decide
        self.tools = tools
        self.max_steps = max_steps
        self.max_repeats = max_repeats

    @staticmethod
    def _action_signature(tool_name: str, args: dict[str, Any]) -> str:
        # sort_keys=True ensures identical dicts hash identically regardless of key order
        payload = json.dumps({"tool": tool_name, "args": args}, sort_keys=True)
        return hashlib.sha256(payload.encode()).hexdigest()

    async def run(self, goal: str) -> AgentResult:
        context: list[dict[str, Any]] = []
        traces: list[StepTrace] = []
        seen_counts: dict[str, int] = {}

        for step in range(1, self.max_steps + 1):
            t0 = time.perf_counter()  # High-resolution monotonic timer for measuring step latency
            decision = await self.llm_decide(goal, context)

            # Stopping condition 1: explicit finish or no tool call
            if decision.get("type") == "finish":
                elapsed = (time.perf_counter() - t0) * 1000
                answer = str(decision.get("answer", ""))
                traces.append(
                    StepTrace(
                        step=step,
                        action="finish",
                        args={},
                        status="finished",
                        duration_ms=round(elapsed, 2),
                        observation_preview=answer[:120],
                    )
                )
                return AgentResult(status="completed", answer=answer, traces=traces)

            tool_name = str(decision["tool"])
            args = dict(decision.get("args", {}))

            # Repeated-action loop detection
            sig = self._action_signature(tool_name, args)
            seen_counts[sig] = seen_counts.get(sig, 0) + 1
            if seen_counts[sig] > self.max_repeats:
                elapsed = (time.perf_counter() - t0) * 1000
                traces.append(
                    StepTrace(
                        step=step,
                        action=tool_name,
                        args=args,
                        status="loop_detected",
                        duration_ms=round(elapsed, 2),
                        observation_preview="Repeated identical tool call blocked.",
                    )
                )
                return AgentResult(
                    status="loop_detected",
                    answer="Stopped early because the agent repeated the same action.",
                    traces=traces,
                )

            # Tool execution with error-to-observation conversion
            try:
                if tool_name not in self.tools:
                    raise KeyError(f"Unknown tool: {tool_name}")
                result = await self.tools[tool_name](**args)
                obs = {"tool": tool_name, "ok": True, "data": result}
                step_status: Literal["ok", "tool_error"] = "ok"
            except Exception as exc:
                obs = {"tool": tool_name, "ok": False, "error": str(exc)}
                step_status = "tool_error"

            elapsed = (time.perf_counter() - t0) * 1000
            context.append(obs)
            traces.append(
                StepTrace(
                    step=step,
                    action=tool_name,
                    args=args,
                    status=step_status,
                    duration_ms=round(elapsed, 2),
                    observation_preview=json.dumps(obs)[:120],
                )
            )

        # Stopping condition 2: max_steps hard cap + graceful degradation
        return AgentResult(
            status="max_steps_reached",
            answer="Reached maximum step limit before finishing. Partial observations recorded.",
            traces=traces,
        )


# --- Demo Runner ---
async def mock_llm(goal: str, context: list[dict[str, Any]]) -> dict[str, Any]:
    if not context:
        return {"type": "tool", "tool": "fetch_service_health", "args": {"service": "billing"}}
    if not context[-1]["ok"]:
        return {"type": "tool", "tool": "fetch_service_health", "args": {"service": "payments"}}
    return {"type": "finish", "answer": f"Health check result: {context[-1]['data']}"}


async def fetch_service_health(service: str) -> dict[str, Any]:
    if service == "billing":
        raise ValueError("Service 'billing' was renamed to 'payments'")
    return {"service": service, "status": "healthy", "p95_ms": 42}  # p95 = 95th-percentile latency


async def main() -> None:
    loop = AgentLoop(
        llm_decide=mock_llm,
        tools={"fetch_service_health": fetch_service_health},
        max_steps=5,
    )
    result = await loop.run("Check billing service health")
    print(result)


if __name__ == "__main__":
    asyncio.run(main())
```

### Example 2: FastAPI Runner Endpoint with `StepTrace` Response

```python
from typing import Any, Literal
from fastapi import FastAPI
from pydantic import BaseModel, Field

app = FastAPI(title="Phase 15 Ch2 - Agent Execution Loop")


class RunAgentRequest(BaseModel):
    goal: str = Field(..., min_length=3, max_length=500)
    max_steps: int = Field(default=5, ge=1, le=12)


class StepTraceOut(BaseModel):
    step: int
    action: str
    status: Literal["ok", "tool_error", "loop_detected", "finished"]
    duration_ms: float
    observation_preview: str


class RunAgentResponse(BaseModel):
    status: Literal["completed", "max_steps_reached", "loop_detected"]
    answer: str
    traces: list[StepTraceOut]


@app.post("/agent/run", response_model=RunAgentResponse)
async def run_agent_endpoint(req: RunAgentRequest) -> RunAgentResponse:
    async def demo_llm(goal: str, ctx: list[dict[str, Any]]) -> dict[str, Any]:
        if len(ctx) == 0:
            return {"type": "tool", "tool": "ping_db", "args": {}}
        return {"type": "finish", "answer": f"Goal '{goal}' completed. DB={ctx[-1]['data']}"}

    async def ping_db() -> dict[str, Any]:
        return {"postgres": "connected", "latency_ms": 3}

    loop = AgentLoop(llm_decide=demo_llm, tools={"ping_db": ping_db}, max_steps=req.max_steps)
    result = await loop.run(req.goal)
    return RunAgentResponse(
        status=result.status,
        answer=result.answer,
        traces=[
            StepTraceOut(
                step=t.step,
                action=t.action,
                status=t.status,
                duration_ms=t.duration_ms,
                observation_preview=t.observation_preview,
            )
            for t in result.traces
        ],
    )
```

---

## 6. Common Beginner Mistakes

1. **Letting tool exceptions crash the loop:** If a tool raises `ValueError` or `TimeoutError` and you don't catch it into an observation, the agent never gets a chance to self-correct or try another tool.
2. **No repeated-action detector:** Even with `max_steps=10`, letting an agent call the exact same broken tool 10 times wastes 9 extra LLM round-trips before stopping.
3. **Stuffing giant raw payloads into context:** Appending a 50 KB HTML page or 2,000 SQL rows into `context` on Step 2 blows up token limits and degrades reasoning on Step 3.
4. **Blocking the FastAPI event loop:** Calling synchronous `requests.get()` or `time.sleep()` inside an `async def` tool stalls the entire FastAPI worker. Always use `async` clients (`httpx.AsyncClient`, `asyncpg`) or `asyncio.to_thread(...)`.

---

## 7. Real-World Usage in FastAPI Backends

In production FastAPI services:
- **Request-Scoped Budgets:** Pass `max_steps`, `max_wall_seconds` (via `asyncio.timeout`), and `max_tokens` per request so a single slow user query cannot starve your worker pool.
- **Structured Logging:** Emit each `StepTrace` as a structured JSON log (with `request_id`, `user_id`, `step`, `tool`, `duration_ms`) so you can inspect agent trajectories in Datadog, Grafana, or PostgreSQL.
- **Background Execution for Long Loops:** If an agent routinely takes >15 seconds, accept the job via `POST /agent/jobs` (returning `202 Accepted` + `job_id`) and stream progress over SSE (Server-Sent Events) or poll `GET /agent/jobs/{job_id}`.

---

## 8. Quick Cheat Sheet

- **Loop Flow:** `Goal → Context → Decide → Act → Observe → Feedback → Repeat/Stop`.
- **Stopping Conditions:** Final answer / no tool calls, explicit `finish` tool, budget/confidence reached, `max_steps` cap.
- **Loop Detection:** Hash `(tool_name, sorted_args)` and abort if repeated more than `max_repeats`.
- **Error Handling:** Convert recoverable tool errors into structured observations (`{"ok": False, "error": "..."}`); degrade gracefully on cap/loop.
- **Observability:** Record `StepTrace` (step, action, status, `duration_ms`, preview) on every iteration.

---

## 9. Practice Exercises

1. **Add a Wall-Clock Timeout:** Wrap `AgentLoop.run()` with `asyncio.timeout(10.0)` (or `asyncio.wait_for`) and add a `"timeout"` status for graceful degradation.
2. **Force a Loop Detection:** Write a `mock_llm` that always returns `{"type": "tool", "tool": "search", "args": {"q": "status"}}` and verify `AgentLoop` stops with `status="loop_detected"` before hitting `max_steps=8`.
3. **Add Token Tracking:** Extend `StepTrace` with `tokens_used: int` and stop the loop if cumulative tokens exceed `max_tokens`.

---

## 10. Mastery Checkpoint

Before moving to Chapter 3, make sure you can answer:
- [ ] What are the **9 stages** of an agent execution loop?
- [ ] What are four distinct **stopping conditions** that terminate an agent loop?
- [ ] Why should recoverable tool errors become **observations** instead of unhandled exceptions?
- [ ] How does **repeated-action loop detection** work, and why is `max_steps` alone not enough?

---

> **Next:** [Chapter 3: Tool Engineering →](./ch03-tool-engineering.md)
