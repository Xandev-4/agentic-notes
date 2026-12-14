# Chapter 3: Document Ingestion

> **Navigation:** [← Chapter 2: Embedding Models](./ch02-embedding-models.md) | [Phase 14 Home](./README.md) | [Chapter 4: Vector Databases →](./ch04-vector-databases.md)

---

## 1. Introduction

Remember the golden rule of RAG from Chapter 1: *"Garbage in, garbage out."* Even the best embedding model and frontier LLM cannot recover an answer if your PDF parser scrambled a two-column table, left 500 pages of `"Confidential - Page 12"` headers inside every chunk, or sliced a policy sentence right in half across two chunks.

**Document ingestion** is the Offline Pipeline that turns messy real-world files—PDFs, Word docs, web pages, Markdown, and database rows—into clean, deduplicated, metadata-rich chunks with deterministic IDs. In this chapter, you will learn how to choose the right parser, handle scanned PDFs with OCR (*Optical Character Recognition*) awareness, clean text, attach rich metadata, compare four chunking strategies, preserve boundary context with overlap, and deduplicate content using SHA-256 (*a unique 64-character digital fingerprint of the text*) and MinHash/LSH.

---

## 2. Prerequisites

Before starting this chapter, you should be comfortable with:
- **Chapter 1 & 2**: Offline ingestion vs. online query, and why embedding models have max token limits.
- **Python Standard Library**: `hashlib`, `re`, `unicodedata`, `dataclasses`, and `datetime`.

---

## 3. Simple Point-by-Point Explanations

### 1. Document Sources
Production RAG systems rarely ingest plain `.txt` files. Common sources include:
- **PDFs** (contracts, manuals, invoices, research papers)
- **DOCX** (internal SOPs, HR policies via `python-docx`)
- **HTML** (help centers, scraped docs, wikis)
- **Markdown** (engineering docs, READMEs, knowledge bases)
- **Database Rows** (support tickets, product catalogs, CRM notes serialized into structured text)

### 2. PDF Processing Trade-Offs
- **Everyday Analogy:** **Document extraction** is like transcribing a printed magazine: a simple PDF parser reads left-to-right like a ticker tape (mixing up two columns), whereas a layout-aware parser reads like a human—keeping sidebars, headings, and tables intact.

PDFs store drawing instructions (*"put glyph A at x=120, y=450"*), not clean paragraphs. Choosing the wrong parser ruins tables and multi-column layouts:

| Library | Best For | Trade-Offs |
| :--- | :--- | :--- |
| **`pypdf`** | Simple single-column digital PDFs | Lightweight pure Python, but struggles with multi-column reading order and tables |
| **`PyMuPDF` (`fitz`)** | Very fast text + bounding-box extraction | C-backed speed; requires careful block sorting for multi-column layouts |
| **`pdfplumber`** | Extracting structured tables & cell coordinates | Slower on huge files, but accurate for financial/tabular PDFs |
| **`Docling`** | Layout-aware conversion to clean Markdown (tables, headings) | Heavier dependencies, great structural fidelity for complex docs |
| **`Unstructured`** | Unified element partitioning across PDF/DOCX/HTML/PPTX | Feature-rich, heavier runtime & external system dependencies |

### 3. DOCX & HTML Extraction
- **DOCX (`python-docx`):** Reads `doc.paragraphs` (with heading styles like `Heading 1`) and `doc.tables` separately. Always iterate both so tabular data isn't silently skipped!
- **HTML (`beautifulsoup4` vs. `trafilatura`):** `beautifulsoup4` gives fine-grained CSS-selector control (`soup.select("article")`), while `trafilatura` automatically strips navigation bars, cookie banners, sidebars, and footers to extract just the main article body.

### 4. OCR Awareness (Scanned PDFs & Charts)
If a PDF is a scanned image, `pypdf` returns an empty string `""`.
- **Traditional OCR (Tesseract / PaddleOCR):** Great for clean scanned text pages, fast and cheap on CPU.
- **Vision-Model Extraction:** For complex charts, handwritten notes, or dense multi-column forms where OCR scrambles layout, sending page images to a multimodal vision LLM (or layout model like `Docling`) preserves table structure and visual meaning.

### 5. Cleaning & Normalization
Raw extracted text is noisy. Before chunking:
- **Strip Boilerplate:** Remove repeated page headers/footers (`"Page 4 of 20"`, `"Acme Corp Confidential"`), nav links, and excessive blank lines.
- **Unicode Normalization:** Apply `unicodedata.normalize("NFKC", text)` (*Normalization Form Compatibility Composition — turns fancy characters into standard equivalents*) to fix ligatures (`ﬁ` → `fi`), non-breaking spaces (`\xa0` → ` `), and inconsistent smart quotes.

