# Chapter 2: Embedding Models

> **Navigation:** [← Chapter 1: RAG Fundamentals](./ch01-rag-fundamentals.md) | [Phase 14 Home](./README.md) | [Chapter 3: Document Ingestion →](./ch03-document-ingestion.md)

---

## 1. Introduction

In Chapter 1, our toy retriever matched exact words (`"refund"` matched `"refund"`). That breaks the moment a user asks *"Can I get my money back?"* when the policy document says *"30-day reimbursement window."* Keyword overlap is zero, even though the meaning is identical.

**Embedding models** solve this by turning text into coordinates (vectors of numbers) in a semantic space where similar meanings land close together. In this chapter, you will learn how dense and sparse embeddings work, why L2 normalization makes dot product equal to cosine similarity, how to pick a model using MTEB (*Massive Text Embedding Benchmark*) retrieval scores, why mixing models corrupts an index, how to run fast local embeddings (`sentence-transformers` and `fastembed`), and how to batch async API calls with `asyncio.Semaphore` and Matryoshka truncation.

---

## 2. Prerequisites

Before starting this chapter, you should be comfortable with:
- **Chapter 1: RAG Fundamentals** (two-stage retrieval + generation pipeline).
- **Python `asyncio`**: `async def`, `await`, `asyncio.gather`, and `asyncio.Semaphore`.
- **Basic Vector Math**: Lists of floats, element-wise multiplication, and Euclidean length.

---

## 3. Simple Point-by-Point Explanations

### 1. Embedding Generation
- **Everyday Analogy:** Imagine placing every book in a library onto a giant 3D map: sci-fi novels sit in one corner, tax law sits in another, and Python cookbooks sit in a third. An **embedding model** is a neural network that reads a paragraph and outputs its exact GPS coordinates on a high-dimensional "meaning map."
- **In Software Terms:** You pass a string (a chunk or a user query) into an embedding model, and it returns a fixed-length list of floating-point numbers, such as `[0.021, -0.148, ..., 0.094]`.

### 2. Input and Output Dimensions (Tokens vs. Vector Size)
Beginners often confuse **input length** with **output dimensions**. They are completely independent:
- **Input Max Token Limit:** How much text the model can read at once before truncating (e.g., `512` tokens for classic BERT-based models like `all-MiniLM-L6-v2`, or `8192` tokens for modern models like `text-embedding-3-small` or `BGE-M3`).
- **Output Vector Dimensions:** How many numbers the model emits per text input (e.g., `384`, `768`, `1536`, or `3072`). Whether you feed 5 words or 500 words, the output vector always has the exact same dimension count.

### 3. Dense vs. Sparse Embeddings
- **Everyday Analogy:** A **dense** embedding is like describing a book's vibe (*"cozy mystery set in a small town"*)—great for finding similar stories even if none of the same words appear. A **sparse** embedding is like an index at the back of a textbook—mostly blank pages, but pinpoint-accurate for exact terms like `"ERR_409"` or `"SKU-9921"`.
- **Dense Embeddings:** Every slot in the vector (e.g., 384 or 1536 floats) is non-zero. Dense vectors capture **semantic meaning and synonyms** (*"reimbursement"* ≈ *"money back"*), even when zero words overlap.
- **Sparse Embeddings (SPLADE [*learned sparse neural retrieval*] / BM25 [*classic keyword-ranking search*] Lexical Vectors):** A huge vocabulary-sized vector (e.g., 30,000+ slots) where almost every slot is `0.0` and only a handful of active terms have non-zero weights. Sparse vectors excel at **exact identifiers**—error codes (`ERR_409`), SKU numbers (`SKU-9921`), or proper nouns—where dense models sometimes blur similar-looking codes.

```mermaid
flowchart LR
    Text["Input Text: Annual refund policy"] --> Dense["Dense Model (e.g. 384 floats)"]
    Text --> Sparse["Sparse Model (BM25 or SPLADE)"]
    Dense --> DOut["[0.12, -0.04, 0.88, ... all non-zero]"]
    Sparse --> SOut["[0, 0, refund: 2.4, policy: 1.8, ... mostly zeros]"]
```

