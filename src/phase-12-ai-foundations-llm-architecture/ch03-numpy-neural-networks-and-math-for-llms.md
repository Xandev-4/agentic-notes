# Chapter 3: NumPy, Neural Networks, and Math for LLMs

> **Navigation:** [← Chapter 2: Essential ML Concepts](./ch02-essential-ml-concepts.md) | [Phase 12 Home](./README.md) | [Chapter 4: NLP Foundations and Tokenization →](./ch04-nlp-foundations-and-tokenization.md)

---

## 1. Introduction

Everything inside an LLM—every word, every embedding, every attention score, every layer weight—is just **numbers stored in multi-dimensional arrays (tensors)** being multiplied and added together at massive scale.

If you understand:
1. How **NumPy** stores and multiplies arrays fast,
2. How **dot products, matrix multiplication, and softmax** turn raw numbers into similarities and probabilities, and
3. How **PyTorch** stacks `Linear` layers + activations and runs the 5-line training loop (`zero_grad → forward → loss → backward → step`),

then Attention (Chapter 6) and the Transformer (Chapter 7) will feel completely transparent instead of magical.

> **How to read this chapter:** Every math and neural network concept starts with a plain-English analogy. Sections marked **`Deep Dive (Optional / Skim for Now)`** (like calculus gradients, backpropagation, and building a tiny autograd engine from scratch) are there to demystify how PyTorch works under the hood—feel free to skim them on a first pass and return when you want the full "aha!" moment.

---

## 2. Prerequisites

- [Chapter 2: Essential ML Concepts](./ch02-essential-ml-concepts.md) (weights, biases, loss functions, gradient descent).
- Python classes and operator overloading (`__add__`, `__mul__`) are helpful for the optional `micrograd` section.
- Packages: `numpy`, `pandas`, `torch` (for running the PyTorch examples).

---

## 3. Simple Point-by-Point Explanations

### 3.1 NumPy Arrays: `dtype`, `shape`, and `strides` (Why 50x–100x Faster!)

- **Everyday Analogy:**
  - A **Python `list`** is like a scavenger hunt: the list holds pointers to scattered boxes in memory, and each box has a tag saying *"Hi, I'm an integer!"* To add two lists in a Python `for` loop, Python must unbox, type-check, and re-box every single element one by one.
  - A **NumPy `ndarray`** is like a **parking lot with identically sized spaces lined up side-by-side**: every car is the exact same type (`float32` = 4 bytes), packed contiguously in C memory. The CPU can blast through 8 numbers at once using **SIMD** (*Single Instruction, Multiple Data*—one CPU instruction operating on many numbers at once) vector instructions!
- **Three Core Attributes of Every NumPy Array:**
  1. **`dtype`** (Data Type): What each element is (e.g., `float32`, `float64`, `int64`, `bfloat16` in PyTorch). Smaller `dtype` = less RAM/VRAM and faster math.
  2. **`shape`**: Tuple of dimensions, e.g., `(3, 4)` means 3 rows, 4 columns.
  3. **`strides`**: How many **bytes** to jump in memory to move 1 step along each dimension! For a C-contiguous `(3, 4)` array of `float32` (4 bytes each), `strides` is `(16, 4)`:
     - Jump **4 bytes** to go to the next column.
     - Jump **16 bytes** (`4 cols × 4 bytes`) to go to the next row.
     - *Cool fact:* Transposing (`arr.T`) or slicing (`arr[::2]`) is often **O(1) zero-copy**—NumPy just changes `shape` and `strides` without copying a single byte of data!

### 3.2 Broadcasting and Vectorization

