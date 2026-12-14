# Chapter 8: Deployment and Infrastructure

> **Navigation:** [← Chapter 7: Docker and Containers](./ch07-docker-and-containers.md) | [Phase 11 Home](./README.md) | [Chapter 9: Observability and Reliability →](./ch09-observability-and-reliability.md)

---

## 1. Introduction

Running `uvicorn app.main:app --reload` on `localhost:8000` is great for development—but the moment you close your terminal, your app dies. In production, real users hit `https://api.yourapp.com` over the internet, expect TLS encryption, upload large files without blocking your Python workers, and require zero-downtime deployments when you push new code.

In this chapter, you'll learn how **FastAPI** goes from your laptop to a real production infrastructure:
- **Linux server basics**, **processes & system services**, and **`systemd`** (`Restart=always`).
- **`gunicorn` + `uvicorn-worker` vs. `uvicorn --workers N`** worker configuration.
- **Nginx reverse proxy** (buffering, WebSockets `Upgrade`, `X-Forwarded-For` + `uvicorn --proxy-headers`).
- **HTTPS & domains** (Let's Encrypt / Certbot and Cloud Load Balancer TLS termination) and **environment variables**.
- **AWS fundamentals** (IAM least privilege, VPC, EC2, ECS Fargate, RDS + RDS Proxy, ElastiCache, S3).
- **Object storage with `boto3`** (presigned upload/download URLs in FastAPI).
- **CI/CD** (GitHub Actions -> `pytest` -> Docker build -> push GHCR/ECR -> deploy).
- **Serverless** (AWS Lambda + Mangum, Cloud Run, Modal), **PaaS** (Render, Fly.io, Railway), and **Kubernetes** awareness.

---

## 2. Prerequisites

Before starting this chapter, make sure you are familiar with:
- **Docker and Docker Compose** ([Chapter 7: Docker and Containers](./ch07-docker-and-containers.md)).
- **FastAPI async routes and `Depends`** ([Phase 10, Chapter 3](../phase-10-backend-frameworks/ch03-dependency-injection-middleware-and-lifecycle.md)).
- **Basic Linux shell commands** (`ssh`, `chmod`, `ls`, `curl`).

Install the production server and AWS SDK packages used in this chapter with `uv`:

```bash
uv add fastapi "uvicorn[standard]" gunicorn uvicorn-worker boto3
```

---

## 3. Simple Point-by-Point Explanations

### 3.1 Linux Server Basics

* **Analogy:** A cloud Linux server (like an AWS EC2 instance) is a **locked office building** in a data center. You enter through a single keycard door (**SSH** on port `22`), security guards check which doors are open (**firewall** / Security Groups allowing `80` and `443`), and building logs record everything (**`journalctl`** / `/var/log`).
* **What it is:** Production Python backends almost always run on headless Linux (Ubuntu LTS or Debian). Key essentials:
  * **SSH (`ssh -i key.pem ubuntu@203.0.113.10`):** Encrypted remote shell.
  * **Ports & Firewalls (`ufw` / AWS Security Groups):** Only expose `80` (HTTP), `443` (HTTPS), and `22` (SSH from trusted IPs). Keep Postgres (`5432`), Redis (`6379`), and Uvicorn (`8000`) closed to the public internet.
  * **File permissions (`chmod 600`):** Restrict `.env` files so only the app user can read secrets.

### 3.2 Processes and System Services

* **Analogy:** Running `uvicorn` directly in an SSH terminal is like **holding down a doorbell with your finger**—the moment you walk away (close SSH), the bell stops ringing. A **system service** is hiring a **24/7 building manager** who starts the app at boot and restarts it if it ever crashes.
* **What it is:** Any command you run interactively is a child of your SSH shell and dies on disconnect (`SIGHUP`). Long-running servers run as **background daemons** supervised by the OS init system.

### 3.3 `systemd`

* **What it is:** `systemd` is the standard Linux service manager (PID 1 on Ubuntu/Debian). You write a small INI-style **unit file** (`/etc/systemd/system/fastapi.service`) specifying the user, working directory, environment file, startup command, and `Restart=always`. Then `systemctl enable --now fastapi` starts it on boot, restarts it on crash, and streams its stdout/stderr to `journalctl -u fastapi -f`.

### 3.4 `gunicorn` and `uvicorn` Worker Configuration

* **Analogy:** One Uvicorn worker is like **one fast chef** in a kitchen—it can juggle many async I/O tasks (`await db.execute(...)`), but it can only use **1 CPU core** because of Python's GIL. Running multiple workers is like **putting 1 chef on each stove** (each CPU core).
* **What it is:**
  * **`uvicorn --workers 4`:** Uvicorn's built-in multi-process manager. Simple and works well for many setups.
  * **`gunicorn -k uvicorn_worker.UvicornWorker -w 4`:** Gunicorn acts as a battle-tested process supervisor that spawns `N` Uvicorn ASGI workers, automatically replaces crashed workers, and supports graceful zero-downtime worker reloads (`SIGHUP`).
  * **How many workers?** On a dedicated VM, a common starting rule is `workers = (2 * CPU_CORES) + 1` (or `CPU_CORES` for async FastAPI). **In Docker / ECS / Kubernetes, run `1` Uvicorn worker per container** and scale horizontally by adding more containers!

### 3.5 Reverse Proxies and Nginx

* **Analogy:** Nginx is the **front-desk receptionist** at a busy clinic. Patients (browsers) arrive speaking HTTPS, sometimes on slow mobile connections. The receptionist checks their ID (TLS), takes their full intake form (**request buffering**) before handing it to the doctor (**Uvicorn**), and routes real-time intercom calls (**WebSockets**) to the right room.
* **What it is:** Never expose Uvicorn directly to the public internet. Put **Nginx** (or an AWS Application Load Balancer) in front of it:
  * **Buffering:** Slow 3G clients drip-feed request/response bytes. Without Nginx buffering, a slow client ties up a precious Uvicorn worker. Nginx absorbs the slow network I/O and talks to Uvicorn over fast `localhost`.
  * **WebSockets:** Nginx needs `proxy_http_version 1.1`, `Upgrade`, and `Connection "upgrade"` headers so WebSocket connections pass through.
  * **Client IP & Scheme (`--proxy-headers`):** Because Nginx connects to Uvicorn from `127.0.0.1`, FastAPI sees `request.client.host == "127.0.0.1"` unless Nginx sends `X-Forwarded-For` / `X-Forwarded-Proto` *and* Uvicorn is started with `--proxy-headers --forwarded-allow-ips="127.0.0.1"`.

### 3.6 HTTPS and Domains

* **Analogy:** DNS is the **phonebook** (`api.yourapp.com` -> `203.0.113.10`), and HTTPS/TLS is a **wax-sealed envelope** proving the server is really `api.yourapp.com` and encrypting traffic in transit.
* **What it is:**
  * **Single VM (Nginx):** Use **Certbot + Let's Encrypt** (`certbot --nginx -d api.yourapp.com`) to get free, auto-renewing TLS certificates.
  * **Cloud (AWS ALB / Cloud Run):** Terminate HTTPS at the **Load Balancer** using **AWS Certificate Manager (ACM)**; the ALB forwards plain HTTP over the private VPC to your FastAPI containers.

### 3.7 Environment Variables

* **What it is:** **Twelve-factor** (*the 12-factor app methodology for portable cloud apps*) configuration keeps secrets (`DATABASE_URL`, `SECRET_KEY`, `AWS_ACCESS_KEY_ID`) out of Git and Docker images. On a VM, store them in `/etc/fastapi.env` (`chmod 600`) loaded by `systemd`'s `EnvironmentFile=`. On AWS, inject them from **AWS Secrets Manager** or **SSM Parameter Store** at container startup.

### 3.8 AWS Fundamentals

* **IAM (Least Privilege):** Never use your AWS root account or hardcode admin keys. Give your EC2/ECS task an **IAM Role** that only allows the exact actions it needs (e.g., `s3:PutObject` on `my-uploads-bucket/*`).
* **VPC (Virtual Private Cloud):** Your private network in AWS. Put **Load Balancers** in **public subnets** (internet-facing) and **FastAPI containers + RDS + ElastiCache** in **private subnets** (no public IP!).
* **Core Services Map:**
  * **EC2:** Rent a Linux virtual machine.
  * **ECS Fargate:** Run Docker containers without managing EC2 servers.
  * **RDS (PostgreSQL):** Managed Postgres with automated backups and failover.
  * **ElastiCache:** Managed Redis.
  * **S3:** Virtually unlimited object storage for files, images, and exports.

### 3.9 Object Storage with `boto3` (Presigned URLs)

* **Analogy:** If a user wants to drop off a 500 MB suitcase at a warehouse (S3), don't make them hand it to the receptionist (FastAPI) to carry across town. Instead, FastAPI prints a **1-time, 5-minute VIP pass** (**Presigned URL**) so the user drops the suitcase directly at S3!
* **What it is:** Container disks are ephemeral, so never save user uploads to `./uploads/`. Use `boto3` to generate short-lived **presigned PUT/GET URLs**—FastAPI stays fast and never proxies gigabytes of file bytes.

### 3.10 Compute (EC2 vs. ECS Fargate)

* **EC2:** Full control over the Linux OS, `systemd`, and Nginx—you are responsible for OS security patches and scaling.
* **ECS Fargate:** Serverless containers. You give AWS your Docker image, CPU/RAM (`0.5 vCPU`, `1 GB`), and desired task count; AWS provisions, patches, and scales the underlying hosts automatically.

### 3.11 Managed Databases (RDS PostgreSQL + RDS Proxy)

* **Analogy:** Think of **RDS Proxy** like a **shared restaurant host stand**—instead of 200 customers crowding into the kitchen at once, the host stand pools a small, steady number of kitchen passes and shares them cleanly.
* **What it is:** **AWS RDS** handles Postgres backups, point-in-time recovery, OS patching, and **Multi-AZ** (*Multiple Availability Zones*) standby failover. When running many FastAPI containers or serverless functions, opening hundreds of direct Postgres connections can exhaust `max_connections`—**RDS Proxy** sits in front of RDS to pool and multiplex connections safely.

### 3.12 CI/CD (GitHub Actions)

* **What it is:** Every `git push` to `main` triggers an automated pipeline:
  1. Run `uv run pytest` and linters (`ruff`).
  2. Build the multi-stage Docker image.
  3. Push the tagged image to **GHCR** (`ghcr.io`) or **AWS ECR**.
  4. Trigger a rolling deployment (e.g., update ECS service or SSH + `docker compose pull && docker compose up -d`).

### 3.13 Serverless, PaaS, and Kubernetes Awareness

* **Platform-as-a-Service (PaaS — Render, Fly.io, Railway):** Connect your GitHub repo, and they build your `Dockerfile`, provision managed Postgres/Redis, and give you `https://...` automatically. Ideal for MVPs and small-to-medium teams.
* **Serverless Containers & Functions (Cloud Run, AWS Lambda + Mangum, Modal):**
  * **Google Cloud Run:** Runs any stateless FastAPI Docker container, scales to zero when idle, and scales up in seconds.
  * **AWS Lambda + Mangum:** Wraps FastAPI in an adapter for event-driven/low-traffic APIs.
  * **Modal:** Serverless Python with instant **GPU** attach—great for FastAPI endpoints running AI inference.
* **Kubernetes (EKS / GKE):** Container orchestration at large scale—like an **automated shipping-yard crane operator** that schedules containers onto servers, restarts crashed ones, and scales replicas up or down automatically.

> **Deep Dive (Optional / Skim for Now): Kubernetes Primitives & AWS Lambda + Mangum**
>
> **1. Kubernetes Core Objects:** You don't need Kubernetes on day one, but you will hear these 5 terms constantly:
> - **Pod:** The smallest unit—usually 1 FastAPI container (with its own IP).
> - **Deployment:** Declares *"keep 4 replicas of this FastAPI Pod running"* and handles rolling updates.
> - **Service:** A stable internal DNS name and load balancer in front of a set of Pods.
> - **Ingress:** The cluster's HTTP/HTTPS reverse proxy (like Nginx/ALB) routing `api.yourapp.com` to a Service.
> - **HPA (Horizontal Pod Autoscaler):** Automatically adds/removes Pods when CPU or custom metrics cross a threshold.
>
> **2. AWS Lambda + Mangum:** AWS Lambda does not speak ASGI/HTTP natively—it passes JSON event dicts to a `handler(event, context)` function. The `mangum` library (`handler = Mangum(app)`) translates API Gateway events into ASGI calls for FastAPI. Watch out for **cold starts** (1–3s latency when no warm Lambda exists) and **WebSocket/long-running limits** (Lambda max timeout is 15 minutes; API Gateway HTTP timeout is 29 seconds).

---

## 4. How It Works Under the Hood

### Production Traffic Flow

```mermaid
flowchart LR
    User["User Browser / Mobile App"] -->|"1. DNS + HTTPS (443)"| Edge["Nginx / AWS ALB (TLS Termination)"]
    Edge -->|"2. HTTP + X-Forwarded-For"| App["FastAPI + Uvicorn Workers (8000)"]
    App -->|"3. SQL Queries"| DB[("RDS Proxy -> RDS PostgreSQL")]
    App -->|"4. Cache / PubSub"| Cache[("ElastiCache Redis")]
    App -->|"5. Presigned URL"| S3[("AWS S3 Bucket")]
    User -.->|"6. Direct Upload/Download"| S3
```

---

## 5. Step-by-Step Code Examples

### 5.1 `systemd` Unit File (`/etc/systemd/system/fastapi.service`)

Running FastAPI via `gunicorn` + `uvicorn-worker` under `systemd` on an Ubuntu VM:

```ini
[Unit]
Description=FastAPI Production Service
After=network.target

[Service]
User=appuser
Group=appgroup
WorkingDirectory=/opt/my-fastapi-app
EnvironmentFile=/etc/fastapi.env
ExecStart=/opt/my-fastapi-app/.venv/bin/gunicorn app.main:app \
    --workers 4 \
    --worker-class uvicorn_worker.UvicornWorker \
    --bind 127.0.0.1:8000 \
    --proxy-headers \
    --forwarded-allow-ips="127.0.0.1"
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
```

Enable and inspect the service:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now fastapi
sudo systemctl status fastapi
sudo journalctl -u fastapi -f
```

### 5.2 Nginx Reverse Proxy (`/etc/nginx/sites-available/fastapi`)

Handles TLS, buffers slow clients, passes `X-Forwarded-*` headers, and supports WebSockets:

```nginx
# Only set `Connection: upgrade` when the client actually sends `Upgrade` (e.g., WebSockets)
map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
}

