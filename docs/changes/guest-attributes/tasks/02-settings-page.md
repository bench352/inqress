# 02 — Settings page

Needs: 01
Estimate: ~260 changed lines

## Scope

An admin defines, reorders, and deletes guest attributes from event settings.

## Spec

| File | Change |
|---|---|
| `frontend/package.json` | Pin `@dnd-kit/core` and `@dnd-kit/sortable`. |
| `frontend/src/api/attributes.ts` | `listAttributes` and `saveAttributes`. |
| `frontend/src/pages/guestAttributes/GuestAttributes.tsx` | Table at [assets/mockups.html](../assets/mockups.html). Key above the table. Ticket and check-in are `ToggleButton`s. Grip drags. Arrow keys on the grip move the row. The menu has Move up, Move down, and Remove. Remove asks, then deletes stored values. Add is the footer row and focuses the new name. Add never disables for count. A fifth check-in or ticket toggle stays disabled. The status line shows N of 4 on the ticket and N of 4 at check-in. Each change saves. |
| `frontend/src/router.tsx` | Route `/admin/events/$eventId/attributes`, beside the data source routes. |
| `frontend/src/pages/eventDetail/EventSettings.tsx` | A Guest attributes row beside Data sources. |

## Verify

- From `frontend/`: `npm run lint` and `npx tsc -b`.
- Add Club, mark check-in, and reload. Club is still there, in the same place.
- Drag or Move down. Reload. The order matches.
- Remove asks before the row disappears.
