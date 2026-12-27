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

## Verified

- Frontend `npm run format`, `format:check`, `lint`, `npx tsc -b` pass; container rebuilt healthy.
- Browser: dispatched an SSE `error` on event A while delaying `/api/auth/session` (1500ms), then switched to event B before `sessionStatus()` resolved. Swept 8s past the 3s reconnect window; EventSource log showed 1 A stream (initial) + 1 B stream, no second A construction (`aCount=1, bCount=1, total=2`). Stale A reconnect blocked by the effect-local `stopped` flag.

PR: #94
