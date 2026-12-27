# 18 — stoppedref-fix

Estimate: ~15 changed lines

## Scope
Per-effect stopped flag so a stale `onerror` reconnect cannot revive an old event stream.

## Spec

| File | Change |
|---|---|
| `frontend/src/hooks/useEventStream.tsx` | Replace shared `stoppedRef` (`:107`, `:210`) with an effect-local `let stopped = false`, set in the cleanup (`:523`). `onerror`'s async `sessionStatus()` path re-checks `stopped` after the await (`:239-255`). Clear `reconnectTimerRef` at the top of `connect()` (`:213`). |

## Verify

- Frontend: `npm run format:check`, `npm run lint`, `npx tsc -b`.
- Trigger an error on event A, switch to event B before `sessionStatus()` resolves: only B's stream stays open.
