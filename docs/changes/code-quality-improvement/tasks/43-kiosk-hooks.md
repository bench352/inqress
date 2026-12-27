# 43 — kiosk-hooks

Needs: 16,17
Estimate: ~220 changed lines

## Scope
Replace the kiosk's five copied fetch loops and inline SSE with reusable hooks shared with `AppInfoProvider`.

## Spec

| File | Change |
|---|---|
| frontend/src/hooks/useRetryingFetch.ts | New. `useRetryingFetch(key, path, { onApiError })` encapsulating the 5s retry loop (`AppInfoProvider.tsx:26-51` shape). |
| frontend/src/pages/companion/kiosk/useKioskResources.ts | New. `useKioskResources` replacing the five effects (`CompanionKiosk.tsx:342,371,401,451,518`) on top of `useRetryingFetch`; preserve per-resource policies, unify accent 401 → `setUnpaired` like the others, share one blob → objectURL → decode helper for cover/waiting image that revokes the URL on every failure/cancel path. |
| frontend/src/pages/companion/kiosk/useKioskStream.ts | New. Move the inline SSE block (`564-783`) here; uses `hooks/useSseStream` from task 42. |
| frontend/src/pages/companion/kiosk/KioskDisabledScreen.tsx<br>frontend/src/pages/companion/kiosk/KioskStatusLine.tsx | Move `KioskDisabledScreen` and `KioskStatusLine` (`72-134`) out of `CompanionKiosk.tsx`. |
| frontend/src/pages/companion/CompanionKiosk.tsx | Consume the hooks and moved components; rendered markup and behavior unchanged. If non-move lines exceed 400, split and note in PR. |
| frontend/src/providers/AppInfoProvider.tsx | Replace the retry loop (`26-51`) with `useRetryingFetch`. |

## Verify
- `cd frontend && npm run format:check`
- `cd frontend && npm run lint`
- `cd frontend && npx tsc -b`
- Open a kiosk URL → display, accent, cover image, waiting image and country codes load before boot hold releases.
- Rotate the pairing token → kiosk shows unpaired screen (including when only accent was pending).
