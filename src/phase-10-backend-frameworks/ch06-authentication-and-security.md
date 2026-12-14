# Chapter 6: Authentication and Security

> **Navigation:** [← Chapter 5: Request and Response Handling](./ch05-request-and-response-handling.md) | [Phase 10 Home](./README.md) | [Chapter 7: FastAPI WebSockets, SSE & Real-Time Streaming →](./ch07-fastapi-websockets-and-streaming.md)

---

## 1. Introduction

Authentication proves **who** a user is; authorization decides **what** they are allowed to do; and security engineering ensures attackers cannot steal credentials, forge requests, or exploit your dependencies.

FastAPI gives you clean building blocks—like `OAuth2PasswordBearer`, `APIKeyHeader`, `CORSMiddleware`, and composable `Depends` guards—without locking you into a single auth vendor. In this chapter, you'll learn how to hash passwords properly, issue and rotate JWTs safely, integrate OAuth 2.0 / OIDC social login, enforce RBAC and object ownership, and defend against the OWASP Top 10.

---

## 2. Prerequisites

- [Chapter 3: Dependency Injection, Middleware and Lifecycle](./ch03-dependency-injection-middleware-and-lifecycle.md) — `Depends`, `Annotated`, and middleware.
- [Chapter 4: Validation and Serialization](./ch04-validation-and-serialization.md) — Pydantic v2 DTOs (`UserCreate`, `UserOut`).
- [Chapter 5: Request and Response Handling](./ch05-request-and-response-handling.md) — headers, cookies, and forms.

---

## 3. Simple Point-by-Point Explanations

### 1. Password Hashing (`Argon2` via `pwdlib` / `argon2-cffi`, `bcrypt`)
- **Plain analogy:** Never store passwords in plain text or fast hashes like SHA-256—that's like locking your front door with a paperclip. Password hashes are deliberately slow, salted, and one-way.
- **Technical meaning:**
  - **Argon2id** (via `pwdlib[argon2]` or `argon2-cffi`) is the modern gold standard: it is **memory-hard**, making GPU/ASIC brute-force attacks expensive.
  - **bcrypt** is a widely supported fallback (note its 72-byte password truncation limit).
  - **Event-loop tip:** Password hashing is CPU-intensive by design! Run `hash()` and `verify()` inside `await asyncio.to_thread(...)` so one login doesn't freeze your async FastAPI worker.

### 2. Sessions (Signed / Redis Server-Side Cookies)
- **Plain analogy:** A server-side session is a coat-check ticket: the browser holds only a random ticket ID, while the server (Redis) holds your actual coat and can cancel the ticket anytime.
- **Technical meaning:** Store an opaque random session ID in an `HttpOnly` cookie and keep the user's session state in Redis with a **TTL** (*Time-To-Live*, an automatic expiration timer). Unlike stateless JWTs, server-side sessions can be revoked *instantly* on logout or compromise.

### 3. JWT Access and Refresh Tokens (`PyJWT`)
- **Plain analogy:** An **access token** is a 15-minute visitor badge (accepted at every door without calling HR). A **refresh token** is a secure voucher you take back to the front desk to get a fresh 15-minute badge.
- **Technical meaning:** Using `PyJWT` (`import jwt`), you sign JSON claims (`sub` = subject/user ID, `iat` = issued-at timestamp, `exp` = expiration timestamp, `jti` = unique JWT ID, `type`) with `HS256` (symmetric HMAC-SHA256 with a shared secret) or `RS256` / `EdDSA` (asymmetric RSA / Ed25519 public-private key pairs, ideal when separate microservices verify tokens without holding the signing key). Keep access tokens short-lived (5–15 minutes) and refresh tokens longer-lived (7–30 days).

### 4. Token Rotation and Reuse Detection
- **Plain analogy:** Imagine single-use boarding passes. If someone tries to scan a pass that was already used, airport security knows the pass was copied—and immediately cancels *every* pass in that trip!
- **Technical meaning:** On each `/auth/refresh` call, invalidate the old refresh token and issue a brand-new refresh token (linked to the same `family_id` in Redis/DB). If an attacker or user replays an *already-used* refresh token, **reuse detection** triggers and revokes the entire token family, forcing re-login.

> **Deep Dive (Optional / Skim for Now):** **Why does refresh token rotation beat long-lived static refresh tokens?**
> With a static refresh token, if an attacker silently steals it, both the user and the attacker can mint new access tokens until the refresh token expires weeks later. With **rotation + reuse detection**, whichever party refreshes *second* presents an already-used `jti`, immediately alerting the backend to revoke the entire `family_id` and log everyone out. Pair this with **PKCE** (*Proof Key for Code Exchange*) in OAuth 2.0 public clients so an intercepted authorization code cannot be exchanged without the original `code_verifier`.

