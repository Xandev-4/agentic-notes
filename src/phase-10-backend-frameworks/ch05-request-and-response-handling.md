# Chapter 5: Request and Response Handling

> **Navigation:** [← Chapter 4: Validation and Serialization](./ch04-validation-and-serialization.md) | [Phase 10 Home](./README.md) | [Chapter 6: Authentication and Security →](./ch06-authentication-and-security.md)

---

## 1. Introduction

Real-world APIs do much more than accept a JSON dictionary and return a JSON dictionary. Clients send custom HTTP headers, browser cookies, multipart file uploads, and HTML forms. In return, your server might need to stream a 500 MB CSV export without running out of memory, push live AI tokens over Server-Sent Events (SSE), serve a file download, redirect a user to S3 with a presigned URL, or open a bidirectional WebSocket.

In this chapter, you'll learn every request and response primitive FastAPI and Starlette give you—and how to use them safely in production without blocking your event loop or crashing your server with an Out-Of-Memory (OOM) error.

---

## 2. Prerequisites

- [Chapter 2: FastAPI Routing and Requests](./ch02-fastapi-routing-and-requests.md) — route decorators, status codes, and basic request parameters.
- [Chapter 4: Validation and Serialization](./ch04-validation-and-serialization.md) — `Annotated`, Pydantic v2 DTOs, and `ORJSONResponse`.

---

## 3. Simple Point-by-Point Explanations

### 1. Headers (`Header`, `Response.headers`)
- **Plain analogy:** Headers are the shipping label on the outside of a package—metadata like tracking IDs, API versions, or client user-agents—separate from the JSON payload inside.
- **Technical meaning:**
  - Read incoming headers with `Annotated[str | None, Header()]`. FastAPI automatically converts Python underscores to HTTP hyphens (e.g., `x_request_id` reads `X-Request-Id`; pass `convert_underscores=False` if a header literally uses underscores).
  - Set outgoing headers by injecting `response: Response` into your endpoint and assigning `response.headers["X-Request-Id"] = "..."`, or passing `headers={...}` to a custom `Response`.

### 2. Cookies (`Cookie`, `response.set_cookie`)
- **Plain analogy:** A cookie is a stamped wristband a theme park gives you at the gate so every ride knows you already paid, without asking for your ticket again.
- **Technical meaning:** Read cookies with `Annotated[str | None, Cookie()]`. Set cookies via `response.set_cookie(key="theme", value="dark", httponly=True, secure=True, samesite="lax")` and remove them with `response.delete_cookie("theme")`.

### 3. JSON Responses & Custom Responses
- **Plain analogy:** By default, FastAPI packs every response in a standard JSON box. Sometimes you need a webpage, plain text, a redirect sign, or a faster box.
- **Technical meaning:**
  - **`JSONResponse`:** FastAPI's default; serializes Python dicts/lists via `jsonable_encoder`.
  - **`ORJSONResponse`:** Drop-in replacement powered by `orjson` for much faster JSON encoding.
  - **`HTMLResponse`:** Returns `text/html` (useful for HTML snippets or server-rendered pages).
  - **`PlainTextResponse`:** Returns `text/plain` (great for `/healthz` or `robots.txt`).
  - **`RedirectResponse`:** Returns `307` (default) or `302`/`303`/`301` with a `Location` header.

### 4. Form Data (`Form`)
- **Plain analogy:** HTML `<form>` submissions send key-value pairs like a paper form rather than nested JSON.
- **Technical meaning:** Use `Annotated[str, Form()]` to parse `application/x-www-form-urlencoded` or `multipart/form-data` fields. Requires the `python-multipart` package (`uv add python-multipart`).

