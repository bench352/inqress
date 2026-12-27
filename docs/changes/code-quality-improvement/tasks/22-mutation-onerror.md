# 22 — mutation-onerror

Estimate: ~45 changed lines

## Scope
Each failed mutation shows one error UI: no global toast when a widget or inline Alert owns the error.

## Spec

| File | Change |
|---|---|
| `frontend/src/pages/eventDetail/useEventDetail.ts` | `updateEventMutation` gains an `onError` (EditParticipantDialog pattern) that shows the error snackbar, so the global MutationCache guard sees `mutation.options.onError` and skips. |
| `frontend/src/pages/eventDetail/EventSettings.tsx` | `updateEvent` call drops its per-call `onError` (`:105-111`); mutation options own the toast. |
| `frontend/src/pages/eventsList/useEvents.ts` | `createEventMutation` gains `onError: () => {}` (`:28-34`) so the global toast skips where `AddEventDialog`'s inline Alert (`:43-57`) owns the error. |

## Verify
- `cd frontend && npm run format:check`
- `cd frontend && npm run lint`
- `cd frontend && npx tsc -b`
- Fail event edit → exactly one error snackbar.
- Fail event create → inline Alert only, no snackbar.

## Verified

- `cd frontend && npm run format`, `format:check`, `lint`, `npx tsc -b` pass; container rebuilt healthy.
- Browser: event edit with PUT `/api/events/{id}` returning 500 → the mutation's own snackbar "Could not save this event. Try again." shows and the global MutationCache toast is absent (no "boom" / "Request failed").
- Browser: event create with POST `/api/events` returning 500 → inline Alert "boom" shows in AddEventDialog and no snackbar appears.

PR: #98

PR: #98
