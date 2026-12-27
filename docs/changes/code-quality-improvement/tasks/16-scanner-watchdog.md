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

## Verified

- Frontend `npm run format` / `format:check` (all Prettier), `npm run lint` (clean), `npx tsc -b` (no errors).
- Browser, scanner route with an in-page `EventSource` wrapper counting constructions and a DOM poller for the lost dialog:
  - Idle healthy (messages delivered): over 42s `esCount=1` (no reconnect), never lost, white connected footer icon, companion stream `[200]` open. The 15s heartbeats keep `lastSeen` fresh past 35s.
  - Blocked (wrapper makes `onmessage` a no-op so heartbeats never reset `lastSeen`, simulating a half-open socket): status flips lost and a replacement `EventSource` is constructed at ~40s (`esCount=2`, reconnect dt 39937ms; lost dialog appears then clears on reconnect, icons white again). ~40s = the 35s timeout plus the 5s interval alignment.
- Kiosk now shares the same hook (inline interval removed).

## Ruling

- Watchdog is disabled while unpaired (`enabled = !unpaired`), replacing the kiosk's manual interval-clear on unpair.
- The hook syncs `connect`/`onLost` into refs in a no-deps effect so the 5s interval always calls the latest closure without re-arming; `lastSeen` baseline is set inside the interval effect (`useRef(0)` + `Date.now()` when enabled) to avoid an impure `Date.now()` during render (`react-hooks/refs`).
- `markSeen` is a stable callback resetting `lastSeen` on connect-start, open, and message. The scanner gains the watchdog the kiosk already had; both share one hook.

PR: #92
