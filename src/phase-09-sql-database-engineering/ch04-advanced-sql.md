# Chapter 4: Advanced SQL

> **Navigation:** [← Chapter 3: Joins](./ch03-joins.md) | [Phase 9 Home](./README.md) | [Chapter 5: Database Design →](./ch05-database-design.md)

---

## 1. Introduction

Basic SQL (`SELECT`, `WHERE`, `JOIN`, `GROUP BY`) lets you fetch and summarize rows. Real backend applications—dashboards, leaderboards, org charts, pagination, JSON APIs, and idempotent writes—need much more expressive tools.

Instead of pulling 50,000 rows into Python and looping over them in memory, **Advanced SQL** lets PostgreSQL do the heavy lifting right where the data lives:
- **Subqueries & CTEs (`WITH`)** break complex questions into readable, step-by-step building blocks.
- **Recursive CTEs (`WITH RECURSIVE`)** walk trees and graphs (org charts, nested categories, comment threads) in a single query.
- **Window Functions (`OVER`, `PARTITION BY`, `ROW_NUMBER`, `LAG`, `LEAD`)** compute rankings, running totals, and row-to-row comparisons *without* collapsing your rows like `GROUP BY` does.
- **`CASE`** brings conditional `if/elif/else` logic directly into `SELECT`, `ORDER BY`, and aggregates.
- **Views & Materialized Views** save reusable queries—either as live virtual windows or precomputed snapshots refreshed in the background.
- **`JSONB`** lets PostgreSQL store and index flexible JSON documents alongside strict relational columns.
- **Production SQL Patterns** (upserts with `ON CONFLICT`, keyset pagination, and top-N per group) solve everyday FastAPI backend problems cleanly and safely.

---

## 2. Prerequisites

Before starting this chapter, you should be comfortable with:
- Basic `SELECT`, `WHERE`, `ORDER BY`, `LIMIT`, `GROUP BY`, and `HAVING` ([Chapter 2](./ch02-sql-fundamentals.md)).
- `INNER JOIN`, `LEFT JOIN`, and self-joins ([Chapter 3](./ch03-joins.md)).
- How `NULL` behaves in SQL (`IS NULL`, three-valued logic: `TRUE`, `FALSE`, `UNKNOWN`).

---

## 3. Simple Point-by-Point Explanations

### 3.1 Subqueries (Scalar, `IN`, `EXISTS` vs. `IN` with `NULL`s, Correlated)

**Analogy:** A subquery is a **question inside a question**—like asking *"Give me all employees who earn more than (the average salary of the whole company)"*. You answer the inner question first, then use its answer for the outer question.

1. **Scalar Subquery:** Returns **exactly one row and one column** (a single value). You can use it in `SELECT` or `WHERE`. If it returns more than one row, PostgreSQL raises an error.
   ```sql
   SELECT name, salary
   FROM employees
   WHERE salary > (SELECT AVG(salary) FROM employees);
   ```

2. **`IN` Subquery:** Checks whether a value matches **any value in a list** returned by the inner query.
   ```sql
   SELECT name
   FROM users
   WHERE id IN (SELECT user_id FROM orders WHERE total_cents > 10000);
   ```

3. **`EXISTS` vs. `IN` (and the `NULL` Trap!):**
   - `EXISTS (SELECT 1 FROM ...)` returns `TRUE` as soon as the inner query finds **at least one matching row**, and stops scanning immediately (short-circuiting).
   - **The `NOT IN` + `NULL` Trap:** If the inner query of `NOT IN (...)` returns even **one `NULL`**, the entire `NOT IN` expression evaluates to `UNKNOWN` (effectively `FALSE`), and you get **zero rows back**!
   - Why? `x NOT IN (1, NULL)` means `x != 1 AND x != NULL`. Since `x != NULL` is `UNKNOWN`, the whole `AND` is `UNKNOWN`.
   - **`NOT EXISTS` has no `NULL` trap** because it only checks whether a row exists, not whether values are unequal to `NULL`. Prefer `NOT EXISTS` over `NOT IN` when `NULL`s are possible.

4. **Correlated Subquery:** An inner query that **references a column from the outer query**, so conceptually it runs once per outer row:
   ```sql
   SELECT e.name, e.department_id, e.salary
   FROM employees e
   WHERE e.salary > (
       SELECT AVG(e2.salary)
       FROM employees e2
       WHERE e2.department_id = e.department_id
   );
   ```

---

### 3.2 CTEs (`WITH`)

