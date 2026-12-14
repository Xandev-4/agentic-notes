# Chapter 6: REST API Design

> **Navigation:** [← Chapter 5: HTTPS and TLS](./ch05-https-and-tls.md) | [Phase 7 Home](./README.md) | [Chapter 7: Authentication and Authorization →](./ch07-authentication-and-authorization.md)

---

## 1. Introduction

Knowing how HTTP and HTTPS carry bytes safely is only half the battle. When you build a Python backend (with FastAPI, Django, or Flask), you have to decide *what URLs to expose*, *which HTTP methods to use*, *how to return 100,000 rows without crashing*, *how to report errors cleanly*, and *how to change your API without breaking existing mobile apps*.

Think of an **API** like a **restaurant menu and order counter**:
- You don't walk into the kitchen and touch the stove or the fridge (the database).
- Instead, the menu lists **exactly what you can ask for**, what options you can pass ("no onions", "size large"), and what kind of plate—or error message ("sorry, sold out")—comes back.

**REST** (**Representational State Transfer**) is the most popular architectural style for designing HTTP APIs so they feel predictable, scalable, and intuitive to every developer.

By the end of this chapter, you will know how to design clean RESTful resources, handle idempotency safely, choose between offset and cursor pagination, implement filtering/sorting/versioning, format errors with **RFC 9457 Problem Details**, read **OpenAPI** specs, and understand when teams reach for **GraphQL** or **gRPC**.

---

## 2. Prerequisites

Before starting this chapter, you should be comfortable with:
- HTTP methods, status codes, headers, and JSON from [Chapter 4](./ch04-http-protocol.md).
- HTTPS basics from [Chapter 5](./ch05-https-and-tls.md).
- Python type hints, dictionaries, `dataclasses`, and `json`.

---

## 3. Simple Point-by-Point Explanations

### 3.1 What Is an API?

