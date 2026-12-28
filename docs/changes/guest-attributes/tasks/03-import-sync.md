# 03 — Import and sync

Needs: 01
Estimate: ~220 changed lines

## Scope

A column can fill an attribute. Sync writes only mapped attributes, and only for a guest that source manages.

## Spec

| File | Change |
|---|---|
| `frontend/src/components/participantFields.ts` | Mapping targets include the event attribute names beside Title, Name, Phone, and Email. |
| `frontend/src/pages/addParticipantsSpreadsheet/AddParticipantsBySpreadsheet.tsx` | The column step offers those names. The import request sends `attributeColumns`. |
| `frontend/src/pages/dataSources/DataSourceEditor.tsx` | The same targets. The saved source keeps `attributeColumns`. |
| `backend/src/schema/rest.py` | `RowMapping.attribute_columns`. `DataSourceBase.attribute_columns`. `ParticipantCreate.attributes` is a list of id and value. |
| `backend/src/service/data_source/crud.py` | Writes and reads `DataSourceAttribute` rows. Passes no `attribute_columns` to the `DataSource` constructor. |
| `backend/src/service/spreadsheet.py` | `map_rows` copies mapped attribute values onto each created row's `attributes`. |
| `backend/src/service/data_source/planning.py` | A sync row sets `ParticipantCreate.attributes` only for mapped columns. An unmapped attribute is absent, so a typed value remains. |
| `backend/src/service/participants.py` | `apply_participant_rows` writes `ParticipantCreate.attributes`. A file import writes mapped values and does not become the manager. A managing source replaces a mapped value on sync when it overwrites details. A later new mapping replaces a typed value on the next sync. Detach unlocks mapped attributes with the name. |

## Verify

- From `backend/`: `uv run ruff check src/` and `uv run mypy src/`. From `frontend/`: `npm run lint` and `npx tsc -b`.
- Map Club on a source that overwrites details. Leave Table unmapped. Sync. Club matches the sheet. A typed Table remains.
- Import a file with Area mapped. The new guests have Area, and the file does not lock them.