**Analogy:** A **Common Table Expression (CTE)** is like a **scratchpad sticky note** you write above your main query. Instead of nesting three ugly subqueries inside each other, you name each intermediate step at the top (`WITH step_one AS (...), step_two AS (...)`) and read the query top-to-bottom like Python code.

```sql
WITH high_value_orders AS (
    SELECT user_id, SUM(total_cents) AS total_spent
    FROM orders
    WHERE status = 'paid'
    GROUP BY user_id
    HAVING SUM(total_cents) >= 50000
)
SELECT u.email, h.total_spent
FROM users u
JOIN high_value_orders h ON h.user_id = u.id
ORDER BY h.total_spent DESC;
```

- **Readability:** Makes multi-step analytics queries self-documenting.
- **PostgreSQL 12+ behavior:** By default, PostgreSQL can inline a non-recursive CTE into the main query for optimization (unless you explicitly write `AS MATERIALIZED`).

---

### 3.3 Recursive CTEs (`WITH RECURSIVE` + Cycle & Depth Guards)

**Analogy:** Imagine tracing a family tree or a company org chart. You start with the CEO (**base case / anchor**), then repeatedly ask *"Who reports directly to the people I just found?"* (**recursive step**) until nobody new is found.

```sql
WITH RECURSIVE org_tree AS (
    -- 1. Anchor member: top-level manager (no manager_id)
    SELECT id, name, manager_id, 1 AS depth, ARRAY[id] AS path
    FROM employees
    WHERE manager_id IS NULL

    UNION ALL

    -- 2. Recursive member: direct reports of previous level
    SELECT e.id, e.name, e.manager_id, ot.depth + 1, ot.path || e.id
    FROM employees e
    JOIN org_tree ot ON e.manager_id = ot.id
    WHERE ot.depth < 10                  -- Depth guard
      AND NOT (e.id = ANY(ot.path))      -- Cycle guard
)
SELECT id, name, depth, path
FROM org_tree
ORDER BY path;
```

> **Deep Dive (Optional / Skim for Now):**
> **Why Cycle & Depth Guards Matter:** If bad data ever creates a loop (Alice manages Bob, and Bob manages Alice), a `WITH RECURSIVE` query using `UNION ALL` will loop forever until it hits statement timeout or exhausts memory/temp disk!
> - **Depth guard (`WHERE ot.depth < 10`):** Caps how many levels deep the tree can walk.
> - **Cycle guard (`NOT (e.id = ANY(ot.path))`):** Tracks visited node IDs in an array (or PostgreSQL 14+ `CYCLE id SET is_cycle USING path` syntax) and stops if a node was already visited.
> - **Postgres array helpers:** `ARRAY[id]` creates a 1-element array, `||` concatenates `e.id` onto `ot.path`, and `e.id = ANY(ot.path)` checks if `e.id` is already in `ot.path`.

---

### 3.4 Window Functions (`OVER`, `PARTITION BY`, `ORDER BY`, Ranking, `LAG`/`LEAD`, Running Totals)

**Analogy:** Think of `GROUP BY` as **melting rows down into one summary row per group** (you lose individual rows). A **Window Function** is like **handing every student a ranked scoreboard**: each student keeps their own row, *and* they can see their rank in their class, the class average, or the score of the person right ahead of them.

```mermaid
flowchart LR
    T["Input Rows (dept, name, salary)"] --> GB["GROUP BY dept"]
    T --> WF["Window: OVER (PARTITION BY dept ORDER BY salary DESC)"]
    GB --> GOut["1 Row per dept (individual names & salaries collapsed)"]
    WF --> WOut["All Rows preserved + rank / running_total column added"]
```

Key clauses inside `OVER (...)`:
- `PARTITION BY col`: Splits rows into independent groups ("windows") without collapsing them. Omit it to treat the whole result set as one window.
- `ORDER BY col`: Defines the ordering *within* each partition (required for ranking, `LAG`/`LEAD`, and running totals).

Common window functions:
1. **Ranking functions:**
   - `ROW_NUMBER()`: Unique sequential number (`1, 2, 3, 4`), even on ties.
   - `RANK()`: Same rank for ties, leaves gaps (`1, 2, 2, 4`).
   - `DENSE_RANK()`: Same rank for ties, **no gaps** (`1, 2, 2, 3`).
2. **Offset functions:**
   - `LAG(col, 1)`: Value from the **previous** row in the partition.
   - `LEAD(col, 1)`: Value from the **next** row in the partition.
