# Chapter 7: Conversation Management

> **Navigation:** [← Chapter 6: Streaming](./ch06-streaming.md) | [Phase 13 Home](./README.md) | [Chapter 8: Reliability and Cost →](./ch08-reliability-and-cost.md)

---

## 1. Introduction

LLMs are completely **stateless**: every time you call an API, the model has zero memory of what you asked five seconds ago. To build a multi-turn chat assistant, *your FastAPI backend* must store the conversation history, load it on each request, fit it inside the model's finite **context window**, and save the new turn.

If you naively append every message forever, your app will eventually crash with `context_length_exceeded`, blow up your token bill on 50-turn chats, or break when a naive slice orphans a `tool` result from its `tool_calls` message. In this chapter, you will design a production-grade conversation layer with SQLAlchemy 2.0, token-budgeted trimming, rolling summarization, and multi-tenant ownership checks.

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **Chapter 1 & 2:** Message roles (`system`, `user`, `assistant`, `tool`) and provider APIs.
- **Chapter 5: Function and Tool Calling:** `tool_calls` and `tool_call_id` pairing rules.
- **SQLAlchemy 2.0 Async:** `DeclarativeBase`, `Mapped`, `mapped_column`, `AsyncSession`, and `select()`.
- **FastAPI:** Path parameters, `Depends`, and `HTTPException`.

---

## 3. Simple Point-by-Point Explanations

### Conversation IDs (UUIDs/ULIDs & Multi-Tenant Ownership)
*Everyday Analogy:* A conversation ID is like a medical chart number at a clinic. Using `1, 2, 3` lets anyone guess another patient's chart (`GET /conversations/4`). Using a random **UUID** (*Universally Unique Identifier*)—or time-sortable **ULID** (*Universally Unique Lexicographically Sortable Identifier*) / UUIDv7—makes IDs unguessable, and checking `conversation.user_id == current_user.id` ensures nobody can access another tenant's history.

Always:
- Generate `conversation_id` on the server using UUID/ULID.
- Scope every query by **both** `conversation_id` and `user_id` (or `tenant_id`).

### Message History & `sequence_num`
Each message record needs more than just `role` and `content`:
- `role`: `"system"`, `"user"`, `"assistant"`, or `"tool"`.
- `content`: Text content (nullable when an assistant message only emits tool calls).
- `tool_calls`: JSON list of tool call objects (on `assistant` messages).
- `tool_call_id`: Matching ID (on `tool` messages).
- `sequence_num`: A strictly increasing integer (`1, 2, 3, ...`) per conversation.
- `created_at`: Timestamp for UI display.

Why `sequence_num`? When your backend saves a user message, a tool call, and a tool result within the same millisecond, `created_at` timestamps can tie. `ORDER BY sequence_num ASC` guarantees deterministic replay order.

### Context Windows & Token Budgeting
*Everyday Analogy:* Think of the context window as a fixed-size suitcase before a flight. Everything—your clothes (system prompt), toiletries (tool schemas), souvenirs (history), and space left for items you buy at your destination (`max_output_tokens`)—has to fit inside the same bag.

A model's **context window** (e.g., 128k tokens) is a shared bucket that must hold **everything** in a single request:
1. System prompt + tool definitions
2. Rolling summary of older turns (if any)
3. Recent verbatim messages
4. Current user message
5. **Reserved output budget** (`max_output_tokens`)

If you leave zero room for `max_output_tokens`, the API will either truncate the reply or reject the request. Always budget `available_history_tokens = context_limit - system_tokens - tool_tokens - user_tokens - max_output_tokens`.

### Conversation Storage: PostgreSQL + Optional Redis Hot Cache
- **PostgreSQL (Source of Truth):** Stores every `Conversation` and `Message` durably for UI history, auditing, billing, and search.
- **Redis (Optional Hot Cache):** Caches the most recent *N* messages (or pre-trimmed window) for active conversations with a short TTL (*Time-To-Live*, e.g., 15 minutes) to shave off DB reads on rapid back-and-forth chats. Always fall back to PostgreSQL on a cache miss.

### Message Truncation (Sliding Window / FIFO) — Without Breaking Tool Pairs!
*Everyday Analogy:* Imagine cleaning out a stack of question-and-answer index cards. If you throw away a question card (`assistant(tool_calls)`) but leave its answer card (`tool` result) on the desk, anyone reading the stack will have no idea what the answer refers to.