### 5. OAuth2 Flows in FastAPI (`OAuth2PasswordBearer`, `OAuth2PasswordRequestForm`)
- **Plain analogy:** `OAuth2PasswordBearer` is a security guard who checks the `Authorization: Bearer <token>` header on every request and tells Swagger UI where the login desk is.
- **Technical meaning:**
  - `oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/token")` extracts the Bearer token and wires up the **Authorize** button in Swagger UI (`/docs`).
  - `OAuth2PasswordRequestForm` parses standard form-encoded `username` and `password` fields on your `/auth/token` endpoint.

### 6. OAuth 2.0 and OpenID Connect with Authlib (Social Login)
- **Plain analogy:** Instead of creating a new password for every website, you show your verified government passport (Google or GitHub) and the site trusts it.
- **Technical meaning:** **OAuth 2.0** grants delegated authorization; **OpenID Connect (OIDC)** adds an identity layer (a signed `id_token` JWT with `sub`, `email`). With `authlib` (`OAuth` client for Starlette/FastAPI), you implement the **Authorization Code flow (with PKCE**—*Proof Key for Code Exchange*, which binds the code exchange to a per-request secret—and **`state` CSRF check)** to log users in via Google or GitHub.

### 7. Auth Libraries Awareness (`fastapi-users`, `authx`)
- **Plain analogy:** Sometimes you want to build your own custom engine; other times you want a pre-built, tested drivetrain.
- **Technical meaning:**
  - **`fastapi-users`:** Batteries-included registration, login, email verification, password reset, and OAuth2 routers for SQLAlchemy/Beanie.
  - **`authx`:** Lightweight JWT/cookie/session management for FastAPI.
  - Knowing when to use a library vs. writing custom `PyJWT` + `Depends` saves weeks on standard SaaS apps.

### 8. Authorization, RBAC, and Dependency Guards
- **Plain analogy:** Having a building badge (Authentication) doesn't let you open the server room or read someone else's HR file (Authorization).
- **Technical meaning:**
  - **RBAC (Role-Based Access Control):** Users have roles (`"admin"`, `"editor"`, `"viewer"`). Use a dependency factory `require_role("admin")` returning a `Depends` callable that checks `current_user.role` and raises `403 Forbidden`.
  - **Resource ownership checks:** Prevent **IDOR / BOLA** (Insecure Direct Object Reference) by creating a dependency like `get_owned_project(project_id, user)` that verifies `project.owner_id == user.id` (or `user.role == "admin"`).

### 9. API Keys (`APIKeyHeader`, Hashed in DB)
- **Plain analogy:** An API key is a spare house key for a machine or script—you never write the key's secret on a sticky note in the database; you store only its fingerprint.
- **Technical meaning:** Extract the key with `APIKeyHeader(name="X-API-Key")` using `Security(...)` (which works like `Depends(...)` but also registers the security scheme and scopes in OpenAPI/Swagger UI). Generate keys with a visible prefix (`sk_live_<random>`), store only `sha256(key)` (or HMAC-SHA256) in the database, look up by prefix/hash, and compare with `hmac.compare_digest` (constant-time comparison that prevents timing attacks from leaking prefix/byte matches).

### 10. Web & API Vulnerabilities (CSRF, XSS, Injection, SSRF)
- **CSRF (Cross-Site Request Forgery):** Tricking a logged-in browser into submitting a request to your API. *Defense:* Use `Authorization: Bearer` headers (not auto-sent by browsers) or, for cookie auth, `SameSite="lax"`/`"strict"` + CSRF tokens.
- **XSS (Cross-Site Scripting):** Injecting malicious `<script>` into HTML. *Defense:* Jinja2 auto-escapes `{{ var }}` by default; never render raw unsanitized user HTML, and set `HttpOnly` on auth cookies so JS cannot read them.
- **SQL/NoSQL Injection:** Concatenating user input into queries. *Defense:* Always use parameterized queries (SQLAlchemy bound parameters) and Pydantic-validated inputs.
- **SSRF (Server-Side Request Forgery):** Tricking your backend into fetching internal URLs like `http://169.254.169.254/latest/meta-data/` (cloud metadata). *Defense:* Validate user-supplied URLs against an allowlist, resolve DNS, and block private/loopback/link-local IP ranges.

