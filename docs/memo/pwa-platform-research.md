# Research: PWA platform practices

Verdict-first notes behind the `pwa-web-push` change. Sources are primary: plugin docs,
Workbox docs, browser vendor docs, web.dev, and Android design guidance.

## Build tooling and precache

**Verdict: vite-plugin-pwa with `strategies: 'injectManifest'`; precache all built files.**
generateSW cannot carry custom push handlers, so injectManifest is required. The plugin
v2 requires Node >= 20.19 and peers with Vite 3 to 8. The worker source holds
`precacheAndRoute(self.__WB_MANIFEST)`; add `cleanupOutdatedCaches()` and the SPA fallback
`NavigationRoute(createHandlerBoundToURL('index.html'), {denylist: [/^\/api\//]})` by hand.
Default `globPatterns` cover only js, css, and html. Add png, svg, ico, woff2, aac.
Precaching globs the emitted dist, so every lazy route chunk is cached on first visit, even
without an install. The download runs in the background and the app stays usable. Users
without a worker keep route splitting unchanged. `maximumFileSizeToCacheInBytes` defaults
to 2 MiB and the build fails above it.

- https://vite-pwa-org.netlify.app/guide/inject-manifest.html
- https://vite-pwa-org.netlify.app/guide/register-service-worker.html
- https://developer.chrome.com/docs/workbox/modules/workbox-precaching
- https://developer.chrome.com/docs/workbox/modules/workbox-routing

## Updates

**Verdict: `registerType: 'prompt'` with a snackbar, then `updateSW(true)`.**
Auto update (skipWaiting plus clientsClaim) can swap code under a filled form. A plain
reload does not activate a waiting worker. The flow is: waiting, page posts `SKIP_WAITING`,
the worker calls `self.skipWaiting()`, the page reloads. Re-check with
`registration.update()` on `visibilitychange` while standalone, because an installed app
may check rarely.

- https://vite-pwa-org.netlify.app/guide/auto-update.html (auto update caveats)
- https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerRegistration/update

## Install prompt

**Verdict: `beforeinstallprompt` on Chromium; an iPhone/iPad dialog; no button elsewhere;
hidden when installed.** The event is Chromium-only, fires once per prompt, and is absent
when installed. Firefox and desktop Safari have no install API and get no button. iOS and
iPadOS install through Share, Add to Home Screen, available in third-party browsers since
iOS 16.4 and opened from the web app icon. Chrome 158 adds the Web Install API
(`navigator.install`), kept as a later option. Detect installed state with
`matchMedia('(display-mode: standalone)')` or `navigator.standalone` on iOS.

- https://developer.mozilla.org/en-US/docs/Web/API/Window/beforeinstallprompt
- https://web.dev/articles/promote-install
- https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable

## Manifest

**Verdict: one manifest, `display: 'standalone'`, stable `id`.**
Two PWAs on one origin work with distinct `id` and `start_url`, but web.dev discourages it
and Chromium closed the related requests wontfix. `display_override` is Chromium-only.
`fullscreen` hides all browser UI; `standalone` keeps a status bar.

- https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable
- https://web.dev/articles/promote-install (installability criteria)

## Status bar and theming

**Verdict: per-route `meta[name=theme-color]` for the Android status bar; system-owned
status bar on iOS; an installed Android app's gesture bar shows the manifest
`background_color`, not the page.**
On an installed Android PWA the manifest `theme_color` tints the top bar, and an in-page
`meta[name=theme-color]` overrides it. Chrome picks light or dark icons from the color
luminance. Desktop Chrome ignores the meta tag, and its title bar has no per-route color.
On iOS Home Screen web apps, `theme-color` is ignored at runtime. WebKit bug 325807 records
that iOS 27 draws a system band above the page, and bug 329103 records that the newer frost
covers content behind it even for an opaque fixed element. The older
`apple-mobile-web-app-status-bar-style: black-translucent` with `viewport-fit=cover` is
deprecated and no longer avoids the system blur. Keep `viewport-fit=cover` off iOS so the
status bar stays a separate opaque band.