When history exceeds your token budget, the simplest strategy is **FIFO (*First-In, First-Out*) sliding-window truncation** (drop the oldest messages first), while:
1. **Pinning the system prompt** so instructions are never evicted.
2. **Keeping `assistant(tool_calls)` + `tool` result messages together as an atomic group.** If you drop the `assistant` message that requested `call_1` but keep the `tool` message answering `call_1`, OpenAI and Anthropic will return a `400 Bad Request`.

### Context Summarization (Rolling Summary for 50+ Turn Chats)
*Everyday Analogy:* Instead of carrying every single page of a 500-page notebook to a meeting, you write a 1-page executive summary of older chapters and only bring the last few pages verbatim.

Truncation alone causes "amnesia" after 20–30 turns. **Rolling summarization** solves this:
- Keep the most recent *K* turns verbatim (e.g., last 10–16 messages).
- Periodically summarize older turns into a compact `summary` paragraph stored on the `Conversation` row (along with `summary_upto_seq`).
- Inject that summary right after the system prompt (`"Summary of earlier conversation: ..."`).

### Token Budgeting (`tiktoken` / Provider Counting)
Never guess token counts by counting words alone in production. Use **`tiktoken`** (for OpenAI models) or the provider's token-counting endpoint (e.g., Anthropic `messages.count_tokens`) *before* sending the request so you trim deterministically and avoid unexpected `400` errors.

### Server-Managed vs. Client-Managed State (and `previous_response_id`)
| Approach | How It Works | Pros | Cons |
| :--- | :--- | :--- | :--- |
| **Client-Managed** | Browser sends full `messages[]` every request | Zero DB needed | Easy to tamper with system/assistant history; huge payloads; no multi-device sync |
| **Server-Managed (DB)** | Client sends only `conversation_id` + new `content` | Tamper-proof, auditable, provider-agnostic, multi-device | Requires PostgreSQL schema & trimming logic |
| **Provider-Managed (`previous_response_id`)** | Pass OpenAI's `previous_response_id` on next turn | Minimal boilerplate for single-provider flows | Vendor lock-in; you still need your own DB for UI history, search, and fallbacks |

---

## 4. How It Works Under the Hood

Here is how a production FastAPI backend assembles the prompt inside a strict token budget:

```mermaid
flowchart TD
    A["Load Conversation + Messages from PostgreSQL"] --> B["Pin System Prompt and Tool Schemas"]
    B --> C["Include Rolling Summary if summary_upto_seq > 0"]
    C --> D["Group remaining messages: keep tool_calls + tool results atomic"]
    D --> E["Reserve max_output_tokens + new user message"]
    E --> F{"Fits in context window?"}
    F -- Yes --> G["Send to LLM Provider"]
    F -- No --> H["Drop oldest atomic group FIFO"]
    H --> F
    G --> I["Save user + assistant messages with next sequence_num"]
    I --> J{"History > summarize threshold?"}
    J -- Yes --> K["Trigger background rolling summarization"]
    J -- No --> L["Done"]
```

And here is the relational database design for `Conversation` and `Message`:

```mermaid
erDiagram
    CONVERSATION {
        uuid id PK
        uuid user_id
        string title
        text summary
        int summary_upto_seq
        datetime updated_at
    }
    MESSAGE {
        uuid id PK
        uuid conversation_id FK
        int sequence_num
        string role
        text content
        json tool_calls
        string tool_call_id
        int token_count
        string status
        datetime created_at
    }
    CONVERSATION ||--o{ MESSAGE : contains
```

> **Deep Dive (Optional / Skim for Now):**
> **Concurrency & `sequence_num` Race Conditions:** What if a user double-clicks "Send" and two requests hit FastAPI for the same `conversation_id` simultaneously? If both read `MAX(sequence_num) = 4`, both will try to insert `sequence_num = 5`. A **unique constraint** on `(conversation_id, sequence_num)` prevents silent corruption—and locking the `Conversation` row with `SELECT ... FOR UPDATE` (or using a per-conversation Redis lock) serializes turns cleanly.

---

## 5. Step-by-Step Code Examples

### Example 1: Token-Budgeted History Trimmer (Preserving System Prompt & Tool Pairs)

This trimmer pins the system prompt, groups `assistant(tool_calls)` with their `tool` responses into atomic units, and trims oldest groups FIFO until the token budget is satisfied.

