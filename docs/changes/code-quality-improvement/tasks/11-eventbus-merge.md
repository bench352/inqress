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
