# Chapter 6: Streaming

> **Navigation:** [← Chapter 5: Function and Tool Calling](./ch05-function-and-tool-calling.md) | [Phase 13 Home](./README.md) | [Chapter 7: Conversation Management →](./ch07-conversation-management.md)

---

## 1. Introduction

If you call an LLM without streaming, your FastAPI endpoint has to wait until the model finishes generating the **entire** response before sending a single byte back to the user. For a 600-token answer, that can mean 8–15 seconds of a blank loading spinner—and if a reverse proxy times out at 30 seconds, the request fails completely.

**Streaming** flips the experience: as soon as the model generates its first token (often in 200–500 ms), your FastAPI backend forwards it immediately over **Server-Sent Events (SSE)**. In this chapter, you will learn how to build production-ready streaming endpoints with `StreamingResponse`, handle client disconnects and `asyncio.CancelledError` without leaking upstream API calls or losing partial output, and accumulate streaming tool-call deltas safely.

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **Chapter 2: Provider Integration** (async OpenAI and Anthropic SDK clients).
- **Chapter 5: Function and Tool Calling** (tool definitions, `tool_call_id`, Pydantic argument validation).
- **Python `asyncio` and async generators** (`async def`, `yield`, `AsyncIterator`, `try ... finally`).
- **FastAPI basics** (`APIRouter`, `Request`, `StreamingResponse`).

---

## 3. Simple Point-by-Point Explanations

### Streaming Responses: TTFT vs. Total Latency
*Everyday Analogy:* Imagine ordering a 5-course meal. **Non-streaming** is waiting at an empty table for 45 minutes until all 5 courses are cooked and brought out together. **Streaming** is receiving the appetizer in 3 minutes while the kitchen continues cooking the main course.

Two metrics matter in LLM streaming:
- **TTFT (Time to First Token):** How long from sending the request until the user sees the *first* character. Streaming dramatically lowers *perceived* latency by making TTFT ~200–600 ms.
- **Total Latency:** The total time until the final token arrives. Streaming does not make the model generate faster overall (it may even add tiny framing overhead), but the user starts reading immediately.

### Server-Sent Events (SSE)
**Server-Sent Events (SSE)** is a standard HTTP protocol (`Content-Type: text/event-stream`) where the server keeps a single HTTP response open and pushes text events to the client over time.

