# Research: PWA updates and precache vs route chunking

Verdict-first notes for the InQRess PWA. Sources are primary: Service Workers spec-adjacent
web.dev/Chrome lifecycle articles, Workbox docs, vite-plugin-pwa docs and its shipped client
source, Vite docs, MDN, TanStack Router docs, and the repo's own build config.

## Verdict

1. **Keep route-level code splitting alongside full precache.** Precaching changes *when* other
   bytes arrive (background download at SW install, after page load), not whether an unvisited
   route's JS is parsed or evaluated. The first visit, any uncontrolled page, and the
   non-registering walk-in path still fetch only the current route's chunk. Navigation is served
   from the precache once the worker controls the page, and unused chunks cost cache bytes, not
   parse/memory on pages that never import them.
2. **Immediate auto-apply is safe only as a per-route policy, not a global `autoUpdate`.**
   `registerType: 'autoUpdate'` plus skipWaiting/clientsClaim would reload admin forms mid-edit.
   The existing prompt-mode worker can already be applied programmatically on companion routes
   (`onNeedRefresh` → `updateSW(true)`), which sends `SKIP_WAITING` and reloads on `controlling`.
   That still carries the skipWaiting hazard: an old page can request a renamed lazy chunk that
   the new worker no longer precaches and the server may have deleted.
3. **For kiosk and scanner, apply on a safe boundary and reload, with a chunk-load-error net.**
   No primary source prescribes a kiosk-specific policy; the general guidance is: don't update
   during loading/active work, persist transient state first, reload so the page runs the new
   assets, and handle `vite:preloadError` by reloading once. InQRess currently has no
   `vite:preloadError` listener.

## 1. Precache and route-level code splitting

**Full precache downloads all built assets at install, in the background.** vite-plugin-pwa says
the precache manifest must include all resources of the application and that the browser downloads
them only on first install or a new app version, in a background thread so the page stays usable.
Workbox says `workbox-precaching` reads the whole precache list during the SW `install` event and
downloads new/changed assets.
- https://vite-pwa-org.netlify.app/guide/service-worker-precache.html
- https://developer.chrome.com/docs/workbox/modules/workbox-precaching

**First visit and uncontrolled pages still fetch route chunks from the network.** Registration does
not control the page that registered it; by default the page is controlled only after the next
navigation/refresh, and the first visit's requests go straight to the server. `workbox-window`
(used by `virtual:pwa-register`) delays registration until after the window `load` event unless
`immediate: true`; the InQRess `registerSW` call omits it, so register happens after load. The
InQRess worker does not call `clients.claim()`, so the first loaded page stays uncontrolled until
reload. Vite emits dynamic-import chunks separately and preloads only entry/direct imports.
- https://web.dev/learn/pwa/service-workers
- https://web.dev/articles/service-worker-lifecycle
- https://developer.chrome.com/docs/workbox/modules/workbox-window
- `frontend/node_modules/vite-plugin-pwa/dist/client/build/register.js` (v2.0.0: `immediate = false`, `wb.register({ immediate })`)
- https://vite.dev/guide/features.html (Preload Directives Generation, Async Chunk Loading Optimization)

**Once controlled, navigation is served from the precache, not the network.** `precacheAndRoute()`
adds a cache-first route whose cached response is used unless absent. The InQRess
`NavigationRoute(createHandlerBoundToURL("index.html"))` returns the precached `index.html` for
every navigation outside `/api/`; Workbox's `createHandlerBoundToURL` looks the URL up in the
precache, and `precacheAndRoute` matches `/` to `/index.html` via `directoryIndex`.
- https://developer.chrome.com/docs/workbox/modules/workbox-precaching
- https://developer.chrome.com/docs/workbox/app-shell-model

**Cache stores responses, not parsed modules.** MDN describes Cache API as persistent Request/
Response pairs; dynamic `import()` loads, links, and evaluates a module only when called, and
"dynamic imports are only evaluated when needed". A cached route chunk is bytes on disk; it is
fetched and evaluated only when a route imports it. Vite/TanStack Router state the same benefit:
code splitting reduces initial loaded code and loads code on demand; Vite also extracts per-async-
chunk CSS.
- https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria
- https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/import
- https://tanstack.com/router/latest/docs/framework/react/guide/code-splitting
- https://vite.dev/guide/features.html (CSS Code Splitting)

**The walk-in guest path.** Skipping `registerSW` on `/walk-in/*` prevents *that page* from
registering the worker, but scope is origin-wide (`/`); any worker already registered by an admin
page on the same browser profile still controls `/walk-in/*` and intercepts its requests.
- https://web.dev/learn/pwa/service-workers (scope)
- `frontend/src/main.tsx` (`window.location.pathname.startsWith("/walk-in/")`)

