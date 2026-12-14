# Chapter 12: Agent Evaluation

> **Navigation:** [← Chapter 11: Agent Security](./ch11-agent-security.md) | [Phase 15 Home](./README.md) | [Capstone Project →](./capstone-project.md)

---

## 1. Introduction

In traditional backend engineering, if an endpoint returns HTTP `200` and passes unit tests, you ship with confidence. With AI agents, **things are trickier**: an agent can return a polite, well-formatted final answer while silently calling the wrong tool, burning 14 steps instead of 3, or passing invalid arguments and hallucinating over the error.

You cannot improve—or safely deploy—what you do not measure. **Agent evaluation** is how you turn "vibes-based prompting" into repeatable engineering: measuring task success, tool selection and execution accuracy, multi-step **trajectories**, deterministic `pytest` regression gates, and **structured observability traces** in production.

In this chapter, you will learn the core agent evaluation metrics, how to grade agent trajectories, how to build deterministic and golden-case `pytest` suites, how to categorize agent failures, and how to instrument your FastAPI agent with OpenTelemetry-style trace spans.

---

## 2. Prerequisites

Before starting this chapter, you should be comfortable with:
- **Pytest & Async Testing** (Phase 11): Writing `pytest` unit tests, fixtures, and `monkeypatch`/mocks.
- **Agent Execution Loop** ([Chapter 2](./ch02-agent-execution-loop.md)): Understanding steps, tool calls, observations, and stopping conditions.
- **Agent Security** ([Chapter 11](./ch11-agent-security.md)): Guardrails, step limits, and audit logs.

---

## 3. Simple Point-by-Point Explanations

### 1. Beyond "Did It Sound Good?": Core Agent Metrics
- **Everyday Analogy:** Grading a student on a math exam isn't just checking whether the final number at the bottom is right—you also check whether they used the right formula, showed valid intermediate steps, and finished within the time limit.
- **In Software Terms:** Evaluate agents across four dimensions:
  1. **Task Success Rate:** End-to-end outcome pass rate—did the agent actually solve the user's goal (e.g., database state updated correctly, accurate final answer)?
  2. **Tool Selection Accuracy:** Did the agent pick the *right* tool(s) for the job?
  3. **Tool Execution Accuracy:** Did it pass valid schema-compliant arguments and handle tool errors gracefully instead of crashing or lying?
  4. **Efficiency:** Step count, token usage, latency, and USD cost per run.

### 2. Trajectory Evaluation
Because an agent takes multiple steps, we evaluate its **trajectory** (the ordered sequence of tool calls it made) against an expected reference trajectory:
- **Exact Match:** Actual tools `["get_order", "get_policy", "issue_refund"]` == Expected `["get_order", "get_policy", "issue_refund"]`. Strictest check.
- **In-Order Subset:** Every required milestone tool appears in the right order, even if the agent took an extra lookup step in between.
- **Unordered Set:** All required tools were called at least once, regardless of order (useful when fetching independent facts in parallel).
- **Step Efficiency:** `actual_steps <= max_expected_steps`.

### 3. Deterministic Tests vs. Golden Test Cases vs. Human Evaluation
A mature FastAPI agent repo uses a **testing pyramid**:
- **Deterministic Unit Tests:** Fast, zero-LLM-cost `pytest` tests for your tools, Pydantic schemas, routers, security guards, and state reducers. Run on every commit.
- **Golden Test Cases:** A curated dataset of 20–100 realistic scenarios (`input`, `mocked_tools`, `expected_trajectory`, `expected_outcome`). You run them against mocked tools (or a deterministic fake LLM / recorded responses in Continuous Integration [CI], plus live LLM evals nightly) to catch regressions before deploying.
- **Human Evaluation & Rubric Calibration:** Periodically have engineers review a sample of failed or borderline production traces using a clear rubric (1–5 correctness, safety, clarity) so automated graders stay aligned with human judgment.

