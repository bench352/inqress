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

## Verified

- `cd frontend && npm run format:check`, `npm run lint`, `npx tsc -b` pass; container rebuilt healthy.
- Browser (kiosk route, event a3ca17f7): kiosk loaded companion/display, accentColor, phones/countryCodes (200), boothImage and waitingImage (404, none set), companion stream and walkIn/waiting before the boot hold released; showed the waiting-guest screen.
- Rotated the pairing token (POST /api/admin/events/{id}/companion/rotate) → kiosk showed "Sorry, this kiosk is out of service" (unpaired).
- Accent-only 401 with a delayed accentColor response → kiosk stayed on the kiosk route and showed the unpaired screen, no `/login` redirect, no stuck boot hold. Re-paired afterwards and the kiosk loaded normally.

## Ruling

- `useSseStream` now passes raw frame data to `onMessage`, adds `onError`, and takes an `isUnauthorized` probe; `useEventStream` wraps `JSON.parse` + handler in its old catch, and the kiosk keeps its task-17 parse-ignore / handler-log behavior.
- The transport's built-in watchdog replaces the kiosk's `useStreamWatchdog` (the hook stays for the scanner).
- `useRetryingFetch` uses the non-redirecting `useCompanionApi` so a 401 reaches `onApiError`; `AppInfoProvider` restores its admin 401 redirect in `onApiError`.
- `KIOSK_DISABLED_SX` moved to `kioskStyles.ts` so the moved screen component exports only components (react-refresh).

PR: #119
