# Chapter 5: Messaging Systems

> **Navigation:** [← Chapter 4: Real-Time Systems (FastAPI)](./ch04-real-time-systems.md) | [Phase 11 Home](./README.md) | [Chapter 6: Distributed Systems Fundamentals →](./ch06-distributed-systems-fundamentals.md)

---

## 1. Introduction

In Chapter 4, we pushed live events to users. Now imagine your FastAPI backend handles an e-commerce checkout: when a user clicks **"Pay"**, your API needs to charge the card, deduct inventory, send a receipt email, update analytics, and notify the warehouse. If your FastAPI endpoint tries to do all five synchronously, the user waits 8 seconds—and if the email server hiccups, the whole request crashes.

**Messaging systems** decouple services so FastAPI can record what happened (*"Order #42 placed"*) and immediately return `202 Accepted` while downstream services react reliably and independently.

In this chapter, you'll learn:
- **Message Queues vs. Pub/Sub** (and when to use each).
- **RabbitMQ** (`pika`, `aio-pika`, `kombu`)—exchanges, routing keys, bindings, and queues.
- **Apache Kafka** (`confluent-kafka`, `aiokafka`)—topics, partitions, offsets, and append-only logs.
- **Event-driven architecture**, **delivery guarantees** (at-most-once, at-least-once, exactly-once), and why **at-least-once + idempotent consumers** is the real-world gold standard.
- **The Transactional Outbox Pattern** in Postgres + FastAPI, **per-key ordering**, **consumer groups**, **Redis Streams & NATS**, and **schema evolution with Avro & Protobuf**.

---

## 2. Prerequisites

Before diving in, make sure you are familiar with:
- **Async Python & FastAPI `lifespan`** ([Phase 4](../phase-04-concurrency-parallelism-asyncio/README.md), [Phase 10, Chapter 3](../phase-10-backend-frameworks/ch03-dependency-injection-middleware-and-lifecycle.md)).
- **Background jobs vs. event brokers** ([Chapter 3: Background Jobs with Celery and Friends](./ch03-background-jobs-with-celery-and-friends.md)).
- **PostgreSQL transactions** ([Phase 9](../phase-09-sql-database-engineering/README.md)).

To run the async FastAPI examples in this chapter, install:

```bash
uv add fastapi "uvicorn[standard]" aio-pika aiokafka redis
```

---

## 3. Simple Point-by-Point Explanations

### 3.1 Message Queues vs. Pub/Sub

* **Analogy:**
  * A **Message Queue** is like **handing a task slip to a line of cashiers**: each slip is picked up by **one** cashier, processed, and then thrown away.
  * **Pub/Sub** (Publish/Subscribe) is like a **megaphone announcement**: the speaker announces *"Order #42 paid!"* once, and *every* interested department (Billing, Email, Analytics) hears it and acts independently.
* **Exact Definition:**
  * **Message Queue (Point-to-Point):** A producer sends a command/job to a queue; competing consumers pull messages so each message is processed **once** by one worker.
  * **Pub/Sub (Broadcast/Event Fan-out):** A publisher emits an event to a topic/exchange; multiple independent subscriber groups each receive their own copy of every event.

### 3.2 RabbitMQ Fundamentals (`pika`, `aio-pika`, `kombu`)

* **Analogy:** RabbitMQ is a **smart post office sorting room**:
  * You never drop a letter directly into a recipient's mailbox (**Queue**). Instead, you hand it to a mail sorter (**Exchange**) with an address label (**Routing Key**).
  * The sorter checks its sorting rules (**Bindings**) to decide which mailboxes (**Queues**) get a copy.
