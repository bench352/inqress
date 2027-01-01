# 04 — Push frontend

Needs: 01, 03
Estimate: ~200 changed lines

## Scope

Handle pushes in the worker, add the Settings switch, and route notification clicks inside the app.

## Spec

| Area | Change |
|---|---|
| `frontend/src/sw.ts` | `push` handler awaits `showNotification` inside `waitUntil`: title, body, tag, `data.url`, `requireInteraction`, icon `/pwa-192x192.png`. `notificationclick` closes the notification, finds a client, focuses it and posts `{type: 'inqress-navigate', to}`, else opens the URL. `pushsubscriptionchange` re-subscribes using the key from `/api/info`, posts the new endpoint, and skips on 401. |
| `frontend/src/pages/settings/Settings.tsx` | Notifications section with `SectionHeading`: switch "Push notifications on this device". On: `requestPermission()` inside the click, then `pushManager.subscribe({userVisibleOnly: true, applicationServerKey})`, then POST. Off: unsubscribe, then DELETE. Captions for unsupported browser, denied permission, and an iPhone browser tab that is not installed. |
| `frontend/src/api.ts` | Typed subscribe and unsubscribe calls. |
| `frontend/src/main.tsx` | Worker message listener calling `router.navigate(to)` for `inqress-navigate`. |

## Verify

- From `frontend/`: format, lint, type check, build.
- On localhost:7000 in Chrome: switching on creates a subscription row. DevTools push simulation renders the notification. Clicking it focuses an open tab and navigates, or opens `/admin/events/{id}` when no tab is open. Switching off removes the row. An iPhone Safari tab shows the install-first caption.
