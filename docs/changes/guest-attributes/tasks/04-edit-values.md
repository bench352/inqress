# 04 — Edit values

Needs: 03
Estimate: ~200 changed lines

## Scope

Staff read and edit attribute values on the guest record. A locked value cannot change.

## Spec

| File | Change |
|---|---|
| `backend/src/schema/rest.py` | `ParticipantPut.attributes` is a list of id and value. `ParticipantCreate.attributes` is the same list. |
| `backend/src/service/participants.py` | `update_participant` keeps the conflict for a guest managed by an overwriting source. For that guest, a PUT is allowed only when name, title, email, and raw phone are unchanged and every changed attribute is unlocked. |
| `frontend/src/pages/eventDetail/components/EditParticipantDialog.tsx` | Attribute fields follow the current fields. A locked field is disabled and names the source. An unmapped field stays editable. |
| `frontend/src/pages/addParticipantsManually/AddParticipantsManually.tsx` | Every attribute is an empty field. A new guest has no source, so none are locked. The post sends `attributes`. |
| `frontend/src/pages/eventDetail/components/ParticipantDetailsDialog.tsx` | The record lists each attribute and its value. An empty value is shown as blank here, not hidden. Edit details is enabled when any attribute is unlocked. The name stays locked inside the dialog. |
| `frontend/src/pages/eventDetail/components/WalkInAdmitDialog.tsx` | The same editable fields. The public signup form is unchanged. |

## Verify

- From `backend/`: `uv run ruff check src/` and `uv run mypy src/`. From `frontend/`: `npm run lint` and `npx tsc -b`.
- Open a guest managed by an overwriting source. Club is disabled. Table saves. The name stays locked.
- Add a guest by hand. The attribute fields save with the guest.
