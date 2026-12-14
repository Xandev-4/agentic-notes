# Chapter 8: RAG Evaluation

> **Navigation:** [← Chapter 7: Advanced RAG](./ch07-advanced-rag.md) | [Phase 14 Home](./README.md) | [Chapter 9: Production RAG →](./ch09-production-rag.md)

---

## 1. Introduction

You built a RAG pipeline, tried three questions by hand, and the answers looked great. Then you shipped it to users—and within a week someone asked about a refund deadline, your retriever pulled the wrong policy, and the LLM invented a 90-day guarantee that does not exist.

Without automated evaluation, changing a chunk size, swapping an embedding model, or tweaking a system prompt is **flying blind**. You never know whether a change actually improved accuracy or silently broke ten other queries.

In this chapter, you will learn how to measure both halves of a RAG system—**retrieval** and **generation**—using deterministic metrics (`Precision@k`, `Recall@k`, `MRR`, `nDCG`, citation validity), the **RAG Triad** (Context Relevance, Faithfulness/Groundedness, Answer Relevance), **golden datasets**, **LLM-as-judge** (and how to control its biases), and **`pytest` regression gates** for CI (Continuous Integration).

---

## 2. Prerequisites

Before starting this chapter, you should be comfortable with:
- **Chapters 1–7 of Phase 14**: Chunking, embeddings, vector search, hybrid retrieval, reranking, and grounded prompts with `[doc_id]` citations.
- **Python 3.11+**: Type hints, dataclasses/Pydantic models, regular expressions (`re`), and `math`.
- **`pytest` Basics**: Writing test functions, parametrized tests, and assertions.

---

## 3. Simple Point-by-Point Explanations

### 1. Why You Must Evaluate Retrieval and Generation Separately
- **Everyday Analogy:** Imagine a chef cooking from a pantry. If the final dish tastes awful, there are two completely different failure modes: either the shopper bought the wrong ingredients (**retrieval failure**), or the shopper bought the right ingredients and the chef burned them (**generation failure**).
- **In Software Terms:** Evaluating only the final answer hides where the pipeline broke. You must score the **retriever** independently from the **generator** so you know whether to fix chunking/search or fix prompting/model selection.

### 2. Retrieval Precision (`Precision@k`)
- **Everyday Analogy:** You ask a librarian for books on sourdough baking, and they hand you 5 books. Only 2 are actually about sourdough; the other 3 are about pasta. Your `Precision@5` is `2 / 5 = 0.40` (40%).
- **In Software Terms:** `Precision@k` is the fraction of the top-$k$ retrieved chunks that are actually relevant to the query:
  $$\text{Precision@}k = \frac{|\text{Retrieved}_{1..k} \cap \text{Relevant}|}{k}$$
  Low precision means your context window is cluttered with noise, wasting tokens and distracting the LLM.

### 3. Retrieval Recall (`Recall@k`) & Ranking Metrics (`MRR` / `nDCG`)
- **Everyday Analogy:** There are 4 crucial pages in the manual that answer a question. The librarian hands you 5 pages, and 3 of the 4 crucial pages are in that stack. Your `Recall@5` is `3 / 4 = 0.75` (75%).
- **In Software Terms:**
  - **`Recall@k`:** The fraction of *all* known relevant chunks that appear in the top-$k$ results:
    $$\text{Recall@}k = \frac{|\text{Retrieved}_{1..k} \cap \text{Relevant}|}{|\text{Relevant}|}$$
    If a required fact is never retrieved (`Recall@k = 0`), the LLM cannot ground its answer in it.
  - **`MRR` (Mean Reciprocal Rank):** Measures how *high* the first relevant result appears. If the first relevant chunk is at rank 1, reciprocal rank is `1.0`; at rank 2, `0.5`; at rank 4, `0.25`.
  - **`nDCG` (Normalized Discounted Cumulative Gain):** Rewards putting *all* relevant chunks near the top, and supports graded relevance (e.g., `2 = exact answer`, `1 = helpful background`, `0 = irrelevant`).

### 4. Context Relevance
- **Everyday Analogy:** A teammate forwards you a 20-page email thread when only two sentences on page 14 matter. Technically the answer is in there, but 95% of it is noise.
- **In Software Terms:** **Context relevance** measures how much of the retrieved text is actually useful for answering the user's question versus filler or off-topic paragraphs. High noise triggers the "lost in the middle" effect in LLMs and drives up token cost.

