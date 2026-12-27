# 16 — scanner-watchdog

Needs: 12
Estimate: ~70 changed lines

## Scope
Scanner SSE stream gets a lastSeen watchdog that reconnects a half-open socket.

## Spec

| File | Change |
|---|---|
| `frontend/src/pages/companion/useStreamWatchdog.ts` | Shared hook tracking a ref'd `lastSeen` and a 5s interval that calls `connect()` when 35s pass without a heartbeat; cleared on unmount. |
| `frontend/src/pages/companion/CompanionScanner.tsx` | `connect` (`:207-244`) updates `lastSeen` on open and message and uses the watchdog; `onerror` keeps the lost-status and pairing check. |
| `frontend/src/pages/companion/CompanionKiosk.tsx` | Replace the inline interval (`:767-774`) with the shared hook. |

## Verify

- Frontend: `npm run format:check`, `npm run lint`, `npx tsc -b`.
- Block heartbeats on a scanner stream: status flips to lost and the connection is replaced after ~35s.
- An idle healthy stream (server heartbeat 15s, `companion.py:102-109`) stays connected past 35s.
