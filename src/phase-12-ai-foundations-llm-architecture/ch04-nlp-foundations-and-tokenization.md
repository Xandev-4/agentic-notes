# Chapter 4: NLP Foundations and Tokenization

> **Navigation:** [← Chapter 3: NumPy, Neural Networks and Math for LLMs](./ch03-numpy-neural-networks-and-math-for-llms.md) | [Phase 12 Home](./README.md) | [Chapter 5: Embeddings →](./ch05-embeddings.md)

---

## 1. Introduction

Computers cannot read English, Spanish, Python, or emojis directly. Inside a neural network, everything is a **number**—specifically, floating-point tensors flowing through matrix multiplications. Before an LLM can understand your prompt or generate a reply, there must be a **translator** at the front door that converts raw text into integers, and another translator at the exit that converts integers back into readable text.

That translator is called a **tokenizer**. Understanding tokenization is not just academic theory: tokens are the **currency** of every LLM API. They determine how much you pay per request, how fast your FastAPI streaming response arrives, whether your prompt fits inside the model's context window, and even why frontier LLMs famously struggle to count the `"r"`s in `"strawberry"` or do exact multi-digit arithmetic.

In this chapter, you will learn how text is represented, how vocabularies work, why word-level and character-level tokenization fail, how **subword tokenization** (**BPE**, **Byte-Level BPE**, **SentencePiece**, and **WordPiece**) solves the trade-off, how **special tokens** and **Jinja2 chat templates** structure conversations, and how to count tokens in Python using `tiktoken` and Hugging Face `tokenizers`.

---

## 2. Prerequisites

- [Chapter 3: NumPy, Neural Networks and Math for LLMs](./ch03-numpy-neural-networks-and-math-for-llms.md) — basic familiarity with integers, arrays/tensors, and lookup tables.
- Python 3.10+ fundamentals (strings, `dict`, `list`, `collections.Counter`).
- Basic familiarity with UTF-8 encoding (strings vs. `bytes` in Python).

---

## 3. Simple Point-by-Point Explanations

### 3.1 Text Representation: From Letters to Numbers

- **Everyday analogy:** Imagine sending a secret message using a numbered codebook where `1 = "hello"` and `2 = "world"`. Your friend does not need to read English to pass the numbers along—they just look up the integers.
- **Technical definition:** Neural networks only accept numerical arrays. **Text representation** is the pipeline that turns a raw Unicode string (`str`) into a 1D sequence of integer IDs (`list[int]`), which the model's first layer then converts into vectors (covered in Chapter 5).

### 3.2 Vocabulary

- **Everyday analogy:** A **vocabulary** is the dictionary (or phrasebook) a model knows. Every entry in the dictionary has a unique page number (its **Token ID**).
- **Technical definition:** A tokenizer's **vocabulary** is a fixed, finite mapping between string/byte pieces (**tokens**) and integers (`0` to `V - 1`), where `V` is the **vocabulary size**.
  - GPT-4 (`cl100k_base`) has `V ≈ 100,277` tokens.
  - GPT-4o (`o200k_base`) has `V ≈ 200,019` tokens.
  - Llama 3 has `V = 128,256` tokens.
- **Why `V` matters:** The model's final output layer predicts a probability for *every* item in the vocabulary. A huge `V` makes that final layer expensive; a tiny `V` makes sequences very long.

### 3.3 Word-Level vs. Character-Level Tokenization

Before subwords, engineers tried two extremes—and both had fatal flaws:

1. **Word-Level Tokenization:** Split text on spaces and punctuation (`"Hello, world!"` → `["Hello", ",", "world", "!"]`).
   - **Why it breaks (OOV / Unknown words):** Human language has millions of words, typos (`"helo"`), code identifiers (`"getUserById"`), and new slang. If a word isn't in the fixed vocabulary, the tokenizer replaces it with `<UNK>` (Unknown). The model becomes completely blind to rare names, URLs, and typos!
   - **Vocabulary explosion:** Even storing 500,000 words still misses `"unbelievable-ish"` or `"FastAPI_v2"`.
