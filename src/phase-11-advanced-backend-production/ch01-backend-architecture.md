# Chapter 1: Backend Architecture

> **Navigation:** [← Phase 10 Capstone](../phase-10-backend-frameworks/capstone-project.md) | [Phase 11 Home](./README.md) | [Chapter 2: Caching Engineering →](./ch02-caching-engineering.md)

---

## 1. Introduction

When you build your first FastAPI app, putting a few routes, Pydantic schemas, and SQLAlchemy queries into `main.py` feels fast and effortless. As the app grows to 50 endpoints, 15 database tables, 3 payment providers, and 4 developers working in the same repository, that simplicity turns into a tangle: changing how invoices are calculated accidentally breaks user sign-up, and nobody knows where business rules live.

Backend architecture is how you draw clear walls inside your system so teams can move quickly without stepping on each other's toes. In this chapter, you will learn how to structure FastAPI backends from a single-process **modular monolith** all the way to **microservices**, how **Clean / Hexagonal Architecture**, **Domain-Driven Design (DDD)**, and **CQRS** organize code inside each service, and how **API Gateways**, **BFFs**, and **sync/async communication** connect services together.

---

## 2. Prerequisites

- [Phase 10, Chapter 3: Dependency Injection, Middleware, and Lifecycle](../phase-10-backend-frameworks/ch03-dependency-injection-middleware-and-lifecycle.md) — `Annotated[..., Depends(...)]`, `lifespan`, and `APIRouter`.
- [Phase 10, Chapter 9: FastAPI Database Integration](../phase-10-backend-frameworks/ch09-fastapi-database-integration.md) — async SQLAlchemy sessions and repositories.
- [Phase 10, Chapter 12: Professional FastAPI Architecture](../phase-10-backend-frameworks/ch12-professional-fastapi-architecture.md) — basic service/repository separation and domain exceptions.

---

## 3. Simple Point-by-Point Explanations

### 3.1 Monoliths

**Everyday Analogy:** Think of a **food truck** where one person takes orders, grills burgers, packs fries, and handles cash in a single small kitchen. Everything is within arm's reach, there is zero coordination overhead between buildings, and you can start serving customers in an afternoon.

**Technical Definition:** A **monolith** is a single deployable application where all features (auth, billing, orders, notifications) live in one codebase, run in one process (for example, one Uvicorn/Gunicorn cluster), and share one database.

- **Pros:** Simple local development, single deployment pipeline, fast in-process function calls, ACID database transactions across features.
- **Cons:** When the codebase has no internal boundaries (a "Big Ball of Mud"), any module can import and mutate any other module's tables, making changes risky and deployments slow.

---

### 3.2 Modular Monoliths

**Everyday Analogy:** Think of a **well-organized department store** under one roof. Shoes, electronics, and groceries share the same building, security, and checkout infrastructure, but each department has its own manager, shelves, and inventory rules—electronics staff don't randomly rearrange the produce aisle.

**Technical Definition:** A **modular monolith** is still **one deployable FastAPI process and one database**, but the codebase is split into strict **domain modules** (e.g., `modules/users/`, `modules/orders/`, `modules/billing/`). Each module owns its own routers, services, domain models, and database tables, and communicates with other modules only through explicit public interfaces (or internal events), never by directly querying another module's private tables.

```text
app/
├── main.py                  # Mounts APIRouters from each module
├── shared/                  # Cross-cutting infra (DB engine, auth, logging)
└── modules/
    ├── users/               # router.py, service.py, models.py, public.py
    ├── orders/              # router.py, service.py, models.py, public.py
    └── billing/             # router.py, service.py, models.py, public.py
```

- **Why FastAPI shines here:** FastAPI's `APIRouter` and `Depends(...)` make mounting isolated modules into a single `FastAPI()` app natural, while keeping a single `uv` environment, single Docker image, and single Postgres instance.

---

### 3.3 Microservices

