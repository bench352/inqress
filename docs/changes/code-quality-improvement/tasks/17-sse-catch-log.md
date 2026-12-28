# 17 — sse-catch-log

Estimate: ~20 changed lines

## Scope
Companion SSE handlers log thrown errors instead of swallowing them.

## Spec

| File | Change |
|---|---|
| `frontend/src/pages/companion/CompanionKiosk.tsx` | In `onmessage` (`:633-762`), keep the `try` around `JSON.parse` only for malformed frames; wrap the handler body in its own `try/catch` that calls `console.error` (`useEventStream.tsx:234-236` pattern). |
| `frontend/src/pages/companion/CompanionScanner.tsx` | Same split in `onmessage` (`:220-243`): parse guard ignores malformed events, handler throw is logged with `console.error`. |

## Verify

- Frontend: `npm run format:check`, `npm run lint`, `npx tsc -b`.
- Force a handler throw: console logs the error; malformed JSON frames are still ignored.

## Verified

- Frontend: `npm run format:check`, `npm run lint`, `npx tsc -b` all pass.
- Browser (scanner and kiosk routes, EventSource wrapper dispatching synthetic frames): a malformed JSON frame is ignored with no `console.error`; a `null` frame makes the handler body throw, logged as `[SSE] handler error: ...` via `console.error` (previously swallowed).

PR: #93
