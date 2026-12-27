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
