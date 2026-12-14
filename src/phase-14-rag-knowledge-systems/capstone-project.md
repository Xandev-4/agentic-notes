# Phase 14 Capstone: Document Intelligence System

> **Navigation:** [← Phase 14 Home](./README.md) | [Chapter 9: Production RAG →](./ch09-production-rag.md)

## Goal

Build a production-grade Document Intelligence & Q&A backend using **FastAPI** and **PostgreSQL with `pgvector`** that brings together every concept from Phase 14:

1. **PDF Uploads & Document Extraction:** Accept PDF uploads in FastAPI, extract clean text and page metadata (`pypdf`/`pdfplumber`/PyMuPDF), and deduplicate by SHA-256 (*unique digital fingerprint*) content hash.
2. **Chunking & Embeddings:** Split documents with structure-aware/recursive chunking + overlap, generate normalized embeddings in async batches, and store chunks + metadata in PostgreSQL (`pgvector`).
3. **Hybrid Semantic Retrieval & Reranking:** Combine dense `pgvector` similarity search with PostgreSQL full-text / BM25 (*classic keyword-ranking search*) via Reciprocal Rank Fusion (RRF), enforce similarity thresholds, and rerank top candidates.
4. **Source Citations & Streaming Answers:** Stream grounded answers over Server-Sent Events (SSE) with inline `[doc_id:page]` citations and server-side citation validation.
5. **User-Level Document Permissions:** Enforce strict tenant/user Access Control Lists (ACL) inside the SQL `WHERE` filter *before* top-k retrieval so unauthorized chunks are never retrieved or leaked.
6. **Automated Evaluation Tests:** Run `pytest` regression tests against a golden dataset measuring retrieval recall@k (*fraction of expected docs found in top k*), citation correctness, and groundedness without live API spend.