### 6. Metadata Extraction
Every chunk should carry structured metadata for filtering, citations, and access control:
- `doc_id`, `source` (filename or URL), `page` (1-indexed PDF page), `section` (nearest heading), `created_at` (ISO timestamp), and `tenant_id` (for multi-tenant isolation).

### 7. Chunking Strategies
- **Everyday Analogy:** Imagine breaking a textbook into study flashcards: **fixed-size** cuts every 200 words (even mid-sentence), **recursive** tries to break at chapter, paragraph, and sentence boundaries first, and **structure-aware** keeps each titled section and its tables together on their own cards.

How you split text determines what the retriever can find:
1. **Fixed-Size Splitting:** Slice every $N$ characters/tokens. Simple and fast, *but* cuts mid-sentence and mid-word.
2. **Recursive Character Splitting:** Try splitting on `["\n\n", "\n", ". ", " "]` in order—keeping paragraphs and sentences intact whenever possible while respecting a max chunk size.
3. **Semantic Chunking:** Embed individual sentences and split where the cosine similarity between adjacent sentences drops sharply (topic shift). Higher accuracy, but slower because it runs an embedding model *during* chunking.
4. **Structure-Aware Chunking:** Split along **Markdown headings (`#`, `##`)**, **HTML `<section>` tags**, or **PDF table boundaries**, preserving the parent heading in every child chunk's metadata.

```mermaid
flowchart LR
    subgraph Pipeline["Ingestion and Chunking Pipeline"]
        Raw["Raw File (PDF, DOCX, HTML, MD)"] --> Ext["Extract Text + OCR if needed"]
        Ext --> Clean["Clean + NFKC Normalize"]
        Clean --> Dedup["SHA-256 Deduplication"]
        Dedup --> Chunk["Chunk + Overlap + Metadata"]
        Chunk --> Out["Deterministic doc_id + chunk_id"]
    end
```

```mermaid
flowchart TD
    Doc["Source Document"] --> Fixed["Fixed-Size: cuts every N chars, may break sentences"]
    Doc --> Rec["Recursive: splits by paragraphs, then lines, then sentences"]
    Doc --> Struct["Structure-Aware: splits by Markdown headings or PDF tables"]
```

### 8. Chunk Overlap
- **Everyday Analogy:** When photocopying a long recipe across two pages, you repeat the last two lines of page 1 at the top of page 2 so you don't lose track of *"simmer for 10 minutes"* right at the page break.
- **In Software Terms:** Adding **10%–20% overlap** (e.g., `chunk_size=500`, `overlap=80`) ensures a fact straddling a chunk boundary appears completely in at least one chunk.

### 9. Deterministic Identifiers & Deduplication
- **Deterministic IDs:** Derive `doc_id` from the canonical source URI (or content hash) and `chunk_id` as `f"{doc_id}#c{index}"` (or a hash of `doc_id + chunk_index + chunk_hash`). Deterministic IDs make re-ingestion **idempotent** (safe to re-run without creating duplicate rows).
- **Exact Deduplication:** Compute `hashlib.sha256(normalized_text.encode("utf-8")).hexdigest()`. If the hash already exists in your index, skip re-embedding!
- **Near-Duplicate Awareness (MinHash / LSH):** Two PDFs that differ only by a date stamp have different SHA-256 hashes. At scale (100k+ docs), **MinHash + Locality-Sensitive Hashing (LSH)** detects near-duplicates (e.g., >90% Jaccard shingle similarity [*overlap ratio of small word/character sequences between two docs*]) so you don't waste top-$k$ retrieval slots on 5 copies of the same draft.

> **Deep Dive (Optional / Skim for Now):**
> Notice the trade-off between **content-addressed `doc_id`** (hash of file bytes) vs. **source-addressed `doc_id`** (hash of canonical URL/path). Using a source-addressed `doc_id` plus a separate `content_hash` column lets you detect when `policy.pdf` was *updated*: `doc_id` stays the same (so old chunks for `doc_id` can be replaced cleanly), while `content_hash` changes (triggering re-embedding).

---

## 4. How It Works Under the Hood

A structure-aware + recursive ingestion pipeline processes a document in two passes:
1. **Structural Pass:** Parse headings (`#`, `##`, `###`) or page boundaries to group text into logical sections, tracking the active `section` breadcrumb (`"Billing > Refunds"`).
2. **Size-Bounded Pass:** Any section larger than `max_chars` is passed to a recursive splitter that tries paragraph breaks (`\n\n`), line breaks (`\n`), and sentence breaks (`. `) before falling back to hard character slices, sliding forward by `chunk_size - overlap` so boundary context is preserved.

---

## 5. Step-by-Step Code Examples

### Example: Structure-Aware + Recursive Markdown Chunker with Overlap, Metadata, and SHA-256 Deduplication

