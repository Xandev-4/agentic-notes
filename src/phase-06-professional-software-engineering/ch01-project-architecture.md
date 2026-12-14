# Chapter 1: Project Architecture

> **Navigation:** [← Phase 5 Capstone](../phase-05-type-hints-runtime-validation/capstone-project.md) | [Phase 6 Home](./README.md) | [Chapter 2: Dependency Management and Packaging →](./ch02-dependency-management-and-packaging.md)

---

## 1. Introduction

Imagine trying to cook a five-course dinner in a studio apartment where your stove, bed, laundry machine, and dining table are all crammed onto the same countertop. At first—when you are only making toast—it feels fast and convenient because everything is within arm's reach. By the time you are hosting twelve guests, you are chopping onions next to clean socks, spilling soup on your laptop, and nobody else can help in the kitchen without bumping into you.

Many Python projects start the same way: a single `app.py` file with 80 lines of code that reads environment variables, connects to PostgreSQL, parses HTTP requests, calculates discounts, and sends emails. For a weekend prototype, a single file is wonderful. For a production backend that lives for years and is touched by a team, cramming everything together turns every small change into a risky game of Jenga.

**Project architecture** is simply how you organize your files, modules, and responsibilities so that your codebase stays easy to understand, test, and change as it grows.

By the end of this chapter, you will clearly understand:
- **Single-file vs. multi-module applications** and when to split code.
- **Separation of concerns** and why mixing responsibilities slows teams down.
- **Layered architecture** and the **dependency rule** (what is allowed to import what).
- **Domain logic** vs. **infrastructure logic** (the restaurant kitchen vs. the dining room).
- **Configuration boundaries** (keeping `os.environ` and settings out of business rules).
- **Project directory design (`src` layout)** and why `src/` prevents accidental import bugs.
- **Avoiding tightly coupled code** and an introduction to **dependency inversion** (`Protocol`).
- **Avoiding circular imports through architecture** rather than `TYPE_CHECKING` band-aids.
- **`__init__.py` re-exports** and their real-world trade-offs.
- **Package vs. module granularity** (when to keep a file vs. create a directory).
- **Ports and adapters (hexagonal architecture)** awareness as a clean mental model.

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **Functions, classes, and modules** (Phase 1 & Phase 2) — importing from `.py` files and packages.
- **`Protocol` and structural subtyping** (Phase 5, Chapter 3) — defining interfaces without inheritance.
- **`@dataclass` and Pydantic models** (Phase 5, Chapters 6–7) — representing structured data cleanly.
- **Virtual environments and editable installs** (Phase 0) — running `python -m ...` and `pytest` from your project root.

---

## 3. Simple Point-by-Point Explanations

### 3.1 Single-File vs. Multi-Module Applications

**Everyday Analogy: A Food Truck vs. A Full Restaurant**
A **food truck** has one tiny counter where the same person takes orders, grills burgers, and hands out napkins. It is cheap, fast to launch, and perfect for a single menu item. A **full restaurant** has a host stand, a prep station, a hot line, a dish pit, and a back office—each with its own space and tools.

In Python:
- **Single-file application (`app.py` / `script.py`):** Best for CLI utilities, quick data scripts, or prototypes under ~200–300 lines. Zero navigation overhead, easy to share.
- **Multi-module application (`src/myapp/...`):** Necessary once a project has distinct responsibilities—like HTTP routes, database queries, business calculations, external API clients, and background jobs.

Splitting too early creates empty folders and boilerplate ("over-engineering"). Splitting too late creates a 3,000-line "God file" that nobody dares to refactor. The sweet spot is **splitting when distinct responsibilities emerge**, not by guessing 20 folders on day one.

---

### 3.2 Separation of Concerns

**Everyday Analogy: Plumbing vs. Wallpaper**
If you want to change the wallpaper in your bathroom, you should not have to shut off the city water main and re-solder copper pipes. Plumbing and wall decoration are **separate concerns**.