### 5. Faithfulness & Groundedness
- **Everyday Analogy:** A journalist writes an article based *only* on interview transcripts. If the article claims "sales doubled," that claim is faithful only if the transcript actually says sales doubled.
- **In Software Terms:** **Faithfulness** (often used interchangeably with **groundedness**) asks: *Are all factual claims in the generated answer directly supported by the retrieved context?* If the LLM adds outside facts from its training weights or invents numbers, faithfulness drops—even if the outside fact happens to be true in the real world.

### 6. Answer Relevance
- **Everyday Analogy:** You ask *"What time does the train leave?"* and someone replies *"Trains are an eco-friendly mode of transportation."* Every sentence is true and grounded, yet it completely dodges your question.
- **In Software Terms:** **Answer relevance** measures whether the generated response actually addresses the user's intent, directly and completely, without hedging or going off-topic.

```mermaid
flowchart LR
    Q["User Query"] <-->|"Answer Relevance"| A["Generated Answer"]
    Q <-->|"Context Relevance"| C["Retrieved Context"]
    C <-->|"Faithfulness and Groundedness"| A
```

### 7. Citation Correctness
- **Everyday Analogy:** A research paper writes *"Water boils at 100°C [3]"*, but footnote `[3]` points to a cookbook chapter about chocolate cake.
- **In Software Terms:** When your prompt instructs the LLM to cite sources like `[doc_12]`, **citation correctness** checks two things:
  1. **Format & Existence (Deterministic):** Every `[doc_id]` mentioned in the answer actually exists in the retrieved chunk list (no fabricated IDs).
  2. **Semantic Support:** The chunk corresponding to `[doc_id]` actually supports the sentence where `[doc_id]` is cited.

### 8. Golden Datasets
- **Everyday Analogy:** A teacher's answer key—a fixed set of exam questions with the exact textbook pages and model answers written down ahead of time.
- **In Software Terms:** A **golden dataset** is a curated collection of `(query, expected_doc_ids, reference_answer)` tuples stored in version control (JSON/JSONL). Every time you change chunking, embeddings, or prompts, you run your pipeline against the same golden dataset to measure progress objectively.

### 9. Evaluation Pipelines (Ragas, DeepEval, TruLens)
- **Everyday Analogy:** Instead of building a custom thermometer, barometer, and anemometer from scratch, you buy a weather station that already knows how to read standard sensors.
- **In Software Terms:** Open-source RAG evaluation frameworks—such as **Ragas**, **DeepEval**, and **TruLens**—implement the RAG Triad metrics out of the box using structured LLM prompts and claim-decomposition pipelines. They integrate cleanly into Python test suites and CI/CD, though you should always pair them with fast, deterministic retrieval checks first.

### 10. LLM-as-Judge and Its Biases
- **Everyday Analogy:** Asking a movie critic to grade essays. They are fast and understand nuance, but they might subconsciously favor longer essays, the first essay they read, or essays written in their own style.
- **In Software Terms:** **LLM-as-judge** uses a strong LLM to score faithfulness, context relevance, or answer quality on a rubric. It scales far better than human review, but suffers from three well-known biases:
  1. **Verbosity Bias:** Judges tend to rate longer, more detailed answers higher even when a concise answer is better.
  2. **Position Bias:** In pairwise comparisons (`Answer A` vs `Answer B`), judges often prefer whichever answer appears first (or last).
  3. **Self-Enhancement Bias:** A model family (e.g., GPT-4o or Gemini) subtly prefers outputs written in its own phrasing style.
- **How to Mitigate:**
  - Run **deterministic metrics first** (`Recall@k`, `MRR`, citation-ID validity) before spending LLM tokens.
  - Use **strict binary or 1–3 point rubrics** with explicit failure criteria instead of vague 1–10 scores.
  - Run **pairwise position swaps** (evaluate `(A, B)` and `(B, A)` and average or require agreement).
  - Use a **different model family** (or a dedicated judge prompt) than the generator when possible.

### 11. Regression Testing with `pytest`
- **Everyday Analogy:** A smoke detector in a kitchen—you don't wait for customers to complain about smoke; an alarm goes off the moment a toast burns.
- **In Software Terms:** You wrap your golden dataset evaluation in a `pytest` suite that runs in CI. If `Recall@5` drops below a threshold (e.g., `0.85`) or any answer contains an invalid `[doc_id]` citation, the build **fails** before the code can be merged.

