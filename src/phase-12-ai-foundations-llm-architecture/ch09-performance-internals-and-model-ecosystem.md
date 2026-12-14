# Chapter 9: Performance Internals and Model Ecosystem

> **Navigation:** [← Chapter 8: LLM Inference and Sampling](./ch08-llm-inference-and-sampling.md) | [Phase 12 Home](./README.md) | [Chapter 10: LLM Limitations →](./ch10-llm-limitations.md)

---

## 1. Introduction

In Chapter 8, you learned *how* an LLM generates text one token at a time: prefill reads your prompt in parallel, and decode loops autoregressively to sample each next token. If you've ever wondered why a 70B model crashes your laptop with an Out-Of-Memory (OOM) error, why **output tokens cost 3–5× more than input tokens** on APIs, or how **vLLM** serves hundreds of concurrent FastAPI users without melting a GPU—this chapter explains the engineering internals behind all of it.

You'll also zoom out to map the **modern model ecosystem**: open-weight vs. proprietary models, local vs. hosted inference engines (**Ollama**, **`llama.cpp`**, **vLLM**, **SGLang**), the **Hugging Face Hub**, **multimodal** and **reasoning** models (`o1`/`o3`/`R1`), **LoRA/QLoRA** fine-tuning awareness, and practical **cost/latency/quality routing** for production AI backends.

---

## 2. Prerequisites

- [Chapter 4: NLP Foundations and Tokenization](./ch04-nlp-foundations-and-tokenization.md) — tokens, token counts, and why API pricing is per-token.
- [Chapter 6: Attention Mechanism](./ch06-attention-mechanism.md) — Query ($Q$), Key ($K$), Value ($V$), and why attention scales quadratically without caching.
- [Chapter 7: Transformer Architecture](./ch07-transformer-architecture.md) — layers, hidden dimensions, Grouped-Query Attention (GQA), and Mixture-of-Experts (MoE).
- [Chapter 8: LLM Inference and Sampling](./ch08-llm-inference-and-sampling.md) — prefill vs. decode phases and streaming tokens.

---

## 3. Simple Point-by-Point Explanations

### 3.1 Context Windows & Token Budgets

- **Everyday analogy:** Think of a **workbench** with a fixed surface area. Everything you need for the current job—your instructions, past emails, reference binders, tools, and the blank notepad you're writing on—has to fit on that bench at the same time. If it overflows, older items fall off the edge.
- **Technical definition:** A model's **context window** (e.g., `8K`, `32K`, `128K`, `1M` tokens) is the hard maximum on `input_tokens + output_tokens` it can process in a single request.
- **The 5-Part Production Token Budget:** When building a FastAPI + RAG backend, your total budget is shared across:
  1. **System Prompt:** Persona, rules, output JSON schema (`500–2,000` tokens).
  2. **Tool Definitions:** Function names, descriptions, and JSON schemas (`500–3,000` tokens).
  3. **Conversation History:** Prior user/assistant turns (`1,000–10,000+` tokens, trimmed or summarized over time).
  4. **Retrieved RAG Chunks:** Top-$k$ relevant document snippets (`2,000–8,000` tokens).
  5. **Reserved Output (`max_tokens`):** Space reserved for the model's reply (`500–4,000` tokens).

$$\text{Total Budget} = \text{System} + \text{Tools} + \text{History} + \text{RAG Chunks} + \text{Reserved Output} \le \text{Context Window}$$

### 3.2 KV Cache (Why Decode Doesn't Re-Read the Whole Book)

- **Everyday analogy (The Desk Scratchpad):** Imagine writing a 500-word essay one word at a time. Without a scratchpad, to write word #501 you would re-read words #1 through #500 from scratch, re-computing all your notes on every single word. With a **desk scratchpad** (**KV cache**), you write down your Key and Value notes for words #1–#500 *once*, and for word #501 you only compute notes for the new word and glance at your scratchpad!
- **Technical definition:** During decode, the Keys ($K$) and Values ($V$) of all previous tokens **never change** (thanks to causal masking—past tokens cannot attend to future tokens). Caching past $K$ and $V$ tensors in GPU VRAM avoids recomputing them at every step:
  - **Without KV cache:** Generating $N$ tokens requires $1 + 2 + \dots + N = O(N^2)$ attention projections.
  - **With KV cache:** Each new token only computes $Q_t, K_t, V_t$ for **1 token**, turning decode into **$O(N)$** per-token work (linear in sequence length) at the cost of extra VRAM!

