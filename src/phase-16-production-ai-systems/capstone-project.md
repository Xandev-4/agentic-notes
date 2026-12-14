# Phase 16 Final Capstone: Production AI Platform

> **Navigation:** [← Phase 16 Home](./README.md) | [Chapter 8: Advanced AI System Design →](./ch08-advanced-ai-system-design.md)

## Goal

Design and build an end-to-end, multi-tenant **Production AI Platform** using **FastAPI**, **PostgreSQL (`pgvector`)**, **Redis**, **Arq/Celery**, and **Docker** that integrates every layer from Phases 0–16:

1. **Auth & Multi-Tenant Workspaces:** User authentication (JWT [JSON Web Token] / API keys), workspace/project management, and strict tenant isolation across SQL, `pgvector`, Redis caches, and S3 object storage.
2. **Unified LLM Gateway & Streaming:** Provider abstraction / LLM gateway with model routing, fallback models, Server-Sent Events (SSE) token streaming, and tool calling.
3. **Document Ingestion & Hybrid RAG:** Async PDF/document ingestion workers, chunking, `pgvector` + BM25 (keyword-based text ranking) hybrid retrieval, reranking, and validated source citations.
4. **Agent Orchestration & Human Approval:** Background execution for long-running agent runs, persistent PostgreSQL state/checkpointing, and Human-in-the-Loop (HITL) approval gates before sensitive actions.
5. **Security, Guardrails & Governance:** Input/output guardrails, PII (Personally Identifiable Information) redaction, tool authorization, audit logs, and cascading right-to-be-forgotten (GDPR user deletion) across all data stores.
6. **Observability, Cost & Evaluation:** OpenTelemetry GenAI / Langfuse-style tracing, per-workspace token & USD cost tracking, automated CI golden-dataset evaluation + red-teaming (automated adversarial attacks to test safety/security), and online shadow/canary comparison (testing new models silently on live traffic or a small user percentage).
7. **Docker Deployment & Automated Tests:** Multi-container Docker Compose setup (FastAPI API, Arq worker, PostgreSQL/`pgvector`, Redis) with `pytest` CI regression tests.
