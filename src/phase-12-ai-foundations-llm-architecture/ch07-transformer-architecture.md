# Chapter 7: Transformer Architecture

> **Navigation:** [← Chapter 6: Attention Mechanism](./ch06-attention-mechanism.md) | [Phase 12 Home](./README.md) | [Chapter 8: LLM Inference and Sampling →](./ch08-llm-inference-and-sampling.md)

---

## 1. Introduction

In Chapter 6, we built `MultiHeadSelfAttention`—the spotlight mechanism that lets every token look at previous tokens in parallel. But attention alone isn't an LLM! If you only stack attention layers, you have a machine that blends vectors together without any "thinking" step to transform what it gathered, no way to know word order, and no way to keep gradients alive across 32, 80, or 120 layers.

In 2017, eight Google researchers published *"Attention Is All You Need"*, introducing the **Transformer** architecture. They wrapped self-attention inside a clean, repeatable building block—combining **positional information**, **feed-forward networks (MLPs)**, **residual highway connections**, and **layer normalization**—and stacked it $N$ times.

In this chapter, you will learn how all the pieces of a modern LLM fit together: why **decoder-only** models (GPT, Claude, Llama, Gemini) beat encoder-decoder models at general intelligence, how **embeddings** and **weight tying** work, why **RoPE** replaced absolute positional encodings, how **Pre-Norm**, **RMSNorm**, **SwiGLU**, and **residual connections** stabilize deep networks, what **GQA**, **MoE**, and **FlashAttention** do for efficiency, and how to read a complete, nanoGPT-style **`TinyGPT`** implementation in PyTorch.

---

## 2. Prerequisites

- [Chapter 3: NumPy, Neural Networks and Math for LLMs](./ch03-numpy-neural-networks-and-math-for-llms.md) — `nn.Module`, `nn.Linear`, `nn.Embedding`, activation functions, and matrix shapes.
- [Chapter 4: NLP Foundations and Tokenization](./ch04-nlp-foundations-and-tokenization.md) — token IDs and vocabulary size `V`.
- [Chapter 5: Embeddings](./ch05-embeddings.md) — dense token vectors of size `d_model`.
- [Chapter 6: Attention Mechanism](./ch06-attention-mechanism.md) — `MultiHeadSelfAttention` and causal masking.

---

## 3. Simple Point-by-Point Explanations

### 3.1 Transformer Origins (*"Attention Is All You Need"*, 2017)

- **Everyday analogy:** Before 2017, translating a book meant hiring a reader to memorize sentence 1 word-by-word, whisper a summary to a writer, and repeat. The Transformer fired the sequential reader and hired a team of analysts who can read the entire page at once and cross-reference any word with any other word instantly.
- **Technical milestone:** Vaswani et al. (2017) originally designed the Transformer for **machine translation** (e.g., English → French). Their original diagram had two halves: an **Encoder** (left side, reading the English sentence) and a **Decoder** (right side, writing the French sentence).

### 3.2 Encoder vs. Decoder (BERT vs. T5 vs. GPT)

Different LLM families kept different halves of that 2017 blueprint:

| Family | Architecture | Attention Mask | Best At | Examples |
| :--- | :--- | :--- | :--- | :--- |
| **Encoder-Only** | Left half only | **Bidirectional** (every token sees every token, past & future) | Embeddings, classification, search, NER (Named Entity Recognition) | BERT, RoBERTa, `bge-large` |
| **Encoder-Decoder** | Both halves | Bidirectional encoder + Causal decoder (with cross-attention) | Translation, seq2seq (sequence-to-sequence) summarization | T5, BART, Whisper |
| **Decoder-Only** | Right half only | **Causal** (tokens only see the past + themselves) | Chat, code, reasoning, general-purpose LLMs | GPT-4, Claude, Llama 3, Gemini |

### 3.3 Why Modern LLMs Are Decoder-Only

Why did GPT, Claude, Llama, and Gemini all converge on **decoder-only**?

