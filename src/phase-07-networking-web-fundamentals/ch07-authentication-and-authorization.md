# Chapter 7: Authentication and Authorization

> **Navigation:** [← Chapter 6: REST API Design](./ch06-rest-api-design.md) | [Phase 7 Home](./README.md) | [Chapter 8: Build a Simple HTTP Server →](./ch08-build-a-simple-http-server.md)

---

## 1. Introduction

Every real backend eventually has to answer two fundamental security questions:

1. **Who are you?** (**Authentication / AuthN**)
2. **What are you allowed to do?** (**Authorization / AuthZ**)

Think of an **airport**:
- At security, you show your **passport or government ID**. The officer checks that your face matches the photo and the document is genuine. That proves *who you are* — **Authentication**.
- At the boarding gate, you scan your **boarding pass**. Having a valid passport is not enough to sit in Seat 4A on Flight 204 or walk into the First Class Lounge. Your boarding pass encodes *what you are allowed to access* — **Authorization**.

Or think of a **hotel**:
- At the front desk, you show your ID and credit card (**Authentication**).
- The receptionist hands you a **plastic keycard** (**token / session**). Every time you tap that keycard at your room door, the gym, or the elevator, the lock doesn't ask for your passport again — it checks the keycard's permissions and expiration (**Authorization**).

In HTTP APIs, security bugs happen when developers confuse these two steps, store passwords in reversible or fast-to-crack ways, leak secrets in tokens, or compare cryptographic signatures with `==`. By the end of this chapter, you will understand how modern Python backends handle passwords (`bcrypt`, `argon2-cffi`), stateful sessions and cookies, stateless JWTs (`PyJWT`, `joserfc`), access and refresh tokens, OAuth 2.0 (`Authlib`) and OpenID Connect (OIDC), RBAC and permission systems, and Python's `secrets` and `hmac` (`hmac.compare_digest`).

---

## 2. Prerequisites

Before starting this chapter, you should be comfortable with:
- HTTP requests, headers, status codes (`401 Unauthorized` vs. `403 Forbidden`), and cookies from [Chapter 4](./ch04-http-protocol.md).
- Why HTTPS/TLS is required to protect credentials and tokens in transit from [Chapter 5](./ch05-https-and-tls.md).
- REST resource endpoints from [Chapter 6](./ch06-rest-api-design.md).
- Basic Python dictionaries, `hashlib`, `bytes` vs. `str`, and JSON handling.

---

## 3. Simple Point-by-Point Explanations

### 3.1 Authentication vs. Authorization

| Concept | Question Answered | Airport Analogy | HTTP Status on Failure |
| :--- | :--- | :--- | :--- |
| **Authentication (AuthN)** | "Who are you?" | Checking your passport at security | `401 Unauthorized` (unauthenticated — missing or invalid credentials) |
| **Authorization (AuthZ)** | "Are you allowed to do this?" | Checking your boarding pass at the gate | `403 Forbidden` (authenticated, but lacks permission) |

**Key rule:** Authentication always comes *before* authorization. You cannot decide whether a user is allowed to delete invoice `#42` if you don't even know which user is making the request.

---

### 3.2 Password Hashing

**Never store plaintext passwords.** If your database is leaked (via SQL injection, a misconfigured backup, or an insider), every user's password — and often their email/bank password if they reuse passwords — is exposed.

**Why not just use `hashlib.sha256(password.encode()).hexdigest()`?**
SHA-256 is designed to be **blazingly fast** (for checking file integrity). A modern GPU can compute **billions** of SHA-256 hashes per second. An attacker with a leaked database can brute-force weak or medium passwords in minutes.

Instead, password hashing uses a **one-way, intentionally slow Key Derivation Function (KDF)** with a built-in **work factor** (cost):
- You can verify a password by hashing the login attempt with the same parameters and comparing the result to the stored hash.
- You cannot "decrypt" a password hash back into the original password.
- You can increase the work factor over time as hardware gets faster.

---

### 3.3 Salting

Suppose two users, Alice and Bob, both pick `"hunter2"` as their password. Without a salt:
- `hash("hunter2")` produces the **exact same output** for both users.
- An attacker can precompute a giant lookup table (**rainbow table**) of common passwords and crack thousands of accounts at once.

