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

## Verified

- `cd frontend && npm run format && npm run format:check` — Prettier clean.
- `cd frontend && npm run lint` — no errors.
- `cd frontend && npx tsc -b` — no errors.
- Container rebuilt healthy; browser: `/admin/events/70bfb993.../settings` renders the Event settings page; navigating back to the event detail renders the event with 10 participant grid cards.
- Browser: EventSource instance count stays 1 across detail → settings → detail (layout stream not recreated); import started on the detail route then navigated to `/dataSources` → "View result" snackbar action still live → ImportResultDialog opens on `/dataSources` showing the 2 created LayoutGuest rows.

## Ruling

`EventLayout` passes its hook results to `EventDetail` through a React context (`useEventLayout`) because TanStack Router's `Outlet` takes no props. `EventLayout` owns `useEventDetail`, `useEventStream`, `useRedirectIfEventMissing`, `DataSourceSyncProvider` and `ImportResultDialog`; `EventDetail` keeps its own error Alert and loading guards. Child pages that call `useEventDetail` themselves (EventSettings) are unchanged and share the query cache.

PR: #117