```mermaid
flowchart TD
    PR["Pull Request or Prompt Change"] --> Pytest["Run pytest Evaluation Suite"]
    Pytest --> Ret["Deterministic Retrieval Check: Recall@k, Precision@k, MRR"]
    Ret -->|"Below Threshold"| Fail["CI Gate Failed"]
    Ret -->|"Pass"| Cit["Deterministic Citation Validity Check"]
    Cit -->|"Invalid doc_id"| Fail
    Cit -->|"Pass"| Judge["LLM-as-Judge: Faithfulness and Answer Relevance"]
    Judge -->|"Below Threshold"| Fail
    Judge -->|"Pass"| Merge["CI Gate Passed: Safe to Deploy"]
```

---

## 4. How It Works Under the Hood

### Deterministic Metrics vs. Semantic LLM Metrics
A production evaluation suite runs in **two tiers** so CI stays fast, cheap, and reproducible:

1. **Tier 1 — Deterministic & Fast (Milliseconds, \$0):**
   - `Recall@k`, `Precision@k`, `MRR`, `nDCG` compare the list of retrieved `doc_id`s against `expected_doc_ids` from the golden dataset.
   - Citation validity extracts all `[doc_id]` tokens with a regex and verifies they are a subset of the retrieved `doc_id`s (and optionally checks that at least one citation appears when context was provided).
2. **Tier 2 — LLM-as-Judge (Seconds, API Cost):**
   - **Faithfulness** decomposes the generated answer into atomic claims (e.g., *"Claim 1: Refunds take 5 business days. Claim 2: Digital goods are non-refundable."*) and checks each claim against the retrieved chunks (`supported` vs. `unsupported`).
   - **Context Relevance** extracts only the sentences from the retrieved chunks that are needed to answer the query and computes `needed_sentences / total_retrieved_sentences`.

> **Deep Dive (Optional / Skim for Now):**
> **How `nDCG@k` and Pairwise Position Swaps Work**
>
> - **Discounted Cumulative Gain (`DCG@k`):** Each retrieved item at 1-based rank $i$ contributes $\frac{2^{\text{rel}_i} - 1}{\log_2(i + 1)}$, where $\text{rel}_i$ is its relevance grade (e.g., `0`, `1`, or `2`). Dividing by `IDCG@k` (the DCG of the ideal sorted ranking) normalizes the score to `[0.0, 1.0]`.
> - **Pairwise Swap Calibration:** When comparing a baseline prompt (`A`) against a new prompt (`B`), run the judge twice: once with `(A, B)` and once with `(B, A)`. Only count a win for `B` if `B` wins in *both* orderings; otherwise record a tie. This eliminates position bias almost completely.

---

## 5. Step-by-Step Code Examples

### Example 1: Deterministic Retrieval Metrics (`Precision@k`, `Recall@k`, `MRR`) & Citation Checker

Save or run this standalone module (`rag_eval_metrics.py`) to compute deterministic retrieval metrics and verify `[doc_id]` citations.