### 4. Failure Analysis Taxonomy
When an evaluation fails, tag it with a consistent root-cause category so you know *what* to fix:

| Failure Type | Symptom | Typical Fix |
| :--- | :--- | :--- |
| **Planning Error** | Agent skips a prerequisite step or misunderstands the goal | Improve system prompt / add Plan-and-Execute |
| **Wrong Tool** | Agent picks `search_kb` instead of `get_order_status` | Clarify tool names & docstrings |
| **Bad Arguments** | Missing required field or wrong ID format | Tighten Pydantic schema + `Field(description=...)` |
| **Infinite Loop** | Repeats the same failing tool call | Add circuit breaker + clearer error message |
| **Hallucinated Answer** | Tool returned `"not found"`, agent invents an order status anyway | Add grounding instruction + output check |

### 5. Agent Observability (Structured Trace Spans)
When an agent fails in production, plain text logs aren't enough. You need a **hierarchical trace tree**:
- **Run Span** (total duration, `user_id`, `thread_id`, total tokens, total USD, final status)
  - **Step Span** (step index)
    - **LLM Span** (model name, prompt/completion tokens, latency, cost)
    - **Tool Span** (tool name, redacted args, `is_error`, latency)

Tools like **OpenTelemetry** (an open-source observability standard for distributed traces and metrics), **LangSmith**, and **Langfuse** all use this exact nested span model.

```mermaid
flowchart TD
    Run["Run Span: run_9a1 (1.82s, 3 steps, $0.004)"] --> S1["Step 1: Planning"]
    Run --> S2["Step 2: Tool Execution"]
    Run --> S3["Step 3: Final Synthesis"]

    S1 --> L1["LLM Span: gpt-4o-mini (420ms, 310 tok)"]
    S2 --> T1["Tool Span: get_order_status (85ms, ok)"]
    S3 --> L2["LLM Span: gpt-4o-mini (510ms, 280 tok)"]

    S3 --> Eval["Trajectory Eval: Exact Match = True, Step Budget = Pass"]
```

---

## 4. How It Works Under the Hood

An offline evaluation pipeline in `pytest` works like a flight simulator for your agent:

1. **Load Golden Cases:** Read a list of test cases (`user_prompt`, `mock_tool_outputs`, `expected_tools`, `must_contain`).
2. **Inject Deterministic Mocks:** Swap out real database/HTTP tool functions (or the LLM client) using dependency overrides or `FakeToolExecutor`.
3. **Run the Agent Loop & Capture Trace:** Execute the agent and collect a `RunTrace` containing all `ToolSpan`s and the final answer.
4. **Score Deterministically:** Run trajectory assertions (`exact_match`, `in_order_subset`, `step_budget`) and outcome assertions (`must_contain`, schema validity).
5. **Gate CI:** Fail the `pytest` build if pass rate drops below your threshold (e.g., 95%) or if any safety/security golden case fails.

---

## 5. Step-by-Step Code Examples

### Example 1: Trajectory Evaluator & OpenTelemetry-Style `RunTrace` Collector

