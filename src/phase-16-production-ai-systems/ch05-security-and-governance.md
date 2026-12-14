# Chapter 5: Security and Governance

> **Navigation:** [← Chapter 4: AI Evaluation Infrastructure](./ch04-ai-evaluation-infrastructure.md) | [Phase 16 Home](./README.md) | [Chapter 6: AI Performance Optimization →](./ch06-ai-performance-optimization.md)

---

## 1. Introduction

Traditional web backends protect against SQL injection, broken access control, and leaked credentials. Production AI backends inherit **all** of those risks plus a new class of threats: users can manipulate natural language to hijack prompts (**prompt injection**), trick agents into calling privileged tools, exfiltrate another tenant's documents through RAG, or leak PII and API keys in streamed LLM responses.

Meanwhile, enterprise customers and regulators (**GDPR** [EU General Data Protection Regulation], **SOC 2** [Service Organization Control 2 security/availability audit], and **HIPAA** [US Health Insurance Portability and Accountability Act]) demand hard guarantees: **strict tenant isolation**, **Zero-Data-Retention (ZDR)** agreements so model providers never train on customer data, **immutable audit trails**, **human-in-the-loop (HITL)** approval for irreversible actions, and **cascading "right-to-be-forgotten" deletion** across every database, vector store, cache, object bucket, and trace log.

---

## 2. Prerequisites

Before implementing AI security and governance, you should be familiar with:
- **Multi-tenant FastAPI architecture** from [Chapter 1: Production AI Architecture](./ch01-production-ai-architecture.md).
- **AI Observability & PII-safe logging** from [Chapter 3: AI Observability](./ch03-ai-observability.md).
- **Pydantic `BaseSettings`**, FastAPI dependencies (`Depends`), and async PostgreSQL/Redis patterns.

---

## 3. Simple Point-by-Point Explanations

### 3.1 API Key Protection & Data Privacy
**Analogy:** Keeping master vault keys in a bank's safety deposit box and never writing them on sticky notes or receipts.

- **Vault / KMS (Key Management Service) & `SecretStr`:** Never hardcode `OPENAI_API_KEY` or store plaintext keys in Git. Load them from AWS Secrets Manager, GCP Secret Manager, or HashiCorp Vault into Pydantic `SecretStr` fields (which print `**********` if accidentally serialized).
- **Rotation & Never Logging Keys:** Rotate provider keys on a schedule (dual-key overlap) and scrub headers (`Authorization`, `x-api-key`) in FastAPI logging middleware.
- **Data Privacy & ZDR:** Enterprise AI requires **Zero-Data-Retention (ZDR)** agreements with LLM providers (OpenAI Enterprise/ZDR, Anthropic ZDR, AWS Bedrock, Azure OpenAI) so prompts and completions are never stored on provider disks or used for model training.

### 3.2 Tenant Isolation (`tenant_id` + PostgreSQL RLS)
**Analogy:** Separate locked apartments in the same building—even if a tenant drops their key in the hallway, it only opens their own door.

Every data store must enforce `tenant_id` scoping at the query layer **and** storage layer:
- **PostgreSQL + `pgvector`:** Include `tenant_id` on every table and enable **Row-Level Security (RLS)** (`SET LOCAL app.current_tenant_id = :tid`) so even a buggy SQL query cannot leak another tenant's rows or embeddings.
- **Redis:** Prefix every key (`tenant:{tenant_id}:cache:...`) and never share global caches across tenants.
- **S3:** Prefix object keys (`tenants/{tenant_id}/docs/...`) and scope **IAM** (Identity and Access Management) policies and presigned URLs to that prefix.

### 3.3 Input & Output Guardrails Middleware
**Analogy:** Airport TSA screening before boarding *and* customs inspection before leaving the terminal.