```python
from typing import Any


def estimate_tokens(message: dict[str, Any]) -> int:
    """Count tokens using tiktoken when available, with a safe fallback."""
    text = str(message.get("content") or "")
    if message.get("tool_calls"):
        text += str(message["tool_calls"])

    try:
        import tiktoken

        enc = tiktoken.get_encoding("cl100k_base")
        return len(enc.encode(text)) + 4  # +4 per-message framing overhead
    except ImportError:
        return max(1, len(text) // 4) + 4


def group_atomic_turns(messages: list[dict[str, Any]]) -> list[list[dict[str, Any]]]:
    """Group assistant(tool_calls) with their following tool result messages."""
    groups: list[list[dict[str, Any]]] = []
    i = 0
    while i < len(messages):
        msg = messages[i]
        if msg.get("role") == "assistant" and msg.get("tool_calls"):
            group = [msg]
            i += 1
            while i < len(messages) and messages[i].get("role") == "tool":
                group.append(messages[i])
                i += 1
            groups.append(group)
        else:
            groups.append([msg])
            i += 1
    return groups


def trim_messages_to_budget(
    messages: list[dict[str, Any]],
    max_context_tokens: int,
    reserved_output_tokens: int = 1024,
) -> list[dict[str, Any]]:
    """Pin system prompt(s) and trim oldest atomic groups to fit token budget."""
    budget = max_context_tokens - reserved_output_tokens
    if budget <= 0:
        raise ValueError("reserved_output_tokens exceeds max_context_tokens")

    pinned = [m for m in messages if m.get("role") == "system"]
    conversational = [m for m in messages if m.get("role") != "system"]

    pinned_tokens = sum(estimate_tokens(m) for m in pinned)
    remaining_budget = budget - pinned_tokens
    if remaining_budget <= 0:
        return pinned

    # Walk newest-to-oldest so we keep the most recent context
    groups = group_atomic_turns(conversational)
    kept_groups: list[list[dict[str, Any]]] = []
    used_tokens = 0

    for group in reversed(groups):
        group_tokens = sum(estimate_tokens(m) for m in group)
        if used_tokens + group_tokens <= remaining_budget:
            kept_groups.append(group)
            used_tokens += group_tokens
        else:
            break

    kept_groups.reverse()
    # Flatten list of message groups back into a single ordered list of messages
    flattened = [msg for group in kept_groups for msg in group]
    return pinned + flattened
```

### Example 2: SQLAlchemy 2.0 `Conversation` & `Message` Models

Notice the composite indexes on `(user_id, updated_at)` for fast sidebar listing and the unique index on `(conversation_id, sequence_num)` for deterministic ordering.

```python
import uuid
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import (
    JSON,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Base(DeclarativeBase):
    pass


class Conversation(Base):
    __tablename__ = "conversations"
    __table_args__ = (
        Index("ix_conversations_user_updated", "user_id", "updated_at"),
    )

    id: Mapped[str] = mapped_column(
        # Call uuid4() per new row instead of once at class definition time
        String(36), primary_key=True, default=lambda: str(uuid.uuid4())
    )
    user_id: Mapped[str] = mapped_column(String(64), nullable=False)
    title: Mapped[str] = mapped_column(String(200), default="New Chat")
    summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    summary_upto_seq: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )

    messages: Mapped[list["Message"]] = relationship(
        back_populates="conversation",
        order_by="Message.sequence_num",
        # Automatically delete child Message rows when a Conversation is deleted
        cascade="all, delete-orphan",
    )


class Message(Base):
    __tablename__ = "messages"
    __table_args__ = (
        UniqueConstraint(
            "conversation_id", "sequence_num", name="uq_conv_sequence"
        ),
        Index("ix_messages_conv_seq", "conversation_id", "sequence_num"),
    )

    id: Mapped[str] = mapped_column(
        # Call uuid4() per new row instead of once at class definition time
        String(36), primary_key=True, default=lambda: str(uuid.uuid4())
    )
    conversation_id: Mapped[str] = mapped_column(
        ForeignKey("conversations.id", ondelete="CASCADE"), nullable=False
    )
    sequence_num: Mapped[int] = mapped_column(Integer, nullable=False)
    role: Mapped[str] = mapped_column(String(20), nullable=False)
    content: Mapped[str | None] = mapped_column(Text, nullable=True)
    tool_calls: Mapped[list[dict[str, Any]] | None] = mapped_column(
        JSON, nullable=True
    )
    tool_call_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    token_count: Mapped[int] = mapped_column(Integer, default=0)
    status: Mapped[str] = mapped_column(String(20), default="completed")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow
    )

    conversation: Mapped[Conversation] = relationship(back_populates="messages")
```

