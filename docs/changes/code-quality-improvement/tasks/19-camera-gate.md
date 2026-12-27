# 19 — camera-gate

Estimate: ~20 changed lines

## Scope
Camera permission errors after the 4 s window show the error UI instead of a black viewfinder.

## Spec

| File | Change |
|---|---|
| `frontend/src/pages/companion/CompanionScanner.tsx` | `QrScanner` `onError` receives the error: `NotAllowedError`/`NotFoundError` set `setCameraFailed(true)` regardless of `CAMERA_START_MS`; other errors keep the 4 s window (`:411-415`). The existing error overlay (`:487-504`) then renders. |

## Verify
- `cd frontend && npm run format:check`
- `cd frontend && npm run lint`
- `cd frontend && npx tsc -b`
- Deny camera permission after 4 s → "Camera unavailable" shows, not a black viewfinder.
- A non-permission error within 4 s → same error UI.