### 5. File Uploads (`UploadFile`, Chunked Streaming)
- **Plain analogy:** If someone mails you a 2 GB encyclopedia, you don't try to memorize the whole book in your head at once—you read and copy it one page at a time.
- **Technical meaning:** Never use `file: bytes = File(...)` for large uploads—that loads the entire file into RAM and will OOM your worker on a 2 GB upload! Instead, use `file: UploadFile` (backed by Starlette's `SpooledTemporaryFile`, which spills to disk after a small threshold) and read in fixed chunks (`await file.read(1024 * 1024)`). Requires `python-multipart`.

### 6. Streaming Responses (`StreamingResponse`)
- **Plain analogy:** Instead of waiting to fill a 10,000-gallon tanker before driving it to the customer, you connect a hose and start flowing water immediately.
- **Technical meaning:** `StreamingResponse(async_generator(), media_type="text/csv")` sends chunks to the client as they are produced, keeping memory usage flat (`O(1)`) for large exports, logs, or proxied downloads.

### 7. Server-Sent Events (SSE — `text/event-stream`)
- **Plain analogy:** SSE is a one-way radio broadcast from server to client—perfect for live stock tickers, progress bars, or AI token streaming.
- **Technical meaning:** Built on `StreamingResponse(..., media_type="text/event-stream")`, each event is formatted as `data: <payload>\n\n` (optionally with `event:`, `id:`, and `retry:` lines). Set `Cache-Control: no-cache` and `X-Accel-Buffering: no` so reverse proxies like Nginx don't buffer chunks.

### 8. Content Negotiation (`Accept` Header)
- **Plain analogy:** A bilingual receptionist checks which language you asked for (`Accept: application/json` vs `text/csv`) and replies in that format.
- **Technical meaning:** Inspect `accept: Annotated[str, Header()] = "application/json"` (or `request.headers.get("accept")`) and return JSON, CSV, or HTML from the same endpoint—or `406 Not Acceptable` if unsupported.

### 9. Pagination Implementation (Offset vs. Cursor)
- **Plain analogy:** Offset pagination says "skip the first 10,000 people and give me 20." Cursor pagination says "find Alice (who I just saw) and give me the next 20 people after her."
- **Technical meaning:**
  - **Offset (`limit` + `offset`):** Simple (`OffsetPage` with `items`, `total`, `limit`, `offset`), great for small datasets or jump-to-page UIs, but slow on deep pages (`OFFSET 100000`) and drifts if new rows are inserted.
  - **Cursor (`cursor` + `limit`):** Uses an opaque token (e.g., last seen `created_at` + `id`) and returns `items`, `next_cursor`, `has_more`. Constant-time index lookup and no duplicate/skipped items on live feeds.

### 10. ETag and Caching Headers (`If-None-Match` -> `304 Not Modified`)
- **Plain analogy:** Instead of downloading a 5 MB menu every morning, you ask the restaurant: "Is the menu still version `v42`?" If yes, they just say "Still `v42`!" (`304 Not Modified`).
- **Technical meaning:** Compute a content hash/version as the `ETag` header. On repeat requests, clients send `If-None-Match: "<etag>"`. If it matches, return `Response(status_code=304)` with no body, saving bandwidth and serialization CPU.

### 11. File Downloads (`FileResponse`) and Presigned Object Storage (S3/R2)
- **Plain analogy:** `FileResponse` is handing a file from your own office desk. A **presigned URL** is handing the user a temporary VIP pass to pick up or drop off their box directly at the warehouse (S3/R2), so your office doesn't become a bottleneck.
- **Technical meaning:**
  - `FileResponse(path, filename="report.pdf", media_type="application/pdf")` streams a local file efficiently with `Content-Disposition: attachment`.
  - For large user uploads/downloads in production, your FastAPI endpoint generates a short-lived **presigned S3/R2 URL** (`boto3` / `aioboto3`) and returns it to the client, keeping 2 GB binary transfers completely off your Python workers.

### 12. WebSocket Endpoints Introduction (`@app.websocket`)
- **Plain analogy:** HTTP is a walkie-talkie (one speaks, then waits for a reply). A WebSocket is a phone call—both sides can talk at any time.
- **Technical meaning:** Declare `@app.websocket("/ws")`, accept the handshake with `await websocket.accept()`, loop on `await websocket.receive_text()` / `send_text()`, and catch `WebSocketDisconnect`. (We'll dive deep into rooms, auth, and Redis Pub/Sub scaling in Chapter 7.)

### 13. Templating with Jinja2 (`Jinja2Templates`)
- **Plain analogy:** A Jinja2 template is a mail-merge letter—an HTML file with `{{ user_name }}` placeholders filled in by your Python endpoint.
- **Technical meaning:** Use `templates = Jinja2Templates(directory="templates")` and return `templates.TemplateResponse(request=request, name="home.html", context={"title": "Dashboard"})` (note Starlette/FastAPI's modern `request=` first signature).

---

## 4. How It Works Under the Hood

Here is how FastAPI handles streaming uploads, Server-Sent Events, and presigned S3/R2 offloading without exhausting worker memory:

```mermaid
flowchart TB
    subgraph UploadFlow["1. Chunked UploadFlow (No OOM)"]
        U1["Client 2GB File"] -->|"multipart/form-data"| U2["UploadFile (SpooledTemporaryFile)"]
        U2 -->|"await file.read(1MB)"| U3["Async Chunk Loop -> Disk / Stream"]
    end

    subgraph SSEFlow["2. Server-Sent Events (SSE)"]
        S1["Async Generator"] -->|"yield 'data: token\\n\\n'"| S2["StreamingResponse (text/event-stream)"]
        S2 -->|"Live Chunks"| S3["Browser EventSource"]
    end

    subgraph S3Flow["3. Presigned S3 / R2 Offload"]
        P1["Client"] -->|"POST /uploads/presign"| P2["FastAPI (Auth + Metadata)"]
        P2 -->|"Short-lived Signed URL"| P1
        P1 -->|"Direct PUT Binary"| P3["S3 / Cloudflare R2"]
    end
```

---

## 5. Step-by-Step Code Examples

### Example 1: Headers, Cookies, Forms, and Custom Responses

```python
import html
from typing import Annotated

from fastapi import Cookie, FastAPI, Form, Header, Response
from fastapi.responses import HTMLResponse, PlainTextResponse, RedirectResponse

app = FastAPI()


@app.get("/whoami")
async def whoami(
    response: Response,
    user_agent: Annotated[str | None, Header()] = None,
    session_theme: Annotated[str | None, Cookie()] = None,
) -> dict[str, str | None]:
    response.headers["X-API-Version"] = "1.0"
    response.set_cookie(
        key="session_theme",
        value=session_theme or "light",
        httponly=True,
        secure=True,
        samesite="lax",
    )
    return {"user_agent": user_agent, "theme": session_theme}


@app.post("/contact")
async def submit_contact(
    name: Annotated[str, Form()],
    message: Annotated[str, Form()],
) -> HTMLResponse:
    safe_name = html.escape(name)
    safe_message = html.escape(message)
    return HTMLResponse(f"<h1>Thanks, {safe_name}!</h1><p>Received: {safe_message}</p>")


@app.get("/healthz", response_class=PlainTextResponse)
async def healthz() -> str:
    return "ok"


@app.get("/old-docs")
async def old_docs() -> RedirectResponse:
    return RedirectResponse(url="/docs", status_code=307)
```

### Example 2: Safe Chunked `UploadFile` + `FileResponse` + `StreamingResponse` + SSE

```python
import asyncio
from collections.abc import AsyncIterator
from pathlib import Path

from fastapi import FastAPI, HTTPException, UploadFile
from fastapi.responses import FileResponse, StreamingResponse

app = FastAPI()
UPLOAD_DIR = Path("/tmp/fastapi_uploads")
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
CHUNK_SIZE = 1024 * 1024  # 1 MiB


@app.post("/upload")
async def upload_large_file(file: UploadFile) -> dict[str, object]:
    if not file.filename:
        raise HTTPException(status_code=400, detail="Missing filename")

    safe_name = Path(file.filename).name
    dest = UPLOAD_DIR / safe_name
    total_bytes = 0

    with dest.open("wb") as out:
        while chunk := await file.read(CHUNK_SIZE):
            out.write(chunk)
            total_bytes += len(chunk)

    await file.close()
    return {"filename": safe_name, "bytes_written": total_bytes}


@app.get("/download/{filename}")
async def download_file(filename: str) -> FileResponse:
    path = UPLOAD_DIR / Path(filename).name
    if not path.is_file():
        raise HTTPException(status_code=404, detail="File not found")
    return FileResponse(path=path, filename=path.name, media_type="application/octet-stream")


@app.get("/export.csv")
async def stream_csv() -> StreamingResponse:
    async def generate_rows() -> AsyncIterator[str]:
        yield "id,name\n"
        for i in range(1, 1001):
            yield f"{i},item_{i}\n"
            await asyncio.sleep(0)  # Yield control to the event loop so a large loop doesn't starve other requests

    return StreamingResponse(
        generate_rows(),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="export.csv"'},
    )


@app.get("/events")
async def sse_stream() -> StreamingResponse:
    async def event_generator() -> AsyncIterator[str]:
        for step in range(1, 6):
            yield f"id: {step}\nevent: progress\ndata: {{\"step\": {step}}}\n\n"
            await asyncio.sleep(0.5)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
```

### Example 3: Content Negotiation, ETag Caching, and Offset vs. Cursor Pagination

```python
import hashlib
import html
from typing import Annotated, Generic, TypeVar

from fastapi import FastAPI, Header, Query, Response
from fastapi.responses import JSONResponse, PlainTextResponse
from pydantic import BaseModel

app = FastAPI()
T = TypeVar("T")


class OffsetPage(BaseModel, Generic[T]):
    items: list[T]
    total: int
    limit: int
    offset: int


class CursorPage(BaseModel, Generic[T]):
    items: list[T]
    next_cursor: str | None
    has_more: bool


class NoteOut(BaseModel):
    id: int
    text: str


NOTES = [NoteOut(id=i, text=f"Note {i}") for i in range(1, 26)]


@app.get("/notes/offset", response_model=OffsetPage[NoteOut])
async def list_notes_offset(
    limit: Annotated[int, Query(ge=1, le=50)] = 10,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> OffsetPage[NoteOut]:
    return OffsetPage(
        items=NOTES[offset : offset + limit],
        total=len(NOTES),
        limit=limit,
        offset=offset,
    )


@app.get("/notes/cursor", response_model=CursorPage[NoteOut])
async def list_notes_cursor(
    limit: Annotated[int, Query(ge=1, le=50)] = 10,
    cursor: Annotated[int | None, Query(ge=0)] = None,
) -> CursorPage[NoteOut]:
    start_id = cursor or 0
    filtered = [n for n in NOTES if n.id > start_id]
    page_items = filtered[:limit]
    has_more = len(filtered) > limit
    next_cursor = str(page_items[-1].id) if has_more and page_items else None
    return CursorPage(items=page_items, next_cursor=next_cursor, has_more=has_more)


@app.get("/config")
async def get_config(
    if_none_match: Annotated[str | None, Header()] = None,
    accept: Annotated[str, Header()] = "application/json",
) -> Response:
    payload = '{"feature_x": true, "version": 3}'
    etag = f'"{hashlib.sha256(payload.encode()).hexdigest()[:16]}"'

    if if_none_match == etag:
        return Response(status_code=304, headers={"ETag": etag})

    if "text/plain" in accept:
        return PlainTextResponse("feature_x=true\nversion=3\n", headers={"ETag": etag})

    return JSONResponse(
        content={"feature_x": True, "version": 3},
        headers={"ETag": etag, "Cache-Control": "public, max-age=60"},
    )
```

### Example 4: Presigned S3/R2 Upload URL, WebSocket Intro, and Jinja2 Templates

```python
from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import HTMLResponse
from fastapi.templating import Jinja2Templates
from pydantic import BaseModel

app = FastAPI()
templates = Jinja2Templates(directory="templates")


class PresignRequest(BaseModel):
    filename: str
    content_type: str


@app.post("/uploads/presign")
async def create_presigned_upload(body: PresignRequest) -> dict[str, str]:
    # In production, call boto3/aioboto3 s3_client.generate_presigned_url("put_object", ...)
    object_key = f"uploads/{body.filename}"
    presigned_url = f"https://my-bucket.s3.amazonaws.com/{object_key}?X-Amz-Expires=300"
    return {"upload_url": presigned_url, "object_key": object_key}


@app.websocket("/ws/echo")
async def websocket_echo(websocket: WebSocket) -> None:
    await websocket.accept()
    try:
        while True:
            message = await websocket.receive_text()
            await websocket.send_text(f"echo: {message}")
    except WebSocketDisconnect:
        pass


@app.get("/dashboard", response_class=HTMLResponse)
async def dashboard(request: Request) -> HTMLResponse:
    return templates.TemplateResponse(
        request=request,
        name="dashboard.html",
        context={"username": "Ada", "active_jobs": 3},
    )
```

---

## 6. Common Beginner Mistakes

1. **Using `file: bytes = File(...)` for large uploads:** Reading a 2 GB file into `bytes` buffers the entire file in RAM and crashes the process. Always use `UploadFile` and read in chunks—or offload to S3/R2 with presigned URLs.
2. **Writing `await file.read()` with no size argument:** Calling `await file.read()` on an `UploadFile` still reads the whole file into memory at once! Always pass a chunk size like `await file.read(1024 * 1024)`.
3. **Forgetting `\n\n` at the end of SSE messages:** Browsers' `EventSource` waits for a blank line (`\n\n`) to dispatch an event. Missing the double newline makes the stream appear frozen.
4. **Using offset pagination on fast-changing feeds:** If new items are inserted while a user paginates with `offset`, they will see duplicate items on the next page. Use cursor pagination for feeds and infinite scroll.
5. **Trusting `file.filename` directly in file paths:** A malicious client can send `../../etc/passwd` as `file.filename` (path traversal). Always sanitize with `Path(file.filename).name` or generate a UUID filename.

---

## 7. Real-World Usage

- **AI Chat & Streaming APIs:** LLM backends return `StreamingResponse(..., media_type="text/event-stream")` so users see tokens appear in real time.
- **Media & Document Platforms:** APIs never proxy 500 MB videos through FastAPI workers; they issue presigned S3/Cloudflare R2 URLs so clients upload and download directly from object storage.
- **High-Traffic Read Endpoints:** Public configuration and catalog endpoints pair `ETag` + `If-None-Match` (`304 Not Modified`) with CDN `Cache-Control` headers to cut bandwidth and server CPU dramatically.

---

## 8. Quick Cheat Sheet

| Feature | FastAPI / Starlette Primitive | Key Note |
| :--- | :--- | :--- |
| Read header | `Annotated[str \| None, Header()]` | Auto-converts `_` to `-` |
| Set header | `response.headers["X-Key"] = "val"` | Inject `Response` parameter |
| Read / set cookie | `Cookie()` / `response.set_cookie(...)` | Use `httponly=True, secure=True` |
| Form fields | `Annotated[str, Form()]` | Needs `python-multipart` |
| Chunked upload | `file: UploadFile` + `await file.read(1MB)` | Avoids OOM on huge files |
| Stream response | `StreamingResponse(async_gen())` | `O(1)` memory for exports |
| SSE stream | `media_type="text/event-stream"` | End events with `\n\n` |
| File download | `FileResponse(path, filename=...)` | Sets `Content-Disposition` |
| ETag cache | Compare `If-None-Match` -> `304` | Return empty `Response(status_code=304)` |
| Jinja2 HTML | `templates.TemplateResponse(request=..., ...)` | Requires `jinja2` installed |
| WebSocket | `@app.websocket("/ws")` | `accept()`, `receive_text()`, `send_text()` |

---

## 9. Practice Exercises

1. **Chunked Uploader with Size Limit:** Extend the `/upload` endpoint so it tracks `total_bytes` as chunks arrive and aborts with `413 Content Too Large` if the upload exceeds 5 MiB.
2. **SSE Progress Stream:** Build a `/jobs/{job_id}/events` SSE endpoint that emits `progress` events from `0%` to `100%` every 0.2 seconds and finishes with a `done` event.
3. **ETag Endpoint:** Add `ETag` and `If-None-Match` support to a `GET /announcements` endpoint so repeated requests with a matching ETag return `304 Not Modified`.

---

## 10. Mastery Checkpoint

- [ ] Can I read and set HTTP headers and cookies in FastAPI?
- [ ] Do I know when to use `JSONResponse`, `ORJSONResponse`, `HTMLResponse`, `PlainTextResponse`, and `RedirectResponse`?
- [ ] Can I stream an `UploadFile` in chunks so a 2 GB upload never OOMs my server?
- [ ] Can I build a `StreamingResponse` and an SSE (`text/event-stream`) endpoint?
- [ ] Do I understand offset vs. cursor pagination schemas and when to choose each?
- [ ] Can I implement `ETag` + `If-None-Match` -> `304 Not Modified` caching?
- [ ] Do I know why presigned S3/R2 URLs beat proxying large files through FastAPI?
- [ ] Can I write a basic `@app.websocket` endpoint and render HTML with `Jinja2Templates`?

---

> **Next:** [Chapter 6: Authentication and Security →](./ch06-authentication-and-security.md)
