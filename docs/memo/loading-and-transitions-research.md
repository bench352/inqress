# Research: loading states, skeletons, and dialog transitions

Verdict-first notes for loading feedback, dialog exit animations, images, server-loaded
forms, and route pending/preload in InQRess. Every claim cites its primary source.

## Verdict / recommendations

1. **Keep the existing full-page `BootScreen` for initial auth/info boot and lazy-route
   chunks.** It is a whole-app wait. Do not replace it with a content skeleton.
2. **Use MUI `Skeleton` in the content region for per-page and per-dialog data loads**,
   matching the final layout's dimensions (variant `text` for lines, `rounded`/`rectangular`
   for fields and cards, `circular` for avatars; `wave` or default pulse). Keep the app bar
   and drawer (`AppShell`) mounted. Do not show a spinner overlay.
3. **Delay skeletons for fast loads.** NN/g: no skeleton or spinner for loads under 1 s; MUI
   Progress cites 0.1 s / 1.0 s limits. TanStack Router's defaults (`defaultPendingMs` 1000,
   `defaultPendingMinMs` 500) already encode delay + minimum display.
4. **Never early-return `null` from a dialog wrapper when `open` is false.** That unmounts
   `Dialog` before MUI's `closeAfterTransition` exit runs. Render `AppDialog` always, keep the
   last children/data while closing, and clear state in the transition's `onExited`
   (`slotProps.transition.onExited` in MUI v9).
5. **Reserve space for images with `width`/`height` attributes or CSS `aspect-ratio`**, and
   fade the image in on load. Do not rely on animating `aspect-ratio` or `height: auto` for
   reliability; `interpolate-size` is still limited availability.
6. **For server-loaded forms, render skeletons or disabled fields until `isPending` is false;
   never submit stale/empty values.** `isPending` = no data yet; `isFetching` = background
   refetch. Use `placeholderData` only where showing old data is safe, and disable edits while
   `isPlaceholderData`.
7. **Turn on route preloading in `router.tsx`** (`defaultPreload: "intent"` or per-link
   `"viewport"`/`"render"`). With a precaching service worker the chunk is local, so
   preloading mostly removes the pending screen for normal navigation.

## Q1. Skeleton screens vs progress bars/spinners

- **When each fits (NN/g).** Spinners suit a single module (card, widget) during a 2–10 s
  wait; skeleton screens suit full-page loads under 10 s; progress bars are recommended past
  10 s; for loads under 1 s no skeleton or spinner is needed because the flash makes users
  feel they cannot keep up. Avoid a "frame-display" skeleton (header/footer only, no content
  wireframe) — it reads as a spinner and looks broken.
  https://www.nngroup.com/articles/skeleton-screens/
- **Perceived speed / cognitive load.** MUI Skeleton: "It feels like things are happening
  immediately, then the information is incrementally displayed"; skeletons create
  anticipation and reduce cognitive load. https://mui.com/material-ui/react-skeleton/
- **Response-time thresholds.** 0.1 s = instant; 0.1–1.0 s needs no special feedback; past
  1.0 s show a loader. MUI's Progress "Delaying appearance" demo follows these limits.
  https://www.nngroup.com/articles/response-times-3-important-limits/
  https://mui.com/material-ui/react-progress/#delaying-appearance
- **MUI Skeleton shapes/animation.** Variants `text` (default, sizes by font-size),
  `circular`, `rectangular`, `rounded`. Default animation is pulse; `animation="wave"`
  switches to a wave; `animation={false}` disables it. It can infer width/height from
  children (`<Skeleton><Avatar /></Skeleton>`) or typography. No ARIA, not focusable.
  https://mui.com/material-ui/react-skeleton/
- **Animation caution.** NN/g notes animated skeletons can be distracting or create
  accessibility problems; web.dev says to respect `prefers-reduced-motion`.
  https://www.nngroup.com/articles/skeleton-screens/
  https://web.dev/articles/optimize-cls/
