# 01 — Schema and values

Estimate: ~180 changed lines

## Scope

An event stores named attributes, and each guest stores a value for each one.

## Spec

| File | Change |
|---|---|
| `backend/src/alembic/versions/<new>_add_guest_attributes.py` | Revision whose `down_revision` is `31fd974c2666`. Adds the three tables below. |
| `backend/src/schema/orm.py` | `EventAttribute` with `name`, `position`, `show_on_ticket`, and `show_at_checkin`. `ParticipantAttribute` with `value`. `DataSourceAttribute` with `column_name`. Deletes cascade. |
| `backend/src/schema/rest.py` | `AttributeDefinition`, `AttributeValue`, and `AttributesPut`. `ParticipantResponse.attributes` lists id, name, value, and `locked`, in position order. `CheckinConflictDetail` sends the `ConflictParticipant` fields only (id, title, name, email, country code, phone, checked-in time); no attributes. |
| `backend/src/service/attributes.py` | `list_attributes`, `replace_attributes`, and `values_for`. No cap on how many definitions an event has. Caps are 4 ticket marks and 4 check-in marks. Name max 40. Value max 200. A blank or duplicate name is rejected. |
| `backend/src/api/events.py` | `GET` and `PUT /events/{event_id}/attributes`. |
| `backend/src/service/participants.py` | `_to_response` fills `attributes`. `locked` is true when the managing source maps that attribute, overwrites details, and the guest is not detached. Bulk create builds created responses through `_to_response`. |

## Verify

- From `backend/`: `uv run ruff check src/` and `uv run mypy src/`.
- Migrate a database that already has events. The event list still loads.
- `PUT` a fifth ticket mark or a fifth check-in mark. The API rejects it. A longer list with those marks off is accepted.

PR: #121