1. **One universal task (Next-Token Prediction):** Almost any task—translation, summarization, coding, Q&A—can be phrased as *"given everything so far, predict the next token."* You don't need a separate encoder and decoder!
2. **Maximum training efficiency per token:** In a causal decoder-only model with a 1,000-token sequence, **all 1,000 positions** produce a training loss signal at once (token 1 predicts token 2, token 2 predicts token 3, ..., token 999 predicts token 1000). Encoder models like BERT only mask ~15% of tokens per pass.
3. **Clean scaling & KV caching:** Decoder-only stacks are uniform, simple to scale to 100B+ parameters, and work naturally with **KV caching** during generation (Chapter 9).

### 3.4 Embedding Layer & Weight Tying

- **Everyday analogy:** A massive lookup dictionary where every word ID (`0` to `V - 1`) points to a unique row of `d_model` numbers describing that token's initial meaning.
- **Technical definition:**
  - `nn.Embedding(vocab_size, d_model)` is simply a matrix of shape `(V, d_model)`.
  - Given token IDs of shape `(B, T)`, indexing into this table returns vectors of shape `(B, T, d_model)`.
- **Weight Tying (Input = Output):** At the very end of the Transformer, the **LM Head** (`nn.Linear(d_model, vocab_size)`) converts the final hidden vector back into `vocab_size` scores (logits). Many models (like GPT-2 and Gemma) **tie** these two matrices together (`lm_head.weight = token_emb.weight`), cutting millions of parameters and ensuring tokens with similar input embeddings also get similar output probabilities.

### 3.5 Positional Information (Sinusoidal/Learned vs. RoPE)

Remember from Chapter 6: self-attention by itself is **order-blind** (*"dog bites man"* and *"man bites dog"* look identical without position info).

- **Absolute Positional Embeddings (2017–2020):**
  - **Sinusoidal (original 2017 paper):** Fixed sine/cosine waves added directly to token embeddings: `x = token_emb + pos_emb`.
  - **Learned (GPT-2):** An `nn.Embedding(max_seq_len, d_model)` table learned during training.
  - **Limitation:** Hard to extrapolate beyond `max_seq_len` seen in training, and absolute positions (`"I am token #42"`) matter less in language than **relative distance** (`"I am 3 words before you"`).
- **RoPE — Rotary Position Embeddings (Modern Standard: Llama, Qwen, Mistral, Gemma):**
  - **Everyday analogy:** Instead of stamping a permanent serial number (`#42`) onto a token's forehead, imagine giving every token a **clock hand**. Token 1's hand points to 1 o'clock, Token 2's to 2 o'clock, Token 3's to 3 o'clock. When two tokens compare their Queries and Keys via dot product, the result depends **only on the angle between their clock hands** (their relative distance!), never on what time of day it is.

> **Deep Dive (Optional / Skim for Now): How RoPE Works Under the Hood**
>
> Instead of adding position vectors to `x` at the input, **RoPE** rotates the **Query ($Q$)** and **Key ($K$)** vectors inside each attention layer in 2D pairs $(x_{2i}, x_{2i+1})$ by an angle $m \theta_i$, where $m$ is the token's position index and $\theta_i = 10000^{-2i/d_k}$.
>
> Because rotating $Q$ by angle $m \theta$ and $K$ by angle $n \theta$ produces a dot product $Q_m \cdot K_n$ that mathematically depends **only on $(m - n)\theta$**, RoPE naturally encodes **exact relative distance** without adding any extra learned parameters—and pairs cleanly with **KV caching** and context-length extension techniques (like YaRN).

### 3.6 Self-Attention Layers (The Communication Step)

Inside each Transformer block, **Causal Multi-Head Self-Attention** is the **communication** step: tokens talk to earlier tokens and gather relevant context into their residual stream. (We built this in Chapter 6.)

### 3.7 Feed-Forward Networks (MLP / SwiGLU — The "Thinking" Step)

