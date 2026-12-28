# 35 — data-source-split

Needs: 09
Estimate: ~200 changed lines

## Scope
Split `service/data_source.py` into a package by concern, preserving behavior and the public API. Split into two tasks if non-move lines exceed 400.

## Spec

| File | Change |
|---|---|
| `backend/src/service/data_source/__init__.py` | Re-export the existing public API (dataclasses, `fetch_bytes`, `parse_fetched_file`, `preview`, `map_numbered_rows`, `plan_row_tracking`, `sheet_columns`, `sync_source`, `run_sync_task`, `schedule_poller`, `unschedule_poller`, all source CRUD helpers) so callers import `service.data_source` unchanged. |
| `backend/src/service/data_source/fetch.py` | Fetch and SSRF checks, former :130-237, moved unchanged. |
| `backend/src/service/data_source/preview.py` | Preview, former :239-264. |
| `backend/src/service/data_source/planning.py` | Dataclasses, `_differs`, mapping and matching plans, former :36-127 and :267-551. |
| `backend/src/service/data_source/sync.py` | Load spec, attempt/result recording, SSE and sync, former :554-725. |
| `backend/src/service/data_source/scheduler.py` | Poll job and schedule/unschedule as left by task 09, former :740-816. |
| `backend/src/service/data_source/crud.py` | Source list/get/create/update/delete/activate and validation, former :819-971. |
| `backend/src/service/data_source.py` | Deleted; fix imports inside the package to reference sibling modules. |

## Verify
- `uv run ruff format --check src/`
- `uv run ruff check src/`
- `uv run mypy src/`
- Preview, save, sync, poll tick and CRUD → same summaries, errors, SSE frames and HTTP responses as before.
- `service.data_source.preview` / `sync_source` / `schedule_poller` resolve from the package facade.

## Verified
- Backend `uv run ruff format --check src/` (62 files), `uv run ruff check src/`, `uv run mypy src/` all pass.
- Captured a deterministic service baseline before the split (CSV/HTML parsing errors, SSRF/host/header checks, `sheet_columns`, `map_numbered_rows`, `plan_row_tracking` create/update/detached/bad-phone plans, `_is_due` cases, poll interval, CRUD list/get/create/duplicate/update/activate/delete) and re-ran it after restart → `diff` empty. HTTP baseline (preview 400 detail, list 200 `[]`, invalid create 400 detail) is also byte-identical.
- Container script verified the package facade resolves every required symbol (`facade_missing []`), `schedule_poller` registers the `data_source_poller` interval job and `unschedule_poller` removes it, `run_sync_task` on a blocked URL emits the same two `DATA_SOURCE_SYNC` PROGRESS frames (start then failure detail), records `last_error`/`last_attempt_at`, releases the import lock, and `_poll_once` drives the same frames and attempt stamp; temp sources removed.
- Browser: `/admin/events/70bfb993…/dataSources` renders "Data sources / Cleanup Verify Event / ADD DATA SOURCE / No data sources yet…".

## Ruling
- Private module internals stay private: `_Spec`, `_differs`, `_now` live in `planning`, and `_is_due` / `_poll_interval_seconds` live in `scheduler`; the facade re-exports the public API only (dataclasses, fetch/preview/planning functions, sync, poller, CRUD).
- Former block boundaries adjusted to the nearest function: `sheet_columns` and `run_sync_task` moved with `planning`/`sync`, and fetch constants moved to `fetch.py`.
- Each module keeps its own `logger = logging.getLogger(__name__)`, so log logger names now carry the submodule suffix.

PR: #111