* **Exact Definition:**
  * **Exchange:** Receives messages from producers and routes them to queues based on type: `direct` (exact routing key match), `topic` (wildcard patterns like `order.*.created`), `fanout` (broadcast to all bound queues), or `headers`.
  * **Queue:** Stores messages until a consumer acknowledges (`ack`) them; once acked, the message is deleted from RabbitMQ.
  * **Python libraries:** `pika` (classic synchronous AMQP client), `aio-pika` (native `asyncio` client—best for FastAPI!), and `kombu` (Celery's messaging abstraction supporting RabbitMQ/Redis).

### 3.3 Kafka Fundamentals (`confluent-kafka`, `aiokafka`)

* **Analogy:** If RabbitMQ is a post office that shreds letters after delivery, **Kafka** is a **numbered, append-only ledger book** (like a bank statement). New events are written at the end; readers don't erase lines—they just remember which page and line number (**Offset**) they read last. That means a new analytics service can join next month and read the ledger from Page 1!
* **Exact Definition:**
  * **Topic:** A named stream of events (e.g., `orders.events`).
  * **Partition:** A topic is split into ordered, append-only log files called partitions (`0, 1, 2...`) for horizontal scaling.
  * **Offset:** A monotonically increasing integer ID (`0, 1, 2...`) for each record within a partition. Consumers commit offsets to track progress.
  * **Python libraries:** `confluent-kafka` (C-based `librdkafka` wrapper, ultra-fast) and `aiokafka` (native `asyncio` client—ergonomic for FastAPI `async def` endpoints).

### 3.4 Event-Driven Architecture (EDA)

* **Analogy:** Instead of a micromanaging boss calling 5 people in order (*"Hey Email, send mail! Hey Inventory, deduct stock!"*), the checkout service simply rings a bell and posts *"Order #42 Placed"* on the bulletin board. Anyone who cares reacts on their own schedule.
* **Exact Definition:** An architectural pattern where services communicate by producing and consuming **immutable facts (events)** about state changes rather than making synchronous RPC/HTTP calls. It reduces coupling and improves fault isolation: if the Email service is down for 10 minutes, orders still succeed and emails catch up once it restarts.

### 3.5 Delivery Guarantees (At-Most-Once, At-Least-Once, Exactly-Once)

* **Analogy:**
  * **At-most-once:** Tossing a postcard into the wind—fast, never duplicates, might get lost (**0 or 1 times**).
  * **At-least-once:** Calling until someone picks up—guaranteed to arrive, but if the line drops before they say *"Got it!"*, you might call twice (**1 or more times**).
  * **Exactly-once:** A mythical unicorn across two separate networks—you can't truly prevent a retry after a network timeout, *unless* the receiver ignores duplicates.
* **Exact Definition:**
  * **At-most-once:** Producer doesn't retry, or consumer `ack`s *before* processing. Risk of data loss.
  * **At-least-once:** Producer retries until broker acks; consumer `ack`s *after* processing. Risk of duplicate processing.
  * **Exactly-once:** Brokers like Kafka offer "exactly-once semantics" (EOS) *only inside Kafka-to-Kafka pipelines* (idempotent producer + transactional writes). Once your FastAPI consumer writes to Postgres or calls Stripe, end-to-end exactly-once is impossible—so **at-least-once delivery + idempotent consumers** is the real-world gold standard!

### 3.6 The Outbox Pattern

* **Analogy:** Suppose you save *"Order #42"* in your Postgres notebook, and then try to shout *"Order #42!"* to Kafka—but the power flickers right between the two steps. Now Postgres has the order, and Kafka knows nothing! The **Outbox Pattern** solves this: you write the order *and* a sticky note (*"Tell Kafka about Order #42"*) in the **same Postgres notebook transaction**, and a reliable courier reads the sticky notes and delivers them to Kafka.
* **Exact Definition:** Solving the **dual-write problem** (atomically updating a database and publishing an event) by inserting the event into an `outbox_events` table inside the **same ACID database transaction** as your business data. A background relay worker (or Change Data Capture tool like Debezium) polls unpublished rows, publishes them to RabbitMQ/Kafka, and marks them `published_at`.

### 3.7 Ordering (Per-Partition / Per-Key Ordering)

* **Analogy:** If you send `"Create User"` and `"Delete User"` into two separate checkout lanes, `"Delete User"` might finish first! To guarantee order, every event for the same user must go into the **same lane**.
* **Exact Definition:** Distributed brokers cannot guarantee global ordering across all partitions at scale. Instead, Kafka guarantees **strict FIFO ordering within a single partition**. By setting the message **partition key** (e.g., `key=order_id` or `user_id`), all events for that entity hash to the same partition and arrive in exact order.

### 3.8 Consumer Groups

* **Analogy:** A team of 3 movers unloading a 3-lane highway (**3 partitions**). Each mover takes 1 lane so they don't duplicate work. Meanwhile, a *second* team (Analytics) can also watch all 3 lanes independently!
* **Exact Definition:** A **Consumer Group** is a set of consumer instances sharing a `group_id`. Within one group, each partition is assigned to **at most one** consumer (giving horizontal scale). Across *different* groups (`billing-group` vs. `analytics-group`), every group receives all messages (giving Pub/Sub). Note: max parallelism in a group equals the number of partitions!

### 3.9 Redis Streams and NATS Awareness

* **Redis Streams (`XADD`, `XREADGROUP`, `XACK`):** If you already run Redis for caching/WebSockets and don't want the operational overhead of Kafka/RabbitMQ, Redis Streams gives you an append-only log with consumer groups and acknowledgements right inside Redis.
* **NATS / NATS JetStream:** An ultra-lightweight, cloud-native messaging system written in Go—sub-millisecond latency, tiny memory footprint, great for microservices RPC and edge IoT, with JetStream adding persistence and replay.

### 3.10 Schema Evolution with Avro and Protobuf

* **Analogy:** Changing a JSON field from `price: 10` to `price_cents: 1000` without telling consumers breaks their code at 3 AM. **Schema Registry + Avro/Protobuf** is like a strict **contract inspector** at the post office that rejects any envelope whose format breaks older readers.
* **Exact Definition:**
  * **Protobuf & Avro:** Compact binary serialization formats (much smaller and faster than JSON) with explicit `.proto` or `.avsc` schemas.
  * **Schema Registry:** Stores versioned schemas and enforces compatibility rules:
    * **Backward compatible:** New consumers can read old data (e.g., adding an optional field with a default).
    * **Forward compatible:** Old consumers can read new data (e.g., ignoring newly added fields).
    * **Full compatibility:** Both backward and forward compatible.

---

## 4. How It Works Under the Hood

### RabbitMQ Exchange vs. Kafka Partitioned Log + Transactional Outbox

```mermaid
flowchart TB
    subgraph Outbox["1. Transactional Outbox (FastAPI + Postgres)"]
        API["FastAPI POST /orders"] -->|Single ACID TX| DB[("Postgres: orders + outbox_events")]
        Relay["Outbox Relay Worker"] -->|Poll unpublished| DB
    end

    subgraph RMQ["2a. RabbitMQ (Smart Broker, Deletes on Ack)"]
        Ex["Topic Exchange (orders)"] -->|key: order.created| Q1["Queue: email_jobs"]
        Ex -->|key: order.*| Q2["Queue: warehouse_jobs"]
    end

    subgraph Kafka["2b. Kafka (Dumb Broker, Append-Only Log)"]
        Topic["Topic: orders.events"]
        P0["Partition 0 (key=user_1): 0, 1, 2"]
        P1["Partition 1 (key=user_2): 0, 1"]
        Topic --> P0
        Topic --> P1
        CG1["Consumer Group: billing (commits offsets)"]
        P0 --> CG1
        P1 --> CG1
    end

    Relay -->|Publish| Ex
    Relay -->|Produce| Topic
```

> **Deep Dive (Optional / Skim for Now):** Notice the fundamental trade-off: **RabbitMQ** tracks per-message delivery state in memory/disk and deletes messages once acked, making it great for complex routing and per-message TTLs/DLQs, but harder to replay history. **Kafka** keeps an immutable sequential disk log (using OS page cache + zero-copy `sendfile`), so consumers can rewind offsets and replay days of events at gigabytes per second without slowing down the broker.

---

## 5. Step-by-Step Code Examples

### Example 1: FastAPI + RabbitMQ (`aio-pika`) Publisher & Consumer

This example shows a `Topic` exchange routing `order.created` events to a durable queue, with manual `ack()` only *after* processing succeeds.

```python
from __future__ import annotations

import asyncio
import json
from contextlib import asynccontextmanager
from typing import Annotated

import aio_pika
from fastapi import Depends, FastAPI
from pydantic import BaseModel


RABBIT_URL = "amqp://guest:guest@localhost:5672/"


class OrderCreated(BaseModel):
    order_id: str
    user_id: str
    amount_cents: int


@asynccontextmanager
async def lifespan(app: FastAPI):
    connection = await aio_pika.connect_robust(RABBIT_URL)
    channel = await connection.channel()
    exchange = await channel.declare_exchange(
        "orders", aio_pika.ExchangeType.TOPIC, durable=True
    )
    app.state.rmq_conn = connection
    app.state.rmq_exchange = exchange
    try:
        yield
    finally:
        await connection.close()


app = FastAPI(title="FastAPI + RabbitMQ", lifespan=lifespan)


def get_exchange() -> aio_pika.abc.AbstractExchange:
    return app.state.rmq_exchange


@app.post("/orders", status_code=202)
async def place_order(
    order: OrderCreated,
    exchange: Annotated[aio_pika.abc.AbstractExchange, Depends(get_exchange)],
) -> dict[str, str]:
    message = aio_pika.Message(
        body=order.model_dump_json().encode("utf-8"),
        delivery_mode=aio_pika.DeliveryMode.PERSISTENT,
        content_type="application/json",
    )
    await exchange.publish(message, routing_key="order.created")
    return {"status": "queued", "order_id": order.order_id}


async def run_email_consumer() -> None:
    """Standalone async consumer worker with manual ack (at-least-once)."""
    connection = await aio_pika.connect_robust(RABBIT_URL)
    async with connection:
        channel = await connection.channel()
        await channel.set_qos(prefetch_count=10)
        exchange = await channel.declare_exchange(
            "orders", aio_pika.ExchangeType.TOPIC, durable=True
        )
        queue = await channel.declare_queue("email_receipts", durable=True)
        await queue.bind(exchange, routing_key="order.*")

        async with queue.iterator() as queue_iter:
            async for message in queue_iter:
                async with message.process():  # Auto-acks on clean exit, nacks on exception
                    payload = json.loads(message.body.decode("utf-8"))
                    print(f"Sending receipt for order {payload['order_id']}")
                    await asyncio.sleep(0.05)
```

### Example 2: FastAPI + Kafka (`aiokafka`) Producer with Partition Key & Consumer Group

Setting `key=order.user_id.encode()` guarantees that all events for the same user land in the **same partition** in exact chronological order.

```python
from __future__ import annotations

import json
from contextlib import asynccontextmanager
from typing import Annotated

from aiokafka import AIOKafkaConsumer, AIOKafkaProducer
from fastapi import Depends, FastAPI
from pydantic import BaseModel


KAFKA_BOOTSTRAP = "localhost:9092"
TOPIC_NAME = "orders.events"


class OrderEvent(BaseModel):
    event_id: str
    order_id: str
    user_id: str
    status: str


@asynccontextmanager
async def lifespan(app: FastAPI):
    producer = AIOKafkaProducer(
        bootstrap_servers=KAFKA_BOOTSTRAP,
        acks="all",  # Wait for all in-sync replicas before confirming
    )
    await producer.start()
    app.state.kafka_producer = producer
    try:
        yield
    finally:
        await producer.stop()


app = FastAPI(title="FastAPI + Kafka", lifespan=lifespan)


def get_producer() -> AIOKafkaProducer:
    return app.state.kafka_producer


@app.post("/events/orders", status_code=202)
async def emit_order_event(
    event: OrderEvent,
    producer: Annotated[AIOKafkaProducer, Depends(get_producer)],
) -> dict[str, str]:
    await producer.send_and_wait(
        TOPIC_NAME,
        key=event.user_id.encode("utf-8"),  # Preserves per-user ordering!
        value=event.model_dump_json().encode("utf-8"),
    )
    return {"status": "published", "event_id": event.event_id}


async def consume_orders_group() -> None:
    """Consumer group worker committing offsets only after idempotent processing."""
    consumer = AIOKafkaConsumer(
        TOPIC_NAME,
        bootstrap_servers=KAFKA_BOOTSTRAP,
        group_id="billing-service-group",
        enable_auto_commit=False,  # Manual commit for at-least-once safety
        auto_offset_reset="earliest",
    )
    await consumer.start()
    try:
        async for msg in consumer:
            data = json.loads(msg.value.decode("utf-8"))
            print(f"Partition {msg.partition} offset {msg.offset}: {data['order_id']}")
            # Process idempotently here, then commit offset:
            await consumer.commit()
    finally:
        await consumer.stop()
```

### Example 3: The Transactional Outbox Pattern (FastAPI + SQL/Async Pattern)

Instead of calling `producer.send_and_wait(...)` inside the HTTP handler (which risks a dual-write split-brain (*two systems disagreeing on whether a write succeeded*) if Kafka is down or the app crashes after `COMMIT`), write to `outbox_events` in the **same transaction**.

```python
import json
import uuid
from dataclasses import dataclass, field


@dataclass
class FakeAsyncDBSession:
    """Minimal stand-in for an async SQLAlchemy/psycopg transaction."""

    orders: list[dict] = field(default_factory=list)
    outbox: list[dict] = field(default_factory=list)

    async def commit(self) -> None:
        pass


async def create_order_with_outbox(
    db: FakeAsyncDBSession, user_id: str, total_cents: int
) -> str:
    order_id = str(uuid.uuid4())
    event_id = str(uuid.uuid4())

    # Both inserts happen in ONE atomic database transaction
    db.orders.append({"id": order_id, "user_id": user_id, "total_cents": total_cents})
    db.outbox.append(
        {
            "id": event_id,
            "aggregate_id": user_id,
            "event_type": "order.created",
            "payload": json.dumps({"order_id": order_id, "total_cents": total_cents}),
            "published": False,
        }
    )
    await db.commit()
    return order_id


async def relay_outbox_batch(db: FakeAsyncDBSession, publish_fn) -> int:
    """Relay worker: polls unpublished outbox rows, publishes, and marks published."""
    sent = 0
    for row in db.outbox:
        if row["published"]:
            continue
        await publish_fn(key=row["aggregate_id"], value=row["payload"])
        row["published"] = True
        sent += 1
    await db.commit()
    return sent
```

---

## 6. Common Beginner Mistakes

1. **Dual-writing to Postgres and Kafka/RabbitMQ without an Outbox:** Saving to Postgres and then calling `await producer.send(...)` will eventually leave Postgres and Kafka out of sync when a network blip or pod crash hits between the two calls.
2. **Enabling `enable_auto_commit=True` in Kafka:** Auto-commit marks offsets as read on a timer *even if your Python worker hasn't finished processing them yet*. If the worker crashes, those messages are silently lost. Use `enable_auto_commit=False` and commit *after* processing.
3. **Omitting the partition key in Kafka:** Without a `key`, Kafka round-robins messages across partitions—meaning `"OrderCancelled"` can be processed before `"OrderCreated"`.
4. **Assuming "exactly-once" means no duplicate side effects:** Even with Kafka EOS, an external HTTP call or Postgres write can still run twice on a retry. Always make consumers **idempotent** (e.g., store `processed_event_ids` in Postgres with a `UNIQUE` constraint).
5. **Deploying 10 consumer pods for a 3-partition Kafka topic:** 7 of your 10 pods will sit completely idle because a partition can only be read by one consumer per group.

---

## 7. Real-World Usage

| System | Sweet Spot | Avoid When |
| :--- | :--- | :--- |
| **RabbitMQ (`aio-pika`)** | Complex routing (`topic`/`headers`), per-message TTL/DLQ, task queues | You need multi-terabyte event retention and historical replay. |
| **Kafka (`aiokafka`)** | High-throughput event streaming, audit logs, CDC, multiple independent consumer groups | You have tiny volume and don't want to operate Kafka clusters (use Redis Streams instead). |
| **Redis Streams** | Lightweight event logs/groups when Redis is already in your FastAPI stack | You need massive disk-backed retention beyond Redis RAM limits. |
| **NATS JetStream** | Ultra-low-latency microservice RPC and lightweight edge/cloud messaging | You need Kafka's ecosystem of connectors (Kafka Connect, Flink). |

---

## 8. Quick Cheat Sheet

| Concept | Key Fact |
| :--- | :--- |
| **Queue vs. Pub/Sub** | Queue = 1 message -> 1 worker; Pub/Sub = 1 event -> N subscriber groups. |
| **RabbitMQ flow** | Producer -> Exchange (routing key + bindings) -> Queue -> Consumer (`ack` deletes). |
| **Kafka flow** | Producer (partition key) -> Topic Partition (append-only log) -> Consumer Group (commits offset). |
| **Gold-standard delivery** | **At-least-once + idempotent consumer** (never rely on raw "exactly-once" across DBs). |
| **Dual-write fix** | **Transactional Outbox** table in the same Postgres transaction + relay worker/Debezium. |
| **Ordering rule** | Strict FIFO only *within* a partition -> set `key=entity_id`. |
| **Schema evolution** | Avro/Protobuf + Schema Registry (backward = new reads old; forward = old reads new). |

---

## 9. Practice Exercises

1. **Idempotent Consumer:** Write an `async def process_event(db, event_id: str, payload: dict)` function that inserts `event_id` into a `processed_events` table (`ON CONFLICT DO NOTHING`) inside the same Postgres transaction as the business update so duplicate deliveries are safely ignored.
2. **Dead-Letter Queue (DLQ) in `aio-pika`:** Modify Example 1 so `email_receipts` declares `x-dead-letter-exchange="orders.dlx"` and routes failed messages after 3 retries to a `email_receipts.dlq` queue.
3. **Redis Streams Mini-Lab:** Using `redis.asyncio`, write a FastAPI endpoint `POST /stream-events` calling `XADD mystream * event ...` and a worker using `XREADGROUP` + `XACK`.

---

## 10. Mastery Checkpoint

- [ ] Can I explain the difference between a message queue and Pub/Sub using an everyday analogy?
- [ ] Do I know how RabbitMQ exchanges, routing keys, bindings, and queues work together?
- [ ] Can I explain Kafka topics, partitions, offsets, and why consumer group parallelism is capped by partition count?
- [ ] Do I understand why **at-least-once + idempotent consumers** is the real-world gold standard over "exactly-once"?
- [ ] Can I implement the Transactional Outbox pattern to prevent dual-write bugs in FastAPI?
- [ ] Do I know how partition keys preserve ordering and how Avro/Protobuf Schema Registry prevents breaking changes?

---

> **Next:** [Chapter 6: Distributed Systems Fundamentals →](./ch06-distributed-systems-fundamentals.md)