```python
from dataclasses import dataclass, field
import time
from typing import Any


@dataclass
class Span:
    name: str
    kind: str  # "llm" or "tool"
    duration_ms: float
    attributes: dict[str, Any] = field(default_factory=dict)


@dataclass
class RunTrace:
    run_id: str
    spans: list[Span] = field(default_factory=list)
    total_tokens: int = 0
    total_cost_usd: float = 0.0

    def record_tool_span(self, tool_name: str, duration_ms: float, is_error: bool = False) -> None:
        self.spans.append(
            Span(
                name=tool_name,
                kind="tool",
                duration_ms=duration_ms,
                attributes={"is_error": is_error},
            )
        )

    def tool_trajectory(self) -> list[str]:
        return [s.name for s in self.spans if s.kind == "tool"]


@dataclass
class TrajectoryReport:
    exact_match: bool
    in_order_subset: bool
    unordered_set_match: bool
    step_count: int
    within_step_budget: bool


def evaluate_trajectory(
    actual: list[str],
    expected: list[str],
    max_steps: int,
) -> TrajectoryReport:
    """Compare an agent's actual tool-call sequence against an expected trajectory."""
    exact_match = actual == expected
    unordered_set_match = set(expected).issubset(set(actual))

    # Two-pointer check: advance idx only when `actual` matches the next expected tool
    idx = 0
    for tool in actual:
        if idx < len(expected) and tool == expected[idx]:
            idx += 1
    in_order_subset = idx == len(expected)

    return TrajectoryReport(
        exact_match=exact_match,
        in_order_subset=in_order_subset,
        unordered_set_match=unordered_set_match,
        step_count=len(actual),
        within_step_budget=len(actual) <= max_steps,
    )
```

### Example 2: Deterministic Golden-Case `pytest` Regression Suite

Here is how you test an agent's tool selection, trajectory, and grounded final output in `pytest` without making flaky or expensive live API calls in CI:

```python
# Assumes RunTrace and time are imported/defined from Example 1
import pytest


class FakeSupportAgent:
    """Deterministic stand-in simulating an agent loop for golden-case testing."""

    def __init__(self, tool_responses: dict[str, str]) -> None:
        self.tool_responses = tool_responses

    def run(self, user_prompt: str) -> tuple[str, RunTrace]:
        trace = RunTrace(run_id="test-run-1", total_tokens=420, total_cost_usd=0.002)
        if "refund" in user_prompt.lower():
            for tool in ("get_order_status", "get_refund_policy", "issue_refund"):
                t0 = time.perf_counter()
                _ = self.tool_responses[tool]
                trace.record_tool_span(tool, duration_ms=(time.perf_counter() - t0) * 1000)
            return "Refund issued for ORD-102 per delayed-order policy.", trace

        t0 = time.perf_counter()
        status = self.tool_responses["get_order_status"]
        trace.record_tool_span("get_order_status", duration_ms=(time.perf_counter() - t0) * 1000)
        return f"Order status: {status}", trace


GOLDEN_CASES = [
    {
        "id": "delayed_refund_flow",
        "prompt": "Order ORD-102 is delayed by 7 days, please issue a refund.",
        "expected_tools": ["get_order_status", "get_refund_policy", "issue_refund"],
        "max_steps": 4,
        "must_contain": "ORD-102",
    },
    {
        "id": "simple_status_check",
        "prompt": "Where is my order ORD-101?",
        "expected_tools": ["get_order_status"],
        "max_steps": 2,
        "must_contain": "shipped",
    },
]


# Run test_golden_agent_trajectories once per dict in GOLDEN_CASES
@pytest.mark.parametrize("case", GOLDEN_CASES, ids=[c["id"] for c in GOLDEN_CASES])
def test_golden_agent_trajectories(case: dict) -> None:
    agent = FakeSupportAgent(
        tool_responses={
            "get_order_status": "shipped",
            "get_refund_policy": "20% or full refund after 5 days",
            "issue_refund": "refund_tx_99",
        }
    )

    answer, trace = agent.run(case["prompt"])
    report = evaluate_trajectory(
        actual=trace.tool_trajectory(),
        expected=case["expected_tools"],
        max_steps=case["max_steps"],
    )

    assert report.in_order_subset, f"Missing expected tools: {trace.tool_trajectory()}"
    assert report.within_step_budget, f"Too many steps: {report.step_count}"
    assert case["must_contain"] in answer
```

> **Deep Dive (Optional / Skim for Now):** For open-ended text quality (e.g., tone, completeness) where simple substring checks aren't enough, teams add an **LLM-as-a-Judge** step in nightly evals—sending `(prompt, tool_outputs, final_answer)` to a strong judge model with a 1–5 rubric. Keep deterministic `pytest` checks for every PR, and run LLM-as-a-Judge nightly to avoid slow, flaky CI pipelines.

