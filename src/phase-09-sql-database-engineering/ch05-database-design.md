# Chapter 5: Database Design

> **Navigation:** [← Chapter 4: Advanced SQL](./ch04-advanced-sql.md) | [Phase 9 Home](./README.md) | [Chapter 6: PostgreSQL Internals →](./ch06-postgresql-internals.md)

---

## 1. Introduction

Knowing SQL syntax is only half of database engineering. The other half is **designing tables and relationships** so your data stays accurate, fast to query, and painless to evolve as your FastAPI app grows.

Poor schema design causes subtle production bugs: duplicate customer addresses that get out of sync, orphan order items pointing to deleted orders, slow `UUIDv4` B-tree indexes fragmenting your SSD, or `deleted_at` soft-delete flags breaking every `UNIQUE` constraint.

In this chapter, you will learn:
- **Entity-Relationship (ER) modeling** and how **1:1, 1:N, and M:N** relationships map to tables and junction tables.
- **Normalization (1NF, 2NF, 3NF)** with clear *bad-table → good-table* transformations.
- **Denormalization**—when and how to break normal forms safely (e.g., cached counters or read replicas).
- **Production Schema Design:** naming conventions, `created_at`/`updated_at` (`TIMESTAMPTZ`), and soft-delete (`deleted_at`) trade-offs.
- **Data Integrity:** database constraints vs. application logic, and preventing orphan records.
- **Choosing Primary Keys:** `SERIAL` / `IDENTITY`, `UUIDv4` (and why random UUIDs fragment B-trees), and time-ordered identifiers (**`UUIDv7`** in PostgreSQL 18 / Python 3.14, and **ULID**).

---

## 2. Prerequisites

Before starting this chapter, you should be comfortable with:
- Primary keys, foreign keys, `NOT NULL`, `UNIQUE`, and `CHECK` constraints ([Chapter 1](./ch01-database-fundamentals.md)).
- Joining tables with `INNER JOIN` and `LEFT JOIN` ([Chapter 3](./ch03-joins.md)).

---

## 3. Simple Point-by-Point Explanations

### 3.1 Entity-Relationship (ER) Modeling & Cardinality (1:1, 1:N, M:N)

**Analogy:** Before building a house, an architect draws a blueprint showing rooms and doorways. An **ER diagram** is your database blueprint: **entities** are nouns (tables like `users`, `orders`, `tags`), **attributes** are columns, and **relationships** are the lines connecting them.

```mermaid
erDiagram
    USERS ||--o| USER_PROFILES : "1:1 has"
    USERS ||--o{ ORDERS : "1:N places"
    ORDERS ||--|{ ORDER_ITEMS : "1:N contains"
    PRODUCTS ||--o{ ORDER_ITEMS : "1:N referenced by"
```

1. **One-to-One (1:1):** One row in `users` matches at most one row in `user_profiles`.
   - *How to build it:* Put a `user_id` foreign key on `user_profiles` with a **`UNIQUE`** constraint (or make `user_id` the primary key of `user_profiles`).
   - *When to use:* Separating rarely-read heavy columns (bio, avatar blob, preferences) or sensitive PII from the main `users` table.

2. **One-to-Many (1:N):** The most common relationship. One `user` can place many `orders`, but each `order` belongs to one `user`.
   - *How to build it:* Put `user_id` (the foreign key) on the **"many" side** (`orders`).

3. **Many-to-Many (M:N):** A `post` can have many `tags`, and a `tag` can be on many `posts`.
   - *How to build it:* Relational databases cannot store a list of IDs cleanly in one column. Instead, create a **junction table** (also called a bridge or associative table) like `post_tags(post_id, tag_id)` with a composite primary key `(post_id, tag_id)` and foreign keys to both tables.

---

### 3.2 Normalization (1NF, 2NF, 3NF)

**Analogy:** Normalization is like **organizing a messy filing cabinet so every fact lives in exactly one place**. If a customer's email is copied onto 500 invoice sheets, changing their email means updating 500 sheets—and missing one creates contradictory data (**update anomaly**).

#### First Normal Form (1NF): Atomic Values, No Repeating Groups
- **Rule:** Every cell holds **one single value** (no comma-separated lists like `'python,sql'`), and every row is uniquely identifiable.
- **Bad table (`users_bad`):**
  | id | name | skills |
  | :--- | :--- | :--- |
  | 1 | Alice | `python, sql` |
- **Good tables (1NF):**
  - `users(id, name)`
  - `user_skills(user_id, skill)` → `(1, 'python')`, `(1, 'sql')`

