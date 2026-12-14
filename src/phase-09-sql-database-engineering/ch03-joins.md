# Chapter 3: Joins

> **Navigation:** [← Chapter 2: SQL Fundamentals](./ch02-sql-fundamentals.md) | [Phase 9 Home](./README.md) | [Chapter 4: Advanced SQL →](./ch04-advanced-sql.md)

---

## 1. Introduction

In Chapter 1, you learned why relational databases split data into clean, separate tables—`users`, `orders`, `order_items`, `products`—so we don't duplicate a user's email or a product's name on every single receipt.

Splitting data keeps it clean, but your API responses need the **combined** picture: *"Show me Order #42 along with the customer's name and every product they bought."*

**`JOIN`** is how SQL stitches those separate tables back together at query time.

By the end of this chapter, you will clearly understand:
- **`INNER JOIN`**, **`LEFT JOIN`**, **`RIGHT JOIN`**, **`FULL OUTER JOIN`**, and **`CROSS JOIN`**.
- **Self joins** (joining a table to itself for hierarchies like employees → managers or categories → parent categories).
- **How databases execute joins under the hood:** **Nested Loop**, **Hash Join**, and **Merge Join**.
- **Practical relationship modeling** (`users → orders → order_items → products`) and how to avoid the #1 reporting bug in SQL: **accidental fan-out multiplication**!

---

## 2. Prerequisites

- Chapter 1: [Database Fundamentals](./ch01-database-fundamentals.md) (Primary Keys, Foreign Keys).
- Chapter 2: [SQL Fundamentals](./ch02-sql-fundamentals.md) (`SELECT`, `WHERE`, `GROUP BY`, `NULL` behavior, Logical Execution Order).

---

## 3. Simple Point-by-Point Explanations

**Everyday analogy:** Imagine two guest lists for a wedding:
- **List A (`users`)**: people who registered on your app.
- **List B (`orders`)**: receipts at the catering table, each stamped with a `user_id`.

A **JOIN** compares List A and List B side-by-side and decides which pairs to keep!

```mermaid
flowchart TD
    J["JOIN Types (Left = users, Right = orders)"]
    J --> I["INNER JOIN: Only users WITH orders"]
    J --> L["LEFT JOIN: ALL users + matching orders (or NULL)"]
    J --> R["RIGHT JOIN: ALL orders + matching users (or NULL)"]
    J --> F["FULL OUTER JOIN: ALL users + ALL orders (NULL where missing)"]
    J --> C["CROSS JOIN: Every user paired with every order (A x B)"]
```

### 3.1 `INNER JOIN` (Only Matches)

Keeps **only** the rows where the `ON` condition matches in **both** tables. Users with zero orders are excluded.

```sql
SELECT u.id, u.email, o.id AS order_id, o.total_cents
FROM users AS u
INNER JOIN orders AS o
    ON o.user_id = u.id;
```
*(Note: Writing `JOIN` by itself is shorthand for `INNER JOIN`.)*

### 3.2 `LEFT JOIN` (All Left Rows + Matches)

Keeps **every** row from the left table (`users`), even if they have **zero** matching rows in the right table (`orders`). When there is no match, the right-side columns are filled with `NULL`.

```sql
SELECT u.id, u.email, o.id AS order_id
FROM users AS u
LEFT JOIN orders AS o
    ON o.user_id = u.id;
```

**Classic `LEFT JOIN` superpower — "Find rows with NO match" (Anti-Join):**
```sql
SELECT u.id, u.email
FROM users AS u
LEFT JOIN orders AS o
    ON o.user_id = u.id
WHERE o.id IS NULL;
```
**Critical gotcha:** If you put a filter on the right table inside `WHERE` (e.g., `WHERE o.status = 'paid'`), you accidentally turn your `LEFT JOIN` back into an `INNER JOIN` because `NULL = 'paid'` is `UNKNOWN`! To filter the right table *before* padding with `NULL`, put it in the **`ON` clause**:
```sql
SELECT u.id, u.email, o.id AS paid_order_id
FROM users AS u
LEFT JOIN orders AS o
    ON o.user_id = u.id AND o.status = 'paid';
```

### 3.3 `RIGHT JOIN`

The mirror image of `LEFT JOIN`: keeps **every** row from the right table and pads missing left-table columns with `NULL`.
In practice, almost every developer rewrites `RIGHT JOIN` as a `LEFT JOIN` by swapping the table order—it is much easier to read top-to-bottom.

### 3.4 `FULL OUTER JOIN`

