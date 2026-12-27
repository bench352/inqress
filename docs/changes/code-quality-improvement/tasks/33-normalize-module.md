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

## Verified
- Backend `uv run ruff format --check src/` (56 files), `uv run ruff check src/`, `uv run mypy src/` all pass.
- `parse_phone` outputs byte-identical before/after for 11 inputs (`+12025551234`, `+1 (202) 555-1234`, national HK `91234567`, national US `2125551234`, `+852 9123 4567`, `+44 20 7946 0958`, `020 7946 0958` GB, invalid `abc`, short `123`, empty, `None`) → `diff` empty.
- Container healthy; a temp walk-in participant admitted on event 70bfb993 → `activated=True`, `walk_in_waiting=False`, attendance row `method='walk-in'` with `checked_in_at`, SSE frames `ATTENDANCE` + `PARTICIPANT_CHANGED` notifications; temp rows removed and event mode restored.
- No `checkin._` or `_parse_phone` references remain; `walk_in.py` calls `service.normalize.parse_phone`, `service.checkin.insert_attendance`, `service.checkin.emit_attendance`.
- Browser: admin event detail for 70bfb993 renders (Cleanup Verify Event, 12 participants, walk-in guest codes); public walk-in form for the same event shows "Sign-up is currently closed." (walk-in `Forbidden` domain error translated to the closed state).

PR: #109
