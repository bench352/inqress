# 06 — Door display

Needs: 01
Estimate: ~180 changed lines

## Scope

Check-in shows the attributes marked for the door, in the guest's attribute order.

## Spec

| File | Change |
|---|---|
| `backend/src/schema/rest.py` | `CheckinSuccessDetail.attributes` and `CheckinErrorDetail.attributes` are name and value pairs. |
| `backend/src/schema/sse.py` | `ScanRefusalData` carries the same pairs when the guest is known. `AttendanceNotificationData` carries them too. |
| `backend/src/service/checkin.py` | Success and an identified refusal include check-in attributes that have a value, in position order. `emit_attendance` fills the pairs on `AttendanceNotificationData`. An unknown ticket has none. |
| `frontend/src/pages/companion/kiosk/types.ts` | The success and error details accept `attributes`. |
| `frontend/src/pages/companion/kiosk/useKioskStream.ts` | The `ATTENDANCE` branch copies the pairs into the success detail. The `SCAN_REFUSAL` branch copies them into the error detail. |
| `frontend/src/pages/companion/kiosk/CheckinResultDisplay.tsx` | One centered row under the name. The label is above the value. A vertical `Divider` separates attributes. Real sizes are a 96px name, a 32px label, and a 60px value. A long value wraps inside its column. |
| `frontend/src/pages/companion/kiosk/ScanNotice.tsx` | Stays name-only. |
| `frontend/src/pages/companion/CompanionScanner.tsx` | Pair lines under the name. A long value wraps to two lines. The dialog does not scroll. |

## Verify

- From `backend/`: `uv run ruff check src/` and `uv run mypy src/`. From `frontend/`: `npm run lint` and `npx tsc -b`.
- Mark Club for check-in and leave it off the ticket. Check in. The kiosk shows Club in the row. The ticket download does not.
- Map Club on an overwriting source and leave Table unmapped. Sync. Club is locked. A typed Table saves.
- Download a ticket with a long ticket attribute. The line is cut. The date remains.
- Refuse a known guest. The kiosk result shows the door attributes. The small notice does not. An unknown ticket shows no attributes.
