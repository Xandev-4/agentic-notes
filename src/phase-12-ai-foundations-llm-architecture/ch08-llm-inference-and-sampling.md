# Chapter 8: LLM Inference and Sampling

> **Navigation:** [← Chapter 7: Transformer Architecture](./ch07-transformer-architecture.md) | [Phase 12 Home](./README.md) | [Chapter 9: Performance Internals and Model Ecosystem →](./ch09-performance-internals-and-model-ecosystem.md)

---

## 1. Introduction

In Chapter 7, we traced a forward pass through `TinyGPT` all the way to the `lm_head`, which outputs a tensor of raw numbers called **logits**. That raises the most practical question for any AI backend engineer: **how does an LLM turn those raw numbers into actual words—and why does calling the same prompt twice sometimes give different answers?**

Understanding **inference and sampling** is where LLM theory directly meets your API parameters (`temperature`, `top_p`, `max_tokens`, `stop`, `logprobs`, and `response_format`). When your FastAPI backend streams tokens to a user, runs a classification prompt, or enforces valid JSON output, you are directly controlling the sampling pipeline.

In this chapter, you will learn what **inference** and **next-token prediction** mean, how **logits** become probabilities via **`softmax`**, the difference between **greedy decoding** and **sampling**, how **temperature**, **top-$k$**, and **top-$p$ (nucleus sampling)** shape creativity vs. precision, why **prefill** and **decode** have completely different hardware bottlenecks (**TTFT** vs. **Tokens/sec**), and how **stop sequences**, **`logprobs`**, **constrained decoding**, and **speculative decoding** work in production.

---

## 2. Prerequisites

- [Chapter 3: NumPy, Neural Networks and Math for LLMs](./ch03-numpy-neural-networks-and-math-for-llms.md) — `softmax`, logarithms, and probability distributions.
- [Chapter 4: NLP Foundations and Tokenization](./ch04-nlp-foundations-and-tokenization.md) — token IDs, vocabulary size `V`, and special tokens (`<|eos|>`).
- [Chapter 7: Transformer Architecture](./ch07-transformer-architecture.md) — forward pass producing `(B, T, V)` logits.

---

## 3. Simple Point-by-Point Explanations

### 3.1 What Is Inference?

- **Everyday analogy:** **Training** is going to medical school for years—reading textbooks, taking exams, and updating your brain (weights). **Inference** is being a doctor in the clinic—your knowledge is frozen, a patient walks in with a prompt, and you generate a diagnosis.
- **Technical definition:** Running a trained neural network forward (`torch.no_grad()` / `model.eval()`) with frozen weights to produce predictions from new input. No loss calculation, no backpropagation, no weight updates.

### 3.2 Next-Token Prediction

An LLM doesn't plan an entire paragraph in advance. At every step, it only answers **one question**:

> *"Given all tokens $t_1, t_2, \dots, t_k$ so far, what is the single most likely next token $t_{k+1}$?"*

Notice that while `TinyGPT` outputs logits of shape `(B, T, V)` during training, during inference we only care about the **last position** `logits[:, -1, :]` (shape `(B, V)`)—the prediction for what comes *after* the final token of the prompt.

### 3.3 Logits (Raw Unnormalized Scores)

- **Everyday analogy:** Before judges announce final percentages in a talent show, each judge scribbles raw scores on a notepad: contestant A gets `+12.4`, contestant B gets `+9.1`, contestant C gets `-4.7`.
- **Technical definition:** **Logits** are the raw, unnormalized output numbers from the `lm_head` linear layer—one number for **every token in the vocabulary** (e.g., `50,257` numbers in GPT-2, or `128,256` numbers in Llama 3). Logits can be positive, negative, or huge; they do **not** sum to `1.0`.

### 3.4 Probability Distributions (`softmax`)

To turn raw logits $z_i$ into a valid probability distribution (all positive, summing to `1.0`), we apply **`softmax`**:

$$P(\text{token}_i) = \frac{e^{z_i}}{\sum_{j=1}^{V} e^{z_j}}$$

