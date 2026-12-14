# Chapter 7: Indexing and Query Execution

> **Navigation:** [← Chapter 6: PostgreSQL Internals](./ch06-postgresql-internals.md) | [Phase 9 Home](./README.md) | [Chapter 8: Transactions and Concurrency →](./ch08-transactions-and-concurrency.md)

---

## 1. Introduction

In Chapter 6, you saw that PostgreSQL stores table rows inside **8 KB heap pages**. Without an index, finding a single user by email in a 10-million-row table forces PostgreSQL to read **every single 8 KB page** from start to finish—a **Sequential Scan**. That might take seconds and burn through your disk I/O.

With the right index, PostgreSQL jumps straight to the exact 8 KB page in **under a millisecond**.

In this chapter, you will learn:
- **Why indexes exist** (and the read-vs-write trade-off).
- **B-tree indexes:** range queries, sorting, and the **leftmost prefix rule**.
- **Hash indexes:** O(1) equality lookups and their limitations.
- **GIN, GiST, and BRIN indexes:** knowing when to reach beyond B-trees (`JSONB`, arrays, full-text, geospatial, and massive append-only time-series logs).
- **Composite indexes:** the golden column-order rule (**equality first, range second**).
- **Partial indexes:** indexing only active or pending rows (`WHERE deleted_at IS NULL`).
- **Index-Only Scans:** Visibility Map (`VACUUM`) and `INCLUDE` covering columns.
- **Sequential Scans:** why Postgres *rightly* ignores an index on small tables or broad filters.
- **The Query Planner & Optimizer** and **Statistics** (`ANALYZE`, `pg_stats`).
- **`EXPLAIN`**, **`EXPLAIN ANALYZE`**, and **`EXPLAIN (ANALYZE, BUFFERS)`**.
- **Query performance in production:** `pg_stat_statements` and `CREATE INDEX CONCURRENTLY`.

---

## 2. Prerequisites

Before starting this chapter, you should be comfortable with:
- `SELECT`, `WHERE`, `ORDER BY`, and `GROUP BY` ([Chapter 2](./ch02-sql-fundamentals.md)).
- How PostgreSQL stores rows in 8 KB heap pages and updates the Visibility Map via `VACUUM` ([Chapter 6](./ch06-postgresql-internals.md)).

---

## 3. Simple Point-by-Point Explanations

### 3.1 Why Indexes Exist (and the Trade-off)

**Analogy:** Imagine a 1,000-page textbook with **no index** at the back. To find every mention of `"MVCC"`, you have to flip through all 1,000 pages one by one. With an **index** at the back, you jump alphabetically to `"M" → "MVCC"`, see `"pages 42, 189"`, and flip straight there.

- **Exact Definition:** An **index** is a separate, auxiliary data structure stored on disk (and cached in RAM) that maps column values to physical row locations (`ctid`, i.e. `(page_number, item_pointer)`) in the table heap.
- **The Trade-off:** Indexes make `SELECT`s (and `WHERE` clauses on `UPDATE`/`DELETE`) dramatically faster, **but**:
  1. Every `INSERT`, `UPDATE`, or `DELETE` must also update *every* index on that table—slowing down writes.
  2. Indexes consume extra disk space and precious `shared_buffers` RAM.
  *Rule of thumb:* Index what you query frequently; don't blindly index every column.

---

### 3.2 B-tree Indexes (Default & Workhorse)

When you run `CREATE INDEX idx_users_email ON users (email);`, PostgreSQL creates a **B-tree** (Balanced Tree) index by default.

**Analogy:** Like a multi-level phonebook or library card catalog. The root page points to branch pages (`A–F`, `G–M`, `N–Z`), which point to leaf pages containing sorted keys and their heap `ctid` pointers. Even with **100 million rows**, a B-tree is typically only **3–4 levels deep**—so finding a key takes just 3–4 page lookups!

