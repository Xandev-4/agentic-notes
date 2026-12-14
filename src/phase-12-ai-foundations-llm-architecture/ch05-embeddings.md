# Chapter 5: Embeddings

> **Navigation:** [← Chapter 4: NLP Foundations and Tokenization](./ch04-nlp-foundations-and-tokenization.md) | [Phase 12 Home](./README.md) | [Chapter 6: Attention Mechanism →](./ch06-attention-mechanism.md)

---

## 1. Introduction

In Chapter 4, we converted text into integer Token IDs—like `"cat" → 2368` and `"dog" → 5679`. There is a big problem with raw Token IDs: **integers are arbitrary labels**. Just because `2368` is smaller than `5679` doesn't mean a cat is "less than" a dog, and `"kitten"` might be ID `39104`—nowhere near `2368`!

To reason about **meaning**, neural networks convert each Token ID (or an entire sentence) into an **embedding**: a list of floating-point numbers (a vector) that places similar concepts close together in space. Embeddings are the backbone of **semantic search**, **RAG (Retrieval-Augmented Generation)**, **recommendations**, and the very first layer of every Transformer LLM.

In this chapter, you will learn what embeddings are, how `nn.Embedding` works as a lookup table, what vector dimensions (`384`, `768`, `1536`, `3072`) and **Matryoshka truncation** mean, why **cosine similarity** and **dot product** converge when vectors are L2-normalized, how **dense** embeddings differ from **sparse** TF-IDF/BM25, how **contextual embeddings** disambiguate `"bank"`, and how to build a fast vectorized search engine in NumPy.

---

## 2. Prerequisites

- [Chapter 3: NumPy, Neural Networks and Math for LLMs](./ch03-numpy-neural-networks-and-math-for-llms.md) — dot products, NumPy arrays, matrix multiplication (`@`), and PyTorch `nn.Module`.
- [Chapter 4: NLP Foundations and Tokenization](./ch04-nlp-foundations-and-tokenization.md) — Token IDs and vocabularies.

---

## 3. Simple Point-by-Point Explanations

### 3.1 What Are Embeddings & Why Numerical Representations Are Needed

- **Everyday analogy:** Imagine organizing a giant library on a 2D map. You place books about *cooking* in the north-east corner, *baking* right next to *cooking*, and *quantum physics* far away in the south-west. Now, if someone asks for a topic near `(x=8.2, y=7.9)`, you don't need exact keyword matches—you just look at nearby coordinates!
- **Technical definition:** An **embedding** is a fixed-length list of floating-point numbers (a vector in $\mathbb{R}^d$) that encodes the semantic meaning of a token, sentence, or document as coordinates in a continuous multi-dimensional space. Neural networks need these continuous vectors because you can compute distances, angles, and gradients on floats—none of which work on arbitrary integer IDs.

### 3.2 Token Embeddings (`nn.Embedding` Lookup Table)

- **Everyday analogy:** Think of `nn.Embedding` as a spreadsheet with `V` rows (one row per token in the vocabulary) and `d` columns (the embedding dimension). When Token ID `42` arrives, the model doesn't do any math—it simply grabs **row 42**.
- **Technical definition:** Inside an LLM, the first layer is `torch.nn.Embedding(num_embeddings=V, embedding_dim=d)`. It stores a learnable weight matrix $W$ of shape `(V, d)`. Given a batch of token IDs of shape `(B, T)`, it returns a tensor of shape `(B, T, d)`. During training, backpropagation nudges the numbers in each row so related tokens end up with similar vectors.

### 3.3 Vector Dimensions & Matryoshka Truncation

- Common embedding dimensions you will see in practice:
  - **384** (e.g., `all-MiniLM-L6-v2` — fast, lightweight, great for CPU/local search)
  - **768** (e.g., BERT / `nomic-embed-text` / `bge-base`)
  - **1536** (e.g., OpenAI `text-embedding-3-small`)
  - **3072** (e.g., OpenAI `text-embedding-3-large`)
