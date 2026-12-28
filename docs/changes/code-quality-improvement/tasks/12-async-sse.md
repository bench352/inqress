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

## Verified

- `uv run ruff format src/` (2 reformatted), `ruff check src/` clean, `mypy src/` Success 54 files.
- Host load script opened 46 concurrent SSE streams (40 admin + 6 companion) against the running dev server: all 46 returned 200 and held open. Browsers cap ~6 connections/host, so concurrency came from a non-browser client.
- Under that 46-stream load the browser stayed prompt: sync `GET /api/events/{id}` 8ms and check-in `POST /checkin/manual` 104ms (both 200). Async generators pin no worker thread.
- Admin sticky replay: a late subscriber received the in-progress PROGRESS in 6ms; after all jobs reached their terminal a fresh subscriber got no PROGRESS replay (sticky clears per event_type terminal). `GET /importResult/{id}` 200, created 60.
- Companion: sticky CHANGE_MODE delivered; after the client disconnected the subscription was removed promptly, so a re-subscribe got no CHANGE_MODE replay (companion sticky drops on last unsubscribe).

## Ruling

Auth is offloaded with `asyncio.to_thread` so the async generators never run sync DB on the event-loop thread; the auth functions stay sync and a pool thread is borrowed only for the brief query, not pinned for the stream's lifetime. This preserves the lazy initial auth and the periodic heartbeat re-verify exactly. Progress coalescing is task 13, not added here.

PR: #88