- **Layout-matching / no size change on swap.** Reserve the real content's dimensions in the
  skeleton so the replacement does not resize or move surrounding content; keep reserved
  space from collapsing when data is missing. Web.dev lists undimensioned images/dynamic
  content as the top CLS causes and recommends reserving space with `aspect-ratio` or
  `min-height`. https://web.dev/articles/optimize-cls/
- **Content-shell pattern.** Keep app chrome mounted and place skeletons only in the content
  region. NN/g's frame-display warning is about showing chrome with *no* content placeholders;
  MUI's guidance is to place the skeleton "directly in your components" at the content's
  shape. So: app bar + drawer live, content-shaped skeleton inside the page body.
  https://www.nngroup.com/articles/skeleton-screens/
  https://mui.com/material-ui/react-skeleton/

## Q2. MUI Dialog smooth transitions

- **Dialog uses Modal's transition contract.** A transition must accept `in`, call `onEnter`
  when entering, and call `onExited` when the exit completes; those callbacks let the modal
  unmount children only after the exit finishes. Dialog's default `closeAfterTransition: true`
  (verified in installed `@mui/material/Dialog/Dialog.js`:331) makes the Modal wait for the
  nested transition before closing.
  https://mui.com/material-ui/react-modal/#transitions
  https://mui.com/material-ui/api/modal/#modal-prop-closeAfterTransition
- **MUI transition slots (v9).** Components customize the transition with `slots.transition`
  and `slotProps.transition`; the transition must accept `in`, `onEnter`, and `onExited`.
  Dialog v9's API exposes `slots`, `slotProps`, and `transitionDuration`, not legacy
  `TransitionComponent`/`TransitionProps`.
  https://mui.com/material-ui/transitions/#transition-slots
  https://mui.com/material-ui/api/dialog/
- **Default transition and Fade/Slide.** Dialog renders with the default Fade unless a
  transition slot is swapped; MUI documents `Slide` via the transition slot.
  https://mui.com/material-ui/react-dialog/#transitions
  https://mui.com/material-ui/transitions/#fade
- **Why dialogs vanish abruptly.** MUI keeps transition content mounted by default even when
  `in={false}` (SSR/SEO default), and unmounts after `onExited`. Abrupt disappearance happens
  when app code unmounts the Dialog or its children before the exit can run: a wrapper that
  does `if (!open) return null`, or children conditionally rendered from data that is cleared
  on close. Fix by always rendering the Dialog with `open={open}`, retaining the last
  title/content while closing, and clearing state in `slotProps.transition.onExited`.
  https://mui.com/material-ui/transitions/#performance-seo
  https://mui.com/material-ui/transitions/#transition-slots
- **`keepMounted`.** Modal's `keepMounted` keeps children in the DOM for responsiveness/SEO;
  it does not retain data your own component discards. Use it sparingly (cost of mounting
  closed content), not as a substitute for retaining last data during exit.
  https://mui.com/material-ui/react-modal/#performance
  https://mui.com/material-ui/api/modal/#modal-prop-keepMounted
- **Reduced motion (v9).** Theme `motion.reducedMotion: 'system'` makes transitions appear in
  their final state but still runs lifecycle callbacks, so `onExited` cleanup still works.
  https://mui.com/material-ui/transitions/#reduced-motion

## Q3. Dialog content that loads asynchronously

- **Skeleton inside the dialog** matching the final content's shape, or **reserve a
  `min-height`** in `DialogContent` so the paper does not jump when data arrives. Web.dev:
  reserve space for late-loading content with `min-height`/`aspect-ratio`; do not collapse
  reserved space when content is absent.
  https://mui.com/material-ui/react-skeleton/
  https://web.dev/articles/optimize-cls/
- **Keep the dialog open and stable.** Show title + skeleton/content + disabled actions
  while loading rather than closing/reopening the dialog or clearing children. Dialog paper
  width is already bounded by `maxWidth`/`fullWidth`; the visible jump is vertical, so a
  reserved content min-height (and stable action row) prevents the action bar from moving.
  https://mui.com/material-ui/api/dialog/
  https://web.dev/articles/optimize-cls/