A **salt** is a unique, cryptographically random string generated **for each user** when they set or change their password:
- `salt = random_bytes(16)` (unique per password, *not* secret — stored right alongside the hash).
- Now Alice's stored value is `hash(alice_salt + "hunter2")` and Bob's is `hash(bob_salt + "hunter2")`.
- Their stored hashes look completely different, rainbow tables are useless, and the attacker must crack each user one by one.

Modern libraries (`bcrypt` and `argon2-cffi`) **generate and embed the salt automatically** inside the output string, so you store a single string per user.

---

### 3.4 `bcrypt`

`bcrypt` is a battle-tested password hashing algorithm based on the Blowfish cipher. It has been the industry workhorse for over two decades.

- **Work factor (`rounds`):** Defaults to `12` (`2**12 = 4,096` iterations). Each increment doubles the CPU time.
- **Output format:** `$2b$12$<22-char salt><31-char hash>` — algorithm version, cost factor, salt, and hash all in one string.
- **72-byte limit:** `bcrypt` silently truncates passwords longer than **72 bytes** (UTF-8 encoded). If you use `bcrypt`, enforce a reasonable max length or pre-hash carefully (though for new projects, Argon2id is preferred).

```python
import bcrypt

password_bytes = "correct-horse-battery-staple".encode("utf-8")
hashed = bcrypt.hashpw(password_bytes, bcrypt.gensalt(rounds=12))
is_valid = bcrypt.checkpw(password_bytes, hashed)
```

---

### 3.5 Argon2 (`argon2-cffi`)

**Argon2** won the Password Hashing Competition (2015) and is the **OWASP-recommended** algorithm for new applications. Its hybrid variant, **Argon2id**, resists both:
- **GPU/ASIC brute-force attacks** (because it is **memory-hard** — each hash requires megabytes of RAM, which GPUs lack per core).
- **Side-channel / cache-timing attacks** (because it mixes data-independent and data-dependent memory passes).

In Python, use the `argon2-cffi` package (`PasswordHasher`):
- Automatically generates a random salt and uses Argon2id by default.
- Raises `argon2.exceptions.VerifyMismatchError` on wrong passwords (instead of returning `False`), so wrap `verify()` in `try/except`.
- Supports `ph.check_needs_rehash(stored_hash)` so you can transparently upgrade old hashes when users log in after you raise your security parameters.

> **Deep Dive (Optional / Skim for Now): Argon2id Tuning Parameters**
> `PasswordHasher` exposes three main knobs:
> - `time_cost` (iterations, e.g., `3`): How many passes over memory to perform. Higher = slower CPU time.
> - `memory_cost` (KiB, e.g., `65536` = 64 MiB): How much RAM each hash computation requires. This is what crushes GPU cracking.
> - `parallelism` (threads/lanes, e.g., `4`): How many parallel lanes to use.
>
> **Rule of thumb (OWASP):** Aim for ~100–300 ms per login on your production server (e.g., `memory_cost=19456` / 19 MiB with `time_cost=2`, or `65536` / 64 MiB with `time_cost=3`), so legitimate logins feel instant while attackers are bottlenecked by RAM.

---

### 3.6 Sessions and Cookies

HTTP is stateless, so once a user logs in, how does the server remember them on the next request?

With **server-side sessions**:
1. User submits username + password to `POST /login`.
2. Server verifies the password, generates a high-entropy random `session_id` (using `secrets.token_urlsafe(32)`), and stores `{session_id: {"user_id": 42, "expires_at": ...}}` in Redis or a database.
3. Server responds with `Set-Cookie: session_id=...; HttpOnly; Secure; SameSite=Lax; Path=/`.
4. The browser automatically attaches `Cookie: session_id=...` on every future request to that domain.
5. To log out or revoke access immediately, the server simply deletes `session_id` from the session store.

