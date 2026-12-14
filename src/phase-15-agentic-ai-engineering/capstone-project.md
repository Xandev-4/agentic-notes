# Phase 15 Capstone: Research and Execution Agent

> **Navigation:** [← Phase 15 Home](./README.md) | [Chapter 12: Agent Evaluation →](./ch12-agent-evaluation.md)

## Goal

Build a controlled **Research & Execution Agent** exposed via **FastAPI** and backed by **PostgreSQL** that satisfies every Phase 15 milestone:

1. **Complex Goal Intake & Decomposition:** Accept a multi-step user goal over FastAPI (`POST /agent/runs`) and decompose it into structured subtasks with dependencies.
2. **External Search & Controlled Tools:** Search external/knowledge sources and invoke Pydantic-validated tools (with timeouts, retries, idempotency keys—unique request tokens that prevent duplicate side effects on retry—and RBAC (role-based access control) permission boundaries).
3. **Persistent State & Checkpointing:** Persist graph/agent state per `thread_id` (unique conversation/run identifier) in PostgreSQL so runs survive server restarts and support inspection/resumption.
4. **Human-in-the-Loop (HITL) Approval:** Pause before any sensitive or mutating operation (`interrupt()`, LangGraph's pause-for-input primitive), surface the pending action to FastAPI, and resume only on explicit human approval (`POST /agent/runs/{thread_id}/resume`).
5. **Report Generation & Validation:** Synthesize findings into a structured Pydantic-validated report with source citations and budget/iteration guards.
6. **Failure Recovery & Evaluation:** Recover gracefully from tool errors/timeouts and verify trajectories, tool accuracy, and HITL gates with deterministic `pytest` golden tests.