3. **Running totals / window aggregates:**
   - `SUM(amount) OVER (PARTITION BY account_id ORDER BY created_at)`: Cumulative sum up to the current row.

> **Important SQL Order of Execution:** `WHERE` runs **before** window functions, so you cannot write `WHERE ROW_NUMBER() OVER (...) = 1`. Wrap the window function in a CTE first, then filter in the outer `WHERE`!

---

### 3.5 `CASE` (`CASE WHEN ... THEN ... ELSE ... END`)

**Analogy:** `CASE` is SQL's `if / elif / else` expression. It evaluates conditions top-to-bottom and returns the first matching `THEN` value (or `ELSE`, or `NULL` if `ELSE` is omitted).

```sql
SELECT
    id,
    total_cents,
    CASE
        WHEN total_cents >= 10000 THEN 'vip'
        WHEN total_cents >= 2500  THEN 'standard'
        ELSE 'small'
    END AS order_tier
FROM orders;
```

You can also put `CASE` inside `SUM(...)` or `COUNT(...)` for **conditional aggregation** (pivoting counts in one pass):
```sql
SELECT
    COUNT(*) FILTER (WHERE status = 'paid') AS paid_count,
    SUM(CASE WHEN status = 'refunded' THEN 1 ELSE 0 END) AS refunded_count
FROM orders;
```
*(In PostgreSQL, `COUNT(*) FILTER (WHERE ...)` is even cleaner for counts, while `CASE` works across all SQL databases and inside `SUM`, `ORDER BY`, and `SELECT`.)*

---

### 3.6 Views (`CREATE VIEW`)

**Analogy:** A **View** is a **saved `SELECT` query with a name**—like a bookmark or a glass window looking into the underlying tables. It stores **zero data** of its own. Every time you `SELECT * FROM active_users`, PostgreSQL runs the underlying query fresh.

```sql
CREATE OR REPLACE VIEW active_users AS
SELECT id, email, created_at
FROM users
WHERE deleted_at IS NULL;
```

- **Pros:** Simplifies repeated joins/filters, hides sensitive columns (e.g., `password_hash`), always 100% up-to-date.
- **Cons:** If the underlying query is slow, querying the view is still slow.

---

### 3.7 Materialized Views (`REFRESH MATERIALIZED VIEW CONCURRENTLY`)

**Analogy:** A **Materialized View** is a **printed photograph** of a query's results. Unlike a regular View, PostgreSQL actually **saves the resulting rows to disk**, so reading from it is blazingly fast—at the cost of being slightly stale until you refresh it.

```sql
CREATE MATERIALIZED VIEW daily_revenue_mv AS
SELECT DATE(created_at) AS day, SUM(total_cents) AS revenue_cents
FROM orders
WHERE status = 'paid'
GROUP BY DATE(created_at);

-- Required before you can refresh CONCURRENTLY:
CREATE UNIQUE INDEX idx_daily_revenue_mv_day ON daily_revenue_mv (day);

-- Refresh without blocking readers:
REFRESH MATERIALIZED VIEW CONCURRENTLY daily_revenue_mv;
```

- Without `CONCURRENTLY`, `REFRESH MATERIALIZED VIEW` takes an `ACCESS EXCLUSIVE` lock and blocks all `SELECT`s while rebuilding.
- With `CONCURRENTLY` (requires a `UNIQUE` index on the materialized view), readers keep querying the old snapshot while PostgreSQL computes the diff in the background.

---

### 3.8 `JSONB` Querying in PostgreSQL (`->`, `->>`, `@>`, `?`, GIN Indexes)

**Analogy:** Think of `JSONB` as a **pre-parsed, binary-indexed JSON locker** inside a PostgreSQL column. Unlike `JSON` (which stores raw text and re-parses it on every query), `JSONB` parses once on write, strips whitespace/duplicate keys, and supports **GIN indexes** (covered in depth in Chapter 7) for fast lookups.

Essential `JSONB` operators (assume `metadata` is `{"plan": "pro", "tags": ["fastapi", "sql"], "limits": {"seats": 5}}`):
- `->`: Extracts a JSON object/array/value **as `JSONB`** (`metadata -> 'limits'` → `{"seats": 5}`).
- `->>`: Extracts a JSON field **as `TEXT`** (`metadata ->> 'plan'` → `'pro'`). Chain them: `metadata -> 'limits' ->> 'seats'`.
- `@>`: **Containment** ("does the left JSONB contain the right JSONB?"): `metadata @> '{"plan": "pro"}'`. **Uses a GIN index!**
- `?`: **Key exists**: `metadata ? 'plan'` (returns `TRUE` if top-level key `'plan'` exists).

