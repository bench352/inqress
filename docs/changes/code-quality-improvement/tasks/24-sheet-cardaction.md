# 24 — sheet-cardaction

Estimate: ~30 changed lines

## Scope
Sheet pickers are keyboard-selectable instead of click-and-hover-only Papers.

## Spec

| File | Change |
|---|---|
| `frontend/src/pages/addParticipantsSpreadsheet/AddParticipantsBySpreadsheet.tsx` | Sheet `Paper` (`:240-251`): remove `onClick` and hover-only `sx`; wrap the content in `CardActionArea` (native MUI focus, Enter/Space, role and press feedback) inside the outlined `Paper`. |
| `frontend/src/pages/dataSources/DataSourceEditor.tsx` | Same `CardActionArea` swap for the sheet `Paper` (`:429-444`), keeping the existing selection handler. |

## Verify
- `cd frontend && npm run format:check`
- `cd frontend && npm run lint`
- `cd frontend && npx tsc -b`
- Tab to a sheet and press Enter/Space → the sheet is selected.
- Tap/click still selects the sheet.

## Verified

- Frontend `npm run format` / `format:check` / `lint` / `npx tsc -b` pass; container rebuilt healthy.
- Browser: both sheet pickers render native `CardActionArea` buttons. In Add participants by spreadsheet, focusing the First Sheet card + Enter, the Second Sheet card + Space, and clicking a card all select the sheet. In the data source editor sheet step, focusing the Alpha Sheet card + Enter selects it.

PR: #100
