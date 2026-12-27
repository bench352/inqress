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