- `e^z` makes every score strictly positive and amplifies differences.
- Dividing by the sum makes all `128,256` probabilities add up to **`1.0`**.
- Example for `"The capital of France is"`: `" Paris"` might get `0.94`, `" Lyon"` `0.02`, `" located"` `0.01`, and the other 128,253 tokens share `0.03`.

### 3.5 Greedy Decoding (`argmax`)

- **Rule:** Always pick the single token with the highest probability (`torch.argmax(probs)`).
- **Pros:** 100% deterministic (same prompt → same output every time) and great for factual extraction or math.
- **Cons:** Often sounds robotic, misses creative phrasing, and can get trapped in **repetitive loops** (*"I don't know what to say. I don't know what to say..."*).

### 3.6 Temperature ($T$)

**Temperature ($T$)** divides the logits *before* `softmax`:

$$P(\text{token}_i) = \text{softmax}\left(\frac{z_i}{T}\right)$$

- **Everyday analogy:** Turning a contrast knob on the probability distribution:
  - **$T = 1.0$ (Neutral):** Uses the model's raw probabilities unchanged.
  - **$T < 1.0$ (e.g., `0.2` — Focused / Conservative):** Dividing by `0.2` multiplies logits by `5x`, making `softmax` **sharper**. High-probability tokens dominate; weird tail tokens drop near zero. Great for coding, SQL, and JSON.
  - **$T > 1.0$ (e.g., `1.5` — Creative / Chaotic):** Dividing by `1.5` shrinks differences between logits, **flattening** the distribution. Unlikely tokens get a real chance. Above `2.0`, output usually turns into gibberish.
  - **$T = 0$ (API convention):** Equivalent to **greedy decoding** (`argmax`)—no randomness.

### 3.7 Top-$k$ and Top-$p$ (Nucleus Sampling)

Even with low temperature, a `128,256`-token vocabulary has tens of thousands of junk tokens with tiny probabilities (like `0.00001` each) that can occasionally get picked by bad luck. We filter the distribution *before* rolling the die:

- **Top-$k$ Sampling:** Keep only the **$k$ highest-probability tokens** (e.g., `k = 50`), zero out the rest, and re-normalize.
  - *Limitation:* `k` is fixed! When the model is 99% sure the next word is `"Paris"`, keeping 50 candidates lets 49 nonsense words in; when 100 words are genuinely plausible (brainstorming), `k = 50` cuts off half of them.
- **Top-$p$ (Nucleus Sampling):** Sort tokens from highest to lowest probability and keep the **smallest set whose cumulative probability reaches $p$** (e.g., `p = 0.90`), zeroing out the rest.
  - **Dynamic cutoff!** If `"Paris"` alone has `0.94`, the nucleus has **only 1 token** (`"Paris"`). If 20 words each have `0.05`, the nucleus automatically expands to **18 tokens**!

### 3.8 Sampling (Rolling a Weighted Die)

- **Everyday analogy:** Instead of always picking the #1 face (`argmax`), imagine a **128,256-sided weighted die** where `"Paris"` covers 94% of the die's surface and `"Lyon"` covers 2%. **Sampling** (`torch.multinomial`) rolls that weighted die once and picks whichever token lands face up.
- That single random roll is why LLMs are **non-deterministic** by default!

### 3.9 Autoregressive Generation

Once we sample 1 token (say `"Paris"`), we **append it to the end of the prompt** and run the model again to predict the *next* token (`"."`), append `"."`, and repeat in a loop until a stop condition is met. This loop—feeding each newly generated output back as input—is called **autoregressive generation**.

### 3.10 Prefill vs. Decode (TTFT vs. Tokens/sec)

From a systems/GPU perspective, generating a response has **two completely different phases**:

1. **Prefill Phase (Processing your prompt):**
   - All `1,000` prompt tokens are already known, so the GPU processes them **all in parallel** in a single massive matrix multiplication.
   - **Bottleneck:** **Compute-bound** (GPU FLOPs).
   - **Metric:** **TTFT (Time To First Token)** — how long the user stares at a blank spinner before the first word appears.