**Separation of concerns (SoC)** means each module or function has **one clear job** and does not entangle unrelated details:
- **HTTP / CLI handling** cares about status codes, JSON parsing, or terminal flags.
- **Business rules** care about pricing, eligibility, permissions, or state transitions.
- **Persistence** cares about SQL queries, connection pools, and transactions.
- **Notifications** care about SMTP, Twilio, or Slack webhooks.

When all four live inside one function, changing your email provider forces you to touch pricing code, and testing a discount rule forces you to spin up a database.

---

### 3.3 Layered Architecture Introduction

**Everyday Analogy: A Three-Story Office Building**
Visitors walk into the **lobby** (Presentation/API), where receptionists check their badges and route requests. Work gets processed in the **operations floor** (Application/Domain), and heavy filing cabinets and mailrooms sit in the **basement** (Infrastructure). Crucially, the receptionists talk to operations, and operations asks the mailroom to ship packages—the filing cabinets never walk upstairs to tell the receptionist how to greet guests.

In a classic **layered architecture**, code is organized into horizontal layers with a strict **one-way dependency rule**:

```mermaid
flowchart TD
    API["Presentation / API Layer (FastAPI routes, CLI)"] --> Service["Application / Service Layer (Use cases & orchestration)"]
    Service --> Domain["Domain Layer (Pure business rules & entities)"]
    Service --> Infra["Infrastructure Layer (DB, HTTP clients, email, files)"]
```

Notice the golden rule: **outer layers depend on inner layers, never the reverse.** Your core business rules (`Domain`) sit at the center and import **nothing** from FastAPI, SQLAlchemy, or `requests`.

---

### 3.4 Domain Logic vs. Infrastructure Logic

**Everyday Analogy: The Restaurant Kitchen vs. The Dining Room & Loading Dock**
Think of a restaurant:
- **Domain logic is the kitchen & recipe book:** How long to sear a steak, what ingredients go into the sauce, and whether a dish is gluten-free. A chef's recipe does **not** care whether the customer ordered at a table, through UberEats, or at a drive-thru window, nor whether the tomatoes arrived in a Ford van or a Volvo truck.
- **Infrastructure logic is the dining room, POS terminal, and delivery trucks:** Taking credit card payments, printing paper receipts, talking to the fridge thermometer, and driving ingredients to the back door.

In Python:
- **Domain logic** is pure Python: dataclasses, enums, math, validation rules, and state machines. It is fast to test (`0.001s` per unit test) with **no database, no network, and no filesystem**.
- **Infrastructure logic** talks to the outside world: `psycopg`, `SQLAlchemy`, `httpx`, `boto3`, `smtplib`, or `pathlib`.

If your `calculate_order_total()` function opens a PostgreSQL cursor, your kitchen has moved onto the delivery truck.

---

### 3.5 Configuration Boundaries

**Everyday Analogy: Reading the Thermostat vs. Hardwiring It into the Oven**
A baker needs to know the target oven temperature (`180°C`), not which brand of wall thermostat measured the room or which `.env` file the building manager edited.

A **configuration boundary** means:
1. Read environment variables, `.env` files, or TOML configs **once at the edge** (startup / entrypoint).
2. Validate them into a typed settings object (e.g., `pydantic-settings`, covered in Chapter 3).
3. Pass only the **specific values** (`timeout_seconds: float`, `tax_rate: Decimal`) into domain or service functions.

**Never** scatter `os.environ["STRIPE_KEY"]` or `settings.DATABASE_URL` inside deep business functions. If a function reads `os.environ` directly, every test must `monkeypatch` (*temporarily overwrite in tests*) global environment variables just to call it.

---

### 3.6 Project Directory Design (`src` Layout)

**Everyday Analogy: Keeping Inventory in a Locked Warehouse vs. On the Storefront Sidewalk**
If you stack boxes right on the sidewalk outside your shop, customers might accidentally grab an unpacked box instead of the finished product on your shelf.

Python has two common project layouts:
- **Flat layout:** `myproject/myapp/__init__.py` sits directly at the repo root alongside `pyproject.toml`.
- **`src` layout (recommended for production apps & libraries):**

