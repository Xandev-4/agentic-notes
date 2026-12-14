# Chapter 6: Attention Mechanism

> **Navigation:** [← Chapter 5: Embeddings](./ch05-embeddings.md) | [Phase 12 Home](./README.md) | [Chapter 7: Transformer Architecture →](./ch07-transformer-architecture.md)

---

## 1. Introduction

In Chapter 5, we saw that `"bank"` needs to look at nearby words like `"river"` or `"account"` to know what it means. Before 2017, neural networks read sentences **one word at a time from left to right** using **RNNs** and **LSTMs**. That created a severe bottleneck: by the time an RNN reached word #500, it had mostly forgotten word #1, and because it processed words sequentially, you couldn't parallelize training across GPUs.

The **Attention Mechanism** (popularized by *"Attention Is All You Need"*, 2017) solved both problems in one stroke. Instead of passing a fading memory down a chain, attention lets **every token look directly at every other token in parallel**, decide who is relevant, and pull in their information.

In this chapter, you will learn why attention replaced RNNs, the **Library Search analogy** for **Query, Key, and Value**, how **Scaled Dot-Product Attention** computes scores, weights, and weighted sums, why **$\sqrt{d_k}$ scaling** and **causal masking** are essential, how **self-attention** differs from **cross-attention**, why **multi-head attention** uses multiple spotlights, and how to implement `MultiHeadSelfAttention` cleanly in ~30 lines of PyTorch.

---

## 2. Prerequisites

- [Chapter 3: NumPy, Neural Networks and Math for LLMs](./ch03-numpy-neural-networks-and-math-for-llms.md) — matrix multiplication (`@`), transpose, softmax, and PyTorch `nn.Module` / `nn.Linear`.
- [Chapter 5: Embeddings](./ch05-embeddings.md) — token vectors of shape `(B, T, d)` and dot-product similarity.

---

## 3. Simple Point-by-Point Explanations

### 3.1 Why Attention Was Introduced (The RNN/LSTM Bottleneck)

- **Everyday analogy:** Reading a 20-page contract by only remembering a 1-sentence summary of everything you've read so far. By page 18, details from page 2 are blurry or lost.
- **Technical problem with RNNs/LSTMs:**
  1. **Information bottleneck:** All past context had to squeeze through a single fixed-size hidden vector $h_t$. Long-range dependencies (like a pronoun on line 50 referring to a name on line 1) faded away.
  2. **No parallelism:** Token $t$ could not be computed until token $t-1$ finished, making training on massive datasets painfully slow.
- **Attention's breakthrough:** Every token has a direct, 1-hop highway to every other token, and all tokens in a sequence are computed simultaneously via matrix multiplication.

### 3.2 Sequence Relationships

Consider the sentence: *"The **animal** didn't cross the street because **it** was too tired."*
What does `"it"` refer to? A human immediately links `"it"` → `"animal"` (not `"street"`), because `"tired"` describes animals. Attention learns to build these **sequence relationships** dynamically for every input sentence.

### 3.3 Query, Key, and Value (The Library Search Analogy)

For every token vector $x_i$, the model creates three projections using three small learned `nn.Linear` layers: **Query ($Q$)**, **Key ($K$)**, and **Value ($V$)**.

- **Everyday analogy (Searching a Library):**
  - **Query ($Q$):** The search question in your hand (*"I'm a pronoun looking for a singular noun!"*).
  - **Key ($K$):** The label on the spine of each book on the shelf (*"I am a singular noun: animal"*).
  - **Value ($V$):** The actual content inside the book that you take back to your desk if the spine label matches your query.
- **Technical definition:**
  - $Q = X W_Q$, $K = X W_K$, $V = X W_V$, each of shape `(B, T, d_k)` (per head).
  - Matching $Q$ against $K$ tells us *how much* to pay attention to each token; multiplying those weights by $V$ gathers the *actual information*.

### 3.4 Scaled Dot-Product Attention

The famous equation from *Attention Is All You Need*:

$$\text{Attention}(Q, K, V) = \text{softmax}\left(\frac{Q K^T}{\sqrt{d_k}}\right) V$$

