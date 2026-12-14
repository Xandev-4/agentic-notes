# Phase 13: LLM Application Engineering

> **Navigation:** [← Curriculum Home](../README.md) | [Phase 12: AI Foundations](../phase-12-ai-foundations-llm-architecture/README.md) | [Capstone Project →](./capstone-project.md)

**Curriculum Goal:** Learn to integrate Large Language Models (LLMs) into production-grade **FastAPI** backends—covering provider SDKs, prompt engineering, Pydantic structured outputs, tool calling, Server-Sent Events (SSE) streaming, conversation state, reliability/cost controls, and clean testable architecture.

---

## Chapters

| # | Chapter | Focus |
| :---: | :--- | :--- |
| **1** | [LLM API Fundamentals](./ch01-llm-api-fundamentals.md) | Providers, HTTP endpoints, API keys, message roles, parameters, usage, rate limits, errors |
| **2** | [Provider Integration](./ch02-provider-integration.md) | OpenAI (Responses & Chat Completions), Anthropic, Gemini, `httpx`, LiteLLM, clean abstraction, Bedrock/Vertex/Azure |
| **3** | [Prompt Engineering](./ch03-prompt-engineering.md) | Instructions, context, roles, zero/few-shot, templates (Jinja2), versioning, prompt caching, injection, `promptfoo`/DSPy (*automated prompt optimization framework*) |
| **4** | [Structured Outputs](./ch04-structured-outputs.md) | JSON Schema, schema-constrained generation, Pydantic SDK `.parse()` & `instructor`, retry/repair, typed boundaries |
| **5** | [Function and Tool Calling](./ch05-function-and-tool-calling.md) | Tool schemas from Pydantic, tool selection, execution loop, multi-turn & parallel calls, permissions, side effects, security |
| **6** | [Streaming](./ch06-streaming.md) | SSE vs. WebSockets, async generators, FastAPI `StreamingResponse`, disconnect/cancel handling, tool-call deltas |
| **7** | [Conversation Management](./ch07-conversation-management.md) | Conversation IDs, history storage, context windows, summarization, truncation, token budgeting, PostgreSQL schema |
| **8** | [Reliability and Cost](./ch08-reliability-and-cost.md) | Retries, exponential backoff, timeouts, 429 & `retry-after`, semaphores, Redis & prompt caching, fallbacks, Batch APIs |
| **9** | [Backend Integration](./ch09-backend-integration.md) | FastAPI LLM service layer, Dependency Injection (DI), async & streaming endpoints, Arq (*async Redis background job queue*)/Celery workers, DB persistence, auth, usage tracking, testing |

---

## Capstone

- [Phase 13 Capstone: Production FastAPI AI Assistant](./capstone-project.md)