## Q4. Images, aspect-ratio boxes, and growing dialogs

- **Reserve image space.** Always set `width` and `height` attributes or use CSS
  `aspect-ratio`; browsers derive an `aspect-ratio` from the attributes before download, so
  `width: 100%; height: auto` reserves the right height. Images without dimensions are the
  top CLS cause. https://web.dev/articles/optimize-cls/
- **`aspect-ratio` semantics.** `aspect-ratio: auto 3 / 2` uses the given ratio until
  replaced content (`<img>`) loads, then the intrinsic ratio; a plain ratio is used for
  non-replaced boxes. https://developer.mozilla.org/en-US/docs/Web/CSS/aspect-ratio
- **Animating `aspect-ratio` / height.** MDN lists `aspect-ratio` animation type as "by
  computed value type", but animating layout properties re-lays out the page; web.dev
  recommends `transform` for animations and warns layout-triggering properties are a shift
  source. Animating `height` between a length and intrinsic `auto` requires
  `interpolate-size: allow-keywords`, which is experimental / limited availability.
  https://developer.mozilla.org/en-US/docs/Web/CSS/aspect-ratio
  https://web.dev/articles/optimize-cls/
  https://developer.mozilla.org/en-US/docs/Web/CSS/interpolate-size
- **Practical pattern for a preview dialog.** Reserve a box whose ratio matches the image
  (known from metadata or a sane default), fade the `<img>` in with opacity once `onLoad`
  fires, and avoid a tiny spinner box growing into a large image. If a smooth size change is
  required, transition concrete `max-width`/`max-height`/`width`/`height` values, not `auto`,
  and respect `prefers-reduced-motion`.
  https://web.dev/articles/optimize-cls/
  https://developer.mozilla.org/en-US/docs/Web/CSS/aspect-ratio

## Q5. Forms/settings whose values load from the server

- **React Query states.** `isPending` / `status === 'pending'` means the query has no data
  yet; `isFetching` means the query function is running, including background refetches.
  Use `isPending` for the initial skeleton, not `isFetching`.
  https://tanstack.com/query/latest/docs/framework/react/guides/queries
  https://tanstack.com/query/latest/docs/framework/react/guides/background-fetching-indicators
- **`placeholderData`.** A query with `placeholderData` is not `pending` (it is `success`
  with `isPlaceholderData: true`); `placeholderData: (prev) => prev` keeps the previous
  query's data while a new key loads.
  https://tanstack.com/query/latest/docs/framework/react/guides/placeholder-query-data
- **Preventing stale/empty edits.** Render skeleton fields or disabled inputs until data
  exists; do not let a user edit or submit form state seeded from empty/stale data. If
  using `placeholderData`, treat `isPlaceholderData` as "not editable yet" (disable or show
  a subtle refresh indicator). Skeleton field placeholders should match the final
  `TextField` height so fields do not move on swap.
  https://tanstack.com/query/latest/docs/framework/react/guides/placeholder-query-data
  https://mui.com/material-ui/react-skeleton/
  https://web.dev/articles/optimize-cls/

## Q6. TanStack Router pending components and preloading

- **Pending defaults.** By default the pending component appears only for loaders taking
  longer than 1 s (`defaultPendingMs` / `routeOptions.pendingMs`, default 1000 ms); once
  shown it stays at least 500 ms (`defaultPendingMinMs` / `routeOptions.pendingMinMs`,
  default 500 ms) to prevent a flash.
  https://tanstack.com/router/latest/docs/framework/react/guide/data-loading#showing-a-pending-component
  https://tanstack.com/router/latest/docs/framework/react/guide/data-loading#avoiding-pending-component-flash
- **Preload strategies.** `intent` preloads on hover and touch start (50 ms default delay;
  touch fires immediately); `viewport` uses IntersectionObserver when the link enters the
  viewport; `render` preloads as soon as the link renders. Set router-wide
  `defaultPreload: 'intent'` or per-link `preload`.
  https://tanstack.com/router/latest/docs/framework/react/guide/preloading