> **Deep Dive (Optional / Skim for Now): The KV-Cache VRAM Formula**
>
> How much VRAM does the KV cache consume per active request? Every layer stores a `K` tensor and a `V` tensor for every token in the sequence:
>
> $$\text{KV Bytes per Token} = 2 \times n_{\text{layers}} \times n_{\text{kv\_heads}} \times d_{\text{head}} \times \text{bytes\_per\_element}$$
>
> - The factor of **`2`** is for **Key + Value**.
> - **$n_{\text{kv\_heads}}$** is why **Grouped-Query Attention (GQA)** from Chapter 7 is such a huge deal: Llama 3 8B uses `8` KV heads instead of `32` query heads, shrinking KV cache VRAM by **4×**!
> - For Llama 3 8B (`32` layers, `8` KV heads, `d_head = 128`, FP16 = `2` bytes):
>   $2 \times 32 \times 8 \times 128 \times 2 = 131,072\text{ bytes} \approx \mathbf{128\text{ KB per token}}$.
> - At a `32,768`-token context, **one** user's KV cache alone takes `32,768 × 128 KB = 4.0 GB` of VRAM! Multiply by 50 concurrent users and you see why KV cache—not model weights—often bottlenecks serving capacity.

### 3.3 Memory Requirements & Model Sizes

- **Everyday analogy:** Moving a piano into an apartment—the piano has a fixed weight (model weights), plus you need hallway clearance for movers and packing blankets (activation memory, KV cache, and CUDA framework overhead).
- **Technical rule of thumb:** Multiply the parameter count by the bytes per parameter, then add **~20% overhead** for CUDA kernels, activations, and KV cache headroom:

| Precision | Bytes / Param | 7B Model Weights | 70B Model Weights | Typical Use Case |
| :--- | :---: | :---: | :---: | :--- |
| **FP32** (Full) | `4 B` | `~28 GB` | `~280 GB` | Training master weights, CPU fallback |
| **FP16 / BF16** (Half) | `2 B` | `~14 GB` | `~140 GB` | Standard GPU inference & LoRA base (`BF16` preferred on Ampere+) |
| **INT8** (8-bit) | `1 B` | `~7 GB` | `~70 GB` | Minimal quality loss, 2× memory savings |
| **INT4** (4-bit) | `0.5 B` | `~3.5 GB` | `~35 GB` | Consumer GPUs / laptops (fits 70B on 2×24GB or 1×48GB GPU!) |

$$\text{Total VRAM} \approx (\text{Params} \times \text{Bytes per Param}) \times 1.2 + \text{KV Cache}$$

### 3.4 Quantization (`GGUF`, `GPTQ`, `AWQ`, `bitsandbytes`)

- **Everyday analogy:** Shrinking a raw 4K Blu-ray movie (`FP16`) down to a crisp 1080p stream (`INT4`). The file is **4× smaller** and streams much faster, while 99% of viewers can barely tell the difference.
- **Technical definition:** Quantization maps high-precision floating-point weights (`FP16`, 65,536+ levels) into compact low-bit integers (`INT8` = 256 levels, `INT4` = 16 levels) using scale and zero-point factors.

> **Deep Dive (Optional / Skim for Now): Choosing a Quantization Format**
>
> - **GGUF (CPU + Apple Silicon + Hybrid GPU):** The standard format for **`llama.cpp`** and **Ollama**. Supports flexible mixed-bit recipes like `Q4_K_M` or `Q8_0`, allowing you to split layers between RAM and VRAM.
> - **AWQ (Activation-Aware Weight Quantization):** Protects the top ~1% most important weights (identified by watching activation magnitudes) from aggressive rounding. Fast GPU kernels—a favorite for **vLLM** production serving.
> - **GPTQ:** Post-training 4-bit GPU quantization using calibration data and layer-wise error correction. Widely supported on Hugging Face.
> - **bitsandbytes (`NF4` / `LLM.int8()`):** On-the-fly quantization inside PyTorch/`transformers`. Essential for **QLoRA** fine-tuning on a single GPU, though slower for high-throughput serving than AWQ.

### 3.5 Latency & Throughput (And FastAPI Streaming Impact)

When measuring LLM performance, **one number is never enough**. You track four distinct metrics:

