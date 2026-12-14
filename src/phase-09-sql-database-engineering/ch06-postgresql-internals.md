# Chapter 6: PostgreSQL Internals

> **Navigation:** [← Chapter 5: Database Design](./ch05-database-design.md) | [Phase 9 Home](./README.md) | [Chapter 7: Indexing and Query Execution →](./ch07-indexing-and-query-execution.md)

---

## 1. Introduction

To most developers, PostgreSQL looks like a black box: you send a SQL string over TCP, and rows come back. That works fine—until your FastAPI app hits 500 concurrent connections and Postgres crashes, an `UPDATE`-heavy table slows to a crawl, or a 10 KB JSON payload mysteriously shrinks in the main table.

Understanding **PostgreSQL internals** turns those mysteries into simple engineering cause-and-effect. In this chapter, you will learn:
- **PostgreSQL's client-server process model** (`postmaster` + one OS process per connection).
- **Connections** and why 500 FastAPI workers opening direct connections overwhelm Postgres (and how **PgBouncer** fixes it).
- **Shared buffers** vs. the **OS page cache** (and double buffering).
- **WAL (Write-Ahead Log):** how PostgreSQL guarantees zero data loss on crashes, plus checkpoints and replication.
- **8 KB Data Pages & Heap Storage:** item pointers, tuples, append-only versions, and `xmin`/`xmax` MVCC headers.
- **TOAST:** why values larger than ~2 KB are compressed and stored out-of-line.
- **`VACUUM` and `autovacuum`:** reclaiming dead tuples, updating the visibility map, preventing **transaction ID wraparound**, and tuning for high-churn tables.

---

## 2. Prerequisites

Before starting this chapter, you should be comfortable with:
- Basic SQL `INSERT`, `UPDATE`, `DELETE`, and `SELECT` ([Chapter 2](./ch02-sql-fundamentals.md)).
- What OS processes, memory, and disk I/O are at a high level.

---

## 3. Simple Point-by-Point Explanations

### 3.1 PostgreSQL Architecture & Process Model (`postmaster` + Backend Processes)

**Analogy:** Imagine a busy restaurant:
- **`postmaster` (the receptionist):** One main supervisor process listening on port `5432`. It does *not* cook your food.
- **Backend process (a dedicated chef):** When your Python client connects, `postmaster` forks a **brand-new OS process** (`postgres` backend) dedicated solely to that connection. That process parses your SQL, plans it, reads/writes data, and returns results until you disconnect.

```mermaid
flowchart LR
    C["Client (FastAPI / psql)"] -->|"TCP :5432"| PM["postmaster (Supervisor Process)"]
    PM -->|"forks"| BE["Backend Process (1 per connection)"]
    BE <-->|"reads / writes 8 KB pages"| SB["Shared Buffers (RAM)"]
    BE -->|"appends changes first"| WAL["WAL Buffers & WAL Files (Disk)"]
    SB <-->|"OS page cache"| DISK["8 KB Heap & Index Pages (Disk)"]
```

*(Unlike MySQL/InnoDB, which uses one process with many threads, PostgreSQL uses **processes**—one OS process per client connection—sharing a common memory region.)*

---

### 3.2 Connections: Why 500 FastAPI Workers Crash Postgres (and PgBouncer!)

Because every PostgreSQL connection spawns its own OS process:
- Each idle backend process consumes **~5–10 MB of RAM** (plus more when sorting/hashing).
- Context-switching and lock contention across 500–1,000 active processes cripple CPU throughput.
- If 50 FastAPI container replicas each open a pool of 20 connections, that's **1,000 connections**—hitting `max_connections` (default `100`) and crashing new requests with `FATAL: sorry, too many clients already`.

**The Solution: PgBouncer (Connection Pooler):**
- Put **PgBouncer** in front of PostgreSQL in **transaction pooling mode**.
- 1,000 FastAPI connections talk to lightweight PgBouncer, which multiplexes them onto **20–50 real PostgreSQL backend processes**—handing a backend process to a client only for the duration of a single transaction!

---

### 3.3 Shared Buffers & OS Page Cache (Double Buffering)

**Analogy:** Reading from SSD/disk is thousands of times slower than reading from RAM. So PostgreSQL keeps a **kitchen counter** of hot 8 KB pages in RAM called **`shared_buffers`** (typically set to **25% of total system RAM**).

