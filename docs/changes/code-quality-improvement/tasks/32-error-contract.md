# 32 — error-contract

Estimate: ~130 changed lines

## Scope
Move every `HTTPException` raise out of services into the API layer; preserve status codes, bodies and headers exactly.

## Spec

| File | Change |
|---|---|
| `backend/src/service/errors.py` | New module: domain exceptions (`NotFound`, `Conflict`, `Validation`, `Forbidden`, `Unauthorized`, `TooManyAttempts` with retry-after) carrying `detail`; no FastAPI import. |
| `backend/src/service/walk_in.py` | Replace `_reject` and direct raises (:39-40, :227) with domain errors; drop `fastapi` import. |
| `backend/src/service/checkin.py` | `_lookup_participant_for_checkin` (:525-563) and `checkin_assisted` (:603) raise domain errors; `checkin_manual` (:467-472) catches the domain error instead of `HTTPException`. |
| `backend/src/service/participants.py` | `update_participant` (:371, :393) and `bulk_delete` (:495) raise domain errors. |
| `backend/src/service/auth.py` | - `verify_session_cookie` (:120, :138, :151, :159, :169) and `verify_companion_for_event` (:288, :300, :307) raise `Unauthorized`.<br>- Rename cookie helpers public: `set_session_cookie` (:207), `clear_session_cookie` (:244), `set_companion_cookie` (:259), `clear_companion_cookie` (:276); update the internal call at :176. |
| `backend/src/api/auth.py` | Use public cookie helpers (:119, :133); add `require_session` dependency translating `Unauthorized` to the existing 401; use it on logout and session. |
| `backend/src/api/companion.py` | - Use public cookie helpers (:56, :83).<br>- Translate `Unauthorized` to 401 in `_companion_dep`, stream verify/re-verify (:96, :112-114) and display (:189).<br>- Replace legacy `db.query` (:30-77) with `select()`. |
| `backend/src/api/walk_in.py` | Translate domain errors to `HTTPException` on both routes. |
| `backend/src/api/checkin.py` | Translate domain errors on manual and assisted routes. |
| `backend/src/api/events.py` | Translate domain errors on walk-in admit/dismiss/remove (:325-351). |
| `backend/src/api/participants.py` | Translate domain errors on update and bulk delete. |
| `backend/src/main.py` | Authenticated `include_router` dependencies use `api.auth.require_session` instead of `service.auth.verify_session_cookie`. |

## Verify
- `uv run ruff format --check src/`
- `uv run ruff check src/`
- `uv run mypy src/`
- Same failing requests (walk-in closed, invalid phone, managed delete, expired session) → byte-identical status, detail and `Retry-After`.
- `grep -rn "fastapi" backend/src/service/` → no `HTTPException` raises remain in services.
