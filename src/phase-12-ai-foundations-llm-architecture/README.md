# Phase 12: AI Foundations and LLM Architecture

**Goal:** Understand the AI concepts, math intuition, and LLM internals necessary to engineer reliable LLM-powered applications and **FastAPI** AI backends — without needing to become an ML researcher.

> **How to read this phase:** Every chapter opens with everyday analogies before exact technical & mathematical definitions, includes visual **Mermaid diagrams**, and marks heavy math/internals (calculus/backprop, RoPE, KV-cache math, LoRA) as **Deep Dive (Optional / Skim for Now)** so you build rock-solid intuition first.

---

## Chapters

| # | Chapter | What You'll Learn | Notes |
| :---: | :--- | :--- | :--- |
| 1 | [AI Landscape](./ch01-ai-landscape.md) | AI vs. ML vs. Deep Learning vs. Neural Nets vs. NLP vs. GenAI vs. LLMs, Python AI ecosystem map | [Read Chapter 1](./ch01-ai-landscape.md) |
| 2 | [Essential ML Concepts](./ch02-essential-ml-concepts.md) | Training vs. inference, supervised/unsupervised, weights/biases, loss, gradient descent, overfitting, metrics, `scikit-learn` | [Read Chapter 2](./ch02-essential-ml-concepts.md) |
| 3 | [NumPy, Neural Networks and Math for LLMs](./ch03-numpy-neural-networks-and-math-for-llms.md) | NumPy `dtype`/`shape`/`strides`, broadcasting, dot products, softmax, gradients, micrograd, PyTorch `nn.Module`, CUDA/MPS | [Read Chapter 3](./ch03-numpy-neural-networks-and-math-for-llms.md) |
| 4 | [NLP Foundations and Tokenization](./ch04-nlp-foundations-and-tokenization.md) | Vocabulary, word vs. subword tokenization, BPE, SentencePiece, token IDs, special tokens, chat templates, `tiktoken`, cost | [Read Chapter 4](./ch04-nlp-foundations-and-tokenization.md) |
| 5 | [Embeddings](./ch05-embeddings.md) | Vector representations, dimensions, semantic & cosine similarity, dot product, dense vs. contextual, `sentence-transformers`, NumPy search | [Read Chapter 5](./ch05-embeddings.md) |
| 6 | [Attention Mechanism](./ch06-attention-mechanism.md) | Why attention, Query/Key/Value, scaled dot-product, softmax, self-attention, causal masking, multi-head, 30-line PyTorch attention | [Read Chapter 6](./ch06-attention-mechanism.md) |
| 7 | [Transformer Architecture](./ch07-transformer-architecture.md) | Encoder vs. decoder-only, embeddings, RoPE/positional info, FFN, residuals, LayerNorm/RMSNorm, GQA, MoE, nanoGPT | [Read Chapter 7](./ch07-transformer-architecture.md) |
| 8 | [LLM Inference and Sampling](./ch08-llm-inference-and-sampling.md) | Next-token prediction, logits, greedy, temperature, top-k, top-p, autoregressive prefill vs. decode, stop sequences, logprobs | [Read Chapter 8](./ch08-llm-inference-and-sampling.md) |
| 9 | [Performance Internals and Model Ecosystem](./ch09-performance-internals-and-model-ecosystem.md) | Context windows, KV cache, VRAM & quantization (FP16/BF16/GGUF/AWQ), continuous batching, Ollama/vLLM, HF Hub, reasoning, LoRA/PEFT | [Read Chapter 9](./ch09-performance-internals-and-model-ecosystem.md) |
| 10 | [LLM Limitations](./ch10-llm-limitations.md) | Hallucinations, non-determinism, knowledge cutoffs, "Lost in the Middle", prompt sensitivity, reasoning, bias, prompt injection | [Read Chapter 10](./ch10-llm-limitations.md) |

---

## Capstone Project

- [Phase 12 Capstone: Observable LLM Internals Experiment Suite](./capstone-project.md)
