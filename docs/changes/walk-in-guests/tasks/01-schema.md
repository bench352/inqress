# 01 — Schema

Estimate: ~120 changed lines

## Scope

Store the walk-in switch, the waiting image, and the claim code.

## Spec

| File | Change |
|---|---|
| `backend/src/alembic/versions/<new>_add_walk_in.py` | Revision whose `down_revision` is `c7d1f2a4b6e8`. Adds the columns below. |
| `backend/src/schema/orm.py` | `Event.walk_in_enabled` defaults false. `Event.waiting_image` and `waiting_image_type` follow the booth image columns. `Participant.walk_in_code` is nullable, and a value marks the guest as a walk-in. `Participant.walk_in_waiting` defaults false, and is true only while a kiosk shows the wait. |
| `backend/src/schema/enum.py` | `CheckinMethod.WALK_IN`. |

## Verify

- From `backend/`: `uv run ruff check src/` and `uv run mypy src/`.
- Start the app on a migrated database. An existing event loads.

Security: the door link uses the event UUID, so it needs no new credential. The switch
is the gate.