### 11. Secure Cookies (`HttpOnly`, `Secure`, `SameSite`)
- **`HttpOnly=True`:** JavaScript (`document.cookie`) cannot read the cookie (blocks XSS token theft).
- **`Secure=True`:** Cookie is sent only over HTTPS.
- **`SameSite="lax"` (or `"strict"`):** Blocks cross-site POST requests from sending the cookie (mitigates CSRF).

### 12. Rate Limiting
- **Plain analogy:** A bouncer who only lets 60 people per minute through the door so one crowd can't crush the lobby.
- **Technical meaning:** Track request counts per IP or `user_id` in Redis (fixed window, sliding window, or token bucket) via a FastAPI dependency or ASGI middleware, returning `429 Too Many Requests` with a `Retry-After` header.

### 13. CORS Misconfiguration Trap
- **The trap:** Setting `allow_origins=["*"]` together with `allow_credentials=True` in `CORSMiddleware`!
- **Why it breaks/hurts:** The Fetch/CORS specification *forbids* wildcard `*` origins when credentials (cookies or `Authorization` headers) are allowed. Even worse, reflecting arbitrary `Origin` headers dynamically lets *any* malicious website make authenticated requests on behalf of your users. Always list explicit trusted origins (`["https://app.example.com"]`).

### 14. OWASP Top 10, Secrets Management & `pip-audit`
- **OWASP Top 10:** Prioritize Broken Object Level Authorization (BOLA/IDOR), Broken Authentication, Injection, Security Misconfiguration (open `/docs` or bad CORS), SSRF, and Vulnerable Components.
- **Secrets management:** Never commit `.env` files or API keys to Git. Load secrets via `pydantic-settings` from environment variables or a secret manager (AWS Secrets Manager, GCP Secret Manager, Vault), and rotate keys regularly.
- **Dependency vulnerabilities (`pip-audit`):** Run `pip-audit` in CI/CD to scan `requirements.txt` / `pyproject.toml` against known CVE databases.

---

## 4. How It Works Under the Hood

Here is the end-to-end flow for FastAPI OAuth2 login, JWT access + refresh token rotation with reuse detection, and RBAC `Depends` guards:

```mermaid
flowchart TB
    A["POST /auth/token (OAuth2PasswordRequestForm)"] --> B["Verify Argon2 Password (asyncio.to_thread)"]
    B --> C["Issue Access JWT (15m) + Refresh Token (family_id in Redis)"]
    C --> D["Client Calls Protected Route (Authorization: Bearer)"]
    D --> E["OAuth2PasswordBearer + PyJWT Decode"]
    E --> F["Depends(require_role('admin')) / Ownership Check"]
    F -->|"Authorized"| G["Route Handler"]
    F -->|"Denied"| H["401 / 403 Response"]
    C --> I["POST /auth/refresh"]
    I --> J{"Refresh Token Already Used?"}
    J -->|"No (Valid)"| K["Mark Old Used + Issue New Refresh Token"]
    J -->|"Yes (Reuse Detected!)"| L["Revoke Entire Token Family in Redis -> 401"]
```

---

## 5. Step-by-Step Code Examples

### Example 1: Argon2 Password Hashing + `PyJWT` Access & Refresh Rotation

```python
import asyncio
import secrets
from datetime import UTC, datetime, timedelta
from typing import Annotated

import jwt
from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from pwdlib import PasswordHash
from pydantic import BaseModel

SECRET_KEY = "replace-with-env-secret-at-least-32-bytes"
ALGORITHM = "HS256"

app = FastAPI()
password_hash = PasswordHash.recommended()  # Argon2id by default
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/token")

# In production, store refresh token state in Redis with TTL
REFRESH_STORE: dict[str, dict[str, object]] = {}


class TokenPair(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"


class RefreshRequest(BaseModel):
    refresh_token: str


def create_access_token(sub: str, role: str, minutes: int = 15) -> str:
    now = datetime.now(UTC)
    payload = {
        "sub": sub,
        "role": role,
        "type": "access",
        "iat": now,
        "exp": now + timedelta(minutes=minutes),
    }
    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)


def issue_refresh_token(sub: str, family_id: str | None = None) -> str:
    jti = secrets.token_urlsafe(32)
    REFRESH_STORE[jti] = {
        "sub": sub,
        "family_id": family_id or secrets.token_hex(8),
        "used": False,
        "revoked": False,
    }
    return jti


@app.post("/auth/token", response_model=TokenPair)
async def login(form: Annotated[OAuth2PasswordRequestForm, Depends()]) -> TokenPair:
    # Simulated stored Argon2 hash for demo
    stored_hash = await asyncio.to_thread(password_hash.hash, "super-secret")
    valid = await asyncio.to_thread(password_hash.verify, form.password, stored_hash)
    if not valid:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Bad credentials")

    return TokenPair(
        access_token=create_access_token(sub=form.username, role="admin"),
        refresh_token=issue_refresh_token(sub=form.username),
    )


@app.post("/auth/refresh", response_model=TokenPair)
async def refresh_tokens(body: RefreshRequest) -> TokenPair:
    record = REFRESH_STORE.get(body.refresh_token)
    if not record or record["revoked"]:
        raise HTTPException(status_code=401, detail="Invalid refresh token")

    if record["used"]:
        # Reuse detected! Revoke entire family
        family_id = record["family_id"]
        for item in REFRESH_STORE.values():
            if item["family_id"] == family_id:
                item["revoked"] = True
        raise HTTPException(status_code=401, detail="Token reuse detected; family revoked")

    record["used"] = True
    sub = str(record["sub"])
    return TokenPair(
        access_token=create_access_token(sub=sub, role="admin"),
        refresh_token=issue_refresh_token(sub=sub, family_id=str(record["family_id"])),
    )
```

