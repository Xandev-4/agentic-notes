# Chapter 2: SQL Fundamentals

> **Navigation:** [← Chapter 1: Database Fundamentals](./ch01-database-fundamentals.md) | [Phase 9 Home](./README.md) | [Chapter 3: Joins →](./ch03-joins.md)

---

## 1. Introduction

In Chapter 1, you learned how to design tables and protect them with constraints. Now it is time to **talk to your data** using **SQL (Structured Query Language)**.

Every backend endpoint—whether it registers a new user, lists filtered products, updates an order status, or builds an analytics dashboard—boils down to four core operations (**CRUD**: Create, Read, Update, Delete) plus filtering, sorting, grouping, and summarizing.

Most SQL bugs happen for two reasons:
1. **Misunderstanding `NULL`:** Treating `NULL` as `0` or `""` instead of *"unknown"*.
2. **Misunderstanding execution order:** Assuming SQL runs top-to-bottom in the order you write it (`SELECT` first, `WHERE` second)—when in reality, the database executes `FROM` and `WHERE` *long before* `SELECT`!

By the end of this chapter, you will clearly understand:
- **`INSERT`**, **`SELECT`**, **`UPDATE`**, and **`DELETE`** (including multi-row inserts and `RETURNING`).
- **Filtering with `WHERE`** (`=`, `<>`, `IN`, `BETWEEN`, `LIKE`/`ILIKE`, `AND`/`OR`).
- **Sorting & slicing** with **`ORDER BY`** (`ASC`/`DESC`, `NULLS FIRST`/`LAST`), **`LIMIT`/`OFFSET`**, and **`DISTINCT`** / PostgreSQL **`DISTINCT ON`**.
- **Grouping & aggregating** with **`GROUP BY`**, **`HAVING`** (vs. `WHERE`), `COUNT(*)`, `COUNT(col)`, `SUM`, `AVG`, `MIN`, `MAX`, and PostgreSQL **`FILTER (WHERE ...)`**.
- **`NULL` and Three-Valued Logic** (`TRUE`, `FALSE`, `UNKNOWN`), `IS NULL` vs. `= NULL`, `COALESCE`, and `NULLIF`.
- **SQL Logical Execution Order** (`FROM` → `WHERE` → `GROUP BY` → `HAVING` → `SELECT` → `DISTINCT` → `ORDER BY` → `LIMIT`).

---

## 2. Prerequisites

- Chapter 1: [Database Fundamentals](./ch01-database-fundamentals.md) (tables, rows, columns, primary keys, `sqlite3`).

---

## 3. Simple Point-by-Point Explanations

### 3.1 `SELECT` (Reading Data)

**Everyday analogy:** Asking an assistant to bring you specific columns from a spreadsheet—or rename them on the printout.

```sql
SELECT id, email, full_name AS name
FROM users;
```
- Avoid `SELECT *` in production backend queries: fetching only the columns you need saves network bandwidth, memory, and enables faster index-only scans later.

### 3.2 `INSERT` (Multi-Row & `RETURNING`)

**Everyday analogy:** Adding new rows to the bottom of your spreadsheet and immediately getting back the auto-assigned IDs.

- **Single-row insert:**
  ```sql
  INSERT INTO users (email, full_name)
  VALUES ('ada@example.com', 'Ada Lovelace');
  ```
- **Multi-row insert (much faster than a loop of single inserts!):**
  ```sql
  INSERT INTO users (email, full_name)
  VALUES
      ('grace@example.com', 'Grace Hopper'),
      ('linus@example.com', 'Linus Torvalds');
  ```
- **`RETURNING` (PostgreSQL & SQLite 3.35+):** Gives you back the newly created row (including generated `id` and `created_at`) in **one** round-trip instead of running a second `SELECT`:
  ```sql
  INSERT INTO users (email, full_name)
  VALUES ('alan@example.com', 'Alan Turing')
  RETURNING id, email;
  ```

### 3.3 `UPDATE` and `DELETE`

- **`UPDATE`:** Modifies existing rows. **Always include a `WHERE` clause** unless you genuinely intend to overwrite every row in the table!
  ```sql
  UPDATE orders
  SET status = 'paid'
  WHERE id = 42
  RETURNING id, status;
  ```