Let's break down all 4 steps in plain English:

1. **Attention Scores ($Q K^T$):** Take the dot product between every token's Query and every token's Key. High dot product = strong match! Shape goes from `(B, T, d_k)` × `(B, d_k, T)` → `(B, T, T)` (a `T × T` grid of pairwise scores).
2. **Scale ($\div \sqrt{d_k}$):** Divide all scores by $\sqrt{d_k}$ (the square root of the head dimension).
3. **Softmax → Attention Weights:** Apply `softmax` across each row so the scores for a token are positive and **sum to `1.0`** (e.g., `0.70` on `"animal"`, `0.20` on `"tired"`, `0.10` spread across other words).
4. **Weighted Value Aggregation ($\times V$):** Multiply the attention weights by $V$. Each token's new vector is a **weighted blend** of the Values of the tokens it attended to!

> **Deep Dive (Optional / Skim for Now): Why Dividing by $\sqrt{d_k}$ Stops Softmax from Saturating**
>
> Suppose $Q$ and $K$ have entries with mean `0` and variance `1`. When you take the dot product of two vectors of length $d_k$ (say $d_k = 64$), you sum $64$ random products—so the variance of the dot product grows to **$d_k = 64$** (standard deviation $\sqrt{64} = 8$).
>
> Big numbers like `+20` and `-15` fed into `softmax` cause it to become **needle-sharp** (`[0.99999, 0.00001, ...]`). When softmax saturates like that, its **gradients shrink to near zero**, and the model stops learning! Dividing by $\sqrt{d_k}$ brings the variance right back to **`1.0`**, keeping softmax smooth and gradients healthy.

### 3.5 Self-Attention vs. Cross-Attention

- **Self-Attention:** $Q$, $K$, and $V$ all come from the **same sequence** (e.g., tokens in your prompt attending to each other). Every decoder-only LLM (GPT, Claude, Llama) uses self-attention.
- **Cross-Attention:** $Q$ comes from **one sequence** (e.g., the English decoder generating a translation), while $K$ and $V$ come from a **different sequence** (e.g., the French encoder input, or image patches in a vision-language model).

### 3.6 Causal Masking (No Peeking Into the Future!)

- **Everyday analogy:** Imagine taking a fill-in-the-blank test where the answer key is printed right next to the question. You'd get 100% in practice and learn nothing!
- **Technical definition:** During LLM training, we feed the entire sentence `"The cat sat"` at once in parallel. When predicting what comes after `"The"`, token 0 (`"The"`) **must not** be allowed to look at token 1 (`"cat"`) or token 2 (`"sat"`).
- **How it works:** We apply a **lower-triangular mask** to the `(T, T)` score matrix *before* `softmax`, setting all upper-triangular future positions (`j > i`) to **`-inf`** (`float("-inf")`). Since $e^{-\infty} = 0$, `softmax` turns every future attention weight into **exact `0.0`**.

> **Deep Dive (Optional / Skim for Now): Why `-inf` Before Softmax (and Never `0` After)?**
>
> 1. Setting a score to `0` before softmax doesn't block it—because $e^0 = 1$, which still gets a non-zero probability! Only **`-inf`** guarantees $e^{-\infty} = 0$.
> 2. Zeroing weights *after* softmax would mean the remaining allowed weights no longer sum to `1.0`. Masking with `-inf` *before* softmax keeps every row a valid probability distribution summing to `1.0`.

### 3.7 Multi-Head Attention

- **Everyday analogy:** Instead of shining one giant spotlight on a sentence, imagine **8 or 32 specialized spotlights** shining at the same time:
  - **Head 1** tracks *grammar / subject-verb agreement*.
  - **Head 2** tracks *pronoun coreference* (`"it"` → `"animal"`).
  - **Head 3** tracks *tone / negation* (`"not"` modifying `"good"`).
  - **Head 4** looks at the *previous token* for local phrasing.
