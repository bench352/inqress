# Research: Error UX, offline states, and mobile navigation

Verdict-first notes for error handling, offline behavior, mobile drawer navigation, and
contextual app bar titles. Sources are primary: MDN, web.dev, Nielsen Norman Group, MUI
v9 docs/demos, W3C WAI-ARIA APG, and TanStack Query docs.

## Verdict / recommendations

1. **Classify failures before wording them.** A rejected `fetch` (usually `TypeError`) is a
   network/connectivity failure, not an HTTP answer. HTTP errors are `Response.ok === false`
   and must be split by status: 401 means unauthenticated (session expired/invalid), 429
   means rate limited (honor `Retry-After`), 5xx means the server failed (retryable), and
   other 4xx means the request/resource is wrong (do not auto-retry, except 408).
2. **Never use `navigator.onLine` as a gate.** MDN calls it "inherently unreliable" and says
   to use it only as a hint, never to disable features. The `online`/`offline` events are
   likewise not proof that this server is reachable. Use them for a status hint/banner,
   and let actual request failures drive errors and retries.
3. **Fix login misreporting.** `login()` must distinguish a fetch `TypeError` (network) from
   HTTP 401 ("Invalid credentials"), 429, and 5xx. `Login.tsx` currently collapses every
   unrecognized failure into "Invalid username or password", which is wrong offline.
4. **Error state placement by impact.** Use a centered icon + message + Retry in the content
   region when a query has no data (`isLoadingError`); use a banner/inline indicator when
   last-good data is still on screen (`isRefetchError`); use a snackbar for transient
   action (mutation) failures; reserve modal dialogs for severe, blocking decisions.
5. **Keep last-good data when a refetch fails.** Do not blank the screen for a failed
   background refetch. Preserve cached data and mark it stale/offline. This matches
   React Query's `isRefetchError` and already matches `QueryClientProvider` suppressing the
   global snackbar when `query.state.data !== undefined`.
6. **Retry only safe work.** Retry idempotent GETs; disable the Retry button and show a
   loading state while retrying. Do not auto-retry mutations by default; let the user retry,
   or require an explicit idempotency contract. Respect 429/503 `Retry-After`.
7. **Close the temporary drawer on selection.** MUI says a temporary drawer closes when a
   section is selected "handled by controlling the `open` prop", but the official
   `ResponsiveDrawer` demo's list items have no `onClick`, so InQRess must close it itself.
   Focus then moves to `main` (already done on pathname change), avoiding a focus trap on
   the new screen.
8. **Give the app bar a contextual title.** MDN recommends putting the page's primary
   purpose first, then the site name; MUI's App Bar is for screen titles/branding and
   `Typography noWrap` truncates with ellipsis when width is constrained. On narrow widths,
   keep context visible and let the app name truncate/abbreviate rather than losing context.
9. **Offline shell = stale data with an indicator.** web.dev recommends showing cached data,
   telling users what state the app/data are in, and not blocking content. Reconcile on
   reconnect via React Query (`refetchOnReconnect` defaults true; paused queries continue).

## Findings

### 1. Fetch error taxonomy and `navigator.onLine`

MDN's `fetch()` reference: the promise rejects only when the request fails (bad URL, network
error, blocked request, abort, timeout); it **does not reject for HTTP error statuses** like
404 or 504. Callers must check `Response.ok`/`Response.status`. `TypeError` is listed for
network errors, invalid URL, CSP/mixed-content blocking, and invalid `RequestInit`;
`AbortError` and `TimeoutError` are separate `DOMException`s.
- https://developer.mozilla.org/en-US/docs/Web/API/Window/fetch

MDN HTTP status reference: 401 "Unauthorized" semantically means "unauthenticated"; 429 is
rate limiting and may include `Retry-After`; 5xx are server errors; 503 says a user-friendly
page explaining the problem should accompany it and `Retry-After` should contain the
estimated recovery time.
- https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status
- https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status/429

MDN `Navigator.onLine`: browsers use different heuristics; LAN connection is generally
considered online even without Internet access; OS checks can be blocked by firewalls or
VPNs. MDN: "this property is inherently unreliable, and you should not disable features
based on the online status, only provide hints when the user may seem offline."
- https://developer.mozilla.org/en-US/docs/Web/API/Navigator/onLine

