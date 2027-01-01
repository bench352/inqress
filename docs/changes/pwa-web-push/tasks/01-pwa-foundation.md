# 01 — PWA foundation

Estimate: ~180 changed lines

## Scope

Make the built app installable, precache every asset, prompt on a new build, and serve the worker and manifest correctly.

## Spec

| Area | Change |
|---|---|
| `frontend/vite.config.ts` | Add VitePWA: `strategies: 'injectManifest'`, `srcDir: 'src'`, `filename: 'sw.ts'`, `registerType: 'prompt'`. Manifest: name and short name InQRess, `id` and `start_url` `/`, `scope` `/`, `display: 'standalone'`, `theme_color: '#003c6c'`, `background_color: '#ffffff'`, icons: pwa 192 and 512 `any`, maskable 192 and 512. Workbox `globPatterns`: js, css, html, png, svg, ico, woff2, aac. Keep the 2 MiB file cap. |
| `frontend/src/sw.ts` | `precacheAndRoute(self.__WB_MANIFEST)`, `cleanupOutdatedCaches()`, a `NavigationRoute` to `index.html` with denylist `/^\/api\//`, and a message listener calling `self.skipWaiting()` on `SKIP_WAITING`. Type the worker scope (WebWorker lib). |
| `frontend/public/` | Copy the 9 files from `/tmp/opencode/inqress-icons/`: `favicon.ico`, `favicon-16x16.png`, `favicon-32x32.png`, `favicon.svg` (replaces the current one), `apple-touch-icon.png`, `pwa-192x192.png`, `pwa-512x512.png`, `pwa-maskable-192x192.png`, `pwa-maskable-512x512.png`. No `site.webmanifest` file: the plugin generates the manifest. |
| `frontend/index.html` | Icon links for the ico, 16, 32, svg, and apple-touch-icon. `meta name=theme-color` `#003c6c`. `apple-mobile-web-app-capable`. No `viewport-fit`. |
| `frontend/src/main.tsx` | Register the worker only when the path does not start with `/walk-in/`. On `onNeedRefresh`, show the update snackbar. Call `registration.update()` on `visibilitychange` while standalone. |
| `frontend/src/components/UpdatePrompt.tsx` | Persistent notistack snackbar: `BrowserUpdated` icon, "New version available", action "Update" calling `updateSW(true)`. |
| `backend/src/main.py` | Middleware for the served files: `/sw.js`, `/registerSW.js`, `/manifest.webmanifest`, `/workbox-*` get `Cache-Control: no-cache`, plus content type `text/javascript` or `application/manifest+json`. `/assets/*` gets `public, max-age=31536000, immutable`. |
| `docs/memo/pwa-platform-research.md`, `docs/memo/web-push-research.md` | Research notes behind the change. |

## Verify

- From `frontend/`: `npm run format:check`, `npm run lint`, `npx tsc -b`, `npm run build`. Every chunk is under 2 MiB.
- From `backend/`: `uv run ruff format --check src/`, `uv run ruff check src/`, `uv run mypy src/`.
- On localhost:7000: the worker registers on `/admin` and its precache lists admin and kiosk chunks. An offline reload of `/admin` renders the shell. `/walk-in/{id}` registers no worker. `curl -I /sw.js` shows `no-cache` and a JavaScript content type.
