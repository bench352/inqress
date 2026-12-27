# 21 — logout-boolean

Estimate: ~45 changed lines

## Scope
Companion admin cleanup reports truthfully: only a confirmed logout claims success, and failure offers Retry.

## Spec

| File | Change |
|---|---|
| `frontend/src/api.ts` | Add exported `logout(): Promise<boolean>`: POST `${apiUrl}/api/auth/logout` with `credentials: "include"`; returns `res.ok`, false on throw. |
| `frontend/src/providers/SessionAuthProvider.tsx` | `logout` (`:69-88`) calls the shared helper; on false keeps state and returns false, on true clears storage and state. |
| `frontend/src/pages/companion/useClearAdminSession.ts` | Call `logout()`; set `cleared` only when it returns true. Return `{ cleared, failed, retry }`: `failed` set on false, `retry` repeats the clear (`:15-23`). |
| `frontend/src/pages/companion/CompanionAdminSessionAlert.tsx` | Accept `failed` and `onRetry`; when failed show "Admin session could not be logged out." with a Retry button. |
| `frontend/src/pages/companion/CompanionScanner.tsx` | Pass `show={cleared}`, `failed`, `onRetry={retry}` to the alert. |
| `frontend/src/pages/companion/CompanionKiosk.tsx` | Read `{ cleared }` from the hook at `:312`; kiosk alert behavior unchanged (task 30 removes it). |

## Verify
- `cd frontend && npm run format:check`
- `cd frontend && npm run lint`
- `cd frontend && npx tsc -b`
- Make logout return 500 → the success snackbar does not show; failure message with Retry shows.
- Retry with logout succeeding → "Admin session has been logged out for security."

## Verified

- `cd frontend && npm run format:check`, `npm run lint`, `npx tsc -b` pass; container rebuilt healthy.
- Browser (scanner route, `window.fetch` mock returning 500 for `POST /api/auth/logout`): failure snackbar "Admin session could not be logged out." shown with Retry; the success message did not appear while logout failed.
- Cleared the mock and clicked Retry: logout succeeded → snackbar "Admin session has been logged out for security." and `GET /api/auth/session` returned 401.

## Ruling

`failed` and `onRetry` are optional (default `failed=false`) on `CompanionAdminSessionAlert` so the kiosk, which reads only `{ cleared }`, keeps compiling and behaving unchanged (task 30 removes the kiosk alert). `retry` reruns the full clear (session check + `logout()`); on success it sets `cleared=true` and `failed=false` so the snackbar swaps to the success message.

PR: #97