**Everyday Analogy:** Think of a **city block of independent shops**—a bakery, a butcher, and a bank. Each shop has its own building, its own staff, its own cash register, and its own hours. If the bakery's oven breaks, the bank stays open, but getting a sandwich delivered to the bank requires walking down the street (a network call) instead of reaching across a counter.

**Technical Definition:** **Microservices** split a backend into **independently deployable services**, each running in its own process/container with its **own private database** (database-per-service). Services talk over the network via HTTP/REST, gRPC, or message brokers (RabbitMQ/Kafka).

- **Pros:** Independent scaling (scale the video-transcoding service without scaling auth), independent deployments, fault isolation, team autonomy.
- **Cons:** Network latency and partial failures, distributed transactions (no cross-service SQL `JOIN` or `BEGIN...COMMIT`), complex observability (distributed tracing), and heavy DevOps overhead.

---

### 3.4 Service Boundaries

**Everyday Analogy:** Drawing **property lines** between neighbors. If you draw the fence right through the middle of a shared garage, both neighbors fight every time someone parks. If you draw it along natural boundaries (front yard vs. backyard), each neighbor operates independently.

**Technical Definition:** A **service boundary** (or module boundary in a modular monolith) defines **what data and business rules belong together** and what must cross an explicit API/event contract.

- **Good boundaries** follow business capabilities (e.g., *Identity*, *Catalog*, *Checkout*, *Fulfillment*) that change for different reasons and have high internal cohesion with low external coupling.
- **Bad boundaries** split tightly coupled workflows (e.g., `UserService` and `UserProfileService` making 5 synchronous calls to each other per request) or share a single database table across two services (a "distributed monolith"—the worst of both worlds).

---

### 3.5 Layered Architecture

**Everyday Analogy:** A **restaurant** with clear stations: the **waiter** (API/Presentation) takes your order and speaks your language; the **head chef** (Service/Business Logic) decides how the dish is prepared; the **pantry clerk** (Repository/Data Access) fetches ingredients from the fridge (Database). The waiter never walks into the fridge, and the pantry clerk never talks to customers.

**Technical Definition:** **Layered architecture** organizes code horizontally into distinct tiers where dependencies flow strictly downward:

1. **API / Transport Layer (`router.py`):** FastAPI routes, Pydantic request/response schemas, HTTP status codes, `Depends(...)` wiring. Zero SQL, zero business rules.
2. **Service / Business Layer (`service.py`):** Orchestrates use cases (e.g., `place_order`), enforces business invariants, coordinates transactions. Zero `HTTPException` or FastAPI imports.
3. **Data Access / Repository Layer (`repository.py`):** Translates domain operations into SQLAlchemy queries or external API calls.

- **Limitation:** In classic layered architecture, the Service layer often depends directly on SQLAlchemy models/sessions, tying business logic to the database library.

---

### 3.6 Clean and Hexagonal Architecture (Ports & Adapters in FastAPI)

**Everyday Analogy:** Think of a **universal power strip (Ports)** and **travel plug adapters (Adapters)**. Your laptop (Core Domain) doesn't care whether electricity comes from a US wall outlet, a European outlet, or a solar battery—as long as the adapter implements the standard plug interface.

**Technical Definition:** **Hexagonal Architecture** (also called **Ports & Adapters**) and **Clean Architecture** invert the dependency direction so that **business logic sits at the center and depends on nothing external** (not FastAPI, not SQLAlchemy, not Stripe).

- **Domain / Core:** Pure Python entities, value objects, and domain rules.
- **Ports (`Protocol` classes):** Abstract interfaces defined *by the core* describing what it needs (e.g., `OrderRepository(Protocol)`, `PaymentGateway(Protocol)`).
- **Adapters (Concrete implementations):**
  - *Driving (Inbound) Adapters:* FastAPI `APIRouter`, CLI commands, Celery/Arq workers—they *call* the application use cases.
  - *Driven (Outbound) Adapters:* `PostgresOrderRepository`, `StripePaymentGateway`, `RedisCacheAdapter`—they *implement* the Ports and are injected at runtime via FastAPI `Depends(...)`.