- **Trade-off:** Higher dimensions capture finer nuances, but cost more RAM/disk in your vector database and slightly more CPU time during search.
- **Matryoshka Representation Learning (MRL) awareness:** Modern models (like OpenAI `text-embedding-3-*` and `nomic-embed-text-v1.5`) are trained like Russian nesting dolls: the **most important semantic information is packed into the earliest dimensions**. That means you can slice a 1536-dim vector down to the first `512` or `256` numbers (`vec[:512]`), re-normalize it, and keep ~95%+ of the search accuracy at 1/3rd the storage cost!

### 3.4 Semantic Similarity, Cosine Similarity, and Dot Product

- **Semantic similarity:** Measuring how close two pieces of text are in *meaning* rather than exact spelling (`"car"` and `"automobile"` are semantically close; `"car"` and `"banana"` are not).
- **Cosine similarity (angle between arrows):**
  - **Everyday analogy:** Imagine two people pointing from the center of a room. If they point in the exact same direction, the angle between their arms is $0^\circ$ (similarity = `1.0`). If they point $90^\circ$ apart, they are unrelated (similarity = `0.0`). If they point in opposite directions ($180^\circ$), similarity = `-1.0`.
  - **Formula:**
    $$\text{cosine\_similarity}(A, B) = \frac{A \cdot B}{\|A\| \, \|B\|}$$
- **Dot product ($A \cdot B = \sum_i A_i B_i$):** Multiplies matching coordinates and sums them. Unlike cosine similarity, a raw dot product is affected by **vector length (magnitude)**—a longer arrow gets a bigger score even if the angle isn't closer.

> **Deep Dive (Optional / Skim for Now): Why L2 Normalization Makes Dot Product == Cosine Similarity**
>
> **L2 normalization** divides a vector by its Euclidean length $\|v\|_2 = \sqrt{\sum_i v_i^2}$ so its new length is exactly `1.0` (a **unit vector**).
>
> Look at the cosine similarity formula when $\|A\| = 1$ and $\|B\| = 1$:
> $$\text{cosine\_similarity}(A, B) = \frac{A \cdot B}{1 \times 1} = A \cdot B$$
>
> **Why engineers love this:** Computing `embeddings @ query_vec` (a pure matrix-vector dot product) is **much faster** than dividing by norms for every single document at query time. Normalize all document vectors once when indexing, normalize the query vector once, and dot product gives you exact cosine similarity!

### 3.5 Dense Representations vs. Sparse (TF-IDF / BM25)

| Feature | Sparse Vectors (TF-IDF / BM25) | Dense Embeddings (Neural) |
| :--- | :--- | :--- |
| **Dimensions** | Huge (`30,000–1,000,000+`, one per vocab word) | Compact (`384–3072`) |
| **Values** | Mostly `0.0` (only words present are non-zero) | Almost all non-zero floats |
| **Strength** | Exact keyword, SKU, error-code, and name matching | Synonyms, paraphrasing, cross-lingual meaning |
| **Example** | `"reset password"` misses `"forgot login"` | `"reset password"` matches `"forgot login"` |

*Production tip:* Real-world RAG systems often combine **both** (Hybrid Search: BM25 + Dense Embeddings).

### 3.6 Contextual Embeddings (`"river bank"` vs. `"bank account"`)

- **Static embeddings** (like old Word2Vec or a raw `nn.Embedding` table before attention) give `"bank"` one single averaged vector—blending mud and money together.
- **Contextual embeddings** (produced by Transformer models) pass the whole sentence through attention layers first. The model looks at surrounding words and produces a **different vector** for `"bank"` in *"I sat by the river bank"* (near `"water"`, `"mud"`) than in *"I opened a bank account"* (near `"money"`, `"finance"`).

### 3.7 Generating Embeddings in Python, Batching & Vectorized Search

- **Hosted APIs** (e.g., OpenAI `client.embeddings.create(model="text-embedding-3-small", input=texts)`): Zero GPU needed, pay per token, supports `dimensions=` for Matryoshka truncation.
- **Local Open-Weight Models** (`sentence-transformers`): Free to run locally/on your own server, great privacy, easy `normalize_embeddings=True` flag.
- **Batching:** Never embed 1,000 documents with 1,000 separate network calls or `model.encode()` calls! Send batches (e.g., `batch_size=32` or `64`) so GPUs and HTTP connections stay saturated.
- **Vectorized Similarity Search:** Store document embeddings in a 2D NumPy array `E` of shape `(N, d)` (L2-normalized). Given a normalized query `q` of shape `(d,)`, `scores = E @ q` computes all $N$ cosine similarities in one C-speed BLAS call, and `np.argsort(scores)[::-1][:k]` returns the top-`k` indices!