- **Technical definition:** Instead of doing one big `d_model = 512` attention, we split `d_model` into `num_heads = 8` smaller heads of size `d_k = 64` (`8 × 64 = 512`). Each head runs scaled dot-product attention independently in parallel, then we concatenate all 8 outputs back into `(B, T, 512)` and pass through a final output projection `W_O`.

---

## 4. Visual / Mental Model

```mermaid
flowchart TD
    X["Input Embeddings X: (B, T, d_model)"] --> QKV["Linear Projections: Q, K, V"]
    QKV --> Split["Split into H Heads: (B, H, T, d_k)"]
    Split --> Scores["Scores = (Q @ K^T) / sqrt(d_k)"]
    Scores --> Mask["Apply Causal Mask (future -> -inf)"]
    Mask --> Softmax["Softmax -> Attention Weights (B, H, T, T)"]
    Softmax --> Weighted["Weighted Sum = Weights @ V"]
    Weighted --> Concat["Concat Heads -> (B, T, d_model)"]
    Concat --> Out["Output Linear W_O -> (B, T, d_model)"]
```

---

## 5. Complete Code Examples

### Example 1: Clean ~30-Line `MultiHeadSelfAttention` with Causal Mask in PyTorch

```python
import math
import torch
import torch.nn as nn
import torch.nn.functional as F


class MultiHeadSelfAttention(nn.Module):
    def __init__(self, d_model: int, num_heads: int, max_seq_len: int = 1024):
        super().__init__()
        assert d_model % num_heads == 0, "d_model must be divisible by num_heads"
        self.num_heads = num_heads
        self.d_k = d_model // num_heads

        # Single fused linear layer for Q, K, V, plus output projection W_O
        self.qkv_proj = nn.Linear(d_model, 3 * d_model, bias=False)
        self.out_proj = nn.Linear(d_model, d_model, bias=False)

        # Lower-triangular causal mask registered as a non-trainable buffer
        mask = torch.tril(torch.ones(max_seq_len, max_seq_len))
        self.register_buffer(
            "causal_mask", mask.view(1, 1, max_seq_len, max_seq_len)
        )  # stores a non-trainable tensor inside the module so .to(device) moves it automatically

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        B, T, C = x.shape  # (batch, seq_len, d_model)
        qkv = self.qkv_proj(x).view(B, T, 3, self.num_heads, self.d_k)
        q, k, v = qkv.unbind(dim=2)  # splits fused QKV projection into 3 tensors, each (B, T, H, d_k)
        q, k, v = q.transpose(1, 2), k.transpose(1, 2), v.transpose(1, 2)  # (B, H, T, d_k)

        # Scaled dot-product attention with causal mask
        scores = (q @ k.transpose(-2, -1)) / math.sqrt(self.d_k)  # (B, H, T, T)
        scores = scores.masked_fill(self.causal_mask[:, :, :T, :T] == 0, float("-inf"))
        weights = F.softmax(scores, dim=-1)  # (B, H, T, T)

        out = (weights @ v).transpose(1, 2).contiguous().view(B, T, C)
        return self.out_proj(out)


if __name__ == "__main__":
    attn = MultiHeadSelfAttention(d_model=64, num_heads=4)
    x = torch.randn(2, 10, 64)  # batch=2, seq_len=10, d_model=64
    y = attn(x)
    print("Input shape: ", x.shape)
    print("Output shape:", y.shape)
```

### Example 2: Inspecting the Causal Attention Weights Matrix

```python
import torch
import torch.nn.functional as F

T = 4  # 4 tokens: ["The", "cat", "sat", "down"]
raw_scores = torch.ones(T, T)  # pretend equal raw affinity everywhere
causal_mask = torch.tril(torch.ones(T, T))

masked_scores = raw_scores.masked_fill(causal_mask == 0, float("-inf"))
weights = F.softmax(masked_scores, dim=-1)

print("Causal Attention Weights (rows=queries, cols=keys):")
print(weights.numpy().round(3))
# Row 0 ("The")  -> [1.000, 0.000, 0.000, 0.000]
# Row 1 ("cat")  -> [0.500, 0.500, 0.000, 0.000]
# Row 2 ("sat")  -> [0.333, 0.333, 0.333, 0.000]
# Row 3 ("down") -> [0.250, 0.250, 0.250, 0.250]
```