### Example 2: RBAC `require_role` Dependency & Resource Ownership Check

```python
from typing import Annotated

import jwt
from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from pydantic import BaseModel

SECRET_KEY = "replace-with-env-secret-at-least-32-bytes"
ALGORITHM = "HS256"

app = FastAPI()
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/token")


class CurrentUser(BaseModel):
    username: str
    role: str


async def get_current_user(token: Annotated[str, Depends(oauth2_scheme)]) -> CurrentUser:
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        if payload.get("type") != "access":
            raise ValueError("Not an access token")
        return CurrentUser(username=str(payload["sub"]), role=str(payload["role"]))
    except (jwt.PyJWTError, KeyError, ValueError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
            headers={"WWW-Authenticate": "Bearer"},
        )


def require_role(*allowed_roles: str):
    async def role_checker(
        user: Annotated[CurrentUser, Depends(get_current_user)],
    ) -> CurrentUser:
        if user.role not in allowed_roles:
            raise HTTPException(status_code=403, detail="Insufficient permissions")
        return user

    return role_checker


@app.delete("/admin/users/{user_id}")
async def admin_delete_user(
    user_id: int,
    admin: Annotated[CurrentUser, Depends(require_role("admin"))],
) -> dict[str, object]:
    return {"deleted_user_id": user_id, "by": admin.username}


@app.get("/projects/{project_id}")
async def get_project(
    project_id: int,
    user: Annotated[CurrentUser, Depends(get_current_user)],
) -> dict[str, object]:
    # Simulate DB fetch
    project_owner = "ada"
    if project_owner != user.username and user.role != "admin":
        raise HTTPException(status_code=403, detail="Not your project")
    return {"project_id": project_id, "owner": project_owner}
```

### Example 3: Hashed `APIKeyHeader` & Safe CORS Configuration

```python
import hashlib
import hmac
from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException, Security
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import APIKeyHeader

app = FastAPI()

# Safe CORS: explicit origins when allow_credentials=True
app.add_middleware(
    CORSMiddleware,
    allow_origins=["https://app.example.com"],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Authorization", "Content-Type", "X-API-Key"],
)

api_key_header = APIKeyHeader(name="X-API-Key", auto_error=False)

# Simulated DB: prefix -> sha256(full_key)
STORED_KEY_HASHES = {
    "sk_live_demo": hashlib.sha256(b"sk_live_demo_secret123").hexdigest(),
}


async def verify_api_key(
    raw_key: Annotated[str | None, Security(api_key_header)],
) -> str:
    if not raw_key or "_" not in raw_key:
        raise HTTPException(status_code=401, detail="Missing or malformed API key")

    prefix = "_".join(raw_key.split("_")[:3])
    expected_hash = STORED_KEY_HASHES.get(prefix)
    candidate_hash = hashlib.sha256(raw_key.encode()).hexdigest()

    if not expected_hash or not hmac.compare_digest(candidate_hash, expected_hash):
        raise HTTPException(status_code=401, detail="Invalid API key")

    return prefix


@app.get("/machine/metrics")
async def machine_metrics(client: Annotated[str, Depends(verify_api_key)]) -> dict[str, str]:
    return {"client_prefix": client, "status": "ok"}
```

---

