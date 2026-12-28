# 28 — emptystate-gate

Estimate: ~5 changed lines

## Scope
The events list shows either the error Alert or the empty state, never both.

## Spec

| File | Change |
|---|---|
| `frontend/src/pages/eventsList/EventsList.tsx` | EmptyState condition (`:108-116`) adds `!isError`. |

## Verify
- `cd frontend && npm run format:check`
- `cd frontend && npm run lint`
- `cd frontend && npx tsc -b`
- Fail the events GET → only "Cannot load events" shows, no empty state.
- Load with zero events → empty state shows.

## Verified

- Frontend `npm run format` / `format:check` / `lint` / `npx tsc -b` pass; container rebuilt healthy.
- Browser: events GET returning 500 → only the "Cannot load events" Alert shows, no empty state; events GET returning `[]` → only the "No events yet" empty state shows, no error alert.

PR: #104