- **Preload cache.** Preloaded loader results stay fresh 30 s (`defaultPreloadStaleTime`)
  and retained 5 min (`defaultPreloadGcTime`); `router.loadRouteChunk`/`preloadRoute` can
  preload JS chunks manually. With TanStack Query as the data cache, docs recommend
  `defaultPreloadStaleTime: 0` when using the router's loaders.
  https://tanstack.com/router/latest/docs/framework/react/guide/preloading
  https://tanstack.com/router/latest/docs/framework/react/guide/data-loading
- **Service-worker interaction.** Preload warms the lazy route chunk; if the SW precache
  already holds it, the chunk request resolves locally and the pending screen is skipped or
  minimal. On touch devices `intent` only fires at touch start, so `viewport` or `render`
  gives more lead time for links visible on screen.
  https://tanstack.com/router/latest/docs/framework/react/guide/preloading

## Fit with InQRess

- **`frontend/src/components/AppDialog.tsx`** — keep `open` as the only gate; add an
  `onExited` hook via `slotProps={{ transition: { onExited } }}` so callers can clear
  temporary state after the exit finishes. Never mount it conditionally.
- **Dialogs that `if (!open) return null`** — `ConflictDialog.tsx`,
  `PairCompanionDialog.tsx`, `ConflictPickerDialog.tsx` currently bypass the exit
  transition; return the `AppDialog` with `open` so `closeAfterTransition` can fade out.
- **Dialog content that renders only when data exists** — `ShareTicketDialog`,
  `EmailTicketDialog`, `ParticipantDetailsDialog`, etc.: keep the last rendered content
  (or a skeleton with reserved `min-height`) while closing/loading instead of `data && ...`.
- **`frontend/src/components/ImagePreviewDialog.tsx`** — replace the `p: 4`
  `CircularProgress` box with a reserved aspect-ratio/size placeholder, keep image
  dimensions stable (`width`/`height` or `sx={{ aspectRatio }}`), and fade the `<img>` in on
  load rather than snapping the paper size. Same for kiosk logo customization images.
- **`frontend/src/pages/walkInSettings/WalkInSettings.tsx`,
  `frontend/src/pages/guestAttributes/GuestAttributes.tsx`,
  `frontend/src/pages/eventDetail/EventSettings.tsx`** — these currently early-return
  `<LinearProgress />` for the whole page. Keep `AppShell`/`PageHeader` and render
  content-matching skeletons in the content region; for `Settings.tsx` and form sections
  whose queries can refetch, render field skeletons on `isPending` and disable fields/submit
  while data is missing or `isPlaceholderData`.
- **`frontend/src/router.tsx`** — keep `defaultPendingComponent: RoutePending` +
  `bootHold` for route chunks and initial auth. Add `defaultPreload: "intent"` (or
  `preload="viewport"` on key links) so cached chunks load before tap; keep default
  `pendingMs` 1000 / `pendingMinMs` 500 defaults to avoid boot-screen flashes. Page
  data loading should use content skeletons, not the full-page boot screen.

## Unverified

- Any skeleton-delay threshold shorter than NN/g's 1 s (e.g. 150–300 ms) is not stated in
  the cited primary sources; only 1 s (NN/g), 0.1/1.0 s (NN/g/MUI), and TanStack's
  1000/500 ms defaults are source-backed.
- MUI's Skeleton page does not document whether its pulse/wave animation respects
  `prefers-reduced-motion`; verify the installed component/theme behavior before relying on
  it.
- Exact per-dialog cause of abrupt close (conditional `if (!open) return null` vs data
  clearing vs parent unmount) was inferred from code search, not reproduced in a browser.
- Whether `defaultPreload: "render"` would over-fetch in large event/participant lists in
  InQRess is untested.
- Browser support for interpolating `aspect-ratio`/`height: auto` in the target kiosk and
  phone browsers was not tested; `interpolate-size` is experimental per MDN.
- Actual dimensions/aspect ratios of QR previews, kiosk logo uploads, and ticket images were
  not inspected.