MDN `online` event: "This event shouldn't be used to determine the availability of a
particular website. Network problems or firewalls might still prevent the website from
being reached."
- https://developer.mozilla.org/en-US/docs/Web/API/Window/online_event

Recommended taxonomy and copy:

| Class | Detection | Auto-retry? | Suggested message / action |
|---|---|---|---|
| Network unreachable / offline shell | fetch rejection (`TypeError`, not abort) | Yes, backoff; resume on reconnect | "Can't reach the server. Check your connection and try again." Retry button. Do not say "invalid credentials". |
| 401 unauthenticated | `res.status === 401` | No | Session expired / sign in again. Admin redirects to login; companion shows device/session message, never the global admin login redirect. |
| 429 rate limited | `res.status === 429` | No rapid retry; honor `Retry-After` if present | "Too many attempts. Try again in a moment." Keep login copy. |
| 5xx server error | `500–599` | Yes, backoff (5xx); 503 honors `Retry-After` | "The server had a problem. Try again." Retry button. |
| Other 4xx | e.g. 400/403/404/422 | No | Show server detail where useful; fix the request/resource. |
| Aborted / timeout | `AbortError` / `TimeoutError` | Usually no | Ignore aborted navigation; timeout gets a retry affordance. |

web.dev's offline UX guidance adds copy rules: tell users both the app state and actions
still available; make clear whether the problem is on your end or theirs; avoid jargon like
"offline" for non-technical audiences; use language, icon, imagery and color together, not
color/icon alone.
- https://web.dev/articles/offline-ux-design-guidelines

### 2. Error state design and React Query behavior

NN/g error-message guidelines: show errors close to the source; style by impact (toast,
banner for low-interaction issues; modal only for severe); use plain language, no jargon;
concisely state the problem; offer constructive recovery; do not blame the user; preserve
input.
- https://www.nngroup.com/articles/error-message-guidelines/
- https://www.nngroup.com/articles/ten-usability-heuristics/ (heuristic 9)

NN/g empty-state guidance: do not leave a blank area; communicate system status so users
know whether it is loading, empty, or errored; do not show misleading "No records" while
loading; provide a direct pathway/button for the next task.
- https://www.nngroup.com/articles/empty-state-interface-design/

NN/g visibility of system status: communicate state and outcomes promptly; feedback prevents
repeated taps because users are unsure whether the first action worked.
- https://www.nngroup.com/articles/visibility-system-status/

Placement recommendation:

- **Centered content-region error with Retry:** initial load failed and there is no data to
  show (`isLoadingError`). Reuse the icon/message/actions layout of `EmptyState`.
- **Banner / inline indicator:** data exists but refresh failed, or connectivity is degraded.
  Keep the last-good content visible and say it may be out of date.
- **Snackbar:** a user-triggered mutation failed; it should not block reading the screen.
  (Current global `MutationCache.onError` behavior.)
