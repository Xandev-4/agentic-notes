# Chapter 8: Transactions and Concurrency

> **Navigation:** [← Chapter 7: Indexing and Query Execution](./ch07-indexing-and-query-execution.md) | [Phase 9 Home](./README.md) | [Chapter 9: Python and PostgreSQL (with FastAPI) →](./ch09-python-and-postgresql.md)

---

## 1. Introduction

In a real FastAPI backend, users don't arrive one at a time. Hundreds of requests hit your database simultaneously: two users try to buy the **last** concert ticket, a background worker claims a job from a queue while another worker looks at the same table, and a bank transfer debits one account before crediting another.

Without **transactions and concurrency control**, money vanishes mid-transfer, inventory goes negative, and two workers send the same email twice.

In this chapter, you will learn:
- **ACID** properties (Atomicity, Consistency, Isolation, Durability).
- **`BEGIN`**, **`COMMIT`**, **`ROLLBACK`**, and **`SAVEPOINT`** (partial rollbacks).
- **Isolation levels** (`READ UNCOMMITTED`, `READ COMMITTED`, `REPEATABLE READ`, `SERIALIZABLE`)—and PostgreSQL's `READ COMMITTED` default.
- **Read anomalies:** **dirty reads** (impossible in Postgres!), **non-repeatable reads**, **phantom reads**, and **write skew**.
- **MVCC (Multi-Version Concurrency Control):** why readers never block writers in PostgreSQL.
- **Locks:** table locks vs. row locks, `SELECT ... FOR UPDATE`, and **`SELECT ... FOR UPDATE SKIP LOCKED`** for Postgres job queues.
- **Deadlocks** and preventing them with **consistent row-ordering**.
- **Transaction conflicts & retry strategies:** handling SQLSTATE `40001` (`serialization_failure`) and `40P01` (`deadlock_detected`) with **exponential backoff**.

---

## 2. Prerequisites

Before starting this chapter, you should be comfortable with:
- SQL `INSERT`, `UPDATE`, `DELETE`, and `SELECT` ([Chapter 2](./ch02-sql-fundamentals.md)).
- How PostgreSQL stores append-only `xmin`/`xmax` row versions and flushes the WAL on `COMMIT` ([Chapter 6](./ch06-postgresql-internals.md)).

---

## 3. Simple Point-by-Point Explanations

### 3.1 ACID Properties

**Analogy:** Imagine transferring \$100 from Alice's bank account to Bob's. You wouldn't want the power to go out after subtracting \$100 from Alice but before adding \$100 to Bob!

A **transaction** wraps multiple SQL statements into one indivisible unit guaranteed by **ACID**:

| Letter | Property | Plain-English Meaning | How PostgreSQL Enforces It |
| :--- | :--- | :--- | :--- |
| **A** | **Atomicity** | **All-or-nothing.** Either every statement succeeds, or none take effect. | `xmin`/`xmax` visibility + `ROLLBACK` / WAL |
| **C** | **Consistency** | Database rules are never violated before or after a transaction. | `CHECK`, `NOT NULL`, `UNIQUE`, `FOREIGN KEY` constraints |
| **I** | **Isolation** | Concurrent transactions don't corrupt each other's view of data. | **MVCC** snapshots + row/predicate locks |
| **D** | **Durability** | Once `COMMIT` returns success, data survives a crash or power outage. | `fsync` to the **WAL** (Write-Ahead Log) |

---

### 3.2 `BEGIN`, `COMMIT`, `ROLLBACK`, and `SAVEPOINT`

By default, every standalone SQL statement runs in **autocommit** mode (its own tiny transaction). To group multiple statements:

- **`BEGIN;`** — Starts an explicit transaction block.
- **`COMMIT;`** — Permanently saves all changes and makes them visible to other sessions.
- **`ROLLBACK;`** — Cancels *everything* since `BEGIN` (also required if any statement inside the transaction throws an error!).
- **`SAVEPOINT sp_name;`** — Sets a bookmark *inside* a transaction so you can undo just part of it with `ROLLBACK TO SAVEPOINT sp_name;` without losing earlier work in the same transaction.