- **Vectorization:** Replacing slow Python `for` loops with whole-array operations (`a + b`, `np.dot(a, b)`) that execute in compiled C/SIMD loops.
- **Broadcasting:** NumPy's rule for operating on arrays of *different shapes* without copying memory—like adding a single tax rate (`scalar`) or a per-column bias (`shape (4,)`) to every row of a table (`shape (1000, 4)`).
- **The Broadcasting Rule (Right-to-Left):** Align shapes from the **trailing (rightmost)** dimension. Two dimensions are compatible if:
  1. They are **equal**, OR
  2. One of them is **1** (or missing, treated as 1).
  Example: `(32, 128) + (128,)` → `(32, 128) + (1, 128)` → works! `(32, 128) + (32,)` → `128 != 32` → `ValueError`! (You'd reshape `(32,)` to `(32, 1)`.)

### 3.3 A `pandas` and Jupyter Workflow for Exploration

Before feeding data into any ML model or LLM eval pipeline, engineers explore it interactively:
1. **Jupyter / IPython Notebook (`.ipynb`)** or VS Code Interactive Window: Run cells one by one, inspect shapes, plot distributions, check missing values without re-loading a 2GB file every run.
2. **`pandas.DataFrame`**: Think of it as an in-memory SQL table / Excel sheet built on top of NumPy arrays:
   - `df.head()`, `df.info()`, `df.describe()` — quick sanity check on columns, nulls, and ranges.
   - `df["label"].value_counts(normalize=True)` — spot class imbalance immediately!
   - `df.to_numpy()` — hand off clean numeric columns to `scikit-learn` or `torch`.

```python
import pandas as pd

df = pd.DataFrame({
    "tokens": [120, 450, 80, 310],
    "latency_ms": [18.5, 42.0, 12.1, 29.4],
    "label": ["ok", "ok", "timeout", "ok"],
})
print(df.describe())
print("\nClass balance:\n", df["label"].value_counts(normalize=True))
X_num = df[["tokens", "latency_ms"]].to_numpy()  # (4, 2) NumPy array for ML/PyTorch
print("\nNumPy shape:", X_num.shape)
```

### 3.4 Scalars, Vectors, and Matrices

- **Scalar (0D):** A single number (`42`, `3.14`). Shape: `()`.
- **Vector (1D):** An ordered list of numbers representing a point or direction in space (`[0.2, -0.5, 0.8]`). Shape: `(D,)`. In AI, an **embedding** of a word or sentence is just a vector!
- **Matrix (2D):** A rectangular grid of numbers (rows × columns). Shape: `(M, N)`. A batch of 32 embeddings of size 768 is a `(32, 768)` matrix.

### 3.5 Dot Products

- **Everyday Analogy:** Suppose you rate 3 movie genres `[Action, Comedy, Sci-Fi]` as `[5, 1, 4]`, and a movie's profile is `[4, 0, 5]`. How good a match is this movie? Multiply matching positions and sum: `(5×4) + (1×0) + (4×5) = 40`! High score = strong alignment.
- **Technical Definition:** For two vectors $a, b$ of the same length $D$:
  $$a \cdot b = \sum_{i=1}^{D} a_i b_i$$
- **Why It's Everywhere in LLMs:** The dot product measures **alignment / similarity** between two vectors. Attention in Transformers is literally a dot product between **Query** and **Key** vectors!

### 3.6 Matrix Multiplication (`@` and the Shape Rule)

- **Technical Definition:** Matrix multiplication `A @ B` is just **many dot products done in parallel**: every row of `A` is dot-producted with every column of `B`.
- **The Golden Shape Rule (Memorize This!):**
  $$(M, K) \;\@\; (K, N) \;\longrightarrow\; (M, N)$$
  - The **inner dimensions ($K$ and $K$) MUST match**!
  - The **outer dimensions ($M$ and $N$)** give the output shape.
- **LLM Example:** Suppose you have `batch=32` tokens, each represented by a `768`-dim vector: shape `(32, 768)`. A neural network `Linear` layer projects `768 -> 3072` using a weight matrix of shape `(768, 3072)`.
  `(32, 768) @ (768, 3072) -> (32, 3072)`.

### 3.7 Vector Similarity (Cosine Similarity vs. Dot Product)

- **Dot Product** depends on both **angle** (direction) and **length** (magnitude). A longer vector gets a bigger dot product even if it points in a slightly worse direction.
- **Cosine Similarity** ignores length and measures **pure angle** between two vectors, always between `-1` (opposite) and `+1` (identical direction):
  $$\text{cosine\_similarity}(a, b) = \frac{a \cdot b}{\|a\| \, \|b\|}$$
  where $\|a\|$ is the Euclidean length (magnitude) of vector $a$.
- **RAG Preview:** When vectors are **L2-normalized** (length = 1), `cosine_similarity(a, b) == a @ b`! That's why vector databases and Chapter 5 Embeddings use cosine similarity to find semantically similar documents.

### 3.8 Probability and Distributions

- A **probability distribution** assigns a non-negative chance to every possible outcome such that all chances **sum to 1.0 (100%)**.
- **Why LLMs Are Probabilistic:** An LLM does not pick one hard-coded word. Given `"The sky is"`, it outputs a probability distribution over its entire vocabulary (e.g., 128,000 tokens): `P("blue") = 0.72`, `P("gray") = 0.14`, `P("falling") = 0.02`, ..., summing to `1.0`.

### 3.9 Softmax (Turning Logits into Probabilities + Numerical Stability)

- **Everyday Analogy:** A neural network's final layer outputs raw, unconstrained scores called **logits** (e.g., `[2.0, 1.0, -1.0]`). Logits can be negative or huge, and they don't sum to 1. **Softmax** is the "normalizer" that turns any list of logits into clean probabilities between `0` and `1` that sum to `1.0`—while amplifying the highest scores.
- **Formula:**
  $$\text{softmax}(x_i) = \frac{e^{x_i}}{\sum_j e^{x_j}}$$
- **The Numerical Stability Trick (`- max(x)`):**
  If a logit is `1000.0`, `exp(1000)` overflows `float64` to `inf`, giving `inf / inf = NaN`!
  Because subtracting any constant $c$ from all logits cancels out in the fraction, we **always** subtract `max(x)` first:
  $$\text{softmax}(x_i) = \frac{e^{x_i - \max(x)}}{\sum_j e^{x_j - \max(x)}}$$
  Now the largest exponent is `e^0 = 1.0`, so it **never overflows**!

### 3.10 Basic Calculus and Gradients

> **Deep Dive (Optional / Skim for Now):** You do *not* need to solve integrals by hand to build LLM apps. All you need is the **intuition of a derivative**: sensitivity!

- **Everyday Analogy:** Suppose you are adjusting the hot-water knob in a shower. If turning the knob `+1 degree` makes the water `+5 degrees` hotter, the **derivative (slope)** is `5`. If turning it `+1 degree` barely changes the temperature (`+0.1`), the derivative is `0.1`.
- **Technical Definition:**
  - **Derivative ($\frac{dL}{dw}$):** *"If I nudge weight $w$ up by a tiny amount, how much does the loss $L$ change?"*
  - **Gradient ($\nabla L$):** Just a vector of all those slopes—one slope for every weight in the model! It points uphill; gradient descent steps in the **opposite** direction (`-gradient`) to go downhill.

### 3.11 Tensors and Tensor Shapes (e.g. `(batch, seq_len, d_model)`)

- **What is a Tensor?** Simply the general word for an N-dimensional array (0D scalar, 1D vector, 2D matrix, 3D/4D+ array) that can live on a GPU and track gradients.
- **The Most Important LLM Shape in This Entire Phase:**
  $$(\text{batch\_size}, \; \text{seq\_len}, \; d_{\text{model}})$$
  - `batch_size` ($B$): How many prompts/sentences are processed in parallel (e.g., `8`).
  - `seq_len` ($T$): How many tokens are in each prompt (e.g., `512`).
  - `d_model` ($C$): The embedding vector size for each token (e.g., `4096` in Llama-3-8B).
  So a tensor of shape `(8, 512, 4096)` holds 8 prompts, each 512 tokens long, where every token is a 4096-dimensional vector!

### 3.12 Neurons and Layers (`nn.Linear`)

- **A Single Neuron:** Takes an input vector $x$, computes a weighted sum plus bias ($z = w \cdot x + b$), and applies an **activation function** ($\sigma(z)$).
- **A `Linear` (Dense / Fully Connected) Layer:** Simply $N$ neurons side by side! Instead of one weight vector, it has a weight **matrix** $W$ and bias vector $b$:
  $$Y = X W^T + b$$
  In PyTorch, `nn.Linear(in_features=768, out_features=3072)` transforms any tensor of shape `(..., 768)` into `(..., 3072)`.

### 3.13 Activation Functions (`ReLU`, `GELU`, `SiLU` / `SwiGLU`)

- **Why Do We Need Activation Functions?** If you stack 100 `Linear` layers with *no* activation function, `Linear(Linear(x))` collapses mathematically into a **single** `Linear` layer! It could only ever learn straight lines. **Non-linear activations** bend the math so neural networks can learn curves, language, and reasoning.
- **Modern LLM Activations:**
  - **`ReLU(x) = max(0, x)`:** Classic, simple—keeps positive numbers, zeroes out negatives. (Downside: "dead neurons" at `x < 0` have zero gradient.)
  - **`GELU(x)` (Gaussian Error Linear Unit):** Smooth version of ReLU used in GPT-2, GPT-3, and BERT. Slightly allows small negative values before tapering to zero.
  - **`SiLU(x) = x * sigmoid(x)` (Swish) & `SwiGLU`:** Used in modern open-weights LLMs like **Llama 3, Mistral, and Qwen**. `SwiGLU` combines two linear projections where one acts as a smooth `SiLU` "gate" controlling how much of the other passes through!

### 3.14 Forward Propagation & Backpropagation (Conceptual)

- **Forward Propagation:** Data flows **left-to-right** through layers (`Input -> Linear -> GELU -> Linear -> Loss`) to produce a prediction and measure the error.
- **Backpropagation (Blame Assignment):**
  > **Deep Dive (Optional / Skim for Now):**
  - *Analogy:* A restaurant serves a terrible dish (high loss). The manager walks **backward** from the table to the kitchen: *"Waiter, was it cold? Chef, did you add too much salt? Prep cook, was the garlic burnt?"* Each person gets assigned their exact share of the blame (**chain rule** of calculus) so they know how to adjust next time.
  - *Technical Definition:* Backpropagation applies the **chain rule** backward from `loss` to every parameter:
    $$\frac{\partial L}{\partial w} = \frac{\partial L}{\partial y} \cdot \frac{\partial y}{\partial w}$$
  - PyTorch's `autograd` engine builds a **computation graph** during the forward pass and automatically computes every gradient when you call `loss.backward()`!

### 3.15 Automatic Differentiation (`micrograd`-Style Engine)

> **Deep Dive (Optional / Skim for Now):** To demystify `loss.backward()` forever, Example 2 below implements a working ~45-line **micrograd-style `Value` class** (inspired by Andrej Karpathy's `micrograd`) that tracks operations (`+`, `*`, `tanh`/`ReLU`) and runs `.backward()` using the chain rule!

### 3.16 PyTorch Tensors, `nn.Module`, and the 5-Step Training Loop

PyTorch gives you two superpowers over NumPy: **GPU acceleration** and **automatic differentiation (`autograd`)**.
Every PyTorch model inherits from `nn.Module`, defines layers in `__init__`, and defines the computation in `forward(self, x)`.

And **every PyTorch training loop**—from a 2-layer toy network to training GPT—follows the exact same 5-step rhythm:
1. `optimizer.zero_grad()` — Clear old gradients from the previous step (otherwise PyTorch accumulates/adds them!).
2. `preds = model(x)` — **Forward pass**.
3. `loss = criterion(preds, y)` — Compute **loss**.
4. `loss.backward()` — **Backpropagation** (autograd fills `.grad` on every parameter).
5. `optimizer.step()` — Update all parameters downhill (`w -= lr * w.grad`).

### 3.17 CPU, CUDA, and Apple MPS Devices (Device-Agnostic Pattern)

In real Python AI backends, your code might run on:
- **`cuda`**: NVIDIA GPU (standard in cloud servers & production).
- **`mps`**: Apple Silicon GPU (M1/M2/M3/M4 Macs).
- **`cpu`**: Standard fallback everywhere else.

**Golden Rule:** Both your **model** and your **input tensors** must live on the **same device**, or PyTorch will raise a `RuntimeError`. Always write a `get_device()` helper!

---

## 4. Visual / Mental Model

### Forward Pass vs. Backpropagation (Chain Rule Blame Assignment)

```mermaid
flowchart LR
    subgraph Forward["Forward Pass (Compute Prediction & Loss)"]
        X["Input x"] --> L1["Linear Layer (w1*x + b1)"]
        L1 --> Act["Activation (GELU / SiLU)"]
        Act --> L2["Output Linear (w2*h + b2)"]
        L2 --> Loss["Loss Function (L)"]
    end

    Loss -. "Backward Pass (loss.backward()): Send Gradients Right-to-Left" .-> L2
    L2 -. "dL/dw2, dL/dh" .-> Act
    Act -. "Chain Rule" .-> L1
    L1 -. "dL/dw1, dL/db1" .-> X
```

### LLM Tensor Shape Flow (`(batch, seq_len, d_model)`)

```mermaid
flowchart LR
    Tokens["Token IDs: (B, T)"] --> Embed["Embedding Lookup: (B, T, d_model)"]
    Embed --> Linear1["nn.Linear(d_model, 4*d_model): (B, T, 4*d_model)"]
    Linear1 --> Act["GELU / SwiGLU: (B, T, 4*d_model)"]
    Act --> Linear2["nn.Linear(4*d_model, d_model): (B, T, d_model)"]
    Linear2 --> Head["LM Head Linear(d_model, vocab_size): (B, T, vocab_size)"]
    Head --> Softmax["Softmax(dim=-1): Next-Token Probabilities"]
```

---

## 5. Complete Code Examples

### Example 1: NumPy Internals (`dtype`, `shape`, `strides`), Speed, Broadcasting, & Stable Softmax

```python
import time
import numpy as np


def numpy_fundamentals_demo() -> None:
    """Demonstrate NumPy memory layout, vectorization speed, broadcasting, and softmax."""
    # 1. dtype, shape, strides
    arr = np.arange(12, dtype=np.float32).reshape(3, 4)
    print(f"shape={arr.shape}, dtype={arr.dtype}, strides={arr.strides}")
    print(f"Transposed shape={arr.T.shape}, strides={arr.T.strides} (zero-copy!)")

    # 2. Speed comparison: Python list loop vs. NumPy vectorized dot product
    size = 1_000_000
    py_a = list(range(size))
    py_b = list(range(size))
    np_a = np.arange(size, dtype=np.float64)
    np_b = np.arange(size, dtype=np.float64)

    t0 = time.perf_counter()
    py_dot = sum(x * y for x, y in zip(py_a, py_b))
    t1 = time.perf_counter()

    np_dot = float(np_a @ np_b)
    t2 = time.perf_counter()

    py_ms = (t1 - t0) * 1000
    np_ms = (t2 - t1) * 1000
    print(f"\nDot product ({size:,} elements):")
    print(f"  Python loop : {py_ms:6.2f} ms (result={py_dot:.1e})")
    print(f"  NumPy '@'   : {np_ms:6.2f} ms (result={np_dot:.1e})")

    # 3. Broadcasting + Matrix Multiplication: (32, 8) @ (8, 4) + (4,) -> (32, 4)
    X = np.random.randn(32, 8).astype(np.float32)
    W = np.random.randn(8, 4).astype(np.float32)
    b = np.zeros(4, dtype=np.float32)
    logits = (X @ W) + b  # b of shape (4,) broadcasts across all 32 rows!
    print(f"\nLinear layer output shape: {logits.shape}")

    # 4. Numerically stable Softmax
    raw_logits = np.array([1000.0, 1001.0, 999.0])
    shifted = raw_logits - np.max(raw_logits)  # Subtract max -> [ -1.0, 0.0, -2.0 ]
    exp_vals = np.exp(shifted)
    probs = exp_vals / np.sum(exp_vals)
    print(f"\nStable Softmax of {raw_logits}: {np.round(probs, 4)} (sum={probs.sum():.1f})")


if __name__ == "__main__":
    numpy_fundamentals_demo()
```

### Example 2: `micrograd`-Style Autograd Engine from Scratch (Deep Dive)

This tiny, self-contained `Value` class shows *exactly* how PyTorch's `loss.backward()` works under the hood!

```python
class Value:
    """A scalar value that tracks its computation graph for reverse-mode autodiff."""

    def __init__(self, data: float, _children: tuple = (), _op: str = "") -> None:
        self.data = float(data)
        self.grad = 0.0
        self._backward = lambda: None
        self._prev = set(_children)
        self._op = _op

    def __add__(self, other: "Value | float") -> "Value":
        other = other if isinstance(other, Value) else Value(other)
        out = Value(self.data + other.data, (self, other), "+")

        def _backward() -> None:
            # Derivative of (a + b) wrt a is 1, wrt b is 1; += accumulates if a node is reused
            self.grad += 1.0 * out.grad
            other.grad += 1.0 * out.grad

        out._backward = _backward
        return out

    def __radd__(self, other: "Value | float") -> "Value":
        return self + other

    def __mul__(self, other: "Value | float") -> "Value":
        other = other if isinstance(other, Value) else Value(other)
        out = Value(self.data * other.data, (self, other), "*")

        def _backward() -> None:
            # Derivative of (a * b) wrt a is b, wrt b is a (chain rule!); += accumulates if reused
            self.grad += other.data * out.grad
            other.grad += self.data * out.grad

        out._backward = _backward
        return out

    def __rmul__(self, other: "Value | float") -> "Value":
        return self * other

    def relu(self) -> "Value":
        out = Value(max(0.0, self.data), (self,), "ReLU")

        def _backward() -> None:
            self.grad += (1.0 if out.data > 0 else 0.0) * out.grad

        out._backward = _backward
        return out

    def backward(self) -> None:
        """Run topological sort and apply chain rule from output back to inputs."""
        topo: list[Value] = []
        visited: set[Value] = set()

        def build_topo(v: Value) -> None:
            if v not in visited:
                visited.add(v)
                for child in v._prev:
                    build_topo(child)
                topo.append(v)

        build_topo(self)
        self.grad = 1.0  # dL/dL = 1
        # Reverse topological order ensures downstream gradients finish before upstream children
        for node in reversed(topo):
            node._backward()

    def __repr__(self) -> str:
        return f"Value(data={self.data:.4f}, grad={self.grad:.4f})"


if __name__ == "__main__":
    # Single neuron: out = ReLU(w * x + b)
    x = Value(2.0)
    w = Value(-3.0)
    b = Value(8.0)
    z = w * x + b  # (-3 * 2) + 8 = 2.0
    out = z.relu()
    out.backward()

    print("Output:", out)
    print("w.grad (expected x=2.0) :", w)
    print("b.grad (expected 1.0)   :", b)
    print("x.grad (expected w=-3.0):", x)
```

### Example 3: Device-Agnostic PyTorch `nn.Module` & Training Loop

```python
import torch
import torch.nn as nn


def get_device() -> torch.device:
    """Pick CUDA GPU, Apple MPS GPU, or CPU automatically."""
    if torch.cuda.is_available():
        return torch.device("cuda")
    if torch.backends.mps.is_available():
        return torch.device("mps")
    return torch.device("cpu")


class TinyMLP(nn.Module):
    """A 2-layer neural network using GELU (modern Transformer activation)."""

    def __init__(self, in_dim: int, hidden_dim: int, out_dim: int) -> None:
        super().__init__()
        self.net = nn.Sequential(
            nn.Linear(in_dim, hidden_dim),
            nn.GELU(),
            nn.Linear(hidden_dim, out_dim),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.net(x)


def train_pytorch_demo() -> None:
    """Run the standard 5-step PyTorch training loop."""
    torch.manual_seed(42)
    device = get_device()
    print(f"Running on device: {device}")

    # Synthetic data: learn y = 2*x1 - 3*x2 + 1
    X = torch.randn(256, 2, device=device)
    y = (2.0 * X[:, 0] - 3.0 * X[:, 1] + 1.0).unsqueeze(1)  # shape (256, 1)

    model = TinyMLP(in_dim=2, hidden_dim=16, out_dim=1).to(device)
    criterion = nn.MSELoss()
    optimizer = torch.optim.AdamW(model.parameters(), lr=0.05)  # adaptive per-weight LR + decoupled weight decay

    for epoch in range(1, 101):
        optimizer.zero_grad()       # 1. Clear old gradients
        preds = model(X)            # 2. Forward pass
        loss = criterion(preds, y)  # 3. Compute loss
        loss.backward()             # 4. Backpropagation
        optimizer.step()            # 5. Update weights

        if epoch in (1, 25, 50, 100):
            print(f"Epoch {epoch:3d} | MSE Loss = {loss.item():.4f}")


if __name__ == "__main__":
    train_pytorch_demo()
```

---

## 6. Common Beginner Mistakes

1. **Forgetting `optimizer.zero_grad()` in PyTorch:** PyTorch *accumulates* (adds) gradients by default. If you skip `zero_grad()`, gradients from previous batches pile up and training diverges.
2. **Device mismatch errors (`cpu` vs `cuda`/`mps`):** Moving `model.to(device)` but leaving input tensors `X` on CPU crashes with `Expected all tensors to be on the same device`.
3. **Unstable Softmax without `- max(x)`:** Computing `np.exp(logits) / np.sum(np.exp(logits))` directly blows up to `NaN` as soon as any logit exceeds ~709.
4. **Shape mismatches in `@`:** Trying `(32, 768) @ (32, 768)` instead of `(32, 768) @ (768, 32)`. Always check that the **inner dimensions match**!
5. **Writing Python `for` loops over NumPy arrays/PyTorch tensors:** Calling `for i in range(len(arr))` throws away NumPy's 50x–100x C/SIMD speedup.

---

## 7. Real-World Usage

Every single Transformer block inside GPT, Claude, or Llama is built directly from the primitives in this chapter:
- **Embeddings:** Lookup tables returning tensors of shape `(batch, seq_len, d_model)`.
- **Attention:** Dot products (`Q @ K.T`) → scaling → **Softmax** → weighted sum of `V`.
- **Feed-Forward Network (FFN):** Two or three `nn.Linear` layers with `GELU` or `SwiGLU` activation.
- **Serving in FastAPI:** Your inference endpoint runs `with torch.no_grad():` (disabling autograd memory overhead) on `cuda` or `mps`!

---

## 8. Quick Cheat Sheet

| Concept | Key Rule / Formula | PyTorch / NumPy Equivalent |
| :--- | :--- | :--- |
| **NumPy Memory** | Contiguous typed block; `shape` + `strides` | `arr.dtype`, `arr.shape`, `arr.strides` |
| **Matrix Multiply** | `(M, K) @ (K, N) -> (M, N)` | `A @ B` or `torch.matmul(A, B)` |
| **Cosine Similarity** | `(a @ b) / (norm(a) * norm(b))` | `F.cosine_similarity(a, b, dim=-1)` |
| **Stable Softmax** | Subtract `max(x)` before `exp(x)` | `torch.softmax(logits, dim=-1)` |
| **LLM Tensor Shape** | `(batch_size, seq_len, d_model)` | e.g. `(8, 512, 4096)` |
| **Activations** | `ReLU`, `GELU`, `SiLU`/`SwiGLU` | `nn.GELU()`, `nn.SiLU()` |
| **5-Step Loop** | `zero_grad → forward → loss → backward → step` | Standard across all PyTorch training |
| **Device Selection** | `cuda` → `mps` → `cpu` | `model.to(device)`, `x.to(device)` |

---

## 9. Practice Exercises

1. **Shape Puzzle:** Given `X` of shape `(16, 128, 768)` and a `Linear(768, 50257)` layer, what is the exact output tensor shape?
2. **Cosine Similarity Function:** Write a 4-line NumPy function `cosine_sim(a, b)` and verify that two identical vectors give `1.0`, orthogonal vectors (`[1, 0]` and `[0, 1]`) give `0.0`, and opposite vectors give `-1.0`.
3. **Extend `TinyMLP`:** In Example 3, swap `nn.GELU()` for `nn.SiLU()` and add a `with torch.no_grad():` inference check at the end to predict `x = [1.0, -2.0]` (true answer: `2(1) - 3(-2) + 1 = 9.0`).

---

## 10. Mastery Checkpoint

Before moving to Chapter 4, make sure you can answer these without peeking:
- [ ] Why are NumPy arrays 50x–100x faster than Python lists, and what do `dtype`, `shape`, and `strides` mean?
- [ ] What is the matrix multiplication shape rule `(M, K) @ (K, N)`?
- [ ] Why do we subtract `max(x)` before computing `exp(x)` in **Softmax**?
- [ ] What does `(batch, seq_len, d_model)` represent in an LLM?
- [ ] Why do neural networks need non-linear **activation functions** like `GELU` or `SiLU`?
- [ ] What are the 5 steps of the **PyTorch training loop**, and why is `zero_grad()` required?

---

> **Next:** [Chapter 4: NLP Foundations and Tokenization →](./ch04-nlp-foundations-and-tokenization.md)