### Example 3: FastAPI Conversation Turn Endpoint

This endpoint verifies multi-tenant ownership, loads messages after `summary_upto_seq`, injects any rolling summary, trims to the token budget, calls the LLM, and persists both turns atomically.

```python
from collections.abc import AsyncIterator
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

router = APIRouter(prefix="/conversations", tags=["conversations"])

SYSTEM_PROMPT = "You are a concise, helpful backend engineering assistant."


class TurnRequest(BaseModel):
    content: str = Field(min_length=1, max_length=16000)


class TurnResponse(BaseModel):
    conversation_id: str
    assistant_message: str
    sequence_num: int


# Placeholder dependencies for illustration ('pragma: no cover' skips coverage checks)
async def get_db() -> AsyncIterator[AsyncSession]:  # pragma: no cover
    # In production: async with async_session_factory() as session: yield session
    raise NotImplementedError
    yield  # Makes this an async generator for FastAPI Depends()


async def get_current_user_id() -> str:  # pragma: no cover
    return "user_123"


async def call_llm(messages: list[dict[str, Any]]) -> str:
    """Replace with real async provider call."""
    last_user = messages[-1]["content"]
    return f"Echoing with {len(messages)} messages in context: {last_user}"


@router.post("/{conversation_id}/messages", response_model=TurnResponse)
async def send_message(
    conversation_id: str,
    body: TurnRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
    user_id: Annotated[str, Depends(get_current_user_id)],
) -> TurnResponse:
    # 1. Enforce multi-tenant ownership
    stmt = select(Conversation).where(
        Conversation.id == conversation_id,
        Conversation.user_id == user_id,
    )
    # Return the single matching Conversation or None if not found
    conv = (await db.execute(stmt)).scalar_one_or_none()
    if conv is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found",
        )

    # 2. Load unsummarized messages in deterministic order
    msg_stmt = (
        select(Message)
        .where(
            Message.conversation_id == conv.id,
            Message.sequence_num > conv.summary_upto_seq,
        )
        .order_by(Message.sequence_num.asc())
    )
    rows = (await db.execute(msg_stmt)).scalars().all()

    # 3. Assemble prompt: pinned system + rolling summary + recent history + new user turn
    prompt_messages: list[dict[str, Any]] = [
        {"role": "system", "content": SYSTEM_PROMPT}
    ]
    if conv.summary:
        prompt_messages.append(
            {
                "role": "system",
                "content": f"Summary of earlier conversation:\n{conv.summary}",
            }
        )

    for row in rows:
        item: dict[str, Any] = {"role": row.role, "content": row.content}
        if row.tool_calls is not None:
            item["tool_calls"] = row.tool_calls
        if row.tool_call_id is not None:
            item["tool_call_id"] = row.tool_call_id
        prompt_messages.append(item)

    prompt_messages.append({"role": "user", "content": body.content})

    # 4. Trim to model context budget before calling the provider
    trimmed = trim_messages_to_budget(
        prompt_messages, max_context_tokens=16000, reserved_output_tokens=1024
    )

    # 5. Call LLM
    reply_text = await call_llm(trimmed)

    # 6. Lock parent Conversation row to serialize concurrent turns, then persist
    await db.execute(
        select(Conversation.id).where(Conversation.id == conv.id).with_for_update()
    )
    # Coalesce returns 0 instead of NULL when the conversation has no messages yet
    max_seq_stmt = select(func.coalesce(func.max(Message.sequence_num), 0)).where(
        Message.conversation_id == conv.id
    )
    next_seq = (await db.execute(max_seq_stmt)).scalar_one() + 1

    user_msg = Message(
        conversation_id=conv.id,
        sequence_num=next_seq,
        role="user",
        content=body.content,
        token_count=estimate_tokens({"role": "user", "content": body.content}),
    )
    assistant_msg = Message(
        conversation_id=conv.id,
        sequence_num=next_seq + 1,
        role="assistant",
        content=reply_text,
        token_count=estimate_tokens({"role": "assistant", "content": reply_text}),
    )
    db.add_all([user_msg, assistant_msg])
    await db.commit()

    return TurnResponse(
        conversation_id=conv.id,
        assistant_message=reply_text,
        sequence_num=assistant_msg.sequence_num,
    )
```