**Cache storage limits are not the constraint.** Chromium allows up to 60% of disk per origin,
Firefox the smaller of 10% disk or 10 GiB best-effort, Safari roughly 60% for browser apps;
default storage is best-effort and evicted LRU under storage pressure, and Safari also evicts
inactive sites after seven days (browser tabs). Workbox warns that if too many assets are
precached, use glob options to exclude resources.
- https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria
- https://developer.chrome.com/docs/workbox/precaching-with-workbox

## 2. Auto-update, selective auto-update, and hazards

**`autoUpdate` vs `prompt`.** vite-plugin-pwa's auto-update guide says autoUpdate forces
`skipWaiting` and `clientsClaim`, warns users can lose data in open forms, and recommends `prompt`
when the app has forms. For `injectManifest`, autoUpdate requires hand-written
`self.skipWaiting()` and `clientsClaim()` in the worker. Prompt mode requires only the
`SKIP_WAITING` message handler. `registerSW()` returns `updateServiceWorker`; in prompt mode
(`auto = false`) calling it sends `messageSkipWaiting()`; the controlling handler added in prompt
mode reloads when a new worker controls the page.
- https://vite-pwa-org.netlify.app/guide/auto-update.html
- https://vite-pwa-org.netlify.app/guide/inject-manifest.html (Auto Update Behavior / Prompt For Update Behavior)
- https://vite-pwa-org.netlify.app/guide/prompt-for-update.html
- https://developer.chrome.com/docs/workbox/modules/workbox-window (`messageSkipWaiting`, `controlling`)
- `frontend/node_modules/vite-plugin-pwa/dist/client/build/register.js`

**Per-route selective auto-apply is possible in the existing prompt worker.** `onNeedRefresh` runs
in `main.tsx`, where `window.location.pathname` is known; calling `updateSW(true)` there for
`/companion/...` routes triggers the same `SKIP_WAITING` flow and reload. No service worker change
is needed. The `watchForUpdates` registration must still call `registration.update()`; an
unattended kiosk staying visible may never fire `visibilitychange`, and web.dev recommends an
interval or manual `update()` for long-lived single-page sessions.
- https://web.dev/articles/service-worker-lifecycle (Manual updates)
- https://vite-pwa-org.netlify.app/guide/periodic-sw-updates.html

**Hazard: skipWaiting mixes versions.** The lifecycle intent is "only one version of your site
running at once"; `skipWaiting()` makes the new worker control pages loaded with the old version,
and some fetches are handled by the old worker while later ones use the new. Workbox explicitly
notes this "can break stuff like lazily-loaded subresources". The `workbox-window` `controlling`
row warns that assets referenced by the current page may no longer be in the cache or even on the
server.
- https://web.dev/articles/service-worker-lifecycle
- https://web.dev/learn/pwa/update (Force override / Caution)
- https://developer.chrome.com/docs/workbox/service-worker-lifecycle
- https://developer.chrome.com/docs/workbox/modules/workbox-window (When an updated version… controlling)

**Hazard: dangling lazy chunks after deploy.** Vite's Load Error Handling says a new deployment
may delete previous assets, so an old page can try to import an old chunk that is gone; Vite emits
`vite:preloadError`, and the documented mitigation is `event.preventDefault()` and
`window.location.reload()` (older browsers need a reload because module-map failures are cached).
Workbox's update recipe names the same class of problem for lazy-loaded versioned assets; its
precache docs say `activate` deletes cached assets not in the current precache manifest, and the
old worker's precache stays intact while waiting. Once skipWaiting activates the new worker, the
old page's old-hash chunk request falls through to the network.
- https://vite.dev/guide/build.html (Load Error Handling)
- https://developer.chrome.com/docs/workbox/handling-service-worker-updates
- https://developer.chrome.com/docs/workbox/modules/workbox-precaching (Clean Up / activate)
- https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/import

**Mitigations named by primary sources.** Offer a reload prompt where precaching is extensive and
HTML is precached (Workbox handling-updates). Save or persist transient state before reloading
(Workbox recipe; web.dev update). Do update checks after page load / on background events, not
during loading (web.dev learn/pwa/update). Version the worker and compare versions before critical
window↔SW messages (workbox-window "Managing version incompatibilities").
- https://developer.chrome.com/docs/workbox/handling-service-worker-updates
- https://web.dev/learn/pwa/update
- https://developer.chrome.com/docs/workbox/modules/workbox-window

## 3. Safest immediate-update pattern for kiosk and scanner