- **Plain-English Idea:** An **API** (**Application Programming Interface**) is a documented contract between two pieces of software: *"Send me a request shaped like X, and I promise to return a response shaped like Y."*
- **Technical Definition:** In software engineering, an API can be a local library interface (like Python's `json.loads()`), an OS interface (like POSIX sockets), or a **Web API** exposed over HTTP/HTTPS where clients (web browsers, mobile apps, other microservices) exchange structured data such as JSON.

### 3.2 REST Principles

**REST** (defined by Roy Fielding in 2000) is an architectural style built around **6 constraints**:

1. **Client–Server Separation:** The UI (React/iOS) and data storage (Python/Postgres) evolve independently as long as the API contract holds.
2. **Statelessness:** The server stores **zero client session state** in memory between requests. Every HTTP request must carry all context needed to process it (e.g., an auth token and resource ID).
3. **Cacheability:** Responses must declare whether they can be cached (`Cache-Control`, `ETag`) so browsers and CDNs can serve repeated reads without hitting your database.
4. **Uniform Interface:** Every resource follows the same predictable rules: clear URLs, standard HTTP methods, standard media types (`application/json`), and optionally hypermedia links (**HATEOAS** — *Hypermedia as the Engine of Application State*, returning links to next actions inside responses):
   ```json
   {"id": 42, "status": "pending",
    "_links": {"self": "/orders/42", "cancel": "/orders/42/cancel"}}
   ```
5. **Layered System:** A client cannot tell (and doesn't need to care) if it is talking directly to your Python app or through a CDN, load balancer, and API gateway.
6. **Code on Demand (Optional):** Servers may optionally send executable code (like JavaScript) to extend client functionality.

### 3.3 Resources and Endpoints (Nouns, Not Verbs!)

- **Plain-English Idea:** Treat your API URLs like **folders of things (nouns)**, and let the **HTTP method** supply the **action (verb)**.
- **Best Practices:**
  - **Use plural nouns:** `/users`, `/orders`, `/invoices` (not `/getUsers` or `/createOrder`).
  - **Address specific items by ID:** `/users/42`, `/orders/991`.
  - **Keep nesting shallow (max 2 levels):** `/users/42/orders` is clear; `/orgs/1/teams/2/users/42/orders/99/items` is brittle—prefer `/orders/99/items` or `/items?order_id=99`.
  - **Use lowercase kebab-case:** `/order-items` rather than `/orderItems` or `/order_items`.

| Bad (RPC-Style Verbs) | Good (RESTful Nouns + HTTP Methods) |
| :--- | :--- |
| `GET /getAllUsers` | `GET /users` |
| `POST /createNewUser` | `POST /users` |
| `POST /updateUser?id=42` | `PATCH /users/42` (or `PUT /users/42`) |
| `GET /deleteUser/42` | `DELETE /users/42` |

### 3.4 HTTP Methods in REST

| Method | CRUD Action | Request Body? | Typical Success Status | Safe? |
| :--- | :--- | :--- | :--- | :--- |
| **`GET`** | Read collection or single item | No | `200 OK` | **Yes** (read-only) |
| **`POST`** | Create a new resource (server assigns ID) | Yes | `201 Created` (+ `Location` header) | No |
| **`PUT`** | Full replacement of a resource at known URI | Yes (full object) | `200 OK` or `204 No Content` | No |
| **`PATCH`** | Partial update of specific fields | Yes (changed fields) | `200 OK` | No |
| **`DELETE`** | Remove a resource | Usually No | `204 No Content` or `200 OK` | No |

### 3.5 Idempotency

- **Plain-English Idea:**
  - Pressing an **elevator "Up" button** 5 times still calls the elevator once—repeating it has the exact same effect as doing it once. That is **idempotent**.
  - Clicking **"Charge my card \$50"** 5 times charges you \$250! That is **not idempotent**.
- **Technical Definition (RFC 9110):** An HTTP method is **idempotent** if making the exact same request 1 time or $N$ times leaves the server in the **same state** (assuming no other requests interfere).
  - **Idempotent:** `GET`, `HEAD`, `OPTIONS`, `PUT`, `DELETE`.
    - *Why `DELETE` is idempotent:* Deleting user `42` once removes user `42`. Calling `DELETE /users/42` again leaves user `42` still deleted (even if the second response is `404 Not Found`, the server state didn't change again).
  - **Not Idempotent:** `POST` (creates a new row each time) and `PATCH` (e.g., `{"increment_views": 1}` is not idempotent, though simple field sets can be).
- **Idempotency Keys for Safe Retries:** Mobile networks drop packets! If a client times out waiting for `POST /payments`, how can it retry safely without double-charging? The client generates a unique UUID header: `Idempotency-Key: 9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d`. The server stores the result of the first request under that key in Redis/Postgres and replays the exact same response on retries.

### 3.6 Pagination: Offset vs. Cursor

Never return an unbounded list (`SELECT * FROM orders`) from an API—it will time out and crash your server. Always paginate!

- **1. Offset Pagination (`?limit=20&offset=40` or `?page=3&per_page=20`):**
  - *How it works:* Runs `SELECT * FROM posts ORDER BY id LIMIT 20 OFFSET 40`.
  - *Pros:* Easy to implement; supports jumping directly to "Page 5".
  - *Cons:*
    1. **Slow at deep pages:** `OFFSET 100000` forces the database to scan and throw away 100,000 rows first.
    2. **Row drift / duplicates:** If a new post is inserted at the top while a user moves from Page 1 to Page 2, items shift down and the user sees duplicates!
- **2. Cursor (Keyset) Pagination (`?limit=20&cursor=eyJpZCI6MTAwfQ==`):**
  - *How it works:* The server returns an opaque `next_cursor` encoding the last seen sort key (e.g., `id=100`). The next request runs `SELECT * FROM posts WHERE id > 100 ORDER BY id LIMIT 20`.
  - *Pros:* **Constant $O(1)$ index speed** even at row 10,000,000, and **zero duplicates/skips** on live feeds.
  - *Cons:* Cannot jump straight to arbitrary "Page 47". Best for infinite scroll, activity feeds, and large datasets.

```mermaid
flowchart LR
    subgraph Offset["Offset Pagination (LIMIT 2 OFFSET 2)"]
        O1["Scan & discard rows 1..2"] --> O2["Return rows 3..4"]
        O2 --> O3["Deep offset = slow scan + drift"]
    end

    subgraph Cursor["Cursor Pagination (WHERE id > 2 LIMIT 2)"]
        C1["Index jump directly to id > 2"] --> C2["Return rows 3..4 + next_cursor"]
        C2 --> C3["Fast at any depth + no drift"]
    end
```

### 3.7 Filtering and Sorting

- **Plain-English Idea:** Let clients narrow down and order collections using clean **query parameters** rather than inventing new endpoints.
- **Common Conventions:**
  - **Filtering:** `GET /orders?status=paid&customer_id=42` or range filters like `GET /orders?created_after=2026-01-01&min_total=50`.
  - **Sorting:** `GET /users?sort=-created_at,name` (convention: `-` prefix means descending `DESC`, no prefix means ascending `ASC`), or `GET /users?sort_by=created_at&order=desc`.
  - **Security Rule:** Always **whitelist** allowed filter and sort column names in Python (e.g., `ALLOWED_SORTS = {"created_at", "name"}`) so users cannot inject SQL or sort by unindexed columns and lock up your database.

### 3.8 Versioning

APIs evolve, and you cannot force every mobile user to update their app overnight.
- **Additive changes (non-breaking):** Adding a new optional JSON field (`"nickname": null`) or a new endpoint does **not** require a new version—clients should ignore unknown fields.
- **Breaking changes:** Renaming/removing a field, changing a type (`"123"` → `123`), or changing error formats **requires versioning**:
  1. **URI Path Versioning (`/v1/users`, `/v2/users`):** Most popular (Stripe, GitHub, FastAPI apps). Explicit, easy to read in logs, easy to route and cache.
  2. **Header Versioning (`Accept: application/vnd.myapi.v2+json` or `API-Version: 2026-01-01`):** Keeps URLs clean, used by GitHub/Stripe date-based versions, slightly harder to test in a browser bar.
  3. **Query Parameter (`?version=2`):** Simple, though less common in strict REST.
- **Sunsetting:** Announce retirements with standard HTTP `Deprecation` and `Sunset` response headers before turning off `/v1/`.

### 3.9 Error Response Design (RFC 9457 Problem Details)

- **Plain-English Idea:** Instead of every endpoint inventing a different error shape (`{"error": "bad"}`, `{"msg": "fail"}`, `{"detail": "..."}`), use one universal JSON envelope.
- **Technical Definition (RFC 9457, obsoleting RFC 7807):** **Problem Details for HTTP APIs** uses `Content-Type: application/problem+json` and 5 standard fields (plus custom extensions like `errors`):

```json
{
  "type": "https://api.example.com/errors/validation-error",
  "title": "Your request parameters didn't validate.",
  "status": 422,
  "detail": "One or more fields failed validation.",
  "instance": "/orders/991",
  "errors": [
    {"field": "quantity", "reason": "must be greater than 0"}
  ]
}
```

### 3.10 OpenAPI Introduction

- **Plain-English Idea:** **OpenAPI** (formerly Swagger) is the **machine-readable blueprint** for your REST API.
- **Technical Definition:** An OpenAPI 3.1 document (YAML or JSON) formally describes every endpoint, HTTP method, query parameter, JSON request/response schema, status code, and authentication method.
- **Why it matters:** From one OpenAPI file, tools can auto-generate **interactive docs** (Swagger UI / Redoc), **client SDKs** (TypeScript, Python, Go), and **automated contract tests**. Modern Python frameworks like **FastAPI** generate OpenAPI 3.1 automatically from your Python type hints and Pydantic models!

```yaml
openapi: 3.1.0
info:
  title: Orders API
  version: 1.0.0
paths:
  /v1/orders/{order_id}:
    get:
      summary: Get an order by ID
      parameters:
        - name: order_id
          in: path
          required: true
          schema:
            type: integer
      responses:
        "200":
          description: Order found
        "404":
          description: Problem Details (RFC 9457)
```

### 3.11 GraphQL and gRPC (Awareness)

REST over JSON is the default for public web APIs, but two major alternatives solve specific pain points:

- **GraphQL:**
  - *What it is:* A query language with a **single endpoint** (`POST /graphql`) where the client specifies the exact nested fields it wants.
  - *Strengths:* Eliminates **over-fetching** (getting 30 fields when you need 2) and **under-fetching** (making 5 REST calls for a user's profile, posts, and followers).
  - *Trade-offs:* Standard HTTP URL caching doesn't work out of the box; complex nested queries can cause database **N+1** performance issues (1 query for a list + N extra queries for each item) if not guarded.
- **gRPC:**
  - *What it is:* A high-performance Remote Procedure Call (RPC) framework by Google using **HTTP/2** and **Protocol Buffers (Protobuf)** binary serialization.
  - *Strengths:* 5x–10x smaller/faster payloads than JSON, strict `.proto` contracts, built-in bidirectional streaming.
  - *Trade-offs:* Binary payloads aren't human-readable in `curl`/DevTools, and browsers cannot call raw gRPC directly without a proxy (gRPC-Web).

> **Deep Dive (Optional / Skim for Now): REST vs. GraphQL vs. gRPC**
> | Dimension | REST (HTTP + JSON) | GraphQL | gRPC (HTTP/2 + Protobuf) |
> | :--- | :--- | :--- | :--- |
> | **Endpoints** | Many resource URLs (`/users/1`) | Single (`POST /graphql`) | Service methods (`UserService.GetUser`) |
> | **Payload** | Human-readable JSON | JSON (client-selected shape) | Compact binary Protobuf |
> | **HTTP Caching** | Built-in (`GET`, `ETag`) | Manual / normalized client cache | Not standard |
> | **Best For** | Public APIs, CRUD, web backends | Complex UIs, mobile BFFs (Backend for Frontend) | Internal microservices, low latency |

---

## 4. How It Works Under the Hood

When a client calls `GET /v1/orders?status=paid&limit=2&cursor=eyJpZCI6MTB9`:

1. **Routing:** Your web framework (e.g., FastAPI/Starlette) matches `/v1/orders` + `GET` to the `list_orders` handler.
2. **Validation & Whitelisting:** Query params are validated (`limit` clamped between `1` and `100`, `status` checked against an enum, `cursor` base64-decoded safely).
3. **Keyset Query:** The backend queries `WHERE status = 'paid' AND id > 10 ORDER BY id ASC LIMIT 3` (fetching `limit + 1` rows—a classic trick to know if a next page exists without running a slow `COUNT(*)`!).
4. **Envelope Response:** It returns `200 OK` with `items` (2 rows), `next_cursor` (encoded `id` of row 2, or `null` if fewer than 3 rows came back), and `Cache-Control` headers.
5. **Error Path:** If `cursor` is malformed, the handler returns `400 Bad Request` with `Content-Type: application/problem+json` following **RFC 9457**.

---

## 5. Step-by-Step Code Examples

### Example 1: Cursor Pagination + Filtering + Whitelisted Sorting (Pure Python)

This standalone Python example demonstrates keyset/cursor pagination, safe sort whitelisting, and the `limit + 1` trick for `has_more`.

```python
import base64
import json
from dataclasses import dataclass


@dataclass(frozen=True)
class Order:
    id: int
    status: str
    total_cents: int
    created_at: str


ORDERS_DB = [
    Order(1, "paid", 1500, "2026-01-01"),
    Order(2, "pending", 2200, "2026-01-02"),
    Order(3, "paid", 3400, "2026-01-03"),
    Order(4, "paid", 900, "2026-01-04"),
    Order(5, "paid", 4100, "2026-01-05"),
]

ALLOWED_SORTS = {
    "created_at": (lambda o: (o.created_at, o.id), False),
    "-created_at": (lambda o: (o.created_at, o.id), True),
    "total_cents": (lambda o: (o.total_cents, o.id), False),
    "-total_cents": (lambda o: (o.total_cents, o.id), True),
}


def encode_cursor(last_id: int) -> str:
    payload = json.dumps({"last_id": last_id}).encode("utf-8")
    return base64.urlsafe_b64encode(payload).decode("ascii")


def decode_cursor(cursor: str) -> int:
    raw = base64.urlsafe_b64decode(cursor.encode("ascii"))
    return int(json.loads(raw)["last_id"])


def list_orders(
    status: str | None = None,
    sort: str = "-created_at",
    cursor: str | None = None,
    limit: int = 2,
) -> dict:
    if sort not in ALLOWED_SORTS:
        raise ValueError(f"Invalid sort field: {sort!r}")
    limit = max(1, min(limit, 100))  # Clamp page size
    last_id = decode_cursor(cursor) if cursor else None

    key_fn, reverse = ALLOWED_SORTS[sort]
    filtered = [o for o in ORDERS_DB if status is None or o.status == status]
    ordered = sorted(filtered, key=key_fn, reverse=reverse)

    if last_id is not None:
        ids = [o.id for o in ordered]
        if last_id in ids:
            ordered = ordered[ids.index(last_id) + 1 :]

    # Fetch limit + 1 to detect whether another page exists without COUNT(*)
    page = ordered[:limit]
    has_more = len(ordered) > limit
    next_cursor = encode_cursor(page[-1].id) if has_more and page else None

    return {
        "items": [
            {
                "id": o.id,
                "status": o.status,
                "total_cents": o.total_cents,
                "created_at": o.created_at,
            }
            for o in page
        ],
        "next_cursor": next_cursor,
    }


if __name__ == "__main__":
    p1 = list_orders(status="paid", sort="-created_at", limit=2)
    print("Page 1:", p1)
    p2 = list_orders(status="paid", sort="-created_at", cursor=p1["next_cursor"], limit=2)
    print("Page 2:", p2)
```

### Example 2: Idempotency Key Store for Safe `POST` Retries

This shows how a backend prevents duplicate charges when a client retries a timed-out `POST /payments` request.

```python
from dataclasses import dataclass


@dataclass
class CachedResponse:
    status_code: int
    body: dict


IDEMPOTENCY_STORE: dict[str, CachedResponse] = {}


def create_payment(idempotency_key: str, amount_cents: int) -> tuple[int, dict]:
    if idempotency_key in IDEMPOTENCY_STORE:
        cached = IDEMPOTENCY_STORE[idempotency_key]
        return cached.status_code, {**cached.body, "replayed": True}

    # Simulate charging once and persisting the result under the key
    result = {"payment_id": f"pay_{len(IDEMPOTENCY_STORE) + 1}", "amount_cents": amount_cents}
    IDEMPOTENCY_STORE[idempotency_key] = CachedResponse(201, result)
    return 201, {**result, "replayed": False}


if __name__ == "__main__":
    key = "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d"
    print("First call:", create_payment(key, 5000))
    print("Retry call:", create_payment(key, 5000))
```

### Example 3: Building an RFC 9457 Problem Details Error Helper

```python
def problem_details(
    *,
    error_type: str,
    title: str,
    status: int,
    detail: str,
    instance: str,
    errors: list[dict] | None = None,
) -> tuple[int, dict[str, str], dict]:
    headers = {"Content-Type": "application/problem+json"}
    body: dict = {
        "type": f"https://api.example.com/errors/{error_type}",
        "title": title,
        "status": status,
        "detail": detail,
        "instance": instance,
    }
    if errors:
        body["errors"] = errors
    return status, headers, body


if __name__ == "__main__":
    print(
        problem_details(
            error_type="validation-error",
            title="Validation Failed",
            status=422,
            detail="Request body contained invalid fields.",
            instance="/v1/orders",
            errors=[{"field": "quantity", "reason": "must be >= 1"}],
        )
    )
```

---

## 6. Common Beginner Mistakes

1. **Putting verbs in URLs (`/getUser`, `/createOrder`, `/deleteItem/5`):**
   - *Mistake:* Ignoring HTTP methods and using `GET` or `POST` for everything.
   - *Fix:* Use plural nouns (`/users`, `/orders`, `/items/5`) and let `GET`, `POST`, `PUT`, `PATCH`, `DELETE` express the action.
2. **Returning `200 OK` for errors (`{"ok": false, "error": "Not found"}`):**
   - *Mistake:* Hiding failures inside `200 OK`, which breaks HTTP clients (`resp.raise_for_status()`), CDNs, and monitoring tools.
   - *Fix:* Return proper `4xx`/`5xx` status codes paired with an **RFC 9457** `application/problem+json` body.
3. **Returning unpaginated lists (`GET /users` returning 50,000 objects):**
   - *Mistake:* Works fine with 10 test rows in development, then OOM-crashes production.
   - *Fix:* Enforce a default `limit` (e.g., `20`) and a strict `max_limit` (e.g., `100`) on every collection endpoint from day one.
4. **Trusting user-supplied `sort=` strings directly in SQL:**
   - *Mistake:* Passing `?sort=created_at` straight into an f-string SQL `ORDER BY {sort}`, creating a SQL injection vulnerability.
   - *Fix:* Map allowed sort keys through a strict Python `dict` or `Enum` whitelist.
5. **Breaking existing clients without versioning:**
   - *Mistake:* Renaming `"user_name"` to `"username"` in `/users/1` in place, crashing mobile apps in the wild.
   - *Fix:* Add new fields alongside old ones, or introduce `/v2/users/1` with `Deprecation` headers on `/v1/`.

---

## 7. Real-World Usage

- **Stripe API:** Famous gold standard of REST design—uses `/v1/` URI versioning, `Idempotency-Key` headers on `POST` mutations, cursor pagination (`starting_after`), and consistent structured error objects.
- **FastAPI (Python):** Automatically generates **OpenAPI 3.1** schemas + Swagger UI from Python type hints and Pydantic models, making contract-first REST development effortless.
- **Microservice Architectures:** Teams often expose **REST** (or **GraphQL** for mobile/web BFFs) at the public edge while using **gRPC** internally between high-throughput Python/Go services.

---

## 8. Quick Cheat Sheet

| Concept | Key Takeaway |
| :--- | :--- |
| **API** | Contract between software components; Web APIs communicate over HTTP(S) |
| **REST Constraints** | Client–Server, Stateless, Cacheable, Uniform Interface, Layered System |
| **Endpoints** | Plural nouns (`/v1/users/42/orders`), shallow nesting, query params for options |
| **HTTP Methods** | `GET` (read), `POST` (create), `PUT` (replace), `PATCH` (partial), `DELETE` (remove) |
| **Idempotency** | `GET`, `PUT`, `DELETE` = idempotent; `POST` = use `Idempotency-Key` header |
| **Pagination** | **Offset** (`LIMIT/OFFSET`: jump to page, slow deep); **Cursor** (keyset: $O(1)$, no drift) |
| **Filtering & Sorting** | Query params (`?status=paid&sort=-created_at`) + strict server-side whitelists |
| **Versioning** | `/v1/` URI path (most common), headers, or query params; additive changes are safe |
| **Error Format** | **RFC 9457** (`application/problem+json`: `type`, `title`, `status`, `detail`, `instance`) |
| **OpenAPI / Alt APIs** | OpenAPI 3.1 = machine-readable REST contract; **GraphQL** = flexible queries; **gRPC** = fast HTTP/2 + Protobuf |

---

## 9. Practice Exercises

1. **Endpoint Redesign:** Convert these 4 RPC-style endpoints into clean RESTful resource endpoints with the right HTTP method and success status code:
   - `POST /getOrderDetails?orderId=12`
   - `GET /cancelOrder/12`
   - `POST /updateUserEmail`
   - `GET /listPaidInvoicesSortedByDate`
2. **Offset vs. Cursor Trade-off:** Explain in 3 sentences why a social-media timeline uses **cursor** pagination instead of **offset** pagination, and one scenario where offset pagination is still acceptable.
3. **RFC 9457 Error Mapper:** Extend Example 3 (`problem_details`) to handle a `409 Conflict` when a user tries to register with an email that already exists, including a custom `"existing_field": "email"` extension member.

---

## 10. Mastery Checkpoint

Check yourself without looking back:
- [ ] What are the core **REST principles**, and why does **statelessness** matter for horizontal scaling?
- [ ] Which HTTP methods are **idempotent**, and how does an `Idempotency-Key` make `POST` retries safe?
- [ ] Why does **cursor pagination** outperform **offset pagination** on large, live datasets?
- [ ] What are the 5 standard fields of an **RFC 9457 Problem Details** response?
- [ ] What problem does **OpenAPI** solve, and when would a team choose **GraphQL** or **gRPC** over REST?

> **Next:** [Chapter 7: Authentication and Authorization →](./ch07-authentication-and-authorization.md)