Chrome 135+ lets a browser tab opt into bottom edge-to-edge with `viewport-fit=cover`, but
installed Android apps (WebAPKs) are still fitted: page content is not drawn behind the
gesture bar. Chromium 409809760 says edge-to-edge for web apps is not supported yet, and
506197579 reports a standalone WebAPK ignoring the opt-in. The strip behind the gesture bar
is the window background, which the manifest `background_color` sets; it does not follow
the page or the route `theme-color`. It is one color for the whole app, so InQRess keeps it
white (`#ffffff`) and does not try to match route colors. `index.html` keeps the plain
`width=device-width, initial-scale=1.0` viewport for every device. Bottom controls still
use `env(safe-area-inset-bottom)`, which is zero until Chrome supports installed
edge-to-edge and then keeps them above the gesture line. The manifest `background_color`
and theme colors must stay opaque; browsers drop alpha. Android 15 has a top-bar paint
issue when insets are zero (Chromium 556516045 as reported). Android design guidance calls
a bar painted like the app bar an anti-pattern for native apps, so the admin and companion
bars keep the darker `#003c6c`. True fullscreen, which hides both system bars, needs the
manifest `fullscreen` display mode or the Fullscreen API.

- https://issues.chromium.org/issues/409809760
- https://issues.chromium.org/issues/506197579
- https://developer.android.com/design/ui/mobile/guides/foundations/system-bars
- https://developer.android.com/develop/ui/views/layout/edge-to-edge
- https://developer.chrome.com/blog/edge-to-edge
- https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/meta/name/theme-color
- https://bugs.webkit.org/show_bug.cgi?id=325807
- https://bugs.webkit.org/show_bug.cgi?id=329103

## iOS constraints

**Verdict: iOS push exists only in home screen web apps; treat iOS as installed-only.**
Push works on iOS and iPadOS 16.4 and later, only after adding to the home screen, with
permission requested on a tap and `userVisibleOnly: true`. Safari tabs have no
`PushManager`. The 7-day storage eviction applies to Safari tabs, not home screen apps.
Periodic Background Sync is Chromium-only and engagement-gated. Storage quota reaches 60%
of disk.

- https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/
- https://developer.mozilla.org/en-US/docs/Web/API/PushManager/subscribe

## Runtime caching policy

**Verdict: cache no API responses and no streams.**
Cache Storage keys carry the URL, not cookies, so cached API JSON leaks between sessions on
one profile. Operational data is live, and the Cache API buffers whole bodies, which breaks
server streams. Never intercept auth or logout paths. With no runtime route registered the
worker leaves every API call alone.

- https://developer.chrome.com/docs/workbox/modules/workbox-routing
- https://developer.chrome.com/docs/workbox/caching-strategies-overview

## Kiosk capabilities

**Verdict: fullscreen and wake lock are Chromium-friendly; autoplay needs an installed app
or a gesture.** `Element.requestFullscreen` works on Chrome Android 71 and later, not on
iPhone. Audio may autoplay in an installed PWA or after a user gesture. Safari needs the
gesture. Looping audio through iOS suspension is unverified. Screen Wake Lock works on
Chrome and Edge 84 and later, and iOS 18.4 and later home screen apps. Re-request it on
`visibilitychange`.

- https://developer.mozilla.org/en-US/docs/Web/API/Element/requestFullscreen
- https://developer.mozilla.org/en-US/docs/Web/API/Screen_Wake_Lock_API
- https://developer.chrome.com/docs/capabilities/web-apis/wake-lock

## Serving

**Verdict: serve `/sw.js` and the manifest at the root with `no-cache` and correct types.**
The worker script must return 200 from the root with no redirect, JavaScript content type,
and `Cache-Control: no-cache`. The manifest wants `application/manifest+json` and no-cache.
Hashed assets are immutable. `Service-Worker-Allowed` is only for a worker below its scope.
The FastAPI catch-all serves real files before `index.html`, so `/sw.js` resolves; the
middleware must add the headers and types.

- https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers
- https://developer.chrome.com/docs/workbox/modules/workbox-precaching

## Unverified in the research pass

- iOS 26 and 27 status bar behavior on a real device.
- First-visit precache network cost beyond HTTP cache hits.
- One-tap unlock of looping audio across iOS suspension.
