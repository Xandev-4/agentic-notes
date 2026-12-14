# Phase 9: SQL and Database Engineering (with FastAPI Integration)

**Goal:** Master relational (PostgreSQL), document (MongoDB), and in-memory (Redis) databases — including SQL, schema design, internals, indexing, MVCC transactions, **Async SQLAlchemy 2.0**, **Alembic**, and **production FastAPI integration** (`lifespan`, `Depends(get_db)`, connection pools, and caching).

> **Extra Depth Included:** Beyond every bullet in the syllabus, Phase 9 also covers crucial production topics beyond the core syllabus: `ON DELETE CASCADE`/`RESTRICT`, `CHECK` constraints, `UUIDv7` B-tree locality, `SELECT ... FOR UPDATE SKIP LOCKED`, `expire_on_commit=False` in Async SQLAlchemy, zero-downtime Alembic migrations, `pool_pre_ping`, and complete **FastAPI** `lifespan` + `Depends` patterns for PostgreSQL, MongoDB, and Redis.

---

## Chapters

| # | Chapter | What You'll Learn | Notes |
| :---: | :--- | :--- | :--- |
| 1 | [Database Fundamentals](./ch01-database-fundamentals.md) | DBMS vs. RDBMS, relational model, tables/rows/cols, types, schemas, constraints (`CHECK`, `ON DELETE`), PK/FK, `sqlite3` | [Read Chapter 1](./ch01-database-fundamentals.md) |
| 2 | [SQL Fundamentals](./ch02-sql-fundamentals.md) | `SELECT`, `INSERT`, `UPDATE`, `DELETE`, `WHERE`, `ORDER BY`, `LIMIT`, `DISTINCT`, `GROUP BY`, `HAVING`, aggregates, `NULL` | [Read Chapter 2](./ch02-sql-fundamentals.md) |
| 3 | [Joins](./ch03-joins.md) | `INNER`, `LEFT`, `RIGHT`, `FULL OUTER`, `CROSS`, self joins, nested loop vs. hash vs. merge join, relationship modeling | [Read Chapter 3](./ch03-joins.md) |
| 4 | [Advanced SQL](./ch04-advanced-sql.md) | Subqueries, CTEs, recursive CTEs, window functions, `CASE`, views, materialized views, `JSONB`, upsert/pagination/top-N | [Read Chapter 4](./ch04-advanced-sql.md) |
| 5 | [Database Design](./ch05-database-design.md) | ER modeling, 1:1 / 1:N / M:N, 1NF/2NF/3NF, denormalization, schema design, integrity, `IDENTITY` vs. `UUIDv4` vs. `UUIDv7` | [Read Chapter 5](./ch05-database-design.md) |
| 6 | [PostgreSQL Internals](./ch06-postgresql-internals.md) | Architecture, process model, connections, shared buffers, WAL, 8 KB data pages, heap storage, TOAST, `VACUUM` & autovacuum | [Read Chapter 6](./ch06-postgresql-internals.md) |
| 7 | [Indexing and Query Execution](./ch07-indexing-and-query-execution.md) | B-tree, Hash, GIN/GiST, composite & partial indexes, index-only vs. seq scans, planner, stats, `EXPLAIN ANALYZE` | [Read Chapter 7](./ch07-indexing-and-query-execution.md) |
| 8 | [Transactions and Concurrency](./ch08-transactions-and-concurrency.md) | ACID, `BEGIN`/`COMMIT`/`ROLLBACK`, isolation levels, read anomalies, MVCC, row locks (`FOR UPDATE SKIP LOCKED`), deadlocks | [Read Chapter 8](./ch08-transactions-and-concurrency.md) |
| 9 | [Python and PostgreSQL (with FastAPI)](./ch09-python-and-postgresql.md) | PEP 249, `psycopg` 3/`asyncpg`, PgBouncer, SQLAlchemy 2.0 `AsyncSession`, `selectinload`, N+1, Alembic, **FastAPI `Depends`** | [Read Chapter 9](./ch09-python-and-postgresql.md) |
| 10 | [MongoDB (with FastAPI)](./ch10-mongodb.md) | Document model, BSON, CRUD, operators, indexes (TTL/text), aggregation, embedding vs. referencing, PyMongo async, Beanie, **FastAPI** | [Read Chapter 10](./ch10-mongodb.md) |
| 11 | [Redis Fundamentals (with FastAPI)](./ch11-redis-fundamentals.md) | Architecture, strings/hashes/lists/sets/sorted sets/streams, TTL, RDB/AOF, cache-aside, Pub/Sub, Lua, locks, `redis-py`, Valkey, **FastAPI** | [Read Chapter 11](./ch11-redis-fundamentals.md) |

---

## Capstone Project

- [Phase 9 Capstone: Task Management Database Layer + Migrations + Redis Cache + FastAPI Ready](./capstone-project.md)
