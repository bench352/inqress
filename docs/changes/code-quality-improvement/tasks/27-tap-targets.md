# 27 — tap-targets

Estimate: ~25 changed lines

## Scope
Interactive admin controls meet the 44 px floor and kiosk controls the 48 px floor.

## Spec

| File | Change |
|---|---|
| `frontend/src/main.tsx` | Theme `components`: `MuiIconButton`, `MuiButton`, `MuiToggleButton` root `minWidth: 44, minHeight: 44`. |
| `frontend/src/components/AppDialog.tsx` | Close `IconButton` drops `size="small"` (`:41`). |
| `frontend/src/pages/eventDetail/EventDetail.tsx` | Mode `ToggleButtonGroup` drops `size="small"` (`:389`). |
| `frontend/src/pages/bulkTicketDelivery/BulkTicketDelivery.tsx` | Prev/next `IconButton`s drop `size="small"` (`:245-266`). |
| `frontend/src/pages/companion/kiosk/kioskStyles.ts` | `KIOSK_BUTTON_BASE` adds `minWidth: 48, minHeight: 48`, covering `ConflictPickerDialog` Close (`:231-240`) and Check in. |

## Verify
- `cd frontend && npm run format:check`
- `cd frontend && npm run lint`
- `cd frontend && npx tsc -b`
- Measure the dialog close, mode toggles and bulk prev/next → at least 44×44 px.
- Measure kiosk conflict buttons → at least 48×48 px.

## Status

Reverted. A theme-wide minWidth/minHeight floor shifted dense MUI layouts. Do not restore the `main.tsx` styleOverrides. AGENTS.md no longer requires a 44/48 px floor.