---

## 4. Visual / Mental Model

```mermaid
flowchart LR
    subgraph Space["2D Semantic Space (Normalized Unit Circle)"]
        Q["Query: 'puppy' (unit vec)"]
        D1["Doc 1: 'golden retriever' (small angle -> high cosine)"]
        D2["Doc 2: 'feline pet' (medium angle -> medium cosine)"]
        D3["Doc 3: 'SQL index' (90 deg -> ~0 cosine)"]
    end
    T["Raw Texts"] --> M["Embedding Model + L2 Norm"]
    M --> V["Matrix E shape (N, d)"]
    V --> S["Dot Product: scores = E @ q"]
    S --> K["Top-k Results"]
```

---

## 5. Complete Code Examples

### Example 1: Token Embedding Lookup Table (`nn.Embedding`) in PyTorch

```python
import torch
import torch.nn as nn

vocab_size = 1000
embed_dim = 8

# Learnable lookup table of shape (1000, 8)
token_emb = nn.Embedding(num_embeddings=vocab_size, embedding_dim=embed_dim)

# Batch of 2 sequences, each with 3 token IDs
token_ids = torch.tensor([[12, 45, 99], [7, 45, 200]])
vectors = token_emb(token_ids)

print("Input shape: ", token_ids.shape)  # (2, 3)
print("Output shape:", vectors.shape)    # (2, 3, 8)
```

### Example 2: L2 Normalization & Vectorized Top-k Search with NumPy

```python
import numpy as np


def l2_normalize(x: np.ndarray) -> np.ndarray:
    """Normalize rows of a 2D array (or a 1D vector) to unit L2 length."""
    norms = np.linalg.norm(x, axis=-1, keepdims=True)
    return x / np.maximum(norms, 1e-12)  # prevent divide-by-zero for zero vectors


# Simulate 5 document embeddings (e.g., 4-dim toy vectors)
rng = np.random.default_rng(42)
docs = [
    "FastAPI async database pooling",
    "PostgreSQL B-tree indexing guide",
    "Sourdough bread baking recipe",
    "PyTorch GPU tensor broadcasting",
    "Python asyncio event loop tutorial",
]
doc_embeddings = l2_normalize(rng.normal(size=(len(docs), 4)).astype(np.float32))

# Make doc 0 and doc 4 intentionally close to our query for demonstration
query_vec = l2_normalize(doc_embeddings[0] * 0.8 + doc_embeddings[4] * 0.2)

# Single matrix-vector multiply computes cosine similarity for all docs!
scores = doc_embeddings @ query_vec
top_k_indices = np.argsort(scores)[::-1][:3]

for rank, idx in enumerate(top_k_indices, start=1):
    print(f"#{rank}: score={scores[idx]:.4f} | {docs[idx]}")
```

### Example 3: Batch Embedding with `sentence-transformers` (and OpenAI API Pattern)

```python
# Local embedding with batching + L2 normalization:
# pip install sentence-transformers
from sentence_transformers import SentenceTransformer
import numpy as np

model = SentenceTransformer("all-MiniLM-L6-v2")  # 384-dim embeddings

corpus = [
    "How do I reset my password?",
    "Steps to recover a forgotten login",
    "Best way to roast coffee beans",
]

# Batch encode and L2-normalize in one call
doc_vecs = model.encode(corpus, batch_size=32, normalize_embeddings=True)
query_vec = model.encode(["I forgot my account password"], normalize_embeddings=True)[0]

scores = doc_vecs @ query_vec
for idx in np.argsort(scores)[::-1]:
    print(f"{scores[idx]:.4f} -> {corpus[idx]}")
```

*(Hosted API equivalent with OpenAI SDK:)*