**No primary source found for kiosk-class PWAs specifically.** Searches of Chrome, web.dev, and
Microsoft Edge docs found no kiosk-specific service-worker update guidance; only the general
lifecycle and long-lived-SPA advice above applies.

Combining that guidance for InQRess:

- Keep `registerType: 'prompt'` so admin forms are untouched; auto-apply only when the current
  route is the scanner or kiosk.
- Treat a safe boundary as the trigger: scanner when no camera/scan request or result dialog is
  active; kiosk when no check-in is in flight (e.g. between check-ins or on the cover/idle screen).
  web.dev's "When to update" says not to interrupt loading and to update after the page has loaded
  or on background events.
- Apply with `updateSW(true)`, then let `controlling` reload the page so it runs the new assets
  (prompt-mode reload behavior). Persist any transient UI state first, as Workbox recommends.
- Add a reload-once guard for `vite:preloadError` (and/or a TanStack Router route error) so a
  mid-session chunk 404 after a deploy recovers by reloading; Vite documents this exact situation.
- For version-mismatch detection, `workbox-window`'s documented `messageSW({type:'GET_VERSION'})`
  pattern can compare window and SW versions before critical operations; `controllerchange` also
  signals the controlling worker changed. Under cache-first navigation the page version matches
  the worker that served it at load, so mismatch only appears after skipWaiting activates mid-
  session.
- Add periodic `registration.update()` for long-lived routes (kiosk never hidden), matching
  web.dev manual-updates and vite-plugin-pwa periodic-updates guidance.
- https://web.dev/learn/pwa/update
- https://developer.chrome.com/docs/workbox/handling-service-worker-updates
- https://developer.chrome.com/docs/workbox/modules/workbox-window
- https://vite.dev/guide/build.html
- https://web.dev/articles/service-worker-lifecycle
- https://vite-pwa-org.netlify.app/guide/periodic-sw-updates.html

## Fit with InQRess

- `frontend/vite.config.ts`: `strategies: "injectManifest"`, `registerType: "prompt"`,
  `injectRegister: false`, `globPatterns` covering js/css/html/png/svg/ico/woff2/aac. Keep prompt.
  No config change recommended for selective immediate apply.
- `frontend/src/sw.ts`: `precacheAndRoute(self.__WB_MANIFEST)` + `cleanupOutdatedCaches()` + SPA
  `NavigationRoute` from precached `index.html`; `SKIP_WAITING` handler; no `clientsClaim()`. This
  means navigation is precache-served after control and first load is uncontrolled. `cleanupOutdatedCaches`
  is not the same as removing old-manifest assets: precache `activate` prunes assets absent from the
  new manifest, which is what creates the old-ChunkLoadError window after skipWaiting.
- `frontend/src/main.tsx`: `registerAppWorker()` skips registration on `/walk-in/`; `watchForUpdates`
  calls `registration.update()` only on `visibilitychange` when installed. For kiosk/scanner
  auto-apply, `onNeedRefresh` is where the path is known; calling `updateSW(true)` for
  `/companion/events/*/kiosk|scanner` uses the existing prompt-mode flow. Note an existing worker
  with scope `/` still controls `/walk-in/*` on a browser that previously visited admin.
- `frontend/src/components/UpdatePrompt.tsx`: persistent snackbar with `updateSW(true)` and dismiss.
  Admin continues to use this; companion routes could bypass the prompt via the `onNeedRefresh`
  route check.
- `frontend/src/router.tsx` / lazy pages: every page is its own chunk, which still reduces
  first-visit, walk-in, and uncontrolled bytes. There is no `vite:preloadError` listener anywhere
  in `frontend/src` currently.
- `frontend/index.html`: no service worker registration script, HTML served through precache fallback;
  Vite's Load Error Handling note about `Cache-Control: no-cache` on HTML applies to the deploy
  server.

## Unverified

- Actual parse/evaluate and memory cost of unused precached chunks in a browser: primary sources
  establish they are not parsed until imported, but give no measured numbers.
- Actual first-visit network cost added by precaching all InQRess build assets, and behavior on a
  limited-storage kiosk device: not measured here.
- Whether Chromium/Safari ever trigger a soft update for the kiosk's SSE/fetch activity without a
  navigation or `visibilitychange`: not stated in the sources read; periodic `update()` is the
  documented answer for long-lived pages.
- Whether `/walk-in/*` pages are intended to be uncontrolled when an origin worker already exists:
  not stated in repo docs; scope behavior is documented, product intent is not.
- Kiosk-specific PWA update recommendations from a browser vendor: none found in primary docs.
