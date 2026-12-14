# Chapter 8: Advanced AI System Design

> **Navigation:** [← Chapter 7: Deployment and Scaling](./ch07-deployment-and-scaling.md) | [Phase 16 Home](./README.md) | [Final Capstone Project →](./capstone-project.md)

---

## 1. Introduction

In Chapters 1–7, you mastered the building blocks of production AI: gateways, Arq/Celery workers, OpenTelemetry observability, eval gates, multi-tenant security, semantic caching, and AWS deployment.

In real architecture reviews and senior backend interviews, you are rarely asked about one isolated piece. Instead, you are given an open-ended prompt: *"Design a multi-tenant RAG platform for 50,000 enterprise users"* or *"Design a long-running autonomous research agent."*

This chapter gives you a repeatable **8-Step AI System Design Framework** and applies it end-to-end across **7 real-world AI system case studies**—complete with back-of-the-envelope capacity math, FastAPI/PostgreSQL schemas, failure modes, security boundaries, and architectural trade-offs.

---

## 2. Prerequisites

Before starting this chapter, you should be comfortable with:
- FastAPI async endpoints, SSE streaming, and background workers (Arq/Celery).
- PostgreSQL + `pgvector` (HNSW, `tenant_id` filtering, `JSONB` checkpoints), Redis, and S3.
- LLM Gateways, RAG pipelines, and agentic tool-use patterns from Phases 13–16.

---

## 3. Simple Point-by-Point Explanations

### The 8-Step AI System Design Framework

Think of designing an AI system like designing an international airport: you never pick the runway concrete before knowing how many planes land per hour, what security checkpoints are required, and what happens if fog closes a runway.

1. **Step 1 — Gather Requirements:**
   - *Functional:* What does the user actually do? (chat, upload 500-page PDFs, trigger workflows, run code).
   - *Non-Functional:* **TTFT** (Time to First Token, e.g., `< 500 ms`), throughput (**QPS** [Queries Per Second]), accuracy/faithfulness **SLOs** (Service-Level Objectives—measurable reliability/quality targets), and compliance (SOC 2, ZDR, GDPR deletion).
2. **Step 2 — Estimate Workload (Back-of-the-Envelope):**
   - Calculate **average & peak QPS**, **daily token volume**, **`pgvector` HNSW RAM**, **S3 storage**, and **monthly LLM spend** before picking databases or model tiers.
3. **Step 3 — Design APIs & Database Schemas:**
   - Define FastAPI REST + SSE endpoints (`POST /v1/chats/{id}/messages`, `GET /v1/jobs/{id}/events`) and PostgreSQL/`pgvector` tables (`tenants`, `conversations`, `messages`, `document_chunks`, `agent_checkpoints`).
4. **Step 4 — Identify Components & Data Flows:**
   - Separate the **synchronous edge** (FastAPI + SSE + LLM Gateway) from the **asynchronous plane** (Redis + Arq workers + S3).
5. **Step 5 — Identify Bottlenecks:**
   - Spot where systems choke under load: **LLM provider RPM/TPM rate limits**, **PostgreSQL connection exhaustion**, **embedding throughput**, and **HNSW index spilling out of RAM**.
6. **Step 6 — Discuss Failures & Recovery:**
   - Plan for **LLM provider outages** (circuit-breaker fallback), **worker crashes mid-agent** (checkpoint resumption), **stale vector indexes** (async re-indexing), and **partial SSE streams** (persisting partial tokens + client reconnect).
7. **Step 7 — Address Security & Governance:**
   - Enforce **tenant isolation** (`tenant_id` everywhere), **input/output guardrails**, **RBAC on agent tools**, **Human-in-the-Loop (HITL)** for destructive actions, and **Docker/Firecracker sandboxing** for code execution.
8. **Step 8 — Explain Scalability & Trade-offs:**
   - Articulate *why* you chose A over B: **latency vs. cost vs. accuracy** (model routing, semantic caching), **`pgvector` vs. Qdrant**, and **synchronous HTTP vs. queue-based workers**.

---

## 4. How It Works Under the Hood

### 4.1 The 8-Step AI System Design Loop

```mermaid
flowchart LR
    S1["1. Requirements (TTFT, SLOs)"] --> S2["2. Workload Math (QPS, RAM, Cost)"]
    S2 --> S3["3. APIs & Schemas (FastAPI, Postgres)"]
    S3 --> S4["4. Components & Data Flow"]
    S4 --> S5["5. Bottlenecks (TPM, HNSW RAM)"]
    S5 --> S6["6. Failures (Outages, Crashes)"]
    S6 --> S7["7. Security (Isolation, HITL)"]
    S7 --> S8["8. Trade-offs (Cost vs Latency)"]
```

