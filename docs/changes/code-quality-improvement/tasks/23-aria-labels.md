# 23 — aria-labels

Estimate: ~15 changed lines

## Scope
Icon-only buttons get accessible names.

## Spec

| File | Change |
|---|---|
| `frontend/src/layouts/AppShell.tsx` | Menu `IconButton` (`:132-139`) gets `aria-label="Open navigation"`. |
| `frontend/src/pages/addParticipantsManually/AddParticipantsManually.tsx` | Row delete `IconButton` (`:262-267`) gets `aria-label="Delete participant row"`. |
| `frontend/src/pages/bulkTicketDelivery/BulkTicketDelivery.tsx` | Prev/next `IconButton`s (`:245-251`, `:260-266`) get `aria-label="Previous participant"` / `"Next participant"`. |
| `frontend/src/pages/companion/kiosk/PhoneDialPad.tsx` | Backspace `Button` (`:58-70`) gets `aria-label="Delete digit"`. |

## Verify
- `cd frontend && npm run format:check`
- `cd frontend && npm run lint`
- `cd frontend && npx tsc -b`
- Screen reader or accessibility tree names each of the four buttons.

## Verified

- Frontend `npm run format`, `format:check`, `lint`, `npx tsc -b` pass; container rebuilt healthy.
- Browser (live bundle, `[aria-label]` query per route): `Open navigation` (AppShell on all admin pages), `Delete participant row` (addParticipantsManually), `Previous participant` + `Next participant` (bulkTicketDelivery), `Delete digit` (PhoneDialPad in the kiosk phone check-in preview on customizeKiosk).

PR: #99