```sql
BEGIN;

UPDATE accounts SET balance = balance - 100 WHERE id = 1;
SAVEPOINT after_debit;

-- Suppose this fails or we change our mind:
UPDATE accounts SET balance = balance + 100 WHERE id = 999;
ROLLBACK TO SAVEPOINT after_debit;  -- Undoes only the second UPDATE!

UPDATE accounts SET balance = balance + 100 WHERE id = 2;
COMMIT;
```

---

### 3.3 MVCC (Multi-Version Concurrency Control)

**Analogy:** Imagine a shared office **whiteboard**.
- In a naive locking database, if Alice is *reading* the whiteboard, Bob has to stand in the hallway waiting to *write* on it.
- In PostgreSQL (**MVCC**), the moment Alice starts reading, she takes an instant **photocopy (snapshot)** of the whiteboard. Bob can immediately erase and write new numbers on the live whiteboard (creating a new row version with `xmin`/`xmax`), while Alice calmly reads her consistent photocopy. **Readers never block writers, and writers never block readers!**

```mermaid
sequenceDiagram
    participant A as "Tx A (Reader - Snapshot at T1)"
    participant DB as "Postgres Heap (MVCC)"
    participant B as "Tx B (Writer)"
    A->>DB: "BEGIN; SELECT balance FROM accounts WHERE id=1;"
    Note over A,DB: "Snapshot sees balance = 500 (xmin=10)"
    B->>DB: "BEGIN; UPDATE accounts SET balance=900 WHERE id=1;"
    Note over DB: "Appends new tuple (balance=900, xmin=11), sets xmax=11 on old"
    B->>DB: "COMMIT;"
    A->>DB: "SELECT balance ... (if REPEATABLE READ)"
    Note over A,DB: "Tx A still reads 500 from its T1 photocopy!"
```

---

### 3.4 Read Anomalies: Dirty, Non-Repeatable, Phantom, and Write Skew

When transactions run concurrently, four classic anomalies can happen depending on your isolation level:

1. **Dirty Read:** Reading **uncommitted** data from another transaction that might later `ROLLBACK`.
   *(Good news: **Dirty reads are impossible in PostgreSQL** at any isolation level!)*
2. **Non-Repeatable Read:** You read a row (`balance = 500`), another transaction `COMMIT`s an `UPDATE` (`balance = 900`), and when you re-read the *same row* inside your transaction, you get `900`.
3. **Phantom Read:** You run `SELECT COUNT(*) FROM orders WHERE status = 'pending'` (returns `5`), another transaction `COMMIT`s an `INSERT` of a new `'pending'` row, and re-running the query inside your transaction returns `6` (a "phantom" row appeared).
4. **Write Skew (Subtle Concurrency Bug!):**

> **Deep Dive (Optional / Skim for Now):**
> **Write Skew Explained:** Suppose a hospital rule says *"at least 1 doctor must remain on call."* Currently **Alice** and **Bob** are both `on_call = true`.
> - **Tx 1 (Alice):** Checks count of on-call doctors → sees `2` → sets `Alice.on_call = false`.
> - **Tx 2 (Bob):** Simultaneously checks count → sees `2` → sets `Bob.on_call = false`.
> - Both transactions update **different rows**, so neither blocks the other, and both `COMMIT`! Result: **0 doctors on call!**
> Even `REPEATABLE READ` (Snapshot Isolation) allows write skew! Only **`SERIALIZABLE`** (or explicit `SELECT ... FOR UPDATE` locking) prevents it.

---

### 3.5 Isolation Levels in PostgreSQL

The SQL standard defines 4 isolation levels. Here is what **PostgreSQL** actually gives you:

| Isolation Level | Dirty Read | Non-Repeatable Read | Phantom Read | Write Skew | How Postgres Implements It |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`READ UNCOMMITTED`** | **No** | Possible | Possible | Possible | Identical to `READ COMMITTED` in Postgres |
| **`READ COMMITTED`** *(Default)* | **No** | Possible | Possible | Possible | New MVCC snapshot for **each statement** |
| **`REPEATABLE READ`** | **No** | **No** | **No** *(stronger than SQL std!)* | Possible | Single MVCC snapshot for the **entire transaction** |
| **`SERIALIZABLE`** | **No** | **No** | **No** | **No** | Serializable Snapshot Isolation (SSI); aborts conflicts with `40001` |