---

## 6. Common Beginner Mistakes

1. **Forgetting to divide by $\sqrt{d_k}$:** For `d_k = 64` or `128`, raw dot products become huge, `softmax` collapses to one-hot spikes, and gradients vanish during training.
2. **Masking with `0` instead of `float("-inf")` before `softmax`:** `softmax([1.0, 0.0])` is `[0.73, 0.27]`—the model still leaks `27%` of the future token! Always mask with `-inf` before `softmax`.
3. **Mixing up `.transpose(1, 2)` and `.view()`:** When reshaping `(B, T, H, d_k)` back to `(B, T, C)`, you must transpose `(B, H, T, d_k)` → `(B, T, H, d_k)` **first** and call `.contiguous()` before `.view(B, T, C)`—otherwise you scramble tokens and heads together!
4. **Assuming attention alone knows word order:** Attention is **permutation-equivariant** (a bag of vectors). Without positional encodings like RoPE (covered in Chapter 7), `"dog bites man"` and `"man bites dog"` produce the exact same attention weights!

---

## 7. Real-World Usage

- **PyTorch `F.scaled_dot_product_attention` (FlashAttention):** In production PyTorch 2.x+, you rarely write the `Q @ K^T` matrix manually—calling `F.scaled_dot_product_attention(q, k, v, is_causal=True)` automatically dispatches to **FlashAttention**, which fuses the math in GPU SRAM and avoids materializing the huge $O(T^2)$ attention matrix in VRAM.
- **Quadratic Memory & Context Limits:** Because `(B, H, T, T)` grows with $T^2$, doubling sequence length `T` quadruples attention compute—which is why long-context LLM calls cost more latency (covered in Chapter 9).

---

## 8. Quick Cheat Sheet

- **Why Attention?** Eliminates RNN sequential bottleneck; gives every token direct 1-hop access to all prior tokens in parallel.
- **Q, K, V:** Query = what I'm looking for; Key = my label; Value = my content.
- **Formula:** $\text{softmax}\left(\frac{Q K^T}{\sqrt{d_k}}\right) V$.
- **$\div \sqrt{d_k}$:** Keeps dot-product variance at `1.0` so `softmax` doesn't saturate.
- **Self vs. Cross-Attention:** Self = Q, K, V from same sequence; Cross = Q from one sequence, K/V from another.
- **Causal Mask:** Lower-triangular matrix with `-inf` above diagonal → `0.0` weight on future tokens.
- **Multi-Head:** `H` parallel attention spotlights of size `d_k = d_model // H`, concatenated and projected with `W_O`.

---

## 9. Practice Exercises

1. **Variance Experiment:** In Python/PyTorch, generate random `q` and `k` tensors of shape `(1000, 128)` from `torch.randn`. Print the standard deviation of `(q * k).sum(dim=-1)` before and after dividing by `math.sqrt(128)`.
2. **Causal Mask Verification:** Modify `MultiHeadSelfAttention` in Example 1 to also return `weights`, pass in a 5-token input, and assert that `weights[:, :, i, j] == 0` for all `j > i`.
3. **FlashAttention Swap:** Replace the manual `scores` / `masked_fill` / `softmax` / `@ v` lines in Example 1 with `F.scaled_dot_product_attention(q, k, v, is_causal=True)` and verify the output shape and gradients match!

---

## 10. Mastery Checkpoint

- [ ] What two major limitations of RNNs/LSTMs did the Attention mechanism solve?
- [ ] In the Library Search analogy, what do **Query**, **Key**, and **Value** represent?
- [ ] Why do we divide $Q K^T$ by $\sqrt{d_k}$ before applying `softmax`?
- [ ] How does **causal masking** prevent a decoder-only LLM from cheating during training, and why must we use `-inf` before `softmax`?
- [ ] Why does a Transformer use **multi-head attention** instead of a single large attention head?

---

> **Next:** [Chapter 7: Transformer Architecture →](./ch07-transformer-architecture.md)
