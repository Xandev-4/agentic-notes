# Chapter 4: Agent Planning

> **Navigation:** [← Chapter 3: Tool Engineering](./ch03-tool-engineering.md) | [Phase 15 Home](./README.md) | [Chapter 5: Agent State and Memory →](./ch05-agent-state-and-memory.md)

---

## 1. Introduction

In Chapters 1 through 3, you learned how an agent runs a decision-and-action loop and how to engineer safe, validated tools. Yet a single-step loop—"pick one tool, see the result, repeat"—often struggles when a user gives a multi-part goal such as: *"Audit our Q4 customer churn, compare it against support ticket volume, and email a three-bullet summary to the VP of Product."*

Without a **plan**, an agent can wander: it might email a half-finished draft before fetching the ticket data, call the same database query twice, or lose track of what remains to be done. **Agent planning** is how an agent breaks a high-level goal into ordered steps, tracks dependencies between them, critiques its own work, and corrects course when reality disagrees with its assumptions—while keeping critical state transitions under deterministic Python control.

---

## 2. Prerequisites

Before starting this chapter, you should be comfortable with:
- Basic Python `async`/`await`, type hints, and `pydantic` models (`BaseModel`, `Field`).
- The core agent execution loop (`Decision → Action → Observation`) from [Chapter 2](./ch02-agent-execution-loop.md).
- Validated tool schemas and registries from [Chapter 3](./ch03-tool-engineering.md).
- FastAPI request/response endpoints (`APIRouter`, `Depends`).

---

## 3. Simple Point-by-Point Explanations

**Everyday Analogy:** Think of planning like **cooking a multi-course dinner** rather than microwaving a single snack:

1. **Goal Decomposition:** Breaking one big request (*"Cook Thanksgiving dinner"*) into smaller, concrete sub-goals (*"Roast turkey"*, *"Make mashed potatoes"*, *"Prep gravy"*). Each sub-goal is small enough to verify on its own.
2. **Task Planning:** Turning those sub-goals into an ordered list or graph of concrete actions with specific tools and inputs (*"Step 1: query_churn_metrics; Step 2: query_support_tickets; Step 3: draft_summary"*).
3. **ReAct (Reason + Act Interleaved):** Like improvising in the kitchen—you taste the soup, decide it needs salt, add salt, taste again, and decide the next move. You never write down a 10-step recipe upfront; you alternate *Thought → Action → Observation* one step at a time.
4. **Plan-and-Execute:** Like writing a full recipe card before turning on the stove, then following it step by step. An upfront **Planner** produces a list or Directed Acyclic Graph (DAG) of steps, and an **Executor** runs each step in order.
5. **Task Dependencies (`depends_on`):** You cannot make gravy until the turkey drippings exist. In a task plan, step `C` declares `depends_on: ["A", "B"]`. A deterministic Python **topological scheduler** (an ordering where every dependency runs before the step that needs it) ensures `A` and `B` finish before `C` starts—even if `A` and `B` can run in parallel.
6. **Reflection:** Stepping back to taste the dish against a checklist (*"Is it seasoned? Is it warm? Did I answer all three questions?"*) before serving it to the guest. In code, a critic pass evaluates a draft output against an explicit rubric.
7. **Self-Correction:** When tasting reveals the sauce is too thin, you don't serve it anyway—you revise the plan (simmer longer or add cornstarch). In agents, self-correction means revising a search query, fixing invalid tool arguments, or re-planning remaining steps after a failed observation.
8. **Planning Limitations:** Long-horizon plans are **brittle** (if step 2 returns unexpected data, steps 3–10 may be obsolete), LLMs can **hallucinate steps** or invent non-existent tools, and **re-planning costs** extra tokens and latency on every revision.
9. **Deterministic Planning Boundaries:** Never let the LLM decide *whether* a database write is allowed, *how* dependency order is enforced, or *when* the budget is exhausted. Keep critical transitions, schema validation, DAG ordering, and safety gates in **Python code**, not LLM guesswork.

---

## 4. How It Works Under the Hood

### ReAct vs. Plan-and-Execute

In **ReAct**, a single prompt loop asks the model for a thought and a tool call on every turn. It adapts immediately to surprises, which makes it great for open-ended investigation, but it has no global view of remaining work and can drift off-course.