> **Deep Dive (Optional / Skim for Now):** In Python, `typing.Protocol` gives you structural subtyping ("duck typing with static type checking"). Your `OrderRepository` port doesn't need inheritance—any class with matching `async def get(...)` and `async def save(...)` methods satisfies it, making unit testing with an in-memory `FakeOrderRepository` trivial and fast (zero database needed).

---

### 3.7 Domain-Driven Design (DDD) Fundamentals

**Everyday Analogy:** Imagine a hospital. To the **Receptionist**, a "Patient" is a name, phone number, and insurance card. To the **Surgeon**, a "Patient" is blood type, allergies, and vitals. Same real-world person, different models in different rooms.

**Technical Definition:** **Domain-Driven Design (DDD)** is a set of modeling concepts for keeping complex business logic clear and bug-free:

- **Entity:** An object with a **unique identity (`id`)** that persists over time even if its attributes change (e.g., `Order(id=UUID(...), status="pending")` is still the same order after status becomes `"paid"`).
- **Value Object:** An immutable object defined **purely by its values**, with no identity (e.g., `Money(amount=Decimal("19.99"), currency="USD")` or `EmailAddress("a@b.com")`). Two `Money(10, "USD")` instances are equal and interchangeable.
- **Aggregate (and Aggregate Root):** A cluster of entities and value objects treated as a **single consistency unit** (e.g., an `Order` root containing `OrderLineItem`s). External code may only modify line items *through* `order.add_item(...)` so invariants (like "order total cannot be negative" or "cannot edit a shipped order") are always enforced.
- **Bounded Context:** An explicit boundary within which a domain model and vocabulary apply consistently (e.g., the *Billing* context has `Invoice` and `Payment`; the *Shipping* context has `Shipment` and `TrackingNumber`). A Bounded Context maps 1-to-1 to a modular monolith module or a microservice.

---

### 3.8 CQRS Awareness (Command Query Responsibility Segregation)

**Everyday Analogy:** Think of a **bank**. Writing a check or transferring money (**Command**) goes through strict fraud checks, balance validation, and ledger locking. Checking your balance or viewing a monthly statement (**Query**) just reads a fast, pre-formatted summary—it doesn't need the same heavy machinery.

**Technical Definition:** **CQRS** separates **Commands** (operations that *mutate* state and enforce domain invariants) from **Queries** (operations that *read* data without side effects).

- **Simple FastAPI CQRS (same DB):** Commands go through rich Domain Aggregates and Repositories; Queries bypass heavy domain objects and run a fast, lean SQL `SELECT` directly into a Pydantic read DTO (*Data Transfer Object*) (`OrderSummaryDTO`).
- **Full CQRS (separate stores):** Writes go to normalized Postgres; an async event updates a denormalized read view in Redis or Elasticsearch for sub-millisecond reads. Only adopt separate stores when read and write scaling/shapes diverge dramatically.

---

### 3.9 API Gateways and Backends for Frontends (BFFs)

**Everyday Analogy:**
- **API Gateway:** The **front desk security guard** of an office building. Every visitor enters through one door, shows their badge (JWT auth), gets rate-limited if they knock too fast, and is directed to the right floor (routing to `/users` or `/orders`).
- **BFF (Backend for Frontend):** A **personal concierge** tailored to one type of guest. The mobile app guest wants tiny, battery-friendly payloads combining 3 services in one call; the web admin dashboard guest wants huge paginated tables.