server {
    listen 80;
    server_name api.yourapp.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl;
    http2 on;  # Nginx 1.25.1+ syntax (replaces `listen 443 ssl http2;`)
    server_name api.yourapp.com;

    ssl_certificate /etc/letsencrypt/live/api.yourapp.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/api.yourapp.com/privkey.pem;

    client_max_body_size 25M;

    location / {
        proxy_pass http://127.0.0.1:8000;
        proxy_http_version 1.1;

        # Required for WebSockets (ws:// / wss://) without breaking normal HTTP requests
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;

        # Forward real client IP and HTTPS scheme to Uvicorn
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # Buffer slow client requests/responses (disable only for SSE/streaming)
        proxy_buffering on;
    }
}
```

### 5.3 Presigned S3 Upload & Download URLs in FastAPI (`boto3`)

Instead of streaming large files through FastAPI, return a short-lived presigned URL from `boto3`:

```python
import os
import uuid
from typing import Annotated, Any

import boto3
from botocore.config import Config
from fastapi import Depends, FastAPI, Query
from pydantic import BaseModel


S3_BUCKET = os.getenv("S3_BUCKET", "my-app-uploads")
AWS_REGION = os.getenv("AWS_REGION", "us-east-1")

app = FastAPI(title="FastAPI S3 Presigned URLs")