- **`DELETE`:** Removes matching rows. Again, **never forget `WHERE`**!
  ```sql
  DELETE FROM orders
  WHERE status = 'cancelled' AND created_at < '2025-01-01';
  ```

### 3.4 `WHERE` Operators (`=`, `<>`, `IN`, `BETWEEN`, `LIKE`/`ILIKE`, `AND`/`OR`)

`WHERE` filters rows **before** any grouping or `SELECT` expressions run.

| Operator | Meaning | Example |
| :--- | :--- | :--- |
| `=` / `<>` (or `!=`) | Equal / Not equal | `WHERE status <> 'cancelled'` |
| `IN (...)` | Matches any value in a list | `WHERE status IN ('pending', 'paid')` |
| `BETWEEN a AND b` | Inclusive range (`>= a AND <= b`) | `WHERE price_cents BETWEEN 1000 AND 5000` |
| `LIKE` | Case-sensitive pattern (`%` = any chars, `_` = 1 char) | `WHERE email LIKE '%@gmail.com'` |
| `ILIKE` | **PostgreSQL only:** Case-insensitive `LIKE` | `WHERE full_name ILIKE 'ada%'` |
| `AND` / `OR` | Combine conditions (`AND` binds tighter than `OR`) | `WHERE is_active = TRUE AND (role = 'admin' OR role = 'staff')` |

> **Tip:** In SQLite, `LIKE` is case-insensitive for ASCII characters by default, and `ILIKE` does not exist. In PostgreSQL, `LIKE` is case-sensitive and `ILIKE` is case-insensitive. Always use parentheses when mixing `AND` and `OR`!

### 3.5 `ORDER BY` (`ASC`/`DESC`, `NULLS FIRST`/`LAST`)

Sorts the final result set.
```sql
SELECT id, total_cents, shipped_at
FROM orders
ORDER BY shipped_at DESC NULLS LAST, id ASC;
```
- `ASC` (smallest to largest) is the default; `DESC` sorts largest to smallest.
- **How `NULL` sorts:**
  - In **PostgreSQL**, `NULL`s sort *largest* by default (`ASC` puts `NULL`s last; `DESC` puts `NULL`s first).
  - In **SQLite**, `NULL`s sort *smallest* by default (`ASC` puts `NULL`s first; `DESC` puts `NULL`s last).
  - Use explicit **`NULLS FIRST`** or **`NULLS LAST`** (supported by both PostgreSQL and SQLite 3.30+) so your sorting is never a surprise!

### 3.6 `LIMIT` and `OFFSET`

- **`LIMIT n`:** Returns at most `n` rows.
- **`OFFSET k`:** Skips the first `k` rows before returning `LIMIT`.
  ```sql
  SELECT id, email FROM users ORDER BY id LIMIT 20 OFFSET 40;
  ```
- **Production warning:** `OFFSET 100000` still forces the database to scan and discard 100,000 rows! For deep pagination in APIs, **keyset (cursor) pagination** (`WHERE id > last_seen_id ORDER BY id LIMIT 20`) is dramatically faster—we'll cover this in Chapter 4.

### 3.7 `DISTINCT` and PostgreSQL `DISTINCT ON`

- **`DISTINCT`:** Removes duplicate rows from the output:
  ```sql
  SELECT DISTINCT country FROM users;
  ```
- **`DISTINCT ON (col)` (PostgreSQL exclusive superpower):** Keeps only the **first row** of each group according to `ORDER BY`. Perfect for *"latest order per user"*:
  ```sql
  SELECT DISTINCT ON (user_id) user_id, id AS latest_order_id, created_at
  FROM orders
  ORDER BY user_id, created_at DESC;
  ```

### 3.8 `GROUP BY` and Aggregate Functions

**Everyday analogy:** Imagine sorting a deck of receipts into piles—one pile per `user_id`—and then writing one summary line per pile (total spent, number of orders).

