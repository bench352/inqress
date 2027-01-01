# Research: a manual "Check for updates" control for the InQRess PWA

Verdict-first notes for a hypothetical Settings > About InQRess button. Sources are primary:
the Service Workers spec, MDN, Chrome/web.dev, Workbox, vite-plugin-pwa, WebKit, and browser
vendor help pages.

## Verdict

**Verdict: skip the Settings button.** `registration.update()` can only ask the server for
different worker bytes; it does not apply an update and cannot prove the app is current, while
the repo's snackbar already offers the only action that matters (apply a waiter) and Chrome,
Workbox, and vite-plugin-pwa document prompting on a waiting worker rather than a Settings
check.

## What a "check" can do

`ServiceWorkerRegistration.update()` starts the spec's Update job: it fetches the worker script
from the registration's script URL and installs a new worker only if the response is not
byte-for-byte identical to the stored one, and it rejects when there is no registration.
https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerRegistration/update
https://w3c.github.io/ServiceWorker/#service-worker-registration-update

The browser does not throttle `update()`. Throttling belongs to Request Soft Update ("If the
user agent decides to limit the frequency of update checks for registration, return… Callers
cannot rely on this algorithm resulting in an update check"), and the 86400-second staleness
rule gates automatic soft updates after functional events, not the `update()` method.
https://w3c.github.io/ServiceWorker/#request-soft-update-algorithm
https://w3c.github.io/ServiceWorker/#service-worker-registration-stale
https://w3c.github.io/ServiceWorker/#soft-update-algorithm

It is still not authoritative about "latest". The script fetch uses cache mode `no-cache` when
`updateViaCache` is not `all` (default `imports`, which never consults the HTTP cache for the
top-level script but does for imports), yet the spec notes the user agent still obeys
`Cache-Control` max-age, and a response fetched from cache does not advance the last update
check time. https://w3c.github.io/ServiceWorker/#update-algorithm
https://developer.chrome.com/blog/fresher-sw

MDN's "bypasses any browser caches if the previous fetch occurred over 24 hours ago" is a
simplification of that staleness check, not a throttle on `update()`.
https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerRegistration/update

A resolved `update()` promise means "no different bytes seen", not "latest version deployed".
A rejected promise (offline, 404, wrong MIME) means the check failed.
https://w3c.github.io/ServiceWorker/#update-algorithm

## Finding a worker is not applying it

An installed update enters the waiting state until the old worker controls zero clients;
`update()` neither calls `self.skipWaiting()` nor claims clients.
https://web.dev/articles/service-worker-lifecycle

`skipWaiting()` is a worker-side call and `clients.claim()` only takes control of uncontrolled
clients, firing `controllerchange`; the page keeps its old code until it reloads.
https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerGlobalScope/skipWaiting
https://developer.mozilla.org/en-US/docs/Web/API/Clients/claim
https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerContainer

Workbox's flow is a waiting event, a user prompt, `messageSkipWaiting()` (which does nothing
without a waiting worker), then reload on `controlling` so the tab runs the new assets.
https://developer.chrome.com/docs/workbox/handling-service-worker-updates
https://developer.chrome.com/docs/workbox/modules/workbox-window

The InQRess worker already listens for `SKIP_WAITING` and calls `self.skipWaiting()`, and the
snackbar's Update calls `updateSW(true)`. A Settings check would still hand off to that same
path. https://vite-pwa-org.netlify.app/guide/prompt-for-update.html

## Documented pattern

MDN's `update()` reference example does wire `registration.update()` to a button "so you can
explicitly update the service worker whenever desired"; that is the one API doc example of a
user-triggered check. https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerRegistration/update

Everything else documents two separate mechanisms. Chrome/web.dev, Workbox, and vite-plugin-pwa
prompt only when a waiting worker exists (snackbar, banner, or dialog with refresh and cancel),
and tell long-lived apps to call `update()` on an interval or manually.
https://web.dev/articles/service-worker-lifecycle
https://developer.chrome.com/docs/workbox/modules/workbox-window
https://vite-pwa-org.netlify.app/guide/prompt-for-update.html
https://vite-pwa-org.netlify.app/guide/auto-update.html