Keeps **every** row from **both** tables. Where a match exists, rows are paired; where either side is missing a match, the missing side's columns are `NULL`.
*(Supported in PostgreSQL and SQLite 3.39+.)*
Useful for reconciling two datasets (e.g., comparing `bank_transactions` vs. `app_payments` to spot missing entries on either side).

### 3.5 `CROSS JOIN` (Cartesian Product)

Pairs **every** row of table A with **every** row of table B (no `ON` clause). If `sizes` has 4 rows (`S, M, L, XL`) and `colors` has 3 rows (`Red, Blue, Black`), `sizes CROSS JOIN colors` produces `4 × 3 = 12` SKU combinations.
**Warning:** Never `CROSS JOIN` two large tables by accident—`100,000 × 100,000 = 10 billion rows`!

### 3.6 Self Joins

A **self join** joins a table to **itself** using two different aliases (`e` for employee, `m` for manager).

**Everyday analogy:** One company directory spreadsheet where each employee's row has a `manager_id` pointing to another row's `id` in the *same* spreadsheet.

```sql
SELECT
    e.full_name AS employee,
    m.full_name AS manager
FROM employees AS e
LEFT JOIN employees AS m
    ON e.manager_id = m.id;
```

### 3.7 Practical Relationship Modeling & Avoiding Fan-Out Multiplication

In e-commerce or SaaS, you often join a chain of tables:
`users` (1) → `orders` (N) → `order_items` (M) → `products` (1).

```mermaid
erDiagram
    USERS ||--o{ ORDERS : places
    ORDERS ||--|{ ORDER_ITEMS : contains
    PRODUCTS ||--o{ ORDER_ITEMS : "ordered in"
```

**Watch out for Fan-Out Multiplication!**
Suppose User #1 has:
- 2 rows in `orders` (`total_cents`: `5000` and `3000`, true total = `8000`)
- 5 rows in `order_items` across those orders

If you join `users → orders → order_items` and run `SUM(orders.total_cents)`, each order row gets **duplicated** once per `order_item`! Your `SUM(orders.total_cents)` will report `20000` instead of `8000`!

**How to prevent fan-out bugs:**
1. **Aggregate at the finest grain** (`SUM(oi.qty * oi.unit_price_cents)` from `order_items`), OR
2. **Pre-aggregate one side in a CTE/subquery** before joining (which we will master in Chapter 4!).

---

## 4. How It Works Under the Hood: Join Execution Strategies

When you write `A JOIN B ON A.id = B.a_id`, the database's **query planner** chooses one of three physical algorithms depending on table sizes, indexes, and memory:

```mermaid
flowchart LR
    P["Query Planner Chooses Join Strategy"]
    P --> NL["Nested Loop Join: Best for small outer + indexed inner"]
    P --> HJ["Hash Join: Best for large unsorted tables in RAM"]
    P --> MJ["Merge Join: Best when both sides are already sorted"]
```

1. **Nested Loop Join:**
   - **How it works:** For each row in the outer table, scan (or use an index to look up) matching rows in the inner table.
   - **Best when:** The outer result is small (e.g., 10 rows after `WHERE`) and the inner join column has an **index** (`O(N log M)`). Terrible without an index on large tables (`O(N × M)`).