### 4.2 High-Level Blueprint: ChatGPT-Like Application

```mermaid
flowchart TB
    User["Client (Web / Mobile)"] -->|POST /messages + SSE| Edge["FastAPI Edge (Auth, Rate Limit, Guardrails)"]
    Edge -->|Cache Check| Redis["Redis (Semantic Cache + PubSub)"]
    Edge -->|Route & Stream| GW["LLM Gateway (Circuit Breaker + Token Ledger)"]
    GW -->|Stream Tokens| LLM["Primary / Fallback LLM"]
    Edge -->|Persist Turns| PG["PostgreSQL (conversations, messages)"]
    Edge -->|Async Title / Memory| Worker["Arq Worker (Summarization & Memory)"]
```

### 4.3 High-Level Blueprint: Multi-Tenant RAG Service

```mermaid
flowchart TB
    Client["Tenant App"] -->|Presigned Upload| S3["S3 (tenants/t_id/docs)"]
    Client -->|POST /ingest| API["FastAPI API"]
    API -->|Enqueue| RedisQ["Redis Queue"]
    RedisQ --> Worker["Arq Ingestion Worker (Parse, Chunk, Embed)"]
    Worker -->|Upsert Vectors| PGV["PostgreSQL + pgvector (tenant_id indexed)"]
    Client -->|POST /query| API
    API -->|Hybrid Search + Rerank| PGV
    API -->|Grounded Prompt + Citations| GW["LLM Gateway"]
```

### 4.4 High-Level Blueprint: Long-Running Agent Execution Platform

```mermaid
flowchart TB
    User["User / Trigger"] -->|POST /agent-runs| API["FastAPI API"]
    API -->|Enqueue Run| RedisQ["Redis Queue"]
    RedisQ --> AgentW["Arq Agent Worker (Checkpoint Loop)"]
    AgentW -->|Save Step State| PG["PostgreSQL (agent_checkpoints JSONB)"]
    AgentW -->|Publish Events| RedisPS["Redis Pub/Sub"]
    RedisPS -->|SSE /jobs/id/events| API
    AgentW -->|Untrusted Code| Sandbox["Ephemeral Container Sandbox"]
    AgentW -->|Destructive Tool| HITL["Approval Gate (Pause & Resume)"]
```

### 4.5 The 7 End-to-End AI System Design Case Studies

Below, we apply all **8 Steps** systematically to each of the 7 production AI architectures.

#### Case Study 1: Designing a ChatGPT-Like Application
- **1. Requirements:** Multi-turn streaming chat, conversation history, file/image attachments, `< 500 ms` TTFT, 99.9% availability, SOC 2 / ZDR compliance.
- **2. Workload:** 100k **DAU** (Daily Active Users) × 20 msgs/day = 2M req/day (~23 avg QPS, ~70 peak QPS, ~350 concurrent SSE streams).
- **3. APIs & Schema:** `POST /v1/conversations/{id}/messages` (SSE stream), `GET /v1/conversations` (paginated). Tables: `tenants`, `users`, `conversations`, `messages (role, content, token_count, model)`.
- **4. Components & Flow:** FastAPI Edge → Redis Sliding-Window Rate Limiter → Context Window Trimmer (last N turns + summary) → LLM Gateway (SSE stream) → Async Arq task for conversation title generation & long-term memory extraction.
- **5. Bottlenecks:** Long-lived SSE connections exhausting Uvicorn workers; prompt token growth in 50-turn threads; LLM `429` TPM limits.
- **6. Failures:** Client disconnects mid-stream (persist partial assistant message with `status="partial"`), provider `503` (gateway fails over to secondary model).
- **7. Security:** Per-user/tenant JWT auth, input prompt-injection classifier, output PII redaction, ZDR provider headers.
- **8. Trade-offs:** Sliding-window + async summarization vs. stuffing full history (cuts input token cost by 60–80% with negligible quality loss).