```text
my-service/
├── pyproject.toml
├── README.md
├── src/
│   └── my_service/
│       ├── __init__.py
│       ├── config.py
│       ├── domain/
│       │   ├── __init__.py
│       │   ├── models.py
│       │   └── pricing.py
│       ├── services/
│       │   ├── __init__.py
│       │   └── checkout.py
│       ├── adapters/
│       │   ├── __init__.py
│       │   ├── postgres_repo.py
│       │   └── stripe_gateway.py
│       └── api/
│           ├── __init__.py
│           └── routes.py
└── tests/
    ├── unit/
    │   └── test_pricing.py
    └── integration/
        └── test_postgres_repo.py
```

**Why does `src/` matter so much?**
When you run `pytest` from the repo root, Python puts the current working directory on `sys.path`. With a flat layout, `import my_service` silently loads the **uninstalled local folder** instead of the packaged version inside your virtual environment—hiding missing package files, broken entry points, or forgotten `pyproject.toml` metadata until deployment! With `src/`, `import my_service` **only** works if you properly installed the package (`uv sync` / `pip install -e .`), catching packaging bugs immediately.

---

### 3.7 Avoiding Tightly Coupled Code

**Everyday Analogy: Soldering Your Lamp Directly into the Wall vs. Using a Wall Plug**
If your bedside lamp's copper wires are soldered straight into the house wiring inside the drywall, you cannot move the lamp, test it in another room, or swap it for a brighter one without calling an electrician.

Code is **tightly coupled** when Module A directly instantiates and depends on the concrete internals of Module B:
- `CheckoutService` directly calls `StripeClient(api_key=os.environ["STRIPE_KEY"]).charge(...)` inside `place_order()`.
- Now you cannot unit-test `place_order()` without hitting Stripe's servers or `monkeypatch`ing (*temporarily overwriting in tests*) `StripeClient`.

Code is **loosely coupled** when Module A depends on a **small, clear contract** (what it needs done) rather than **which concrete library** does the work.

---

### 3.8 Dependency Inversion Introduction

**Everyday Analogy: The Electrical Outlet Standard**
Your toaster does not know or care whether electricity comes from a hydroelectric dam, a solar panel, or a wind turbine. Both sides agree on **one standard interface**: the two-prong wall socket.

In software, **Dependency Inversion** (the "D" in SOLID) means:
1. High-level business logic should **not** depend on low-level infrastructure details.
2. **Both** should depend on an **abstraction** (in Python, a `typing.Protocol` or `abc.ABC`).

Instead of `CheckoutService` importing `PostgresOrderRepo`, `CheckoutService` defines a `Protocol` (`OrderRepository`) describing the methods it needs (`save(order)`, `get(order_id)`). Then `PostgresOrderRepo` (in `adapters/`) implements those methods—flipping the classic `Service --> Infra` dependency so `Infra` depends on `Domain`/`Service` interfaces instead. In unit tests, an `InMemoryOrderRepo` implements the exact same `Protocol`—no database required!

---

### 3.9 Avoiding Circular Imports Through Architecture

**Everyday Analogy: Two People Holding the Door Open for Each Other Forever**
If Alice refuses to walk through the doorway until Bob goes first, and Bob refuses to move until Alice goes first, both stand frozen in the hallway.

In Python, a **circular import** happens when `a.py` imports `b.py` at the top of the file, and `b.py` imports `a.py` at the top of the file:

```text
ImportError: cannot import name 'Order' from partially initialized module 'myapp.models'
(most likely due to a circular import)
```

Beginners often reach for quick band-aids like moving `import` inside a function or hiding imports behind `if TYPE_CHECKING:`. While `TYPE_CHECKING` is occasionally useful for type-only references, **most circular imports are an architecture smell**:
- Two modules are mutually tangled because shared concepts were not extracted.
- Or an inner layer (domain) is accidentally importing an outer layer (services or adapters).

**How architecture eliminates circular imports:**
1. **Enforce a Directed Acyclic Graph (DAG) of imports:** `api` → `services` → `domain`; `adapters` → `domain`. Arrows never point back up.
2. **Extract shared types downward:** If `services/billing.py` and `services/shipping.py` both need `Order`, put `Order` in `domain/models.py` below both of them.
3. **Use `Protocol` abstractions:** If `domain` needs to trigger a notification, define a `Notifier(Protocol)` in `domain/` instead of importing `adapters/email.py`.

