# 06 — matching-perf

Estimate: ~90 changed lines

## Scope
Speed up participant matching while preserving match results exactly.

## Spec

| File | Change |
|---|---|
| backend/src/service/participants.py | - `apply_participant_rows` (~:570-589): hoist `by_id` and the values list above the row loop; append new/updated participants as produced instead of rebuilding per row.<br>- `_find_match` (~:92-168): build a normalized-name dict index for EXACT lookups; use `rapidfuzz.process.extract_one` over a precomputed lowercase name list for FUZZY; keep exact-holder, sure, unconfirmed/name-only and ambiguity semantics identical.<br>- Cache `_parse_phone` (memoization keyed by `(raw_phone, default_region)`). |

## Verify
- `uv run ruff format --check src/`
- `uv run ruff check src/`
- `uv run mypy src/`
- Same import payload before/after → identical created/skipped/merged/error results; large payload sync is faster.