```python
import re
from dataclasses import dataclass


@dataclass(frozen=True)
class RetrievalResult:
    """Result of evaluating a single query's retrieved document IDs."""

    precision_at_k: float
    recall_at_k: float
    reciprocal_rank: float


def precision_at_k(retrieved_ids: list[str], expected_ids: set[str], k: int) -> float:
    """Fraction of top-k retrieved documents that are in expected_ids."""
    if k <= 0:
        return 0.0
    top_k = retrieved_ids[:k]
    hits = sum(1 for doc_id in top_k if doc_id in expected_ids)
    return hits / k


def recall_at_k(retrieved_ids: list[str], expected_ids: set[str], k: int) -> float:
    """Fraction of expected_ids that appear in the top-k retrieved documents."""
    if not expected_ids or k <= 0:
        return 0.0
    top_k = retrieved_ids[:k]
    # Deduplicate top_k with set() so duplicate chunks don't inflate recall above 1.0
    hits = sum(1 for doc_id in set(top_k) if doc_id in expected_ids)
    return hits / len(expected_ids)


def reciprocal_rank(retrieved_ids: list[str], expected_ids: set[str]) -> float:
    """1 / rank (1-indexed) of the first relevant document, or 0.0 if none found."""
    for idx, doc_id in enumerate(retrieved_ids, start=1):
        if doc_id in expected_ids:
            return 1.0 / idx
    return 0.0


def evaluate_retrieval(
    retrieved_ids: list[str],
    expected_ids: set[str],
    k: int = 5,
) -> RetrievalResult:
    """Compute Precision@k, Recall@k, and Reciprocal Rank for one query."""
    return RetrievalResult(
        precision_at_k=precision_at_k(retrieved_ids, expected_ids, k),
        recall_at_k=recall_at_k(retrieved_ids, expected_ids, k),
        reciprocal_rank=reciprocal_rank(retrieved_ids, expected_ids),
    )


def mean_reciprocal_rank(
    queries_retrieved: list[list[str]],
    queries_expected: list[set[str]],
) -> float:
    """Average Reciprocal Rank across a dataset of queries."""
    if not queries_retrieved:
        return 0.0
    scores = [
        reciprocal_rank(ret, exp)
        # strict=True raises ValueError if retrieved and expected lists differ in length
        for ret, exp in zip(queries_retrieved, queries_expected, strict=True)
    ]
    return sum(scores) / len(scores)


CITATION_PATTERN = re.compile(r"\[([a-zA-Z0-9_\-:#.]+)\]")


@dataclass(frozen=True)
class CitationCheck:
    """Outcome of checking [doc_id] citations in a generated answer."""

    cited_ids: list[str]
    invalid_ids: list[str]
    is_valid: bool


def check_citations(answer: str, retrieved_ids: list[str]) -> CitationCheck:
    """Verify that every [doc_id] in the answer exists in retrieved_ids."""
    cited = CITATION_PATTERN.findall(answer)
    allowed = set(retrieved_ids)
    invalid = [doc_id for doc_id in cited if doc_id not in allowed]
    # Require at least one valid citation and zero fabricated citations
    is_valid = len(cited) > 0 and len(invalid) == 0
    return CitationCheck(cited_ids=cited, invalid_ids=invalid, is_valid=is_valid)


if __name__ == "__main__":
    retrieved = ["doc_42", "doc_07", "doc_19", "doc_03", "doc_88"]
    expected = {"doc_07", "doc_19", "doc_99"}

    res = evaluate_retrieval(retrieved, expected, k=5)
    print(f"Precision@5: {res.precision_at_k:.2f}")  # 2/5 = 0.40
    print(f"Recall@5:    {res.recall_at_k:.2f}")     # 2/3 = 0.67
    print(f"MRR (1 q):   {res.reciprocal_rank:.2f}") # 1/2 = 0.50

    good_answer = "Annual plans are refundable within 14 days [doc_07]."
    bad_answer = "Annual plans are refundable within 90 days [doc_999]."

    print("Good citation:", check_citations(good_answer, retrieved))
    print("Bad citation: ", check_citations(bad_answer, retrieved))
```

### Example 2: `pytest` Regression Suite Over a Golden Dataset

This `pytest` suite (`test_rag_regression.py`) simulates a RAG pipeline and enforces CI thresholds on `Recall@5`, `MRR`, and citation validity.