2. **Character-Level Tokenization:** Every character (`"a"`, `"b"`, `"!"`, `" "`) is a token.
   - **Pros:** Tiny vocabulary (`~100–300` tokens for English ASCII), zero `<UNK>` tokens.
   - **Why it breaks:** Sequences become **5× to 10× longer**. A 500-word essay becomes ~3,000 tokens. Because Transformer attention cost grows quadratically ($O(N^2)$—doubling input length $N$ quadruples the pairwise comparisons) with sequence length $N$, character-level models are painfully slow and waste context window capacity just spelling out common words like `"the"`.

| Strategy | Vocab Size (`V`) | Sequence Length | Handles Unknown Words (OOV)? |
| :--- | :--- | :--- | :--- |
| **Word-level** | Huge (100k–1M+) | Short | No (`<UNK>` loses information) |
| **Character-level** | Tiny (~256) | Very Long | Yes |
| **Subword (BPE / SentencePiece)** | **Sweet Spot (32k–200k)** | **Short-to-Medium** | **Yes (falls back to bytes/chars)** |

### 3.4 Subword Tokenization

- **Everyday analogy:** Think of LEGO bricks. Common words like `"apple"` or `"function"` get their own single pre-built brick. Rare or new words like `"unbelievability"` are snapped together from smaller common bricks: `["un", "believ", "ability"]`.
- **Technical definition:** **Subword tokenization** keeps frequent whole words as single tokens, splits rare words into meaningful pieces, and falls back to individual characters or raw UTF-8 bytes for anything never seen before. Every possible string can be represented without `<UNK>`.

### 3.5 BPE (Byte Pair Encoding) and Byte-Level BPE

- **Everyday analogy:** Imagine you are texting a friend and notice you type `"th"` together 1,000 times a day. You invent a shortcut symbol `X = "th"`. Next, you notice `"X" + "e"` appears everywhere, so you invent `Y = "the"`. Keep repeating this for the most frequent adjacent pairs, and you compress the whole language!
- **Technical definition:** **Byte Pair Encoding (BPE)** starts with a base vocabulary of individual characters (or bytes) and iteratively merges the **most frequent adjacent pair** of tokens into a new token until the desired vocabulary size `V` is reached.

> **Deep Dive (Optional / Skim for Now): Step-by-Step BPE Merge Example**
>
> Suppose our tiny training corpus has 4 words with their counts:
> `{"low": 5, "lower": 2, "newest": 6, "widest": 3}`
>
> 1. **Start with characters** (plus an end-of-word marker `_` or space):
>    - `l o w _` (5)
>    - `l o w e r _` (2)
>    - `n e w e s t _` (6)
>    - `w i d e s t _` (3)
> 2. **Count adjacent pairs:**
>    - `("e", "s")` appears in `newest` (6) + `widest` (3) = **9 times** (highest!)
>    - `("s", "t")` = 9 times, `("t", "_")` = 9 times, `("l", "o")` = 7 times, `("o", "w")` = 7 times.
> 3. **Merge #1:** Merge `("e", "s")` → `"es"`. Now `newest` is `n e w es t _`.
> 4. **Merge #2:** Next highest pair is `("es", "t")` (9 times) → `"est"`. Now `newest` is `n e w est _`, and `widest` is `w i d est _`.
> 5. **Merge #3:** Next highest pair is `("est", "_")` (9 times) → `"est_"`.
> 6. **Merge #4:** Next highest pair is `("l", "o")` (7 times) → `"lo"`, then `("lo", "w")` → `"low"`.
>
> After just a few merges, common suffixes like `"est_"` and roots like `"low"` become single tokens! When tokenizing a **new** word like `"lowest"`, the tokenizer applies the learned merge rules in order and produces `["low", "est_"]`—zero `<UNK>` needed.

- **Byte-Level BPE (used by GPT-2, GPT-3.5, GPT-4, Llama 3):** Instead of starting from Unicode characters (of which there are >140,000, including every emoji and script), **Byte-Level BPE** converts any string to raw **UTF-8 bytes** first. Because a byte only has **256** possible values (`0–255`), the base vocabulary is guaranteed to be tiny (256 tokens) and can encode **any** text, emoji, or binary-like symbol in the universe with zero `<UNK>` tokens.