### 4. Similarity, Cosine Similarity, Dot Product, and Normalization
How do we measure if two embedding vectors have similar meanings?
- **Everyday Analogy:** Imagine two flashlights pointing in the same direction, one dim and one bright. **Dot product** cares about both direction *and* brightness, whereas **cosine similarity** only measures the **angle** between the beams. **L2 normalization** sets every flashlight to the exact same brightness (`1.0`), so comparing brightness-adjusted beams (dot product) gives the exact same answer as comparing their angle (cosine similarity).
- **Dot Product ($\mathbf{a} \cdot \mathbf{b}$):** Multiply matching positions and sum them up: $\sum a_i b_i$. Fast to compute, *but* sensitive to vector length (longer vectors get artificially bigger scores).
- **Cosine Similarity:** Measures the **angle** between two vectors, ignoring their lengths:
  $$\cos(\theta) = \frac{\mathbf{a} \cdot \mathbf{b}}{\|\mathbf{a}\| \|\mathbf{b}\|}$$
  Result ranges from `-1.0` (opposite) to `1.0` (identical direction).
- **L2 Normalization:** Dividing a vector by its Euclidean length ($\|\mathbf{v}\| = \sqrt{\sum v_i^2}$) shrinks or stretches it to **unit length (`1.0`)**. Once both vectors have length `1.0`, the denominator $\|\mathbf{a}\|\|\mathbf{b}\|$ equals `1.0`, so **Dot Product == Cosine Similarity**.

```mermaid
flowchart TD
    V["Raw Vectors a and b"] --> Norm["L2 Normalize each vector to length 1.0"]
    Norm --> Dot["Compute Dot Product a . b"]
    Dot --> Eq["Result equals Cosine Similarity"]
```

### 5. Embedding Model Selection (MTEB, Latency, Context Window)
Don't pick an embedding model based only on its overall **MTEB** average!
- **Check the Retrieval Sub-Score:** MTEB averages classification, clustering, and retrieval. A model great at sentiment classification may rank poorly on **Retrieval** (BEIR [*a standard retrieval benchmark suite*] / MTEB Retrieval). Always filter by the Retrieval column.
- **Latency & Cost:** A 384-dim local model runs in ~5 ms on CPU; a 3072-dim API model takes ~80–200 ms over HTTP and uses 8× more RAM/storage in your vector database.
- **Context Window:** If your chunks are 600 tokens long and your model caps at 512 tokens, the last ~90 tokens are silently dropped!

### 6. Embedding Compatibility (The Golden Rule)
> **Never mix embeddings from different models—or even different dimensions of the same model—inside the same vector index.**

Each model builds its own private coordinate system. Vector `[0.5, -0.2, ...]` from OpenAI `text-embedding-3-small` has zero geometric relationship to `[0.5, -0.2, ...]` from `BAAI/bge-small-en-v1.5`. If you upgrade your embedding model, you **must re-embed and re-index** all documents into a fresh index or new model-versioned column.

### 7. Embedding Costs
- **API Models** (OpenAI, Cohere, Voyage, Gemini): Charged per million tokens (typically \$0.02–\$0.13 per 1M tokens). Cheap for 10,000 docs, noticeable at 100M+ tokens or frequent re-indexing.
- **Local Models** (`sentence-transformers`, `fastembed`): \$0 per token; you pay only for CPU/GPU compute.

### 8. Local Embeddings (`sentence-transformers` and `fastembed`)
- **`sentence-transformers`:** The standard PyTorch/HuggingFace library for running models like `BAAI/bge-small-en-v1.5` or `all-MiniLM-L6-v2` locally (great on GPU, decent on CPU).
- **`fastembed`:** Uses **ONNX Runtime** (*a fast, lightweight cross-platform inference engine*) with **quantized weights** (*shrunk from 32-bit floats to 8-bit ints for speed and lower RAM*) under the hood—often **2×–4× faster on CPU** with a much smaller Docker image (no heavy PyTorch/CUDA install required for CPU-only FastAPI containers).

### 9. Batching and Async Embedding Calls
Calling an embedding API one chunk at a time in a `for` loop is slow and wastes network round-trips. Instead:
- **Chunked Batches:** Send 64–256 texts per API request.
- **Bounded Concurrency:** Use `asyncio.Semaphore(max_concurrency)` so you run multiple batches in parallel without triggering HTTP `429 Too Many Requests` rate limits.

### 10. Matryoshka (MRL) & Multilingual Embeddings
- **Matryoshka Representation Learning (MRL):** Like Russian nesting dolls, MRL models pack the most important semantic information into the **earliest dimensions**. You can slice a `1536`-dim vector down to `512` or `256` dims (prefix truncation) and **re-normalize** it, cutting vector DB memory by 3×–6× with minimal accuracy loss.
- **Multilingual Embeddings:** If users query in Spanish against English docs (or vice versa), English-only models fail. Use multilingual models like **`BAAI/bge-m3`** (supports 100+ languages, 8192 tokens, dense + sparse) or **`intfloat/multilingual-e5-large`**.

