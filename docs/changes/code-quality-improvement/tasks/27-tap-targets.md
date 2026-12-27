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

## Verified

- Frontend `npm run format` / `format:check` / `lint` / `npx tsc -b` pass; container rebuilt healthy.
- Browser measured: dialog close `[aria-label="Close"]` 44×44; EventDetail mode toggles 92×49 / 59×49 / 54×49; BulkTicketDelivery prev/next 44×44; kiosk dial pad digits 115×68 and Check In 237×68 (layout sizes via `offsetWidth`/`offsetHeight` in the `customizeKiosk` preview, since `ScaledKioskPreview` transform scales `getBoundingClientRect`).

PR: #103