```sql
CREATE INDEX idx_orgs_metadata_gin ON organizations USING GIN (metadata);

SELECT id, name
FROM organizations
WHERE metadata @> '{"plan": "pro"}'
  AND metadata -> 'tags' ? 'fastapi';
```

---

### 3.9 Common SQL Patterns

1. **Upsert (`INSERT ... ON CONFLICT DO UPDATE`):**
   Atomically insert a row, or update it if a unique constraint (`id`, `email`, etc.) already exists—no race-condition-prone `SELECT` then `INSERT`/`UPDATE` in Python!
   ```sql
   INSERT INTO daily_metrics (metric_date, page_views)
   VALUES ('2026-12-11', 1)
   ON CONFLICT (metric_date)
   DO UPDATE SET page_views = daily_metrics.page_views + EXCLUDED.page_views;
   ```
   *(Here, `EXCLUDED` refers to the row you tried to insert.)*

2. **Keyset Pagination vs. `OFFSET` Pagination:**
   - **`OFFSET` (`LIMIT 20 OFFSET 10000`):** PostgreSQL still has to scan and discard the first 10,000 rows! Page 500 is slow, and if a new row is inserted while the user scrolls, rows shift and duplicate.
   - **Keyset (Cursor) Pagination:** Remember the last seen `(created_at, id)` and ask for rows strictly after it:
     ```sql
     SELECT id, title, created_at
     FROM posts
     WHERE (created_at, id) < ('2026-12-11 09:00:00+00', 420)
     ORDER BY created_at DESC, id DESC
     LIMIT 20;
     ```
     With an index on `(created_at DESC, id DESC)`, page 500 is just as fast as page 1! *(Here, `(created_at, id) < ('...', 420)` is a lexicographical tuple comparison, meaning `created_at < '...' OR (created_at = '...' AND id < 420)`.)*

3. **Top-N Per Group (`ROW_NUMBER()`):**
   "Give me the 3 most recent orders *for each user*":
   ```sql
   WITH ranked_orders AS (
       SELECT
           id, user_id, total_cents, created_at,
           ROW_NUMBER() OVER (
               PARTITION BY user_id
               ORDER BY created_at DESC, id DESC
           ) AS rn
       FROM orders
   )
   SELECT id, user_id, total_cents, created_at
   FROM ranked_orders
   WHERE rn <= 3;
   ```

---

## 4. How It Works Under the Hood

- **Subqueries & CTEs:** PostgreSQL's planner builds a query tree. Simple `EXISTS` subqueries are often converted into **semi-joins** (stopping at the first match), while `NOT EXISTS` becomes an **anti-join**. Non-recursive CTEs are inlined unless `MATERIALIZED` is specified.
- **Recursive CTEs:** PostgreSQL allocates a **working table** and an **intermediate table** in memory/temp space. Iteration 0 runs the anchor query into the working table; each subsequent iteration joins against the working table, appends new rows to the output and intermediate table, swaps them, and stops when the working table is empty.
- **Window Functions:** Executed *after* `FROM`, `WHERE`, `GROUP BY`, and `HAVING`, and *before* `SELECT` aliases, `DISTINCT`, and final `ORDER BY`/`LIMIT`. PostgreSQL sorts (or uses an existing index) by `(partition_key, order_key)` and streams through each partition once.
- **`JSONB` + GIN Indexes:** A **GIN (Generalized Inverted Index)** (covered in depth in Chapter 7) decomposes a `JSONB` document into `(key, value)` pairs and maps each pair to a sorted list of matching `TIDs` (physical `(page, slot)` row pointers), making `@>` containment checks `O(log N)` instead of full table scans.

---

## 5. Step-by-Step Code Examples

The Python script below uses the built-in `sqlite3` module (SQLite 3.35+ supports CTEs, Recursive CTEs, Window Functions, `CASE`, Views, and `ON CONFLICT` upserts) so you can run and verify these patterns immediately on your machine.

### 5.1 Running CTEs, Recursive Org Charts, Window Functions, Upserts, and Keyset Pagination

