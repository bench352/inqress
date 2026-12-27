# 26 — get-error-message

Estimate: ~55 changed lines

## Scope
One error-message helper renders readable text for string, 422 array, and object details everywhere.

## Spec

| File | Change |
|---|---|
| `frontend/src/api.ts` | Add exported `getErrorMessage(err: unknown): string`: `ApiError` string `detail` → detail; array `detail` → first item's `msg`; object `detail` with string `message` → message; `Error` → `err.message`; fallback "Something went wrong". |
| `frontend/src/pages/eventDetail/TicketDelivery.tsx` | `errorDetail` (`:29-35`) uses `getErrorMessage`, keeping its trailing-period formatting. |
| `frontend/src/pages/customizeKiosk/CustomizeKiosk.tsx` | `errorDetail` (`:86-92`) uses `getErrorMessage`, keeping its trailing-period formatting. |
| `frontend/src/pages/eventDetail/EventSettings.tsx` | Export and update `onError`s (`:67`, `:110`) use `getErrorMessage(err)` instead of `String(err.detail)`/`err.message`. |
| `frontend/src/pages/eventsList/components/AddEventDialog.tsx` | Catch (`:53`) uses `getErrorMessage(err)`. |
| `frontend/src/providers/QueryClientProvider.tsx` | Mutation and query cache `onError`s (`:51-52`) use `getErrorMessage(_error)` instead of raw `err?.detail`. |

## Verify
- `cd frontend && npm run format:check`
- `cd frontend && npm run lint`
- `cd frontend && npx tsc -b`
- A 422 response shows a readable validation message, not `[object Object]`.
- A string 409 detail shows verbatim.