vite-plugin-pwa's periodic-updates guide is built from web.dev's "Manual updates" section and
hooks `setInterval` to `registration.update()` through `onRegisteredSW`, not to a button.
https://vite-pwa-org.netlify.app/guide/periodic-sw-updates.html

Workbox says manual updates are for long-lived single-page sessions and probably unnecessary
for traditional sites, and web.dev/learn/pwa's "When to update" and "Alerting the user" list
page-load, background events, and in-app notices, with no Settings control.
https://developer.chrome.com/docs/workbox/service-worker-lifecycle
https://web.dev/learn/pwa/update

## Native-app analogy

Chrome's own About page does check for updates, and App Store and Play Store offer manual
Update buttons, but those controls ship the browser, OS, or store app, not the web content.
https://support.google.com/chrome/answer/95414
https://support.apple.com/en-us/102629
https://support.google.com/googleplay/answer/113412

Chrome's web-app help documents one browser-owned update prompt for installed apps, "App update
available", and it covers a changed app name or icon, not app code.
https://support.google.com/chrome/answer/9658361

The Apple iPhone guide for turning a website into an app describes no update control, and
WebKit's service-worker posts describe eviction and partitioning, not an update button; Safari
tabs and web apps have no install/store UI. https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/ios
https://webkit.org/blog/8090/workers-at-your-service/
https://webkit.org/blog/13966/webkit-features-in-safari-16-4/

Microsoft's Edge PWA docs describe background and periodic updates and no manual update
control. https://learn.microsoft.com/en-us/microsoft-edge/progressive-web-apps/
https://learn.microsoft.com/en-us/microsoft-edge/progressive-web-apps/how-to/best-practices

None of the native "Check for updates" pages apply to a PWA's code, because the PWA has no app
store to query; its version check is the byte comparison against `/sw.js`.

## Failure modes

A button that reports "You're up to date" after `update()` resolves can be wrong when a proxy
or CDN serves the old bytes, when the worker is already waiting (still the old code is active),
or when the fetch was served from cache, in which case the last update check time is unchanged.
https://w3c.github.io/ServiceWorker/#update-algorithm
https://w3c.github.io/ServiceWorker/#service-worker-registration-stale

A button that applies the update hides a reload behind "Check", which is the form-data loss
vite-plugin-pwa warns about for automatic reload; a check and an apply must stay separate and
both user-visible. https://vite-pwa-org.netlify.app/guide/auto-update.html

Where no registration exists, the button does nothing or rejects: `update()` rejects with
`InvalidStateError` when there is no newest worker, and `getRegistration()` resolves
`undefined` when no scope matches; `/walk-in/*` skips registration entirely, and browsers
without service workers never had one. https://w3c.github.io/ServiceWorker/#service-worker-registration-update
https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerContainer
https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerRegistration/update

No first-party doc describes a Firefox- or Safari-only throttle on `update()`, but WebKit
partitions service workers by browsing session, and a first visit before install has no active
worker yet, so the button cannot be shown as a meaningful control there either.
https://webkit.org/blog/8090/workers-at-your-service/

## Fit with InQRess

The current flow matches the vendor guidance: `registerType: "prompt"`, a snackbar with
Update and "I'll do it later", and `registration.update()` on `visibilitychange` only while
installed. https://vite-pwa-org.netlify.app/guide/auto-update.html
https://web.dev/articles/service-worker-lifecycle#manual_updates

A Settings button adds one thing those do not: a discovery trigger in a long-lived, non-standalone
browser tab, where the repo's `visibilitychange` handler is skipped. But vendor docs cover that
gap with `update()` on a timer or the existing SPA guidance, not a Settings control, and adding
a check still cannot apply a waiting worker without a second, separate action.
https://developer.chrome.com/docs/workbox/service-worker-lifecycle
https://vite-pwa-org.netlify.app/guide/periodic-sw-updates.html

## Recommendation

Skip the "Check for updates" button under About InQRess; the only defensible control is an
"Update now" shown when a worker is already waiting, because `update()` can only discover
different bytes and never proves the app is current or applies an update on its own.