- **Modal:** only for severe blocking decisions, never for recoverable fetch failures
  (NN/g impact guidance; web.dev: don't block content).

Retry semantics: Retry should target idempotent GETs; disable it and show progress while a
retry is in flight (MUI `Button` has a `loading` prop, already used in `Login.tsx`). For
mutations, do not auto-retry unless the operation is idempotent; surface the error and let
the user choose to retry. For 429/503, respect `Retry-After` instead of an immediate retry.

React Query primary docs:

- Default retry is 3 client-side; failures retried silently with exponential backoff
  starting at 1000 ms, doubling, capped at 30 s. `retry`/`retryDelay` are configurable
  globally or per query.
- Defaults: `staleTime` 0, `retryOnMount` true, `refetchOnWindowFocus` true,
  `refetchOnReconnect` defaults true unless `networkMode` is `'always'`, `gcTime` 5 min.
- `networkMode`: default `'online'` pauses queries and retries when offline, then continues
  on reconnect independent of `refetchOnReconnect`; `'offlineFirst'` runs the query once
  (useful with service-worker caches) then pauses retries on failure.
- Result states distinguish `isLoadingError` (error, no data) from `isRefetchError` (error
  with data to display); `status` may be `success` with cached data while a refetch fails.
  TanStack's `initialData` example explicitly keeps the list visible alongside the error.
- Errors can be returned as query state (`throwOnError` defaults false) or thrown to an
  error boundary. Per-query rendering handles page states; global `QueryCache`/`MutationCache`
  handlers handle cross-cutting notifications.

URLs:
- https://tanstack.com/query/latest/docs/framework/react/guides/query-retries
- https://tanstack.com/query/latest/docs/framework/react/guides/important-defaults
- https://tanstack.com/query/latest/docs/framework/react/reference/useQuery
- https://tanstack.com/query/latest/docs/framework/react/guides/network-mode

### 3. Mobile navigation drawer behavior and focus

MUI Drawer docs: "Temporary navigation drawers can toggle open or closed. Closed by default,
the drawer opens temporarily above all other content until a section is selected." "It
closes when an item is selected, handled by controlling the `open` prop." The Drawer is
built on Modal, which manages focus and traps it until closed; the Drawer page also notes
`onClose` from overlay/Esc.
- https://mui.com/material-ui/react-drawer/
- https://mui.com/material-ui/react-modal/

However, the official ResponsiveDrawer demo source on `v9.x` does **not** wire
`ListItemButton` selection to close the temporary drawer; its list items have no `onClick`.
The demo only closes through `onClose`/backdrop/Escape/transition handling. So the "closes
when an item is selected" behavior in the docs is a statement about controlling `open`, not
something the component or demo does automatically.
- https://raw.githubusercontent.com/mui/material-ui/v9.x/docs/data/material/components/drawers/demos/responsive/ResponsiveDrawer.tsx
- https://mui.com/material-ui/react-app-bar/#responsive-app-bar-with-drawer

Focus after close: WAI-ARIA APG Dialog (Modal) pattern says focus moves into a dialog on
open, is contained while open, and "When a dialog closes, focus returns to the element that
invoked the dialog unless" the invoker no longer exists or the workflow makes another
element more logical (e.g. the task completed and the user should proceed to the next
step). For navigation, moving focus to the new page's `main` is a logical target; InQRess
already scrolls `main` to top and focuses it on pathname change.
- https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/

Implication: close the temporary drawer on item selection; the existing pathname focus
effect then lands focus on the new content instead of trapping it in the still-open drawer.

### 4. Contextual app bar titles

MUI App Bar docs: "The top App bar provides content and actions related to the current
screen. It's used for branding, screen titles, navigation, and actions."
- https://mui.com/material-ui/react-app-bar/

MUI Typography `noWrap`: if true, text does not wrap and is truncated with a text overflow
ellipsis; this requires a constrained width (block or inline-block element with width).
InQRess already uses `noWrap` with `flexGrow: 1` and `minWidth: 0`, which supplies that
constraint.
- https://mui.com/material-ui/api/typography/

MDN `<title>` guidance: avoid generic one-word titles; make titles unique per page; for
accessibility, "surface the primary purpose of the page first, followed by the name of the
website" so screen readers announce the unique page purpose before the site name. MDN also
notes dynamically updating `document.title` is not automatically announced; an ARIA live
region may be needed for significant state changes.
- https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/title

Recommendation: show a contextual title such as "InQRess – {event name}" or
"InQRess – Companion Device", but because truncation drops the tail, on narrow screens the
context (the distinguishing part) should not be what gets clipped. Putting the context first
("Event name – InQRess") matches MDN's accessible-title ordering and keeps the unique part
visible; if the brand-first format is required visually, consider shortening the app prefix
on narrow widths and keep `document.title` context-first. Do not duplicate the app name
when the screen title already contains it.

### 5. Offline-first UX with a cached app shell

web.dev offline UX guidelines recommend: inform users of state and available actions;
update UI to reflect contextual connectivity; make clear whether the connection problem is
on your end or theirs; don't block content; show sync/update state; use multiple design
devices (language, icon, color, imagery) rather than a single color or icon; prefer
action-based language over jargon like "offline".
- https://web.dev/articles/offline-ux-design-guidelines

web.dev PWA guidance: users expect the app to start reliably and the content they recently
used to be available; when a request is not possible, the app should tell them instead of
silently failing or crashing. Serving cached content is better than a blocking error; the
gold standard is letting users continue and syncing when back online.
- https://web.dev/learn/pwa/service-workers
- https://web.dev/learn/pwa/assets-and-data
- https://web.dev/learn/pwa/caching

web.dev caching strategies: stale-while-revalidate/cache-then-network for frequently
updating non-critical content, showing cached data first and updating when the network
returns; don't make content disappear while the user is reading it.
- https://web.dev/articles/offline-cookbook

TanStack Query fits reconciliation: with default `online` mode, queries pause while offline
and continue on reconnect, and `refetchOnReconnect` defaults true; `offlineFirst` is
explicitly documented as useful for service-worker-cached PWAs.
- https://tanstack.com/query/latest/docs/framework/react/guides/network-mode
- https://tanstack.com/query/latest/docs/framework/react/reference/useQuery

Recommendation: on a cached shell with an unreachable server, keep cached data visible with
a clear "showing saved data / reconnecting" indicator, retry on reconnect, and show a
blocking error screen only when there is no cached data to render (initial-load failure) or
when authentication genuinely requires action.

## Fit with InQRess

- `frontend/src/api/auth.ts` — `login()` treats every `!res.ok` as `Error("Invalid credentials")`
  and lets network `TypeError` escape untyped. Split: network failure, 401, 429, 5xx.
  `session()`/`logout()` already swallow network errors but return no reason; consider
  distinguishing "unreachable" from "logged out" for login shell behavior.
- `frontend/src/pages/login/Login.tsx` — `catch` maps anything not starting with
  "Too many login attempts" / "Session cookie was not stored" to "Invalid username or
  password". Branch on network vs 401 vs 429 vs 5xx; keep entered fields (NN/g preserve
  input) and offer Retry/network copy for unreachable server. The MUI `Alert` placement is
  already near the form (NN/g proximity).
