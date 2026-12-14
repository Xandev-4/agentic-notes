# Chapter 5: Agent State and Memory

> **Navigation:** [← Chapter 4: Agent Planning](./ch04-agent-planning.md) | [Phase 15 Home](./README.md) | [Chapter 6: Agent Orchestration →](./ch06-agent-orchestration.md)

---

## 1. Introduction

An LLM by itself is **stateless**: every API call starts with a blank slate unless you send the right context back in. If your FastAPI server restarts mid-run, or a user returns three days later asking *"Did you finish that refund check?"*, an agent without persistent state and memory has total amnesia.

In this chapter, you will learn how to model **agent state** cleanly in Pydantic, persist step-by-step **checkpoints** in PostgreSQL so runs survive crashes, and organize **short-term** and **long-term memory** (working, conversation, episodic, and semantic `pgvector` (PostgreSQL vector similarity extension) memory) with smart retrieval and rolling summarization.

---

## 2. Prerequisites

Before starting this chapter, you should be comfortable with:
- Pydantic `BaseModel` and `Field` validation.
- SQLAlchemy 2.0 async ORM (`AsyncSession`, `Mapped`, `mapped_column`).
- PostgreSQL basics and vector similarity concepts (`pgvector` from Phase 14).
- Agent planning and execution steps from [Chapter 4](./ch04-agent-planning.md).

---

## 3. Simple Point-by-Point Explanations

**Everyday Analogy:** Think of an agent's mind like a **doctor's office**:

1. **What Is Agent State?:** The complete snapshot of everything the current task needs right now—the patient's chart on the desk (current step, goal, intermediate tool results, and status). If you freeze the state and reload it later, the run can continue from that exact moment.
2. **Working Memory:** The **sticky notes** on the desk during one appointment—current step counter, scratchpad notes, and raw tool outputs for *this* run only. Once the run finishes, working memory can be discarded or archived.
3. **Conversation History:** The **transcript** of what you and the user said in the current chat thread (`user`, `assistant`, `tool` messages).
4. **Episodic Memory:** The **case log of past visits** (*"Last Tuesday we ran the billing tool for user 42, it timed out, and we retried via Stripe"*). It records past runs, events, and outcomes so the agent learns from experience.
5. **Semantic Memory:** The **reference facts and preferences** (*"User prefers concise bullet points"*, *"Company fiscal year starts in February"*), typically stored as embeddings in `pgvector` for meaning-based lookup.
6. **Long-Term Memory:** Any memory (episodic or semantic) that lives **across sessions** in a database rather than vanishing when a chat thread closes.
7. **State Persistence:** Saving agent state outside Python process RAM (e.g., in PostgreSQL or Redis) so multiple FastAPI workers can handle requests and server restarts don't wipe progress.
8. **Checkpointing:** Taking a **save-game snapshot** in PostgreSQL after *every* step. If step 4 crashes, you resume from step 3's checkpoint instead of re-running steps 1–3.
9. **Memory Retrieval (Relevance + Recency + Importance):** You don't dump 10,000 old notes into the prompt. You rank memories by combining **relevance** (cosine similarity, i.e., angle-based vector closeness from 0 to 1), **recency** (exponential time decay, where scores halve every *N* hours), and **importance** (explicit weight).
10. **Memory Summarization (Rolling Compaction):** When conversation history grows too long, older turns are compressed into a concise summary so the prompt stays within token limits without losing key facts.
11. **Memory Limitations:** Memories can become **stale** (*"User's old address"*), **contradict** newer facts, cause **context bloat** if unpruned, and raise **privacy/deletion** requirements (GDPR, the General Data Protection Regulation *"right to be forgotten"*).

---

## 4. How It Works Under the Hood

### Agent Memory Types Architecture

A production FastAPI agent separates **per-run state** from **cross-session memory**. At the start of a turn, the runtime loads the latest checkpoint (state + conversation history) and queries the long-term memory store (`pgvector`) for relevant episodic and semantic context.

```mermaid
flowchart TB
    User["User Request in FastAPI"] --> Runtime["Agent Runtime"]

    subgraph ShortTerm["Short-Term (Per Thread / Run)"]
        WM["Working Memory: Step Counter, Scratchpad, Tool Results"]
        CH["Conversation History: Current Thread Messages"]
    end

    subgraph LongTerm["Long-Term (Cross-Session in PostgreSQL)"]
        CP["Checkpoints Table: Step-by-Step State Snapshots"]
        EM["Episodic Memory: Past Runs and Outcomes"]
        SM["Semantic Memory: Facts and Preferences in pgvector"]
    end

    Runtime <--> WM
    Runtime <--> CH
    Runtime <-->|"Save after each step"| CP
    Runtime <-->|"Retrieve by Relevance + Recency + Importance"| EM
    Runtime <-->|"Vector Similarity Search"| SM
```

### Step-by-Step PostgreSQL Checkpointing

