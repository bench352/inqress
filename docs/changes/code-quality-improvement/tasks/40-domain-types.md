# 40 — domain-types

Estimate: ~90 changed lines

## Scope
Move shared types to `src/domain/` and relocate the participant grid under its sole page.

## Spec

| File | Change |
|---|---|
| frontend/src/domain/events.ts | New. Define `EventItem` (moved from `pages/eventsList/useEvents.ts:4-11`). |
| frontend/src/domain/dataSources.ts | New. Move the contents of `pages/dataSources/types.ts` (`DataSourceHeader`, `DataSourceSummary`, `DataSourceResponse`, `SheetPreview`, `summaryParts`, `modeLabel`) and delete the old file. |
| frontend/src/pages/eventsList/useEvents.ts | Import `EventItem` from `domain/events`; drop the local interface. |
| frontend/src/pages/customizeKiosk/CustomizeKiosk.tsx<br>frontend/src/pages/eventDetail/EventSettings.tsx<br>frontend/src/pages/eventDetail/TicketDelivery.tsx<br>frontend/src/pages/eventDetail/useEventDetail.ts<br>frontend/src/pages/bulkTicketDelivery/BulkTicketDelivery.tsx<br>frontend/src/pages/walkInSettings/WalkInSettings.tsx | Update `EventItem` imports to `domain/events`. |
| frontend/src/hooks/useEventStream.tsx<br>frontend/src/pages/eventDetail/components/ActionsSection.tsx<br>frontend/src/pages/dataSources/DataSources.tsx<br>frontend/src/pages/dataSources/DataSourceEditor.tsx | Update imports from `pages/dataSources/types` to `domain/dataSources`. |
| frontend/src/pages/eventDetail/components/ParticipantGrid.tsx | Move `components/ParticipantGrid.tsx` here; fix imports (`ParticipantItem` from `../useEventDetail`, `ParticipantCard` from `./ParticipantCard`). `ParticipantCard` already lives in this folder. |
| frontend/src/pages/eventDetail/EventDetail.tsx | Import `ParticipantGrid` from `./components/ParticipantGrid`. |

## Verify
- `cd frontend && npm run format:check`
- `cd frontend && npm run lint`
- `cd frontend && npx tsc -b`
- Events list loads → events render.
- Open an event → participant grids render and clicking a card opens its details dialog.

## Verified
- Frontend `npm run format:check`, `npm run lint`, `npx tsc -b` all pass; container rebuilt healthy.
- Browser: `/admin/events` renders both events (Caps Test Event, Cleanup Verify Event). Event detail renders the participant grid (10 cards on event 70bfb993 plus attendance) and clicking a card opens its Participant details dialog (`?participant=…`).

PR: #116