- `frontend/src/api/client.ts` — `request()` throws `ApiError` for HTTP but lets network
  `TypeError` propagate untyped; `getErrorMessage()` falls back to raw `err.message`
  ("Failed to fetch") or "Something went wrong". Introduce/recognize a network-error class
  or classifier and map each class to human copy; keep server detail for 4xx where helpful.
  `postNoAuth` duplicates the HTTP handling and needs the same classification.
- `frontend/src/providers/QueryClientProvider.tsx` — retry predicate only skips 404; it
  retries all other errors including 4xx (except 404) and 429. Tighten to skip non-retryable
  4xx, handle 429/`Retry-After`, keep retries for network/5xx. Existing global snackbar
  suppression when `query.state.data !== undefined` is right for preserving last-good data;
  pair it with per-query `isLoadingError` centered error and `isRefetchError` banner.
- `frontend/src/components/EmptyState.tsx` — already matches the centered icon/message/
  actions layout; reuse or add a small error-with-retry wrapper instead of inventing a new
  visual language.
- `frontend/src/hooks/useRetryingFetch.ts` — silently retries network failures every 5 s and
  leaves `loading` true with no UI signal. Expose retrying/offline state so companion pages
  can show a status/error instead of an indefinite spinner; stop on 401; avoid silent
  infinite retry loops where no status is shown. (`online`/`offline` hints can label state,
  not gate requests.)
- `frontend/src/layouts/AppShell.tsx` — `DrawerContent` calls `navigate()` but never closes
  the temporary drawer. Pass an `onNavigate` callback or call `setMobileOpen(false)` on item
  selection. Existing `useLayoutEffect` on pathname already scrolls/focuses `main`, which is
  the right focus target after navigation. App bar title is hard-coded "InQRess"; derive
  contextual title from route/event/companion context. `noWrap` + `flexGrow` + `minWidth: 0`
  already provides ellipsis truncation at 375 px.
- `frontend/src/providers/SessionAuthProvider.tsx` — `login()` on the provider calls
  `apiLogin` then `checkSession()`; if the network fails after a successful login attempt,
  `checkSession()` returns null and the provider throws "Session cookie was not stored.
  Open this site over HTTPS.", misreporting a network failure. This needs the same
  network-vs-401 distinction as `auth.ts`/`Login.tsx`.

## Unverified

- Material Design 3 navigation-drawer and top-app-bar guideline pages were not readable
  through fetch (the site renders content with JavaScript and returned no article text);
  only MUI's docs and source demo were verified.
- No browser or screen-reader run was performed against InQRess; focus-after-close and
  ellipsis behavior at 375 px are based on docs/source, not measured.
- Whether any external/companion caller relies on the exact error message strings thrown by
  `login()` or `useRetryingFetch` was not exhaustively searched; only the in-repo callers
  above were checked.
- `Retry-After` parsing is a recommendation; the current backend/API responses were not
  inspected for whether they emit `Retry-After` on 429/503.
