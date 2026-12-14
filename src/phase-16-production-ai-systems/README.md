# Phase 16: Production AI Systems and AI Backend Architecture

> **Navigation:** [← Curriculum Home](../README.md) | [Phase 15: Agentic AI Engineering](../phase-15-agentic-ai-engineering/README.md) | [Capstone Project →](./capstone-project.md)

**Curriculum Goal:** Combine **FastAPI** backend engineering, LLM application development, RAG, and agentic AI into secure, observable, continuously evaluated, scalable production AI platforms.

---

## Chapters

| # | Chapter | Focus |
| :---: | :--- | :--- |
| **1** | [Production AI Architecture](./ch01-production-ai-architecture.md) | AI backend layering, LLM gateways (LiteLLM proxy & custom FastAPI gateways), LLM/RAG/Agent service layers, DB/queue/storage, multi-tenancy (isolating data and budgets per customer) |
| **2** | [AI Workload Management](./ch02-ai-workload-management.md) | Long-running AI tasks, Arq/Celery workers, job persistence, cancellation, retries, checkpointing, resumption, scaling, Temporal awareness |
| **3** | [AI Observability](./ch03-ai-observability.md) | Request/model/tool/agent-trajectory tracing, prompt/response logging with PII (Personally Identifiable Information) redaction, token/cost/latency metrics, OpenTelemetry GenAI, Langfuse/LangSmith/Phoenix |
| **4** | [AI Evaluation Infrastructure](./ch04-ai-evaluation-infrastructure.md) | Unified model/prompt/RAG/agent evals, golden datasets, CI regression gates, human review, online shadow/canary evals, automated red-teaming |
| **5** | [Security and Governance](./ch05-security-and-governance.md) | API key protection, tenant isolation, input/output guardrails, prompt injection defense, tool auth, PII redaction, audit trails, ZDR (Zero Data Retention) & cascading deletion, sandboxing |
| **6** | [AI Performance Optimization](./ch06-ai-performance-optimization.md) | Token optimization, context compression, prompt/response/semantic caching (reusing answers for similar-meaning queries), model routing (small vs. large), batching, concurrency limits, streaming trade-offs |
| **7** | [Deployment and Scaling](./ch07-deployment-and-scaling.md) | Dockerized AI apps, FastAPI API & worker deployment, PostgreSQL/`pgvector`/Redis scaling, S3 object storage, AWS infra, CI/CD (Continuous Integration / Continuous Deployment), autoscaling, recovery |
| **8** | [Advanced AI System Design](./ch08-advanced-ai-system-design.md) | End-to-end architectures for ChatGPT-like apps, Document Intelligence, Support, Research Agents, Workflow Platforms, Multi-Tenant RAG, & trade-offs |

---

## Final Capstone

- [Phase 16 Final Capstone: Production AI Platform](./capstone-project.md)