Every iteration of the agent loop is wrapped in a deterministic save boundary: load checkpoint → run one step → commit new checkpoint.

```mermaid
sequenceDiagram
    participant API as FastAPI Endpoint
    participant Agent as Agent Runner
    participant PG as PostgreSQL Checkpoints

    API->>PG: Load latest checkpoint for thread_id
    PG-->>API: AgentState (step=2, status="running")
    API->>Agent: Resume from step 2
    Agent->>Agent: Execute Step 3 (Tool + Observation)
    Agent->>PG: INSERT checkpoint (step=3, state_json, parent_id)
    PG-->>Agent: Committed
    Note over Agent,PG: If server crashes now, next request resumes at step 3
    Agent-->>API: Return updated state
```

> **Deep Dive (Optional / Skim for Now):**
> Storing checkpoints as **append-only rows** (`(thread_id, step_number, parent_checkpoint_id, state_json)`) instead of overwriting one row with `UPDATE` gives you **time-travel debugging** for free: you can inspect the exact state before a bad tool call or fork a run from step 2 without losing history.

---

## 5. Step-by-Step Code Examples

### Example 1: Pydantic `AgentState` and SQLAlchemy 2.0 `AgentCheckpoint` Model

```python
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Literal
from uuid import uuid4

from pydantic import BaseModel, Field
from sqlalchemy import DateTime, Integer, String, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class AgentState(BaseModel):
    """Serializable working memory + conversation snapshot for a single run."""

    thread_id: str
    run_id: str = Field(default_factory=lambda: str(uuid4()))
    step_count: int = 0
    status: Literal["running", "completed", "failed", "paused"] = "running"
    goal: str
    messages: list[dict[str, Any]] = Field(default_factory=list)
    scratchpad: dict[str, Any] = Field(default_factory=dict)
    tool_results: list[dict[str, Any]] = Field(default_factory=list)
    rolling_summary: str = ""


class Base(DeclarativeBase):
    pass


class AgentCheckpoint(Base):
    """PostgreSQL table storing immutable step-by-step state snapshots."""

    __tablename__ = "agent_checkpoints"
    __table_args__ = (
        # Prevents duplicate snapshots for the same thread, run, and step
        UniqueConstraint("thread_id", "run_id", "step_count", name="uq_thread_run_step"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    thread_id: Mapped[str] = mapped_column(String(128), index=True, nullable=False)
    run_id: Mapped[str] = mapped_column(String(36), index=True, nullable=False)
    step_count: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False)
    state_json: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),  # lambda evaluates fresh UTC time at insert time
        nullable=False,
    )


def compact_messages(
    messages: list[dict[str, Any]],
    max_recent: int = 6,
    existing_summary: str = "",
) -> tuple[str, list[dict[str, Any]]]:
    """Rolling compaction: keep the newest N messages and summarize older ones."""
    if len(messages) <= max_recent:
        return existing_summary, messages

    to_compact = messages[:-max_recent]
    kept = messages[-max_recent:]
    compacted_lines = [
        f"{m.get('role', 'unknown')}: {str(m.get('content', ''))[:120]}"
        for m in to_compact
    ]
    new_summary = (existing_summary + "\n" + "\n".join(compacted_lines)).strip()
    return new_summary, kept
```

### Example 2: Semantic & Episodic Memory Store with Relevance + Recency + Importance Scoring