```python
import sqlite3

conn = sqlite3.connect(":memory:")
conn.row_factory = sqlite3.Row
cur = conn.cursor()

cur.executescript(
    """
    CREATE TABLE employees (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        department TEXT NOT NULL,
        manager_id INTEGER REFERENCES employees(id),
        salary INTEGER NOT NULL
    );

    INSERT INTO employees (id, name, department, manager_id, salary) VALUES
        (1, 'Alice', 'Exec', NULL, 220000),
        (2, 'Bob', 'Eng', 1, 170000),
        (3, 'Carol', 'Eng', 2, 150000),
        (4, 'Dave', 'Eng', 2, 150000),
        (5, 'Eve', 'Sales', 1, 140000),
        (6, 'Frank', 'Sales', 5, 110000);

    CREATE TABLE daily_metrics (
        metric_date TEXT PRIMARY KEY,
        page_views INTEGER NOT NULL
    );
    """
)

# 1. Recursive CTE: org chart with depth guard
org_rows = cur.execute(
    """
    WITH RECURSIVE org_tree AS (
        -- SQLite lacks native ARRAY types, so we omit ARRAY cycle tracking here and rely on the depth guard.
        SELECT id, name, manager_id, 1 AS depth
        FROM employees
        WHERE manager_id IS NULL
        UNION ALL
        SELECT e.id, e.name, e.manager_id, ot.depth + 1
        FROM employees e
        JOIN org_tree ot ON e.manager_id = ot.id
        WHERE ot.depth < 10
    )
    SELECT id, name, depth FROM org_tree ORDER BY depth, id;
    """
).fetchall()
print("Org tree:", [dict(r) for r in org_rows])

# 2. Window functions: ROW_NUMBER, RANK, DENSE_RANK, LAG, and Top-2 per dept
win_rows = cur.execute(
    """
    WITH ranked AS (
        SELECT
            name,
            department,
            salary,
            ROW_NUMBER() OVER (PARTITION BY department ORDER BY salary DESC, id) AS rn,
            RANK()       OVER (PARTITION BY department ORDER BY salary DESC) AS rnk,
            DENSE_RANK() OVER (PARTITION BY department ORDER BY salary DESC) AS drnk,
            LAG(salary)  OVER (PARTITION BY department ORDER BY salary DESC, id) AS prev_sal
        FROM employees
    )
    SELECT * FROM ranked WHERE rn <= 2;
    """
).fetchall()
print("Top 2 per dept:", [dict(r) for r in win_rows])

# 3. Upsert (ON CONFLICT DO UPDATE)
for views in (10, 5):
    cur.execute(
        """
        INSERT INTO daily_metrics (metric_date, page_views)
        VALUES ('2026-12-11', ?)
        ON CONFLICT (metric_date)
        DO UPDATE SET page_views = daily_metrics.page_views + excluded.page_views;
        """,
        (views,),
    )
metric = cur.execute("SELECT * FROM daily_metrics").fetchone()
print("Upserted metric:", dict(metric))

# 4. Keyset pagination (page 1, then page 2 using last (salary, id))
page1 = cur.execute(
    "SELECT id, name, salary FROM employees ORDER BY salary DESC, id DESC LIMIT 3"
).fetchall()
last = page1[-1]
page2 = cur.execute(
    """
    SELECT id, name, salary
    FROM employees
    WHERE (salary, id) < (?, ?)
    ORDER BY salary DESC, id DESC
    LIMIT 3
    """,
    (last["salary"], last["id"]),
).fetchall()
print("Page 1:", [r["name"] for r in page1])
print("Page 2:", [r["name"] for r in page2])

conn.close()
```

---

## 6. Common Beginner Mistakes

1. **Using `NOT IN` on a nullable column:**
   If `SELECT manager_id FROM employees` includes even one `NULL`, `WHERE id NOT IN (SELECT manager_id FROM employees)` returns **0 rows**. Always use `NOT EXISTS` or filter `WHERE manager_id IS NOT NULL`.
2. **Filtering a Window Function in `WHERE`:**
   Writing `SELECT ... WHERE ROW_NUMBER() OVER (...) = 1` raises a syntax/planner error (`window functions are not allowed in WHERE`). Put the window function in a CTE or subquery first.
3. **Forgetting `CONCURRENTLY` (or the required `UNIQUE` index) on Materialized Views:**
   Running `REFRESH MATERIALIZED VIEW` without `CONCURRENTLY` locks out all readers during the refresh.
4. **Querying `JSONB` with `->>` and wondering why the GIN index isn't used:**
   Default `JSONB` GIN indexes accelerate `@>`, `?`, `?|`, and `?&`. Equality on extracted text (`metadata ->> 'plan' = 'pro'`) needs either `@> '{"plan": "pro"}'` or a dedicated B-tree expression index on `((metadata ->> 'plan'))`.