- **Everyday analogy:** Attention is a **team meeting** where everyone shares notes with each other. The **Feed-Forward Network (FFN / MLP)** is each person going back to their **private desk** afterward to process those notes individually and draw conclusions.
- **Technical definition:**
  - Every token vector passes through the **same** two-layer MLP independently (no mixing between tokens!).
  - **Classic Transformer (GPT-2):** Expand from `d_model` → `4 * d_model` (`nn.Linear`), apply `GELU`, then project back down to `d_model` (`nn.Linear`).
  - **Modern LLMs (Llama 3, Mistral, Qwen — SwiGLU):** Use a gated variant called **SwiGLU**, which has three linear projections (`gate_proj`, `up_proj`, `down_proj`) with `SiLU` activation. To keep parameter count similar to a `4x` classic MLP, SwiGLU typically expands to `~2.67x` (e.g., $\frac{8}{3} d_{\text{model}}$) instead of `4x`.
  - Research shows FFNs act like **key-value fact memories** (storing world knowledge like *"Paris is the capital of France"*).

### 3.8 Residual Connections (Highway Bypass Lanes)

- **Everyday analogy:** Imagine a 96-story building where a message has to be whispered through 96 people standing in a line. By floor 96, the original message is completely garbled—and during training, gradients shrink to zero (**vanishing gradients**). Now add an **express elevator (highway bypass lane)** running straight from floor 1 to floor 96: each floor just *adds a small update* to what's already on the highway!
- **Technical definition:**
  - Instead of `x = sublayer(x)`, we write:
    $$x = x + \text{sublayer}(x)$$
  - This `x` path is called the **residual stream**. During backpropagation, gradients flow straight backward through the `+` sign untouched, allowing 100+ layer networks to train smoothly.

### 3.9 Layer Normalization (Pre-Norm vs. Post-Norm, LayerNorm vs. RMSNorm)

As numbers get added onto the residual stream across dozens of layers, they can grow too large or drift unevenly. **Normalization** keeps every token's vector well-scaled (mean ~0, unit variance).

