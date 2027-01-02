# Research: post-login redirect and auth-transition flash

Verdict-first notes on how InQRess should navigate after admin login, from primary sources (TanStack
Router, React, MDN, OWASP, web.dev) and the current tree (`Login.tsx`, `SessionAuthProvider.tsx`,
`router.tsx`, `main.tsx`).

## Verdict

**Keep the redirect client-side, replace the history entry, and keep the submit button pending until
the target route commits.** InQRess already has the router mounted, every route chunk precached, and
`AppShell` (with its own `QueryClient`) mounted only when its route is matched, so a full document
reload buys nothing except a white-screen boot cycle and a fresh `session()` round-trip. The flash is
not caused by the navigation API, it is caused by `Login.tsx` rendering the `isAuthenticated` branch
as soon as `SessionAuthProvider.login()` commits `isAuthenticated = true`, while `window.location.assign`
is still starting a full document unload and `finally` clears `loading`.

Concretely:

1. In `Login.tsx` `handleSubmit`, on success call `router.history.replace(safeRedirect)` (the form
   TanStack's own auth guide recommends for restoring a full redirect URL), not `window.location.assign`.
2. Do not clear `loading` on the success path (`finally` only for the error path, or a separate
   `redirecting` ref/state), so the spinner stays up while the target route/chunk resolves.
3. Suppress the `isAuthenticated` ("Signed in as administrator") card while a login submit is in
   flight or while a redirect is pending; a logged-in user arriving at `/login` can still see the
   existing continue/logout card (TanStack's documented "non-redirected authentication" pattern).
4. Keep `isSafeRedirectPath` exactly as is; OWASP treats validation as the security control, not the
   navigation mechanism. Session fixation (new session ID on login) stays a server concern and is not
   solved by reloading the document.

## 1. Client-side navigation vs full document reload

- **Client-side navigation is the documented SPA default.** TanStack Router's navigation APIs are
  built for in-app transitions; `reloadDocument: true` exists only as an opt-in when you explicitly
  want a full page load instead of SPA navigation
  (<https://tanstack.com/router/latest/docs/framework/react/guide/navigation>).
- **MDN's History API guide** frames `pushState`/`replaceState` as the mechanism SPAs use precisely
  to avoid loading a whole page and to preserve in-memory application state across navigations
  (<https://developer.mozilla.org/en-US/docs/Web/API/History_API/Working_with_the_History_API>).
- **Service worker interaction.** The SW `fetch` event fires for page navigations as well as
  subresource requests, so a full reload (`location.assign`) goes through the SW and re-fetches
  `index.html` (or its cached copy), then re-executes the boot path
  (<https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerGlobalScope/fetch_event>). A
  client-side route change does not issue a navigation request at all; it loads lazy route chunks as
  JS modules (which are still SW-cached). For a PWA with all chunks precached, both paths are offline
  capable, but the hard reload additionally re-runs `SessionAuthProvider`'s `checkSession()` and the
  `BootHost` hold, which is pure added latency after login.
- **State/cache freshness.** Because `AppShell` lives under `app-shell` (`router.tsx:82-87`) and owns
  its providers, a client navigation from `Login` (under `full-page`) still mounts a fresh shell and
  fresh `QueryClient`. There is no stale admin cache to flush, so the usual reason for a hard reload
  (discard stale app state) does not apply. A hard reload is warranted for: chunk-load failures
  (`vite:preloadError` already reloads once in `main.tsx:32-37`), switching identity in a way that
  must clear all in-memory state, or when the SW must be given a chance to serve a new document.
- **Security.** Choosing `location.assign` over router navigation has no effect on session fixation:
  the fix is server-side session-ID rotation after authentication
  (<https://owasp.org/www-community/attacks/Session_fixation>,
  <https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html#session-id-life-cycle>).
  Open-redirect safety comes from validating the destination; OWASP recommends parsing the URL and
  comparing scheme/host/origin against an allowlist (or, best, mapping an opaque ID server-side)
  rather than trusting raw input or prefix/suffix checks
  (<https://cheatsheetseries.owasp.org/cheatsheets/Unvalidated_Redirects_and_Forwards_Cheat_Sheet.html>).
  `isSafeRedirectPath` (`frontend/src/providers/redirectToLogin.ts:1-20`) already parses via `new URL`
  and checks origin; that stays regardless of which navigation API is used.

## 2. Avoiding the intermediate-state flash

- **Why the flash happens.** React batches state updates queued inside an event handler until the
  handler returns, but updates after an `await` are a new task/microtask and are not batched with
  whatever comes later; React commits `isAuthenticated = true` when `checkSession()` resolves, before
  `handleSubmit` calls `window.location.assign` (<https://react.dev/learn/queueing-a-series-of-state-updates>).
  Since `assign` is asynchronous and starts a full document swap, the current document paints the
  `isAuthenticated` branch first (`Login.tsx:107-140`).
- **Keep the pending state until navigation commits.** The React-recommended pattern for an async
  action that drives UI is to keep `isPending` true until the action completes and the result is
  shown (`useTransition` / Actions:
  <https://react.dev/reference/react/useTransition>). For a router, React explicitly recommends
  marking navigations as transitions so the router can keep the old UI visible and avoid jarring
  loading states, and notes Suspense-enabled routers do this themselves
  (<https://react.dev/reference/react/useTransition#building-a-suspense-enabled-router>). TanStack
  Router already implements pending behavior: `defaultPendingMs: 1000`, `defaultPendingMinMs: 500`,
  and a `pendingComponent` per layout (`router.tsx:74-87, 270-276`). Under 1 s the old route stays
  mounted; above it the pending component replaces it without unmounting the previous view first.
- **What not to do.** Do not wrap the `login()` network call in `startTransition`: transition state
  updates after `await` need an extra `startTransition`, and the network call itself is not a
  transition candidate (<https://react.dev/reference/react/useTransition#react-doesnt-treat-my-state-update-after-await-as-a-transition>).
  The simpler and correct fix is to keep `loading === true` on success and render the form's loading
  button (or a redirecting state) rather than the authenticated branch until navigation completes.
- **Post-mutation navigation.** TanStack's `useNavigate` docs show the canonical "navigate after a
  successful async action" flow: `await` the mutation, then call `navigate(...)`; `<Navigate>` is for
  redirects on mount, not for submit handlers
  (<https://tanstack.com/router/latest/docs/framework/react/guide/navigation>).

## 3. Authenticated users visiting `/login`; Back behavior

- **Official auth pattern.** TanStack Router's guide uses `beforeLoad` on protected routes and throws
  `redirect({ to: '/login', search: { redirect: location.href } })` when unauthenticated, and notes
  `redirect()` accepts `navigate` options such as `replace: true`
  (<https://tanstack.com/router/latest/docs/framework/react/guide/authenticated-routes>). For a user
  who *is* authenticated, the same guide documents the "non-redirected authentication" pattern:
  render a login form / status view in place when auth state is missing instead of force-redirecting.
  InQRess's "Signed in as administrator" card with "Login as admin" / "Logout" is that pattern and is
  conventional; an "already signed in" screen is not wrong. If you prefer auto-continue, the place
  for an inverse guard is the login route's `beforeLoad`/component with `redirect`/`<Navigate>` and
  `replace: true`, not `window.location`.
- **Optimistic-offline caution.** `SessionAuthProvider` trusts `localStorage["admin.sessionStamp"]`
  on `NetworkError` (`SessionAuthProvider.tsx:21-28`), so `isAuthenticated` can be true with no
  reachable server. Auto-redirecting `/login` → `/admin` in that state is acceptable for a PWA whose
  shell is cached (the cached shell renders and the first API call surfaces 401/network error as
  documented at `SessionAuthProvider.tsx:22-23`), but it removes the user's explicit "continue vs
  logout" choice when a stale stamp exists. Keeping the card as the landing state is the lower-risk
  choice; if auto-redirecting, use client navigation so the cached shell appears instantly.
- **Back button.** `location.assign` and `router.history.push` add a history entry, so Back returns
  to the login form (and under the optimistic stamp, would immediately show the signed-in card). Use
  `replace` semantics: `router.history.replace(target)` or `navigate({ ..., replace: true })`;
  MDN documents that `Location.replace` omits the current page from session history
  (<https://developer.mozilla.org/en-US/docs/Web/API/Location/replace>), and History API
  `replaceState` updates the current entry
  (<https://developer.mozilla.org/en-US/docs/Web/API/History_API/Working_with_the_History_API>).
  TanStack's auth guide also recommends `replace: true` where the auth redirect should not leave a
  history entry.

## 4. TanStack Router specifics for a validated dynamic redirect string

- **`navigate({ to })` is typed against the generated route tree**, while a runtime string from
  `?redirect=` is not statically known. The guide recommends `router.history.push(search.redirect)`
  for restoring a full URL captured in the redirect param, because the redirect param already
  contains the complete path + search and bypasses route-path interpolation rules
  (<https://tanstack.com/router/latest/docs/framework/react/guide/authenticated-routes>). The same
  applies to `router.history.replace(safeRedirect)`; InQRess already uses `router.history.push(to)`
  for SW messages (`main.tsx:139-145`) and `main.tsx` imports the singleton `router`, so this needs no
  new plumbing.
- **When you know the target route**, `useNavigate()`/`navigate()` with `to` + `params` + `search`
  is preferred; do not interpolate params/search into `to`
  (<https://tanstack.com/router/latest/docs/framework/react/guide/navigation>). `ToOptions` notes that
  without `from`, only absolute paths autocomplete.
- **`<Navigate>`** renders nothing and navigates immediately on mount; it is for client-only redirects
  when a component mounts, not for side-effect submits
  (<https://tanstack.com/router/latest/docs/framework/react/guide/navigation>).
- **Search preservation.** `redirectToLogin` already stores `pathname + search` in `?redirect=`
  (`redirectToLogin.ts:22-33`); `isSafeRedirectPath` preserves it through origin validation, so
  `safeRedirect` is a complete relative URL including query (e.g. `/admin/events/123?syncErrors=...`).
  `router.history.replace(safeRedirect)` preserves that query as-is. If using typed `navigate`, parse
  it and pass `search` separately instead of appending to `to`.

## 5. Perceived performance on login → app transitions

- **Targets.** web.dev states discrete UI changes should feel instant: ~100 ms is often cited, and
  INP's "good" threshold is ≤200 ms
  (<https://web.dev/articles/rendering-performance>). Perceived load speed depends on rendering
  meaningful content progressively rather than waiting for everything
  (<https://web.dev/articles/user-centric-performance-metrics>). With precached chunks a client
  navigation to `/admin` + lazy `AppShell` normally resolves inside one or two frames; a full reload
  must parse `index.html`, re-run boot, `SessionAuthProvider.checkSession()` (network or offline
  fallback), and `BootHost` — visibly more than 200 ms and a boot-screen flash.
- **So:** keep the login button/redirecting state painted during the transition; let TanStack's
  `pendingComponent` handle unusually slow chunk loads; avoid an intermediate "Signed in" screen.
  No skeleton is needed for the app shell because the shell chunk is precached and the route resolves
  almost immediately; a dedicated boot/loading screen is only appropriate if a hard reload is ever
  forced.

## Fit with InQRess

- `frontend/src/pages/login/Login.tsx`
  - `handleSubmit` (`36-56`): replace `window.location.assign(safeRedirect)` with
    `router.history.replace(safeRedirect)` (import the router singleton, or `useNavigate` if you
    prefer); keep `setLoading(false)` only in the error path (remove `finally` reset on success).
  - `isAuthenticated` branch (`107-140`): render this only when not submitting/redirecting (e.g.
    `isAuthenticated && !loading`, or a small `redirecting` flag) so the "Signed in as administrator"
    card cannot flash between `login()` resolving and the route committing. Keep the card for a user
    who opens `/login` while already signed in (including the optimistic offline stamp), including
    its "Login as admin" button (`120`) which should also become `router.history.replace("/admin")`
    for consistency, and the Logout action (`129-136`).
  - `companionSection` (`59-72`): leave as `window.location.href` — companion routes live outside the
    admin shell and this is an intentional full-page switch; no change required.
- `frontend/src/providers/SessionAuthProvider.tsx`
  - `login()` sets `isAuthenticated = true` through `checkSession()` before navigation (`34-46`,
    `15-32`). No provider change is needed if `Login` suppresses the authenticated branch while
    pending; do not remove the optimistic stamp call. If you want a generic fix, expose a
    `pending`/`authenticating` flag from the provider, but that is more surface than the one-page fix.
- `frontend/src/router.tsx`
  - `loginRoute` (`/`, `89-93`) and `loginAliasRoute` (`/login`, `95-99`) are under `fullPageLayout`;
    `appShellLayout` (`82-87`) owns the shell and providers, so client navigation still mounts a
    fresh shell/QueryClient. `defaultPendingMs`/`defaultPendingMinMs` (`273-274`) already cover slow
    chunk loads.
  - Optional: route-level inverse auth guard (`beforeLoad` throwing `redirect({ to: "/admin",
    replace: true })` when authenticated) would follow TanStack's official pattern, but it does not
    cover the post-submit flash (that is a component render issue) and conflicts with the deliberate
    "already signed in" card / offline stamp UX; leave it out unless you decide to drop the card.
- `frontend/src/main.tsx`
  - `handleWorkerMessage` (`139-145`) already demonstrates the singleton `router.history.push` usage
    to mirror; `vite:preloadError` reload (`32-37`) remains the sanctioned hard-reload path.

## Unverified

- Exact timing of `SessionAuthProvider.login()` commit vs `window.location.assign` paint on real
  browsers was reasoned from React batching semantics and docs, not measured in the running dev app.
- TanStack Router's `router.history.replace(string)` behavior with query strings and hash was taken
  from the auth guide's `history.push` recommendation and History API semantics; not executed
  against this repo's installed version (1.170).
- Whether `AppShell` prefetches or lazily resolves its chunk quickly enough to stay under
  `defaultPendingMs` (1000 ms) on low-end devices was not profiled.
- No direct check of MUI `Button` `loading` prop behavior in a client-navigation transition; it is
  already wired (`Login.tsx:188`) and only needs `loading` kept true.
- Service worker caching rules for `index.html` vs lazy chunks were not read from this repo's
  Workbox config; conclusions rely on the stated "all chunks precached" context and MDN fetch-event
  semantics.
