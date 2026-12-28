# 44 — api-layer

Needs: 26,40
Estimate: ~220 changed lines

## Scope
Add typed API modules and shared query keys over the existing HTTP client, and migrate callers.

## Spec

| File | Change |
|---|---|
| frontend/src/api/client.ts | New. Move `api.ts` (`ApiError`, `apiUrl`, `sessionStatus`, `request`, `createApi`, `useApi`, `useCompanionApi`) here. |
| frontend/src/api/index.ts | New. Re-export the client so existing `@/api` imports keep working; delete `frontend/src/api.ts`. |
| frontend/src/api/auth.ts | New. Typed `session`, `login`, `logout`; refactor `SessionAuthProvider.tsx:15-88` and `useClearAdminSession.ts:15-22` onto it. |
| frontend/src/api/events.ts | New. Event CRUD/mode/companion-token endpoints plus shared query keys (`events`, `participants`, `dataSources`). |
| frontend/src/api/participants.ts | New. Participant endpoints: details, import, ticket delivery/zip, share/email. |
| frontend/src/api/dataSources.ts | New. Data source CRUD, preview, sync endpoints. |
| frontend/src/api/companion.ts | New. Companion display, accent, images, country codes, check-in, walk-in and pairing endpoints. |
| frontend/src/pages/eventDetail/components/ParticipantDetailsDialog.tsx<br>frontend/src/pages/customizeKiosk/CustomizeKiosk.tsx<br>frontend/src/pages/walkInSettings/WalkInSettings.tsx<br>frontend/src/pages/dataSources/DataSources.tsx | Migrate to the typed endpoints and shared query keys; use `getErrorMessage` (task 26) instead of inline error extraction. Preserve request/response shapes; if remaining caller migration exceeds 400 non-move lines, split and note in PR. |

## Verify
- `cd frontend && npm run format:check`
- `cd frontend && npm run lint`
- `cd frontend && npx tsc -b`
- Log in and out → session state and redirects unchanged.
- Open CustomizeKiosk, WalkInSettings and DataSources → each loads and saves as before; participant details dialog mutations refresh the list.

## Verified

- `cd frontend && npm run format:check`, `npm run lint`, `npx tsc -b` pass; container rebuilt healthy.
- Browser: login form → /admin with session 200 and username; Logout → /login?redirect=%2Fadmin with session 401.
- CustomizeKiosk loaded (no error) and Save showed "Kiosk settings saved." with PUT accentColor 204 and PUT kiosk/message 200, then refetched both queries.
- WalkInSettings loaded (no error) and Save showed "Walk-in settings saved." with PUT walkIn 204 and refetch.
- DataSources listed a seeded source; switching Automatic sync sent PUT activated 200, Sync now sent POST sync 202, and Delete confirmed removed the source with "Data source deleted.".
- Participant details dialog: Mark delivered sent POST ticket/delivery 204, refetched participants, updated the dialog to Delivered/Mark not delivered with the success snackbar; Mark not delivered sent DELETE and restored isTicketDelivered false.

## Ruling

- The four listed pages, SessionAuthProvider and useClearAdminSession migrate to the typed modules; all other callers keep the shared `useApi` client via the `@/api` re-export, since their migration exceeds the non-move line budget. Typed modules expose the endpoints the migrated flows use plus the core CRUD/preview/sync/token endpoints.
- Existing `@/api.ts` import specifiers were rewritten to `@/api` because `api.ts` was replaced by the `api/` package.

PR: #120