---

### 3.10 `__init__.py` Re-Exports and Their Trade-Offs

**Everyday Analogy: A Storefront Display Window vs. Walking Straight to Aisle 4**
Putting your top 5 products in the storefront window makes them easy to grab (`from mypkg import User, Order`). Putting *every* item from the warehouse into the window clutters the glass and blocks the door.

In Python, `__init__.py` turns a directory into a package. You can leave it **empty** or use it to **re-export** symbols:

```python
# src/my_service/domain/__init__.py
from my_service.domain.models import Order, OrderItem
from my_service.domain.pricing import calculate_total

__all__ = ["Order", "OrderItem", "calculate_total"]
```

**Trade-offs to weigh carefully:**

| Approach | Pros | Cons |
| :--- | :--- | :--- |
| **Empty `__init__.py`** | Zero hidden import side effects; fast startup; fewer circular imports | Longer import paths (`from my_service.domain.models import Order`) |
| **Selective re-exports (`__all__`)** | Clean public API for library users; hides internal file layout during refactors | Importing `my_service.domain` eagerly loads all re-exported submodules; easier to trigger circular imports |
| **Heavy barrel `__init__.py` (re-exporting everything)** | Short imports everywhere | Slow imports, tangled dependency graph, hard to tell where code actually lives |

**Rule of thumb:** Keep `__init__.py` **empty** inside internal application packages; use selective `__all__` re-exports **only** at intentional public package boundaries (like the root of a published library).

---

### 3.11 Package vs. Module Granularity

**Everyday Analogy: One Notebook vs. A Binder with Dividers**
You do not buy a separate three-ring binder for every single sticky note. You start with one notebook, and only move to tabbed dividers when a section grows large enough to need its own space.

In Python:
- A **module** is a single `.py` file (e.g., `pricing.py`).
- A **package** is a directory with `__init__.py` containing multiple modules (e.g., `domain/`).

**Practical granularity guidelines:**
- **Start with a module (`models.py`), not a package (`models/user.py`, `models/order.py`)** if each file would only have 25 lines. Tiny one-class files ("Java-style Python") force readers to jump across 10 tabs to read one feature.
- **Promote a module to a package** when a single file grows past ~300–500 lines or clearly splits into cohesive sub-topics (e.g., `adapters/postgres.py` and `adapters/stripe.py`).
- **Group by feature or layer consistently**—do not mix `users/` (by feature) with `models/` and `services/` (by layer) randomly at the same level.

---

### 3.12 Ports and Adapters Awareness

> **Deep Dive (Optional / Skim for Now):** You do not need to refactor small scripts into full Hexagonal Architecture today. Read this section to build a mental map so that when you see "Ports & Adapters" in FastAPI, Django, or enterprise codebases, it clicks immediately.

**Everyday Analogy: A Laptop USB-C Port & Power Adapter**
Your laptop does not have a permanent wire soldered to a Samsung wall brick or a Dell monitor. Instead, the laptop defines a **port** (the USB-C specification: exact shape, voltage, and data protocol). Anything in the outside world—a Anker charger, a Logitech webcam, an HDMI dongle—uses an **adapter** that plugs into that port.

**Ports and Adapters** (also called **Hexagonal Architecture**, coined by Alistair Cockburn) is a clean way to apply **Domain + Infrastructure + Dependency Inversion** together:
- **Core (Inside the Hexagon):** Your domain models and application use cases. Pure Python.
- **Ports:** `Protocol` interfaces owned by the core.
  - **Driving (Primary) Ports:** How the outside world calls *into* your app (e.g., an HTTP route or CLI command calling a service).
  - **Driven (Secondary) Ports:** Interfaces your core calls *out* to (e.g., `OrderRepository`, `PaymentGateway`).
- **Adapters (Outside the Hexagon):** Concrete implementations that translate between external tech and your ports (e.g., `FastAPI` router, `PostgresOrderRepo`, `StripePaymentGateway`, or `InMemoryOrderRepo` in tests).