This runnable module implements Unicode cleaning, SHA-256 exact deduplication, structure-aware Markdown heading splitting, recursive splitting with overlap, and deterministic `doc_id` / `chunk_id` generation.

```python
from dataclasses import dataclass, field
from datetime import datetime, timezone
import hashlib
import re
import unicodedata


@dataclass(frozen=True)
class Chunk:
    doc_id: str
    chunk_id: str
    content_hash: str
    text: str
    metadata: dict[str, str | int]


def clean_text(raw: str) -> str:
    """Normalize Unicode, strip common page footers, and collapse extra whitespace."""
    # Normalize fancy Unicode (e.g. ligatures) and replace non-breaking spaces (\xa0) with normal spaces
    normalized = unicodedata.normalize("NFKC", raw).replace("\xa0", " ")
    # Strip boilerplate lines like "Page 3 of 12"
    cleaned_lines = [
        line for line in normalized.splitlines()
        if not re.match(r"^\s*Page\s+\d+(\s+of\s+\d+)?\s*$", line, re.IGNORECASE)
    ]
    joined = "\n".join(cleaned_lines)
    return re.sub(r"\n{3,}", "\n\n", joined).strip()


def sha256_hex(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def split_markdown_sections(markdown_text: str) -> list[tuple[str, str]]:
    """Split Markdown by headings (#, ##, ###), returning (section_title, body)."""
    sections: list[tuple[str, str]] = []
    current_heading = "Introduction"
    buffer: list[str] = []

    for line in markdown_text.splitlines():
        # Match Markdown headings (#, ##, or ###) to start a new section
        heading_match = re.match(r"^(#{1,3})\s+(.+)$", line)
        if heading_match:
            body = "\n".join(buffer).strip()
            if body:
                sections.append((current_heading, body))
            current_heading = heading_match.group(2).strip()
            buffer = []
        else:
            buffer.append(line)

    tail = "\n".join(buffer).strip()
    if tail:
        sections.append((current_heading, tail))
    return sections


def recursive_split(
    text: str,
    max_chars: int = 300,
    overlap: int = 50,
    separators: tuple[str, ...] = ("\n\n", "\n", ". ", " "),
) -> list[str]:
    """Split text recursively along natural boundaries, then apply overlap."""
    if overlap >= max_chars:
        raise ValueError("overlap must be smaller than max_chars")
    if len(text) <= max_chars:
        return [text] if text else []

    chosen_sep = ""
    for sep in separators:
        if sep in text:
            chosen_sep = sep
            break

    parts = text.split(chosen_sep) if chosen_sep else list(text)
    merged: list[str] = []
    current = ""

    for part in parts:
        candidate = f"{current}{chosen_sep}{part}" if current else part
        if len(candidate) <= max_chars:
            current = candidate
        else:
            if current:
                merged.append(current.strip())
            if len(part) > max_chars:
                # Hard slice oversized segments with overlap
                step = max_chars - overlap
                for start in range(0, len(part), step):
                    merged.append(part[start : start + max_chars].strip())
                current = ""
            else:
                # Carry the last 'overlap' chars from the previous chunk so boundary context isn't lost
                tail = current[-overlap:] if overlap and current else ""
                current = f"{tail}{chosen_sep}{part}".strip() if tail else part

    if current:
        merged.append(current.strip())
    return [chunk for chunk in merged if chunk]


@dataclass
class DocumentIngestor:
    max_chars: int = 280
    overlap: int = 40
    seen_doc_hashes: set[tuple[str, str]] = field(default_factory=set)
    seen_chunk_hashes: set[tuple[str, str]] = field(default_factory=set)

    def ingest_markdown(
        self,
        raw_text: str,
        source: str,
        tenant_id: str,
        page: int = 1,
    ) -> list[Chunk]:
        cleaned = clean_text(raw_text)
        doc_hash = sha256_hex(cleaned)
        doc_key = (tenant_id, doc_hash)
        if doc_key in self.seen_doc_hashes:
            return []  # Exact document duplicate skipped for this tenant
        self.seen_doc_hashes.add(doc_key)

        # Deterministic 16-char ID scoped to (tenant_id, source) so re-ingestion updates the same doc
        doc_id = sha256_hex(f"{tenant_id}:{source}")[:16]
        created_at = datetime.now(timezone.utc).isoformat()
        chunks: list[Chunk] = []
        chunk_idx = 0

        for section, body in split_markdown_sections(cleaned):
            for piece in recursive_split(body, self.max_chars, self.overlap):
                piece_hash = sha256_hex(piece)
                chunk_key = (tenant_id, piece_hash)
                if chunk_key in self.seen_chunk_hashes:
                    continue
                self.seen_chunk_hashes.add(chunk_key)
                chunks.append(
                    Chunk(
                        doc_id=doc_id,
                        chunk_id=f"{doc_id}#c{chunk_idx}",
                        content_hash=piece_hash,
                        text=piece,
                        metadata={
                            "doc_id": doc_id,
                            "source": source,
                            "page": page,
                            "section": section,
                            "created_at": created_at,
                            "tenant_id": tenant_id,
                        },
                    )
                )
                chunk_idx += 1
        return chunks


if __name__ == "__main__":
    sample_md = """
# Billing Policy
Page 1 of 2

Annual enterprise plans are eligible for a full refund within 30 days of purchase.
Requests must be submitted through the billing portal with your invoice ID.

## Late Renewals
Page 2 of 2

Renewal invoices are due within 15 days. Accounts past 30 days enter read-only mode until payment clears.
"""
    ingestor = DocumentIngestor(max_chars=140, overlap=25)
    first_run = ingestor.ingest_markdown(sample_md, source="billing.md", tenant_id="acme")
    second_run = ingestor.ingest_markdown(sample_md, source="billing.md", tenant_id="acme")

    print(f"First run produced {len(first_run)} chunks; duplicate run produced {len(second_run)} chunks.")
    for c in first_run:
        print(f"  {c.chunk_id} | section={c.metadata['section']} | {c.text!r}")
```