2. **Decode Phase (Generating the answer):**
   - Because of autoregressive generation, the model can only compute **1 new token per forward pass**.
   - **Bottleneck:** **Memory-bandwidth-bound** — on every single token, the GPU must load billions of model weights from VRAM into compute cores just to multiply by 1 vector!
   - **Metric:** **Tokens/sec (ITL — Inter-Token Latency)** — how fast the streamed text flows across the screen.

### 3.11 Stop Sequences and `<|eos|>`

How does the autoregressive loop know when to stop?

1. **End-of-Sequence Token (`<|eos|>` / `<|eot_id|>`):** The model itself predicts a special stop token ID.
2. **`max_tokens` limit:** Hard safety cap so a runaway loop doesn't burn your budget.
3. **Stop Sequences (`stop=["\n\n", "Observation:"]`):** Your API client or inference server watches the generated text and immediately halts (and trims) when a specific string appears—essential for **ReAct agents** so the LLM stops right before the tool output!

### 3.12 Log Probabilities (`logprobs`) from Provider APIs

When you pass `logprobs=True, top_logprobs=5` to an OpenAI-compatible API, the server returns the **natural log** of the token probabilities ($\ln(p) \le 0$):
- `logprob = 0.0` → `exp(0.0) = 100%` confidence.
- `logprob = -0.693` → `exp(-0.693) = 50%` confidence.
- **Why engineers use `logprobs`:** Measure model confidence/uncertainty, detect potential hallucinations, and build **zero-shot classifiers** (compare `P("Positive")` vs `P("Negative")` in a single forward pass!).

### 3.13 Constrained Decoding & Speculative Decoding

- **Constrained Decoding (JSON Schema / Context-Free Grammar (`CFG`) / `Outlines` / `xgrammar`):**
  - Instead of hoping the LLM outputs valid JSON, a **finite-state machine** tracks the JSON grammar at every step and masks invalid tokens' logits to **`-inf`** *before* `softmax`. If the next character *must* be `"` or `:`, no other token can ever be sampled—guaranteeing **100% schema-valid JSON**!
- **Speculative Decoding (Draft Model + Verifier):**

> **Deep Dive (Optional / Skim for Now): How Speculative Decoding Doubles Speed Without Changing Output**
>
> Remember: the **decode phase** is memory-bandwidth-bound—generating 1 token takes almost the same time as verifying 5 tokens in parallel!
>
> **Speculative Decoding** pairs a tiny, fast **draft model** (say, 1B params) with the big **target model** (say, 70B params):
> 1. The 1B draft model quickly guesses the next `5` tokens.
> 2. The 70B target model checks all `5` tokens **in one single parallel forward pass**.
> 3. Any matching tokens are accepted immediately; at the first mismatch, the 70B model samples the exact right token and discards the rest.
>
> Mathematically, this produces the **exact same probability distribution** as running the 70B model alone—just **2–3x faster**!

---

## 4. Visual / Mental Model

### Logits → Temperature → Top-k / Top-p → Sampled Token Loop

```mermaid
flowchart TD
    Prompt["Prompt Tokens"] --> Model["Transformer Forward Pass"]
    Model --> Logits["Last-Token Logits (V scores)"]
    Logits --> Temp["Divide by Temperature (z / T)"]
    Temp --> Softmax["Softmax -> Probabilities"]
    Softmax --> Filter["Top-k / Top-p Nucleus Filter"]
    Filter --> Sample["Sample (Weighted Die) or Argmax (Greedy)"]
    Sample --> Check{"Stop Token or max_tokens?"}
    Check -- "No" --> Append["Append Token to Sequence"]
    Append --> Model
    Check -- "Yes" --> Done["Return Generated Text"]
```

### Prefill vs. Decode Phases

```mermaid
flowchart LR
    P["Prefill Phase: All Prompt Tokens in Parallel"] --> B1["Compute-Bound -> Drives TTFT"]
    B1 --> D["Decode Phase: 1 Token per Step Loop"]
    D --> B2["Memory-Bandwidth-Bound -> Drives Tokens/sec"]
```

---

## 5. Complete Code Examples

### Example 1: Complete Sampling Pipeline (Greedy, Temperature, Top-$k$, Top-$p$) in PyTorch