```python
from openai import OpenAI

client = OpenAI()
resp = client.embeddings.create(
    model="text-embedding-3-small",
    input=["How do I reset my password?", "Best way to roast coffee beans"],
    dimensions=512,  # Matryoshka truncation from 1536 -> 512!
)
vectors = [item.embedding for item in resp.data]
print("Returned vectors:", len(vectors), "dim:", len(vectors[0]))
```

---

## 6. Common Beginner Mistakes

1. **Comparing vectors from two different models:** A `text-embedding-3-small` vector and an `all-MiniLM-L6-v2` vector live in completely different coordinate systems. Even if both were 384-dim, their dot product is meaningless—always re-index if you switch embedding models.
2. **Using dot product on unnormalized vectors as if it were cosine similarity:** If one document vector has length `5.0` and another has length `0.5`, dot product will unfairly favor the longer vector unless both are L2-normalized.
3. **Forgetting to embed the query with the same preprocessing/model:** Some models (like `bge` or `nomic`) expect a prefix such as `"search_query: "` on queries and `"search_document: "` on documents.
4. **Embedding one string at a time in a `for` loop:** Calling an API or GPU model 500 times sequentially takes 20× longer than batching 50–100 texts per call.

---

## 7. Real-World Usage

- **Semantic Search & RAG (Phase 14):** Embed document chunks once at ingestion time, store them in `pgvector` / Qdrant / FAISS (*vector databases and similarity-search indexes*), and embed incoming user questions at query time to retrieve the top-`k` relevant chunks.
- **Semantic Caching:** Before calling an expensive LLM, embed the user's prompt and check if a similar question (`cosine > 0.95`) was already answered in Redis/vector cache.
- **Matryoshka Two-Stage Retrieval:** Search billions of 256-dim truncated vectors in RAM first to get the top 100 candidates, then re-score just those 100 using full 1536-dim or 3072-dim vectors.

---

## 8. Quick Cheat Sheet

- **Embedding:** Meaning represented as a dense float vector in $\mathbb{R}^d$.
- **`nn.Embedding(V, d)`:** Learnable `(V, d)` lookup table mapping Token IDs → vectors.
- **Common dims:** `384`, `768`, `1536`, `3072` (Matryoshka models allow safe prefix slicing `vec[:512]`).
- **Cosine Similarity:** $\frac{A \cdot B}{\|A\|\|B\|}$ (ranges `-1` to `+1`, measures angle).
- **L2 Normalization:** Scale vector to length `1.0` → **Dot product == Cosine similarity**.
- **Dense vs. Sparse:** Dense captures synonyms (`384–3072` dims); Sparse (BM25) captures exact keywords (`30k+` dims).
- **Contextual Embeddings:** `"bank"` gets different vectors in *"river bank"* vs. *"bank account"*.
- **NumPy Top-k:** `scores = E @ q; np.argsort(scores)[::-1][:k]`.

---

## 9. Practice Exercises

1. **Cosine vs. Dot Product Proof in Code:** Create two 3D vectors `a = np.array([1.0, 2.0, 3.0])` and `b = a * 10.0`. Compute their dot product before and after L2 normalization, and verify that after normalization `a_norm @ b_norm == 1.0`.
2. **Matryoshka Precision Test:** Using `sentence-transformers` (or random normalized vectors), slice embeddings to `[:128]` vs. full `[:384]`, re-normalize, and measure whether the top-3 search results stay in the same order.
3. **Mini Semantic Search CLI:** Write a 25-line Python script that embeds 10 short FAQ sentences, accepts a user query via `input()`, and prints the top 3 matches with their cosine similarity scores.

---

## 10. Mastery Checkpoint

- [ ] Why can't we feed raw integer Token IDs directly into linear layers without an `nn.Embedding` lookup table?
- [ ] What is the geometric difference between **cosine similarity** and **dot product**, and when are they identical?
- [ ] What does **Matryoshka Representation Learning (MRL)** let you do to a 1536-dim vector, and why does it save money?
- [ ] How do **dense** embeddings complement **sparse** BM25/TF-IDF in production search?
- [ ] Why does `"bank"` have a different embedding in *"river bank"* than in *"bank account"* inside a Transformer?

---

> **Next:** [Chapter 6: Attention Mechanism →](./ch06-attention-mechanism.md)