---

## 6. Common Beginner Mistakes

1. **Using `pypdf` on Complex Multi-Column or Tabular PDFs:** Columns get interleaved horizontally (*"Line 1 Col A + Line 1 Col B"*), destroying sentence meaning.
2. **Ignoring Empty Extractions on Scanned PDFs:** Treating `""` from a scanned PDF as "success" silently indexes zero chunks. Always check extracted character count per page and route low-text pages to OCR/vision extraction.
3. **Random UUIDs for `doc_id` and `chunk_id`:** Re-running ingestion with `uuid4()` creates duplicate chunks every time instead of updating existing records cleanly.
4. **Zero Overlap with Small Chunks:** Cutting right between `"Refunds are NOT available"` and `"after 30 days"` creates misleading partial chunks.

---

## 7. Real-World Usage in FastAPI Backends

In a FastAPI ingestion service:
- Accept file uploads via `POST /documents` (`UploadFile`), validate MIME type and file size, compute the SHA-256 of the raw bytes immediately, and enqueue an async background job (returning `202 Accepted` with `doc_id`).
- Store `doc_id`, `content_hash`, `tenant_id`, and `status` (`pending` / `indexed` / `failed`) in PostgreSQL so repeated uploads are idempotent and observable.

---

## 8. Quick Cheat Sheet

| Concept | Key Takeaway |
| :--- | :--- |
| **PDF Parsers** | `pypdf`/`PyMuPDF` = fast text; `pdfplumber` = tables; `Docling`/`Unstructured` = complex layouts |
| **HTML Parsers** | `trafilatura` = main article extraction; `beautifulsoup4` = custom CSS selectors |
| **OCR** | Detect 0-text PDF pages → route to Tesseract or Vision LLM |
| **Cleaning** | Strip headers/footers + `unicodedata.normalize("NFKC", text)` |
| **Chunking** | Fixed (naive) → Recursive (good default) → Structure-aware (best for MD/HTML/tables) |
| **Overlap** | 10%–20% overlap preserves boundary context |
| **Dedup & IDs** | Deterministic `doc_id` + `chunk_id`; SHA-256 (exact), MinHash/LSH (near-duplicate) |

---

## 9. Practice Exercises

1. **Add Page-Break Tracking:** Extend `DocumentIngestor` to accept a `list[tuple[int, str]]` of `(page_number, page_text)` from a PDF and attach the exact `page` number to each chunk's metadata.
2. **Overlap Ratio Helper:** Add a helper that sets `overlap = int(max_chars * 0.15)` automatically and verify no chunk exceeds `max_chars`.
3. **FastAPI Upload Endpoint:** Build a `POST /ingest/markdown` endpoint in FastAPI that accepts `source`, `tenant_id`, and `content`, runs `DocumentIngestor`, and returns `{ "doc_id": ..., "chunks_created": ..., "deduplicated": bool }`.

---

## 10. Mastery Checkpoint

You are ready for Chapter 4 when you can answer:
- [ ] When would you choose `pdfplumber` or `Docling` over `pypdf`?
- [ ] Why should you check extracted text length per PDF page before chunking?
- [ ] How does structure-aware chunking improve retrieval compared to fixed-size chunking?
- [ ] Why are deterministic IDs and SHA-256 hashing essential for production ingestion?

---

> **Navigation:** [← Chapter 2: Embedding Models](./ch02-embedding-models.md) | [Phase 14 Home](./README.md) | [Chapter 4: Vector Databases →](./ch04-vector-databases.md)