```python
import torch
import torch.nn.functional as F


def sample_next_token(
    logits: torch.Tensor,
    temperature: float = 1.0,
    top_k: int = 0,
    top_p: float = 1.0,
) -> int:
    """Apply temperature, top-k, and top-p filtering to 1D logits (V,), then sample."""
    if temperature < 0:
        raise ValueError("temperature must be >= 0")
    if temperature == 0.0:
        return int(torch.argmax(logits).item())

    # 1. Scale logits by temperature
    scaled_logits = logits / temperature

    # 2. Top-k filtering: keep only top k logits, set others to -inf
    if top_k > 0:
        top_k = min(top_k, scaled_logits.size(-1))
        kth_value = torch.topk(scaled_logits, top_k).values[-1]
        scaled_logits = scaled_logits.masked_fill(scaled_logits < kth_value, float("-inf"))

    # 3. Top-p (nucleus) filtering: keep smallest set with cumulative prob >= top_p
    if top_p < 1.0:
        sorted_logits, sorted_indices = torch.sort(scaled_logits, descending=True)
        sorted_probs = F.softmax(sorted_logits, dim=-1)
        cumulative_probs = torch.cumsum(sorted_probs, dim=-1)

        # Remove tokens with cumulative probability above threshold (keep the 1st token above p)
        # Trace (top_p=0.9): probs=[0.5, 0.45, 0.05] -> cumsum=[0.5, 0.95, 1.0]
        #   cumsum > 0.9: [F, T, T] -> shift right & set [0]=False -> [F, F, T] (keeps 0.45!)
        sorted_remove = cumulative_probs > top_p
        sorted_remove[1:] = sorted_remove[:-1].clone()
        sorted_remove[0] = False

        indices_to_remove = sorted_indices[sorted_remove]
        scaled_logits[indices_to_remove] = float("-inf")

    # 4. Convert to probabilities and roll the weighted die
    probs = F.softmax(scaled_logits, dim=-1)
    next_token_id = torch.multinomial(probs, num_samples=1)
    return int(next_token_id.item())


if __name__ == "__main__":
    torch.manual_seed(42)
    vocab = ["Paris", "Lyon", "London", "banana", "quantum"]
    raw_logits = torch.tensor([5.0, 2.5, 1.5, -2.0, -3.0])

    print("Greedy (T=0.0):       ", vocab[sample_next_token(raw_logits, temperature=0.0)])
    print("Low Temp (T=0.3):     ", vocab[sample_next_token(raw_logits, temperature=0.3)])
    print("Top-k=2, Top-p=0.95:  ", vocab[sample_next_token(raw_logits, temperature=1.0, top_k=2, top_p=0.95)])
```

### Example 2: Autoregressive Generation Loop & `logprobs` Confidence Check

```python
import math
import torch
import torch.nn.functional as F


def generate_autoregressive(model, prompt_ids: list[int], max_new_tokens: int, eos_id: int) -> list[int]:
    """Minimal autoregressive generation loop."""
    generated = list(prompt_ids)
    with torch.no_grad():
        for _ in range(max_new_tokens):
            input_tensor = torch.tensor([generated], dtype=torch.long)  # (1, T)
            logits = model(input_tensor)                                # (1, T, V)
            next_token_logits = logits[0, -1, :]                        # (V,)
            next_id = int(torch.argmax(next_token_logits).item())
            generated.append(next_id)
            if next_id == eos_id:
                break
    return generated


# Converting API logprobs back to human-readable percentages
api_top_logprobs = {"Positive": -0.0513, "Neutral": -3.12, "Negative": -5.80}
for label, lp in api_top_logprobs.items():
    prob_pct = math.exp(lp) * 100
    print(f"{label:8s}: logprob={lp:7.4f} -> {prob_pct:5.2f}% confidence")
```

---

## 6. Common Beginner Mistakes