---

## 6. Common Beginner Mistakes

1. **Only Checking the Final Answer String:**
   - *Mistake:* Asserting `"refund" in answer` without checking if `issue_refund` was actually called. The LLM might have hallucinated the confirmation!
   - *Fix:* Always assert on both **trajectory** (`tool_trajectory()`) and **side-effect state**.
2. **Running Live LLM Calls in Every `pytest` PR Check:**
   - *Mistake:* Making 50 real OpenAI/Anthropic calls on every `git push`, causing slow, expensive, and non-deterministic CI failures.
   - *Fix:* Use mocked/recorded LLM responses for deterministic PR gates, and schedule live golden-case evals nightly or before releases.
3. **Ignoring Latency and Token Cost in Evals:**
   - *Mistake:* Celebrating 100% task success when a prompt tweak tripled average steps from 3 to 9.
   - *Fix:* Assert `within_step_budget` and track `total_tokens` / `total_cost_usd` in every `RunTrace`.
4. **No Failure Taxonomy:**
   - *Mistake:* Just logging `"Test 7 failed"` without tagging *why* (wrong tool vs. bad args vs. hallucination).
   - *Fix:* Categorize failures so you fix the root cause (schema vs. prompt vs. guardrail).

---

## 7. Real-World Usage in FastAPI Backends

In a production FastAPI agent service:
- **FastAPI Middleware / Dependency:** Creates a `RunTrace` (or OpenTelemetry root span) at the start of every `POST /agent/runs` request and exports spans asynchronously to Langfuse, LangSmith, or an OpenTelemetry collector.
- **CI/CD (`pytest`):** Runs unit tests for all tools, Pydantic schemas, and security guards plus deterministic golden-case trajectory tests on every pull request.
- **Feedback Loop:** Production traces where a user clicked "thumbs down" or hit a `SecurityViolationError` are anonymized, converted into new golden test cases, and added to the `pytest` regression suite.

---

## 8. Quick Cheat Sheet

| Concept | Key Detail |
| :--- | :--- |
| **4 Core Metrics** | Task success, tool selection accuracy, tool execution accuracy, step/cost efficiency |
| **Trajectory Modes** | Exact match, in-order subset, unordered set, step budget |
| **Testing Pyramid** | Deterministic unit tests → Golden-case CI suite → Human & nightly LLM evals |
| **Failure Taxonomy** | Planning error, wrong tool, bad args, infinite loop, hallucinated answer |
| **Observability** | Nested spans: `Run` → `Step` → `LLM` / `Tool` (latency, tokens, cost, errors) |

---

## 9. Practice Exercises

1. **Error-Handling Trajectory:** Add a third golden test case where `get_order_status` returns `"error: timeout"` and assert that the agent does **not** call `issue_refund` (testing hallucination/error-handling accuracy).
2. **Span Timing & Cost Summary:** Add a `summary()` method to `RunTrace` that returns total tool latency (`ms`), number of tool errors, and average duration per tool call.
3. **Export to JSON Lines (JSONL):** Write a small helper that serializes a `RunTrace` to a single JSON line so failed runs can be replayed or inspected offline.

---

## 10. Mastery Checkpoint

Congratulations on completing Phase 15! Before starting the [Phase 15 Capstone Project](./capstone-project.md), verify you can answer these without looking back:
- [ ] Why is checking only the final answer insufficient for evaluating an AI agent?
- [ ] When would you grade a trajectory using `in_order_subset` vs. `exact_match`?
- [ ] What is the difference between deterministic unit tests and golden test cases in an agent CI pipeline?
- [ ] What are the five common categories in an agent failure taxonomy?
- [ ] What hierarchy of spans does an agent observability trace record?

---

> **Next:** [Phase 15 Capstone Project →](./capstone-project.md)