```python
from dataclasses import dataclass
import pytest

from rag_eval_metrics import check_citations, evaluate_retrieval, mean_reciprocal_rank


@dataclass(frozen=True)
class GoldenCase:
    """A single curated evaluation example."""

    query: str
    expected_doc_ids: set[str]
    reference_answer: str


GOLDEN_DATASET: list[GoldenCase] = [
    GoldenCase(
        query="What is the enterprise refund window?",
        expected_doc_ids={"doc_refund_01", "doc_terms_04"},
        reference_answer="Enterprise annual plans can be refunded within 14 days.",
    ),
    GoldenCase(
        query="How do I rotate an API key?",
        expected_doc_ids={"doc_auth_02"},
        reference_answer="Use POST /v1/keys/rotate with an admin token.",
    ),
    GoldenCase(
        query="What is the rate limit for free tier users?",
        expected_doc_ids={"doc_limits_01"},
        reference_answer="Free tier accounts are limited to 60 requests per minute.",
    ),
]


def mock_rag_pipeline(query: str) -> tuple[list[str], str]:
    """Stand-in for your real retriever + generator during unit/CI tests."""
    mapping = {
        "What is the enterprise refund window?": (
            ["doc_refund_01", "doc_faq_09", "doc_terms_04", "doc_billing_03", "doc_sla_01"],
            "Enterprise annual plans are refundable within 14 days [doc_refund_01] per terms [doc_terms_04].",
        ),
        "How do I rotate an API key?": (
            ["doc_auth_02", "doc_auth_01", "doc_users_05", "doc_logs_02", "doc_rbac_01"],
            "Send a POST request to /v1/keys/rotate using an admin token [doc_auth_02].",
        ),
        "What is the rate limit for free tier users?": (
            ["doc_limits_01", "doc_pricing_02", "doc_faq_01", "doc_sla_02", "doc_auth_01"],
            "Free tier users are limited to 60 requests per minute [doc_limits_01].",
        ),
    }
    return mapping[query]


@pytest.mark.parametrize("case", GOLDEN_DATASET, ids=[c.query for c in GOLDEN_DATASET])
def test_citation_validity_per_case(case: GoldenCase) -> None:
    """Every golden query must produce valid, non-fabricated citations."""
    retrieved_ids, answer = mock_rag_pipeline(case.query)
    citation_check = check_citations(answer, retrieved_ids)
    assert citation_check.is_valid, (
        f"Invalid citations {citation_check.invalid_ids} in answer: {answer}"
    )


def test_retrieval_regression_thresholds() -> None:
    """CI gate: fail if average Recall@5 or MRR drops below acceptable thresholds."""
    all_retrieved: list[list[str]] = []
    all_expected: list[set[str]] = []
    recalls: list[float] = []

    for case in GOLDEN_DATASET:
        retrieved_ids, _ = mock_rag_pipeline(case.query)
        result = evaluate_retrieval(retrieved_ids, case.expected_doc_ids, k=5)
        recalls.append(result.recall_at_k)
        all_retrieved.append(retrieved_ids)
        all_expected.append(case.expected_doc_ids)

    avg_recall_at_5 = sum(recalls) / len(recalls)
    mrr = mean_reciprocal_rank(all_retrieved, all_expected)

    assert avg_recall_at_5 >= 0.85, f"Recall@5 regressed to {avg_recall_at_5:.2f}"
    assert mrr >= 0.75, f"MRR regressed to {mrr:.2f}"
```

### Example 3: Debiased LLM-as-Judge Rubric Helper

When you add Tier 2 LLM-as-judge checks, use a structured rubric and explicit JSON output rather than asking *"Rate this answer 1–10."*

```python
from pydantic import BaseModel, Field


class FaithfulnessVerdict(BaseModel):
    """Structured output enforced on the LLM judge."""

    claims_extracted: list[str] = Field(
        description="Atomic factual claims found in the generated answer."
    )
    unsupported_claims: list[str] = Field(
        description="Claims that are NOT directly supported by the retrieved context."
    )
    is_faithful: bool = Field(
        description="True only if unsupported_claims is empty."
    )


def build_faithfulness_judge_prompt(context_chunks: list[str], answer: str) -> str:
    """Build a rubric-driven prompt that minimizes verbosity and style bias."""
    joined_context = "\n---\n".join(context_chunks)
    return (
        "You are a strict fact-checking judge. Ignore writing style, length, and tone.\n"
        "1. Break the ANSWER into atomic factual claims.\n"
        "2. Check each claim ONLY against the CONTEXT below.\n"
        "3. List any claim not explicitly supported by the CONTEXT in unsupported_claims.\n"
        "4. Set is_faithful=true ONLY when unsupported_claims is empty.\n\n"
        f"CONTEXT:\n{joined_context}\n\n"
        f"ANSWER:\n{answer}\n"
    )
```

---

## 6. Common Beginner Mistakes

1. **Evaluating Only on "Vibes" (Manual Spot-Checking):** Testing 3–5 questions in Swagger UI and declaring victory. As soon as you change chunking or prompts, silent regressions slip into production.
2. **Measuring Only Answer Quality, Not Retrieval:** If `Recall@5` is `0.30`, tweaking the LLM system prompt will never fix the wrong answers—the generator never saw the right document.
3. **Including Training/Test Leakage in Golden Datasets:** Building a golden dataset from questions you already tuned your prompt on, and never adding real failed user queries from production logs.
4. **Trusting Raw LLM-as-Judge 1–10 Scores:** Uncalibrated 1–10 scores fluctuate across runs and reward verbose, padded answers. Always prefer binary/claim-level rubrics and run deterministic checks first.
5. **Skipping Citation Verification:** An LLM can quote a real-looking `[doc_14]` that either was not retrieved or says the exact opposite of the sentence it is attached to.