Relying only on system prompt instructions ("Please don't reveal secrets") fails against determined attackers. A production FastAPI gateway wraps every AI call in **pre-flight (input)** and **post-flight (output)** guardrails:
- **Pre-flight (Input):** Check for prompt injection/jailbreak patterns, toxicity, excessive token length, and redact/block raw secrets or PII before the prompt ever reaches an external LLM.
- **Post-flight (Output & Streaming):** Scan generated responses (buffered or chunked windows during SSE streaming) for leaked system prompts, API keys, toxicity, or unredacted PII before sending bytes to the client.
- **Ecosystem Tools:** Start with fast deterministic regex + lightweight classifiers, and layer **Microsoft Presidio** (NLP-based PII detection/anonymization), **Guardrails AI** (schema + validator hubs), or **NVIDIA NeMo Guardrails** (programmable conversational rails) as traffic matures.
- **Why Route/Dependency Guardrails Beat `BaseHTTPMiddleware`:** In Starlette/FastAPI, `BaseHTTPMiddleware` buffers the entire request/response body in memory, which breaks or stalls Server-Sent Events (SSE) token streams and forces you to manually re-parse raw JSON bytes before Pydantic validation. Running guardrails inside FastAPI **dependencies (`Depends`) / route handlers** (or an upstream API gateway) gives you already-validated Pydantic payloads and lets you scan SSE chunks incrementally without buffering the whole stream.

### 3.4 Prompt Injection Defense & Tool Authorization
**Analogy:** A bank teller who checks your ID and account permissions before moving money—never taking orders from a note slipped inside a deposit envelope.

- **Prompt Injection Defense:** Separate **trusted instructions** (system role) from **untrusted data** (user input, retrieved RAG chunks, scraped web pages) using clear delimiters, strict JSON output schemas, and privilege separation.
- **Tool Authorization (RBAC + Per-User OAuth):** An LLM agent must **never** run with god-mode service credentials. Pass the caller's **RBAC** (Role-Based Access Control, e.g., `viewer` vs. `finance_admin`) role and **per-user OAuth token** into tool execution so a user's agent can only read or modify resources that the user themselves is authorized to touch.

### 3.5 Human Approval (HITL Gates) & Audit Trails
**Analogy:** A two-key missile launch for high-stakes actions, recorded in an ink-and-paper notary ledger that nobody can erase.

- **HITL Gates:** Classify tools by risk (`read` = auto-allow; `write/irreversible` such as `send_wire_transfer`, `delete_records`, `send_external_email` = pause execution, persist pending state, and require explicit human approval via UI/Slack/webhook).
- **Immutable Audit Trails:** Write every prompt hash, tool call, approval decision, and policy block to an **append-only** audit table (PostgreSQL with `INSERT`-only role or **WORM** [Write-Once-Read-Many] S3 Object Lock) with `actor_id`, `tenant_id`, `trace_id`, and `timestamp`.

### 3.6 Secure File Processing & Agent Sandboxing
**Analogy:** Opening suspicious mail inside a sealed glovebox, and running untrusted code inside a disposable shipping container.

