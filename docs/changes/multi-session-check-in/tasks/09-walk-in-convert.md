# 09 — walk-in convert

Estimate: ~20 changed lines

## Scope

A walk-in approved at the kiosk becomes a ticket guest.

## Spec

| Area | Change |
|---|---|
| Admit | `walk_in.admit` sets `walk_in_code` to null in the admit transaction. The participant refetch drops the walk-in chip and list row. |
| Dialog | No walk-in branch. A null code already shows the ticket-guest row. |
| Email | Task 08 still queues after commit. It must not read `walk_in_code`. |

## Verify

- `cd backend && uv run ruff format --check src/ && uv run ruff check src/ && uv run mypy src/`
- `cd frontend && npm run format:check && npm run lint && npx tsc -b`
- Approve a waiting walk-in → the guest leaves the walk-in list. Open the dialog → the active session shows Undo check-in, and Email ticket is available.