**What B-tree indexes accelerate:**
- Equality: `WHERE id = 42`
- Range queries: `WHERE age > 18`, `WHERE created_at BETWEEN '2026-01-01' AND '2026-01-31'`
- Prefix `LIKE` (with `C`/`POSIX` locale, or `text_pattern_ops`—under non-`C` locales like `en_US.UTF-8`, standard B-trees sort using linguistic rules rather than byte-by-byte, so `CREATE INDEX ... (email text_pattern_ops)` is required for prefix `LIKE` to use the index): `WHERE email LIKE 'alice%'` *(Note: `LIKE '%alice'` with a leading `%` **cannot** use a normal B-tree!)*
- Sorting without a separate sort step: `ORDER BY created_at DESC LIMIT 20`
- `IS NULL` / `IS NOT NULL` (unlike some older databases, PostgreSQL B-trees **do** index `NULL`s!).

**The Leftmost Prefix Rule:**
A composite B-tree index on `(a, b, c)` is sorted **first by `a`**, then by `b` within ties of `a`, then by `c` within ties of `(a, b)`—just like a phonebook sorted by `(last_name, first_name)`.
- Looking up `last_name = 'Smith'` → **Uses index.**
- Looking up `last_name = 'Smith' AND first_name = 'Alice'` → **Uses index.**
- Looking up `first_name = 'Alice'` *alone* → **Cannot** jump straight to `'Alice'` because `'Alice'` is scattered under every last name!

```mermaid
flowchart TD
    R["Root Page: (A-M) | (N-Z)"] --> B1["Branch: (A-F) | (G-M)"]
    R --> B2["Branch: (N-S) | (T-Z)"]
    B1 --> L1["Leaf: ('alice@...', ctid 0,3) | ('bob@...', ctid 4,1)"]
    B1 --> L2["Leaf: ('dan@...', ctid 2,7) | ('eva@...', ctid 9,2)"]
    L1 -->|"Direct jump"| H["Heap 8 KB Page 0, Item 3"]
```

---

### 3.3 Hash Indexes

**Analogy:** A coat-check ticket. You hand over ticket `#4821` and the attendant goes straight to hook `#4821` in **O(1)** time—no alphabetical searching. However, if you ask *"give me all tickets between #4800 and #4900"*, the coat check can't help you.

```sql
CREATE INDEX idx_sessions_token_hash ON sessions USING HASH (token);
```

- **Strengths:** Fast **exact equality (`=`)** lookups; often smaller than B-tree for very long random strings (like SHA-256 hashes or URLs). Since PostgreSQL 10, Hash indexes are **WAL-logged and crash-safe**.
- **Limitations:** Supports **only `=`**. No `<`, `>`, `BETWEEN`, `ORDER BY`, `UNIQUE` constraints, or multi-column composite indexes. In practice, B-tree is still preferred 95% of the time unless you have huge equality-only keys.

---

### 3.4 GIN, GiST, and BRIN Indexes (Awareness)

PostgreSQL's superpower is supporting specialized index types beyond B-tree:

| Index Type | Analogy | Best For | Example |
| :--- | :--- | :--- | :--- |
| **GIN** (Generalized Inverted Index) | Word index at the back of a book pointing to *every* page a word appears on | **Multi-value columns:** `JSONB`, `TEXT[]` arrays, full-text search (`tsvector`), trigram `LIKE '%term%'` (`pg_trgm`) | `CREATE INDEX idx_docs_tags ON docs USING GIN (tags);` |
| **GiST** (Generalized Search Tree) | Overlapping bounding boxes on a map | **Spatial & range types:** PostGIS geometry, `daterange` / `tstzrange`, `EXCLUDE` constraints (preventing double-booked hotel rooms) | `CREATE INDEX idx_places_loc ON places USING GIST (location);` |
| **BRIN** (Block Range Index) | Chapter tabs in a diary ("Jan 1–Jan 15 is on pages 1–128") | **Huge append-only logs & timestamps** where physical row order matches time order (`created_at`). **~1,000x smaller** than a B-tree! | `CREATE INDEX idx_events_ts ON events USING BRIN (created_at);` |

