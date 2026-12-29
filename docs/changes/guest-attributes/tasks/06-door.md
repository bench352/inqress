# 06 — Door display

Needs: 01
Estimate: ~180 changed lines

## Scope

Check-in shows the attributes marked for the door, in the guest's attribute order.

## Spec

| File | Change |
|---|---|
| `backend/src/schema/rest.py` | `CheckinAttribute` holds a name and value. `CheckinSuccessDetail.attributes` and `CheckinErrorDetail.attributes` default to empty. |
| `backend/src/schema/sse.py` | `AttendanceNotificationData.attributes` and `ScanRefusalData.attributes` carry the pairs. |
| `backend/src/service/checkin.py` | `_kiosk_attributes` reads every attribute marked for check-in, in position order, and shows `-` for a blank value. `emit_attendance` fills the pairs and returns them. Success details copy them. Identified `scan_refuse` calls pass the participant and carry the pairs on the error detail and refusal event. An unknown ticket has none. |
| `frontend/src/pages/companion/kiosk/types.ts` | `CheckinAttribute` and optional `attributes` on the success and error details. |
| `frontend/src/pages/companion/kiosk/useKioskStream.ts` | The `ATTENDANCE` branch copies the pairs into the success detail. The `SCAN_REFUSAL` branch copies them into the error detail. |
| `frontend/src/pages/companion/kiosk/CheckinResultDisplay.tsx` | The top region centers the icon, the heading, and the name. `KioskAttributes` pins the band to the bottom edge under a full-width horizontal `Divider`, with vertical `Divider`s that meet it. Label above value. Name keeps the 96px `kioskName` variant; label uses 32px and value 60px via `sx`. A long label or value ends in an ellipsis. The band holds the result for 10 seconds, and 5 seconds without one. A tap dismisses. |
| `frontend/src/pages/companion/CompanionScanner.tsx` | A full-width `Divider` above a key-value split, one vertical `Divider` meeting it. Keys are right-aligned to the divider, values left-aligned; the key column sizes to the widest key and stops at 40%. Long lines end in an ellipsis. A result with attributes holds for 10 seconds, 6 without. Dialog paper and content do not scroll. |
| `frontend/src/pages/companion/kiosk/ScanNotice.tsx` | Stays name-only. |

## Verify

- From `backend/`: `uv run ruff check src/` and `uv run mypy src/`. From `frontend/`: `npm run lint` and `npx tsc -b`.
- Mark Club for check-in and leave it off the ticket. Check in. The kiosk shows Club in the row. The ticket download does not.
- Map Club on an overwriting source and leave Table unmapped. Sync. Club is locked. A typed Table saves.
- Download a ticket with a long ticket attribute. The line is cut. The date remains.
- Refuse a known guest. The kiosk result shows the door attributes. The small notice does not. An unknown ticket shows no attributes.