In **Plan-and-Execute**, two distinct phases separate *strategy* from *tactics*:
1. **Planner:** Takes the user's goal + available tool catalog and outputs a structured `TaskPlan` (validated by Pydantic) with explicit `step_id`, `tool_name`, `arguments`, and `depends_on` edges.
2. **Deterministic Scheduler (Python):** Validates that every `tool_name` exists, checks for dependency cycles, and runs ready steps in topological order.
3. **Optional Re-planner:** Only triggered if a step fails or returns an unexpected result that invalidates downstream steps.

```mermaid
flowchart LR
    subgraph ReAct["ReAct (Interleaved Loop)"]
        R_Goal["User Goal"] --> R_Thought["LLM: Thought + Next Action"]
        R_Thought --> R_Tool["Run Single Tool"]
        R_Tool --> R_Obs["Observation"]
        R_Obs -->|"Done?"| R_Check{"Goal Met?"}
        R_Check -->|"No"| R_Thought
        R_Check -->|"Yes"| R_Out["Final Answer"]
    end

    subgraph PE["Plan-and-Execute (Structured DAG)"]
        P_Goal["User Goal"] --> P_Plan["Planner LLM: Generate TaskPlan"]
        P_Plan --> P_Val["Python: Validate Schema and DAG"]
        P_Val --> P_Exec["Executor: Run Ready Steps"]
        P_Exec --> P_Done{"All Steps Complete?"}
        P_Done -->|"No"| P_Exec
        P_Done -->|"Yes"| P_Out["Synthesize Final Answer"]
    end
```

### Reflection and Self-Correction Loop

Once an executor produces a draft answer (or a step produces a malformed result), a **Reflection** step scores the output against a deterministic or LLM-graded rubric (e.g., *completeness, citation accuracy, tone*). If the score fails the threshold, **Self-Correction** feeds the critique back to revise the draft or adjust the plan—bounded by a strict `max_revisions` counter in Python so the agent cannot loop forever.

```mermaid
flowchart TD
    Draft["Generate Draft or Tool Call"] --> Rubric["Evaluate Against Rubric"]
    Rubric --> Pass{"Meets Quality Threshold?"}
    Pass -->|"Yes"| Return["Return Approved Output"]
    Pass -->|"No"| Budget{"Revisions Remaining?"}
    Budget -->|"Yes"| Revise["Self-Correct Using Critique"]
    Revise --> Draft
    Budget -->|"No"| Fallback["Escalate or Return Best Effort"]
```

> **Deep Dive (Optional / Skim for Now):**
> Why use a DAG (`depends_on`) instead of a flat Python list? A flat list forces sequential execution even when two steps are independent (e.g., fetching billing metrics and fetching support tickets). A DAG lets your Python scheduler detect all steps whose dependencies are satisfied (`in_degree == 0`, meaning zero remaining prerequisites) and run them concurrently with `asyncio.gather()`, cutting wall-clock latency while still guaranteeing strict ordering for dependent steps.

---

## 5. Step-by-Step Code Examples

### Example 1: Pydantic `TaskPlan` DAG and Topological Dependency Scheduler

This module defines a strict `TaskPlan` schema and a deterministic Python topological scheduler (`topological_layers`) that rejects unknown tools, detects cycles, and groups independent steps into parallelizable layers.