1. **Setting both `temperature=1.5` AND `top_p=0.1`:** `top_p=0.1` throws away almost everything except the top 1–2 tokens, completely neutralizing your high temperature! Usually, tune **either** `temperature` (keep `top_p=1.0`) **or** `top_p` (keep `temperature=1.0`).
2. **Expecting `temperature=0` to be 100% reproducible on GPU APIs:** Even with greedy `argmax`, floating-point addition order in parallel GPU kernels (and MoE routing across batches) can cause tiny tie-breaking differences across runs.
3. **Confusing `max_tokens` with context window:** `max_tokens` caps **only the generated output length**, whereas the context window caps **input prompt + generated output** combined.
4. **Assuming `stop` sequences prevent the model from thinking past them:** The model generates token-by-token until the stop string matches, then the server halts and strips the stop sequence from the returned text.

---

## 7. Real-World Usage

- **Choosing parameters by FastAPI endpoint use case:**
  - **JSON extraction / SQL / Code / Tool calling:** `temperature=0.0` (or `0.1`) + Structured Outputs (`response_format` / constrained decoding).
  - **Customer support / RAG Q&A:** `temperature=0.2`–`0.4` (grounded, consistent, slight phrasing flexibility).
  - **Brainstorming / Creative writing:** `temperature=0.8`–`1.0`, `top_p=0.95`.
- **Optimizing UX with Prefill vs. Decode:** Always enable **streaming (`stream=True`)** in user-facing endpoints so users see tokens immediately after **TTFT** rather than waiting for the entire decode phase to finish.

---

## 8. Quick Cheat Sheet

- **Inference:** Forward pass with frozen weights (`torch.no_grad()`), no backprop.
- **Logits → Softmax:** Raw vocabulary scores `(V,)` → positive probabilities summing to `1.0`.
- **Greedy (`argmax`):** Always picks #1 token; deterministic but repetitive.
- **Temperature ($T$):** $T < 1$ sharpens (focused); $T > 1$ flattens (creative); $T = 0$ is greedy.
- **Top-$k$ / Top-$p$:** Top-$k$ keeps fixed $k$ tokens; Top-$p$ keeps dynamic smallest set summing to $p$.
- **Autoregressive Loop:** Append sampled token → feed back → repeat until `<|eos|>`, `stop`, or `max_tokens`.
- **Prefill vs. Decode:** Prefill = parallel, compute-bound (**TTFT**); Decode = 1-by-1, memory-bandwidth-bound (**Tokens/sec**).
- **`logprobs`:** $\ln(P)$, useful for confidence scoring (`math.exp(logprob)`) and classification.
- **Constrained / Speculative Decoding:** Constrained = `-inf` masks invalid grammar tokens for 100% valid JSON; Speculative = fast draft model + parallel target verifier.

---

## 9. Practice Exercises

1. **Temperature Visualizer:** Using `raw_logits = torch.tensor([4.0, 2.0, 1.0, 0.0])`, print `F.softmax(raw_logits / T, dim=-1)` for `T = 0.2, 0.5, 1.0, 2.0` and observe how the probabilities shift.
2. **Dynamic Top-$p$ Test:** Call `sample_next_token` from Example 1 1,000 times on `[5.0, 4.9, 4.8, -5.0, -5.0]` with `top_p=0.9` vs. `[10.0, 1.0, 0.5, -5.0, -5.0]` with `top_p=0.9`, and count how many unique tokens get sampled in each case.
3. **Stop Sequence Trimmer:** Write a small Python function that streams tokens one by one and halts + trims the output as soon as `"\nObservation:"` appears at the end of the accumulated string.

---

## 10. Mastery Checkpoint

- [ ] What are **logits**, and how does **`softmax`** turn them into a probability distribution?
- [ ] How do **greedy decoding**, **temperature ($T$)**, **top-$k$**, and **top-$p$ (nucleus sampling)** differ?
- [ ] Why is LLM generation called **autoregressive**, and what happens during each iteration?
- [ ] Why is **prefill** compute-bound (driving **TTFT**) while **decode** is memory-bandwidth-bound (driving **Tokens/sec**)?
- [ ] How do **constrained decoding** and **speculative decoding** work at a high level?

---

> **Next:** [Chapter 9: Performance Internals and Model Ecosystem →](./ch09-performance-internals-and-model-ecosystem.md)
