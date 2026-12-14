# Phase 14: RAG and Knowledge Systems

> **Navigation:** [← Curriculum Home](../README.md) | [Phase 13: LLM Application Engineering](../phase-13-llm-application-engineering/README.md) | [Capstone Project →](./capstone-project.md)

**Curriculum Goal:** Understand how to build reliable, production-grade **Retrieval-Augmented Generation (RAG)** systems in **FastAPI** and **PostgreSQL (`pgvector`)** that ingest documents, retrieve relevant external knowledge, rerank context, validate source citations, enforce user/tenant access control, and measure retrieval + generation quality.

---

## Chapters

| # | Chapter | Focus |
| :---: | :--- | :--- |
| **1** | [RAG Fundamentals](./ch01-rag-fundamentals.md) | What RAG is, why it exists, LLM knowledge limits, RAG architecture, RAG vs. fine-tuning, limitations |
| **2** | [Embedding Models](./ch02-embedding-models.md) | Dense vs. sparse embeddings, cosine/dot-product/normalization, MTEB (*Massive Text Embedding Benchmark*) selection, `sentence-transformers`/`fastembed`, batching, Matryoshka |
| **3** | [Document Ingestion](./ch03-document-ingestion.md) | PDF/DOCX/HTML extraction, OCR (*Optical Character Recognition*) awareness, cleaning, metadata, fixed/recursive/semantic/structure-aware chunking, overlap, deduplication |
| **4** | [Vector Databases](./ch04-vector-databases.md) | Vector indexes, exact vs. ANN, HNSW, IVF (*fast approximate vector search indexes*), metadata filtering, `pgvector` + SQLAlchemy, Qdrant, MongoDB, Chroma, FAISS, Pinecone/Weaviate/Milvus |
| **5** | [Retrieval Engineering](./ch05-retrieval-engineering.md) | Top-k, similarity thresholds, metadata filters, hybrid search (BM25 [*classic keyword search*] + dense), Reciprocal Rank Fusion (RRF), reranking, query rewriting, HyDE (*Hypothetical Document Embeddings*) |
| **6** | [RAG Pipeline](./ch06-rag-pipeline.md) | Framework-free end-to-end pipeline (ingest → index → retrieve → rerank → assemble → generate), source attribution, citation validation, LangChain/LlamaIndex/Haystack awareness |
| **7** | [Advanced RAG](./ch07-advanced-rag.md) | Parent-child retrieval, multi-query, contextual retrieval, multi-hop, query decomposition, Agentic RAG, Graph RAG, Multimodal RAG |
| **8** | [RAG Evaluation](./ch08-rag-evaluation.md) | Retrieval precision/recall, context relevance, faithfulness, answer relevance, citation correctness, golden datasets, Ragas/DeepEval/TruLens, `pytest` regression |
| **9** | [Production RAG](./ch09-production-rag.md) | Ingestion workers, incremental indexing, re-indexing, updates/deletes, ACL (*Access Control Lists*) & tenant isolation, caching, monitoring, cost & failure handling |

---

## Capstone

- [Phase 14 Capstone: Document Intelligence System](./capstone-project.md)