```sql
-- Set isolation level for the current transaction:
BEGIN ISOLATION LEVEL REPEATABLE READ;
-- or:
BEGIN ISOLATION LEVEL SERIALIZABLE;
```

---

### 3.6 Locks: Table Locks, Row Locks, `FOR UPDATE`, and `SKIP LOCKED`

MVCC handles reads without blocking, but when **two writers modify the same row**, someone has to wait!

- **Table-Level Locks:**
  - `SELECT` acquires `ACCESS SHARE` (doesn't block `INSERT`/`UPDATE`/`DELETE`).
  - `INSERT`/`UPDATE`/`DELETE` acquire `ROW EXCLUSIVE` (doesn't block `SELECT` or other writes to different rows).
  - `ALTER TABLE` / `DROP TABLE` / `VACUUM FULL` acquire **`ACCESS EXCLUSIVE`**—blocking *everything*, even `SELECT`s!
- **Row-Level Locks:**
  - `UPDATE` / `DELETE` automatically lock the affected rows until `COMMIT`/`ROLLBACK`.
  - **`SELECT ... FOR UPDATE`:** Explicitly locks the selected rows *as if you were about to update them*, forcing other writers (or other `FOR UPDATE` readers) to wait. Add `NOWAIT` to fail immediately instead of waiting.

> **Deep Dive (Optional / Skim for Now):**
> **`SELECT ... FOR UPDATE SKIP LOCKED` (Production Job Queues):**
> Suppose 10 FastAPI background workers poll a `jobs` table at the same time.
> - With plain `FOR UPDATE`, Workers 2–10 **block** waiting for Worker 1 to finish Job #1!
> - With **`SKIP LOCKED`**, PostgreSQL locks the first unlocked pending row for Worker 1, and Workers 2–10 **skip** locked rows and immediately grab Jobs #2, #3, #4 with zero contention:
> ```sql
> BEGIN;
> SELECT id, payload
> FROM jobs
> WHERE status = 'pending'
> ORDER BY created_at
> LIMIT 1
> FOR UPDATE SKIP LOCKED;
> -- Process job, then UPDATE jobs SET status = 'done' WHERE id = ...;
> COMMIT;
> ```

---

### 3.7 Deadlocks & Consistent Row Ordering

**Analogy:** Two people meet in a narrow hallway. Alice steps left and waits for Bob; Bob steps right (Alice's left) and waits for Alice. Neither can move forever.

In PostgreSQL:
- **Tx A** locks `account 1`, then tries to lock `account 2`.
- **Tx B** locks `account 2`, then tries to lock `account 1`.

```mermaid
flowchart LR
    TxA["Tx A (holds lock on Row 1)"] -->|"waits for Row 2"| TxB["Tx B (holds lock on Row 2)"]
    TxB -->|"waits for Row 1"| TxA
```

PostgreSQL detects this cycle after `deadlock_timeout` (default `1 second`), **kills one victim transaction** with **`SQLSTATE 40P01` (`deadlock_detected`)**, and lets the other finish.

**How to Prevent Deadlocks:**
**Always lock rows in a consistent canonical order!** For a bank transfer between `from_id` and `to_id`, always lock `MIN(from_id, to_id)` first, then `MAX(from_id, to_id)` (or use `ORDER BY id ASC` in `SELECT ... FOR UPDATE`).

---

### 3.8 Transaction Conflicts & Retry Strategies (`40001` & `40P01`)

When using `REPEATABLE READ` (concurrent update conflict), `SERIALIZABLE` (SSI conflict → **`40001`** `serialization_failure`), or when a deadlock occurs (**`40P01`** `deadlock_detected`), PostgreSQL **aborts** one transaction.

**Rule:** Never surface `40001` or `40P01` as a `500 Internal Server Error` to the user! Treat them as **transient** errors and **retry the entire transaction** (`BEGIN` → work → `COMMIT`) with **exponential backoff + random jitter** so competing transactions don't collide again in lockstep.

---

## 4. How It Works Under the Hood

- **Snapshot Visibility:** Each transaction gets a snapshot `(xmin, xmax, active_xip_list)` where `active_xip_list` is the list of in-flight transaction IDs that had started but not yet committed when the snapshot was taken. A tuple is visible only if its `xmin` committed *before* the snapshot and its `xmax` is `0` or hadn't committed yet.
- **Locking vs. MVCC:** Readers only inspect snapshots (no row locks). Writers acquire a row lock (`xmax` + lock table) so two transactions cannot concurrently overwrite the exact same row version.

---

## 5. Step-by-Step Code Examples

### 5.1 Safe Transfer with Consistent Ordering & `SKIP LOCKED` (`psql` / SQL)

```sql
-- 1. Deadlock-free transfer: lock both accounts in ascending ID order
BEGIN;

SELECT id, balance
FROM accounts
WHERE id IN (10, 42)
ORDER BY id ASC
FOR UPDATE;

UPDATE accounts SET balance = balance - 100 WHERE id = 42;
UPDATE accounts SET balance = balance + 100 WHERE id = 10;

COMMIT;

-- 2. Atomic job-queue claim using CTE + FOR UPDATE SKIP LOCKED
WITH next_job AS (
    SELECT id
    FROM jobs
    WHERE status = 'pending'
    ORDER BY created_at ASC
    LIMIT 1
    FOR UPDATE SKIP LOCKED
)
UPDATE jobs
SET status = 'processing', started_at = NOW()
FROM next_job
WHERE jobs.id = next_job.id
RETURNING jobs.id, jobs.payload;
```

### 5.2 Retry Helper for `40001` & `40P01` with Exponential Backoff in Python

Here is a clean, production-style Python retry helper that handles PostgreSQL transient concurrency errors (`40001` serialization failure and `40P01` deadlock detected) with exponential backoff and jitter:

```python
import random
import time
from collections.abc import Callable
from typing import TypeVar

T = TypeVar("T")

RETRYABLE_SQLSTATES = frozenset({"40001", "40P01"})


class DatabaseError(Exception):
    def __init__(self, message: str, sqlstate: str) -> None:
        super().__init__(message)
        self.sqlstate = sqlstate


def run_with_retry(
    fn: Callable[[], T],
    max_attempts: int = 5,
    base_delay: float = 0.05,
) -> T:
    """Retry a transaction callable on PostgreSQL 40001 / 40P01 conflicts."""
    for attempt in range(1, max_attempts + 1):
        try:
            return fn()
        except DatabaseError as exc:
            if exc.sqlstate not in RETRYABLE_SQLSTATES or attempt == max_attempts:
                raise
            # Exponential backoff + full jitter to avoid thundering herds
            # (many retries colliding at the exact same millisecond)
            sleep_s = (base_delay * (2 ** (attempt - 1))) + random.uniform(0, base_delay)
            print(f"Attempt {attempt} hit {exc.sqlstate}; retrying in {sleep_s:.3f}s...")
            time.sleep(sleep_s)
    raise RuntimeError("Unreachable")


# Quick simulation: succeeds on the 3rd attempt after two 40001 conflicts
attempts = 0


def flaky_serializable_tx() -> str:
    global attempts
    attempts += 1
    if attempts < 3:
        raise DatabaseError("could not serialize access due to read/write dependencies", "40001")
    return "COMMIT OK"


print(run_with_retry(flaky_serializable_tx, base_delay=0.01))
```

---

## 6. Common Beginner Mistakes

1. **Not rolling back after an error inside a transaction:**
   In PostgreSQL, once *any* SQL statement fails inside `BEGIN ...`, the transaction enters an **aborted state** (`current transaction is aborted, commands ignored until end of transaction block`). You **must** issue `ROLLBACK` before reusing the connection.
2. **Doing HTTP calls or sending emails *inside* an open DB transaction:**
   Holding a transaction open while calling Stripe or an LLM holds row locks and blocks `autovacuum` from cleaning dead tuples! Keep transactions **short and local to the DB**.
3. **Assuming `READ COMMITTED` prevents double-spending:**
   Two concurrent `READ COMMITTED` requests checking `IF balance >= 100` can *both* see `100` and both subtract `100`! Use `SELECT ... FOR UPDATE`, atomic `UPDATE ... WHERE balance >= 100`, or `SERIALIZABLE`.
4. **Polling a job table with `SELECT ... FOR UPDATE` without `SKIP LOCKED`:**
   Without `SKIP LOCKED`, workers serialize behind one row lock instead of processing jobs in parallel.

---

## 7. Real-World Usage

- **E-Commerce Inventory & Payments:** `UPDATE inventory SET qty = qty - 1 WHERE sku = $1 AND qty >= 1 RETURNING qty;` or `SELECT ... FOR UPDATE` with canonical ID ordering prevents overselling without deadlocks.
- **Postgres-Backed Background Queues:** Libraries and custom workers use `FOR UPDATE SKIP LOCKED` to turn PostgreSQL into a reliable, transactional job queue without needing a separate broker at small-to-medium scale.
- **Ledger / Accounting Systems:** Run at `SERIALIZABLE` isolation wrapped in a `40001` retry loop so complex multi-row invariants (like write skew checks) are mathematically guaranteed.

---

## 8. Quick Cheat Sheet

| Concept | Key Fact |
| :--- | :--- |
| **ACID** | Atomicity (all/nothing), Consistency (constraints), Isolation (MVCC/locks), Durability (WAL `fsync`) |
| **`BEGIN` / `COMMIT` / `ROLLBACK` / `SAVEPOINT`** | Explicit transaction control; `SAVEPOINT` enables partial rollback |
| **MVCC** | Readers take a snapshot ("photocopy"); readers don't block writers |
| **`READ COMMITTED`** *(Postgres default)* | Snapshot per **statement**; no dirty reads; non-repeatable & phantom reads possible |
| **`REPEATABLE READ`** | Snapshot per **transaction**; prevents non-repeatable & phantom reads; write skew possible |
| **`SERIALIZABLE`** | SSI prevents all anomalies including **write skew**; may raise `40001` |
| **`FOR UPDATE SKIP LOCKED`** | Locks next unlocked row and skips locked ones—ideal for job queues |
| **Deadlock (`40P01`)** | Circular lock wait; prevent by locking rows in **consistent ID order** |
| **Retry Strategy** | Catch `40001` & `40P01` and retry entire transaction with **exponential backoff + jitter** |

---

## 9. Practice Exercises

1. **Spot the Anomaly:** Session A runs `BEGIN; SELECT balance FROM accounts WHERE id = 1;` (sees `500`). Session B runs `UPDATE accounts SET balance = 200 WHERE id = 1; COMMIT;`. Session A re-runs the same `SELECT`. What does Session A see under `READ COMMITTED` vs. `REPEATABLE READ`?
2. **Fix the Deadlock:** Endpoint A locks `user_id = 5` then `user_id = 12`. Endpoint B locks `user_id = 12` then `user_id = 5`. Rewrite the locking strategy so deadlocks are impossible.
3. **Build a Job Claim Query:** Write a single `WITH ... UPDATE ... RETURNING` SQL statement using `FOR UPDATE SKIP LOCKED` to claim up to 5 `'pending'` email jobs ordered by `priority DESC, created_at ASC`.

---

## 10. Mastery Checkpoint

Before moving on to Chapter 9, make sure you can answer **yes** to every item:

- [ ] Can I explain all four **ACID** guarantees and how PostgreSQL enforces them?
- [ ] Do I know how `BEGIN`, `COMMIT`, `ROLLBACK`, and `SAVEPOINT` work?
- [ ] Can I explain **MVCC** (why readers don't block writers)?
- [ ] Do I know the difference between **dirty reads**, **non-repeatable reads**, **phantom reads**, and **write skew**?
- [ ] Can I compare PostgreSQL's 4 **isolation levels** (including why `READ COMMITTED` is default and dirty reads never happen)?
- [ ] Can I use **`SELECT ... FOR UPDATE`** and **`SELECT ... FOR UPDATE SKIP LOCKED`**?
- [ ] Do I know how to prevent **deadlocks** (consistent row ordering) and retry **`40001` / `40P01`** with exponential backoff?

---

> **Next:** [Chapter 9: Python and PostgreSQL (with FastAPI) →](./ch09-python-and-postgresql.md)