```python
from __future__ import annotations  # Enables modern type hint syntax evaluated lazily

from collections import defaultdict, deque
from typing import Any
from pydantic import BaseModel, Field, model_validator


class PlanStep(BaseModel):
    step_id: str = Field(..., pattern=r"^[a-zA-Z0-9_-]+$")
    description: str
    tool_name: str
    arguments: dict[str, Any] = Field(default_factory=dict)
    depends_on: list[str] = Field(default_factory=list)


class TaskPlan(BaseModel):
    goal: str
    steps: list[PlanStep] = Field(..., min_length=1, max_length=20)

    @model_validator(mode="after")  # Runs after all fields are parsed so we can cross-validate steps
    def validate_unique_ids_and_refs(self) -> "TaskPlan":
        ids = [s.step_id for s in self.steps]
        if len(ids) != len(set(ids)):
            raise ValueError("Duplicate step_id found in TaskPlan.")
        id_set = set(ids)
        for step in self.steps:
            missing = [dep for dep in step.depends_on if dep not in id_set]
            if missing:
                raise ValueError(
                    f"Step '{step.step_id}' depends on unknown steps: {missing}"
                )
            if step.step_id in step.depends_on:
                raise ValueError(f"Step '{step.step_id}' cannot depend on itself.")
        return self


def build_execution_layers(
    plan: TaskPlan, allowed_tools: set[str]
) -> list[list[PlanStep]]:
    """Validate tools and group steps into topological execution layers."""
    step_map = {s.step_id: s for s in plan.steps}
    in_degree: dict[str, int] = {s.step_id: 0 for s in plan.steps}
    dependents: dict[str, list[str]] = defaultdict(list)

    for step in plan.steps:
        if step.tool_name not in allowed_tools:
            raise ValueError(
                f"Hallucinated or unauthorized tool '{step.tool_name}' in step '{step.step_id}'."
            )
        for dep in step.depends_on:
            dependents[dep].append(step.step_id)
            in_degree[step.step_id] += 1

    # Kahn's algorithm: repeatedly peel off nodes with in_degree == 0
    queue = deque([sid for sid, deg in in_degree.items() if deg == 0])
    layers: list[list[PlanStep]] = []
    visited = 0

    while queue:
        layer_ids = list(queue)
        queue.clear()
        layers.append([step_map[sid] for sid in layer_ids])
        visited += len(layer_ids)

        for sid in layer_ids:
            for child in dependents[sid]:
                in_degree[child] -= 1
                if in_degree[child] == 0:
                    queue.append(child)

    if visited != len(plan.steps):
        raise ValueError("Cycle detected in TaskPlan dependencies.")
    return layers


if __name__ == "__main__":
    sample_plan = TaskPlan(
        goal="Prepare Q4 churn brief",
        steps=[
            PlanStep(
                step_id="fetch_churn",
                description="Query Q4 churn metrics",
                tool_name="query_metrics",
                arguments={"quarter": "Q4"},
            ),
            PlanStep(
                step_id="fetch_tickets",
                description="Query Q4 support ticket counts",
                tool_name="query_tickets",
                arguments={"quarter": "Q4"},
            ),
            PlanStep(
                step_id="draft_brief",
                description="Synthesize churn and ticket data",
                tool_name="summarize_report",
                arguments={"format": "3-bullets"},
                depends_on=["fetch_churn", "fetch_tickets"],
            ),
        ],
    )
    layers = build_execution_layers(
        sample_plan, allowed_tools={"query_metrics", "query_tickets", "summarize_report"}
    )
    for idx, layer in enumerate(layers, start=1):
        print(f"Layer {idx}: {[s.step_id for s in layer]}")
```

### Example 2: Plan-and-Execute with Reflection & Self-Correction Loop

Here we execute each topological layer with `asyncio.gather()`, pass results to a structured **Reflection** rubric, and allow bounded **Self-Correction** if the draft fails quality checks.

```python
from __future__ import annotations

import asyncio
from typing import Any, Callable, Awaitable
from pydantic import BaseModel, Field


class CritiqueResult(BaseModel):
    passed: bool
    score: int = Field(..., ge=1, le=5)
    feedback: str


class PlanExecutionResult(BaseModel):
    goal: str
    step_outputs: dict[str, Any]
    final_output: str
    revisions_used: int
    critique: CritiqueResult


async def run_plan_with_reflection(
    goal: str,
    layers: list[list[Any]],
    tool_registry: dict[str, Callable[..., Awaitable[Any]]],
    synthesize_fn: Callable[[str, dict[str, Any], str | None], Awaitable[str]],
    critique_fn: Callable[[str, str], Awaitable[CritiqueResult]],
    max_revisions: int = 2,
) -> PlanExecutionResult:
    """Deterministic Plan-and-Execute runner with bounded Reflection loop."""
    step_outputs: dict[str, Any] = {}

    for layer in layers:
        async def _run_step(step: Any) -> tuple[str, Any]:
            tool = tool_registry[step.tool_name]
            # Inject prior outputs deterministically if requested
            args = dict(step.arguments)
            if step.depends_on:
                args["dependency_results"] = {
                    dep: step_outputs[dep] for dep in step.depends_on
                }
            result = await tool(**args)
            return step.step_id, result

        # * unpacks the generator into positional awaitables to run concurrently
        results = await asyncio.gather(*(_run_step(s) for s in layer))
        for step_id, output in results:
            step_outputs[step_id] = output

    feedback: str | None = None
    final_output = ""
    critique = CritiqueResult(passed=False, score=1, feedback="Not evaluated")
    revisions_used = 0

    for attempt in range(max_revisions + 1):
        final_output = await synthesize_fn(goal, step_outputs, feedback)
        critique = await critique_fn(goal, final_output)
        if critique.passed:
            return PlanExecutionResult(
                goal=goal,
                step_outputs=step_outputs,
                final_output=final_output,
                revisions_used=revisions_used,
                critique=critique,
            )
        feedback = critique.feedback
        revisions_used += 1

    return PlanExecutionResult(
        goal=goal,
        step_outputs=step_outputs,
        final_output=final_output,
        revisions_used=revisions_used - 1,
        critique=critique,
    )
```