**Essential cookie security flags:**
- `HttpOnly`: Prevents JavaScript (`document.cookie`) from reading the cookie — protects against **XSS (Cross-Site Scripting)** token theft.
- `Secure`: Browser only sends the cookie over HTTPS.
- `SameSite=Lax` (or `Strict`): Controls whether the browser sends the cookie on cross-site requests — primary defense against **CSRF (Cross-Site Request Forgery)** (tricking a logged-in user's browser into sending an unwanted request).

---

### 3.7 JWT (`PyJWT`, `joserfc`)

A **JSON Web Token (JWT, RFC 7519)** is a self-contained, digitally signed string with three Base64URL-encoded parts separated by dots:

```text
<header>.<payload>.<signature>
```

1. **Header:** Algorithm and token type, e.g. `{"alg": "HS256", "typ": "JWT"}` (`HS256` uses a **symmetric** shared secret; `RS256` uses an **asymmetric** RSA public/private keypair).
2. **Payload (Claims):** Key-value pairs like `sub` (subject/user ID), `exp` (expiration Unix timestamp), `iat` (issued at), `iss` (issuer), `aud` (audience), and custom claims like `role`.
3. **Signature:** Cryptographic proof that the header and payload were created by someone holding the signing key and were not tampered with.

**Critical JWT rules:**
- **Signed ≠ Encrypted!** Anyone who intercepts a JWT can Base64-decode the header and payload and read every claim. **Never put passwords, secrets, or sensitive PII (Personally Identifiable Information, e.g., email, phone, SSN) in a JWT payload** (unless you specifically use **JWE — JSON Web Encryption**).
- **Always validate `alg`, `exp`, `iss`, and `aud`.** Never accept `"alg": "none"`.
- **Stateless revocation is hard:** Because the server doesn't look up a session store, a leaked JWT stays valid until `exp` unless you maintain a blocklist or use short lifetimes.

**Python libraries:**
- **`PyJWT`:** Simple, widely used (`jwt.encode(...)`, `jwt.decode(..., algorithms=["HS256"])`).
- **`joserfc`:** Modern, strict, RFC-compliant Python library for all **JOSE** (*JSON Object Signing and Encryption*) specs (**JWS** = signed token, **JWE** = encrypted token, **JWK** = JSON-formatted key, **JWT** = JSON Web Token), actively maintained by the author of Authlib. Great when you need key rotation (`JWK` sets) or strict claim validation.

---

### 3.8 Access and Refresh Tokens

Returning to the **hotel keycard** analogy:
- **Access Token (short-lived, e.g. 5–15 minutes):** Your room keycard. You present it on every API call (`Authorization: Bearer <access_token>`). Because it expires quickly, the damage from a stolen access token is limited.
- **Refresh Token (longer-lived, e.g. 7–30 days):** A special voucher kept safely (e.g., in an `HttpOnly; Secure` cookie or secure mobile storage) used *only* at `POST /auth/refresh` to obtain a fresh access token without forcing the user to type their password again.

**Best practices for refresh tokens:**
- **Refresh Token Rotation:** Every time a refresh token is used, issue a *new* refresh token and invalidate the old one.
- **Reuse Detection:** If an already-used refresh token is presented again, someone likely stole it — immediately revoke the entire token family for that user and require re-login.
- **Store refresh tokens (or their hashes) server-side** so you can revoke them on logout or password change.

---

### 3.9 OAuth 2.0 (`Authlib`)

**OAuth 2.0 (RFC 6749)** is an **authorization framework** (delegated access), *not* an authentication protocol by itself.

Think of **valet parking**: you give the valet a **valet key** that starts the car and locks the doors, *without* giving them your master key that opens the glovebox and trunk. Similarly, OAuth 2.0 lets a third-party app ("Client") access your Google Drive files or GitHub repos with limited **scopes** (e.g., `read:user`) without you ever giving that app your Google or GitHub password.

**The 4 OAuth 2.0 roles:**
1. **Resource Owner:** You (the user).
2. **Client:** The application requesting access (e.g., your Python web app).
3. **Authorization Server:** Issues tokens after you log in and click "Allow" (e.g., Google Accounts, GitHub, Keycloak).
4. **Resource Server:** The API hosting your protected data (e.g., Google Drive API).

In Python, **`Authlib`** is the premier library for both OAuth 2.0 clients (integrating with FastAPI/Flask/Starlette/httpx) and building your own OAuth 2.0 / OIDC provider.

> **Deep Dive (Optional / Skim for Now): Authorization Code Flow with PKCE**
> Modern OAuth 2.0 (RFC 7636 + OAuth 2.1 draft) requires **PKCE** (*Proof Key for Code Exchange*) for public clients and recommends it for all clients:
> 1. Before redirecting the user to `/authorize`, your app generates a random secret `code_verifier` and hashes it into `code_challenge = BASE64URL(SHA256(code_verifier))`.
> 2. Your app sends `code_challenge` and `code_challenge_method=S256` in the authorization URL.
> 3. After the user approves, the Authorization Server redirects back with a short-lived, single-use `code`.
> 4. Your backend exchanges `code` + the original `code_verifier` at `/token`. Even if an attacker intercepted `code` in transit, they cannot exchange it without `code_verifier`.

---

### 3.10 OpenID Connect (OIDC)

Remember: OAuth 2.0 only gives you an **access token** (a valet key for an API) — it does *not* tell your app who the user is in a standardized way.

**OpenID Connect (OIDC)** is a thin **identity layer built on top of OAuth 2.0**:
- Your app includes `openid` (plus `profile`, `email`) in the OAuth `scope`.
- The Authorization Server returns an **`id_token`** (a signed JWT) alongside the `access_token`.
- The `id_token` contains standard identity claims: `sub` (unique user ID), `email`, `email_verified`, `name`, `iss`, `aud`, `exp`, and `nonce` (prevents replay attacks).
- Your app can also call the standard `/userinfo` endpoint with the access token.

**Summary:**
- **OAuth 2.0** = *Authorization* ("This app may read my calendar").
- **OIDC** = *Authentication* on top of OAuth 2.0 ("Log in with Google / GitHub / Okta").

---

### 3.11 RBAC (Role-Based Access Control)

**RBAC** groups permissions into named **roles** instead of assigning permissions one-by-one to every user:

```text
User ("alice") ──▶ Role ("editor") ──▶ Permissions ("articles:read", "articles:write")
User ("bob")   ──▶ Role ("admin")  ──▶ Permissions ("articles:read", "articles:write", "users:ban")
```

- Easy to audit ("Who has the `admin` role?").
- Cleanly decouples user accounts from individual endpoint checks.
- Works best when roles are coarse-grained (`viewer`, `editor`, `billing_admin`, `admin`).

---

### 3.12 Permission Systems

RBAC alone answers *"Is Alice an editor?"*, but real apps also need **fine-grained permissions** and **resource-level (object-level) authorization**:
- **Action/Resource permissions:** Checking `require_permission("invoices:refund")` rather than `require_role("admin")`, so you can rearrange roles later without rewriting route handlers.
- **Ownership / ABAC (Attribute-Based Access Control):** Even if Alice has the `"orders:read"` permission, she should only read *her own* orders (`order.owner_id == current_user.id`), unless she also has `"orders:read_all"`.
- **Broken Object Level Authorization (BOLA / IDOR):** The #1 API vulnerability in OWASP API Top 10 happens when an endpoint checks authentication (`401`) and role (`editor`), but forgets to verify that the requested `order_id` actually belongs to `current_user`.

---

### 3.13 `secrets`, `hmac`, and Constant-Time Comparison (`hmac.compare_digest`)

- **Never use Python's `random` module for security.** `random` uses Mersenne Twister, which is predictable if an attacker observes enough outputs. Always use **`secrets`** (`secrets.token_urlsafe(32)`, `secrets.token_hex(32)`, `secrets.randbelow()`), which reads from the OS cryptographically secure RNG (`/dev/urandom` / `getrandom()`).
- **`hmac` (Hash-based Message Authentication Code):** Combines a secret key with a message using a cryptographic hash (e.g., `HMAC-SHA256`). Used to sign cookies, verify GitHub/Stripe webhooks, and authenticate API requests.
- **Timing Attacks & `hmac.compare_digest(a, b)`:** Python's `==` operator stops on the **first mismatched byte**. By measuring response times over thousands of requests, an attacker can guess a secret HMAC signature one byte at a time! `hmac.compare_digest(expected, actual)` always compares **every byte** in constant time, closing the **timing side-channel** (leaking secret bytes via tiny differences in comparison time).

---

## 4. How It Works Under the Hood

### OAuth 2.0 (Authorization Code + PKCE) & Access/Refresh Token Flow

```mermaid
sequenceDiagram
    participant User as "User (Browser)"
    participant App as "Your Backend (Client)"
    participant Auth as "Authorization Server"
    participant API as "Resource Server (API)"

    User->>App: "1. Click Login"
    App-->>User: "2. Redirect to Auth Server (client_id, scope, code_challenge)"
    User->>Auth: "3. Authenticate & Approve Consent"
    Auth-->>User: "4. Redirect back with authorization code"
    User->>App: "5. Send authorization code"
    App->>Auth: "6. POST /token (code + code_verifier)"
    Auth-->>App: "7. Return access_token (short-lived) + refresh_token"
    App->>API: "8. GET /resource (Authorization: Bearer access_token)"
    API-->>App: "9. 200 OK (Protected Data)"
    Note over App,Auth: "When access_token expires:"
    App->>Auth: "10. POST /token (grant_type=refresh_token)"
    Auth-->>App: "11. New access_token + rotated refresh_token"
```

### How Argon2id & `bcrypt` Resist Attacks

1. **Salting** ensures identical passwords produce different hashes.
2. **Work factor / iterations** force every single guess to take milliseconds instead of nanoseconds.
3. **Memory hardness (Argon2id)** forces each guess to allocate tens of megabytes of RAM, neutralizing massively parallel GPU rigs.

---

## 5. Step-by-Step Code Examples

### Example 1: Password Hashing with `argon2-cffi`

```python
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError

ph = PasswordHasher(
    time_cost=3,
    memory_cost=65536,  # 64 MiB
    parallelism=4,
)

# 1. Registration: hash the password (salt is generated automatically)
stored_hash = ph.hash("correct-horse-battery-staple")
print("Stored hash:", stored_hash)

# 2. Login: verify the password
try:
    ph.verify(stored_hash, "correct-horse-battery-staple")
    print("Login succeeded!")
    # 3. Transparently upgrade hash if security parameters increased
    if ph.check_needs_rehash(stored_hash):
        new_hash = ph.hash("correct-horse-battery-staple")
        print("Rehashed to newer parameters:", new_hash)
except VerifyMismatchError:
    print("Invalid credentials")
```

### Example 2: `secrets`, `hmac`, and Constant-Time Webhook Verification

```python
import hashlib
import hmac
import secrets


def generate_session_id() -> str:
    """Generate a 256-bit URL-safe session token."""
    return secrets.token_urlsafe(32)


def sign_payload(secret_key: bytes, payload: bytes) -> str:
    """Compute an HMAC-SHA256 hex signature for a payload."""
    return hmac.new(secret_key, payload, hashlib.sha256).hexdigest()


def verify_signature(secret_key: bytes, payload: bytes, received_sig: str) -> bool:
    """Verify an HMAC signature in constant time to prevent timing attacks."""
    expected_sig = sign_payload(secret_key, payload)
    return hmac.compare_digest(expected_sig, received_sig)


key = secrets.token_bytes(32)
body = b'{"event": "invoice.paid", "amount": 4900}'
sig = sign_payload(key, body)

assert verify_signature(key, body, sig) is True
assert verify_signature(key, body, "tampered" + sig[8:]) is False
print("Session ID:", generate_session_id())
print("Signature verified cleanly!")
```

### Example 3: Creating & Verifying JWTs with `PyJWT` and `joserfc`

```python
from datetime import datetime, timedelta, timezone
import jwt  # PyJWT
from joserfc import jwt as jose_jwt
from joserfc.jwk import OctKey

SECRET = "super-secret-signing-key-at-least-32-bytes"
now = datetime.now(timezone.utc)

# --- Option A: PyJWT ---
payload = {
    "sub": "user_42",
    "role": "editor",
    "iss": "https://auth.example.com",
    "aud": "https://api.example.com",
    "iat": now,
    "exp": now + timedelta(minutes=15),
}
token = jwt.encode(payload, SECRET, algorithm="HS256")
decoded = jwt.decode(
    token,
    SECRET,
    algorithms=["HS256"],
    issuer="https://auth.example.com",
    audience="https://api.example.com",
)
print("PyJWT decoded sub:", decoded["sub"])

# --- Option B: joserfc (strict RFC-compliant JOSE/JWT) ---
oct_key = OctKey.import_key(SECRET.encode("utf-8"))
jose_token = jose_jwt.encode({"alg": "HS256"}, {"sub": "user_42", "exp": int((now + timedelta(minutes=15)).timestamp())}, oct_key)
claims_requests = jose_jwt.JWTClaimsRegistry(exp={"essential": True})
parsed = jose_jwt.decode(jose_token, oct_key)
claims_requests.validate(parsed.claims)
print("joserfc decoded claims:", parsed.claims)
```

### Example 4: Access + Refresh Token Rotation Store

```python
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import hashlib
import secrets


@dataclass
class RefreshRecord:
    user_id: str
    family_id: str
    expires_at: datetime
    used: bool = False


class RefreshTokenStore:
    """In-memory refresh token store demonstrating rotation & reuse detection."""

    def __init__(self) -> None:
        self._records: dict[str, RefreshRecord] = {}

    @staticmethod
    def _hash_token(raw_token: str) -> str:
        return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()

    def issue(self, user_id: str, family_id: str | None = None) -> str:
        raw_token = secrets.token_urlsafe(32)
        self._records[self._hash_token(raw_token)] = RefreshRecord(
            user_id=user_id,
            family_id=family_id or secrets.token_hex(8),
            expires_at=datetime.now(timezone.utc) + timedelta(days=7),
        )
        return raw_token

    def rotate(self, raw_token: str) -> tuple[str, str]:
        token_hash = self._hash_token(raw_token)
        record = self._records.get(token_hash)
        if record is None or datetime.now(timezone.utc) > record.expires_at:
            raise PermissionError("Invalid or expired refresh token")

        if record.used:
            # Reuse detected! Revoke the entire token family.
            self._records = {
                k: v for k, v in self._records.items() if v.family_id != record.family_id
            }
            raise PermissionError("Refresh token reuse detected; family revoked")

        record.used = True
        new_refresh = self.issue(record.user_id, family_id=record.family_id)
        return record.user_id, new_refresh


store = RefreshTokenStore()
rt1 = store.issue("user_42")
uid, rt2 = store.rotate(rt1)
print("Rotated for:", uid)
```

### Example 5: OAuth 2.0 + OIDC Client Flow with `Authlib`

```python
import secrets
from authlib.integrations.httpx_client import OAuth2Client

client = OAuth2Client(
    client_id="my-app-client-id",
    client_secret="my-app-client-secret",
    scope="openid email profile",
    redirect_uri="https://app.example.com/callback",
    code_challenge_method="S256",
)

# 1. Build the authorization URL with state + PKCE code_verifier
code_verifier = secrets.token_urlsafe(32)
authorization_url, state = client.create_authorization_url(
    "https://accounts.example.com/o/oauth2/v2/auth",
    code_verifier=code_verifier,
)
print("Redirect user to:", authorization_url)

# 2. After callback returns ?code=...&state=..., exchange code for tokens:
# token = client.fetch_token(
#     "https://oauth2.example.com/token",
#     authorization_response=callback_url,
#     code_verifier=code_verifier,
# )
```

### Example 6: RBAC & Resource-Ownership Permission Checker

```python
from dataclasses import dataclass

ROLE_PERMISSIONS: dict[str, set[str]] = {
    "viewer": {"orders:read"},
    "editor": {"orders:read", "orders:write"},
    "admin": {"orders:read", "orders:write", "orders:read_all", "users:ban"},
}


@dataclass
class User:
    id: str
    roles: set[str]

    def permissions(self) -> set[str]:
        perms: set[str] = set()
        for role in self.roles:
            perms.update(ROLE_PERMISSIONS.get(role, set()))
        return perms


def can_read_order(user: User, order_owner_id: str) -> bool:
    perms = user.permissions()
    if "orders:read_all" in perms:
        return True
    return "orders:read" in perms and user.id == order_owner_id


alice = User(id="u_1", roles={"viewer"})
assert can_read_order(alice, "u_1") is True
assert can_read_order(alice, "u_2") is False  # Prevents BOLA/IDOR!
```

---

## 6. Common Beginner Mistakes

1. **Storing passwords with SHA-256 or MD5 (even with a salt):** Fast hashes allow billions of guesses per second on GPUs. Always use `argon2-cffi` or `bcrypt`.
2. **Putting sensitive data inside a JWT payload:** JWTs are Base64URL-encoded, not encrypted. Anyone with the token can read the payload.
3. **Forgetting to pass `algorithms=[...]` to `jwt.decode()`:** Without an explicit allowlist, older libraries were vulnerable to `"alg": "none"` or key-confusion attacks (`RS256` vs `HS256`).
4. **Using `==` to compare API keys, CSRF tokens, or HMAC signatures:** Always use `hmac.compare_digest()` to prevent timing attacks.
5. **Checking only authentication (`401`) and not object ownership (`403`):** Always verify `resource.owner_id == current_user.id` (or an admin override) to prevent BOLA/IDOR.
6. **Using `random` instead of `secrets`:** `random` is predictable and unsafe for tokens, salts, or password resets.

---

## 7. Real-World Usage

- **Web apps with traditional login (e.g., Django, Flask):** Server-side **sessions** backed by Redis with `HttpOnly; Secure; SameSite=Lax` cookies are still the simplest and safest default because you can revoke any session instantly.
- **SPAs & Mobile Apps calling REST APIs (e.g., FastAPI):** Short-lived **JWT access tokens** (5–15 min) + **rotating refresh tokens** stored in `HttpOnly` cookies (web) or Keychain/Keystore (mobile).
- **Enterprise SSO / "Sign in with Google/GitHub":** **OIDC + OAuth 2.0 with PKCE** using `Authlib`.
- **Webhooks (Stripe, GitHub, Slack):** Verify the `X-Signature` header using `hmac.new(..., hashlib.sha256)` and `hmac.compare_digest()`.

---

## 8. Quick Cheat Sheet

| Topic | Recommended Python Tool | Key Rule |
| :--- | :--- | :--- |
| Password hashing | `argon2-cffi` (`PasswordHasher`) or `bcrypt` | Unique salt per password, slow/memory-hard KDF |
| Random tokens | `secrets.token_urlsafe(32)` | Never use `random` |
| Constant-time check | `hmac.compare_digest(a, b)` | Never use `==` for secrets/signatures |
| Server sessions | Redis/DB + `HttpOnly; Secure; SameSite=Lax` cookie | Instant revocation on logout |
| JWT | `PyJWT` or `joserfc` | Signed, not encrypted; always pin `algorithms` & `exp` |
| OAuth 2.0 / OIDC | `Authlib` | Always use PKCE (`S256`); OIDC adds `id_token` |
| Access control | RBAC + ownership checks | Check both permission AND `owner_id` (`403`) |

---

## 9. Practice Exercises

1. **Password Upgrade Flow:** Write a `verify_and_upgrade(stored_hash: str, password: str) -> tuple[bool, str | None]` function using `argon2-cffi` that returns `(True, new_hash)` when `check_needs_rehash` is `True`, `(True, None)` when valid without rehash, and `(False, None)` on mismatch.
2. **Signed Cookie Helper:** Using `hmac`, `hashlib.sha256`, `base64.urlsafe_b64encode`, and `hmac.compare_digest`, write `sign_cookie(value: str, key: bytes) -> str` and `unsign_cookie(signed: str, key: bytes) -> str | None`.
3. **RBAC + Ownership Guard:** Extend Example 6 to support `orders:delete` so an `editor` can delete their own draft orders, while only an `admin` can delete any order regardless of status.

---

## 10. Mastery Checkpoint

Check yourself without looking back:
- [ ] Can you explain the difference between **Authentication (`401`)** and **Authorization (`403`)** using the airport analogy?
- [ ] Why are **salting** and **memory-hard hashing (Argon2id)** necessary instead of SHA-256?
- [ ] When would you choose **server-side sessions** vs. **JWT access + refresh tokens**?
- [ ] What is the difference between **OAuth 2.0** and **OpenID Connect (OIDC)**, and what problem does **PKCE** solve?
- [ ] Why must you use **`hmac.compare_digest()`** instead of `==` when checking signatures?

> **Next:** [Chapter 8: Build a Simple HTTP Server →](./ch08-build-a-simple-http-server.md)