Common aggregate functions:
- `COUNT(*)`: Counts **all rows** in the group (including rows with `NULL`s).
- `COUNT(col)`: Counts only rows where `col` is **NOT `NULL`**.
- `SUM(col)`, `AVG(col)`, `MIN(col)`, `MAX(col)`: Ignore `NULL` values automatically (except `COUNT(*)`).
- **PostgreSQL `FILTER (WHERE ...)`:** Cleanly compute conditional counts/sums in one pass:
  ```sql
  SELECT
      user_id,
      COUNT(*) AS total_orders,
      COUNT(*) FILTER (WHERE status = 'paid') AS paid_orders,
      SUM(total_cents) FILTER (WHERE status = 'paid') AS paid_revenue_cents
  FROM orders
  GROUP BY user_id;
  ```
  *(In SQLite 3.30+, `FILTER (WHERE ...)` is also supported!)*

**Golden rule of `GROUP BY`:** Every column in `SELECT` must either be inside `GROUP BY` or wrapped in an aggregate function (`COUNT`, `SUM`, etc.).

### 3.9 `HAVING` vs. `WHERE`

Both filter data, but at completely different times:
- **`WHERE`** filters **individual rows *before*** `GROUP BY` creates the piles. (Cannot reference `COUNT(*)` or `SUM(...)`.)
- **`HAVING`** filters **grouped piles *after*** `GROUP BY` and aggregates are computed.

```sql
SELECT user_id, COUNT(*) AS paid_count, SUM(total_cents) AS total_spent
FROM orders
WHERE status = 'paid'          -- Step 1: keep only paid orders
GROUP BY user_id               -- Step 2: group by user
HAVING SUM(total_cents) >= 10000; -- Step 3: keep only big spenders
```

### 3.10 `NULL` Behavior & Three-Valued Logic (`TRUE`, `FALSE`, `UNKNOWN`)

**Everyday analogy:** Imagine a blank sticky note that says **"I don't know."**
- `NULL` does **not** mean `0`, `false`, or `""` (empty string). It means **missing or unknown**.
- If Alice's age is *"I don't know"* (`NULL`) and Bob's age is *"I don't know"* (`NULL`), is Alice's age equal to Bob's age? You can't say `TRUE` and you can't say `FALSE`—the answer is **`UNKNOWN`**!

Because of **Three-Valued Logic (`TRUE`, `FALSE`, `UNKNOWN`)**:
- `NULL = NULL` evaluates to `UNKNOWN` (which `WHERE` treats as **not true**, so it drops the row!).
- `NULL <> 5` evaluates to `UNKNOWN` (also dropped by `WHERE`!).
- **Always use `IS NULL` or `IS NOT NULL`** to test for `NULL`.

Two lifesaving `NULL` functions:
1. **`COALESCE(a, b, ...)`:** Returns the first non-`NULL` argument.
   ```sql
   SELECT COALESCE(nickname, full_name, 'Anonymous') AS display_name FROM users;
   ```
2. **`NULLIF(a, b)`:** Returns `NULL` if `a = b`, otherwise returns `a`. Classic trick to prevent division-by-zero errors:
   ```sql
   SELECT total_cents / NULLIF(item_count, 0) AS avg_item_cents FROM orders;
   ```

---

## 4. How It Works Under the Hood: SQL Logical Execution Order

You *write* `SELECT` first, but the database *executes* your query in a very different order. Understanding this order explains almost every "weird" SQL error!

```mermaid
flowchart LR
    A["1. FROM"] --> B["2. WHERE"]
    B --> C["3. GROUP BY"]
    C --> D["4. HAVING"]
    D --> E["5. SELECT"]
    E --> F["6. DISTINCT"]
    F --> G["7. ORDER BY"]
    G --> H["8. LIMIT / OFFSET"]
```

Why this matters in practice:
1. **Why can't `WHERE` use a column alias defined in `SELECT`?** Because `WHERE` (step 2) runs **before** `SELECT` (step 5)!
2. **Why *can* `ORDER BY` use a `SELECT` alias?** Because `ORDER BY` (step 7) runs **after** `SELECT` (step 5)!
3. **Why can't `WHERE` use `COUNT(*)`?** Because `GROUP BY` (step 3) hasn't happened yet when `WHERE` (step 2) runs!

