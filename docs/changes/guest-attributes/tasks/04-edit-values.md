# 04 — Edit values

Needs: 03
Estimate: ~380 changed lines

## Scope

Staff read and edit attribute values on the guest record. A locked value cannot change. Walk-in guests fill only attributes marked Ask on walk-in. Unasked attributes stay for staff to fill on approve. Ask on walk-in starts off.

## Spec

| File | Change |
|---|---|
| `backend/src/alembic/versions/a5d8f3c1e6b2_add_attribute_ask_on_walk_in.py` | Adds `event_attribute.ask_on_walk_in`, non-null with false default. |
| `backend/src/schema/orm.py` | `EventAttribute.ask_on_walk_in`. |
| `backend/src/schema/rest.py` | `AttributeDefinition.ask_on_walk_in`. `AttributeValue.ask_on_walk_in`. `ParticipantPut.attributes` and `WalkInSignupRequest.attributes` are lists of id and value. `WalkInFormResponse.attributes` lists definition id and name. |
| `backend/src/service/attributes.py` | `_to_definition` and `values_for` carry `ask_on_walk_in`. `replace_attributes` saves it. |
| `backend/src/service/participants.py` | `update_participant` keeps the overwrite conflict unless identity is unchanged and every changed attribute is unlocked. Writes values with `write_mapped`. |
| `backend/src/service/walk_in.py` | `get_form` returns only asked definitions. `create_signup` writes only asked posted values with `write_mapped`. |
| `frontend/src/api/attributes.ts` | `AttributeDefinition.askOnWalkIn`. |
| `frontend/src/pages/eventDetail/useEventDetail.ts` | `ParticipantItem.attributes` carries the id, name, value, locked, and ask-on-walk-in flag. |
| `frontend/src/pages/guestAttributes/GuestAttributes.tsx` | Third toggle for Ask on walk-in, default off, no count cap. From `sm` up it is a table. On phones each row stacks with the name full width and toggles left, drag and menu right. |
| `frontend/src/pages/walkIn/WalkInForm.tsx` | Posts the asked attribute fields as `attributes`. |
| `frontend/src/pages/eventDetail/components/WalkInAdmitDialog.tsx` | Asked values show as text. Unasked attributes are optional fields saved by a PUT before admit. |
| `frontend/src/pages/eventDetail/components/EditParticipantDialog.tsx` | Attribute fields follow the current fields. When the source overwrites details, only unlocked attribute fields show under a caption naming the source; otherwise identity fields show too. The PUT sends unlocked attributes. |
| `frontend/src/pages/eventDetail/components/ParticipantDetailsDialog.tsx` | Lists attributes including blanks. Edit details is enabled when identity or any attribute is editable. |

## Verify

- From `backend/`: `uv run ruff check src/` and `uv run mypy src/`. From `frontend/`: `npm run lint` and `npx tsc -b`.
- Open a guest managed by an overwriting source. Only Table shows, under the source caption. Table saves. Name and Club fields are hidden.
- Open the settings page. At 375px each attribute stacks. At `sm` and up the one-line table is unchanged. Turn Ask on walk-in on for Club only. Open the walk-in form: Club appears, Table does not.
- Submit the walk-in form and open the approval dialog. Club is text, Table is a field. Approve stores Table and admits.
- Add a guest by hand. The attribute fields save with the guest.
