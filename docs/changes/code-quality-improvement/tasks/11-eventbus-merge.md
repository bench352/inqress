# 11 — eventbus-merge

Estimate: ~160 changed lines

## Scope
One sticky-policy-parameterized stream bus and a separate `JobRegistry`.

## Spec

| File | Change |
|---|---|
| `backend/src/service/event_stream.py` | `StreamBus` generic class (`subscribe`, `unsubscribe`, `send`, `clear_sticky`) parameterized by sticky policy; `event_stream_manager` instance keeps sticky events until a terminal event clears them. |
| `backend/src/service/companion_stream.py` | `companion_stream_manager` as a `StreamBus` instance with mode-tagged subscribers, `send(modes=...)`, `close_all`, `count`, `get_modes_counts`; sticky for an event drops when its last subscriber unsubscribes (`:34-36`). |
| `backend/src/service/job_registry.py` | New `JobRegistry` with `is_job_active`, `mark_job_active`, `mark_job_done`, `store_result`, `get_result`; module instance `job_registry`. |
| `backend/src/api/events.py` | `mark_job_active` (`:391`) calls `job_registry`. |
| `backend/src/api/participants.py` | Three `mark_job_active` calls (`:62`, `:367`, `:398`) call `job_registry`. |
| `backend/src/api/streams.py` | `get_result` (`:47`) calls `job_registry`. |
| `backend/src/service/data_source.py` | `mark_job_done` (`:725`) calls `job_registry`. |
| `backend/src/service/participants.py` | `store_result` (`:782`) calls `job_registry`. |

## Verify

- Backend: `uv run ruff format --check src/`, `uv run ruff check src/`, `uv run mypy src/`.
- Admin stream: sticky progress replays to a late subscriber and clears on the terminal event.
- Companion stream: sticky drops when the last kiosk/scanner disconnects; token rotation still closes streams.

## Verified
- Backend: `ruff format` (5 reformatted), `ruff check` all pass, `mypy` Success 54 files. Safety grep: zero leftover job/result calls on either bus, zero references to the removed `EventStreamManager`/`CompanionStreamManager` classes.
- Mechanism proof (in-container, StreamBus exercised directly): 8/8 — admin sticky replays to late subscriber and clears on terminal; admin sticky survives last unsubscribe; companion sticky replays, respects `modes`, drops on last unsubscribe; `close_all` sentinel; `count`/`get_modes_counts`.
- Browser admin (event a3ca17f7): import 150 → 202; late subscriber's first frame is the replayed sticky PROGRESS (12 ms); terminal PROGRESS received; `importResult` → 200 (created 150) via `job_registry.get_result`; subscriber after terminal sees no PROGRESS replay (sticky cleared).
- Browser companion: pair → 200; mode change delivers sticky CHANGE_MODE; after the last kiosk unsubscribes a new kiosk gets no replay (sticky dropped); token rotate closes the open stream (sentinel + 401 reconnect → CLOSED).

## Ruling
Updated all 20 job/result caller sites, not only the seven named in the spec, so no bus retains job/result state. `StreamBus` tags admin subscribers with `mode=None` so `send(modes=None)` reaches them. `StickyPolicy` enum parameterizes the two retention rules (admin until-terminal, companion until-last-unsubscribe). Replaced the now-unused `service.event_stream` imports in `api/events.py`, `api/participants.py`, `api/data_source.py`, `api/spreadsheet.py` with `service.job_registry`.

PR: #87
