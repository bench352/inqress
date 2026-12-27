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

## Verified
- `uv run ruff format src/` (52 unchanged), `ruff check src/` All checks passed, `mypy src/` Success 52 files.
- Equivalence self-check: reconstructed the original `_name_relation` + `_find_match` as an oracle; 4800 randomized comparisons (EXACT + FUZZY) returned identical matches; incremental `put()` equals a per-row rebuild; multi-fuzzy ambiguity (two fuzzy names sharing one email) preserved.
- Benchmark: N=3000 EXACT all-create, matching old 4.40s → new 0.20s (22x). Large 5000-row import row phase ~60s → ~32s.
- Browser (event a3ca17f7): created 5 new names → 5 created; re-import identical → 5 skipped; same email + fill blank phone → 1 merged (phone populated, email kept); same email + new title with overwrite → 1 overwritten (title "Dr"). Match results preserved end-to-end.

Ruling: used `rapidfuzz.process.extract(..., score_cutoff=85, limit=None)` rather than `extractOne`. `extractOne` returns only the single best name match and would drop additional above-threshold names that join `sure`/ambiguity, changing results; `process.extract` keeps the full candidate set, preserving semantics. Match outcome is order-independent (only ever picks `sure[0]`/`exact_holders[0]` when count==1). An exact-name row with a differing email and no shared contact still CREATEs (original `_find_match` rejects it via `emails_differ`); this is preserved, not a regression.

PR: #82
