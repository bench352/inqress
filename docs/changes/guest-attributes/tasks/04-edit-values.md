# 04 — Edit values

Needs: 03
Estimate: ~240 changed lines

## Scope

Staff read and edit attribute values on the guest record. A locked value cannot change. Walk-in guests fill attributes on the public signup form.

## Spec

| File | Change |
|---|---|
| `backend/src/schema/rest.py` | `ParticipantPut.attributes` and `WalkInSignupRequest.attributes` are lists of id and value. `WalkInFormResponse.attributes` lists definition id and name for the public form. |
| `backend/src/service/participants.py` | `update_participant` keeps the conflict for a guest managed by an overwriting source. For that guest, a PUT is allowed only when name, title, email, and raw phone are unchanged and every changed attribute is unlocked. Writes values with `write_mapped`. |
| `backend/src/service/walk_in.py` | `get_form` returns definition id and name in position order. `create_signup` writes the posted values with `write_mapped`. |
| `frontend/src/pages/eventDetail/useEventDetail.ts` | `ParticipantItem.attributes` carries the id, name, value, and locked flag. |
| `frontend/src/pages/eventDetail/components/EditParticipantDialog.tsx` | Attribute fields follow the current fields. A locked field is disabled and names the source. An unmapped field stays editable. Locked identity fields stay disabled. The PUT sends `attributes`. |
| `frontend/src/pages/eventDetail/components/ParticipantDetailsDialog.tsx` | The record lists each attribute and its value. An empty value is shown as blank here, not hidden. Edit details is enabled when identity is editable or any attribute is unlocked. |
| `frontend/src/pages/walkIn/WalkInForm.tsx` | Attribute fields follow the email field. The signup posts `attributes`. |

## Verify

- From `backend/`: `uv run ruff check src/` and `uv run mypy src/`. From `frontend/`: `npm run lint` and `npx tsc -b`.
- Open a guest managed by an overwriting source. Club is disabled. Table saves. The name stays locked.
- Open the walk-in form. Fill an attribute and submit. The guest stores the value.
- Add a guest by hand. The attribute fields save with the guest.
