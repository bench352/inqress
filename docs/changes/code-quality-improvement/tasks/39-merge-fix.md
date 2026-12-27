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
