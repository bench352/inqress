# Research: web push practices

Verdict-first notes behind the `pwa-web-push` change. Sources are primary: RFCs, library
repos, and vendor docs.

## Python library

**Verdict: pywebpush, synchronous, with py-vapid for key generation.**
pywebpush moved to web-push-libs and is active, 2.5.0 on PyPI (August 2026). It blocks on
`requests`, matching the repo's sync route and scheduler conventions. `WebPushException`
carries `status_code` and `retry_after`. py-vapid ships key generation. The unrelated
`webpush` PyPI package encrypts only.

- https://github.com/web-push-libs/pywebpush
- https://pypi.org/project/pywebpush/
- https://github.com/web-push-libs/py-vapid

## VAPID

**Verdict: ES256 keys generated into the data dir; always set `sub` and `ttl`.**
RFC 8292 signs a JWT with aud, exp within 24 hours, and sub. Apple and Mozilla require sub;
use a `mailto:` or `https:` URI. pywebpush defaults `ttl` to 0, which drops a push when the
device is offline, so pass ttl every call. Rotating the key invalidates every subscription.
The private key stays outside the repo.

- https://www.rfc-editor.org/rfc/rfc8292
- https://github.com/web-push-libs/py-vapid

## Subscribe flow

**Verdict: subscribe inside a click handler; upsert by endpoint; delete on 404 or 410 from a
send.** `pushManager.subscribe({userVisibleOnly: true, applicationServerKey})` must run in
a user gesture. Safari and Firefox enforce this; Chrome allows a quieter prompt. The
subscription JSON is `{endpoint, expirationTime, keys: {p256dh, auth}}`. The `auth` value is
a secret. On `pushsubscriptionchange` the worker re-subscribes and posts the new endpoint.

- https://developer.mozilla.org/en-US/docs/Web/API/PushManager/subscribe
- https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerGlobalScope/pushsubscriptionchange_event

## Sending

**Verdict: explicit TTL; `Urgency: high` for the doorbell; Topic for undelivered collapse;
delete rows on 404 and 410.** RFC 8030 requires TTL and answers 400 without it. Urgency is
very-low, low, normal, or high. FCM may hold normal priority in Doze, so the doorbell needs
high. Topic replaces one undelivered message at the push service. Payload is capped at 4096
bytes. A 404 or 410 means the subscription is gone. A 429 carries Retry-After. 5xx should
back off. Apple returns TooManyRequests for bursts, stores up to 30 days, and wants no
frequent JWT refresh. Chrome applies site-level rate limits around 1000 messages a minute.

- https://www.rfc-editor.org/rfc/rfc8030
- https://www.rfc-editor.org/rfc/rfc8291
- https://developer.chrome.com/docs/capabilities/push-notifications

## Worker side

**Verdict: await `showNotification` inside `waitUntil`; click focuses a tab or opens a
window.** Without that wait Chrome shows a generic "site updated in the background"
notification. Option support varies: tag works on Chrome, Firefox, and Edge, but Safari
ignores it. renotify and actions are absent on Safari. `requireInteraction` works on
Chromium. `silent` works everywhere. notificationclick should close, search
`clients.matchAll({type: 'window', includeUncontrolled: true})`, focus a client and post a
navigate message, or call `clients.openWindow(url)`.

- https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerRegistration/showNotification
- https://developer.chrome.com/docs/capabilities/push-notifications

## Platform support

**Verdict: iPhone matters only once installed.** Push works on iOS 16.4 and later home
screen apps. Android 13 adds a browser-level notification permission. Safari 16.1 supports
macOS push. Firefox supports desktop and Android, with a gesture from Android 79. No push
in Android WebView.

- https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/
- https://developer.mozilla.org/en-US/docs/Web/API/PushManager

## Dedup

**Verdict: an application state machine; transport tricks do not cover iOS.**
There is no native notify-once primitive. Store per source: last state, flag, last notified
time. Notify on healthy to error, notify recovery on error to healthy. Topic collapses
undelivered pushes at the service. tag plus renotify replaces a displayed notification on
Chrome and Firefox. Safari ignores tags, so the server gate is the only dedup there.

- https://www.rfc-editor.org/rfc/rfc8030
- https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerRegistration/showNotification

## Privacy and foreground

**Verdict: counts only in the body; always show the OS notification.**
Lock screens render title and body as text with no web control to hide them, so keep
participant names out. Safari revokes push permission when a push shows no notification,
so an open tab is no reason to skip `showNotification`. In-app realtime stays on the
existing server streams.

- https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/
- https://developer.chrome.com/docs/capabilities/push-notifications

## Testing

**Verdict: DevTools covers the worker, a real device covers delivery.**
Chrome DevTools Application, Service Workers, Push simulates the push event without a push
service. VAPID, TTL, and 429 behavior need a real send. pywebpush has CLI and `as_curl`
helpers. iPhone push needs a physical device.

- https://developer.chrome.com/docs/devtools/progressive-web-apps

## Unverified in the research pass

- iOS 27 release notes for push behavior.
- iOS Simulator push delivery.
- Apple quota headers beyond the 429 reason.
- pywebpush timeout unit stays seconds across versions.