- **How a read works:** The backend checks `shared_buffers` first. If the 8 KB page isn't there, it asks the OS kernel to read it from disk.
- **Double Buffering:** The Linux kernel *also* caches disk reads in the **OS Page Cache** (the rest of your RAM). That means a hot page can exist in *both* `shared_buffers` and the OS page cache! This is why Postgres doesn't set `shared_buffers` to 90% of RAM—it relies on the OS page cache too.

---

### 3.4 WAL (Write-Ahead Log): Crash Recovery, Checkpoints, Replication

**Analogy:** Before rearranging books on the library shelves (which is slow and scattered across many 8 KB pages), the librarian writes down every change sequentially in a **Write-Ahead Notebook (`WAL`)**: *"Page 42: added Alice"*.

1. **The Golden Rule of WAL:** A change **must** be written and flushed (`fsync` — forcing the OS to flush bytes from RAM to physical disk) to the sequential WAL file on disk *before* `COMMIT` returns success—even if the actual 8 KB data page in `shared_buffers` hasn't been written to disk yet!
2. **Crash Recovery:** If the power cuts out, `shared_buffers` is wiped, but the WAL on disk has every committed change. On restart, Postgres replays the WAL from the last **checkpoint** and recovers 100% of committed data.
3. **Checkpoints:** Periodically, Postgres flushes all dirty pages from `shared_buffers` to the main data files and marks a safe starting point in the WAL so crash recovery stays fast.
4. **Replication:** Standby (read-replica) servers simply stream the WAL bytes from the primary server and replay them!

---

### 3.5 Data Pages (8 KB Pages, Item Pointers, Tuples) & Heap Storage (MVCC)

**Analogy:** A PostgreSQL table (called a **heap**) is not a giant CSV file—it's a stack of **8 KB pages** (like 8 KB notebook pages).
- At the **top** of each 8 KB page is an array of **item pointers** (`LinePointer`), growing downward.
- At the **bottom** of the page are the actual row versions (**tuples**), growing upward.

**Append-Only MVCC (`xmin` / `xmax`):**
PostgreSQL never overwrites a row in place on `UPDATE` or immediately erases it on `DELETE`! Instead, every tuple carries hidden system columns:
- **`xmin`:** The Transaction ID (XID) that **created** this row version.
- **`xmax`:** The Transaction ID that **deleted or updated** this row version (`0` if still live).

When you `UPDATE users SET name = 'Alicia' WHERE id = 1`, PostgreSQL:
1. Sets `xmax = current_xid` on the old `'Alice'` tuple (marking it dead for future transactions).
2. Appends a **brand-new `'Alicia'` tuple** with `xmin = current_xid`.
*(This is **MVCC**—Multi-Version Concurrency Control—so readers never block writers and writers never block readers!)*

---

### 3.6 TOAST (The Oversized-Attribute Storage Technique)

**Analogy:** Since every data page is strictly **8 KB** (8,192 bytes) and PostgreSQL wants at least a few rows per page, what happens if you insert a 50 KB blog post or a 100 KB `JSONB` blob?

> **Deep Dive (Optional / Skim for Now):**
> **How TOAST Works:** When a row exceeds ~**2 KB** (`TOAST_TUPLE_THRESHOLD`), PostgreSQL automatically triggers **TOAST**:
> 1. **Compression:** First, it tries compressing large variable-length columns (`TEXT`, `JSONB`, `BYTEA`) using `pglz` or `lz4`.
> 2. **Out-of-Line Storage:** If the row is *still* too big, PostgreSQL splits the large value into 2 KB chunks, stores them in a hidden sidecar **`pg_toast` table**, and leaves only a tiny **18-byte pointer** in the main heap page!
> - *Bonus:* If a `SELECT id, title FROM posts` doesn't touch the `body` column, Postgres never even reads the TOAST table!

---

### 3.7 `VACUUM`, Visibility Map, XID Wraparound, and `autovacuum`

Because `UPDATE` and `DELETE` leave old **dead tuples** behind in 8 KB heap pages, PostgreSQL needs a janitorial crew: **`VACUUM`**.

What `VACUUM` does:
1. **Reclaims dead tuples:** Marks space inside 8 KB pages as reusable for future `INSERT`/`UPDATE`s (note: normal `VACUUM` frees space *inside* the file for Postgres, it does not shrink the file size on disk like `VACUUM FULL`, which locks the table!).
2. **Updates the Visibility Map (VM):** Marks pages where *all* tuples are visible to every transaction, enabling ultra-fast **Index-Only Scans** (Chapter 7).
3. **Freezes old XIDs (Transaction ID Wraparound):**