#### Second Normal Form (2NF): No Partial Dependencies on a Composite Key
- **Rule:** Must be in 1NF, *and* every non-key column must depend on the **entire** primary key (only relevant when you have a composite PK like `(order_id, product_id)`).
- **Bad table (`order_items_bad`, PK = `(order_id, product_id)`):**
  | order_id | product_id | product_name | quantity |
  | :--- | :--- | :--- | :--- |
  | 101 | 5 | Mechanical Keyboard | 2 |
  *(Here `product_name` depends only on `product_id`, not on `order_id`!)*
- **Good tables (2NF):**
  - `products(product_id, product_name)`
  - `order_items(order_id, product_id, quantity)`

#### Third Normal Form (3NF): No Transitive Dependencies
- **Rule:** Must be in 2NF, *and* non-key columns must depend **only on the primary key**, not on another non-key column (*"the key, the whole key, and nothing but the key"*).
- **Bad table (`employees_bad`, PK = `id`):**
  | id | name | dept_id | dept_name |
  | :--- | :--- | :--- | :--- |
  | 1 | Bob | 10 | Engineering |
  *(Here `dept_name` depends on `dept_id`, which depends on `id`—a transitive dependency!)*
- **Good tables (3NF):**
  - `departments(dept_id, dept_name)`
  - `employees(id, name, dept_id)`

---

### 3.3 Denormalization (When & How Safely)

**Analogy:** Normalization eliminates duplicate data for safe writes; **denormalization** intentionally keeps a **controlled copy** for fast reads—like keeping a sticky note with the total count on the front of a folder so you don't have to count 10,000 pages every time someone asks.

