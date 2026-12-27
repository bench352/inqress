# 15 — drop-poll

Needs: 14
Estimate: ~3 changed lines

## Scope
Remove the 30s participants refetch; SSE now covers every participant mutation.

## Spec

| File | Change |
|---|---|
| `frontend/src/pages/eventDetail/useEventDetail.ts` | Remove `refetchInterval: 30_000` from the participants query (`:46-51`). |

## Verify

- Frontend: `npm run format:check`, `npm run lint`, `npx tsc -b`.
- Event detail page: no repeated `participants` refetch every 30s in the network tab.
- A check-in or task-14 mutation in another tab still updates this tab via SSE.

## Verified

- Frontend: `npm run format:check` (all matched files Prettier), `npm run lint` (no errors), `npx tsc -b` (no errors).
- Browser (admin event-detail tab, rebuilt bundle): over a 35s idle window — longer than the old 30s interval — the participants list refetched **0** times (no periodic poll). A delivery-mark mutation then refetched the open tab's participants list in **18ms** via the task-14 SSE invalidation, confirming SSE still drives updates without the poll.

PR: #91