1. **TTFT (Time To First Token):** How long the user stares at a blank screen before the *first* token arrives. Dominated by the **prefill** phase (processing your entire prompt).
2. **TPOT / ITL (Time Per Output Token / Inter-Token Latency):** Milliseconds between consecutive generated tokens during **decode** (e.g., `20 ms/token` = `50 tokens/sec`, faster than human reading speed!).
3. **End-to-End Latency:** $\text{TTFT} + (\text{TPOT} \times \text{Output Tokens})$.
4. **Throughput (tokens/sec):** Total tokens generated per second across *all concurrent users* on the server (important for GPU cost efficiency).

- **Why this matters for FastAPI:** A non-streaming JSON endpoint forces the user to wait for the full End-to-End Latency (e.g., 6 seconds). By returning a `StreamingResponse` (Server-Sent Events / SSE), the user only feels **TTFT** (~0.3 seconds) and reads tokens smoothly as they arrive!

### 3.6 Batch Inference & Continuous Batching (+ PagedAttention)

- **Everyday analogy:**
  - **Static Batching (School Bus):** The bus waits until 4 kids are seated, drives all 4 to school, and **nobody can get off or board** until the kid with the farthest stop finishes. Short requests sit idle waiting for the longest generation!
  - **Continuous Batching (Subway Train):** At *every single station* (every decode token step!), finished passengers step off and new waiting passengers step right in—keeping the GPU 100% busy.
- **Technical definition:**
  - **Continuous Batching (Iteration-Level Scheduling):** Instead of batching at the *request* level, the scheduler batches at the *token iteration* level. As soon as Request A hits `<eos>`, it exits and Request D joins the batch on the very next forward pass—boosting throughput **5–10×**.
  - **PagedAttention (vLLM):** Traditional servers pre-allocated one giant contiguous VRAM block per user's max context (`32K`), wasting 60–80% of VRAM on unused padding. Inspired by OS **virtual memory paging**, PagedAttention breaks the KV cache into tiny non-contiguous **blocks** (e.g., 16 tokens each) allocated on demand—eliminating fragmentation and enabling prefix sharing!

### 3.7 GPU Memory (VRAM) Awareness & `safetensors` vs. `pickle` Security

- **VRAM vs. System RAM:** Model weights must live in **GPU VRAM** (which has ~1 TB/s bandwidth on modern GPUs) rather than CPU RAM (~50 GB/s) for fast token generation. If you exceed VRAM, inference either crashes (`CUDA out of memory`) or silently spills to CPU/RAM and slows down 10–50×.
- **`safetensors` vs. `pickle` (`.bin` / `.pt`) Security:**
  - Legacy PyTorch `.bin`/`.pt` checkpoints use Python's `pickle` module—which can execute **arbitrary Python code** upon `torch.load()`! Downloading an untrusted `.bin` model is equivalent to running an unknown `.exe`.
  - **`safetensors`** (by Hugging Face) stores pure tensor data + a JSON header with **zero code execution**, plus supports zero-copy memory mapping (`mmap`) for much faster model loading. Always prefer `.safetensors`!

### 3.8 Inference Cost: Why Output Tokens Cost 3–5× More Than Input

Ever noticed API pricing like `$0.15 / 1M input tokens` vs. `$0.60 / 1M output tokens` (or `$3` vs. `$15`)? That's not arbitrary markup—it's hardware physics:
- **Prefill (Input tokens) is Compute-Bound:** All prompt tokens are processed **in parallel** in one big General Matrix Multiply (`GEMM`). The GPU's tensor cores are 100% utilized, so processing 1,000 input tokens takes almost the same time as 100!
- **Decode (Output tokens) is Memory-Bandwidth-Bound:** Generating 1 new token reads **all model weights + the entire KV cache** from VRAM into GPU registers just to multiply a `1 × d` vector! The GPU's compute cores sit mostly idle waiting on memory bandwidth, tying up the GPU far longer per token.

### 3.9 Open-Weight vs. Proprietary Models

