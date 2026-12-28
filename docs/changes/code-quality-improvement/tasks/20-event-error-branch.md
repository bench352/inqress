# 20 — event-error-branch

Estimate: ~30 changed lines

## Scope
A failed event load shows an error Alert with Retry instead of an endless spinner; only 404 redirects.

## Spec

| File | Change |
|---|---|
| `frontend/src/pages/eventDetail/useEventDetail.ts` | Expose `refetchEvent: eventQuery.refetch` alongside the existing `eventError`. |
| `frontend/src/pages/eventDetail/EventDetail.tsx` | Destructure `eventError` and `refetchEvent`; after the hooks, branch `eventError` to an `Alert severity="error"` with a Retry button calling `refetchEvent`, before the `isEventLoading \|\| !event` `LinearProgress` guard (`:341-343`). `useRedirectIfEventMissing` still redirects only 404. |
| `frontend/src/pages/eventDetail/EventSettings.tsx` | Destructure `eventError` and `refetchEvent`; same Alert + Retry branch before the `LinearProgress` guard (`:72-74`). |

## Verify
- `cd frontend && npm run format:check`
- `cd frontend && npm run lint`
- `cd frontend && npx tsc -b`
- Make the event GET return 500 → Alert + Retry shows, not an infinite spinner; Retry refetches.
- Load a missing event id → still redirects to the events list.

## Verified
- Frontend `npm run format`, `format:check`, `lint`, `npx tsc -b` pass; container rebuilt healthy.
- Browser: mocked event GET 500 (3 retries exhausted) → EventDetail shows Alert "Failed to load this event." with Retry, no infinite spinner; Retry refetches and loads the event ("Caps Test Event", 11117 participants). EventSettings shows the same Alert + Retry at `/settings`; Retry loads the Event settings page. Missing event id redirects to `/admin/events` (404 not retried).

PR: #96