> **Deep Dive (Optional / Skim for Now):**
> **Transaction ID (XID) Wraparound:** PostgreSQL Transaction IDs are 32-bit integers (~4.2 billion). Because modular arithmetic wraps around after ~2 billion transactions, an old `xmin` could suddenly look like it's in the *future*—making old rows vanish! To prevent this, `VACUUM` periodically **freezes** old committed tuples (`HEAP_XMIN_FROZEN`), marking them visible to *all* future transactions regardless of XID. If `autovacuum` falls behind and XID wraparound approaches, PostgreSQL will **refuse all writes** to protect your data!

**`autovacuum` & Tuning for High-Churn Tables:**
- `autovacuum` runs background worker processes automatically.
- By default, it triggers when `dead_tuples > 50 + 0.2 * table_rows` (20% dead).
- **The High-Churn Trap:** On a 50-million-row table, 20% is **10 million dead tuples** before `autovacuum` even wakes up! For high-churn tables (queues, sessions, counters), lower the per-table threshold:
  ```sql
  ALTER TABLE job_queue SET (
      autovacuum_vacuum_scale_factor = 0.01,  -- 1% instead of 20%
      autovacuum_analyze_scale_factor = 0.005
  );
  ```

---

## 4. How It Works Under the Hood

- **The Write Path:** Client sends `UPDATE` → Backend process locates the 8 KB page in `shared_buffers` (or loads it from OS page cache/disk) → Backend writes the WAL record to WAL buffers → On `COMMIT`, WAL buffers are `fsync`ed to disk → Dirty 8 KB page stays in `shared_buffers` until a background writer or checkpoint flushes it.
- **Inspecting Live Internals:** You don't have to guess! PostgreSQL exposes `pg_stat_activity` (active backend processes), `pg_stat_user_tables` (`n_live_tup`, `n_dead_tup`, `last_autovacuum`), and `ctid` (physical `(page_number, item_pointer)` location of every tuple).

---

## 5. Step-by-Step Code Examples

### 5.1 Inspecting PostgreSQL Architecture & Dead Tuples (`psql` / SQL)

```sql
-- 1. See active backend processes and what they are doing
SELECT pid, usename, state, wait_event_type, left(query, 60) AS query
FROM pg_stat_activity
WHERE datname = current_database();

-- 2. See physical (page, item_pointer) and MVCC xmin/xmax of rows
SELECT ctid, xmin, xmax, id, email
FROM users
LIMIT 5;

-- 3. Monitor dead tuples and autovacuum health
SELECT
    relname AS table_name,
    n_live_tup,
    n_dead_tup,
    last_autovacuum,
    last_autoanalyze
FROM pg_stat_user_tables
ORDER BY n_dead_tup DESC;
```

### 5.2 Simulating Append-Only MVCC & Vacuum in Python

This small Python script models how PostgreSQL's 8 KB page append-only MVCC + `VACUUM` works conceptually so you can see `xmin`, `xmax`, and dead-tuple reclamation in action:

```python
from dataclasses import dataclass


@dataclass
class TupleRow:
    ctid: tuple[int, int]  # (page_no, item_idx)
    xmin: int
    xmax: int
    data: str


class HeapPage:
    def __init__(self, page_no: int) -> None:
        self.page_no = page_no
        self.tuples: list[TupleRow | None] = []

    def insert(self, xid: int, data: str) -> TupleRow:
        row = TupleRow((self.page_no, len(self.tuples)), xmin=xid, xmax=0, data=data)
        self.tuples.append(row)
        return row

    def update(self, xid: int, old_idx: int, new_data: str) -> TupleRow:
        old_row = self.tuples[old_idx]
        assert old_row is not None
        old_row.xmax = xid  # Mark old version dead for future XIDs
        return self.insert(xid, new_data)  # Append new version

    def vacuum(self, oldest_active_xid: int) -> int:
        reclaimed = 0
        for i, row in enumerate(self.tuples):
            if row is not None and 0 < row.xmax < oldest_active_xid:
                self.tuples[i] = None  # Free slot for reuse
                reclaimed += 1
        return reclaimed


page = HeapPage(0)
r1 = page.insert(xid=100, data="Alice")
r2 = page.update(xid=101, old_idx=0, new_data="Alicia")
print("Before VACUUM:", page.tuples)
freed = page.vacuum(oldest_active_xid=105)
print(f"Reclaimed {freed} dead tuple(s). After VACUUM:", page.tuples)
```

---