In production, `similarity` comes from a `pgvector` cosine distance query (`1 - (embedding <=> query_embedding)`, where `<=>` is pgvector's cosine distance operator). Here is the exact scoring and retrieval logic you can test locally or plug directly on top of your SQLAlchemy query results.

```python
from __future__ import annotations

import math
from datetime import datetime, timedelta, timezone
from typing import Literal
from pydantic import BaseModel, Field


class MemoryRecord(BaseModel):
    memory_id: str
    user_id: str
    kind: Literal["episodic", "semantic"]
    content: str
    importance: float = Field(0.5, ge=0.0, le=1.0)
    created_at: datetime
    similarity: float = Field(0.0, ge=0.0, le=1.0)


def score_memory(
    record: MemoryRecord,
    now: datetime,
    w_relevance: float = 0.5,
    w_recency: float = 0.3,
    w_importance: float = 0.2,
    half_life_hours: float = 72.0,
) -> float:
    """Combine semantic relevance, exponential recency decay, and importance."""
    age_hours = max(0.0, (now - record.created_at).total_seconds() / 3600.0)
    recency = math.exp(-math.log(2) * (age_hours / half_life_hours))  # Half-life decay: halves every half_life_hours
    return (
        w_relevance * record.similarity
        + w_recency * recency
        + w_importance * record.importance
    )


def rank_memories(
    candidates: list[MemoryRecord],
    top_k: int = 5,
    now: datetime | None = None,
) -> list[tuple[MemoryRecord, float]]:
    current_time = now or datetime.now(timezone.utc)
    scored = [(m, score_memory(m, current_time)) for m in candidates]
    scored.sort(key=lambda item: item[1], reverse=True)
    return scored[:top_k]


if __name__ == "__main__":
    now = datetime.now(timezone.utc)
    records = [
        MemoryRecord(
            memory_id="m1",
            user_id="u1",
            kind="semantic",
            content="User prefers Python 3.12 and FastAPI.",
            importance=0.9,
            created_at=now - timedelta(days=10),
            similarity=0.88,
        ),
        MemoryRecord(
            memory_id="m2",
            user_id="u1",
            kind="episodic",
            content="Yesterday's Stripe webhook test failed with 401.",
            importance=0.8,
            created_at=now - timedelta(hours=3),
            similarity=0.82,
        ),
    ]
    for rec, score in rank_memories(records, top_k=2, now=now):
        print(f"{rec.memory_id} ({rec.kind}) -> score={score:.3f}: {rec.content}")
```

---

## 6. Common Beginner Mistakes

1. **Keeping agent state in a Python `dict` global variable:** Works on `localhost`, but breaks immediately with multiple Uvicorn workers or container restarts. Always persist state in PostgreSQL.
2. **Dumping the entire conversation history forever:** Leads to **context bloat**, rising costs, and degraded reasoning. Use rolling compaction (`compact_messages`) once a thread passes a message threshold.
3. **Never expiring or updating semantic memory:** If a user changes their email or preference, inserting a second fact without invalidating the old one creates contradictions. Store `updated_at` and `superseded_by` or upsert by `(user_id, fact_key)`.
4. **Forgetting user-scoped deletion:** Long-term memory must be partitioned by `user_id` / `tenant_id` so a `DELETE /users/{id}/memories` endpoint can cleanly purge all rows for privacy compliance.

---

## 7. Real-World Usage in FastAPI Backends

In FastAPI, inject an `AsyncSession` via `Depends(get_db)` to load the latest `AgentCheckpoint` before running a step, and save a new `AgentCheckpoint` after every step.

```python
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

router = APIRouter(prefix="/agents/state", tags=["state"])


async def get_db() -> AsyncSession:
    raise NotImplementedError("Wire to your async_sessionmaker")


@router.get("/{thread_id}/latest")
async def get_latest_checkpoint(
    thread_id: str, db: AsyncSession = Depends(get_db)
) -> dict[str, object]:
    stmt = (
        select(AgentCheckpoint)
        .where(AgentCheckpoint.thread_id == thread_id)
        .order_by(desc(AgentCheckpoint.step_count))
        .limit(1)
    )
    result = await db.execute(stmt)
    checkpoint = result.scalar_one_or_none()  # Returns the single row or None if not found
    if checkpoint is None:
        raise HTTPException(status_code=404, detail="No checkpoint found for thread.")
    return {
        "thread_id": checkpoint.thread_id,
        "run_id": checkpoint.run_id,
        "step_count": checkpoint.step_count,
        "status": checkpoint.status,
        "state": checkpoint.state_json,
    }
```

---

## 8. Quick Cheat Sheet

| Memory Type | Lifetime | Storage | Best Used For |
| :--- | :--- | :--- | :--- |
| **Working Memory** | Single run | `AgentState` (`JSONB`, PostgreSQL binary JSON) | Step count, scratchpad, tool outputs |
| **Conversation History** | Single thread | `AgentState.messages` | Immediate dialogue turns |
| **Episodic Memory** | Cross-session | PostgreSQL + `pgvector` | Past run outcomes, errors, lessons |
| **Semantic Memory** | Cross-session | PostgreSQL + `pgvector` | User preferences, domain facts |
| **Checkpoint** | Per step | `agent_checkpoints` table | Crash recovery & time-travel debugging |

---

## 9. Practice Exercises

1. **Time-Decay Experiment:** In `score_memory`, compare a 1-hour-old memory (`similarity=0.70`) against a 30-day-old memory (`similarity=0.90`). Adjust `half_life_hours` and observe how the winner changes.
2. **Rolling Compaction:** Feed 12 messages into `compact_messages(..., max_recent=4)` and verify that `kept` has length 4 while `new_summary` contains the older 8 turns.
3. **Delete Endpoint:** Write a FastAPI `DELETE /agents/memory/{user_id}` route specification that removes all episodic and semantic rows for that user and returns the deleted count.

---

## 10. Mastery Checkpoint

Before moving to Chapter 6, make sure you can answer:
- [ ] What is the difference between **episodic** memory and **semantic** memory?
- [ ] Why should checkpoints be saved **after every step** rather than only at the end of a run?
- [ ] How do **relevance, recency, and importance** work together to prevent context bloat?

---

> **Navigation:** [← Chapter 4: Agent Planning](./ch04-agent-planning.md) | [Phase 15 Home](./README.md) | [Chapter 6: Agent Orchestration →](./ch06-agent-orchestration.md)