- **Proprietary Models** (OpenAI GPT-4o/o3, Anthropic Claude, Google Gemini): Accessed via hosted APIs. Best frontier intelligence, zero GPU ops, multimodal/tool polish—but you pay per token, send data to a third party (subject to privacy/compliance), and cannot inspect or host the weights.
- **Open-Weight Models** (Meta Llama 3/4, Qwen 2.5/3, Mistral, DeepSeek, Gemma): Weights are downloadable on Hugging Face. You control data privacy (VPC/on-prem), can fine-tune with LoRA, avoid vendor lock-in, and achieve lower unit costs at high sustained volume—at the cost of managing GPU infrastructure. *(Note: "open-weight" means weights are downloadable; license terms like Llama's acceptable use policy still apply.)*

### 3.10 Hosted vs. Local Inference (`Ollama`, `llama.cpp`, `vLLM` / `SGLang`)

| Tool | Best For | Key Strength |
| :--- | :--- | :--- |
| **`llama.cpp`** | C/C++ engine for CPUs, Apple Silicon (Metal), & edge devices | Runs GGUF models anywhere with minimal dependencies |
| **`Ollama`** | Local developer laptops & quick prototyping | Wraps `llama.cpp` with a Docker-like CLI (`ollama run llama3`) & OpenAI-compatible HTTP API |
| **`vLLM`** | Production GPU serving (high concurrency) | PagedAttention + continuous batching + OpenAI-compatible server |
| **`SGLang`** | Production GPU serving (structured/agentic workloads) | RadixAttention (automatic prefix/system-prompt KV caching) + fast JSON constrained decoding |

### 3.11 Hugging Face Hub & `transformers` Pipelines

- **Hugging Face Hub:** The "GitHub of AI"—hosts hundreds of thousands of open-weight models, tokenizers, datasets, and `model_card` benchmarks.
- **`transformers` library:** Provides `AutoTokenizer` and `AutoModelForCausalLM` for full control, plus high-level `pipeline("text-generation", model=...)` for quick 3-line prototyping. *(For production multi-user APIs, prefer **vLLM** or **SGLang** over raw `transformers` loops.)*

### 3.12 Multimodal Models (Vision, Audio, Native Multimodal)

- **Everyday analogy:** Instead of hiring a translator to describe a photo in English before handing the description to an LLM, you chop the photo into tiny **puzzle tiles** and translate each tile directly into the LLM's own vector language.
- **Technical definition:**
  - **Vision Encoders (e.g., ViT/SigLIP):** Split an image into patches (e.g., `14×14` pixels), project each patch into a **vision token** embedding, and feed those tokens straight into the LLM alongside text tokens (a single high-res image might equal `256–1,500` tokens!).
  - **Native Multimodal:** Newer models are trained end-to-end on interleaved text, image, audio, and video tokens in one unified Transformer rather than bolting on separate adapters.

### 3.13 Reasoning Models & Test-Time Compute (`o1` / `o3` / `DeepSeek-R1`)

- **Everyday analogy:** Standard LLMs answer like a trivia contestant buzzing in immediately (System 1 thinking). **Reasoning models** pause to scribble on scratch paper—trying an approach, noticing a mistake, backtracking, and double-checking—before speaking the final answer (System 2 thinking).
- **Technical definition:** Trained via Reinforcement Learning (RL) to emit hidden or visible **thinking tokens** (`<think>...</think>`) before their final response. Spending more tokens at inference time (**test-time compute**) dramatically improves math, coding, and multi-step logic—at the trade-off of higher **TTFT/latency** and **billing for thinking tokens** as output tokens!

### 3.14 Fine-Tuning Awareness (`LoRA`, `QLoRA`, `PEFT`)

- **Prompting vs. RAG vs. Fine-Tuning:**
  - Use **Prompting** to change *instructions & formatting*.
  - Use **RAG** to inject *fresh or private knowledge*.
  - Use **Fine-Tuning** to teach *consistent style, domain tone, tool-use habits, or distilled speed* (via **distillation**—training a smaller "student" model to mimic a larger "teacher" model) when prompting isn't enough.

> **Deep Dive (Optional / Skim for Now): How `PEFT`, `LoRA`, and `QLoRA` Work**
>
> - **Everyday analogy:** Attaching small sticky-note adapters onto a frozen textbook instead of reprinting the entire book.
> - **PEFT (Parameter-Efficient Fine-Tuning):** Updating all 70B weights requires massive GPU clusters. **LoRA (Low-Rank Adaptation)** freezes the original model weights and injects tiny trainable **adapter matrices** ($A$ and $B$, often `<1%` of total parameters) alongside attention/FFN layers.
> - **QLoRA:** Combines a **4-bit quantized (`NF4`) frozen base model** with **16-bit LoRA adapters**—letting you fine-tune a 7B–13B model on a single 16–24 GB consumer GPU!

### 3.15 Model Selection: Cost / Latency / Quality Routing

You don't use a sledgehammer to hang a picture frame. Production AI backends use **model routing**:
- **Tier 1 — Fast & Cheap (`gpt-4o-mini`, `gemini-flash`, `llama-3-8b`):** Classification, routing, entity extraction, simple summarization, RAG query rewriting.
- **Tier 2 — Balanced Frontier (`gpt-4o`, `claude-sonnet`, `llama-3-70b`):** General chat, complex RAG synthesis, standard code generation.
- **Tier 3 — Reasoning / Heavy (`o3`, `deepseek-r1`, `claude-opus`):** Hard debugging, architecture design, legal/financial analysis, math proofs.

---

## 4. Visual / Mental Model

### How KV Cache & Continuous Batching Work Together

```mermaid
flowchart LR
    subgraph Req["Incoming Requests (FastAPI)"]
        R1["Req A (Prefill 200 tok)"]
        R2["Req B (Decoding step 15)"]
        R3["Req C (Just finished -> exits!)"]
    end

    subgraph Sched["Continuous Batching Scheduler"]
        S1["Iteration-Level Queue"]
    end

    subgraph GPU["GPU VRAM (PagedAttention)"]
        W["Frozen Model Weights (FP16 / AWQ)"]
        KV["Paged KV Cache Blocks (16 tok/block)"]
    end

    R1 --> S1
    R2 --> S1
    S1 -->|"1 forward pass for active tokens"| W
    W <-->|"Read past K,V / Write new K,V"| KV
    W -->|"Emit 1 token per active req"| S1
    S1 -->|"Stream SSE token"| R2
```

---

## 5. Complete Code Examples

### Example 1: Context Window Token Budget & VRAM / KV-Cache Calculator

```python
from dataclasses import dataclass


@dataclass
class ModelSpec:
    name: str
    params_billions: float
    bytes_per_param: float
    num_layers: int
    num_kv_heads: int
    head_dim: int
    kv_bytes_per_elem: int = 2  # FP16/BF16 KV cache


def estimate_vram_gb(spec: ModelSpec, context_len: int, concurrent_users: int) -> dict[str, float]:
    """Estimate model weight VRAM, overhead, and total KV-cache VRAM in GB."""
    # Note: divides by 1024**3 (GiB, base-2) rather than 1000**3 (GB, base-10)
    weights_gb = (spec.params_billions * 1e9 * spec.bytes_per_param) / (1024**3)
    overhead_gb = weights_gb * 0.20

    # KV cache per token = 2 (K & V) * layers * kv_heads * head_dim * bytes
    kv_bytes_per_tok = (
        2 * spec.num_layers * spec.num_kv_heads * spec.head_dim * spec.kv_bytes_per_elem
    )
    kv_total_gb = (kv_bytes_per_tok * context_len * concurrent_users) / (1024**3)

    return {
        "weights_gb": round(weights_gb, 2),
        "overhead_gb": round(overhead_gb, 2),
        "kv_cache_gb": round(kv_total_gb, 2),
        "total_vram_gb": round(weights_gb + overhead_gb + kv_total_gb, 2),
    }


def check_token_budget(
    context_limit: int,
    system_tokens: int,
    tools_tokens: int,
    history_tokens: int,
    rag_tokens: int,
    max_output_tokens: int,
) -> int:
    """Validate that all 5 prompt components fit inside the context window."""
    used = system_tokens + tools_tokens + history_tokens + rag_tokens + max_output_tokens
    remaining = context_limit - used
    if remaining < 0:
        raise ValueError(f"Context overflow by {-remaining} tokens! Trim history or RAG chunks.")
    return remaining


if __name__ == "__main__":
    llama3_8b_fp16 = ModelSpec("Llama-3-8B-FP16", 8.0, 2.0, 32, 8, 128)
    llama3_8b_int4 = ModelSpec("Llama-3-8B-INT4", 8.0, 0.5, 32, 8, 128)

    print("FP16 (16 users @ 8K ctx):", estimate_vram_gb(llama3_8b_fp16, 8192, 16))
    print("INT4 (16 users @ 8K ctx):", estimate_vram_gb(llama3_8b_int4, 8192, 16))

    headroom = check_token_budget(
        context_limit=8192,
        system_tokens=600,
        tools_tokens=800,
        history_tokens=2000,
        rag_tokens=3000,
        max_output_tokens=1024,
    )
    print(f"Token budget OK! Headroom remaining: {headroom} tokens")
```

### Example 2: Comparing Decode Speed With vs. Without a KV Cache (Simulation)

```python
import time
import torch
import torch.nn.functional as F


def simulate_decode_no_cache(prompt_len: int, gen_tokens: int, d_model: int = 128) -> float:
    """Without KV cache: re-compute attention over all T tokens at every step -> O(N^2)."""
    t0 = time.perf_counter()
    seq = torch.randn(1, prompt_len, d_model)
    for _ in range(gen_tokens):
        # Every step recomputes Q, K, V for the entire growing sequence
        q = seq
        k = seq
        v = seq
        _ = F.scaled_dot_product_attention(q, k, v, is_causal=True)
        next_tok = torch.randn(1, 1, d_model)
        seq = torch.cat([seq, next_tok], dim=1)
    return time.perf_counter() - t0


def simulate_decode_with_cache(prompt_len: int, gen_tokens: int, d_model: int = 128) -> float:
    """With KV cache: only compute 1 new Q, K, V per step and append to cache -> O(N)."""
    t0 = time.perf_counter()
    k_cache = torch.randn(1, prompt_len, d_model)
    v_cache = torch.randn(1, prompt_len, d_model)
    for _ in range(gen_tokens):
        q_new = torch.randn(1, 1, d_model)
        k_new = torch.randn(1, 1, d_model)
        v_new = torch.randn(1, 1, d_model)
        k_cache = torch.cat([k_cache, k_new], dim=1)
        v_cache = torch.cat([v_cache, v_new], dim=1)
        _ = F.scaled_dot_product_attention(q_new, k_cache, v_cache, is_causal=False)
    return time.perf_counter() - t0


if __name__ == "__main__":
    no_cache_s = simulate_decode_no_cache(prompt_len=512, gen_tokens=200)
    with_cache_s = simulate_decode_with_cache(prompt_len=512, gen_tokens=200)
    print(f"No KV cache : {no_cache_s:.4f}s")
    print(f"With KV cache: {with_cache_s:.4f}s ({no_cache_s / max(with_cache_s, 1e-6):.1f}x faster)")
```

### Example 3: Simple Cost/Latency Model Router Pattern

```python
from typing import Literal

TaskComplexity = Literal["simple", "standard", "reasoning"]


def route_model(complexity: TaskComplexity, max_latency_ms: int) -> str:
    """Select an appropriate model tier based on task complexity and latency SLA."""
    if complexity == "simple" or max_latency_ms < 800:
        return "tier-1-fast-mini"  # e.g., gpt-4o-mini / llama-3-8b
    if complexity == "reasoning" and max_latency_ms >= 5000:
        return "tier-3-reasoning"  # e.g., o3 / deepseek-r1
    return "tier-2-balanced"       # e.g., gpt-4o / claude-sonnet / llama-3-70b


if __name__ == "__main__":
    print("Intent classification:", route_model("simple", max_latency_ms=400))
    print("RAG answer synthesis :", route_model("standard", max_latency_ms=2500))
    print("Complex SQL debug    :", route_model("reasoning", max_latency_ms=10000))
```

---

## 6. Common Beginner Mistakes

1. **Sizing GPU VRAM for weights alone:** Buying a `16 GB` GPU for a `14 GB` FP16 7B model leaves almost no room for CUDA overhead (`~20%`) and multi-user KV cache, causing immediate OOM crashes under load.
2. **Ignoring `max_tokens` in the context budget:** Sending `7,900` input tokens to an `8,192`-token model leaves only `292` tokens for the reply—causing truncated JSON or cut-off answers.
3. **Using raw `transformers.pipeline` in a FastAPI web server:** Hugging Face `pipeline()` processes one request at a time without continuous batching or PagedAttention. Under 10 concurrent users, latency skyrockets; use **vLLM**, **SGLang**, or **Ollama** instead.
4. **Loading untrusted `.bin`/`.pt` weights (`pickle`):** Downloading random legacy PyTorch checkpoints can execute malicious code on your machine. Always check for `.safetensors` files.
5. **Defaulting to a reasoning model for everything:** Using `o1`/`o3`/`R1` for simple JSON extraction wastes money on thinking tokens and adds seconds of TTFT latency for zero quality gain.

---

## 7. Real-World Usage

- **Production Self-Hosting Stack:** FastAPI backend (streaming SSE) → **vLLM** or **SGLang** running an **AWQ** 4-bit or **BF16** open-weight model with **PagedAttention** and **continuous batching** → Prometheus monitoring **TTFT**, **TPOT**, and **KV-cache utilization %**.
- **Local Development Stack:** **Ollama** (powered by `llama.cpp` + **GGUF** `Q4_K_M`) exposed on `localhost:11434` via an OpenAI-compatible client—letting you test FastAPI endpoints offline for `$0` before switching base URLs to a hosted API in production.
- **Hybrid Routing:** Many startups route 80% of traffic (classification, RAG reranking, simple Q&A) to a fast Tier-1 model and escalate only the hardest 20% to Tier-2/Tier-3 frontier models.

---

## 8. Quick Cheat Sheet

- **Token Budget:** `System + Tools + History + RAG + Reserved Output <= Context Window`.
- **KV Cache:** Caches past `K` and `V` so decode drops from $O(N^2)$ to $O(N)$ compute, trading compute for VRAM (`2 * layers * kv_heads * d_head * bytes` per token).
- **Model VRAM:** `FP32 = 4B`, `FP16/BF16 = 2B`, `INT8 = 1B`, `INT4 = 0.5B` per param, `+ ~20%` overhead + KV cache.
- **Quantization:** `GGUF` (CPU/Apple/`llama.cpp`/Ollama), `AWQ`/`GPTQ` (fast GPU/vLLM), `bitsandbytes` (PyTorch/QLoRA).
- **Latency Metrics:** `TTFT` (prefill wait), `TPOT` (decode speed per token), `Throughput` (total tok/s across users).
- **Serving Engines:** **Continuous batching** schedules at the token-step level; **PagedAttention** prevents KV-cache VRAM fragmentation.
- **Output Cost (3–5× Input):** Prefill is parallel/compute-bound; decode is sequential/memory-bandwidth-bound.
- **Security:** Prefer **`.safetensors`** (data-only) over legacy `pickle` (`.bin`/`.pt`).
- **Fine-Tuning:** **LoRA** trains tiny `<1%` adapter matrices; **QLoRA** runs LoRA atop a 4-bit base model.

---

## 9. Practice Exercises

1. **VRAM Sizing Drill:** Using Example 1, calculate the total VRAM needed to serve a **70B INT4** model (`80` layers, `8` GQA KV heads, `head_dim = 128`) for `32` concurrent users at `4,096` context length. Can it fit on a single `48 GB` GPU, or do you need `80 GB`?
2. **Quantization Trade-Off:** Inspect a model repository on Hugging Face Hub (e.g., a Qwen or Llama repo) and compare the file sizes of its `BF16` `.safetensors` files vs. a `GGUF Q4_K_M` or `AWQ` variant.
3. **TTFT vs. TPOT Measurement:** If you have Ollama running locally, send a short 20-token prompt vs. a 2,000-token prompt with `stream=True` and measure how **TTFT** changes while **TPOT** stays roughly constant.

---

## 10. Mastery Checkpoint

- [ ] What are the 5 components that share a production LLM's context window budget?
- [ ] How does the **KV cache** turn autoregressive decode from $O(N^2)$ into $O(N)$ work, and what resource does it trade off?
- [ ] Roughly how much VRAM do a **7B FP16** model and a **70B INT4** model need for weights alone?
- [ ] What is the difference between **TTFT** and **TPOT**, and why does FastAPI streaming improve perceived speed?
- [ ] How do **continuous batching** and **PagedAttention** work together to multiply GPU serving throughput?
- [ ] Why do **output tokens** typically cost 3–5× more than **input tokens** on LLM APIs?
- [ ] Why is **`.safetensors`** safer and faster than legacy PyTorch `pickle` (`.bin`/`.pt`) files?
- [ ] When should you reach for **Prompting**, **RAG**, vs. **LoRA/QLoRA** fine-tuning?

---

> **Next:** [Chapter 10: LLM Limitations →](./ch10-llm-limitations.md)
