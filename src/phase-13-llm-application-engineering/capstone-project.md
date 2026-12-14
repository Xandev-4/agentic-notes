# Phase 13 Capstone: Production-Style FastAPI AI Assistant

> **Navigation:** [← Phase 13 Home](./README.md) | [Chapter 9: Backend Integration →](./ch09-backend-integration.md)

## Goal

Build a production-style AI Assistant service using **FastAPI** and **PostgreSQL** that ties together every skill from Phase 13:

1. **FastAPI + PostgreSQL Persistence:** Clean layered architecture (`routers` → `services` → `repositories` → `providers`) storing users, conversations, messages, and token/cost usage records in PostgreSQL (SQLAlchemy 2.0 async).
2. **Conversation History & Token Budgeting:** Manage `conversation_id`, trim/summarize older turns cleanly within the model's context window, and support server-managed state.
3. **Token Streaming over Server-Sent Events (SSE):** Expose an async `StreamingResponse` endpoint (`text/event-stream`) with client-disconnect detection and `asyncio.CancelledError` cleanup.
4. **Structured Responses Validated with Pydantic:** Support schema-constrained JSON extraction endpoints backed by Pydantic v2 models with retry/repair on invalid outputs.
5. **Tool Calling Loop:** Register Pydantic-typed tools, execute multi-turn and parallel tool calls safely with permission/read-only checks, and handle tool errors gracefully.
6. **Reliability, Rate Limiting & Cost Tracking:** Handle timeouts, exponential backoff on `429` (`retry-after`), semaphore concurrency limits, fallback models, per-user rate limiting, and per-request token/USD accounting.
7. **Automated Tests:** FastAPI `TestClient` / `httpx.AsyncClient` suite using fake/stubbed LLM providers and recorded fixture payloads—zero live API calls required in Continuous Integration (CI).