- **LayerNorm vs. BatchNorm:** In LLMs, we normalize across the `d_model` features of **each individual token** (`LayerNorm`), never across the batch (`BatchNorm`), because sequence lengths and batch sizes vary.
- **Post-Norm vs. Pre-Norm:**
  - **Post-Norm (2017 original):** `x = Norm(x + Sublayer(x))` — normalizes *after* adding to the residual stream, which can destabilize deep models without careful learning-rate warmup *(starting with a tiny learning rate and ramping up gradually over early steps so random weights don't destabilize training)*.
  - **Pre-Norm (all modern LLMs):** `x = x + Sublayer(Norm(x))` — normalizes *before* entering the sublayer, keeping the residual highway completely clean from input to output!
- **RMSNorm (Modern Standard: Llama, Gemma, Mistral):** Drops the mean-subtraction step of `LayerNorm` and only divides by the Root Mean Square (RMS) of the vector. It gives the same training stability while being **10–15% faster** on GPUs.

### 3.10 The Transformer Block (Stacking N Times)

Put it all together and one **Decoder-Only Transformer Block** (Pre-Norm) is just two lines of residual updates:

1. `x = x + Attention(Norm1(x))`  *(tokens communicate)*
2. `x = x + MLP(Norm2(x))`        *(each token thinks)*

Modern LLMs simply stack this exact block **$N$ times** (e.g., `N = 12` for GPT-2 Small, `N = 32` for Llama-3-8B, `N = 80` for Llama-3-70B).

### 3.11 Full Forward-Pass Flow

From raw integer token IDs `(B, T)` to next-token scores `(B, T, V)`:

1. **Token Embedding (+ optional Pos Embedding):** `(B, T)` → `(B, T, d_model)`
2. **$N$ Transformer Blocks:** `(B, T, d_model)` → `(B, T, d_model)` (shape never changes inside the blocks!)
3. **Final Norm (`RMSNorm` / `LayerNorm`):** `(B, T, d_model)` → `(B, T, d_model)`
4. **LM Head (`nn.Linear(d_model, vocab_size)`):** `(B, T, d_model)` → **`(B, T, V)` logits**

### 3.12 Efficiency Variants Awareness: GQA, MoE, and FlashAttention

> **Deep Dive (Optional / Skim for Now): How Frontier Models Scale Without Melting GPUs**
>
> 1. **Grouped-Query Attention (GQA — Llama 3, Mistral, Qwen):** Like sharing one notepad across a small team of readers instead of giving every reader a separate copy. Standard Multi-Head Attention gives every Query head its own Key and Value head, which makes the **KV cache** huge during inference. **GQA** shares one Key/Value head across a *group* of Query heads (e.g., 32 Q heads share 8 KV heads). Same quality, **4x smaller KV cache**! (Extreme case: 1 KV head = **Multi-Query Attention / MQA**.)
> 2. **Mixture of Experts (MoE — Mixtral, DeepSeek-V3, GPT-4 rumors):** Like routing each token to a couple of specialist experts instead of waking up the entire network. Instead of one giant FFN that runs on every token, an MoE layer has, say, **8 or 64 smaller "expert" FFNs** and a tiny **router**. For each token, the router picks only the **top-2 experts**! Result: you can have a **47B-parameter** model (massive knowledge capacity) that only uses **13B active parameters** per token (fast inference!).
> 3. **FlashAttention:** Like doing math on a tiny fast desk (`SRAM` — ultra-fast on-chip GPU memory) in tiles instead of walking back and forth to the warehouse (`HBM` — slower main GPU memory). Not a change to the math—an **IO-aware GPU kernel** that computes exact attention in fast on-chip **SRAM** tiles instead of reading/writing the huge `(T, T)` matrix to slower **HBM (VRAM)**. Gives 2–4x speedups and makes 128k+ context windows physically possible.

---

## 4. Visual / Mental Model

### Decoder-Only Transformer Block (Pre-Norm)

```mermaid
flowchart TD
    In["Input Hidden State x: (B, T, d_model)"] --> Fork1{"Residual Split"}
    Fork1 --> N1["Norm 1 (RMSNorm / LayerNorm)"]
    N1 --> Attn["Causal Multi-Head Self-Attention"]
    Attn --> Add1["Add: x + Attn(Norm1(x))"]
    Fork1 --> Add1
    Add1 --> Fork2{"Residual Split"}
    Fork2 --> N2["Norm 2 (RMSNorm / LayerNorm)"]
    N2 --> MLP["Feed-Forward Network (MLP / SwiGLU)"]
    MLP --> Add2["Add: h + MLP(Norm2(h))"]
    Fork2 --> Add2
    Add2 --> Out["Block Output: (B, T, d_model)"]
```

### Full Forward Pass (Token IDs to Logits)

```mermaid
flowchart LR
    IDs["Token IDs: (B, T)"] --> Emb["Token + Pos Embedding: (B, T, d_model)"]
    Emb --> B1["Block 1"]
    B1 --> B2["... N Transformer Blocks ..."]
    B2 --> BN["Block N"]
    BN --> FNorm["Final Norm"]
    FNorm --> Head["LM Head Linear: (B, T, vocab_size)"]
    Head --> Logits["Logits (Raw Scores)"]
```

---

## 5. Complete Code Examples

### Example 1: Reading a Minimal GPT Implementation (`TinyGPT`, nanoGPT-style)

Every major open-weights LLM follows this exact skeleton. Read it top to bottom—you already know every single piece!

```python
import math
import torch
import torch.nn as nn
import torch.nn.functional as F


class CausalSelfAttention(nn.Module):
    def __init__(self, d_model: int, num_heads: int, max_seq_len: int):
        super().__init__()
        assert d_model % num_heads == 0
        self.num_heads = num_heads
        self.d_k = d_model // num_heads
        self.qkv_proj = nn.Linear(d_model, 3 * d_model, bias=False)
        self.out_proj = nn.Linear(d_model, d_model, bias=False)
        mask = torch.tril(torch.ones(max_seq_len, max_seq_len))
        self.register_buffer("mask", mask.view(1, 1, max_seq_len, max_seq_len))

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        B, T, C = x.shape
        qkv = self.qkv_proj(x).view(B, T, 3, self.num_heads, self.d_k)
        q, k, v = [t.transpose(1, 2) for t in qkv.unbind(dim=2)]

        scores = (q @ k.transpose(-2, -1)) / math.sqrt(self.d_k)
        scores = scores.masked_fill(self.mask[:, :, :T, :T] == 0, float("-inf"))
        weights = F.softmax(scores, dim=-1)
        out = (weights @ v).transpose(1, 2).contiguous().view(B, T, C)
        return self.out_proj(out)


class FeedForward(nn.Module):
    def __init__(self, d_model: int):
        super().__init__()
        self.net = nn.Sequential(
            nn.Linear(d_model, 4 * d_model),
            nn.GELU(),
            nn.Linear(4 * d_model, d_model),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.net(x)


class TransformerBlock(nn.Module):
    def __init__(self, d_model: int, num_heads: int, max_seq_len: int):
        super().__init__()
        self.norm1 = nn.LayerNorm(d_model)
        self.attn = CausalSelfAttention(d_model, num_heads, max_seq_len)
        self.norm2 = nn.LayerNorm(d_model)
        self.mlp = FeedForward(d_model)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        x = x + self.attn(self.norm1(x))  # Pre-Norm + Residual
        x = x + self.mlp(self.norm2(x))   # Pre-Norm + Residual
        return x


class TinyGPT(nn.Module):
    def __init__(
        self,
        vocab_size: int = 50257,
        d_model: int = 128,
        num_heads: int = 4,
        num_layers: int = 4,
        max_seq_len: int = 256,
    ):
        super().__init__()
        self.token_emb = nn.Embedding(vocab_size, d_model)
        self.pos_emb = nn.Embedding(max_seq_len, d_model)
        self.blocks = nn.ModuleList(
            [TransformerBlock(d_model, num_heads, max_seq_len) for _ in range(num_layers)]
        )
        self.final_norm = nn.LayerNorm(d_model)
        self.lm_head = nn.Linear(d_model, vocab_size, bias=False)

        # Weight tying: share weights between token_emb and lm_head
        self.lm_head.weight = self.token_emb.weight

    def forward(self, idx: torch.Tensor) -> torch.Tensor:
        B, T = idx.shape
        positions = torch.arange(T, device=idx.device)  # (T,)
        x = self.token_emb(idx) + self.pos_emb(positions)  # (B, T, d_model)

        for block in self.blocks:
            x = block(x)

        x = self.final_norm(x)
        logits = self.lm_head(x)  # (B, T, vocab_size)
        return logits


if __name__ == "__main__":
    model = TinyGPT(vocab_size=1000, d_model=64, num_heads=4, num_layers=3, max_seq_len=128)
    token_ids = torch.randint(0, 1000, (2, 16))  # batch=2, seq_len=16
    logits = model(token_ids)
    total_params = sum(p.numel() for p in model.parameters())
    print("Input shape: ", token_ids.shape)   # (2, 16)
    print("Logits shape:", logits.shape)      # (2, 16, 1000)
    print("Parameters:  ", total_params)
```

### Example 2: Comparing `LayerNorm` vs. `RMSNorm` in 10 Lines

```python
import torch
import torch.nn as nn


class SimpleRMSNorm(nn.Module):
    def __init__(self, d_model: int, eps: float = 1e-6):
        super().__init__()
        self.weight = nn.Parameter(torch.ones(d_model))
        self.eps = eps

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        rms = torch.sqrt(x.pow(2).mean(dim=-1, keepdim=True) + self.eps)
        return (x / rms) * self.weight


x = torch.randn(2, 5, 64)
ln = nn.LayerNorm(64)
rms = SimpleRMSNorm(64)
print("LayerNorm out shape:", ln(x).shape)
print("RMSNorm out shape:  ", rms(x).shape)
```

---

## 6. Common Beginner Mistakes

1. **Forgetting `self.final_norm` before `lm_head`:** In a Pre-Norm Transformer, each block adds to the unnormalized residual stream. Without a final `LayerNorm`/`RMSNorm` right before `lm_head`, the logit magnitudes grow uncontrollably with depth.
2. **Expecting the shape to change inside Transformer blocks:** Every single block takes `(B, T, d_model)` in and outputs `(B, T, d_model)`. The shape only becomes `(B, T, vocab_size)` at the very last `lm_head` projection.
3. **Confusing `max_seq_len` (context window) with `d_model` (embedding width):** `T` is how many tokens are in the prompt; `d_model` is the size of each token's vector. Changing `T` doesn't change the model's weights—unless learned absolute `pos_emb` runs out of rows (another reason RoPE is preferred!).
4. **Assuming MoE models use all their parameters on every token:** A `8x7B` MoE model (~47B total params) only activates ~13B params per token—so its *memory (VRAM)* needs match 47B, while its *compute speed* matches 13B!

---

## 7. Real-World Usage

- **Reading Hugging Face `config.json` files:** Open any model's `config.json` on Hugging Face (e.g., Llama-3-8B) and you can now read every field:
  - `vocab_size`: `128256`
  - `hidden_size` (`d_model`): `4096`
  - `num_hidden_layers` (`N`): `32`
  - `num_attention_heads`: `32`
  - `num_key_value_heads` (GQA!): `8`
  - `intermediate_size` (SwiGLU FFN width): `14336`
  - `rms_norm_eps`: `1e-05`
  - `rope_theta`: `500000.0`
- **Why this matters for FastAPI AI engineering:** Knowing `hidden_size`, `num_hidden_layers`, and `num_key_value_heads` lets you calculate exact VRAM requirements, KV-cache limits, and throughput before deploying a model.

---

## 8. Quick Cheat Sheet

- **2017 Paper:** *"Attention Is All You Need"* introduced the Transformer (Encoder + Decoder).
- **BERT / T5 / GPT:** Encoder-only (bidirectional, embeddings) / Encoder-Decoder (seq2seq) / Decoder-only (causal, modern LLMs).
- **Embedding + Weight Tying:** `token_ids (B, T)` → `(B, T, d_model)`; `lm_head` often shares weights with `token_emb`.
- **RoPE:** Rotates $Q$ and $K$ by position angles so dot products encode **relative distance**.
- **Attention + FFN:** Attention = tokens communicate; FFN (`4x` MLP / SwiGLU) = each token thinks individually.
- **Residual Connections:** `x = x + sublayer(x)` creates a gradient highway across $N$ layers.
- **Pre-Norm + RMSNorm:** Normalize *before* each sublayer; `RMSNorm` skips mean-centering for speed.
- **GQA / MoE / FlashAttention:** GQA shrinks KV cache; MoE routes each token to top-$k$ experts; FlashAttention tiles attention in GPU SRAM.

---

## 9. Practice Exercises

1. **Trace the Shapes:** In `TinyGPT` with `B=4, T=32, d_model=128, num_heads=4, vocab_size=5000`, write down the exact tensor shape after: (a) `token_emb`, (b) `qkv_proj`, (c) `q @ k^T`, (d) `FeedForward` first `nn.Linear`, and (e) `lm_head`.
2. **Swap `LayerNorm` for `SimpleRMSNorm`:** Replace `nn.LayerNorm` in `TinyGPT` with `SimpleRMSNorm` from Example 2 and verify the forward pass still outputs `(B, T, vocab_size)`.
3. **Inspect a Real `config.json`:** Look up `meta-llama/Meta-Llama-3-8B` or `Qwen/Qwen2.5-7B-Instruct` on Hugging Face and identify its `d_model`, `num_layers`, `num_attention_heads`, `num_key_value_heads` (GQA ratio), and `vocab_size`.

---

## 10. Mastery Checkpoint

- [ ] How do **encoder-only** (BERT), **encoder-decoder** (T5), and **decoder-only** (GPT/Claude/Llama) Transformers differ, and why do modern LLMs use decoder-only?
- [ ] Why does a Transformer need **positional information**, and how does **RoPE** improve on absolute positional embeddings?
- [ ] What is the distinct role of **Self-Attention** vs. the **Feed-Forward Network (MLP)** inside a Transformer block?
- [ ] How do **residual connections** (`x + sublayer(x)`) and **Pre-Norm (`RMSNorm`)** allow 100-layer Transformers to train without vanishing gradients?
- [ ] What problems do **GQA**, **MoE**, and **FlashAttention** each solve?

---

> **Next:** [Chapter 8: LLM Inference and Sampling →](./ch08-llm-inference-and-sampling.md)