### 3.6 SentencePiece and WordPiece Awareness

- **WordPiece (used by BERT):** Very similar to BPE, except instead of merging the *most frequent* pair, it merges the pair that maximizes the **likelihood** of the training data (roughly: pairs that appear together much more often than by chance). Uses `##` to mark continuation subwords (e.g., `["play", "##ing"]`).
- **SentencePiece (used by Gemma, Mistral, T5, older Llama):** A language-agnostic tokenizer library that treats the input as a **raw Unicode stream** (including spaces!) without requiring language-specific pre-splitting on whitespace. It represents spaces explicitly with a special underscore symbol `▁` (U+2581), e.g., `"Hello world"` → `["▁Hello", "▁world"]`. This makes it work cleanly for languages without spaces like Japanese and Chinese, and makes detokenization (`"".join(tokens).replace("▁", " ")`) lossless.

### 3.7 Token IDs

- Once text is split into subword tokens, each token string is mapped to its integer **Token ID** from the vocabulary table:
  - `"Hello"` → `9906`
  - `" world"` → `1917` (note the leading space is *part* of the token!)
  - `"!"` → `0`
- **Detokenization** is the exact reverse: look up each integer ID in the vocabulary and concatenate the pieces back into a UTF-8 string.

### 3.8 Special Tokens

Models need control signals that are **not** ordinary words—like "start of conversation" or "the assistant is done talking." **Special tokens** are reserved IDs in the vocabulary that are never split by BPE:

- `<|bos|>` (Beginning of Sequence, e.g., `<s>` or `<|begin_of_text|>`): Marks the start of a document or prompt.
- `<|eos|>` (End of Sequence, e.g., `</s>` or `<|end_of_text|>`): Signals the model to **stop generating**. Without it, an LLM would ramble forever up to the context limit.
- `<|pad|>` (Padding token): Fills shorter sequences in a batch so all rows in a matrix have the same length. (Masked out during attention so padding doesn't affect predictions.)
- `<|im_start|>` / `<|im_end|>` (ChatML delimiters): Mark where a specific role (`system`, `user`, `assistant`) begins and ends.
- `<|endoftext|>`: OpenAI's classic document/turn boundary token.

### 3.9 Chat Templates (Jinja2)

- **Everyday analogy:** If you hand an actor a script, you don't just mash everyone's lines into one paragraph—you write `DIRECTOR: ...`, `ALICE: ...`, `BOB: ...`. A **chat template** formats your list of `{"role": ..., "content": ...}` JSON messages into a single structured script for the LLM.
- **Technical definition:** Under the hood, Chat APIs do **not** feed JSON arrays directly into the Transformer. They use a **Jinja2 template** (stored in `tokenizer_config.json` on Hugging Face) to render `messages` into one flat string with special tokens, and then tokenize that string into Token IDs.
- For example, ChatML-style formatting turns:
  `[{"role": "system", "content": "Be brief."}, {"role": "user", "content": "Hi!"}]`
  into:
  ```text
  <|im_start|>system
  Be brief.<|im_end|>
  <|im_start|>user
  Hi!<|im_end|>
  <|im_start|>assistant
  ```
  Notice the trailing `<|im_start|>assistant\n`—that cues the model to start generating the assistant's reply!

### 3.10 Why Tokens Drive Cost, Latency, and Context Limits (and LLM Quirks!)

1. **API Pricing:** Providers bill per **1M input tokens** and **1M output tokens** (output tokens are typically 3×–5× more expensive because decoding generates one token at a time).
2. **Latency:** Time-to-First-Token (TTFT) scales with input tokens; total generation time scales linearly with output tokens.
3. **Context Limits:** A `128k` context window means `128,000` tokens (input + output combined), **not** 128,000 words.
   - Rule of thumb for English: **1 token ≈ 0.75 words** (or **100 tokens ≈ 75 words**, **1 token ≈ 4 characters**).
   - Non-English text and dense JSON/code often use *more* tokens per word (sometimes 2–3× more!).
4. **Why LLMs struggle to count `"r"`s in `"strawberry"` or do exact arithmetic:**
   - The model **never sees the individual letters** `s-t-r-a-w-b-e-r-r-y`! In `cl100k_base`, `"strawberry"` is tokenized into `["str", "aw", "berry"]` (just 3 opaque integers: `[496, 675, 15717]`). Asking an LLM how many `"r"`s are in token `15717` is like asking you how many curves are in a Chinese character you only memorized as a whole symbol.
   - Similarly, `"123456"` might split into `["123", "456"]`, while `"1234567"` splits into `["1234", "567"]`—inconsistent digit grouping breaks positional arithmetic unless the model uses tool calling (Python) or chain-of-thought.

---

## 4. Visual / Mental Model

```mermaid
flowchart LR
    A["Raw Text: 'Hi, strawberry!'"] --> B["Pre-tokenization & UTF-8 Bytes"]
    B --> C["Subword Tokens: ['Hi', ',', ' str', 'aw', 'berry', '!']"]
    C --> D["Vocab Lookup -> Token IDs: [13347, 11, 1456, 675, 15717, 0]"]
    E["Messages JSON: system + user"] --> F["Jinja2 Chat Template + Special Tokens"]
    F --> D
    D --> G["LLM Input Tensor (int64)"]
```

---

## 5. Complete Code Examples

### Example 1: Counting Tokens and Inspecting Token Splits with `tiktoken`

```python
import tiktoken

# Load the tokenizer used by GPT-4o (o200k_base) or GPT-4 (cl100k_base)
enc = tiktoken.get_encoding("cl100k_base")

samples = [
    "Hello, world!",
    "strawberry",
    "FastAPI_v2_endpoint",
    "1234567890",
]

for text in samples:
    token_ids = enc.encode(text)
    pieces = [enc.decode_single_token_bytes(tid).decode("utf-8", errors="replace") for tid in token_ids]
    print(f"Text: {text!r:24} | Count: {len(token_ids):2} | Pieces: {pieces} | IDs: {token_ids}")
```

### Example 2: Counting Tokens and Applying Chat Templates with Hugging Face `tokenizers` / `transformers`

```python
from tokenizers import Tokenizer
from tokenizers.models import BPE
from tokenizers.pre_tokenizers import ByteLevel
from tokenizers.trainers import BpeTrainer

# Train a tiny Byte-Level BPE tokenizer from scratch on a mini corpus
corpus = [
    "low lower lowest",
    "newest widest",
    "FastAPI makes Python APIs fast",
]

tokenizer = Tokenizer(BPE(unk_token="<|unk|>"))  # unk_token required by BPE API even with byte-level fallback
tokenizer.pre_tokenizer = ByteLevel(add_prefix_space=False)
trainer = BpeTrainer(
    vocab_size=100,
    special_tokens=["<|bos|>", "<|eos|>", "<|pad|>", "<|unk|>"],
)
tokenizer.train_from_iterator(corpus, trainer=trainer)

encoded = tokenizer.encode("lowest FastAPI")
print("Tokens:", encoded.tokens)
print("IDs:   ", encoded.ids)
```

### Example 3: Rendering a ChatML-Style Template with Jinja2

```python
from jinja2 import Template

CHATML_TEMPLATE = """{% for msg in messages %}<|im_start|>{{ msg.role }}
{{ msg.content }}<|im_end|>
{% endfor %}{% if add_generation_prompt %}<|im_start|>assistant
{% endif %}"""

messages = [
    {"role": "system", "content": "You are a concise Python assistant."},
    {"role": "user", "content": "What is a token?"},
]

rendered = Template(CHATML_TEMPLATE).render(
    messages=messages,
    add_generation_prompt=True,
)
print(rendered)
```

---

## 6. Common Beginner Mistakes

1. **Assuming 1 word = 1 token:** Leading spaces, punctuation, CamelCase, JSON braces, and non-English characters all add extra tokens. Always measure with `tiktoken` or the model's actual tokenizer before enforcing budget limits.
2. **Splitting text by `len(text.split())` to enforce context limits:** A JSON payload with lots of punctuation or minified code can have 3× more tokens than whitespace-separated words.
3. **Forgetting chat template overhead:** Every message adds ~4–7 special/role tokens (`<|im_start|>`, role name, newline, `<|im_end|>`). If you send 50 tiny turns, template overhead adds up fast.
4. **Treating `"apple"` and `" apple"` as the same token:** In Byte-Level BPE, the leading space is glued to the word. `"apple"` and `" apple"` have completely different Token IDs!

---

## 7. Real-World Usage

- **FastAPI Cost & Rate-Limit Guardrails:** Before calling an LLM API, run `tiktoken.encoding_for_model(model).encode(prompt)` in your FastAPI dependency or service layer to reject oversized payloads (`413 Payload Too Large`) and log estimated token costs.
- **Chunking for RAG (Phase 14):** Never split documents by character count alone—split by **token count** (e.g., 512 tokens per chunk with 50-token overlap) so chunks fit cleanly into embedding models and LLM context windows.
- **Custom Stop Sequences:** When serving open-weight models via vLLM or Ollama, configuring the right `stop` token (`<|im_end|>`, `<|eot_id|>`) prevents the model from hallucinating the next `user:` turn.

---

## 8. Quick Cheat Sheet

- **Vocabulary (`V`):** Fixed map of `token_string ↔ token_id` (`0` to `V - 1`).
- **Word-level fails:** OOV (`<UNK>`) on rare words/typos/code.
- **Char-level fails:** 5–10× longer sequences, blowing up $O(N^2)$ attention cost.
- **BPE:** Starts at chars/bytes, repeatedly merges the most frequent adjacent pair.
- **Byte-Level BPE:** Base vocab = 256 UTF-8 bytes → zero `<UNK>` for any language or emoji.
- **SentencePiece:** Space is `▁`; works on raw Unicode without whitespace pre-splitting.
- **Special Tokens:** `<|bos|>`, `<|eos|>`, `<|pad|>`, `<|im_start|>`, `<|endoftext|>`.
- **Chat Template:** Jinja2 converts `messages` list into one string with special tokens.
- **English Rule of Thumb:** `1 token ≈ 0.75 words ≈ 4 characters`.

---

## 9. Practice Exercises

1. **Token Inspector:** Using `tiktoken` (`cl100k_base` vs. `o200k_base`), compare the token counts of: (a) a 50-word English paragraph, (b) a 50-word JSON object, and (c) a 50-word Python function. Which one has the highest tokens-per-character ratio and why?
2. **BPE by Hand:** Given the corpus `{"cat": 4, "car": 3, "cart": 2}`, perform the first 3 BPE merges by hand and write down the resulting vocabulary and tokenized form of `"carp"`.
3. **FastAPI Token Budget Helper:** Write a Python function `check_token_budget(messages: list[dict], max_tokens: int, model: str = "gpt-4o") -> int` that formats the messages with a ChatML template, counts tokens with `tiktoken`, and raises a `ValueError` if `token_count > max_tokens`.

---

## 10. Mastery Checkpoint

- [ ] Why do word-level tokenizers fail on typos, code identifiers, and new words, and why do character-level tokenizers hurt Transformer speed?
- [ ] How does Byte Pair Encoding (BPE) build its vocabulary, and why does **Byte-Level BPE** never produce `<UNK>` tokens?
- [ ] What is the difference between **BPE**, **WordPiece**, and **SentencePiece**?
- [ ] What roles do `<|bos|>`, `<|eos|>`, `<|pad|>`, and `<|im_start|>` play, and how does a **Jinja2 chat template** use them?
- [ ] Why can't an LLM reliably count the `"r"`s in `"strawberry"` or add two 9-digit numbers directly in one forward pass?

---

> **Next:** [Chapter 5: Embeddings →](./ch05-embeddings.md)