---

## 6. Common Beginner Mistakes

1. **Letting the LLM track `depends_on` in prose:** Asking the model *"remember to do step 1 before step 3"* in a system prompt fails under load. Always parse into a Pydantic DAG and enforce order in Python.
2. **Unbounded reflection loops:** Writing `while not critique.passed:` without a `max_revisions` cap can burn your token budget indefinitely if the critic and generator disagree.
3. **Re-planning on every minor tool output:** Calling the expensive Planner LLM after every step turns Plan-and-Execute into a slower, pricier ReAct loop. Only re-plan when a step fails or violates an explicit invariant.
4. **Trusting LLM-generated tool names:** Never run `getattr(tools, step.tool_name)` directly. Validate against an explicit `allowed_tools` allowlist before execution.

---

## 7. Real-World Usage in FastAPI Backends

In a FastAPI backend, expose a `/plans/execute` endpoint that separates **plan generation** (LLM), **plan validation** (Pydantic + topological sort), and **execution** (async tool calls + bounded reflection). If the LLM produces an invalid DAG or references an unauthorized tool, FastAPI immediately returns `422 Unprocessable Entity` before any side effect runs.

```python
# Uses TaskPlan and build_execution_layers defined in Example 1.
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

router = APIRouter(prefix="/agents/planning", tags=["planning"])


class PlanRequest(BaseModel):
    goal: str


@router.post("/validate")
async def validate_plan_endpoint(plan: TaskPlan) -> dict[str, object]:
    allowed_tools = {"query_metrics", "query_tickets", "summarize_report"}
    try:
        layers = build_execution_layers(plan, allowed_tools=allowed_tools)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    return {
        "goal": plan.goal,
        "layer_count": len(layers),
        "execution_order": [[s.step_id for s in layer] for layer in layers],
    }
```

---

## 8. Quick Cheat Sheet

| Pattern | When to Use | Strength | Weakness |
| :--- | :--- | :--- | :--- |
| **ReAct** | Exploratory tasks, unknown environment | Adapts every step | Can drift; no global overview |
| **Plan-and-Execute** | Multi-step workflows with clear structure | Parallelizable DAG; predictable | Brittle if early assumptions break |
| **Reflection** | High-stakes drafts, reports, code | Catches quality/rubric gaps | Adds latency + token cost |
| **Self-Correction** | Recovering from tool errors or bad queries | Fixes transient mistakes | Needs strict `max_revisions` cap |
| **Deterministic Boundary** | Auth, DAG order, budgets, DB writes | 100% reliable enforcement | Requires explicit Python code |

---

## 9. Practice Exercises

1. **Cycle Detection Test:** Create a `TaskPlan` where `step_a` depends on `step_b` and `step_b` depends on `step_a`. Call `build_execution_layers` and verify it raises a `ValueError` mentioning a cycle.
2. **Parallel Layer Benchmark:** Add two independent mock `async` tools that each `await asyncio.sleep(0.5)` and one dependent summary step. Verify that `run_plan_with_reflection` completes in ~0.5s rather than ~1.0s.
3. **Deterministic Rubric Check:** Implement a Python-only `critique_fn` that rejects any draft shorter than 50 characters or missing a required keyword (e.g., `"Q4"`), and verify `revisions_used` increments when the first draft fails.

---

## 10. Mastery Checkpoint

Before moving to Chapter 5, make sure you can answer:
- [ ] Why is a Pydantic `TaskPlan` with `depends_on` safer than asking an LLM to follow a numbered list?
- [ ] When should you pick **ReAct** over **Plan-and-Execute**?
- [ ] Which parts of planning belong in **Python code** (deterministic boundaries) rather than inside an LLM prompt?

---

> **Navigation:** [← Chapter 3: Tool Engineering](./ch03-tool-engineering.md) | [Phase 15 Home](./README.md) | [Chapter 5: Agent State and Memory →](./ch05-agent-state-and-memory.md)
