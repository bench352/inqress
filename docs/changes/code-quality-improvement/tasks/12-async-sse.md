# 12 — async-sse

Needs: 11
Estimate: ~130 changed lines

## Scope
Both SSE generators become async over per-subscription `asyncio.Queue`s; sync publishers push thread-safely.

## Spec

| File | Change |
|---|---|
| `backend/src/service/event_stream.py` | `StreamBus` subscriptions use `asyncio.Queue` bound to the running loop; sync `send`/`close_all` push through `loop.call_soon_threadsafe`, skipping closed loops and catching `RuntimeError`. Sticky replay is enqueued on subscribe. |
| `backend/src/api/streams.py` | `stream_events` becomes `async def`; awaits the queue with a 15s timeout, keeps the `data={}` heartbeat (`:29-34`), unsubscribes in `finally` on `GeneratorExit`/`CancelledError`. Auth stays sync (`check_event_exists`). |
| `backend/src/api/companion.py` | `companion_streams` becomes `async def`; awaits the queue, breaks on the `None` sentinel, keeps the `data="{}"` heartbeat and heartbeat re-verify, unsubscribes in `finally`. Auth stays sync (`verify_companion_for_event`); generators add no DB access. |

## Verify

- Backend: `uv run ruff format --check src/`, `uv run ruff check src/`, `uv run mypy src/`.
- Open 40+ admin and companion streams; sync routes and check-in scans still respond promptly.
- Disconnect a client; its subscription is removed.