2. **Hash Join:**
   - **How it works:** Reads the smaller table into memory, builds a **hash table** keyed by the join column, then streams the larger table once and probes the hash table in `O(1)` per row.
   - **Best when:** Joining large, unsorted tables without usable indexes for the join condition (requires enough `work_mem`—PostgreSQL's per-operation RAM budget for sorts/hashes).
   - *(Note: SQLite does not implement Hash Join; it uses Nested Loop or Automatic Transient Index / Merge-style strategies.)*
3. **Merge Join (Sort-Merge Join):**
   - **How it works:** Ensures both inputs are sorted by the join key (either already sorted via a B-tree index or sorted on the fly), then walks two pointers forward in a single linear pass (`O(N + M)`).
   - **Best when:** Both tables are large and already sorted on the join key.

> **Deep Dive (Optional / Skim for Now):** In Chapter 7 (`EXPLAIN ANALYZE`), you will see `Nested Loop`, `Hash Join`, and `Merge Join` directly in PostgreSQL's execution plans—and learn how adding a single index on a foreign key turns a slow `Seq Scan` + `Hash Join` into an instant indexed `Nested Loop`.

---

## 5. Step-by-Step Code Examples

Let's run a complete Python `sqlite3` script modeling `users → orders → order_items → products`, plus `LEFT JOIN` anti-join, `ON` vs. `WHERE` filtering, a **self join**, and **fan-out prevention**.

```python
import sqlite3

with sqlite3.connect(":memory:") as conn:
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")

    conn.executescript(
        """
        CREATE TABLE users (
            id         INTEGER PRIMARY KEY,
            full_name  TEXT NOT NULL
        ) STRICT;

        CREATE TABLE products (
            id           INTEGER PRIMARY KEY,
            name         TEXT NOT NULL,
            price_cents  INTEGER NOT NULL CHECK (price_cents >= 0)
        ) STRICT;

        CREATE TABLE orders (
            id           INTEGER PRIMARY KEY,
            user_id      INTEGER NOT NULL REFERENCES users(id),
            status       TEXT NOT NULL CHECK (status IN ('pending', 'paid')),
            total_cents  INTEGER NOT NULL
        ) STRICT;

        CREATE TABLE order_items (
            id                INTEGER PRIMARY KEY,
            order_id          INTEGER NOT NULL REFERENCES orders(id),
            product_id        INTEGER NOT NULL REFERENCES products(id),
            qty               INTEGER NOT NULL CHECK (qty > 0),
            unit_price_cents  INTEGER NOT NULL
        ) STRICT;

        CREATE TABLE employees (
            id          INTEGER PRIMARY KEY,
            full_name   TEXT NOT NULL,
            manager_id  INTEGER REFERENCES employees(id)
        ) STRICT;
        """
    )

    conn.executemany(
        "INSERT INTO users (id, full_name) VALUES (?, ?);",
        [(1, "Ada"), (2, "Grace"), (3, "Alan")],
    )
    conn.executemany(
        "INSERT INTO products (id, name, price_cents) VALUES (?, ?, ?);",
        [(10, "Keyboard", 10000), (20, "Mouse", 5000)],
    )
    conn.executemany(
        "INSERT INTO orders (id, user_id, status, total_cents) VALUES (?, ?, ?, ?);",
        [(100, 1, "paid", 20000), (101, 2, "pending", 5000)],
    )
    conn.executemany(
        "INSERT INTO order_items (order_id, product_id, qty, unit_price_cents) VALUES (?, ?, ?, ?);",
        [
            (100, 10, 1, 10000),
            (100, 20, 2, 5000),
            (101, 20, 1, 5000),
        ],
    )
    conn.executemany(
        "INSERT INTO employees (id, full_name, manager_id) VALUES (?, ?, ?);",
        [(1, "CEO Alice", None), (2, "VP Bob", 1), (3, "Eng Carol", 2)],
    )

    # 1. Multi-table INNER JOIN: users -> orders -> order_items -> products
    line_items = conn.execute(
        """
        SELECT
            u.full_name AS customer,
            o.id AS order_id,
            p.name AS product,
            oi.qty,
            (oi.qty * oi.unit_price_cents) AS line_total_cents
        FROM users AS u
        INNER JOIN orders AS o ON o.user_id = u.id
        INNER JOIN order_items AS oi ON oi.order_id = o.id
        INNER JOIN products AS p ON p.id = oi.product_id
        ORDER BY o.id, p.id;
        """
    ).fetchall()
    print("Order line items:", [dict(r) for r in line_items])

    # 2. LEFT JOIN Anti-Join: users who have NEVER placed an order
    no_orders = conn.execute(
        """
        SELECT u.id, u.full_name
        FROM users AS u
        LEFT JOIN orders AS o ON o.user_id = u.id
        WHERE o.id IS NULL;
        """
    ).fetchall()
    print("Users with 0 orders:", [dict(r) for r in no_orders])

    # 3. LEFT JOIN with condition in ON (keeps Grace even though her order is pending)
    paid_summary = conn.execute(
        """
        SELECT u.full_name, o.id AS paid_order_id
        FROM users AS u
        LEFT JOIN orders AS o ON o.user_id = u.id AND o.status = 'paid'
        ORDER BY u.id;
        """
    ).fetchall()
    print("All users + paid orders only:", [dict(r) for r in paid_summary])

    # 4. Self Join: employees and their managers
    org_chart = conn.execute(
        """
        SELECT e.full_name AS employee, COALESCE(m.full_name, '(Top)') AS manager
        FROM employees AS e
        LEFT JOIN employees AS m ON e.manager_id = m.id
        ORDER BY e.id;
        """
    ).fetchall()
    print("Org chart:", [dict(r) for r in org_chart])

    # 5. Fan-out trap demo: SUM(o.total_cents) across order_items inflates 20000 -> 40000!
    fanout_bug = conn.execute(
        """
        SELECT
            SUM(o.total_cents) AS wrong_fanout_sum,
            SUM(oi.qty * oi.unit_price_cents) AS correct_item_sum
        FROM orders AS o
        INNER JOIN order_items AS oi ON oi.order_id = o.id
        WHERE o.id = 100;
        """
    ).fetchone()
    print("Fan-out comparison:", dict(fanout_bug))
```

---

## 6. Common Beginner Mistakes

1. **Filtering a `LEFT JOIN`'s right table in `WHERE`:** Writing `LEFT JOIN orders o ON ... WHERE o.status = 'paid'` drops all unmatched (`NULL`) left rows, silently turning it into an `INNER JOIN`. Move `o.status = 'paid'` into the `ON` clause!
2. **Accidental `CROSS JOIN` (missing `ON` condition):** Writing `FROM users, orders` without a `WHERE` or `ON` clause multiplies every row by every other row. Always use explicit `INNER JOIN ... ON ...` syntax.
3. **Fan-out multiplication in `SUM` / `COUNT`:** Joining a parent table (`orders`) to a child table (`order_items`) and then running `SUM(orders.total_cents)` counts the order total once *per item*.
4. **Missing indexes on Foreign Keys:** PostgreSQL automatically indexes `PRIMARY KEY` and `UNIQUE` columns, **not** `FOREIGN KEY` columns! Without an index on `orders(user_id)`, joins degrade into full table scans.

---

## 7. Real-World Usage

- **E-commerce & SaaS APIs:** Fetching an order receipt joins `orders → order_items → products` in one query.
- **Permission & Org Hierarchies:** Self joins map `employees → managers` or `folders → parent_folders` (and in Chapter 4, **Recursive CTEs** traverse unlimited depth).
- **Data Reconciliation:** `FULL OUTER JOIN` compares external payment-gateway CSVs against your internal `payments` table to find discrepancies.

---

## 8. Quick Cheat Sheet

| Join Type | Keeps Left Unmatched? | Keeps Right Unmatched? | Typical Use Case |
| :--- | :---: | :---: | :--- |
| `INNER JOIN` | No | No | Rows that exist in both tables |
| `LEFT JOIN` | **Yes** | No | All parents + optional children; anti-join (`WHERE right.id IS NULL`) |
| `RIGHT JOIN` | No | **Yes** | Rarely used (prefer `LEFT JOIN` with swapped order) |
| `FULL OUTER JOIN` | **Yes** | **Yes** | Reconciling two tables |
| `CROSS JOIN` | Cartesian (`A × B`) | Cartesian (`A × B`) | Generating all combinations (sizes × colors) |
| Self Join | Depends (`INNER`/`LEFT`) | Depends | Hierarchies (`employee.manager_id = manager.id`) |

---

## 9. Practice Exercises

1. **Anti-Join:** Using the schema from Section 5, write a query to find all **products** that have **never** been ordered (`products LEFT JOIN order_items ...`).
2. **Per-User Spend Without Fan-Out:** Write a query returning every user's `full_name` (including Alan, who has 0 orders) and their total spend on `'paid'` orders using `order_items`, returning `0` if they have no paid orders.
3. **Join Strategy Reasoning:** Suppose `users` has 1,000,000 rows, `orders` has 10,000,000 rows with an index on `orders(user_id)`, and your query filters `WHERE users.id = 42`. Which join strategy (**Nested Loop**, **Hash Join**, or **Merge Join**) will the planner likely pick, and why?

---

## 10. Mastery Checkpoint

Before moving on to Chapter 4, make sure you can answer **yes** to every item:

- [ ] Can I explain the exact difference between `INNER JOIN`, `LEFT JOIN`, `RIGHT JOIN`, `FULL OUTER JOIN`, and `CROSS JOIN`?
- [ ] Do I know how to write a **`LEFT JOIN` anti-join** (`WHERE right.id IS NULL`)?
- [ ] Do I understand why filtering the right table in `ON` vs. `WHERE` changes `LEFT JOIN` results?
- [ ] Can I write a **self join** using table aliases?
- [ ] Can I explain **Nested Loop**, **Hash Join**, and **Merge Join** at a high level?
- [ ] Can I spot and avoid **accidental fan-out multiplication** when joining `1 → N → M` chains?

---

> **Next:** [Chapter 4: Advanced SQL →](./ch04-advanced-sql.md)