**Technical Definition:**
- **API Gateway:** A single entry point (e.g., Nginx, Kong, AWS API Gateway, Envoy) sitting in front of backend services handling TLS termination, rate limiting, auth token validation, request routing, and CORS.
- **Backend for Frontend (BFF):** A dedicated FastAPI service (e.g., `mobile-bff`, `web-bff`) that aggregates calls to downstream microservices and shapes responses specifically for one client type, preventing chatty mobile clients from making 8 round-trips per screen.

---

### 3.10 Communication Patterns: Sync HTTP/gRPC vs. Async Events/Queues

**Everyday Analogy:**
- **Synchronous (HTTP / gRPC):** A **phone call**. You dial, wait on the line until the other person answers, and if their line is busy or disconnected, your conversation fails immediately.
- **Asynchronous (Events / Queues):** Sending a **text message or parcel**. You drop it in the outbox and move on with your day. The recipient processes it when they're ready, and if they're temporarily offline, the post office holds it safely.

**Technical Definition:**
- **Sync HTTP/REST or gRPC (`httpx.AsyncClient`):** Caller blocks (awaits) until the callee responds. Best for immediate user-facing queries (e.g., "is this promo code valid right now?"). Risk: **cascading failures** if a downstream service is slow or down.
- **Async Events / Queues (RabbitMQ, Kafka, Redis/Celery):** Producer emits a command or event (`OrderPlaced`) to a broker and returns `202 Accepted` immediately. Best for side effects (emails, PDFs, analytics, inventory sync) and decoupling services.

---

### 3.11 Architecture Trade-Offs (Start with a Modular Monolith!)

**Everyday Analogy:** You don't buy a 18-wheeler fleet to deliver 10 pizzas a night—you start with one reliable car, and only split into regional hubs when order volume actually demands it.

**Technical Definition:** Every architectural boundary you cross **in-process** costs nanoseconds; every boundary you cross **over the network** costs milliseconds plus serialization, retries, circuit breakers, and distributed debugging.

| Dimension | Big Ball of Mud Monolith | Modular Monolith (FastAPI) | Microservices |
| :--- | :--- | :--- | :--- |
| **Initial Velocity** | Very High | High | Low (infra overhead) |
| **Long-Term Maintainability** | Poor | High | High (if boundaries are right) |
| **Deployment Complexity** | 1 unit | 1 unit | N units + orchestration |
| **Data Consistency** | Local ACID transactions | Local ACID transactions | Eventual consistency (Sagas — *multi-step compensating transactions*) |
| **Network Latency** | None | None | Every cross-service call |
| **Best Starting Point?** | Only throwaway prototypes | **Yes — 90% of projects** | Only when team/scale requires it |

**The Golden Rule:** Start with a **FastAPI Modular Monolith**. Because your modules already communicate through clean `Protocol` ports and domain events, extracting `modules/billing` into a standalone FastAPI microservice later is just swapping an in-process adapter for an HTTP/queue adapter!

---

## 4. Visual / Mental Model

### Modular Monolith vs. Microservices

```mermaid
flowchart LR
    subgraph MM["Modular Monolith (Single FastAPI Process)"]
        direction TB
        API1["FastAPI App + APIRouters"]
        M1["Orders Module (Port + Domain)"]
        M2["Billing Module (Port + Domain)"]
        DB1[("Single Postgres DB (Separate Schemas/Tables)")]
        API1 --> M1
        API1 --> M2
        M1 -->|"In-Process Port Call"| M2
        M1 --> DB1
        M2 --> DB1
    end

    subgraph MS["Microservices (Separate Processes & DBs)"]
        direction TB
        GW["API Gateway / BFF"]
        S1["Orders FastAPI Service"]
        S2["Billing FastAPI Service"]
        DB2[("Orders DB")]
        DB3[("Billing DB")]
        MQ["Message Broker (Events)"]
        GW --> S1
        GW --> S2
        S1 --> DB2
        S2 --> DB3
        S1 -->|"Async Event"| MQ
        MQ --> S2
    end
```

---

## 5. Complete Code Examples

