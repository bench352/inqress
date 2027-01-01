# PWA and web push

## Deliverables

- InQRess installs as one PWA. An Install button sits on the admin app bar, on the companion page beside the camera button, and below the login card. Supported browsers show the native prompt. Other browsers show a steps dialog. The button hides while the app runs installed.
- A service worker precaches every built asset on first visit: all route chunks, icons, and sounds. Guest walk-in pages never register it. API responses and streams stay network-only. A new build shows a snackbar with an Update action.
- Each route tints the status bar: admin and companion `#003c6c`, scanner `#000000`, login and kiosk `#f5f5f5`. iPhones keep their opaque default bar.
- Settings has a Notifications section with one per-device switch. Push covers five events: a sync digest of new participants, a data-source error onset and recovery, the kiosk doorbell, an export ZIP ready, and a bulk email batch result.
- The kiosk has a Call for help button. A tap shows a full-screen notice and plays a looping chime. Subscribed devices get a high-urgency push, and open admin tabs show a snackbar.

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
    Component(kh, "Call for help (NEW)", "React, MUI, howler", "kiosk button, overlay, looping chime")
    Component(up, "UpdatePrompt (NEW)", "notistack", "new-version snackbar")
  }
  Container_Boundary(be, "Backend (FastAPI, sync)") {
    Component(ps, "service/push.py (NEW)", "pywebpush", "VAPID bootstrap, send, dead-row cleanup")
    Component(pa, "api/push.py (NEW)", "FastAPI, session cookie", "subscribe and unsubscribe")
    Component(ca, "api/companion.py", "FastAPI, companion cookie", "adds the help endpoint")
    Component(sy, "sync.py", "existing choke point", "adds digest and error hooks")
    Component(sb, "event_stream.py", "StreamBus", "adds HELP_REQUESTED")
    ComponentDb(db, "push_subscription, data_source flag", "SQLite, alembic", "one new revision")
  }
  System_Ext(push, "Push services", "FCM, Apple, Mozilla")
  Rel(st, pa, "subscribe, unsubscribe", "HTTPS, session cookie")
  Rel(kh, ca, "POST help", "HTTPS, companion cookie")
  Rel(ca, ps, "send doorbell push")
  Rel(ca, sb, "publish HELP_REQUESTED")
  Rel(sy, ps, "send digest and error pushes")
  Rel(ps, push, "webpush", "HTTPS, VAPID, TTL, Urgency, Topic")
  Rel(push, sw, "push event", "browser delivery")
```

> **Legend**
> - sw.ts: the one service worker source, bundled by vite-plugin-pwa (injectManifest).
> - InstallPrompt, useThemeColor, UpdatePrompt, Notifications switch, Call for help: the new frontend pieces.
> - service/push.py: owns the VAPID key in the data dir, sending, and 404/410 row cleanup.
> - api/push.py: admin-session subscription endpoints. api/companion.py gains the companion-authed help POST.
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
  Guest->>Kiosk: tap Call for help
  Kiosk->>Kiosk: overlay, looping chime, vibrate
  Kiosk->>API: POST /events/{id}/companion/help
  alt a help request landed under 15 s ago
    API-->>Kiosk: 204, push skipped
  else
    API->>Push: webpush, ttl 300, urgency high, topic help-{id}
    API--)Device: SSE HELP_REQUESTED on the open tab
    Push->>Device: push event, requireInteraction
    Device->>Device: click focuses tab and navigates, or opens the event URL
  end
  Kiosk->>Kiosk: Cancel tap or 60 s timeout stops the chime
```

> **Legend**
> - The 15 s throttle is in-memory per event and resets on restart.
> - SSE covers an open admin tab. Push covers every other state.
> - Topic and tag collapse repeated presses on Chrome and Firefox. iOS ignores tags, so the server throttle is the gate there.

### Layout

Status bar color per route, set by `meta[name=theme-color]`:

| Route | Color |
|---|---|
| Admin shell, companion devices | `#003c6c` |
| Scanner | `#000000` |
| Login, kiosk | `#f5f5f5` |

iPhones keep the opaque default bar. No `viewport-fit=cover` and no safe-area work.

Install control: an MUI Button labelled "Install" with the `InstallMobile` icon. It sits at the right of the admin app bar, right of the camera button on the companion app bar, and below the login card inside the same centered column. Where `beforeinstallprompt` exists it opens the native prompt. Elsewhere it opens a dialog: Share icon, "Add to Home Screen", "Add", "Got it".

Update snackbar: `BrowserUpdated` icon, "New version available", action "Update".

Kiosk doorbell: a kiosk pill button, `NotificationsActive` icon, "Call for help", fixed top-right of paired kiosk screens. The overlay is a white card with a 2px black border, MUI default radius, no card shadow, and a static bell icon. The card background breathes between white and `#fff9c4`. Text: "Calling for help" and "Staff have been notified. Please wait a moment." The Cancel pill keeps `KIOSK_SHADOW`.

## Decisions

- Chose one manifest over a separate kiosk install, because browsers discourage two PWAs on one origin.
- Chose injectManifest over generateSW, because push handlers need a custom worker.
- Chose to precache all chunks over per-surface caching, because a worker has one scope and the payload is small.
- Chose no API runtime caching, because cookies are not part of the cache key and the data is live.
- Chose to skip worker registration on `/walk-in/*`, because those guests visit once.
- Chose a prompt snackbar over auto update, because admin forms hold unsaved edits.
- Chose the opaque default iOS bar over `black-translucent`, because WebKit is deprecating it.
- Chose `#003c6c` over the app bar `#01579b`, because a darker bar reads as chrome.
- Chose per-route theme color over edge-to-edge strips, because Android web can only tint an opaque bar.
- Chose an error onset and recovery state machine over per-poll alerts, because each poll repeats the same failure.
- Chose count-only push bodies, because lock screens render title and body in plaintext.
- Chose always showing the OS notification over suppressing it, because Safari revokes permission on a silent push.
- Chose auto-generated VAPID keys in the data dir over a config field, because the operator has nothing to generate.
- Chose a 15 s in-memory throttle over persisted state, because a restart between two taps is harmless.
- Chose MUI default radius and no card shadow on the doorbell card, because only the Cancel pill is clickable.

## Tasks

- [ ] [01 — PWA foundation](tasks/01-pwa-foundation.md)
- [ ] [02 — Install prompt and theme color](tasks/02-install-and-theme.md)
- [ ] [03 — Push backend](tasks/03-push-backend.md)
- [ ] [04 — Push frontend](tasks/04-push-frontend.md)
- [ ] [05 — Push triggers](tasks/05-push-triggers.md)
- [ ] [06 — Kiosk doorbell](tasks/06-kiosk-doorbell.md)

## References

- [PWA platform research](../../memo/pwa-platform-research.md)
- [Web push research](../../memo/web-push-research.md)
