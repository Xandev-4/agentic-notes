# Phase 7: Computer Networking and Web Fundamentals

**Goal:** Understand how applications communicate over networks and how web APIs work internally — from IP packets, DNS, TCP/UDP, HTTP, and TLS to REST, Auth, and building raw socket, WSGI, and ASGI servers from scratch.

> **How to read this phase:** Every chapter opens with everyday analogies (postal addresses, phone books, sealed envelopes, hotel keycards) before exact networking & Python 3.13/3.14 standards, includes visual **Mermaid diagrams**, and marks deep protocol mechanics as **Deep Dive (Optional / Skim for Now)** so you build intuition first.

---

## Chapters

| # | Chapter | What You'll Learn | Notes |
| :---: | :--- | :--- | :--- |
| 1 | [Computer Networking Foundations](./ch01-computer-networking-foundations.md) | Client-server, IPv4/IPv6, MAC, ports, routers/switches/firewalls, LAN/WAN, OSI vs. TCP/IP, `socket`/`ipaddress`/`psutil` | [Read Chapter 1](./ch01-computer-networking-foundations.md) |
| 2 | [DNS](./ch02-dns.md) | Domain names, recursive vs. authoritative DNS, A/AAAA/CNAME/MX/TXT, TTL, `getaddrinfo`, async DNS, URL lifecycle | [Read Chapter 2](./ch02-dns.md) |
| 3 | [TCP and UDP](./ch03-tcp-and-udp.md) | Transport layer, 3-way handshake, sequence/ACK, flow & congestion control, UDP, `socket`/`selectors`/`socketserver`, `asyncio` streams | [Read Chapter 3](./ch03-tcp-and-udp.md) |
| 4 | [HTTP Protocol](./ch04-http-protocol.md) | Requests/responses, methods, status codes, headers, JSON, cookies/sessions, keep-alive, HTTP/1.1–3, CORS, SSE, WebSocket, `httpx` | [Read Chapter 4](./ch04-http-protocol.md) |
| 5 | [HTTPS and TLS](./ch05-https-and-tls.md) | Encryption, symmetric vs. asymmetric crypto, certificates & CAs, TLS handshake, validation, `ssl`, `certifi`, `cryptography` | [Read Chapter 5](./ch05-https-and-tls.md) |
| 6 | [REST API Design](./ch06-rest-api-design.md) | REST principles, resources, idempotency, offset vs. cursor pagination, filtering/sorting, versioning, errors, OpenAPI, GraphQL/gRPC | [Read Chapter 6](./ch06-rest-api-design.md) |
| 7 | [Authentication and Authorization](./ch07-authentication-and-authorization.md) | AuthN vs. AuthZ, salting, `bcrypt`/`argon2-cffi`, sessions, JWT (`PyJWT`/`joserfc`), refresh tokens, OAuth 2.0/OIDC, RBAC, `hmac` | [Read Chapter 7](./ch07-authentication-and-authorization.md) |
| 8 | [Build a Simple HTTP Server](./ch08-build-a-simple-http-server.md) | Listening on a port, parsing HTTP bytes, routing, keep-alive, `socket`, `http.server`, minimal WSGI (`wsgiref`), minimal ASGI | [Read Chapter 8](./ch08-build-a-simple-http-server.md) |

---

## Capstone Project

- [Phase 7 Capstone: Raw Socket, WSGI & ASGI HTTP Server + Client + Tests](./capstone-project.md)