### Example 1: Hexagonal Architecture (Ports & Adapters) in a FastAPI Modular Monolith

Notice how the **Domain** (`Order`, `Money`) and **Port** (`OrderRepository`, `PaymentGateway`) have **zero FastAPI or SQLAlchemy imports**. FastAPI (`router.py`) is just a driving adapter wired with `Annotated[..., Depends(...)]`.

```python
from dataclasses import dataclass, field
from decimal import Decimal
from typing import Annotated, Protocol
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field


# ============================================================
# 1. DOMAIN LAYER (Value Objects, Entities, Aggregate Root)
# ============================================================
@dataclass(frozen=True)
class Money:
    amount: Decimal
    currency: str = "USD"

    def __post_init__(self) -> None:
        if self.amount < Decimal("0"):
            raise ValueError("Money amount cannot be negative")

    def __add__(self, other: "Money") -> "Money":
        if self.currency != other.currency:
            raise ValueError("Cannot add different currencies")
        return Money(self.amount + other.amount, self.currency)


@dataclass(frozen=True)
class OrderLineItem:
    sku: str
    quantity: int
    unit_price: Money

    @property
    def subtotal(self) -> Money:
        return Money(self.unit_price.amount * self.quantity, self.unit_price.currency)


@dataclass
class Order:
    customer_id: UUID
    id: UUID = field(default_factory=uuid4)
    items: list[OrderLineItem] = field(default_factory=list)
    status: str = "pending"

    def add_item(self, sku: str, quantity: int, unit_price: Money) -> None:
        if self.status != "pending":
            raise ValueError("Cannot modify a non-pending order")
        if quantity <= 0:
            raise ValueError("Quantity must be positive")
        self.items.append(OrderLineItem(sku=sku, quantity=quantity, unit_price=unit_price))

    @property
    def total(self) -> Money:
        total = Money(Decimal("0"))
        for item in self.items:
            total = total + item.subtotal
        return total

    def mark_paid(self) -> None:
        if not self.items:
            raise ValueError("Cannot pay for an empty order")
        self.status = "paid"


# ============================================================
# 2. PORTS (Interfaces owned by the Application Core)
# ============================================================
class OrderRepository(Protocol):
    async def save(self, order: Order) -> None: ...
    async def get(self, order_id: UUID) -> Order | None: ...


class PaymentGateway(Protocol):
    async def charge(self, customer_id: UUID, amount: Money) -> bool: ...


# ============================================================
# 3. APPLICATION SERVICE (Use Cases — CQRS Command)
# ============================================================
class PlaceOrderService:
    def __init__(self, repo: OrderRepository, payments: PaymentGateway) -> None:
        self.repo = repo
        self.payments = payments

    async def execute(self, customer_id: UUID, sku: str, qty: int, price: Decimal) -> Order:
        order = Order(customer_id=customer_id)
        order.add_item(sku=sku, quantity=qty, unit_price=Money(price))
        charged = await self.payments.charge(customer_id, order.total)
        if not charged:
            raise RuntimeError("Payment declined")
        order.mark_paid()
        await self.repo.save(order)
        return order


# ============================================================
# 4. DRIVEN ADAPTERS (Infra implementations)
# ============================================================
class InMemoryOrderRepository:
    def __init__(self) -> None:
        self._store: dict[UUID, Order] = {}

    async def save(self, order: Order) -> None:
        self._store[order.id] = order

    async def get(self, order_id: UUID) -> Order | None:
        return self._store.get(order_id)


class FakeStripeGateway:
    async def charge(self, customer_id: UUID, amount: Money) -> bool:
        return amount.amount > Decimal("0")


_repo_singleton = InMemoryOrderRepository()


def get_order_repo() -> OrderRepository:
    return _repo_singleton


def get_payment_gateway() -> PaymentGateway:
    return FakeStripeGateway()


def get_place_order_service(
    repo: Annotated[OrderRepository, Depends(get_order_repo)],
    payments: Annotated[PaymentGateway, Depends(get_payment_gateway)],
) -> PlaceOrderService:
    return PlaceOrderService(repo=repo, payments=payments)


# ============================================================
# 5. DRIVING ADAPTER (FastAPI Router)
# ============================================================
class CreateOrderRequest(BaseModel):
    customer_id: UUID
    sku: str = Field(min_length=1)
    quantity: int = Field(gt=0)
    unit_price: Decimal = Field(gt=0)


class OrderResponse(BaseModel):
    order_id: UUID
    status: str
    total_amount: Decimal


router = APIRouter(prefix="/orders", tags=["orders"])


@router.post("/", response_model=OrderResponse, status_code=status.HTTP_201_CREATED)
async def create_order(
    payload: CreateOrderRequest,
    service: Annotated[PlaceOrderService, Depends(get_place_order_service)],
) -> OrderResponse:
    try:
        order = await service.execute(
            customer_id=payload.customer_id,
            sku=payload.sku,
            qty=payload.quantity,
            price=payload.unit_price,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=402, detail=str(exc)) from exc

    return OrderResponse(
        order_id=order.id,
        status=order.status,
        total_amount=order.total.amount,
    )
```