## 6. Common Beginner Mistakes

1. **Cranking `max_connections = 2000` instead of using PgBouncer:**
   Raising `max_connections` doesn't give Postgres more CPU cores—it just lets 2,000 processes fight over RAM and locks. Keep `max_connections` reasonable (e.g., 100–200) and put **PgBouncer** in front.
2. **Disabling `autovacuum` because "it uses CPU":**
   Disabling `autovacuum` causes massive **table bloat** (gigabytes of dead tuples), destroys query speed, and eventually triggers an **XID wraparound shutdown**. Never disable it; tune it instead!
3. **Running `VACUUM FULL` in production:**
   `VACUUM FULL` rewrites the entire table and holds an **`ACCESS EXCLUSIVE` lock**, blocking *all* `SELECT`s and writes. Use regular `VACUUM` (or tools like `pg_repack` if you truly must shrink disk size).
4. **Setting `shared_buffers` to 90% of system RAM:**
   Leaves no room for the OS page cache, backend process memory (`work_mem`), or the OS itself—risking Linux `OOM-killer` crashes (Linux's Out-Of-Memory killer, which terminates Postgres). Start at ~25% of RAM.

---

## 7. Real-World Usage

- **FastAPI + PgBouncer:** Production FastAPI deployments run multiple Uvicorn/Gunicorn workers behind PgBouncer (`pool_mode = transaction`) so thousands of async API clients share a small, fast pool of Postgres backend processes.
- **High-Churn Job Queues:** Tables updated thousands of times per minute get lower `autovacuum_vacuum_scale_factor` (`0.01`) so dead tuples are recycled before pages bloat.
- **Zero-Data-Loss Durability:** Financial and SaaS apps rely on `synchronous_commit = on` + WAL archiving to S3 (via `pgBackRest` or WAL-G) for point-in-time recovery (PITR).

---

## 8. Quick Cheat Sheet

| Component | Role | Key Fact |
| :--- | :--- | :--- |
| **`postmaster`** | Main supervisor process | Listens on `:5432`, forks 1 backend per connection |
| **PgBouncer** | Connection pooler | Multiplexes 1,000+ app clients onto ~20–50 backends |
| **`shared_buffers`** | Postgres RAM cache for 8 KB pages | Typically ~25% of RAM; works alongside OS page cache |
| **WAL** | Write-Ahead Log | Sequential disk log flushed on `COMMIT`; enables crash recovery & replicas |
| **Heap & `ctid`** | 8 KB data pages + item pointers | Append-only `xmin`/`xmax` tuple versions (MVCC) |
| **TOAST** | Out-of-line storage for >2 KB values | Compresses and chunks large `TEXT`/`JSONB` into `pg_toast` |
| **`VACUUM` / `autovacuum`** | Dead tuple & XID maintenance | Reclaims space, updates Visibility Map, prevents XID wraparound |

---

## 9. Practice Exercises

1. **Calculate Connection Limits:** Your FastAPI service runs 12 container replicas, each with 4 Uvicorn workers, and each worker has a SQLAlchemy pool of `pool_size=10`. How many direct Postgres connections could that open at peak? Why would PgBouncer solve this?
2. **Trace an `UPDATE`:** Describe step-by-step what happens to `shared_buffers`, the WAL, `xmin`/`xmax`, and `ctid` when you run `UPDATE accounts SET balance = 500 WHERE id = 1;` and `COMMIT`.
3. **Tune Autovacuum:** Write the `ALTER TABLE` SQL to make `autovacuum` run on a 10-million-row `events` table when 2% of rows become dead tuples instead of the default 20%.

---

## 10. Mastery Checkpoint

Before moving on to Chapter 7, make sure you can answer **yes** to every item:

- [ ] Can I explain `postmaster` + per-connection backend processes, and why PgBouncer is needed at scale?
- [ ] Do I understand how `shared_buffers` and the OS page cache interact (double buffering)?
- [ ] Can I explain what the **WAL** does for crash recovery, checkpoints, and replication?
- [ ] Do I know what an **8 KB data page**, **item pointer**, **`xmin`/`xmax`**, and **append-only MVCC** are?
- [ ] Can I explain why **TOAST** exists for values >2 KB?
- [ ] Do I know what **`VACUUM`** and **`autovacuum`** do (dead tuples, visibility map, XID wraparound) and how to tune them for high-churn tables?

---

> **Next:** [Chapter 7: Indexing and Query Execution →](./ch07-indexing-and-query-execution.md)
