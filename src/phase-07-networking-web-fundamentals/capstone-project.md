# Phase 7 Capstone Project: Framework-Free HTTP Server, Client & REST API

> **Navigation:** [← Chapter 8: Build a Simple HTTP Server](./ch08-build-a-simple-http-server.md) | [Phase 7 Home](./README.md)

## Goal
Build a simple HTTP server and a client that communicates with it, then design a small REST API (e.g., `/health`, `/items`, `/items/{id}`) **without using any web framework** (no FastAPI, Django, or Flask).

## Requirements Checklist
- [ ] **Raw socket server** (`socket`) with HTTP request parsing, routing, and JSON responses.
- [ ] **Client** using raw `socket`, then `httpx`.
- [ ] **A bare WSGI and a bare ASGI version** of the exact same REST API (`wsgiref` + pure ASGI `async def app(scope, receive, send)`).
- [ ] **Automated `pytest` suite** that exercises all three server implementations (raw socket, WSGI, ASGI).

---

## Suggested Project Layout
```text
http-from-scratch/
├── pyproject.toml
├── README.md
├── src/
│   └── http_from_scratch/
│       ├── __init__.py
│       ├── router.py        # Shared in-memory items store & route logic
│       ├── raw_server.py    # Raw TCP socket HTTP/1.1 server
│       ├── raw_client.py    # Raw socket HTTP client
│       ├── wsgi_app.py      # Bare PEP 3333 WSGI app (served with wsgiref)
│       └── asgi_app.py      # Bare ASGI app (served with uvicorn)
└── tests/
    └── test_servers.py      # Exercises raw socket, WSGI, and ASGI with httpx
```

## Testing Tip
- For **WSGI**, you can test directly with `httpx.Client(transport=httpx.WSGITransport(app=wsgi_app))` or spin up `wsgiref.simple_server` in a background thread on port `0` (OS-assigned free port).
- For **ASGI**, you can test directly with `httpx.AsyncClient(transport=httpx.ASGITransport(app=asgi_app), base_url="http://test")`.
- For the **raw socket server**, bind to `("127.0.0.1", 0)` in a daemon thread, read `sock.getsockname()[1]` for the assigned port, and connect with both your raw `socket` client and `httpx.get(...)`! (See [Chapter 3: TCP & UDP, Example 1](./ch03-tcp-and-udp.md) for the `port=0` + `sock.getsockname()[1]` pattern.)

---

> **Next Phase:** [Phase 8: Python Runtime and Standard Library Internals →](../phase-08-runtime-stdlib-internals/README.md)