---

### Example 2: Simple CQRS Read Query + BFF Aggregation Pattern

In CQRS, a **Query** handler skips heavy domain aggregates and returns a lean read DTO. In a **BFF**, a FastAPI endpoint fans out concurrently with `asyncio.gather` to downstream services.

```python
import asyncio
from collections.abc import AsyncIterator
from decimal import Decimal
from typing import Annotated, Protocol
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends
from pydantic import BaseModel


# --- CQRS Read Model (Query side skips Domain Aggregate) ---
class OrderSummaryDTO(BaseModel):
    order_id: UUID
    status: str
    total_amount: Decimal


class OrderReadQueries(Protocol):
    async def list_recent_for_customer(self, customer_id: UUID) -> list[OrderSummaryDTO]: ...


# --- BFF Aggregation Endpoint (Mobile BFF) ---
class MobileDashboardResponse(BaseModel):
    user_name: str
    recent_orders: list[dict]
    unread_notifications: int


async def get_http_client() -> AsyncIterator[httpx.AsyncClient]:
    async with httpx.AsyncClient(timeout=2.0) as client:
        yield client


bff_router = APIRouter(prefix="/bff/mobile", tags=["bff"])


@bff_router.get("/dashboard/{user_id}", response_model=MobileDashboardResponse)
async def mobile_dashboard(
    user_id: UUID,
    client: Annotated[httpx.AsyncClient, Depends(get_http_client)],
) -> MobileDashboardResponse:
    # Fan-out concurrently to internal services (or module ports)
    user_req = client.get(f"http://users-svc/users/{user_id}")
    orders_req = client.get(f"http://orders-svc/orders?customer_id={user_id}&limit=5")
    notif_req = client.get(f"http://notif-svc/unread-count/{user_id}")

    user_resp, orders_resp, notif_resp = await asyncio.gather(
        user_req, orders_req, notif_req
    )
    user_resp.raise_for_status()
    orders_resp.raise_for_status()
    notif_resp.raise_for_status()

    return MobileDashboardResponse(
        user_name=user_resp.json()["name"],
        recent_orders=orders_resp.json()["items"],
        unread_notifications=notif_resp.json()["count"],
    )
```

---

## 6. Common Beginner Mistakes

