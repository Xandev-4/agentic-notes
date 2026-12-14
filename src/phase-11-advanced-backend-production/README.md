# Phase 11: Advanced Backend and Production Engineering (FastAPI Stack)

**Goal:** Learn to build reliable, scalable, observable, containerized **FastAPI** production services — covering distributed architecture, caching, Celery/Arq background jobs, real-time WebSockets/SSE, RabbitMQ/Kafka messaging, Docker, AWS/Nginx deployment, OpenTelemetry, and load testing.

> **100% FastAPI Focus:** Every API integration, worker trigger, WebSocket backplane, middleware, Dockerfile, and observability snippet in this phase uses **FastAPI** + **Uvicorn** + **Async Python** (using `uv` and `Annotated[..., Depends(...)]`).

---

## Chapters

| # | Chapter | What You'll Learn | Notes |
| :---: | :--- | :--- | :--- |
| 1 | [Backend Architecture](./ch01-backend-architecture.md) | Monoliths vs. modular monoliths vs. microservices, DDD, CQRS, API gateways/BFFs, sync/async communication | [Read Chapter 1](./ch01-backend-architecture.md) |
| 2 | [Caching Engineering](./ch02-caching-engineering.md) | Cache-aside, read/write-through, write-behind, TTL, invalidation, stampedes, `redis.asyncio`, `cachetools`, CDNs | [Read Chapter 2](./ch02-caching-engineering.md) |
| 3 | [Background Jobs with Celery and Friends](./ch03-background-jobs-with-celery-and-friends.md) | Task queues, Celery (`acks_late`, retries, Beat, chains/chords), Flower, Arq/Dramatiq/Taskiq, Temporal, FastAPI enqueueing | [Read Chapter 3](./ch03-background-jobs-with-celery-and-friends.md) |
| 4 | [Real-Time Systems (FastAPI)](./ch04-real-time-systems.md) | FastAPI/Starlette WebSockets, `python-socketio`, rooms/namespaces, auth, Redis Pub/Sub, sticky sessions, presence, SSE, backpressure | [Read Chapter 4](./ch04-real-time-systems.md) |
| 5 | [Messaging Systems](./ch05-messaging-systems.md) | Queues vs. Pub/Sub, RabbitMQ (`aio-pika`), Kafka (`aiokafka`), delivery guarantees, Outbox pattern, consumer groups, Avro/Protobuf | [Read Chapter 5](./ch05-messaging-systems.md) |
| 6 | [Distributed Systems Fundamentals](./ch06-distributed-systems-fundamentals.md) | Partial failures, CAP theorem, replication/partitioning, eventual consistency, distributed locks, idempotency, `tenacity`, `pybreaker`, bulkheads | [Read Chapter 6](./ch06-distributed-systems-fundamentals.md) |
| 7 | [Docker and Containers](./ch07-docker-and-containers.md) | VMs vs. containers, Dockerfiles, layer caching, Compose, healthchecks, multi-stage `uv` builds, slim vs. Alpine, non-root, PID 1 | [Read Chapter 7](./ch07-docker-and-containers.md) |
| 8 | [Deployment and Infrastructure](./ch08-deployment-and-infrastructure.md) | Linux/`systemd`, `gunicorn`+`uvicorn-worker`, Nginx, HTTPS, AWS (`boto3` S3/RDS), CI/CD, Serverless/PaaS/Kubernetes awareness | [Read Chapter 8](./ch08-deployment-and-infrastructure.md) |
| 9 | [Observability and Reliability](./ch09-observability-and-reliability.md) | `structlog`, `prometheus-client`, OpenTelemetry tracing, Grafana, `/healthz`/`/readyz`, Sentry, SLIs/SLOs, `py-spy` | [Read Chapter 9](./ch09-observability-and-reliability.md) |
| 10 | [Performance and Scaling](./ch10-performance-and-scaling.md) | Profiling, Locust & k6 load testing, latency/throughput, loop lag, pooling, horizontal scaling, GIL worker counts, DB optimization | [Read Chapter 10](./ch10-performance-and-scaling.md) |

---

## Capstone Project

- [Phase 11 Capstone: Containerized FastAPI + Postgres + Redis + Celery + WebSockets + OTel Stack](./capstone-project.md)