> **Deep Dive (Optional / Skim for Now):**
> Notice that with `multilingual-e5` models, you must prepend `"query: "` to search queries and `"passage: "` to document chunks. Forgetting those asymmetric prefixes noticeably degrades retrieval recall because the model was trained with those exact markers.

---

## 4. How It Works Under the Hood

> **Deep Dive (Optional / Skim for Now):**
> Inside a transformer embedding model:
> 1. **Tokenization:** Text is split into subword tokens (up to the model's `max_tokens` limit).
> 2. **Transformer Encoder:** Self-attention layers produce one contextual vector per token.
> 3. **Pooling:** Because a vector database needs *one* vector per chunk (not one per token), the model applies **mean pooling** (averaging all token vectors) or takes the **`[CLS]` token** (*special summary token at the start of the input*) vector.
> 4. **Projection & Normalization:** Optional linear projection (plus MRL training) shapes the final dimension count, and L2 normalization projects the vector onto the unit hypersphere so fast inner-product indexes (like HNSW `vector_ip_ops` [*inner-product operator class*] in `pgvector`) compute exact cosine similarity.

---

## 5. Step-by-Step Code Examples

### Example 1: L2 Normalization & Cosine vs. Dot Product Equivalence

Run this pure-Python script to verify that once two vectors are L2-normalized, their dot product equals their cosine similarity to floating-point precision.

```python
import math


def dot_product(a: list[float], b: list[float]) -> float:
    if len(a) != len(b):
        raise ValueError(f"Dimension mismatch: {len(a)} != {len(b)}")
    return sum(x * y for x, y in zip(a, b))


def l2_norm(v: list[float]) -> float:
    return math.sqrt(sum(x * x for x in v))


def normalize_l2(v: list[float]) -> list[float]:
    norm = l2_norm(v)
    if norm == 0.0:
        raise ValueError("Cannot normalize a zero vector.")
    return [x / norm for x in v]


def cosine_similarity(a: list[float], b: list[float]) -> float:
    return dot_product(a, b) / (l2_norm(a) * l2_norm(b))


if __name__ == "__main__":
    # Raw vectors with very different magnitudes
    vec_a = [3.0, 4.0, 0.0]
    vec_b = [60.0, 80.0, 10.0]

    raw_dot = dot_product(vec_a, vec_b)
    cos_sim = cosine_similarity(vec_a, vec_b)

    norm_a = normalize_l2(vec_a)
    norm_b = normalize_l2(vec_b)
    norm_dot = dot_product(norm_a, norm_b)

    print(f"Raw dot product:        {raw_dot:.4f}")
    print(f"Cosine similarity:      {cos_sim:.6f}")
    print(f"Normalized dot product: {norm_dot:.6f}")
    assert math.isclose(cos_sim, norm_dot, rel_tol=1e-9)
```

### Example 2: Async Batched Embedding Client with `Semaphore` and Matryoshka Truncation

This example shows how a FastAPI backend batches large document lists, caps concurrent embedding requests with `asyncio.Semaphore`, applies Matryoshka prefix truncation (`truncate_dim`), and re-normalizes every output vector.

```python
import asyncio
import hashlib
import math
from typing import Sequence


def truncate_and_normalize(vector: list[float], target_dim: int | None) -> list[float]:
    """Apply Matryoshka prefix truncation and re-normalize to unit L2 length."""
    sliced = vector[:target_dim] if target_dim is not None else list(vector)
    norm = math.sqrt(sum(x * x for x in sliced))
    if norm == 0.0:
        return sliced
    return [x / norm for x in sliced]


class AsyncBatchedEmbedder:
    """Async embedding client with chunked batching, Semaphore concurrency, and MRL."""

    def __init__(
        self,
        model_name: str = "demo-mrl-1536",
        full_dim: int = 1536,
        truncate_dim: int | None = 256,
        batch_size: int = 32,
        max_concurrency: int = 4,
    ) -> None:
        self.model_name = model_name
        self.full_dim = full_dim
        self.truncate_dim = truncate_dim
        self.batch_size = batch_size
        self._semaphore = asyncio.Semaphore(max_concurrency)

    async def _call_provider_batch(self, batch: Sequence[str]) -> list[list[float]]:
        """Simulate an async HTTP/ONNX embedding batch call."""
        await asyncio.sleep(0.02)
        vectors: list[list[float]] = []
        for text in batch:
            digest = hashlib.sha256(text.encode("utf-8")).digest()
            # Map each byte (0-255) deterministically into [-1.0, 1.0] to simulate a raw embedding
            raw = [((digest[i % len(digest)] / 255.0) * 2.0 - 1.0) for i in range(self.full_dim)]
            vectors.append(raw)
        return vectors

    async def _embed_one_batch(self, batch: Sequence[str]) -> list[list[float]]:
        async with self._semaphore:
            raw_vectors = await self._call_provider_batch(batch)
            return [
                truncate_and_normalize(vec, self.truncate_dim)
                for vec in raw_vectors
            ]

    async def embed_texts(self, texts: Sequence[str]) -> list[list[float]]:
        if not texts:
            return []
        batches = [
            texts[i : i + self.batch_size]
            for i in range(0, len(texts), self.batch_size)
        ]
        # Unpack batch coroutines so asyncio.gather runs them concurrently (bounded by Semaphore)
        batch_results = await asyncio.gather(
            *(self._embed_one_batch(batch) for batch in batches)
        )
        return [vec for group in batch_results for vec in group]


async def main() -> None:
    embedder = AsyncBatchedEmbedder(truncate_dim=256, batch_size=10, max_concurrency=3)
    docs = [f"Policy clause #{i}: enterprise refunds apply within 30 days." for i in range(25)]
    vectors = await embedder.embed_texts(docs)
    print(f"Embedded {len(vectors)} texts -> dim={len(vectors[0])}, L2 norm={math.sqrt(sum(x*x for x in vectors[0])):.6f}")


if __name__ == "__main__":
    asyncio.run(main())
```

---

## 6. Common Beginner Mistakes

1. **Mixing Embedding Models in One Table:** Switching from `all-MiniLM-L6-v2` (384 dims) to `text-embedding-3-small` (1536 dims) without re-indexing existing rows—either the DB throws a dimension error or silent garbage results are returned.
2. **Truncating Matryoshka Vectors Without Re-Normalizing:** Slicing a 1536-dim unit vector to 256 dims breaks unit length (`norm < 1.0`). Always re-normalize after slicing if you use dot product!
3. **Unbounded `asyncio.gather()` Over 5,000 Chunks:** Firing 5,000 concurrent HTTP calls at an embedding API immediately triggers `429` rate-limit errors. Always batch and wrap with `asyncio.Semaphore`.
4. **Exceeding Model Max Tokens Silently:** Passing a 2,000-token chunk into a 512-token model drops 75% of the text without raising an exception.

---

## 7. Real-World Usage in FastAPI Backends

In a FastAPI service:
- **Load local embedding models once at startup** using FastAPI's `lifespan` context manager (not inside the route handler!) so `fastembed` or `sentence-transformers` weights stay warm in memory.
- **Record `embedding_model` and `embedding_dim`** in your database metadata or config so your startup check fails fast if the configured model does not match the vector column dimension.

---

## 8. Quick Cheat Sheet

| Concept | Key Takeaway |
| :--- | :--- |
| **Input vs. Output Dim** | Max tokens = how much text fits; Vector dim = output float count |
| **Dense vs. Sparse** | Dense = semantic/synonyms; Sparse (BM25/SPLADE) = exact codes/keywords |
| **L2 Normalization** | Unit length (`1.0`) makes `dot_product == cosine_similarity` |
| **MTEB Selection** | Check **Retrieval** sub-score, latency, and token limit—not overall average |
| **Compatibility** | Never mix models or dimensions in the same index |
| **Local CPU Speed** | `fastembed` (ONNX) is fast & lightweight; `sentence-transformers` for PyTorch/GPU |
| **Matryoshka (MRL)** | Slice prefix dims + re-normalize to save storage/RAM |

---

## 9. Practice Exercises

1. **Verify MRL Savings:** Using `AsyncBatchedEmbedder`, compare storage size in bytes (`len(vectors) * dim * 4` bytes for `float32`) for `10,000` chunks at `1536` dims vs. `256` dims.
2. **FastAPI Embedding Endpoint:** Wrap `AsyncBatchedEmbedder` in a FastAPI `POST /embed` endpoint that accepts `texts: list[str]` and returns `dim: int` and `vectors: list[list[float]]`.
3. **Zero-Vector Guard:** Add a unit test ensuring `normalize_l2([0.0, 0.0, 0.0])` raises a `ValueError` rather than `ZeroDivisionError`.

---

## 10. Mastery Checkpoint

You are ready for Chapter 3 when you can answer:
- [ ] What is the difference between a model's max token limit and its output vector dimension?
- [ ] Why does L2 normalization make dot product equivalent to cosine similarity?
- [ ] When do sparse embeddings outperform dense embeddings?
- [ ] Why must you re-normalize after Matryoshka prefix truncation?

---

> **Navigation:** [← Chapter 1: RAG Fundamentals](./ch01-rag-fundamentals.md) | [Phase 14 Home](./README.md) | [Chapter 3: Document Ingestion →](./ch03-document-ingestion.md)