---

## 6. Common Beginner Mistakes

1. **Accepting full `messages[]` from the client:**
   A malicious user can edit the JSON payload in DevTools to inject fake `system` or `assistant` messages. Keep conversation history on the server.
2. **Slicing `messages[-10:]` blindly:**
   If `messages[-10]` happens to be a `role: "tool"` message, its parent `assistant(tool_calls)` message was cut off—causing an immediate `400 Bad Request` from OpenAI/Anthropic.
3. **Sorting only by `created_at`:**
   Two messages inserted in the same transaction can share the exact same timestamp, scrambling tool-call order. Always use `sequence_num`.
4. **Forgetting to reserve `max_output_tokens`:**
   Filling 100% of the context window with input leaves zero tokens for the model's reply.
5. **Missing ownership checks (`user_id == current_user.id`):**
   Looking up `Conversation` by `id` alone creates an IDOR (*Insecure Direct Object Reference*) vulnerability where any logged-in user can read anyone else's chats.

---

## 7. Real-World Usage in FastAPI Backends

In production FastAPI applications:
- **Background Summarization:** Never run the summarization LLM call synchronously inside the user's `POST /messages` request—it adds 1–3 seconds of latency. Trigger it in a background worker (Arq/Celery — *async/distributed background job queues*, covered in Chapter 9) whenever `max_seq - summary_upto_seq >= 20`.
- **Redis Hot Cache:** Store the last 20 serialized messages in Redis under `conv:{id}:recent` with a 15-minute TTL. On a cache hit, skip the PostgreSQL `SELECT` on `messages`, append the new turn, and write-through (*updating both the cache and database together*) to both PostgreSQL and Redis.
- **OpenAI `previous_response_id`:** Useful for rapid internal prototypes or stateless tool chains, but still mirror every turn into your own `Message` table if you need chat UI pagination, full-text search, or multi-provider fallback.

---

## 8. Quick Cheat Sheet

| Concept | Best Practice | Why |
| :--- | :--- | :--- |
| **IDs** | UUID / ULID + `user_id` check | Prevents enumeration & IDOR attacks |
| **Ordering** | `sequence_num` (`UNIQUE(conversation_id, sequence_num)`) | Deterministic order even on same-ms inserts |
| **Trimming** | Pin `system` + group `tool_calls` with `tool` results | Prevents orphaned tool messages (`400` errors) |
| **Budgeting** | `max_context - reserved_output - system - summary` | Guarantees room for model response |
| **50+ Turns** | Rolling `summary` + `summary_upto_seq` | Preserves long-term context at bounded cost |
| **Storage** | PostgreSQL source of truth (+ optional Redis cache) | Durable, auditable, fast |

---

## 9. Practice Exercises

1. **Tool-Pair Safety Test:** Write a unit test for `trim_messages_to_budget` with a 10-message conversation containing two `assistant(tool_calls)` + `tool` pairs. Set `max_context_tokens` tight enough to force trimming and assert that no `tool` message appears without its matching `assistant` `tool_calls` message.
2. **Rolling Summarizer:** Write an `async def summarize_old_turns(conv_id, keep_recent=10)` function that loads messages between `summary_upto_seq` and `max_seq - keep_recent`, asks a cheap/fast model to update `conv.summary`, and advances `conv.summary_upto_seq`.
3. **Redis Read-Through Cache:** Add a Redis helper around Step 2 of Example 3 that checks `redis.get(f"conv:{conversation_id}:msgs")` before querying PostgreSQL, and invalidates/updates the key after `db.commit()`.

---

## 10. Mastery Checkpoint

Before moving on to Chapter 8, make sure you can answer:
- [ ] Why is `sequence_num` more reliable than `created_at` for ordering LLM messages?
- [ ] Why must `assistant(tool_calls)` and `tool` messages be treated as an atomic group during FIFO truncation?
- [ ] How do you calculate the available token budget for conversation history?
- [ ] What are the security and operational trade-offs between client-managed history, DB-backed server history, and OpenAI's `previous_response_id`?
- [ ] How does rolling summarization keep 50+ turn conversations both coherent and affordable?
