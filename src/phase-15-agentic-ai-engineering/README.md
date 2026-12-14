# Phase 15: Agentic AI Engineering

> **Navigation:** [← Curriculum Home](../README.md) | [Phase 14: RAG and Knowledge Systems](../phase-14-rag-knowledge-systems/README.md) | [Capstone Project →](./capstone-project.md)

**Curriculum Goal:** Build production-ready AI agents in **FastAPI** and **PostgreSQL** that can plan, use tools safely, maintain persistent state and memory, pause for human-in-the-loop (HITL) approvals, integrate with the Model Context Protocol (MCP), and run controlled multi-step and multi-agent workflows.

---

## Chapters

| # | Chapter | Focus |
| :---: | :--- | :--- |
| **1** | [Agent Fundamentals](./ch01-agent-fundamentals.md) | What agents are, agent vs. chatbot vs. workflow, components, autonomy, control flow, when to use workflows instead |
| **2** | [Agent Execution Loop](./ch02-agent-execution-loop.md) | Goals, context, decision → action → tool execution → observation → feedback, stopping conditions, max iterations, failures |
| **3** | [Tool Engineering](./ch03-tool-engineering.md) | Tool schemas, Pydantic validation, registries, RBAC (role-based access control) permissions, timeouts, retries, idempotency (safe-to-retry execution), side effects, security |
| **4** | [Agent Planning](./ch04-agent-planning.md) | Goal decomposition, task planning, ReAct (Reason + Act), Plan-and-Execute, reflection, self-correction, task dependencies, boundaries |
| **5** | [Agent State and Memory](./ch05-agent-state-and-memory.md) | Working, episodic, semantic, and long-term memory; PostgreSQL checkpointing; memory retrieval & summarization |
| **6** | [Agent Orchestration](./ch06-agent-orchestration.md) | Sequential & conditional workflows, state machines, graph nodes/edges, parallel branching, recovery |
| **7** | [LangGraph](./ch07-langgraph.md) | `StateGraph`, `TypedDict`/Pydantic state, reducers (`add_messages`), `Command`/`Send`, PostgreSQL checkpointers, `interrupt()`, HITL, time travel, subgraphs |
| **8** | [Agent Framework Ecosystem](./ch08-agent-framework-ecosystem.md) | LangGraph, OpenAI Agents SDK, Pydantic AI, Claude Agent SDK, Google ADK (Agent Development Kit), CrewAI, AutoGen, `smolagents`, LlamaIndex, Temporal (durable workflow engine), framework-free agent |
| **9** | [Multi-Agent Systems](./ch09-multi-agent-systems.md) | Supervisor, hierarchical & collaborative patterns, delegation, shared state, parallel agents, failure propagation |
| **10** | [Model Context Protocol (MCP)](./ch10-model-context-protocol-mcp.md) | Clients/servers, Tools/Resources/Prompts, `stdio` (local standard input/output) & Streamable HTTP (remote HTTP/SSE transport), discovery, OAuth/security, Python SDK & FastMCP, Inspector |
| **11** | [Agent Security](./ch11-agent-security.md) | Prompt & tool injection, least privilege, sandboxing, human approvals, output validation, audit logs, budget & loop limits |
| **12** | [Agent Evaluation](./ch12-agent-evaluation.md) | Task success, tool selection/execution accuracy, trajectory evaluation, deterministic & golden `pytest` suites, observability |

---

## Capstone

- [Phase 15 Capstone: Research & Execution Agent](./capstone-project.md)