5. **Omitting a tie-breaker column in Keyset Pagination:**
   `WHERE created_at < $1 ORDER BY created_at DESC` skips rows if two rows share the exact same `created_at` timestamp. Always use a unique tie-breaker: `(created_at, id) < ($1, $2)`.

---

## 7. Real-World Usage

- **SaaS Analytics Dashboards:** Materialized views refreshed every 5 minutes via a background worker (`REFRESH MATERIALIZED VIEW CONCURRENTLY`) keep dashboard endpoints under 10 ms.
- **Idempotent Webhooks & Counters:** `INSERT ... ON CONFLICT DO UPDATE` (or `DO NOTHING`) makes webhook handlers and usage counters safe against duplicate deliveries.
- **Infinite Scroll Feeds:** FastAPI endpoints return `items` + `next_cursor` (encoded `(created_at, id)`) using keyset pagination instead of `OFFSET`.
- **Multi-Tenant Custom Fields:** `JSONB` + GIN index lets SaaS apps store per-customer `settings` or `attributes` without running `ALTER TABLE` for every customer request.

---

## 8. Quick Cheat Sheet

| Feature | Syntax / Operator | Key Takeaway |
| :--- | :--- | :--- |
| **Safe Exclusion** | `WHERE NOT EXISTS (SELECT 1 ...)` | Avoids the `NOT IN` + `NULL` empty-result trap |
| **CTE** | `WITH name AS (...) SELECT ...` | Readable step-by-step query building blocks |
| **Recursive CTE** | `WITH RECURSIVE t AS (anchor UNION ALL step)` | Always include depth & cycle guards |
| **Window Function** | `fn() OVER (PARTITION BY x ORDER BY y)` | Computes ranks/totals without collapsing rows |
| **Ranking** | `ROW_NUMBER()`, `RANK()`, `DENSE_RANK()` | `1,2,3,4` vs `1,2,2,4` vs `1,2,2,3` |
| **View vs MatView** | `CREATE [MATERIALIZED] VIEW` | Live query vs cached snapshot (`CONCURRENTLY` needs unique index) |
| **JSONB** | `->` (JSONB), `->>` (TEXT), `@>` (contains), `?` (has key) | Add `USING GIN (col)` for fast `@>` and `?` |
| **Upsert** | `INSERT ... ON CONFLICT (k) DO UPDATE SET ...` | Atomic insert-or-update using `EXCLUDED` |
| **Keyset Pagination** | `WHERE (ts, id) < ($1, $2) ORDER BY ts DESC, id DESC` | Constant-time paging, no `OFFSET` drift |

---

## 9. Practice Exercises

1. **Top-N Per Category:** Given a `products(id, category, price)` table, write a query using a CTE and `DENSE_RANK()` to return the top 3 most expensive products in each category (including ties).
2. **Month-over-Month Growth:** Given `monthly_sales(month_date, revenue)`, use `LAG(revenue) OVER (ORDER BY month_date)` to compute each month's revenue, previous month's revenue, and percentage change.
3. **Safe Recursive Category Tree:** Write a `WITH RECURSIVE` query that prints a category tree from root to leaf with an indentation path (`'Electronics > Laptops > Ultrabooks'`) and a max depth of 5.
4. **JSONB Filter:** Write a PostgreSQL `SELECT` query to find all `events` where `payload @> '{"source": "stripe"}'` and `payload -> 'tags' ? 'billing'`.

---

## 10. Mastery Checkpoint

Before moving on to Chapter 5, make sure you can answer **yes** to every item:

- [ ] Can I explain why `NOT EXISTS` is safer than `NOT IN` when `NULL`s might exist?
- [ ] Can I write a `WITH RECURSIVE` query with both a depth limit and a cycle guard?
- [ ] Do I know the difference between `GROUP BY` and `OVER (PARTITION BY ...)`?
- [ ] Can I explain `ROW_NUMBER()` vs. `RANK()` vs. `DENSE_RANK()`, and use `LAG()`/`LEAD()`?
- [ ] Do I know when to use a regular `VIEW` vs. a `MATERIALIZED VIEW` (and what `CONCURRENTLY` requires)?
- [ ] Can I query `JSONB` with `->`, `->>`, `@>`, and `?`, and index it with `GIN`?
- [ ] Can I write an `ON CONFLICT` upsert, a keyset pagination query, and a top-N per group query?

---

> **Next:** [Chapter 5: Database Design →](./ch05-database-design.md)
