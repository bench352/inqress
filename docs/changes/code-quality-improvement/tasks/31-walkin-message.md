# 31 — walkin-message

Estimate: ~10 changed lines

## Scope
The duplicate walk-in rejection uses a friendly 30-character message that fits the kiosk error slot.

## Spec

| File | Change |
|---|---|
| `backend/src/service/walk_in.py` | `create_signup` duplicate rejection (`:148-149`) changes `"Please see reception."` to `"Please ask reception for help."`. |
| `docs/changes/walk-in-guests/tasks/03-public-form.md` | Verify line 27 names the new string on the public form. |
| `docs/changes/walk-in-guests/tasks/05-admin-admit.md` | `WalkInPanel` row (line 25) names `Please ask reception for help.` as the 409 detail. |

## Verify
- `cd backend && uv run ruff format --check src/`
- `cd backend && uv run ruff check src/`
- `cd backend && uv run mypy src/`
- Submit a duplicate email on the public form → the full string shows.
- The kiosk error slot shows the message on one line (~33-char slot).
