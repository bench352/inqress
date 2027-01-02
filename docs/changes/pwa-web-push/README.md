# PWA and web push

## Deliverables

- InQRess installs as one PWA. An Install button sits on the admin app bar, on the companion page beside the camera button, and below the login card. Supported browsers show the native prompt. iPhone and iPad show an installation steps dialog. Other browsers show no button. The button hides while the app runs installed or while its prompt is open.
- A service worker precaches every built asset on first visit: all route chunks, icons, and sounds. Guest walk-in pages never register it. API responses and streams stay network-only. A new build shows a snackbar with an Update action.
- Each route tints the status bar: admin and companion `#003c6c`, scanner `#000000`, login and kiosk `#f5f5f5`. iPhones keep their opaque default bar.
- Settings has a Notifications section with one per-device switch. Push covers five events: a sync digest of new participants, a data-source error onset and recovery, the kiosk doorbell, an export ZIP ready, and a bulk email batch result.
- The kiosk has a Ring for help button. A tap plays a 30-second soundtrack once, shows a ring screen, and reaches every open scanner and admin tab. Admin dismiss hangs up the kiosk and scanners; a tap on a scanner dismisses only that phone.

## Design

### Structure

```mermaid
C4Component
  title Component diagram: InQRess PWA and web push (new components named NEW)
  Container_Boundary(fe, "Frontend SPA (React 19, Vite 8)") {
    Component(sw, "sw.ts (NEW)", "Service Worker, Workbox injectManifest", "precache, navigation fallback, push and click handlers")
    Component(ip, "InstallPrompt (NEW)", "React, MUI", "native prompt or steps dialog")
    Component(tc, "useThemeColor (NEW)", "React hook", "per-route theme-color meta")
    Component(st, "Settings Notifications (NEW)", "React, MUI", "per-device subscribe switch")
    Component(kh, "Ring for help (NEW)", "React, MUI, howler", "kiosk button, ring screen, quiet notice")
    Component(up, "UpdatePrompt (NEW)", "notistack", "new-version snackbar")
  }
  Container_Boundary(be, "Backend (FastAPI, sync)") {
    Component(ps, "service/push.py (NEW)", "pywebpush", "VAPID bootstrap, send, dead-row cleanup")
    Component(pa, "api/push.py (NEW)", "FastAPI, session cookie", "subscribe and unsubscribe")
    Component(ca, "api/companion.py", "FastAPI, companion cookie", "adds ring start and end endpoints")
    Component(sy, "sync.py", "existing choke point", "adds digest and error hooks")
    Component(sb, "event_stream.py", "StreamBus", "adds RING_FOR_HELP and RING_FOR_HELP_ENDED")
    ComponentDb(db, "push_subscription, data_source flag", "SQLite, alembic", "one new revision")
  }
  System_Ext(push, "Push services", "FCM, Apple, Mozilla")
  Rel(st, pa, "subscribe, unsubscribe", "HTTPS, session cookie")
  Rel(kh, ca, "POST ringForHelp", "HTTPS, companion cookie")
  Rel(ca, ps, "send doorbell push")
  Rel(ca, sb, "publish RING_FOR_HELP")
  Rel(sy, ps, "send digest and error pushes")
  Rel(ps, push, "webpush", "HTTPS, VAPID, TTL, Urgency, Topic")
  Rel(push, sw, "push event", "browser delivery")
```

> **Legend**
> - sw.ts: the one service worker source, bundled by vite-plugin-pwa (injectManifest).
> - InstallPrompt, useThemeColor, UpdatePrompt, Notifications switch, Ring for help: the new frontend pieces.
> - service/push.py: owns the VAPID key in the data dir, sending, and 404/410 row cleanup.
> - api/push.py: admin-session subscription endpoints. api/companion.py gains the companion-authed ring endpoints.
> - sync.py: push hooks sit only at its success and failure branches.
> - Push services: external. Delivery follows the TTL, Urgency, and Topic headers.

### Flow

```mermaid
sequenceDiagram
  title Sequence: doorbell from kiosk tap to admin device
  actor Guest
  participant Kiosk as Kiosk (companion cookie)
  participant API as FastAPI
  participant Push as Push service
  participant Device as Admin device (session cookie)
  Guest->>Kiosk: tap Ring for help
  Kiosk->>API: POST /events/{id}/companion/ringForHelp
  alt a ring is active or ended under 15 s ago
    API-->>Kiosk: active or quiet
  else
    API->>Push: webpush, ttl 300, urgency high, topic ring-{id}
    API--)Device: SSE RING_FOR_HELP on the open tab
    API--)Scanner: SSE RING_FOR_HELP, prompt sound, five buzzes
    Push->>Device: push event, requireInteraction
    Device->>Device: click focuses tab and navigates, or opens the event URL
  end
  Kiosk->>Kiosk: plays soundtrack once and holds ring screen for 30 s
  Admin->>API: Dismiss
  API--)Kiosk: DROP_RING stops the sound
  API--)Scanner: RING_FOR_HELP_ENDED stops the alert
  Kiosk->>API: POST companion/ringForHelp/end on Cancel or screen end
```