Each event is separated by a blank line (`\n\n`):
```text
event: token
data: {"delta": "Hello"}

event: token
data: {"delta": " world"}

event: done
data: [DONE]

```
Key rules of SSE:
- **`data:` lines** carry your payload (almost always JSON so newlines inside LLM text don't break the SSE framing).
- **`event:` lines** (optional, defaults to `message`) let the frontend route different event types (`token`, `tool_start`, `error`, `done`).
- **`\n\n`** (two newlines) marks the end of one event.
- **`[DONE]`** is a widely used sentinel string (*a special marker value*, popularized by OpenAI) signaling that no more events will follow.

### HTTP Streaming (Chunked Transfer Encoding)
Under the hood, SSE is just a long-lived HTTP response using **chunked transfer encoding** (`Transfer-Encoding: chunked` in HTTP/1.1, or `DATA` frames in HTTP/2). Because the server does not know the total response size upfront, it omits `Content-Length` and flushes each chunk as soon as your Python async generator yields it.

### WebSockets vs. SSE: When to Use Which
*Everyday Analogy:* **SSE** is like a live radio broadcast—the station speaks continuously and you listen. **WebSockets** are like a phone call—both people can talk and interrupt each other at the exact same time.

| Feature | Server-Sent Events (SSE) | WebSockets |
| :--- | :--- | :--- |
| **Direction** | Unidirectional (Server → Client) | Bidirectional (Full-duplex — *two-way simultaneous communication*) |
| **Protocol** | Standard HTTP/1.1 or HTTP/2 | `ws://` / `wss://` upgrade |
| **Proxy & Auth Support** | Works with standard HTTP headers, Bearer tokens, CDNs | Requires sticky sessions (*routing a user's requests to the same backend server*) & WS proxy config |
| **Best For** | Chat UIs, token streaming, progress updates | Live audio/voice, real-time collaborative editing, mid-stream client interrupts |

For 95% of LLM text-generation endpoints in FastAPI, **SSE is simpler, stateless-friendly, and easier to scale** than WebSockets.

### Token Streaming & Async Generators (`AsyncIterator[str]`)
LLM providers do not stream whole paragraphs—they stream small text deltas (roughly one token or subword piece at a time). In Python, you represent this stream as an **async generator** typed as `AsyncIterator[str]`:
- Each `yield` produces one formatted SSE event string.
- FastAPI's `StreamingResponse` iterates over that `AsyncIterator[str]` and flushes each yielded chunk to the socket.

### `StreamingResponse` in FastAPI & Proxy Buffering Headers
Reverse proxies like **Nginx** buffer responses by default to optimize throughput—which silently breaks SSE by holding all tokens until the stream ends! To disable buffering end-to-end, always return these headers on `StreamingResponse`:
- `Cache-Control: no-cache, no-transform`
- `X-Accel-Buffering: no` (tells Nginx not to buffer)
- `Connection: keep-alive`

### Client Disconnection & `asyncio` Cancellation
*Everyday Analogy:* Imagine asking a chef to prepare a 10-course tasting menu, then walking out of the restaurant after the soup. If nobody tells the kitchen you left, they will keep cooking and charging you for all 10 courses.

What happens if the user closes their browser tab or clicks **"Stop generating"** 2 seconds into a 20-second response?
- If you do nothing, your FastAPI server keeps reading from the LLM provider and **keeps paying for tokens nobody will ever see**.
- In FastAPI, you check `await request.is_disconnected()` inside your streaming loop and handle `asyncio.CancelledError` in a `try ... except ... finally` block so you immediately close the upstream provider stream.

### Partial Output Handling
When a user aborts mid-stream (or the provider drops the connection after 300 tokens), you often still want to save those 300 tokens to your database with a status like `"aborted"` or `"partial"` so the conversation history stays coherent. Always buffer emitted text in a local `list[str]` and persist it in your `finally` / cleanup block.

### Streaming Structured Output & Tool-Call Deltas
*Everyday Analogy:* Receiving a streaming tool call is like receiving a jigsaw puzzle through a mail slot a few pieces at a time—you cannot assemble or verify the picture until all the pieces for that puzzle have arrived.

When an LLM streams a **tool call**, it does not send the complete JSON arguments in one chunk. Instead, it streams fragments like:
- Chunk 1 (`index=0`): `id="call_1"`, `name="get_weather"`, `arguments=""`
- Chunk 2 (`index=0`): `arguments='{"ci'`
- Chunk 3 (`index=0`): `arguments='ty": "Pa'`
- Chunk 4 (`index=0`): `arguments='ris"}'`

Notice that **partial JSON cannot be parsed by `json.loads()` or Pydantic** until all chunks for that `index` arrive! You must accumulate argument strings in a dictionary keyed by `index`, and only run `ArgsModel.model_validate_json()` once the tool call is complete. (Similarly, for streaming structured outputs, you can either validate the full JSON at the end or use partial-JSON parsers if your UI needs live field previews.)

### Streaming Events in Provider SDKs
Each provider SDK emits slightly different event objects:
- **OpenAI Responses API (`client.responses.stream`):** Emits typed semantic events such as `response.output_text.delta` (`.delta`), `response.function_call_arguments.delta` (`.delta`, `.item_id`), and `response.completed`.
- **OpenAI Chat Completions (`stream=True`):** Emits `ChatCompletionChunk` objects where `chunk.choices[0].delta.content` holds text and `chunk.choices[0].delta.tool_calls` holds delta objects with `.index`, `.id`, `.function.name`, and `.function.arguments`.
- **Anthropic Messages API (`client.messages.stream`):** Emits `message_start`, `content_block_start`, `content_block_delta` (with `delta.type == "text_delta"` or `"input_json_delta"`), and `message_stop`.

---

## 4. How It Works Under the Hood

Here is the end-to-end lifecycle of an SSE request, including both normal completion and client-initiated abort:

```mermaid
sequenceDiagram
    participant Client as Browser Client
    participant Proxy as Nginx Proxy
    participant API as FastAPI StreamingResponse
    participant LLM as LLM Provider Stream

    Client->>Proxy: POST /chat/stream
    Proxy->>API: Forward request
    API-->>Proxy: 200 OK text/event-stream X-Accel-Buffering no
    Proxy-->>Client: Flush headers immediately

    API->>LLM: Open async upstream stream
    loop For each token delta
        LLM-->>API: Token delta event
        API->>API: Check request.is_disconnected()
        API-->>Client: yield data delta JSON
    end

    alt Normal Completion
        LLM-->>API: Stream finished
        API-->>Client: yield event done [DONE]
        API->>API: Save complete message to DB
    else Client Closes Tab or Aborts
        Client--xAPI: TCP connection closed
        API->>API: CancelledError or is_disconnected()
        API->>LLM: Close upstream stream immediately
        API->>API: Save partial tokens with status aborted
    end
```

And here is how tool-call delta accumulation works when the model streams parallel tool calls:

```mermaid
flowchart LR
    D1["Delta index 0: id, name"] --> B0["Buffer index 0"]
    D2["Delta index 0: arg chunk 1"] --> B0
    D3["Delta index 1: id, name"] --> B1["Buffer index 1"]
    D4["Delta index 0: arg chunk 2"] --> B0
    D5["Delta index 1: arg chunk 1"] --> B1
    B0 --> V0["Stream end: model_validate_json()"]
    B1 --> V1["Stream end: model_validate_json()"]
```

> **Deep Dive (Optional / Skim for Now):**
> Because ASGI (*Asynchronous Server Gateway Interface*) servers (like Uvicorn) detect a closed socket either when writing the next chunk or via a background receive task (`request.is_disconnected()`). If the upstream LLM pauses for 3 seconds between tokens, polling `await request.is_disconnected()` before yielding—or racing `anext(stream)` against a disconnect watcher—lets you abort without waiting for the next token. Also, if your `finally` block awaits an async DB write after `CancelledError` was raised, wrap that DB save in `asyncio.shield(...)` or use a fresh background task so the save itself isn't cancelled!

---

## 5. Step-by-Step Code Examples

### Example 1: Async Generator & SSE Formatter

Always serialize payloads as JSON inside `data:` so embedded newlines in LLM output never corrupt the SSE frame.

```python
import asyncio
import json
from collections.abc import AsyncIterator
from typing import Any


def format_sse(data: dict[str, Any] | str, event: str | None = None) -> str:
    """Format a single Server-Sent Event frame."""
    payload = data if isinstance(data, str) else json.dumps(data)
    lines: list[str] = []
    if event is not None:
        lines.append(f"event: {event}")
    # SSE requires each line of data to be prefixed with 'data: '; [""] handles empty strings
    for line in payload.splitlines() or [""]:
        lines.append(f"data: {line}")
    return "\n".join(lines) + "\n\n"


async def fake_llm_stream(prompt: str) -> AsyncIterator[str]:
    """Simulate an async LLM token stream."""
    words = f"Streaming response for: {prompt}".split(" ")
    for word in words:
        await asyncio.sleep(0.05)
        yield word + " "


async def sse_token_generator(prompt: str) -> AsyncIterator[str]:
    """Convert raw token deltas into SSE-formatted frames."""
    async for token in fake_llm_stream(prompt):
        yield format_sse({"delta": token}, event="token")
    yield format_sse("[DONE]", event="done")
```

### Example 2: FastAPI `StreamingResponse` with Disconnect, Cancellation, and Partial Save

This example shows how to combine `StreamingResponse`, proxy headers, `request.is_disconnected()`, `asyncio.CancelledError` cleanup, closing the upstream stream, and saving partial output.

```python
import asyncio
import json
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Protocol

from fastapi import APIRouter, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

router = APIRouter(prefix="/chat", tags=["chat"])


class ChatStreamRequest(BaseModel):
    conversation_id: str
    prompt: str


class UpstreamStream(Protocol):
    # Ellipsis (...) marks a Protocol method stub without an implementation
    def __aiter__(self) -> AsyncIterator[str]: ...
    async def aclose(self) -> None: ...


@asynccontextmanager
async def open_provider_stream(prompt: str) -> AsyncIterator[UpstreamStream]:
    """Simulated provider stream context manager with explicit close."""
    closed = False

    class _MockStream:
        def __aiter__(self) -> AsyncIterator[str]:
            return self._gen()

        async def _gen(self) -> AsyncIterator[str]:
            for word in ["Hello", " from", " FastAPI", " streaming!"]:
                if closed:
                    break
                await asyncio.sleep(0.05)
                yield word

        async def aclose(self) -> None:
            nonlocal closed
            closed = True

    stream = _MockStream()
    try:
        yield stream
    finally:
        await stream.aclose()


async def save_assistant_message(
    conversation_id: str, content: str, status: str
) -> None:
    """Persist completed or partial output to the database."""
    # Replace with real SQLAlchemy async session insert/commit; '_' discards unused args
    _ = (conversation_id, content, status)


@router.post("/stream")
async def stream_chat(
    body: ChatStreamRequest, request: Request
) -> StreamingResponse:
    async def event_generator() -> AsyncIterator[str]:
        chunks: list[str] = []
        status = "completed"

        try:
            async with open_provider_stream(body.prompt) as stream:
                async for delta in stream:
                    if await request.is_disconnected():
                        status = "aborted"
                        await stream.aclose()
                        break

                    chunks.append(delta)
                    yield f"event: token\ndata: {json.dumps({'delta': delta})}\n\n"

            if status == "completed":
                yield "event: done\ndata: [DONE]\n\n"

        except asyncio.CancelledError:
            status = "aborted"
            raise  # Re-raise so asyncio completes task cancellation cleanly
        except Exception as exc:
            status = "error"
            yield f"event: error\ndata: {json.dumps({'error': str(exc)})}\n\n"
        finally:
            partial_text = "".join(chunks)
            if partial_text:
                # Shield DB persistence so cancellation doesn't abort the save
                await asyncio.shield(
                    save_assistant_message(
                        body.conversation_id, partial_text, status
                    )
                )

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "X-Accel-Buffering": "no",
            "Connection": "keep-alive",
        },
    )
```

### Example 3: Accumulating Streaming Tool-Call Deltas by `index`

When the model streams one or more tool calls, accumulate fragments by `index` before parsing JSON and validating with Pydantic.

```python
from dataclasses import dataclass, field
from typing import Any

from pydantic import BaseModel, ValidationError


class WeatherArgs(BaseModel):
    city: str
    unit: str = "celsius"


@dataclass
class ToolCallBuffer:
    id: str = ""
    name: str = ""
    argument_chunks: list[str] = field(default_factory=list)

    @property
    def raw_arguments(self) -> str:
        return "".join(self.argument_chunks)


class ToolCallAccumulator:
    """Accumulates streaming tool-call deltas keyed by tool index."""

    def __init__(self) -> None:
        self._buffers: dict[int, ToolCallBuffer] = {}

    def add_delta(self, delta: dict[str, Any]) -> None:
        idx = int(delta["index"])
        # Get existing buffer for this tool index, or create and store a new one
        buf = self._buffers.setdefault(idx, ToolCallBuffer())

        if delta.get("id"):
            buf.id = delta["id"]
        fn = delta.get("function") or {}
        if fn.get("name"):
            buf.name = fn["name"]
        if fn.get("arguments"):
            buf.argument_chunks.append(fn["arguments"])

    def finalize(self) -> list[ToolCallBuffer]:
        return [self._buffers[idx] for idx in sorted(self._buffers)]


# Simulated stream of OpenAI-style tool-call deltas
deltas: list[dict[str, Any]] = [
    {"index": 0, "id": "call_1", "function": {"name": "get_weather", "arguments": ""}},
    {"index": 0, "function": {"arguments": '{"city": "Tok'}},
    {"index": 1, "id": "call_2", "function": {"name": "get_weather", "arguments": '{"city": "'}},
    {"index": 0, "function": {"arguments": 'yo", "unit": "celsius"}'}},
    {"index": 1, "function": {"arguments": 'Paris"}'}},
]

acc = ToolCallAccumulator()
for d in deltas:
    acc.add_delta(d)

for tc in acc.finalize():
    try:
        parsed = WeatherArgs.model_validate_json(tc.raw_arguments)
        print(f"{tc.id} -> {tc.name}({parsed.city}, {parsed.unit})")
    except ValidationError as exc:
        print(f"Invalid tool args for {tc.id}: {exc}")
```

---

## 6. Common Beginner Mistakes

1. **Yielding raw text with newlines instead of JSON:**
   If a token contains `\n\n`, raw `f"data: {token}\n\n"` breaks SSE framing and splits one event into two. Always wrap tokens in JSON (`json.dumps({"delta": token})`).
2. **Forgetting `X-Accel-Buffering: no`:**
   Everything works locally on `uvicorn`, then breaks in production behind Nginx because Nginx buffers the response until the stream finishes.
3. **Using a synchronous generator (`def`) with blocking calls inside `StreamingResponse`:**
   Blocking `time.sleep()` or sync HTTP calls inside `StreamingResponse` starves the FastAPI event loop. Always use `async def` + `async for` with async SDK clients.
4. **Parsing partial JSON on every tool-call delta:**
   Calling `json.loads()` on `'{"city": "Tok'` raises `JSONDecodeError`. Always buffer by `index` and validate only after the stream finishes that tool call.
5. **Swallowing `asyncio.CancelledError` or forgetting to close the upstream stream:**
   If you catch `Exception` you won't catch `CancelledError` (which inherits from `BaseException` in Python 3.8+), and if you don't close the provider stream in `finally`, you keep paying for abandoned generations.

---

## 7. Real-World Usage in FastAPI Backends

In production FastAPI backends:
- **Frontend consumption:** Standard browser `EventSource` only supports `GET` requests and cannot send `Authorization: Bearer ...` headers or JSON POST bodies. In practice, frontends use `fetch()` with `POST` and read `response.body.getReader()` (or `@microsoft/fetch-event-source`) to parse your SSE stream.
- **Provider SDK integration:** Use `async with client.responses.stream(...) as stream:` (OpenAI) or `async with client.messages.stream(...) as stream:` (Anthropic). Both context managers automatically close the underlying HTTP connection when you exit the `async with` block on disconnect or error.
- **Streaming + Tool Loops:** When a turn produces tool calls instead of text, emit an SSE status event like `event: tool_status` (`{"tool": "lookup_order", "status": "running"}`) while your backend executes the tool, then stream the final assistant answer tokens on the same SSE connection.

---

## 8. Quick Cheat Sheet

| Concept | Key Syntax / Header | Purpose |
| :--- | :--- | :--- |
| **SSE Content-Type** | `media_type="text/event-stream"` | Tells client/browser this is an SSE stream |
| **Proxy No-Buffer** | `X-Accel-Buffering: no`, `Cache-Control: no-cache, no-transform` | Prevents Nginx/CDN from buffering chunks |
| **SSE Frame** | `event: token\ndata: {"delta": "hi"}\n\n` | Standard event framing with blank-line delimiter |
| **Disconnect Check** | `if await request.is_disconnected(): break` | Stop generating when client drops |
| **Cancel Cleanup** | `except asyncio.CancelledError:` + `finally:` | Close upstream stream & `asyncio.shield()` partial save |
| **Tool Delta Buffer** | `dict[int, ToolCallBuffer]` keyed by `index` | Reassemble parallel tool-call JSON before validating |

---

## 9. Practice Exercises

1. **SSE Heartbeat Keepalive:** Modify `sse_token_generator` so that if the upstream LLM takes longer than 5 seconds to emit a token (use `asyncio.wait_for`), it yields an SSE comment line `": keepalive\n\n"` so load balancers don't close idle connections.
2. **Anthropic Event Adapter:** Write an async generator function that maps Anthropic-style stream events (`content_block_delta` with `text_delta` vs. `input_json_delta`, and `message_stop`) into unified `{"type": "token" | "tool_delta" | "done", ...}` SSE events.
3. **Partial Save Verification:** Write a `pytest` test using `httpx.AsyncClient` with `ASGITransport` that cancels a streaming request after receiving 2 events and verifies that `save_assistant_message` was called with `status="aborted"` and the 2 received chunks.

---

## 10. Mastery Checkpoint

Before moving on to Chapter 7, make sure you can answer:
- [ ] What is the difference between **TTFT** and **total latency**, and which one does streaming improve?
- [ ] Why must SSE responses include `X-Accel-Buffering: no` and `Cache-Control: no-cache` in production?
- [ ] When should you choose **WebSockets** over **SSE**?
- [ ] How do you prevent wasting LLM tokens and losing partial output when a user closes their browser mid-stream?
- [ ] Why must streaming tool-call arguments be accumulated by `index` before running `model_validate_json()`?
