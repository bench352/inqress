# 30 — kiosk-snackbar

Estimate: ~10 changed lines

## Scope
The guest kiosk never shows the operator admin-logout snackbar; the scanner keeps it.

## Spec

| File | Change |
|---|---|
| `frontend/src/pages/companion/CompanionKiosk.tsx` | Remove `CompanionAdminSessionAlert` import and all three renders (`:859`, `:879`, `:936`); keep `useClearAdminSession()` (`:312`) running silently so the admin session is still cleared. |

## Verify
- `cd frontend && npm run format:check`
- `cd frontend && npm run lint`
- `cd frontend && npx tsc -b`
- Open the kiosk with an admin session present → no admin snackbar appears; the session is still logged out.
- Open the scanner with an admin session present → the alert still appears.
