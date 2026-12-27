# 41 — event-layout

Estimate: ~130 changed lines

## Scope
Add an `EventLayout` route owning event-scoped hooks; delete the `childPage` route convention.

## Spec

| File | Change |
|---|---|
| frontend/src/pages/eventDetail/EventLayout.tsx | New. Owns `useEventDetail`, `useEventStream`, `useRedirectIfEventMissing`, `DataSourceSyncProvider`, `ImportResultDialog`; renders `<Outlet context={...}>`. |
| frontend/src/router.tsx | New `eventLayoutRoute` at `/admin/events/$eventId` with `EventLayout` and `validateEventSearch`; `eventDetailRoute` becomes its index child at `/` with `EventDetail` and no `validateSearch`; reparent child routes to `eventLayoutRoute`; remove `staticData: { childPage: true }` and the `childPage` declaration. |
| frontend/src/pages/eventDetail/EventDetail.tsx | Drop the `useEventStream`/`DataSourceSyncProvider`/`ImportResultDialog` child-route branch (`90-93`, `326-339`); read layout values via route context; update `useParams`/`useSearch` route `from` to the layout route id. Keep index view dialogs and rows unchanged. |

## Verify
- `cd frontend && npm run format:check`
- `cd frontend && npm run lint`
- `cd frontend && npx tsc -b`
- Open `/admin/events/$eventId/settings` → settings renders; navigate back to detail → detail renders with same layout.
- Trigger an import while on `/dataSources` → result dialog and sync state stay live across child navigation.
