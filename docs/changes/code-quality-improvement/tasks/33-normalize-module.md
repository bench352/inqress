# 33 — normalize-module

Estimate: ~70 changed lines

## Scope
Move phone parsing to a shared `service.normalize` module and make cross-module checkin helpers public.

## Spec

| File | Change |
|---|---|
| `backend/src/service/normalize.py` | New module with public `parse_phone(raw_phone, default_region)` moved verbatim from `participants._parse_phone` (:28-39), keeping the task 06 cache. |
| `backend/src/service/participants.py` | Delete `_parse_phone`; replace its calls (:82, :83, :188, :215, :236, :370, :612, :670) with `service.normalize.parse_phone`. |
| `backend/src/service/walk_in.py` | :126 call `service.normalize.parse_phone`. |
| `backend/src/service/data_source.py` | :341 call `service.normalize.parse_phone`. |
| `backend/src/service/checkin.py` | Rename `_insert_attendance` (:38) → `insert_attendance` and `_emit_attendance` (:91) → `emit_attendance`; update internal callers (:204, :208, :321, :328, :439, :446, :475, :484). |
| `backend/src/service/walk_in.py` | :397 and :406 call the public `service.checkin.insert_attendance` / `service.checkin.emit_attendance`. |

## Verify
- `uv run ruff format --check src/`
- `uv run ruff check src/`
- `uv run mypy src/`
- Same phone inputs (`+1...`, national with region, invalid, empty) → identical `(country_code, phone)` or `None` as before.
- Walk-in admit → attendance row and SSE events identical; `walk_in.py` has no `checkin._` calls.