def get_s3_client():
    # Uses IAM Role credentials automatically on EC2 / ECS Fargate
    return boto3.client(
        "s3",
        region_name=AWS_REGION,
        config=Config(signature_version="s3v4"),
    )


class UploadRequest(BaseModel):
    filename: str
    content_type: str


class PresignedUploadResponse(BaseModel):
    object_key: str
    upload_url: str


@app.post("/files/presign-upload", response_model=PresignedUploadResponse)
def create_presigned_upload(
    payload: UploadRequest,
    s3: Annotated[Any, Depends(get_s3_client)],
) -> PresignedUploadResponse:
    object_key = f"uploads/{uuid.uuid4()}-{payload.filename}"
    upload_url = s3.generate_presigned_url(
        ClientMethod="put_object",
        Params={
            "Bucket": S3_BUCKET,
            "Key": object_key,
            "ContentType": payload.content_type,
        },
        ExpiresIn=300,  # 5 minutes
    )
    return PresignedUploadResponse(object_key=object_key, upload_url=upload_url)


@app.get("/files/presign-download")
def create_presigned_download(
    object_key: Annotated[str, Query(min_length=1)],
    s3: Annotated[Any, Depends(get_s3_client)],
) -> dict[str, str]:
    download_url = s3.generate_presigned_url(
        ClientMethod="get_object",
        Params={"Bucket": S3_BUCKET, "Key": object_key},
        ExpiresIn=300,
    )
    return {"download_url": download_url}