- **When to denormalize:** Only *after* you have a proven read bottleneck that indexes cannot fix (e.g., `SELECT COUNT(*)` on millions of likes/comments per post).
- **How to do it safely:**
  1. **Cached counts / summaries** updated atomically inside the same database transaction (or via a trigger/materialized view).
  2. **Historical snapshots:** Copying `unit_price_cents` onto `order_items` at checkout time isn't "bad normalization"—it's a *business fact* (the price you paid in 2026 shouldn't change if the product price changes in 2027!).
  3. **Read replicas / Materialized Views:** Offload heavy reporting queries instead of polluting your core transactional tables.

---

### 3.4 Schema Design: Naming, Timestamps, and Soft Deletes

1. **Naming Conventions:**
   - Use **`snake_case`** everywhere (PostgreSQL folds unquoted identifiers to lowercase anyway).
   - Plural table names (`users`, `orders`, `order_items`), singular column names (`email`, `created_at`), and `<referenced_table_singular>_id` for foreign keys (`user_id`).
2. **Timestamps (`TIMESTAMPTZ`):**
   - Always use **`TIMESTAMPTZ`** (`TIMESTAMP WITH TIME ZONE`), never bare `TIMESTAMP`. PostgreSQL stores `TIMESTAMPTZ` in UTC and converts on display; bare `TIMESTAMP` silently drops timezone context.
   - Include `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()` and `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()` on core tables.
3. **Soft Deletes (`deleted_at TIMESTAMPTZ NULL`) Trade-offs:**
   - **Pros:** Easy "undo", preserves audit trails and foreign-key history.
   - **Cons:**
     - Every query must remember `WHERE deleted_at IS NULL` (easy to forget and leak deleted data!).
     - **Breaks `UNIQUE` constraints:** If Alice deletes her account and re-registers with `alice@example.com`, a normal `UNIQUE (email)` constraint blocks her! Fix this with a **partial unique index**:
       ```sql
       CREATE UNIQUE INDEX idx_users_active_email
       ON users (email)
       WHERE deleted_at IS NULL;
       ```
     - Tables grow forever unless you periodically archive or purge old soft-deleted rows.

---

### 3.5 Data Integrity (Constraints, Triggers vs. App Logic, Orphan Records)

- **Never trust app logic alone:** FastAPI/Pydantic validation protects *one* endpoint, but scripts, migrations, admin tools, and concurrent requests can bypass it. Put truth in the database:
  - `NOT NULL`, `UNIQUE`, `CHECK (price_cents >= 0)`
  - `FOREIGN KEY ... ON DELETE RESTRICT` (blocks deleting a user who still has orders—prevents **orphan records**) or `ON DELETE CASCADE` (automatically deletes child rows like `post_tags` when a `post` is deleted).
- **Triggers vs. App Logic:** Keep business workflows (sending emails, calling Stripe) in Python/FastAPI. Reserve database triggers for pure data invariants (e.g., auto-updating `updated_at` or maintaining an audit log table).

---

### 3.6 Choosing Primary Keys: `IDENTITY` vs. `UUIDv4` vs. `UUIDv7` / ULID

**Analogy:** Imagine filing numbered folders into a library shelf:
- **`IDENTITY` / `BIGSERIAL` (1, 2, 3, ...):** Sequential. Every new folder goes neatly at the **right end** of the shelf.
- **`UUIDv4` (completely random 128-bit):** Every new folder goes into a **random spot** in the middle of the shelf, forcing the librarian to constantly split and rearrange pages (**B-tree page splits & index fragmentation**), ruining cache locality and slowing down inserts at scale!
- **`UUIDv7` / ULID (time-ordered 128-bit):** Starts with a **48-bit millisecond timestamp** followed by random bits. Every new folder goes at the **right end** of the shelf (just like `BIGINT`), while still being globally unique and unguessable in API URLs!

| Key Type | Size | Sequential (B-tree friendly)? | Unguessable in URLs? | Notes |
| :--- | :--- | :--- | :--- | :--- |
| `BIGINT GENERATED ALWAYS AS IDENTITY` | 8 bytes | Yes (best) | No (leaks count) | Prefer `IDENTITY` over legacy `SERIAL` |
| `UUIDv4` | 16 bytes | **No (random writes)** | Yes | Causes B-tree fragmentation on large tables |
| `UUIDv7` | 16 bytes | **Yes (time-ordered)** | Yes | Built-in `uuidv7()` in **PostgreSQL 18** & `uuid.uuid7()` in **Python 3.14** |
| `ULID` | 16 bytes | **Yes (time-ordered)** | Yes | 26-char Crockford Base32 string; great if on older Postgres/Python |

---

## 4. How It Works Under the Hood

- **Why `UUIDv4` Hurts B-Tree Indexes:** Sequential keys (`IDENTITY` or `UUIDv7`) append cleanly at the right edge of the B-tree, whereas random `UUIDv4` keys scatter writes across the entire index and cause fragmentation.
  > **Deep Dive (Optional / Skim for Now):** PostgreSQL B-tree index pages are 8 KB. When keys arrive sequentially (`IDENTITY` or `UUIDv7`), PostgreSQL only modifies the **rightmost leaf page**, which stays hot in `shared_buffers`. When `UUIDv4` keys arrive randomly, each `INSERT` lands on a random leaf page across the entire index—causing **cache misses** (reading cold pages from disk), **50/50 page splits**, and massive **WAL write amplification** (full-page images). *(We'll cover `shared_buffers`, 8 KB pages, and WAL in detail in Chapter 6.)*
- **Partial Unique Indexes for Soft Deletes:** `CREATE UNIQUE INDEX ... WHERE deleted_at IS NULL` only indexes active rows, keeping the index smaller and allowing deleted emails to be re-registered.

---

## 5. Step-by-Step Code Examples

### 5.1 Production PostgreSQL Schema (1:1, 1:N, M:N, `TIMESTAMPTZ`, `CHECK`, Partial Unique Index)

```sql
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT uuidv7(), -- PostgreSQL 18+ (or app-generated UUIDv7)
    email TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ NULL
);

-- Allow re-registration after soft delete
CREATE UNIQUE INDEX idx_users_active_email
    ON users (email)
    WHERE deleted_at IS NULL;

-- 1:1 profile
CREATE TABLE user_profiles (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    display_name TEXT NOT NULL,
    bio TEXT NOT NULL DEFAULT ''
);

-- 1:N orders (RESTRICT prevents deleting a user with financial history)
CREATE TABLE orders (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    total_cents INTEGER NOT NULL CHECK (total_cents >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- M:N tags via junction table
CREATE TABLE tags (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name TEXT NOT NULL UNIQUE
);

CREATE TABLE order_tags (
    order_id BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    tag_id BIGINT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
    PRIMARY KEY (order_id, tag_id)
);
```

### 5.2 Generating Time-Ordered Keys in Python (`UUIDv7` / `SQLite` Verification)

```python
import os
import sqlite3
import time
import uuid


def make_uuidv7() -> uuid.UUID:
    """Return a RFC 9562 UUIDv7 (uses stdlib uuid.uuid7 on Python 3.14+)."""
    if hasattr(uuid, "uuid7"):
        return uuid.uuid7()
    ms = int(time.time() * 1000) & ((1 << 48) - 1)
    rand_a = int.from_bytes(os.urandom(2), "big") & 0x0FFF
    rand_b = int.from_bytes(os.urandom(8), "big") & 0x3FFFFFFFFFFFFFFF
    value = (ms << 80) | (0x7 << 76) | (rand_a << 64) | (0x2 << 62) | rand_b
    return uuid.UUID(int=value)


ids = [make_uuidv7() for _ in range(3)]
assert ids == sorted(ids), "UUIDv7 values must sort in creation order!"
print("Time-ordered UUIDv7s:", [str(x) for x in ids])

# Verify 3NF + junction table + FK integrity in SQLite
conn = sqlite3.connect(":memory:")
conn.execute("PRAGMA foreign_keys = ON;")
conn.executescript(
    """
    CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT NOT NULL);
    CREATE TABLE tags (id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL);
    CREATE TABLE user_tags (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
        PRIMARY KEY (user_id, tag_id)
    );
    """
)
uid = str(ids[0])
conn.execute("INSERT INTO users (id, email) VALUES (?, ?)", (uid, "a@b.com"))
conn.execute("INSERT INTO tags (id, name) VALUES (1, 'pro')")
conn.execute("INSERT INTO user_tags (user_id, tag_id) VALUES (?, 1)", (uid,))
conn.commit()
print("User tags:", conn.execute("SELECT * FROM user_tags").fetchall())
conn.close()
```

---

## 6. Common Beginner Mistakes

1. **Storing comma-separated IDs in a single column (`tag_ids = "1,4,9"`):**
   Violates 1NF, makes foreign keys impossible, and forces slow string-matching queries. Always use a junction table.
2. **Using `SERIAL` instead of `GENERATED ALWAYS AS IDENTITY`:**
   `IDENTITY` is SQL-standard, prevents accidental manual ID overrides, and avoids permission quirks with sequence ownership.
3. **Using `TIMESTAMP` instead of `TIMESTAMPTZ`:**
   You lose timezone awareness, leading to subtle off-by-N-hours bugs when servers or users span timezones.
4. **Adding `UNIQUE (email)` alongside `deleted_at`:**
   Soft-deleted rows still occupy the unique index, blocking re-signup. Use `CREATE UNIQUE INDEX ... WHERE deleted_at IS NULL`.
5. **Defaulting every public table to `UUIDv4`:**
   On tables with millions of rows, random `UUIDv4` primary keys thrash the B-tree cache. Use `BIGINT IDENTITY` internally or `UUIDv7` / `ULID` for public-facing IDs.

---

## 7. Real-World Usage

- **E-Commerce (`orders` + `order_items`):** `order_items` stores a *snapshot* of `unit_price_cents` and `product_title` (intentional denormalization for historical accuracy) alongside `product_id REFERENCES products(id) ON DELETE RESTRICT`.
- **Public APIs (FastAPI):** Expose `UUIDv7` (or `ULID`) in URLs like `/v1/invoices/{invoice_id}` so competitors cannot guess your daily invoice count (`/invoices/1042` → `/invoices/1043`), while keeping B-tree inserts sequential.
- **RBAC (Role-Based Access Control):** Users ↔ Roles ↔ Permissions modeled as two clean M:N junction tables (`user_roles`, `role_permissions`).

---

## 8. Quick Cheat Sheet

| Concept | Rule / Best Practice |
| :--- | :--- |
| **1:1** | FK with `UNIQUE` (or shared PK) on the extension table |
| **1:N** | FK on the "many" side; choose `ON DELETE RESTRICT` or `CASCADE` deliberately |
| **M:N** | Junction table with composite PK `(a_id, b_id)` |
| **1NF / 2NF / 3NF** | Atomic cells / full PK dependency / no transitive dependencies |
| **Timestamps** | Always `TIMESTAMPTZ NOT NULL DEFAULT NOW()` |
| **Soft Delete** | `deleted_at TIMESTAMPTZ NULL` + partial unique index `WHERE deleted_at IS NULL` |
| **Primary Keys** | `BIGINT GENERATED ALWAYS AS IDENTITY` or `UUIDv7` (avoid `UUIDv4` on huge tables) |

---

## 9. Practice Exercises

1. **Normalize a Messy Table:** Take `invoices(invoice_id, customer_name, customer_email, item_names_csv, item_prices_csv)` and decompose it into 3NF tables (`customers`, `invoices`, `products`, `invoice_items`).
2. **Soft-Delete Unique Index:** Write the `CREATE TABLE` and `CREATE UNIQUE INDEX` statements for a `workspaces(id, slug, deleted_at)` table so two active workspaces cannot share a `slug`, but a deleted workspace's `slug` can be reused.
3. **Orphan Prevention:** Design a `comments` table referencing both `users` and `posts` where deleting a `post` deletes its comments, but deleting a `user` is blocked if they have comments.

---

## 10. Mastery Checkpoint

Before moving on to Chapter 6, make sure you can answer **yes** to every item:

- [ ] Can I draw and implement 1:1, 1:N, and M:N relationships (including junction tables)?
- [ ] Can I walk a messy table through **1NF**, **2NF**, and **3NF**?
- [ ] Do I know when denormalization (cached counts, price snapshots) is safe vs. dangerous?
- [ ] Do I know why `TIMESTAMPTZ` is preferred over `TIMESTAMP`, and the trade-offs of `deleted_at`?
- [ ] Can I explain why `UUIDv4` fragments B-tree indexes and how `UUIDv7` / `ULID` / `IDENTITY` solve it?

---

> **Next:** [Chapter 6: PostgreSQL Internals →](./ch06-postgresql-internals.md)
