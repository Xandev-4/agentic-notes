# Chapter 1: Database Fundamentals

> **Navigation:** [← Phase 8 Capstone](../phase-08-runtime-stdlib-internals/capstone-project.md) | [Phase 9 Home](./README.md) | [Chapter 2: SQL Fundamentals →](./ch02-sql-fundamentals.md)

---

## 1. Introduction

Up until now, whenever your Python program needed to remember something after exiting, you either kept it in RAM (which disappears the instant the process stops) or dumped it into a JSON/CSV file on disk.

Files work for small scripts, but they break down the moment you build a real backend:
- What happens if two FastAPI requests try to write to `users.json` at the exact same millisecond? One overwrites the other.
- What if you need to find a single user out of 5 million without loading a 2 GB JSON file into memory?
- What if an order references a user ID that was deleted, or a price is accidentally saved as `-50.00`?

A **relational database** solves all of these problems at once. Think of it as **a collection of spreadsheets with strict rules, automatic cross-references, and a traffic controller** that lets thousands of users read and write safely at the same time.

By the end of this chapter, you will clearly understand:
- **What a database is** and the difference between a **DBMS** and an **RDBMS**.
- **The relational model** and how **tables, rows, and columns** represent real-world entities.
- **Core data types** in **PostgreSQL** and **SQLite** (`INTEGER`/`BIGINT`, `NUMERIC`/`DECIMAL`, `TEXT`, `TIMESTAMPTZ`, `BOOLEAN`, `UUID`, `JSONB`).
- **Schemas** (PostgreSQL's `public` schema vs. multi-schema namespaces).
- **Constraints** (`NOT NULL`, `CHECK`, `DEFAULT`, `UNIQUE`, `PRIMARY KEY`, `FOREIGN KEY` with `ON DELETE CASCADE`, `ON DELETE SET NULL`, and `ON DELETE RESTRICT`).
- **How to run SQLite from Python (`sqlite3`)** as a zero-setup learning sandbox (including enabling `PRAGMA foreign_keys = ON;`).

---

## 2. Prerequisites

- Basic Python (`dict`, `list`, functions, `with` context managers) from Phases 1–3.
- Familiarity with JSON and file storage from [Phase 8, Chapter 2](../phase-08-runtime-stdlib-internals/ch02-file-system-and-paths.md).
- Python 3.10+ installed (SQLite comes built into Python's standard library via `sqlite3` — no extra install needed for this chapter).

---

## 3. Simple Point-by-Point Explanations

### 3.1 What Is a Database?

**Everyday analogy:** Imagine a busy library. If you just pile 100,000 books on the floor, you *technically* have storage, but finding one book takes hours. A library organizes books on labeled shelves, maintains an index card catalog, and enforces checkout rules so two people don't walk away with the same copy.

**Technical definition:** A **database** is an organized collection of structured data stored electronically on disk (or in memory) so it can be retrieved, updated, and managed efficiently and reliably.

### 3.2 DBMS vs. RDBMS

People often say "database" when they actually mean the software that manages it.

- **DBMS (Database Management System):** The engine software that sits between your application and the raw bytes on disk. It handles reading, writing, caching, backups, and access control. Examples include file-based stores, document databases (MongoDB), key-value stores (Redis), and graph databases (Neo4j).
- **RDBMS (Relational Database Management System):** A specialized DBMS built on the **relational model** — storing data in tables (relations) with strict schemas, data types, constraints, and SQL as the query language. Examples: **PostgreSQL**, **SQLite**, **MySQL**, **MariaDB**, **Oracle**, **SQL Server**.

| Feature | General DBMS (e.g., MongoDB, Redis) | RDBMS (e.g., PostgreSQL, SQLite) |
| :--- | :--- | :--- |
| **Data layout** | Documents, key-value pairs, graphs, etc. | Structured **tables** (rows & columns) |
| **Schema enforcement** | Often flexible / schema-optional | Strict schema & column types enforced on write |
| **Relationships** | Usually application-managed or embedded | Native **Foreign Keys** & **JOINs** |
| **Query language** | Engine-specific APIs or query dialects | Standardized **SQL** |

### 3.3 The Relational Model

In 1970, Edgar F. Codd proposed the **relational model**: instead of storing data in custom, tangled pointer trees, store everything as simple mathematical **relations** (which we call **tables**) and link them together using matching values (keys).

Why did this idea win the software industry?
1. **Independence:** Your Python code asks *what* data it wants (`SELECT email FROM users WHERE id = 42`), not *how* to seek bytes on the hard drive.
2. **No duplicated truth:** Instead of copying a user's name and address onto every single order they place, you store the user once in `users` and put a `user_id` reference on `orders`.
3. **Guaranteed integrity:** The database refuses to save invalid or orphaned data—even if a buggy client script tries.

### 3.4 Tables, Rows, and Columns

**Everyday analogy:** Think of a spreadsheet tab named `users`:
- The **table** is the whole spreadsheet tab (`users`).
- Each **column** is a vertical field with a name and a strict type (e.g., `id`, `email`, `created_at`).
- Each **row** (also called a **record** or **tuple**) is one horizontal entry representing a single user.

| `id` (BIGINT) | `email` (TEXT) | `is_active` (BOOLEAN) | `created_at` (TIMESTAMPTZ) |
| :---: | :--- | :---: | :--- |
| `1` | `ada@example.com` | `true` | `2026-01-10 09:15:00+00` |
| `2` | `grace@example.com` | `true` | `2026-01-11 14:30:00+00` |

Unlike a loose Excel sheet where someone can type `"N/A"` into a price column, an RDBMS forces every cell in a column to obey that column's **data type** and **constraints**.

### 3.5 Data Types (PostgreSQL vs. SQLite)

Choosing the right column type saves storage, prevents bugs, and makes queries faster. Below are the essential types you will use in 95% of backend tables, comparing **PostgreSQL** (production standard) with **SQLite** (local learning sandbox):

| Concept | PostgreSQL Type | SQLite Type / Storage | Why & When to Use |
| :--- | :--- | :--- | :--- |
| **Whole numbers** | `INTEGER` (4 bytes, up to ~2.1B) / `BIGINT` (8 bytes) | `INTEGER` (up to 8-byte signed int) | Counts, quantities, IDs. Use `BIGINT` for IDs in production so you never hit 2.1 billion. |
| **Exact decimals** | `NUMERIC(10, 2)` or `DECIMAL(10, 2)` | `TEXT` or `INTEGER` (store cents!) — avoid `REAL` for money | **Money & financial math.** Never use `FLOAT`/`REAL` for money (`0.1 + 0.2 != 0.3`). |
| **Strings** | `TEXT` (unlimited) or `VARCHAR(n)` | `TEXT` | Names, emails, descriptions. In PostgreSQL, `TEXT` has identical performance to `VARCHAR(n)`—use `TEXT` + `CHECK` length if needed. |
| **Timestamps** | `TIMESTAMPTZ` (`TIMESTAMP WITH TIME ZONE`) | `TEXT` (ISO-8601 UTC string) or `INTEGER` (Unix epoch) | **Always use `TIMESTAMPTZ` in PostgreSQL**, never bare `TIMESTAMP`. It stores UTC and handles timezones cleanly. |
| **True / False** | `BOOLEAN` (`true` / `false`) | `INTEGER` (`0` or `1`) | Flags like `is_active`, `is_verified`. |
| **Unique IDs** | `UUID` (16 bytes native) | `TEXT` (36 chars) or `BLOB` (16 bytes) | Public-facing IDs (`550e8400-e29b-41d4-a716-446655440000`) so users can't guess `/users/1`, `/users/2`. |
| **Flexible JSON** | `JSONB` (binary, indexable) | `TEXT` (with `json_*` functions) | Semi-structured metadata (webhook payloads, user preferences). Prefer real columns for core fields. |

> **Deep Dive (Optional / Skim for Now):** SQLite uses **dynamic typing (type affinity)** by default—you can technically insert `'hello'` into an `INTEGER` column unless you declare the table with `STRICT` (available since SQLite 3.37.0). PostgreSQL is always strictly typed. In this chapter's Python examples, we will use `STRICT` in SQLite so it behaves like PostgreSQL!

### 3.6 Schemas (Namespaces Inside a Database)

**Everyday analogy:** If a **database** is a filing cabinet and **tables** are folders, a **schema** is a drawer inside that cabinet. You can have a `billing` drawer with a `invoices` folder and an `auth` drawer with a `users` folder—all inside the same database.

- **PostgreSQL:** Every database starts with a default schema called `public`. When you write `SELECT * FROM users;`, PostgreSQL checks your `search_path` (which defaults to `public`) and resolves it to `public.users`. Larger apps use multiple schemas—such as `auth.users`, `billing.invoices`, and `analytics.events`—to organize tables and isolate permissions.
- **SQLite:** Does not have multi-schema namespaces inside a single file in the same way (the main database file is implicitly called `main`).

### 3.7 Constraints (`NOT NULL`, `CHECK`, `DEFAULT`)

**Everyday analogy:** Constraints are the **bouncers at the door** of your table. Even if your Python app has a bug and sends bad data, the database rejects it before it ever touches the disk.

- **`NOT NULL`:** Forbids empty (`NULL`) values. Example: `email TEXT NOT NULL`.
- **`DEFAULT`:** Supplies a fallback value when an `INSERT` omits that column. Example: `is_active BOOLEAN NOT NULL DEFAULT TRUE`, `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`.
- **`CHECK`:** Enforces a custom boolean rule on every row. Example:
  - `price_cents INTEGER NOT NULL CHECK (price_cents >= 0)` (no negative prices!)
  - `status TEXT NOT NULL CHECK (status IN ('pending', 'paid', 'cancelled'))`

### 3.8 Primary Keys (`IDENTITY` vs. `SERIAL`, `UUID`)

Every table needs a **Primary Key (PK)**—a column (or combination of columns) that **uniquely identifies every row** and is **never `NULL`**. Think of it like a passport number: two people can share the same name, but never the same passport number.

In PostgreSQL, there are three common ways to generate primary keys:
1. **`GENERATED ALWAYS AS IDENTITY` (Modern SQL Standard — Recommended):**
   ```sql
   id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY
   ```
   The database automatically increments `1, 2, 3, ...` and prevents accidental manual overrides.
2. **`SERIAL` / `BIGSERIAL` (Legacy PostgreSQL shorthand):**
   ```sql
   id BIGSERIAL PRIMARY KEY
   ```
   Still widely seen in older tutorials and migrations, but `GENERATED ALWAYS AS IDENTITY` is cleaner, standard SQL, and safer.
3. **`UUID` (Universally Unique Identifier):**
   ```sql
   id UUID PRIMARY KEY DEFAULT gen_random_uuid()
   ```
   Great when IDs are exposed in public URLs (so competitors can't count your users) or generated across multiple services. *(In Chapter 5, we'll compare `UUIDv4` vs. `UUIDv7` for B-tree index locality!)*

In SQLite, an integer primary key is written as `id INTEGER PRIMARY KEY` (which automatically aliases SQLite's internal `rowid` and auto-increments).

### 3.9 Foreign Keys & `ON DELETE` Actions

**Everyday analogy:** Suppose you have a `users` table and an `orders` table. Every order has a `user_id` pointing back to `users(id)`. A **Foreign Key (FK)** is a rule saying: *"You cannot create an order for `user_id = 999` unless user `999` actually exists in `users`."*

```mermaid
erDiagram
    USERS ||--o{ ORDERS : "places (1:N)"
    USERS {
        bigint id PK
        text email UK
        text full_name
        timestamptz created_at
    }
    ORDERS {
        bigint id PK
        bigint user_id FK
        integer total_cents
        text status
    }
```

What should happen if someone tries to **delete** a user who already has orders? You control this with **`ON DELETE`** actions:

1. **`ON DELETE RESTRICT` (or `NO ACTION` — safe default):**
   - **Behavior:** Refuses to delete the user if any orders still reference them.
   - **Use when:** You never want to silently lose financial or audit records (e.g., `orders`, `invoices`).
2. **`ON DELETE CASCADE`:**
   - **Behavior:** Deleting the user automatically deletes all their child rows too.
   - **Use when:** Child rows make no sense without the parent (e.g., `order_items` belonging to an `order`, or `comments` belonging to a deleted `post`).
3. **`ON DELETE SET NULL`:**
   - **Behavior:** Keeps the child row, but sets its foreign key column (`user_id`) to `NULL` (so the column must allow `NULL`).
   - **Use when:** You want to keep the record for analytics even if the author deletes their account (e.g., `audit_logs.actor_id`).

### 3.10 Unique Constraints (Single & Composite)

A **`UNIQUE`** constraint guarantees no two rows have the same value (or combination of values):
- **Single-column `UNIQUE`:** `email TEXT NOT NULL UNIQUE` — no two users can register the same email.
- **Composite `UNIQUE`:** `UNIQUE (user_id, product_id)` — a user can add a product to their wishlist once, not twice, even though many users can wishlist the same product and one user can wishlist many products.

### 3.11 SQLite from Python (`sqlite3`) as a Learning Sandbox

Python includes `sqlite3` in its standard library, making it the fastest way to practice SQL locally without installing a server.

**Critical gotcha:** By default, SQLite **ignores Foreign Key constraints** for backwards compatibility! You **must** run:
```sql
PRAGMA foreign_keys = ON;
```
on every new connection if you want SQLite to enforce `FOREIGN KEY` and `ON DELETE` rules.

---

## 4. How It Works Under the Hood

When you send a `CREATE TABLE` or `INSERT` statement to an RDBMS:
1. **Parser:** Checks SQL syntax and turns your text into a parse tree.
2. **Catalog / Metadata Check:** Looks up table definitions, column types, and constraints (`NOT NULL`, `CHECK`, `UNIQUE`, `FOREIGN KEY`).
3. **Constraint Enforcement (Before Commit):**
   - Evaluates `DEFAULT` expressions for omitted columns.
   - Casts/validates column types.
   - Runs `CHECK` expressions.
   - Checks `PRIMARY KEY` and `UNIQUE` indexes for duplicates.
   - Checks `FOREIGN KEY` parent tables to confirm referenced IDs exist.
4. **Storage:** Only if *every* check passes does the engine write the row to its data pages (in PostgreSQL, 8 KB heap pages + Write-Ahead Log; in SQLite, B-tree pages inside a single `.db` file).

---

## 5. Step-by-Step Code Examples

### Example 1: Production PostgreSQL Schema (`DDL`)

Here is how you would define `users`, `products`, and `orders` in **PostgreSQL**:

```sql
CREATE SCHEMA IF NOT EXISTS app;

CREATE TABLE app.users (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    email       TEXT NOT NULL UNIQUE,
    full_name   TEXT NOT NULL,
    is_active   BOOLEAN NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_email_nonempty CHECK (LENGTH(TRIM(email)) > 3)
);

CREATE TABLE app.products (
    id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    sku          TEXT NOT NULL UNIQUE,
    name         TEXT NOT NULL,
    price_cents  INTEGER NOT NULL CHECK (price_cents >= 0),
    metadata     JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE app.orders (
    id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id      BIGINT NOT NULL REFERENCES app.users(id) ON DELETE RESTRICT,
    status       TEXT NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending', 'paid', 'cancelled')),
    total_cents  INTEGER NOT NULL CHECK (total_cents >= 0),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

### Example 2: Running the Same Rules in Python `sqlite3` (with `STRICT` & `PRAGMA foreign_keys = ON`)

Save or run this script directly in Python. Notice how `sqlite3` enforces `CHECK`, `UNIQUE`, `NOT NULL`, and `ON DELETE RESTRICT` / `CASCADE` when configured properly:

```python
import sqlite3

with sqlite3.connect(":memory:") as conn:
    # 1. CRITICAL: Enable Foreign Key enforcement for this connection!
    conn.execute("PRAGMA foreign_keys = ON;")

    # 2. Create STRICT tables so types are enforced like PostgreSQL
    conn.executescript(
        """
        CREATE TABLE users (
            id         INTEGER PRIMARY KEY,
            email      TEXT NOT NULL UNIQUE,
            full_name  TEXT NOT NULL,
            is_active  INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1))
        ) STRICT;

        CREATE TABLE orders (
            id           INTEGER PRIMARY KEY,
            user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
            status       TEXT NOT NULL DEFAULT 'pending'
                         CHECK (status IN ('pending', 'paid', 'cancelled')),
            total_cents  INTEGER NOT NULL CHECK (total_cents >= 0)
        ) STRICT;

        CREATE TABLE order_items (
            id          INTEGER PRIMARY KEY,
            order_id    INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
            sku         TEXT NOT NULL,
            qty         INTEGER NOT NULL CHECK (qty > 0),
            UNIQUE (order_id, sku)
        ) STRICT;
        """
    )

    # 3. Insert valid data
    conn.execute(
        "INSERT INTO users (email, full_name) VALUES (?, ?);",
        ("ada@example.com", "Ada Lovelace"),
    )
    conn.execute(
        "INSERT INTO orders (user_id, status, total_cents) VALUES (?, ?, ?);",
        (1, "paid", 4999),
    )
    conn.execute(
        "INSERT INTO order_items (order_id, sku, qty) VALUES (?, ?, ?);",
        (1, "BOOK-PY-01", 2),
    )

    # 4. Test CHECK constraint (negative price -> IntegrityError)
    try:
        conn.execute(
            "INSERT INTO orders (user_id, total_cents) VALUES (?, ?);",
            (1, -100),
        )
    except sqlite3.IntegrityError as exc:
        print("CHECK blocked bad row:", exc)

    # 5. Test ON DELETE RESTRICT (cannot delete user with existing orders)
    try:
        conn.execute("DELETE FROM users WHERE id = 1;")
    except sqlite3.IntegrityError as exc:
        print("ON DELETE RESTRICT blocked user delete:", exc)

    # 6. Test ON DELETE CASCADE (deleting order deletes its order_items)
    conn.execute("DELETE FROM orders WHERE id = 1;")
    remaining_items = conn.execute("SELECT COUNT(*) FROM order_items;").fetchone()[0]
    print("Remaining order_items after order delete:", remaining_items)
```

---

## 6. Common Beginner Mistakes

1. **Forgetting `PRAGMA foreign_keys = ON;` in SQLite:** Without it, SQLite silently accepts invalid `user_id` values and ignores `ON DELETE CASCADE` / `RESTRICT`.
2. **Storing money as `FLOAT` / `REAL`:** Floating-point binary rounding turns `$19.99` into `19.989999999999998`. Always store **integer cents** (`INTEGER` / `BIGINT`) or exact **`NUMERIC(10, 2)`**.
3. **Using `TIMESTAMP` instead of `TIMESTAMPTZ` in PostgreSQL:** Bare `TIMESTAMP` drops timezone context and causes subtle daylight-saving / UTC bugs in production.
4. **Using string formatting (`f"..."`) to put values into SQL:** Never do `f"SELECT * FROM users WHERE email = '{email}'"`. That causes **SQL Injection** vulnerabilities. Always use parameterized queries (`?` in `sqlite3`, `$1` in `asyncpg`, `%s` in `psycopg`).
5. **Overusing `ON DELETE CASCADE`:** Putting `CASCADE` on `users -> orders` means deleting one user account wipes out your financial history. Use `RESTRICT` for financial/audit tables.

---

## 7. Real-World Usage

- **FastAPI + PostgreSQL backends:** Production services define schemas using SQLAlchemy models and **Alembic** migrations, which emit these exact `CREATE TABLE`, `CHECK`, `UNIQUE`, and `FOREIGN KEY (... ON DELETE ...)` DDL statements.
- **SQLite in tests and local dev:** Many Python teams run `pytest` against an in-memory SQLite database (`:memory:`) for fast unit tests, while keeping PostgreSQL in Docker for integration tests and production.

---

## 8. Quick Cheat Sheet

| Keyword / Concept | Purpose | Example |
| :--- | :--- | :--- |
| `PRIMARY KEY` | Unique, non-null row identifier | `id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY` |
| `FOREIGN KEY` | Links child row to parent row | `user_id BIGINT REFERENCES users(id) ON DELETE RESTRICT` |
| `NOT NULL` | Disallows missing values | `email TEXT NOT NULL` |
| `UNIQUE` | Disallows duplicate values | `UNIQUE (order_id, sku)` |
| `CHECK` | Enforces custom boolean rule | `CHECK (price_cents >= 0)` |
| `DEFAULT` | Fallback value when omitted | `created_at TIMESTAMPTZ DEFAULT NOW()` |
| `PRAGMA foreign_keys = ON;` | Enables FK checks in SQLite | Run once per `sqlite3` connection |

---

## 9. Practice Exercises

1. **Schema Design:** Write a SQLite `STRICT` schema with two tables: `authors` (`id`, `name`, `email` unique) and `books` (`id`, `author_id`, `title`, `published_year` with a `CHECK (published_year >= 1450)`). Decide whether `ON DELETE` should be `RESTRICT` or `CASCADE` and justify why.
2. **Composite Unique:** Add a `book_reviews` table where each `user_id` can review each `book_id` at most once, with a `rating` constrained between `1` and `5`.
3. **Python Verification:** Write a Python `sqlite3` script that enables `PRAGMA foreign_keys = ON;`, inserts valid rows, and verifies with `try/except sqlite3.IntegrityError` that invalid ratings (`6`) and duplicate reviews are rejected.

---

## 10. Mastery Checkpoint

Before moving on to Chapter 2, make sure you can answer **yes** to every item:

- [ ] Can I explain the difference between a **database**, a **DBMS**, and an **RDBMS**?
- [ ] Do I know what **tables**, **rows**, and **columns** represent in the relational model?
- [ ] Can I pick the right **PostgreSQL** and **SQLite** data types for IDs, money, text, timestamps (`TIMESTAMPTZ`), booleans, UUIDs, and JSON (`JSONB`)?
- [ ] Do I understand what a **schema** (like `public` vs. `billing`) is in PostgreSQL?
- [ ] Can I write **`NOT NULL`**, **`DEFAULT`**, **`CHECK`**, and single/composite **`UNIQUE`** constraints?
- [ ] Do I know the difference between **`GENERATED ALWAYS AS IDENTITY`**, **`SERIAL`**, and **`UUID`** primary keys?
- [ ] Can I explain **`ON DELETE RESTRICT`**, **`ON DELETE CASCADE`**, and **`ON DELETE SET NULL`**?
- [ ] Do I remember to run **`PRAGMA foreign_keys = ON;`** on every `sqlite3` connection?

---

> **Next:** [Chapter 2: SQL Fundamentals →](./ch02-sql-fundamentals.md)