```

*(Note: `create_presigned_upload` and `create_presigned_download` are synchronous `def` routes because `boto3` is synchronous—FastAPI runs them in its threadpool automatically, or you can use `aioboto3` for pure async.)*

### 5.4 GitHub Actions CI/CD (`.github/workflows/deploy.yml`)

Test -> Build Docker -> Push to GHCR -> Deploy:

```yaml
name: CI/CD

on:
  push:
    branches: ["main"]

permissions:
  contents: read
  packages: write

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: astral-sh/setup-uv@v5
      - run: uv sync --locked
      - run: uv run pytest

  build-and-push:
    needs: test
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: docker/login-action@v3
        with:
          registry: ghcr.io
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}
      - uses: docker/build-push-action@v6
        with:
          context: .
          push: true
          tags: ghcr.io/${{ github.repository }}:${{ github.sha }}

  deploy:
    needs: build-and-push
    runs-on: ubuntu-latest
    steps:
      - name: Deploy new image
        run: echo "Trigger ECS update-service, Cloud Run deploy, or SSH pull here"
```

---

## 6. Common Beginner Mistakes

1. **Exposing Uvicorn directly on port `80` without Nginx or an ALB:** Leaves you without TLS termination, slow-client buffering, or rate-limiting protection.
2. **Forgetting `--proxy-headers` on Uvicorn:** Every user's IP shows up as `127.0.0.1` (or the ALB's private IP), breaking rate limiting and audit logs.
3. **Proxying file uploads through FastAPI to S3:** Reading a 200 MB upload into FastAPI RAM and forwarding it to S3 wastes memory and worker time. Always use presigned S3 URLs.
4. **Hardcoding AWS access keys (`AKIA...`) in `.env` or code:** Use IAM Roles on EC2/ECS/Lambda so temporary credentials rotate automatically.
5. **Running `--workers 4` inside every Kubernetes/ECS container:** Causes unnecessary memory overhead and CPU throttling; run `1` Uvicorn worker per container and scale replicas horizontally.

---

## 7. Real-World Usage

- **Small / MVP Stack:** Deploy FastAPI + managed Postgres on **Render, Railway, or Fly.io** with automatic HTTPS and `git push` deploys in 10 minutes.
- **Growth / Production AWS Stack:** **Route 53 (DNS) -> AWS ALB (ACM HTTPS) -> ECS Fargate (1 Uvicorn worker per container) -> RDS Proxy + RDS PostgreSQL (private subnet) + ElastiCache Redis + S3 presigned URLs**, deployed via GitHub Actions -> ECR.
- **AI / GPU Stack:** FastAPI API on Cloud Run or ECS calling **Modal** for serverless GPU inference.

---

## 8. Quick Cheat Sheet

| Tool / Service | Role in Production |
| :--- | :--- |
| `systemd` (`Restart=always`) | Keeps Gunicorn/Uvicorn alive across crashes and reboots |
| `gunicorn` + `uvicorn-worker` | Multi-worker ASGI process manager on VMs |
| Nginx / AWS ALB | TLS termination, slow-client buffering, WebSocket `Upgrade` |
| `--proxy-headers` | Lets Uvicorn trust `X-Forwarded-For` and `X-Forwarded-Proto` |
| Certbot / AWS ACM | Free, auto-renewing HTTPS certificates |
| IAM Role + VPC Private Subnet | Least-privilege permissions + isolated DB/Redis network |
| `boto3` Presigned URLs | Direct browser-to-S3 uploads/downloads without FastAPI bottleneck |
| RDS + RDS Proxy | Managed Postgres + safe connection pooling |
| ECS Fargate / Cloud Run | Serverless containers (no EC2 OS patching) |
| PaaS (Render, Fly.io, Railway) | Fastest path from Git repo to production HTTPS URL |

---

## 9. Practice Exercises

1. **Nginx + Uvicorn Header Check:** Trace what `request.client.host` and `request.url.scheme` return in FastAPI behind Nginx *with* and *without* `--proxy-headers`.
2. **Presigned URL Flow:** Using the code in Section 5.3, describe the exact 3 HTTP requests a browser makes to upload a profile avatar to S3 (1: `POST /files/presign-upload` to FastAPI, 2: `PUT <presigned_url>` directly to S3, 3: `PATCH /users/me` saving `object_key` in Postgres).
3. **Architecture Choice:** You are launching a 2-person SaaS MVP with FastAPI + Postgres + Redis. Compare deploying on Railway/Render vs. setting up AWS EKS (Kubernetes) from scratch—which would you pick and why?

---

## 10. Mastery Checkpoint

Before moving on, make sure you can answer:
- [ ] Why shouldn't you run `uvicorn` directly in an SSH session or expose it without Nginx/ALB?
- [ ] When should you use `gunicorn` with multiple workers vs. `1` Uvicorn worker per container?
- [ ] Which Nginx headers are required for WebSockets and for FastAPI to see the real client IP?
- [ ] Why do presigned S3 URLs protect your FastAPI server's memory and latency?
- [ ] What is the difference between EC2, ECS Fargate, AWS Lambda + Mangum, and Kubernetes?

---

> **Next:** [Chapter 9: Observability and Reliability →](./ch09-observability-and-reliability.md)
