# Phase 12 Capstone Project: Observable LLM Internals Experiment Suite

> **Navigation:** [← Chapter 10: LLM Limitations](./ch10-llm-limitations.md) | [Phase 12 Home](./README.md)

## Goal
Build a small Python experiment suite (scripts and/or notebooks) that makes LLM internals **observable** instead of abstract.

## Requirements Checklist
- [ ] **Tokenizer Playground:** Compare `tiktoken` vs. Hugging Face `tokenizers` on English, code, and non-English text, displaying token strings, token IDs, token counts, and estimated API cost.
- [ ] **NumPy Cosine-Similarity Search:** Generate embeddings (via `sentence-transformers` or hosted API), L2-normalize them, and run vectorized cosine-similarity search (`@` matrix multiply) from scratch in NumPy.
- [ ] **Sampling Visualizer:** Take real token `logprobs` (from an API or local Hugging Face model) and visualize how `temperature`, `top_k`, and `top_p` reshape the probability distribution and sampled tokens.
- [ ] **Local Model Comparison:** Run and compare two local models (e.g., via **Ollama** or **Hugging Face `transformers`**) on latency (TTFT & tokens/sec), RAM/VRAM usage, and output quality.
- [ ] **Stretch Goal:** Implement a tiny decoder-only transformer block (Causal Multi-Head Self-Attention + Residual + LayerNorm/RMSNorm + MLP) from scratch in PyTorch and verify tensor shapes!

---

## Suggested Project Structure
```text
llm-internals-lab/
├── pyproject.toml
├── README.md
├── src/
│   └── llm_lab/
│       ├── __init__.py
│       ├── tokenizer_playground.py
│       ├── embedding_search.py
│       ├── sampling_visualizer.py
│       ├── local_benchmark.py
│       └── tiny_transformer.py     # Stretch goal
└── tests/
    └── test_internals.py
```

---

> **Next Phase:** [Phase 13: LLM Application Engineering →](../phase-13-llm-application-engineering/README.md)