## 6. Common Beginner Mistakes

1. **Blocking the event loop with Argon2/bcrypt:** Calling `password_hash.verify()` directly in an `async def` route freezes every other concurrent request for ~50–200 ms. Always offload to `await asyncio.to_thread(...)`.
2. **Storing plaintext API keys or JWT secrets in code:** If your DB leaks, plaintext API keys are immediately usable. Store only SHA-256/HMAC hashes of API keys, and load secrets from environment variables.
3. **The `allow_origins=["*"]` + `allow_credentials=True` CORS trap:** Browsers reject wildcard `*` with credentials, and dynamically echoing `Origin` opens your app to cross-origin credential theft. Always whitelist exact origins.
4. **Skipping ownership checks (IDOR/BOLA):** Checking `Depends(get_current_user)` only proves the user is logged in—it doesn't prove they own `/invoices/99`. Always verify `invoice.owner_id == user.id` (or admin role).
5. **Using long-lived access tokens with no refresh rotation:** A 30-day JWT cannot be revoked easily if stolen. Use short-lived access tokens (5–15 min) paired with rotating refresh tokens.

---

## 7. Real-World Usage

- **SaaS Backends:** Argon2id password login + short-lived `PyJWT` access tokens + Redis-backed refresh token rotation + `require_role("owner", "admin")` dependencies.
- **Social Login (Google/GitHub):** `authlib` handles OIDC Authorization Code + PKCE flows, then your backend issues its own internal session cookie or JWT pair.
- **CI/CD Security Gates:** Running `pip-audit` on every pull request and enforcing `HttpOnly`, `Secure`, `SameSite="lax"` cookies in production config.

---

## 8. Quick Cheat Sheet

| Security Concept | FastAPI / Python Tool | Rule of Thumb |
| :--- | :--- | :--- |
| Password hashing | `pwdlib` (Argon2id) / `bcrypt` | Run in `asyncio.to_thread()` |
| JWT signing | `PyJWT` (`HS256` / `RS256` / `EdDSA`) | Short `exp` (5–15m) for access |
| Refresh tokens | Redis family + `used` flag | Revoke whole family on reuse |
| OAuth2 bearer | `OAuth2PasswordBearer(tokenUrl=...)` | Powers Swagger Authorize button |
| Social login | `authlib` (OAuth 2.0 + OIDC) | Always use PKCE + `state` |
| RBAC & Ownership | `Depends(require_role("admin"))` | Check role AND resource owner |
| API keys | `APIKeyHeader` + `sha256` + `compare_digest` | Never store raw API keys |
| Secure cookies | `httponly=True, secure=True, samesite="lax"` | Protects against XSS & CSRF |
| CORS | `CORSMiddleware` | Explicit origins with credentials |
| Dependency CVEs | `pip-audit` | Run in CI on every build |

---

## 9. Practice Exercises

1. **RBAC + Ownership Guard:** Write a FastAPI `Depends` helper `get_owned_note(note_id, user)` that returns `404` if the note doesn't exist, `403` if `note.owner != user.username`, and the note otherwise.
2. **Refresh Reuse Test:** Run the Example 1 `/auth/token` and `/auth/refresh` endpoints, refresh once to get a second token, and then replay the *first* refresh token. Confirm the entire family is revoked.
3. **Audit Your Environment:** Run `pip-audit` in your project's virtual environment and inspect the output.

---

## 10. Mastery Checkpoint

- [ ] Can I explain why Argon2id (via `pwdlib`/`argon2-cffi`) is preferred over SHA-256 and why it should run in `asyncio.to_thread`?
- [ ] Do I understand the difference between server-side Redis sessions and stateless JWTs?
- [ ] Can I implement JWT access/refresh token rotation with reuse detection?
- [ ] Can I wire up `OAuth2PasswordBearer`, `OAuth2PasswordRequestForm`, and Swagger's Authorize button?
- [ ] Do I know when to use `authlib` (OIDC social login) or `fastapi-users`/`authx`?
- [ ] Can I build `require_role(...)` and ownership dependencies to prevent RBAC/IDOR bugs?
- [ ] Can I explain how to defend against CSRF, XSS, SQLi, SSRF, and the `allow_origins=["*"]` + `allow_credentials=True` CORS trap?
- [ ] Do I know how to hash API keys, configure secure cookies, add rate limiting, manage secrets, and run `pip-audit`?

---

> **Next:** [Chapter 7: FastAPI WebSockets, SSE & Real-Time Streaming →](./ch07-fastapi-websockets-and-streaming.md)