- **Secure File Processing:** Never trust a filename extension (`.pdf`). Inspect **magic bytes** (the fixed leading byte sequence that identifies a file's true format, e.g., `%PDF-`) / MIME type, enforce strict **file size and decompression ratio limits** (preventing **zip bombs**—tiny compressed archives that expand to gigabytes—and **billion-laughs** XML entity-expansion attacks that exhaust RAM), strip active scripts, and parse untrusted PDFs/Office docs inside an **isolated, networkless parser container**.
- **Secure Agent Sandboxing:** When an AI agent generates and executes Python, bash, or browser automation, **never** run `exec()` on your FastAPI host. Isolate execution in **Docker** (hardened with `--network=none`, `--read-only`, and Linux **cgroups** [control groups] to cap CPU/RAM), **gVisor** (a user-space kernel that intercepts syscalls to isolate containers), **Firecracker microVMs** (lightweight virtual machines with hardware-level isolation), or managed sandboxes like **E2B**.

### 3.7 Data Retention & Cascading Deletion Governance
**Analogy:** Shredding a customer's file not only in the main cabinet, but also in the photocopy tray, backup folder, and visitor logbook.

- **Data Retention:** Enforce **TTL** (Time-To-Live, automatic expiration) policies (e.g., Redis caches `24h`, raw traces `30d`, audit metadata `7y` per compliance).
- **Cascading Deletion (GDPR Right-to-be-Forgotten):** When a user or tenant requests deletion, a single `DELETE FROM users` is not enough. You must cascade the deletion across **PostgreSQL**, **`pgvector` embeddings**, **Redis caches**, **S3 raw uploads**, and **observability trace logs**, recording a cryptographic deletion receipt in the audit log.

> **Deep Dive (Optional / Skim for Now):**
> For **PostgreSQL Row-Level Security (RLS)**, create a policy `CREATE POLICY tenant_isolation ON documents USING (tenant_id = current_setting('app.current_tenant_id', true));` and ensure your FastAPI database session dependency executes `SET LOCAL app.current_tenant_id = :tenant_id` inside every transaction. Remember that table owners and `BYPASSRLS` superusers bypass RLS—always connect your FastAPI app as a non-superuser role!

---

## 4. How It Works Under the Hood

### Architecture 1: Input/Output Guardrails & Tool-Auth Security Gateway

```mermaid
flowchart TD
    Client["Client Request (JWT + tenant_id)"] --> Auth["Auth & Tenant Context (RBAC + OAuth)"]
    Auth --> Pre["Pre-Flight Input Guardrails (Jailbreak + PII Redact)"]
    Pre -- "Blocked" --> Block403["Return 400/403 + Audit Log"]
    Pre -- "Sanitized Prompt" --> LLM["LLM Gateway (ZDR Endpoint + SecretStr)"]
    LLM --> ToolCheck{"Tool Call Requested?"}
    ToolCheck -- "Read Tool" --> RBAC["Verify User RBAC + OAuth Scope"]
    ToolCheck -- "Irreversible Write" --> HITL["Pause for Human Approval (HITL)"]
    RBAC --> Sandbox["Isolated Sandbox (gVisor / E2B / Docker)"]
    HITL -- "Approved" --> Sandbox
    Sandbox --> LLM
    ToolCheck -- "Final Text" --> Post["Post-Flight Output Guardrails (Secret/PII/Toxicity Scan)"]
    Post --> Audit["Append-Only Audit Log"]
    Post --> ClientOut["Safe Response / SSE Stream"]
```

### Architecture 2: Cascading Right-to-be-Forgotten Deletion across Stores

```mermaid
flowchart LR
    Req["Deletion Request (tenant_id, user_id)"] --> Orch["Deletion Orchestrator (FastAPI / Arq Job)"]
    Orch --> PG["PostgreSQL (Delete user & chat rows)"]
    Orch --> Vec["pgvector (Delete chunk embeddings)"]
    Orch --> Redis["Redis (SCAN & UNLINK tenant/user keys)"]
    Orch --> S3["S3 (Delete prefix objects)"]
    Orch --> Traces["Trace Store (Purge or anonymize spans)"]
    PG --> Receipt["Immutable Audit Receipt (Purge Completed)"]
    Vec --> Receipt
    Redis --> Receipt
    S3 --> Receipt
    Traces --> Receipt
```

---

## 5. Step-by-Step Code Examples

### Example 1: `SecretStr` Config, PII Redactor & Input/Output Guardrails

This module provides safe secret handling, deterministic + Presidio-ready PII redaction, and pre-flight/post-flight guardrail checks.

```python
import re
from dataclasses import dataclass
from pydantic import SecretStr
from pydantic_settings import BaseSettings


class SecuritySettings(BaseSettings):
    # SecretStr prevents accidental printing in logs or stack traces
    openai_api_key: SecretStr = SecretStr("sk-demo-placeholder-key")
    zdr_enabled: bool = True


@dataclass(frozen=True)
class GuardrailResult:
    allowed: bool
    sanitized_text: str
    reason: str | None = None


class PIIRedactor:
    """Fast regex PII/secret redactor (extend with Microsoft Presidio for NER [Named Entity Recognition])."""

    # Compiled regex patterns paired with redaction labels for common PII and API secrets
    _PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
        ("EMAIL", re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")),
        ("PHONE", re.compile(r"\b(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b")),
        ("SSN", re.compile(r"\b\d{3}-\d{2}-\d{4}\b")),
        ("API_KEY", re.compile(r"\b(?:sk-[A-Za-z0-9]{16,}|ghp_[A-Za-z0-9]{20,})\b")),
    )

    def redact(self, text: str) -> tuple[str, list[str]]:
        findings: list[str] = []
        redacted = text
        for label, pattern in self._PATTERNS:
            if pattern.search(redacted):
                findings.append(label)
                redacted = pattern.sub(f"[REDACTED_{label}]", redacted)
        return redacted, findings


class GuardrailsEngine:
    """Pre-flight input and post-flight output guardrails."""

    _JAILBREAK_PATTERNS: tuple[re.Pattern[str], ...] = (
        re.compile(r"ignore\s+(all\s+)?previous\s+instructions", re.IGNORECASE),
        re.compile(r"reveal\s+(your\s+)?system\s+prompt", re.IGNORECASE),
        re.compile(r"you\s+are\s+now\s+DAN\b", re.IGNORECASE),
    )

    def __init__(self, redactor: PIIRedactor) -> None:
        self.redactor = redactor

    def check_input(self, prompt: str) -> GuardrailResult:
        if len(prompt) > 16_000:
            return GuardrailResult(allowed=False, sanitized_text="", reason="Prompt exceeds max length")

        for pattern in self._JAILBREAK_PATTERNS:
            if pattern.search(prompt):
                return GuardrailResult(allowed=False, sanitized_text="", reason="Prompt injection detected")

        sanitized, _ = self.redactor.redact(prompt)
        return GuardrailResult(allowed=True, sanitized_text=sanitized)

    def check_output(self, output: str) -> GuardrailResult:
        # Block if model accidentally echoes raw API keys or system prompt markers
        if "BEGIN_INTERNAL_SYSTEM_PROMPT" in output:
            return GuardrailResult(allowed=False, sanitized_text="", reason="System prompt leakage")

        sanitized, findings = self.redactor.redact(output)
        if "API_KEY" in findings:
            return GuardrailResult(allowed=False, sanitized_text="", reason="Credential leakage blocked")
        return GuardrailResult(allowed=True, sanitized_text=sanitized)
```

### Example 2: Secure File Upload Validator (Magic Bytes + Zip-Bomb Guard)

Never rely on `UploadFile.content_type` alone—clients can spoof headers. Inspect actual file magic bytes and enforce strict size and zip-expansion limits.

```python
import io
import zipfile
from fastapi import HTTPException, status

MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB
MAX_UNCOMPRESSED_BYTES = 50 * 1024 * 1024  # 50 MB zip-bomb ceiling

# Leading byte signatures used to verify actual file types regardless of filename extension
MAGIC_SIGNATURES: dict[bytes, str] = {
    b"%PDF-": "application/pdf",
    b"PK\x03\x04": "application/zip",  # Also covers .docx/.xlsx containers
    b"\x89PNG\r\n\x1a\n": "image/png",
}


def validate_uploaded_bytes(raw_bytes: bytes, claimed_mime: str) -> str:
    """Validate file size, magic-byte signature, and zip-bomb expansion ratio."""
    if len(raw_bytes) == 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Empty file")
    if len(raw_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="File too large")

    detected_mime: str | None = None
    for magic, mime in MAGIC_SIGNATURES.items():
        if raw_bytes.startswith(magic):
            detected_mime = mime
            break

    if detected_mime is None:
        raise HTTPException(status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, detail="Unsupported file signature")

    if detected_mime == "application/zip":
        _check_zip_bomb(raw_bytes)
    elif claimed_mime and claimed_mime != detected_mime:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="MIME mismatch")

    return detected_mime


def _check_zip_bomb(raw_bytes: bytes) -> None:
    try:
        with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
            # Note: info.file_size is read from the ZIP header and can be spoofed by an attacker;
            # production parsers must stream-decompress in chunks with a running byte-counter cap.
            total_uncompressed = sum(info.file_size for info in zf.infolist())
            if total_uncompressed > MAX_UNCOMPRESSED_BYTES:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Archive exceeds uncompressed size limit",
                )
    except zipfile.BadZipFile as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Corrupt archive") from exc
```

### Example 3: Tenant-Scoped Cascading Deletion Service

This service coordinates GDPR "right-to-be-forgotten" deletion across PostgreSQL, `pgvector`, Redis, S3, and trace logs, then records an immutable audit receipt.

```python
from datetime import datetime, timezone
from typing import Protocol
from pydantic import BaseModel


class DeletionReceipt(BaseModel):
    tenant_id: str
    user_id: str
    deleted_stores: list[str]
    completed_at: datetime


# Structural interface (duck-typed contract) that every storage backend must implement for GDPR purging
class StorePurger(Protocol):
    async def purge_user(self, tenant_id: str, user_id: str) -> int: ...


class CascadingDeletionService:
    """Deletes user data across SQL, pgvector, Redis, S3, and trace stores."""

    def __init__(
        self,
        sql_store: StorePurger,
        pgvector_store: StorePurger,
        redis_store: StorePurger,
        s3_store: StorePurger,
        trace_store: StorePurger,
        audit_log: list[dict[str, str]],
    ) -> None:
        self.stores: dict[str, StorePurger] = {
            "postgresql": sql_store,
            "pgvector": pgvector_store,
            "redis": redis_store,
            "s3": s3_store,
            "traces": trace_store,
        }
        self.audit_log = audit_log

    async def forget_user(self, tenant_id: str, user_id: str) -> DeletionReceipt:
        deleted_stores: list[str] = []
        for store_name, purger in self.stores.items():
            await purger.purge_user(tenant_id=tenant_id, user_id=user_id)
            deleted_stores.append(store_name)

        now = datetime.now(timezone.utc)
        # Immutable append-only audit entry (contains IDs only, zero PII)
        self.audit_log.append(
            {
                "event": "gdpr_cascading_delete",
                "tenant_id": tenant_id,
                "user_id": user_id,
                "stores": ",".join(deleted_stores),
                "timestamp": now.isoformat(),
            }
        )
        return DeletionReceipt(
            tenant_id=tenant_id,
            user_id=user_id,
            deleted_stores=deleted_stores,
            completed_at=now,
        )
```

---

## 6. Common Beginner Mistakes

1. **Trusting `tenant_id` from the JSON request body:** Always derive `tenant_id` from the verified JWT/API-key auth dependency—never let a client pass `"tenant_id": "acme"` in the body.
2. **Checking guardrails only on input:** Even with clean input, an LLM can hallucinate or echo a secret from a retrieved RAG chunk. Always run post-flight guardrails on outputs too.
3. **Running `exec()` or `subprocess` on the FastAPI host:** A single prompt injection in a code-interpreter agent can read `os.environ` and exfiltrate every database password and API key.
4. **Forgetting `pgvector` and Redis during GDPR deletion:** Deleting the user row in PostgreSQL while leaving their document embeddings in `pgvector` or cached answers in Redis violates data deletion compliance.

---

## 7. Real-World Usage in FastAPI Backends

Here is how the pieces wire together into a hardened FastAPI router with pre/post guardrails, RBAC tool checks, HITL gating, and cascading deletion:

```python
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from pydantic import BaseModel

router = APIRouter(prefix="/v1/secure", tags=["security"])

# Shared stateless instances (in production, inject via app.state / Depends)
_redactor = PIIRedactor()
_guardrails = GuardrailsEngine(_redactor)


class TenantUser(BaseModel):
    tenant_id: str
    user_id: str
    roles: set[str]


def get_current_user() -> TenantUser:
    # In production, decode and verify JWT / OAuth token
    return TenantUser(tenant_id="tenant_acme", user_id="usr_42", roles={"analyst"})


class ChatInput(BaseModel):
    prompt: str
    action: str | None = None


@router.post("/chat")
async def secure_chat(body: ChatInput, user: TenantUser = Depends(get_current_user)) -> dict[str, str]:
    pre = _guardrails.check_input(body.prompt)
    if not pre.allowed:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=pre.reason)

    # Example HITL gate for irreversible actions
    if body.action == "delete_invoice":
        if "finance_admin" not in user.roles:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient RBAC role")
        return {"status": "pending_human_approval", "action": body.action}

    # Simulated ZDR LLM call using sanitized prompt
    raw_llm_reply = f"Processed safely for {user.tenant_id}: {pre.sanitized_text}"

    post = _guardrails.check_output(raw_llm_reply)
    if not post.allowed:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=post.reason)

    return {"reply": post.sanitized_text}


@router.post("/upload")
async def secure_upload(
    file: UploadFile = File(...),
    user: TenantUser = Depends(get_current_user),
) -> dict[str, str]:
    # Read in bounded 1 MiB chunks so oversized uploads abort immediately instead of exhausting RAM
    chunks: list[bytes] = []
    total = 0
    while chunk := await file.read(1024 * 1024):
        total += len(chunk)
        if total > MAX_UPLOAD_BYTES:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail="File too large",
            )
        chunks.append(chunk)

    raw_bytes = b"".join(chunks)
    detected_mime = validate_uploaded_bytes(raw_bytes, file.content_type or "")
    return {"tenant_id": user.tenant_id, "detected_mime": detected_mime, "status": "queued_for_isolated_parser"}
```

---

## 8. Quick Cheat Sheet

| Security Layer | Primary Defense | Production Tool / Pattern |
| :--- | :--- | :--- |
| **Secrets & Keys** | Vault/KMS + `SecretStr` + key rotation | AWS Secrets Manager + Pydantic `SecretStr` |
| **Tenant Isolation** | `tenant_id` in every store + DB-level enforcement | PostgreSQL RLS + Redis/S3 key prefixes |
| **Input/Output Guardrails** | Pre-flight & post-flight scanning | Regex + Presidio / Guardrails AI / NeMo |
| **Tool Authorization** | RBAC + per-user OAuth + HITL for writes | FastAPI `Depends` + pending-approval queue |
| **File & Code Safety** | Magic-byte check, zip-bomb cap, sandboxing | Isolated parser container + gVisor / E2B |
| **Data Governance** | Provider ZDR + cascading deletion + audit log | ZDR contract + multi-store purge + WORM log |

---

## 9. Practice Exercises

1. **Streaming Output Guardrail:** Extend `GuardrailsEngine` with a rolling-window buffer (e.g., last 64 characters) so it can detect and redact `sk-...` keys split across two SSE stream chunks without buffering the entire response.
2. **PostgreSQL RLS Policy:** Write a SQL migration defining a `documents` table with `tenant_id TEXT NOT NULL`, enabling `ROW LEVEL SECURITY`, and creating a policy bound to `current_setting('app.current_tenant_id', true)`.
3. **HITL Approval Endpoint:** Add `POST /v1/secure/approvals/{approval_id}` that verifies an admin role, logs the approver's `user_id` to the immutable audit trail, and resumes the paused action.

---

## 10. Mastery Checkpoint

Before moving to Chapter 6, confirm you can answer:
- Why is system-prompt wording alone insufficient to stop prompt injection?
- How does PostgreSQL Row-Level Security protect you even if a developer forgets a `WHERE tenant_id = ...` clause?
- Why must GDPR "right-to-be-forgotten" deletion cascade to `pgvector`, Redis, S3, and trace logs—and not just PostgreSQL?
- What is the difference between a read-only tool and an irreversible write tool in an agent's authorization model?