```mermaid
flowchart LR
    HTTP["HTTP Adapter (FastAPI)"] -->|"calls"| UseCase["Application Core (Use Cases & Domain)"]
    CLI["CLI Adapter (Typer)"] -->|"calls"| UseCase
    UseCase -->|"uses Port (Protocol)"| RepoPort["OrderRepository Port"]
    UseCase -->|"uses Port (Protocol)"| PayPort["PaymentGateway Port"]
    PG["Postgres Adapter"] -.->|"implements"| RepoPort
    Mem["In-Memory Test Adapter"] -.->|"implements"| RepoPort
    Stripe["Stripe Adapter"] -.->|"implements"| PayPort
```

Notice the dashed arrows (`implements`): **the adapters point inward toward the core's ports**, never the other way around!

---

## 4. How It Works Under the Hood

Let's trace what Python's import system actually does when your architecture has clean layers vs. circular dependencies:

1. **Module Loading & `sys.modules`:**
   - The first time Python executes `import my_service.domain.models`, it creates an empty module object in `sys.modules["my_service.domain.models"]` and then executes the file top-to-bottom.
   - If `models.py` imports `services.py`, Python pauses `models.py` halfway through and starts executing `services.py`.
   - If `services.py` then tries `from my_service.domain.models import Order` before `models.py` reached `class Order`, Python finds the half-finished module in `sys.modules` and raises `ImportError`!
2. **Why `src/` Layout Changes `sys.path`:**
   - When you run `python script.py` or `pytest`, Python prepends the current working directory (`""`) to `sys.path`.
   - With a flat layout (`./my_service/`), `import my_service` resolves to `./my_service/` directly from disk, bypassing `site-packages`.
   - With a `src/` layout (`./src/my_service/`), `./my_service` does not exist at root, so Python **must** look inside your virtual environment's `site-packages` (which points to `src/my_service` via an editable install `.pth` file).
3. **Zero Runtime Cost of `Protocol` Ports:**
   - Defining `class OrderRepository(Protocol): ...` creates a normal lightweight Python class.
   - Static type checkers (`mypy`, `pyright`) verify at check time that `PostgresOrderRepo` matches every method signature of `OrderRepository`—without `PostgresOrderRepo` even needing to inherit from `OrderRepository`!

---

## 5. Step-by-Step Code Examples

Let's build a miniature, runnable **Order Checkout** example comparing tightly coupled code vs. clean layered architecture with Dependency Inversion.

### Example 1: Tightly Coupled (Before)

Everything—env vars, database, pricing math, and payment—is tangled together:

```python
import os


def place_order_coupled(item_prices: list[float], customer_email: str) -> dict[str, object]:
    # Problem 1: Configuration boundary violation (reads global env inside business logic)
    tax_rate = float(os.environ.get("TAX_RATE", "0.10"))

    # Problem 2: Domain math mixed with infrastructure side effects
    subtotal = sum(item_prices)
    total = round(subtotal * (1 + tax_rate), 2)

    # Problem 3: Hardcoded external dependencies (cannot test without real DB/Stripe)
    print(f"[FakeDB] INSERT order for {customer_email}: ${total}")
    print(f"[FakeStripe] Charging ${total} to {customer_email}")

    return {"email": customer_email, "total": total, "status": "paid"}
```

### Example 2: Clean Domain + Ports + Adapters (After)

Now let's separate the **Domain**, **Ports (`Protocol`)**, **Application Service**, and **Adapters**:

```python
from dataclasses import dataclass
from typing import Protocol


# --- 1. DOMAIN LAYER (Pure Python, zero external imports) ---
@dataclass(frozen=True)
class Order:
    order_id: str
    customer_email: str
    subtotal_cents: int
    total_cents: int


def calculate_total_cents(item_prices_cents: list[int], tax_rate: float) -> tuple[int, int]:
    """Pure domain rule: compute subtotal and tax-inclusive total in integer cents."""
    if not item_prices_cents:
        raise ValueError("Order must contain at least one item.")
    subtotal = sum(item_prices_cents)
    total = round(subtotal * (1.0 + tax_rate))
    return subtotal, total


# --- 2. PORTS (Abstractions owned by the core) ---
class OrderRepository(Protocol):
    def save(self, order: Order) -> None: ...


class PaymentGateway(Protocol):
    def charge(self, email: str, amount_cents: int) -> bool: ...


# --- 3. APPLICATION / SERVICE LAYER (Orchestrates domain + ports) ---
class CheckoutService:
    def __init__(
        self,
        repo: OrderRepository,
        payments: PaymentGateway,
        tax_rate: float,
    ) -> None:
        self._repo = repo
        self._payments = payments
        self._tax_rate = tax_rate

    def place_order(
        self, order_id: str, email: str, item_prices_cents: list[int]
    ) -> Order:
        subtotal, total = calculate_total_cents(item_prices_cents, self._tax_rate)
        charged = self._payments.charge(email, total)
        if not charged:
            raise RuntimeError("Payment declined.")
        order = Order(
            order_id=order_id,
            customer_email=email,
            subtotal_cents=subtotal,
            total_cents=total,
        )
        self._repo.save(order)
        return order


# --- 4. ADAPTERS (Concrete implementations plugged in at startup or in tests) ---
class InMemoryOrderRepo:
    def __init__(self) -> None:
        self.saved_orders: dict[str, Order] = {}

    def save(self, order: Order) -> None:
        self.saved_orders[order.order_id] = order


class FakePaymentGateway:
    def __init__(self, should_succeed: bool = True) -> None:
        self.should_succeed = should_succeed
        self.charges: list[tuple[str, int]] = []

    def charge(self, email: str, amount_cents: int) -> bool:
        self.charges.append((email, amount_cents))
        return self.should_succeed


# --- 5. COMPOSITION ROOT (The single startup file, like main.py, that wires config + adapters together) ---
repo = InMemoryOrderRepo()
gateway = FakePaymentGateway(should_succeed=True)
service = CheckoutService(repo=repo, payments=gateway, tax_rate=0.08)

created_order = service.place_order("ord-101", "ada@example.com", [1500, 2500])
print("Created:", created_order)
print("Stored in repo:", repo.saved_orders["ord-101"])
print("Gateway charges:", gateway.charges)
```

Look how clean that is:
- `calculate_total_cents` and `Order` know **nothing** about databases, Stripe, or `os.environ`.
- `CheckoutService` takes `tax_rate` as an argument (respecting the **configuration boundary**) and accepts **any** `OrderRepository` and `PaymentGateway` matching the `Protocol` (applying **dependency inversion**).
- Tomorrow, swapping `InMemoryOrderRepo` for `PostgresOrderRepo` requires **zero changes** to `CheckoutService` or `calculate_total_cents`.

---

## 6. Common Beginner Mistakes

1. **Over-engineering a 100-line script into 12 folders:**
   Do not create `domain/`, `ports/`, `adapters/`, `repositories/`, and `factories/` for a 50-line automation script. Start simple; extract layers when complexity demands it.
2. **Putting `os.environ` or `settings` calls inside domain functions:**
   Reading global configuration deep inside business logic makes functions unpredictable and painful to test. Always pass config values in from the composition root.
3. **Importing infrastructure frameworks (FastAPI, SQLAlchemy) inside `domain/`:**
   The moment your `Order` domain class inherits from a SQLAlchemy `Base` or reads a FastAPI `Request`, your business rules are locked to that framework.
4. **Fixing circular imports with local imports instead of fixing the architecture:**
   Hiding `from myapp.services import x` inside a function only masks a tangled dependency graph. Fix the direction of arrows instead.
5. **Turning every `__init__.py` into a giant re-export file:**
   Re-exporting everything in `__init__.py` slows down imports and creates surprise circular import errors. Keep internal `__init__.py` files empty.
6. **Using a flat layout for installable packages and running `pytest` without installing:**
   Flat layouts hide missing package files and broken `pyproject.toml` configs because `pytest` imports from the current working directory. Use `src/` layout.

---

## 7. Real-World Usage

