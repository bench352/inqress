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

## Verified

- Frontend `npm run format`, `format:check`, `lint`, `npx tsc -b` pass; container rebuilt healthy.
- Browser scenario a: `getUserMedia` rejected with `NotAllowedError` at 5000 ms (> 4 s `CAMERA_START_MS`) → `cameraFailed` overlay "Camera unavailable. Check camera settings on the Companion device page." shown (`gumCalls=1`). Old code would have kept the black viewfinder.
- Browser scenario b: `NotReadableError` at 100 ms within the 4 s window → overlay shown (`gumCalls=1`).

## Ruling

`onError` matches the library `IScannerError.kind` values `permission-denied`/`no-camera` rather than raw `DOMException` names, so those bypass the 4 s start window while other errors keep it.

PR: #95