---

## 7. Real-World Usage in FastAPI Backends

In a FastAPI backend, evaluation shows up in two places:
1. **Strict Response Schemas (`POST /ask`):** Returning `citations: list[str]` alongside `answer: str` and running `check_citations(...)` *before* sending the response to the user (falling back to a safe refusal or logging a citation-failure metric if invalid).
2. **Offline CI & Nightly Eval Jobs:** Keeping `tests/eval/golden_dataset.jsonl` in your repo, running Tier 1 deterministic `pytest` checks on every PR, and running Tier 2 LLM-as-judge (via Ragas/DeepEval or a custom judge) nightly or on release tags.

```python
from fastapi import FastAPI
from pydantic import BaseModel

from rag_eval_metrics import check_citations

app = FastAPI(title="Evaluated RAG API")


class AskRequest(BaseModel):
    query: str


class AskResponse(BaseModel):
    answer: str
    citations: list[str]
    citation_valid: bool


@app.post("/ask", response_model=AskResponse)
async def ask_question(payload: AskRequest) -> AskResponse:
    """Example endpoint that validates citations before returning an answer."""
    # In production, call your retriever + LLM here
    retrieved_ids = ["doc_refund_01", "doc_terms_04"]
    raw_answer = "Enterprise annual plans are refundable within 14 days [doc_refund_01]."

    check = check_citations(raw_answer, retrieved_ids)
    if not check.is_valid:
        return AskResponse(
            answer="I could not verify a grounded answer from the retrieved documents.",
            citations=[],
            citation_valid=False,
        )

    return AskResponse(
        answer=raw_answer,
        citations=check.cited_ids,
        citation_valid=True,
    )
```

---

## 8. Quick Cheat Sheet

| Metric / Concept | What It Measures | Deterministic or LLM? | Target Direction |
| :--- | :--- | :--- | :--- |
| **`Precision@k`** | Fraction of top-$k$ retrieved chunks that are relevant | Deterministic | Higher (less noise) |
| **`Recall@k`** | Fraction of all relevant chunks found in top-$k$ | Deterministic | Higher (fewer misses) |
| **`MRR`** | How high the *first* relevant chunk ranks | Deterministic | Closer to `1.0` |
| **`nDCG@k`** | Ranking quality with graded relevance | Deterministic | Closer to `1.0` |
| **Citation Validity** | Every `[doc_id]` exists in retrieved chunks | Deterministic | `100%` valid |
| **Context Relevance** | Useful signal vs. noise in retrieved text | LLM-as-judge | Higher |
| **Faithfulness / Groundedness** | Claims in answer supported by retrieved context | LLM-as-judge | `1.0` (zero hallucination) |
| **Answer Relevance** | Answer directly addresses the user's question | LLM-as-judge | Higher |

---

## 9. Practice Exercises

1. **Implement `ndcg_at_k`:** Extend `rag_eval_metrics.py` with a `ndcg_at_k(retrieved_ids: list[str], relevance_grades: dict[str, int], k: int) -> float` function and test it with graded relevance (`0`, `1`, `2`).
2. **Add a Failing Golden Case:** Add a 4th `GoldenCase` to `test_rag_regression.py` where `mock_rag_pipeline` returns a fabricated `[doc_fake_99]` citation, run `pytest`, and confirm the CI gate catches it.
3. **Pairwise Position-Swap Judge:** Write a Python helper `pairwise_judge(query, answer_a, answer_b, judge_fn)` that calls `judge_fn` twice—once as `(A, B)` and once as `(B, A)`—and returns `"tie"` if the two calls disagree.

---

## 10. Mastery Checkpoint

Before moving on to Chapter 9, make sure you can answer **yes** to all of these:
- [ ] Can you explain the difference between `Precision@k` and `Recall@k`, and why `Recall@k` is usually the first bottleneck to fix?
- [ ] Can you name the three edges of the **RAG Triad**?
- [ ] Can you explain **verbosity bias**, **position bias**, and **self-enhancement bias** in LLM-as-judge, and how to mitigate each?
- [ ] Do you have a working `pytest` regression suite that fails when `Recall@5` or citation validity drops?