In a production Python backend (such as a FastAPI microservice or a background worker):
- **Composition Root (`main.py` or `app.py`):** Loads validated settings at startup, opens the PostgreSQL connection pool and `httpx.AsyncClient`, instantiates concrete adapters (`PostgresUserRepo`, `SendGridEmailer`), and injects them into services.
- **API Layer (`api/routes.py`):** Parses HTTP JSON with Pydantic, calls the application service, and maps domain exceptions (like `InsufficientFundsError`) to HTTP `400`/`409` status codes.
- **Domain Layer (`domain/`):** Tested with hundreds of blazing-fast unit tests that run in milliseconds without Docker or a database.
- **Adapters (`adapters/`):** Tested with focused integration tests against a real test database (e.g., PostgreSQL in Docker).

---

## 8. Quick Cheat Sheet

| Concept | Plain Meaning | Key Rule / Pattern |
| :--- | :--- | :--- |
| **Separation of Concerns** | Each module has one clear job | Keep HTTP, business rules, and SQL apart |
| **Domain Logic** | Pure business rules ("kitchen") | Zero DB, network, or env imports |
| **Infrastructure Logic** | External I/O ("delivery truck") | DB, HTTP clients, email, filesystem |
| **Configuration Boundary** | Read env/files once at the edge | Inject plain values into services |
| **`src/` Layout** | Put package under `src/pkg_name/` | Forces real install; catches packaging bugs |
| **Dependency Inversion** | Depend on contracts, not concrete libs | Use `Protocol` ports + constructor injection |
| **Circular Import Fix** | One-way dependency graph (DAG) | Outer layers → Inner layers only |
| **`__init__.py` Re-exports** | Public facade vs. empty marker | Empty internally; selective `__all__` at root |
| **Ports & Adapters** | Core owns ports; adapters plug in | `PostgresRepo` implements `OrderRepository` |

---

## 9. Practice Exercises

1. **Spot the Boundary Violations:** Look at the snippet below and list all 3 architectural problems (configuration boundary, domain/infra mixing, tight coupling):

```python
import os
import smtplib


def apply_vip_discount(user_id: int, amount: float) -> float:
    discount = float(os.environ["VIP_DISCOUNT"])
    final_amount = amount * (1 - discount)
    server = smtplib.SMTP("smtp.example.com", 587)
    server.sendmail("noreply@example.com", f"user{user_id}@example.com", f"Charged {final_amount}")
    return final_amount
```

2. **Refactor with `Protocol`:** Rewrite `apply_vip_discount` from Exercise 1 into:
   - A pure domain function `calculate_vip_price(amount: float, discount_rate: float) -> float`
   - A `Notifier(Protocol)` port with `send(recipient: str, message: str) -> None`
   - A `BillingService` class that accepts `Notifier` and `discount_rate` in `__init__`.
3. **Design a `src/` Layout:** Sketch a directory tree for a CLI + API weather-alert app that fetches forecasts from OpenWeather, stores user alert rules in SQLite, and sends Slack notifications. Decide which files belong in `domain/`, `services/`, `adapters/`, and `api/`.

---

## 10. Mastery Checkpoint

Before moving on to Chapter 2, make sure you can answer **yes** to every item:

- [ ] Can I decide when a project should stay a **single file** vs. split into **multiple modules**?
- [ ] Can I explain **domain logic** vs. **infrastructure logic** using the kitchen vs. dining room analogy?
- [ ] Do I know why **configuration** should be read at the app boundary and passed in, never read via `os.environ` inside domain logic?
- [ ] Can I explain why the **`src/` layout** prevents accidental local-directory import bugs?
- [ ] Can I use **dependency inversion** (`Protocol` + constructor injection) to decouple a service from a concrete database or API client?
- [ ] Do I know how to prevent **circular imports** through a one-way layered architecture instead of band-aids?
- [ ] Can I weigh the trade-offs of **`__init__.py` re-exports** and **package vs. module granularity**?
- [ ] Do I recognize **Ports and Adapters** (driving vs. driven ports) when I see them in real codebases?

---

> **Next:** [Chapter 2: Dependency Management and Packaging →](./ch02-dependency-management-and-packaging.md)
