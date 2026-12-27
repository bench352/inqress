# 29 — masking

Estimate: ~10 changed lines

## Scope
`maskEmail` always masks short local parts instead of returning the full address.

## Spec

| File | Change |
|---|---|
| `frontend/src/utils/masking.ts` | `maskEmail` (`:1-5`): no `@` (or empty local part) returns `"***"`; otherwise first character + `"***"` + domain (from `@`). Applies to kiosk `ConflictPickerDialog` and participant cards. |

## Verify
- `cd frontend && npm run format:check`
- `cd frontend && npm run lint`
- `cd frontend && npx tsc -b`
- `a@x.io` renders as `a***@x.io` in the kiosk conflict picker.
- A value without `@` renders as `***`.