*(BRIN stores only the `min` and `max` value for each 128-page block. It's slightly slower per lookup than B-tree, but takes kilobytes instead of tens of gigabytes on a multi-billion-row `events` table!)*

---

### 3.5 Composite Indexes & The Column Order Rule

A **composite index** covers two or more columns: `CREATE INDEX idx_orders_status_created ON orders (status, created_at);`.

**The Golden Rule: Equality First, Range Second!**
Suppose your FastAPI endpoint runs:
```sql
SELECT id, total_cents
FROM orders
WHERE status = 'pending'
  AND created_at >= '2026-12-01';
```
- **Good:** `INDEX (status, created_at)`
  Postgres jumps straight to `status = 'pending'`, and within that contiguous slice, `created_at` is already sorted! It scans only the matching pending orders.
- **Bad:** `INDEX (created_at, status)`
  Because `created_at >= '2026-12-01'` is a **range**, Postgres has to scan *every* order since Dec 1 across *all* statuses (`'paid'`, `'cancelled'`, `'pending'`) and filter out non-pending ones!

---

### 3.6 Partial Indexes

**Analogy:** Instead of indexing every book in a library, you make a tiny pocket index of **only the books currently checked out** (maybe 2% of the library).

```sql
-- Only index active (non-deleted) users
CREATE INDEX idx_users_active_email
ON users (email)
WHERE deleted_at IS NULL;

-- Only index pending jobs in a 50-million-row job queue
CREATE INDEX idx_jobs_pending
ON jobs (created_at)
WHERE status = 'pending';
```

**Why partial indexes are huge in production:**
- **Tiny footprint:** If 99% of jobs are `'completed'`, indexing only `WHERE status = 'pending'` keeps the index in RAM and shrinks it by 99%!
- **Faster writes:** Updating a `'completed'` job doesn't touch the partial index at all.
- **Gotcha:** Your query's `WHERE` clause **must** include the partial index's condition (e.g. `WHERE deleted_at IS NULL AND email = ...`), otherwise the planner cannot prove it's safe to use the partial index.

---

### 3.7 Index-Only Scans, Visibility Map, and `INCLUDE`

Normally, an **Index Scan** does two steps:
1. Search the B-tree to find matching `ctid`s.
2. Jump to the **Heap (8 KB table page)** to fetch the rest of the columns *and* check `xmin`/`xmax` MVCC visibility.

If **all** columns your query needs are already inside the index, PostgreSQL can skip step 2—an **Index-Only Scan**!

**Two requirements for an Index-Only Scan:**
1. **Covering Columns (`INCLUDE`):**
   If you query `SELECT total_cents FROM orders WHERE user_id = 7`, add `total_cents` as a payload column without making it part of the B-tree sort key:
   ```sql
   CREATE INDEX idx_orders_user_covering
   ON orders (user_id) INCLUDE (total_cents);
   ```
2. **The Visibility Map (VM):**
   Remember from Chapter 6 that `xmin`/`xmax` live on the **heap page**, not in the index! So how does Postgres know a row isn't deleted or uncommitted without visiting the heap? It checks the **Visibility Map** (maintained by `VACUUM`). If the VM bit says *"all tuples on page 42 are visible to everyone"*, Postgres skips the heap fetch (`Heap Fetches: 0`). If `autovacuum` is behind, Postgres still has to visit the heap!

---

### 3.8 Sequential Scans (When Postgres Rightly Ignores Your Index)

Beginners often panic when they see `Seq Scan` in `EXPLAIN` and assume their index is broken. Actually, PostgreSQL is often **being smart**:

1. **Small tables:** If a table has 100 rows fitting on 2 heap pages, reading 2 pages sequentially is faster than reading an index page *plus* 2 heap pages.
2. **Low selectivity (matching > ~10–15% of the table):** If `WHERE is_active = true` matches 80% of a 1-million-row table, jumping back and forth between the index and heap (random I/O) is much slower than reading the table straight through (sequential I/O).

---

### 3.9 The Query Planner, Optimizer, and Statistics (`ANALYZE`, `pg_stats`)

SQL is **declarative**—you describe *what* rows you want, not *how* to fetch them.

When you send a query, PostgreSQL's **Cost-Based Query Planner**:
1. Checks **table statistics** collected by `ANALYZE` (and `autovacuum`'s auto-analyze), viewable in **`pg_stats`**:
   - Total rows and pages (`reltuples`, `relpages`).
   - `most_common_vals` and `most_common_freqs` (e.g., 95% of orders are `'completed'`, 1% are `'pending'`).
   - `histogram_bounds` (for range estimates) and `correlation` (how physically sorted a column is on disk).
2. Generates candidate execution plans (Seq Scan, Index Scan, Bitmap Index Scan, Nested Loop vs. Hash Join vs. Merge Join).
3. Estimates each plan's **cost** (arbitrary units where `seq_page_cost = 1.0` and `random_page_cost = 4.0` by default—often tuned to `1.1` on fast NVMe SSDs) and picks the **cheapest** plan.

*If you bulk-load 1 million rows, run `ANALYZE my_table;` immediately so the planner isn't flying blind with stale stats!*

---

### 3.10 `EXPLAIN`, `EXPLAIN ANALYZE`, and `EXPLAIN (ANALYZE, BUFFERS)`

- **`EXPLAIN <query>`:** Shows the **estimated** plan and cost *without* running the query.
- **`EXPLAIN ANALYZE <query>`:** **Actually executes** the query and prints real timings, actual row counts, and loop counts alongside estimates.
  *(Warning: If you `EXPLAIN ANALYZE` an `INSERT`, `UPDATE`, or `DELETE`, it really modifies data! Wrap it in `BEGIN; EXPLAIN ANALYZE ...; ROLLBACK;`.)*

> **Deep Dive (Optional / Skim for Now):**
> **Reading `EXPLAIN (ANALYZE, BUFFERS)`:**
> Always add `BUFFERS` in performance debugging:
> ```sql
> EXPLAIN (ANALYZE, BUFFERS)
> SELECT id, total_cents FROM orders WHERE status = 'pending' AND created_at >= '2026-12-01';
> ```
> Look for these four signals:
> 1. **`cost=0.43..125.10`:** Startup cost (before first row) `..` total cost (all rows).
> 2. **Estimated `rows=10` vs. `actual rows=45000`:** A huge mismatch means **stale statistics**—run `ANALYZE`!
> 3. **`Buffers: shared hit=120 read=45`:** `hit` = 8 KB pages found in `shared_buffers` RAM (fast). `read` = pages fetched from OS cache or disk (slow!). Lower total pages touched = faster query.
> 4. **`Bitmap Index Scan` + `Bitmap Heap Scan`:** When a query matches a medium number of rows (say 1–10%), Postgres builds an in-memory bitmap of matching pages first, then reads those heap pages in **physical page order** to avoid random I/O bouncing.

---

### 3.11 Query Performance & `pg_stat_statements`

In production, you don't guess which query is slow—you ask PostgreSQL:
- Enable the **`pg_stat_statements`** extension (`CREATE EXTENSION IF NOT EXISTS pg_stat_statements;`). It tracks execution count, total time, mean time, and rows for every normalized query across your app.
- **Zero-downtime indexing:** Normal `CREATE INDEX` blocks all writes (`INSERT`/`UPDATE`/`DELETE`) while building! In production, always use:
  ```sql
  CREATE INDEX CONCURRENTLY idx_orders_user_id ON orders (user_id);
  ```
  It takes a bit longer, but **does not block reads or writes**.
- **Don't wrap indexed columns in functions:** `WHERE LOWER(email) = 'a@b.com'` **cannot** use a normal index on `email`. Either create an **expression index** `CREATE INDEX ON users (LOWER(email))` or use `citext` (PostgreSQL's built-in case-insensitive text extension: `CREATE EXTENSION IF NOT EXISTS citext;`).

---

## 4. How It Works Under the Hood

1. **Query Lifecycle:** SQL string → **Parser** (syntax tree) → **Rewriter** (views/rules) → **Planner/Optimizer** (reads `pg_statistic` / `pg_stats`, evaluates scan & join strategies, picks lowest cost) → **Executor** (pulls rows from `shared_buffers` / disk via the chosen plan nodes).
2. **Index Maintenance on Write:** When a row is `UPDATE`d and an indexed column changes, PostgreSQL writes a new heap tuple *and* inserts a new entry into every affected index. (If **no** indexed column changes and there is free space on the same 8 KB page, PostgreSQL can do a **HOT update**—Heap-Only Tuple—skipping index updates entirely!).

---

## 5. Step-by-Step Code Examples

### 5.1 Production Indexing & `EXPLAIN (ANALYZE, BUFFERS)` (`psql` / SQL)

```sql
-- 1. Composite index: Equality (status) first, Range (created_at) second
CREATE INDEX CONCURRENTLY idx_orders_status_created
ON orders (status, created_at);

-- 2. Partial + Covering (INCLUDE) index for active users
CREATE INDEX CONCURRENTLY idx_users_active_email_inc
ON users (email) INCLUDE (full_name)
WHERE deleted_at IS NULL;

-- 3. Refresh planner statistics and inspect them
ANALYZE orders;

SELECT attname, n_distinct, most_common_vals, most_common_freqs
FROM pg_stats
WHERE tablename = 'orders' AND attname = 'status';

-- 4. Inspect real execution plan + RAM/disk buffer touches
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, total_cents
FROM orders
WHERE status = 'pending'
  AND created_at >= NOW() - INTERVAL '7 days';

-- 5. Find the slowest queries in production via pg_stat_statements
SELECT
    calls,
    round(total_exec_time::numeric, 2) AS total_ms,
    round(mean_exec_time::numeric, 2) AS avg_ms,
    left(query, 80) AS query_preview
FROM pg_stat_statements
ORDER BY total_exec_time DESC
LIMIT 10;
```

### 5.2 Demonstrating Index Lookup vs. Seq Scan & Leftmost Prefix in Python (`sqlite3`)

You can verify B-tree behavior and the leftmost prefix rule right in Python's built-in `sqlite3` using `EXPLAIN QUERY PLAN`:

```python
import sqlite3

conn = sqlite3.connect(":memory:")
cur = conn.cursor()

cur.execute("""
CREATE TABLE orders (
    id INTEGER PRIMARY KEY,
    status TEXT NOT NULL,
    created_at TEXT NOT NULL,
    total_cents INTEGER NOT NULL
)
""")

rows = [
    (i, "pending" if i % 10 == 0 else "paid", f"2026-12-{(i % 28) + 1:02d}", i * 100)
    for i in range(1, 1001)
]
cur.executemany("INSERT INTO orders VALUES (?, ?, ?, ?)", rows)

# Composite index: equality (status) first, range (created_at) second
cur.execute("CREATE INDEX idx_orders_status_created ON orders (status, created_at)")


def show_plan(label: str, sql: str, params: tuple[str, ...]) -> None:
    plan = cur.execute(f"EXPLAIN QUERY PLAN {sql}", params).fetchall()
    print(f"{label}: {plan[0][-1]}")


# 1. Uses composite index (leftmost prefix: status + created_at)
show_plan(
    "Equality + Range",
    "SELECT id FROM orders WHERE status = ? AND created_at >= ?",
    ("pending", "2026-12-15"),
)

# 2. Breaks leftmost prefix (skips 'status', queries only 'created_at') -> Full SCAN!
show_plan(
    "Missing Leftmost Column",
    "SELECT id FROM orders WHERE created_at >= ?",
    ("2026-12-15",),
)

conn.close()
```

---

## 6. Common Beginner Mistakes

1. **Putting the range column first in a composite index:**
   `INDEX (created_at, status)` forces Postgres to scan all statuses in the date range. Always put **equality columns first, range columns second**.
2. **Wrapping indexed columns in functions:**
   `WHERE DATE(created_at) = '2026-12-01'` or `WHERE LOWER(email) = ...` disables a standard B-tree index. Rewrite as a range (`created_at >= '2026-12-01' AND created_at < '2026-12-02'`) or add an expression index.
3. **Running `CREATE INDEX` (without `CONCURRENTLY`) on a live production table:**
   Blocks all `INSERT`/`UPDATE`/`DELETE`s until the build finishes—causing an outage on busy tables. Always use `CREATE INDEX CONCURRENTLY`.
4. **Creating 15 indexes "just in case":**
   Every extra index slows down writes, bloats disk, and prevents HOT updates. Drop unused indexes (`pg_stat_user_indexes` where `idx_scan = 0`).

---

## 7. Real-World Usage

- **SaaS Soft Deletes:** Nearly every multi-tenant table with `deleted_at` uses **partial indexes** (`WHERE deleted_at IS NULL`) so deleted records never pollute hot indexes.
- **High-Throughput Event Logs:** Tables with billions of immutable rows use **BRIN** on `created_at` instead of a 50 GB B-tree.
- **FastAPI Pagination & Dashboards:** Covering indexes with `INCLUDE` turn slow `SELECT` queries into `0`-heap-fetch **Index-Only Scans** once `autovacuum` keeps the Visibility Map fresh.

---

## 8. Quick Cheat Sheet

| Concept | Purpose / Rule | Key Fact |
| :--- | :--- | :--- |
| **B-tree** | Default index (`=`, `<`, `>`, `ORDER BY`, `LIKE 'a%'`) | Follows **leftmost prefix rule** |
| **Hash** | Exact `=` only | No ranges, no sorting, no composite |
| **GIN / GiST / BRIN** | Multi-value (`JSONB`/arrays) / Spatial & ranges / Append-only logs | BRIN is ~1,000x smaller for ordered timestamps |
| **Composite Index** | Multi-column B-tree `(eq_col, range_col)` | **Equality first, range second** |
| **Partial Index** | `CREATE INDEX ... WHERE cond` | Smaller, faster writes; query must match `WHERE` |
| **Index-Only Scan** | Skip heap lookup completely | Needs `INCLUDE` (or all cols in key) + fresh Visibility Map |
| **`EXPLAIN (ANALYZE, BUFFERS)`** | Actual execution plan + RAM/disk page counts | Wrap writes in `BEGIN ... ROLLBACK` |
| **`pg_stats` / `ANALYZE`** | Planner data distribution stats | Stale stats cause bad plans |
| **`pg_stat_statements`** | Production slow-query tracker | Ranks queries by `total_exec_time` / `mean_exec_time` |

---

## 9. Practice Exercises

1. **Fix the Composite Index:** Your API runs `SELECT id FROM invoices WHERE org_id = $1 AND issued_at >= $2 ORDER BY issued_at DESC LIMIT 20;`. Should the index be `(issued_at, org_id)` or `(org_id, issued_at)`? Why?
2. **Design a Partial Covering Index:** Write the `CREATE INDEX CONCURRENTLY` statement for a `notifications` table so `SELECT id, title FROM notifications WHERE user_id = $1 AND read_at IS NULL;` can use an **Index-Only Scan** while ignoring already-read notifications.
3. **Debug a Bad Plan:** `EXPLAIN ANALYZE` shows `Seq Scan` with `rows=5` estimated vs. `actual rows=250000`. What command should you run first, and which system view lets you inspect the column's distribution?

---

## 10. Mastery Checkpoint

Before moving on to Chapter 8, make sure you can answer **yes** to every item:

- [ ] Can I explain why indexes speed up reads but slow down writes?
- [ ] Do I know what **B-tree** indexes support and how the **leftmost prefix rule** works?
- [ ] Can I distinguish **Hash**, **GIN**, **GiST**, and **BRIN** indexes and when to use each?
- [ ] Do I apply the composite index rule (**equality first, range second**)?
- [ ] Can I write a **partial index** and a covering **`INCLUDE`** index for an **Index-Only Scan** (and explain why the **Visibility Map** matters)?
- [ ] Do I know when PostgreSQL rightly chooses a **Seq Scan**?
- [ ] Can I run and read **`EXPLAIN (ANALYZE, BUFFERS)`**, refresh **`ANALYZE` / `pg_stats`**, and check **`pg_stat_statements`**?

---

> **Next:** [Chapter 8: Transactions and Concurrency →](./ch08-transactions-and-concurrency.md)