> **Deep Dive (Optional / Skim for Now):** This is the **logical** execution order that defines what a query *means*. Inside the engine, the **query planner/optimizer** may reorder physical operations (e.g., pushing a `LIMIT` down or using an index so it doesn't even sort) as long as the final result is guaranteed to be identical.

---

## 5. Step-by-Step Code Examples

Let's run a complete, self-contained Python `sqlite3` script demonstrating `INSERT ... RETURNING`, `WHERE`, `NULL` Three-Valued Logic, `COALESCE`, `GROUP BY`, `HAVING`, `FILTER (WHERE ...)`, and `ORDER BY ... NULLS LAST`.

```python
import sqlite3

with sqlite3.connect(":memory:") as conn:
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")

    conn.executescript(
        """
        CREATE TABLE users (
            id        INTEGER PRIMARY KEY,
            email     TEXT NOT NULL UNIQUE,
            nickname  TEXT,
            country   TEXT NOT NULL
        ) STRICT;

        CREATE TABLE orders (
            id           INTEGER PRIMARY KEY,
            user_id      INTEGER NOT NULL REFERENCES users(id),
            status       TEXT NOT NULL CHECK (status IN ('pending', 'paid', 'cancelled')),
            total_cents  INTEGER NOT NULL CHECK (total_cents >= 0),
            shipped_at   TEXT
        ) STRICT;
        """
    )

    # Multi-row INSERT with RETURNING
    created_users = conn.execute(
        """
        INSERT INTO users (email, nickname, country)
        VALUES
            ('ada@example.com', 'Ada', 'UK'),
            ('grace@example.com', NULL, 'US'),
            ('alan@example.com', NULL, 'UK')
        RETURNING id, email;
        """
    ).fetchall()
    print("Inserted users:", [dict(row) for row in created_users])

    conn.executemany(
        "INSERT INTO orders (user_id, status, total_cents, shipped_at) VALUES (?, ?, ?, ?);",
        [
            (1, "paid", 5000, "2026-02-01"),
            (1, "paid", 7500, None),
            (1, "cancelled", 2000, None),
            (2, "paid", 3000, "2026-02-03"),
            (3, "pending", 4000, None),
        ],
    )

    # 1. NULL & COALESCE & ORDER BY NULLS LAST
    rows = conn.execute(
        """
        SELECT
            id,
            COALESCE(nickname, email) AS display_name
        FROM users
        WHERE nickname IS NULL
        ORDER BY id DESC;
        """
    ).fetchall()
    print("Users without nickname:", [dict(r) for r in rows])

    # 2. GROUP BY + HAVING + FILTER (WHERE ...)
    summary = conn.execute(
        """
        SELECT
            user_id,
            COUNT(*) AS total_orders,
            COUNT(*) FILTER (WHERE status = 'paid') AS paid_orders,
            COALESCE(SUM(total_cents) FILTER (WHERE status = 'paid'), 0) AS paid_cents
        FROM orders
        WHERE status <> 'cancelled'
        GROUP BY user_id
        HAVING COALESCE(SUM(total_cents) FILTER (WHERE status = 'paid'), 0) >= 5000
        ORDER BY paid_cents DESC;
        """
    ).fetchall()
    print("High-value users:", [dict(r) for r in summary])

    # 3. NULLS LAST demonstration
    shipped = conn.execute(
        """
        SELECT id, shipped_at
        FROM orders
        ORDER BY shipped_at DESC NULLS LAST, id ASC;
        """
    ).fetchall()
    print("Orders sorted with NULLS LAST:", [dict(r) for r in shipped])
```

---

## 6. Common Beginner Mistakes

1. **Writing `WHERE col = NULL` or `WHERE col <> NULL`:** Both evaluate to `UNKNOWN` and return **zero rows**. Always use `IS NULL` / `IS NOT NULL`.
2. **Putting `AND` and `OR` together without parentheses:** `WHERE a = 1 OR b = 2 AND c = 3` is parsed as `a = 1 OR (b = 2 AND c = 3)` because `AND` has higher precedence than `OR`. Always parenthesize!
3. **Referencing a `SELECT` alias inside `WHERE`:** `SELECT price * 2 AS doubled FROM items WHERE doubled > 10` fails because `WHERE` runs before `SELECT`.
4. **Using `COUNT(col)` when you meant `COUNT(*)`:** `COUNT(col)` silently skips `NULL` values; `COUNT(*)` counts all rows in the group.
5. **Running `UPDATE` or `DELETE` without `WHERE`:** Always write (and test) your `WHERE` clause in a `SELECT` first before turning it into a `DELETE` or `UPDATE`.

---

## 7. Real-World Usage

- **API Filtering & Search:** FastAPI endpoints translate query parameters (`?status=paid&min_price=1000&limit=20&offset=0`) into parameterized `WHERE`, `ORDER BY`, and `LIMIT` clauses.
- **Analytics & Dashboards:** `GROUP BY` + `FILTER (WHERE ...)` powers admin metrics (e.g., *"signups, active users, and revenue per day"* in a single table scan).
- **Safe Mutations:** `INSERT ... RETURNING` and `UPDATE ... RETURNING` let your backend immediately serialize the updated database row into a Pydantic response model without a second query.

---

## 8. Quick Cheat Sheet

| Clause / Function | When It Runs | Purpose |
| :--- | :---: | :--- |
| `FROM` | 1 | Choose source table(s) |
| `WHERE` | 2 | Filter individual rows (`IS NULL`, `IN`, `BETWEEN`, `ILIKE`) |
| `GROUP BY` | 3 | Collapse rows into groups |
| `HAVING` | 4 | Filter groups after aggregation |
| `SELECT` | 5 | Compute output columns, `COALESCE`, `NULLIF`, aggregates |
| `DISTINCT` / `DISTINCT ON` | 6 | Deduplicate output rows |
| `ORDER BY` | 7 | Sort (`ASC`/`DESC`, `NULLS FIRST`/`LAST`) |
| `LIMIT` / `OFFSET` | 8 | Slice top N rows |

---

## 9. Practice Exercises

1. **Three-Valued Logic Check:** Given a `products` table where some rows have `discount_cents = NULL`, write a query that finds all products with a discount under `500` cents **or** no discount at all. (Hint: `WHERE discount_cents < 500 OR discount_cents IS NULL` — why wouldn't `WHERE discount_cents < 500` alone work?)
2. **Order Summary:** Using the `orders` table from Section 5, write a query that returns each `user_id`, their `paid` order count, and their average `paid` order total (using `ROUND(AVG(...), 2)`), showing only users with at least 2 paid orders.
3. **Safe Division:** Write a `SELECT` expression using `NULLIF` that calculates `total_cents / quantity` without crashing if `quantity` is `0`.

---

## 10. Mastery Checkpoint

Before moving on to Chapter 3, make sure you can answer **yes** to every item:

- [ ] Can I write `SELECT`, multi-row `INSERT ... RETURNING`, `UPDATE`, and `DELETE` safely with `WHERE`?
- [ ] Do I know how `=`, `<>`, `IN`, `BETWEEN`, `LIKE`/`ILIKE`, and `AND`/`OR` precedence work?
- [ ] Can I sort reliably across PostgreSQL and SQLite using `ORDER BY ... ASC/DESC NULLS FIRST/LAST`?
- [ ] Do I know why `OFFSET` slows down on deep pages and when `DISTINCT` vs. PostgreSQL `DISTINCT ON` is used?
- [ ] Can I explain the difference between **`WHERE`** (pre-grouping) and **`HAVING`** (post-grouping)?
- [ ] Do I know the difference between `COUNT(*)` and `COUNT(col)`, and how `FILTER (WHERE ...)` works?
- [ ] Can I explain **Three-Valued Logic (`TRUE`, `FALSE`, `UNKNOWN`)**, `IS NULL` vs. `= NULL`, `COALESCE`, and `NULLIF`?
- [ ] Can I recite the **8-step SQL Logical Execution Order** from `FROM` to `LIMIT`?

---

> **Next:** [Chapter 3: Joins →](./ch03-joins.md)
