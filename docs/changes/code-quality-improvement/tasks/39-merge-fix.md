# 39 — merge-fix

Estimate: ~10 changed lines

## Scope
Replace the double assignment in smart merge with one conditional per field and reuse phone computation.

## Spec

| File | Change |
|---|---|
| `backend/src/service/participants.py` | `_apply_smart_merge` (:177-193): set `email` and `raw_phone` with one conditional each — new value only when the existing value is blank and the new value is non-blank; compute `country_code`/`phone` via `_compute_phone_values(raw_phone, default_region)` (:235). Preserve the merge rule. |

## Verify
- `uv run ruff format --check src/`
- `uv run ruff check src/`
- `uv run mypy src/`
- Smart merge with new non-empty, existing non-empty, and both blank email/phone → same merged values as before.

## Verified
- Backend `uv run ruff format --check src/` (65 files), `uv run ruff check src/`, `uv run mypy src/` all pass.
- Exhaustive equivalence probe (`/tmp/opencode/t39/probe.py`, 3600 combinations of blank/whitespace/present email and raw_phone, title, replace_name) confirms identical merged values to the old double-assignment logic.
- Browser smart merge on event 70bfb993: first import created `MergeFix`; second import with the same email plus `rawPhone` `+1 202 555 0123` merged into the same row and filled `countryCode +1` / `phone 2025550123`. Temp row removed; event back to 12 participants.

## Ruling
- One conditional per field; `_compute_phone_values(raw_phone, default_region)` is spread into the returned dict so `country_code`/`phone` always derive from the merged `raw_phone`.

PR: #115