1. **Jumping to Microservices on Day 1:** Splitting a 3-person startup app into 10 microservices before you even understand your domain boundaries creates massive DevOps and debugging pain. Start with a **modular monolith**.
2. **Distributed Monolith (Shared Database Across Services):** Having two microservices read and write the exact same Postgres tables. Now neither service can change a column without breaking the other.
3. **Leaking FastAPI / SQLAlchemy into Domain Logic:** Raising `HTTPException(404)` inside `service.py` or passing `Session` directly into domain entities makes your business logic impossible to reuse in Celery/Arq workers or CLI scripts.
4. **Anemic Domain Models:** Putting all logic in giant 800-line `service.py` functions while `Order` is just a dumb dictionary/dataclass with no invariant checks (`mark_paid()`, `add_item()`).
5. **Chained Synchronous Calls:** Service A calls B, which calls C, which calls D synchronously over HTTP. If each service has 99% uptime, 4 chained calls drop combined availability and multiply tail latency.

---

## 7. Real-World Usage

- **Shopify & Instagram (Early/Mid Scale):** Ran massive, well-structured monoliths/modular monoliths serving millions of requests before selectively extracting hot services (like media processing or search).
- **FastAPI in Production:** Most high-performing FastAPI teams organize a single repository into `src/app/modules/<bounded_context>/` with `router.py`, `schemas.py`, `service.py`, `domain.py`, and `repository.py`, backed by `Annotated[..., Depends(...)]` for swapping real Postgres/Stripe adapters with fast in-memory fakes in `pytest`.
- **BFFs at Netflix / SoundCloud:** Dedicated BFFs per client platform (iOS, Android, Web) keep mobile payloads small and shield clients from internal microservice refactors.

---

## 8. Quick Cheat Sheet

| Concept | One-Line Summary | When to Use |
| :--- | :--- | :--- |
| **Monolith** | 1 codebase, 1 process, 1 DB | Small apps, prototypes |
| **Modular Monolith** | 1 process & DB, strict domain modules | **Default choice** for most FastAPI backends |
| **Microservices** | N processes, N private DBs, network calls | Large teams, independent scaling/deploys |
| **Layered Architecture** | Router → Service → Repository | Simple CRUD apps |
| **Hexagonal (Ports & Adapters)** | Core domain + `Protocol` ports + swapped adapters | Complex business rules, easy testing |
| **DDD (Entity / VO / Aggregate)** | Identity vs. value vs. consistency boundary | Rich domains (fintech, e-commerce, bookings) |
| **CQRS** | Separate Write Commands from Read Queries | Complex writes + fast/custom read views |
| **API Gateway / BFF** | Edge auth/routing / client-tailored aggregator | Multiple services or diverse client apps |
| **Sync vs. Async** | Immediate answer (HTTP/gRPC) vs. decoupled work (Queues) | Queries = Sync; Side effects = Async |

---

## 9. Practice Exercises

1. **Refactor to Modular Monolith:** Take a flat FastAPI project (`models.py`, `routes.py`, `services.py`) with users and invoices, and reorganize it into `modules/users/` and `modules/invoices/` where `invoices` only calls a `UserLookupPort` (`Protocol`) instead of importing `users/models.py`.
2. **Build a Value Object:** Write an immutable `EmailAddress` or `DateRange` dataclass in Python that validates its invariants in `__post_init__` and raises `ValueError` on invalid input.
3. **Swap Adapters with `Depends`:** Using Example 1 above, write a `pytest` test that overrides `get_payment_gateway` via `app.dependency_overrides` to simulate a declined payment and verifies the FastAPI endpoint returns `402`.

---

## 10. Mastery Checkpoint

Before moving on, make sure you can answer:

- [ ] Why is a **modular monolith** usually a better starting point than microservices?
- [ ] What is a **distributed monolith**, and why should you avoid it?
- [ ] In **Hexagonal Architecture**, what is a **Port** vs. an **Adapter**, and how does FastAPI's `Depends(...)` wire them together?
- [ ] What is the difference between a DDD **Entity**, **Value Object**, **Aggregate**, and **Bounded Context**?
- [ ] When should you choose **synchronous HTTP/gRPC** vs. **asynchronous events/queues**?

---

> **Next:** [Chapter 2: Caching Engineering →](./ch02-caching-engineering.md)