#### Case Study 2: Designing a Document Intelligence Platform
- **1. Requirements:** Ingest 100–1,000 page PDFs, scanned images, and spreadsheets; extract structured JSON schemas + tables with bounding-box citations; batch SLAs under 5 minutes.
- **2. Workload:** 50,000 documents/day (~250 pages avg = 12.5M pages/day); ~5 TB/month S3 storage; heavy OCR/**VLM** (Vision-Language Model, which reads page images directly) burst.
- **3. APIs & Schema:** `POST /v1/documents/presign` (S3 upload URL), `POST /v1/documents/{id}/extract`, `GET /v1/jobs/{id}`. Tables: `documents`, `extraction_jobs`, `extracted_records (JSONB, confidence_score)`.
- **4. Components & Flow:** Direct S3 upload → FastAPI enqueues job → Heavy ML Worker (separate Docker image with `pymupdf`/OCR/layout model) → Page-level parallel LLM/VLM extraction → Schema validation (Pydantic) → Webhook callback.
- **5. Bottlenecks:** CPU/GPU saturation during PDF rendering/OCR; hitting LLM rate limits on 1,000-page fan-outs.
- **6. Failures:** Worker **OOM** (Out-Of-Memory crash) on malformed 500 MB PDF (enforce file-size/page caps + isolated worker pools + DLQ); partial extraction (checkpoint per 10 pages).
- **7. Security:** Presigned URLs with 5-minute TTL, malware scanning on S3 upload, strict `tenant_id` S3 prefixes + KMS encryption.
- **8. Trade-offs:** Dedicated OCR/layout parser + cheap LLM vs. sending every page as a high-res image to a frontier VLM (hybrid approach reduces cost by ~5x).

#### Case Study 3: Designing an AI Customer Support System
- **1. Requirements:** Instant **deflection** (resolving user issues automatically without creating a human agent ticket) on common tickets, accurate order/account lookups, seamless escalation to human agents with full summary, `< 1.5s` response, zero hallucinated refund promises.
- **2. Workload:** 500k tickets/month (~0.2 avg QPS, ~2 peak QPS), 1M knowledge-base chunks.
- **3. APIs & Schema:** `POST /v1/support/sessions/{id}/reply`, `POST /v1/support/sessions/{id}/escalate`. Tables: `support_sessions`, `kb_articles`, `tool_audit_logs`.
- **4. Components & Flow:** FastAPI → Intent Classifier (small fast model) → Semantic Cache (FAQ hits) → Hybrid RAG (KB articles) + Read-only Order API tools → Confidence Check → Escalation to Zendesk/Intercom queue if confidence `< 0.75`.
- **5. Bottlenecks:** Downstream **CRM** (Customer Relationship Management, e.g., Salesforce/Zendesk)/Order microservice latency blocking the agent loop; stale KB embeddings after policy updates.
- **6. Failures:** CRM API timeout (graceful fallback message + auto-escalate to human); hallucinated policy (output guardrail verifying citations against retrieved KB).
- **7. Security:** Strict RBAC on support tools (read-only by default; refunds > \$50 require HITL approval), PII masking in logs.
- **8. Trade-offs:** Semantic caching + small router model handles ~40% of FAQ traffic at `< 100 ms` and near-zero token cost, reserving frontier models for complex multi-step issues.

#### Case Study 4: Designing a Long-Running Research Agent
- **1. Requirements:** Deep multi-source research taking 5–30 minutes (web/doc search, synthesis, report generation), live progress streaming, pause/resume/cancel, deterministic citations.
- **2. Workload:** 2,000 research runs/day, 30–60 LLM/tool steps per run (~150k tokens/run = 300M tokens/day).
- **3. APIs & Schema:** `POST /v1/research/runs` (`202 Accepted`), `GET /v1/research/runs/{id}/events` (SSE via Redis Pub/Sub), `POST /v1/research/runs/{id}/cancel`. Tables: `research_runs`, `agent_checkpoints (JSONB)`, `citations`.
- **4. Components & Flow:** FastAPI enqueues run → Arq Worker executes plan-execute-reflect loop → Checkpoints every step to Postgres → Publishes progress events to Redis Pub/Sub → FastAPI streams events to browser.
- **5. Bottlenecks:** Context window explosion after 30 web searches; worker concurrency tied up by slow external web fetches.
- **6. Failures:** Worker killed by `SIGTERM` (new worker resumes from last Postgres `agent_checkpoints` row); infinite search loop (hard `max_steps` + token budget cap).
- **7. Security:** **SSRF** (Server-Side Request Forgery—tricking the backend into fetching internal network URLs) protection on web-fetch tools (block internal VPC/metadata IPs `169.254.169.254`), prompt-injection sanitization on scraped web pages.
- **8. Trade-offs:** Queue-backed Arq workers with `JSONB` checkpoints vs. keeping the agent in an HTTP request (HTTP timeouts make > 60s runs impossible in production).

#### Case Study 5: Designing an AI Workflow Automation Platform
- **1. Requirements:** Visual/**DAG** (Directed Acyclic Graph—a step-by-step workflow with no circular loops) workflows (trigger → classify → extract → branch → call webhook/Slack/DB), thousands of tenant-defined workflows, deterministic retries per node.
- **2. Workload:** 5M node executions/day (~58 avg node QPS, ~250 peak QPS).
- **3. APIs & Schema:** `POST /v1/workflows/{id}/trigger`, `GET /v1/executions/{id}`. Tables: `workflows (dag_json)`, `workflow_executions`, `node_executions (status, idempotency_key, output_json)`.
- **4. Components & Flow:** Webhook/Cron Trigger → FastAPI → DAG Orchestrator (Arq or Temporal) → Per-node execution with idempotency keys → Structured LLM output (`response_format`) → Downstream connectors.
- **5. Bottlenecks:** Fan-out bursts (one CSV upload triggering 10,000 workflow runs) starving other tenants.
- **6. Failures:** Downstream Slack/CRM rate limits (per-node exponential backoff + DLQ); duplicate webhook delivery (deduplicate via `idempotency_key`).
- **7. Security:** Encrypted per-tenant OAuth tokens in AWS Secrets Manager/KMS, per-tenant Redis fair-queuing so one tenant cannot starve others.
- **8. Trade-offs:** Redis + Arq with Postgres state vs. Temporal: start with Arq for simple linear/fan-out flows; adopt Temporal when workflows need multi-day timers, complex signals, and **saga compensations** (automatic undo/rollback steps when a later workflow step fails).

#### Case Study 6: Designing a Multi-Tenant RAG Service
- **1. Requirements:** Isolated knowledge bases for 1,000+ B2B tenants, hybrid search (vector + **BM25** [Best Matching 25, classic keyword-frequency ranking]), `< 800 ms` retrieval + TTFT, instant document deletion (GDPR).
- **2. Workload:** 20M total chunks across tenants (~200 GiB `pgvector` HNSW in `float32`, or ~100 GiB in `halfvec`), 100 peak query QPS.
- **3. APIs & Schema:** `POST /v1/tenants/{id}/documents`, `POST /v1/tenants/{id}/query`. Tables: `document_chunks (id, tenant_id, doc_id, content, tsvector, embedding halfvec(1536))`.
- **4. Components & Flow:** Tenant Middleware extracts `tenant_id` → Hybrid Search (`pgvector` cosine + Postgres **`tsvector`** [full-text search token vector] **RRF** [Reciprocal Rank Fusion—combining keyword and vector rankings into one list]) filtered by `tenant_id` → Cross-Encoder Reranker → LLM Gateway with grounded citations.
- **5. Bottlenecks:** HNSW index exceeding single-node Postgres RAM; noisy-neighbor ingestion jobs slowing query latency.
- **6. Failures:** Stale index during re-embedding (blue-green `index_version` column); cross-tenant leak risk (enforce PostgreSQL Row-Level Security + `WHERE tenant_id = :tid`).
- **7. Security:** RLS policies in Postgres, tenant-prefixed Redis keys (`t:{tid}:...`), cascading `DELETE` across Postgres + S3 on tenant offboarding.
- **8. Trade-offs:** `pgvector` (`halfvec`) vs. Qdrant: `pgvector` wins up to ~20–50M vectors for ACID joins and zero-sync permissions; migrate to Qdrant when you need horizontal sharding across 100M+ vectors.

#### Case Study 7: Designing an Agent Execution Platform
- **1. Requirements:** Multi-agent platform where agents write/run Python/Bash code, call external APIs, and pause for human approval on sensitive actions.
- **2. Workload:** 10,000 active sandboxes/day, bursty CPU/memory during code execution.
- **3. APIs & Schema:** `POST /v1/sessions`, `POST /v1/sessions/{id}/approve`, `WS/SSE /v1/sessions/{id}/stream`. Tables: `agent_sessions`, `sandbox_leases`, `approval_requests`.
- **4. Components & Flow:** FastAPI Control Plane → Agent Runtime Worker → Sandbox Manager (ephemeral Docker / Firecracker microVMs / gVisor) → Tool Proxy (injects credentials *outside* the sandbox).
- **5. Bottlenecks:** Cold-start time of spinning up a fresh container per tool call (2–5 seconds).
- **6. Failures:** Agent writes an infinite `while True` loop or fork bomb (enforce strict cgroups CPU/RAM limits + 30s execution timeout).
- **7. Security:** **Zero secrets inside the sandbox**—the agent calls a Tool Proxy outside the microVM which validates RBAC and attaches API keys; **network egress allowlist** (only permit outbound traffic to explicitly approved domains/IPs) only; HITL gate for writes.
- **8. Trade-offs:** Warm pool of pre-booted Firecracker/Docker sandboxes vs. cold-boot per call (warm pool cuts tool latency from ~3s to `< 100 ms` at a small idle RAM cost).

---

## 5. Step-by-Step Code Examples

### 5.1 Runnable AI Capacity & Cost Estimator

Before drawing architecture diagrams, run back-of-the-envelope numbers. This script computes **QPS**, **peak concurrency**, **`pgvector` HNSW RAM**, and **monthly LLM spend** for any workload.

```python
from dataclasses import dataclass


@dataclass
class WorkloadSpec:
    daily_active_users: int
    requests_per_user_per_day: float
    avg_input_tokens: int
    avg_output_tokens: int
    total_vector_chunks: int
    embedding_dims: int = 1536
    # Store embeddings as 16-bit floats (halfvec) instead of 32-bit floats to halve HNSW RAM usage
    use_halfvec: bool = False
    peak_to_avg_ratio: float = 3.0
    avg_stream_seconds: float = 4.0
    input_cost_per_1m: float = 2.50
    output_cost_per_1m: float = 10.00


def estimate_capacity(spec: WorkloadSpec) -> dict[str, float]:
    daily_requests = spec.daily_active_users * spec.requests_per_user_per_day
    avg_qps = daily_requests / 86_400
    peak_qps = avg_qps * spec.peak_to_avg_ratio

    # Little's Law: concurrent open SSE connections = peak_qps * avg_duration
    peak_concurrent_streams = peak_qps * spec.avg_stream_seconds

    # pgvector HNSW RAM: vectors * dims * bytes_per_dim * 1.75 (graph overhead)
    bytes_per_dim = 2 if spec.use_halfvec else 4
    hnsw_ram_bytes = (
        spec.total_vector_chunks * spec.embedding_dims * bytes_per_dim * 1.75
    )
    hnsw_ram_gb = hnsw_ram_bytes / (1024**3)

    # Monthly LLM token cost (30 days)
    monthly_requests = daily_requests * 30
    monthly_input_m = (monthly_requests * spec.avg_input_tokens) / 1_000_000
    monthly_output_m = (monthly_requests * spec.avg_output_tokens) / 1_000_000
    monthly_llm_cost = (
        monthly_input_m * spec.input_cost_per_1m
        + monthly_output_m * spec.output_cost_per_1m
    )

    return {
        "daily_requests": round(daily_requests, 1),
        "avg_qps": round(avg_qps, 2),
        "peak_qps": round(peak_qps, 2),
        "peak_concurrent_streams": round(peak_concurrent_streams, 1),
        "hnsw_ram_gb": round(hnsw_ram_gb, 2),
        "monthly_llm_cost_usd": round(monthly_llm_cost, 2),
    }


if __name__ == "__main__":
    rag_saas = WorkloadSpec(
        daily_active_users=25_000,
        requests_per_user_per_day=12,
        avg_input_tokens=2_200,
        avg_output_tokens=350,
        total_vector_chunks=5_000_000,
        use_halfvec=True,
    )
    print("Multi-Tenant RAG Estimate:", estimate_capacity(rag_saas))
```

### 5.2 Unified FastAPI + PostgreSQL Schema Blueprint (Core Tables)

Across all 7 case studies, a clean PostgreSQL + `pgvector` schema anchors conversations, documents, and durable agent checkpoints:

```python
from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, Field


class ChatMessageRequest(BaseModel):
    conversation_id: UUID
    content: str = Field(..., min_length=1, max_length=16_000)
    use_rag: bool = True
    # Regex constraint ensures callers can only select one of the three supported model tiers
    model_tier: str = Field(default="balanced", pattern="^(fast|balanced|reasoning)$")


class AgentRunRequest(BaseModel):
    goal: str = Field(..., min_length=5, max_length=8_000)
    allowed_tools: list[str] = Field(default_factory=list)
    max_steps: int = Field(default=12, ge=1, le=50)
    require_hitl_for_writes: bool = True


class AgentCheckpointState(BaseModel):
    run_id: UUID
    tenant_id: UUID
    step_index: int
    status: str  # "running" | "waiting_approval" | "completed" | "failed"
    messages_history: list[dict[str, Any]]
    pending_tool_call: dict[str, Any] | None = None
    updated_at: datetime
```

---

> **Deep Dive (Optional / Skim for Now): Synchronous vs. Queue-Based Execution**
> A common system design mistake is forcing every AI feature into synchronous HTTP/SSE. Use **synchronous FastAPI + SSE** when total execution is `< 30–60s` and the user is actively watching (chat, RAG Q&A). Switch to **queue-based (`202 Accepted` + Arq + Postgres checkpoints + Redis Pub/Sub SSE)** whenever a task can exceed 60 seconds, involves multi-step retries, or must survive browser refreshes and container deploys.

---

## 6. Common Beginner Mistakes

1. **Skipping workload math:** Designing a 10-microservice Kafka + Qdrant cluster for 0.1 QPS (when FastAPI + `pgvector` handles it on one RDS instance), or conversely putting 50M `float32` vectors on an 8 GB Postgres box.
2. **No separation between API and Ingestion/Agent workers:** Running heavy PDF parsing or 20-minute agent loops inside FastAPI request handlers.
3. **Giving sandboxes direct access to API keys or VPC:** Letting LLM-generated Python code read `os.environ["OPENAI_API_KEY"]` or query internal databases.
4. **Ignoring partial failures:** Assuming LLM calls or SSE streams either 100% succeed or 100% fail, instead of checkpointing steps and saving partial streams.

---

## 7. Real-World Usage in FastAPI Backends

In production FastAPI architectures, these 7 systems share one **modular core**:
- **API Edge:** FastAPI + Pydantic v2 + Tenant Middleware + `/health/ready`.
- **Unified Gateway:** One internal LLM Gateway module handling routing, fallbacks, token budgets, and OpenTelemetry spans.
- **Durable State:** PostgreSQL (`pgvector` + `JSONB` checkpoints) + Redis (queues, Pub/Sub, semantic cache) + S3 (presigned object storage).

---

## 8. Quick Cheat Sheet

| System | Primary Pattern | Critical Bottleneck | Key Security Control |
| :--- | :--- | :--- | :--- |
| **ChatGPT-Like App** | Sync FastAPI + SSE + Async Memory | SSE concurrency & context length | Prompt guardrails + ZDR |
| **Doc Intelligence** | Presigned S3 + Heavy ML Worker | OCR CPU/GPU + LLM TPM | File caps + KMS + Malware scan |
| **AI Support** | Intent Router + Cache + Hybrid RAG | CRM API latency + stale KB | Read-only tools + HITL refunds |
| **Research Agent** | Arq + Checkpoints + Pub/Sub SSE | Context bloat + slow web fetch | SSRF blocklist + step caps |
| **Workflow Platform** | DAG + Idempotent Node Retries | Tenant fan-out noisy neighbor | Per-tenant fair queues + KMS |
| **Multi-Tenant RAG** | `pgvector` (`halfvec`) + Hybrid RRF | HNSW RAM + noisy ingestion | Postgres RLS + `tenant_id` |
| **Agent Platform** | Control Plane + MicroVM Sandbox | Sandbox cold-start latency | Zero secrets in sandbox + cgroups |

---

## 9. Practice Exercises

1. **Capacity Estimation:** Run the Python `estimate_capacity()` script for a **ChatGPT-like app** with 80,000 DAU, 15 requests/day, 3,000 avg input tokens, and 500 avg output tokens. How many concurrent SSE streams must your FastAPI/ALB layer hold at peak?
2. **Schema & API Design:** Design the PostgreSQL `agent_checkpoints` table and the FastAPI `POST /v1/research/runs/{id}/approve` endpoint for Case Study 4/7 so a human can approve or reject a pending tool call and resume the Arq worker.
3. **Trade-off Memo:** Write a 1-page architecture decision record (ADR) comparing **`pgvector` (`halfvec`)** vs. **managed Qdrant** for a 15M-chunk multi-tenant RAG SaaS.

---

## 10. Mastery Checkpoint

Before starting the Final Capstone Project, confirm you can:
- [ ] Apply all **8 steps** of the AI System Design Framework to any new AI product prompt.
- [ ] Calculate QPS, concurrent SSE connections, `pgvector` HNSW RAM, and monthly LLM spend from scratch.
- [ ] Choose cleanly between **synchronous SSE** and **checkpointed queue-based execution**.
- [ ] Identify and mitigate the top bottlenecks, failure modes, and security risks across all 7 AI system archetypes.