> **Legend**
> - The active ring and its 15 s quiet period are in-memory per event and reset on restart.
> - SSE covers an open admin tab. Push covers every other state.
> - Topic and tag collapse repeated presses on Chrome and Firefox. iOS ignores tags, so the server gate is the one-ring rule there.

### Layout

Status bar color per route, set by `meta[name=theme-color]`:

| Route | Color |
|---|---|
| Admin shell, companion devices | `#003c6c` |
| Scanner | `#000000` |
| Login, kiosk | `#f5f5f5` |

iPhones keep the opaque default bar, with no `viewport-fit=cover`. An installed Android app does not draw the page behind the gesture bar: Chrome fills that strip with the manifest `background_color` (`#ffffff`), not the route color. The top status bar stays the route color. Bottom controls use `env(safe-area-inset-bottom)`.

Install control: an MUI Button labelled "Install" with the `InstallMobile` icon. It sits at the right of the admin app bar, left of the camera button on the companion app bar, and below the login card inside the same centered column, with a 16px gap. Chromium browsers show it after `beforeinstallprompt`, and a click opens the native prompt; after Cancel it returns when the browser fires a new `beforeinstallprompt`. iPhone and iPad show it without that event, and a click opens a dialog: "To install the app on your Apple device:", then three numbered steps. The first two name "Share" and "Add to Home Screen" in bold beside a black icon. The third is one sentence that makes sure "Open as Web App" is enabled when that switch appears, then taps bold "Add" followed by "to confirm.", then "Got it". Firefox and desktop Safari show no button.

Update snackbar: `BrowserUpdated` icon, "New version available", action "Update".

Kiosk doorbell: a `#fff9c4` pill button, `NotificationsActive` icon, "Ring for help", fixed top-right of paired kiosk screens, scaled to 1.25rem type. The overlay is a white card with a 2px black border, MUI default radius, and no card shadow. Its top header band is full width, grey to `#fff9c4` blinking, with a centered static black bell icon. The white body reads "Ringing for help" and "Staff have been notified. Thank you for your patience." While the start request runs, the card opens immediately with a static grey band, "Contacting staff…", and a loading Cancel; confirmation starts the blink, soundtrack, and 30 s timer. The Cancel pill keeps `KIOSK_SHADOW` and shows loading while the end request runs. The admin and scanner copy is "A guest is waiting for staff at the reception." The admin dialog centers a black bell, the title, and the body. Small notices sit top-left for 5 s: the quiet-period one uses the black `HourglassTopOutlined` icon, the failed one the black `ErrorOutlined` icon with "Sorry, please try again."

## Decisions

- Chose one manifest over a separate kiosk install, because browsers discourage two PWAs on one origin.
- Chose injectManifest over generateSW, because push handlers need a custom worker.
- Chose to precache all chunks over per-surface caching, because a worker has one scope and the payload is small.
- Chose no API runtime caching, because cookies are not part of the cache key and the data is live.
- Chose to skip worker registration on `/walk-in/*`, because those guests visit once.
- Chose a prompt snackbar over auto update, because admin forms hold unsaved edits.
- Chose the opaque default iOS bar over `black-translucent`, because WebKit is deprecating it and iOS 27 frosts content behind the bar.
- Chose `#003c6c` over the app bar `#01579b`, because a darker bar reads as chrome.
- Chose per-route theme color for the top bar over edge-to-edge strips, because Android web can only tint an opaque bar. An installed Android app's gesture bar shows the manifest `background_color`, not the page, so that bottom strip is one white color for the whole app.
- Chose an error onset and recovery state machine over per-poll alerts, because each poll repeats the same failure.
- Chose push bodies that may name the event or source, and that omit the sync error text, because the name is not sensitive and the failure detail stays on the data-source screen.
- Chose always showing the OS notification over suppressing it, because Safari revokes permission on a silent push.
- Chose auto-generated VAPID keys in the data dir over a config field, because the operator has nothing to generate.
- Chose a 15 s in-memory throttle over persisted state, because a restart between two taps is harmless.
- Chose MUI default radius and no card shadow on the doorbell card, because only the Cancel pill is clickable.

## Tasks

- [x] [01 — PWA foundation](tasks/01-pwa-foundation.md)
- [x] [02 — Install prompt and theme color](tasks/02-install-and-theme.md)
- [x] [03 — Push backend](tasks/03-push-backend.md)
- [x] [04 — Push frontend](tasks/04-push-frontend.md)
- [x] [05 — Push triggers](tasks/05-push-triggers.md)
- [ ] [06 — Kiosk doorbell](tasks/06-kiosk-doorbell.md)

## References

- [PWA platform research](../../memo/pwa-platform-research.md)
- [Web push research](../../memo/web-push-research.md)
