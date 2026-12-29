import typing
import uuid

from sqlalchemy import delete, insert, select, update
from sqlalchemy.orm import Session

import schema.enum
import schema.orm
import schema.rest
import service.db
import service.errors

MAX_TICKET_MARKS = 4
MAX_CHECKIN_MARKS = 4


def overwrites_details(source: schema.orm.DataSource | None) -> bool:
    if source is None:
        return False
    return source.tracking == schema.enum.DataSourceTracking.ROW or (
        source.strategy
        in (
            schema.enum.DuplicateStrategy.SMART_MERGE,
            schema.enum.DuplicateStrategy.OVERWRITE,
        )
    )


def _to_definition(
    row: schema.orm.EventAttribute,
) -> schema.rest.AttributeDefinition:
    return schema.rest.AttributeDefinition(
        id=row.id,
        name=row.name,
        position=row.position,
        show_on_ticket=row.show_on_ticket,
        show_at_checkin=row.show_at_checkin,
        ask_on_walk_in=row.ask_on_walk_in,
    )


def list_attributes(event_id: uuid.UUID) -> list[schema.rest.AttributeDefinition]:
    with service.db.get_session() as session:
        rows = (
            session.execute(
                select(schema.orm.EventAttribute)
                .where(schema.orm.EventAttribute.event_id == event_id)
                .order_by(schema.orm.EventAttribute.position)
            )
            .scalars()
            .all()
        )
        return [_to_definition(row) for row in rows]


def replace_attributes(
    event_id: uuid.UUID, payload: schema.rest.AttributesPut
) -> list[schema.rest.AttributeDefinition]:
    definitions: list[tuple[schema.rest.AttributeDefinition, str]] = []
    seen_names: set[str] = set()
    for item in payload.attributes:
        name = item.name.strip()
        if not name:
            raise service.errors.Validation("Attribute name is required")
        key = name.casefold()
        if key in seen_names:
            raise service.errors.Validation(f"Duplicate attribute name: {name}")
        seen_names.add(key)
        definitions.append((item, name))
    if sum(1 for item, _ in definitions if item.show_on_ticket) > MAX_TICKET_MARKS:
        raise service.errors.Validation(
            f"At most {MAX_TICKET_MARKS} attributes can show on the ticket"
        )
    if sum(1 for item, _ in definitions if item.show_at_checkin) > MAX_CHECKIN_MARKS:
        raise service.errors.Validation(
            f"At most {MAX_CHECKIN_MARKS} attributes can show at check-in"
        )

    with service.db.get_session() as session:
        existing = {
            row.id: row
            for row in session.execute(
                select(schema.orm.EventAttribute).where(
                    schema.orm.EventAttribute.event_id == event_id
                )
            ).scalars()
        }
        keep_ids: set[uuid.UUID] = set()
        for item, _ in definitions:
            if item.id is None:
                continue
            if item.id not in existing:
                raise service.errors.Validation("Unknown attribute")
            keep_ids.add(item.id)
        removed_ids = [id for id in existing if id not in keep_ids]
        if removed_ids:
            session.execute(
                delete(schema.orm.EventAttribute).where(
                    schema.orm.EventAttribute.id.in_(removed_ids)
                )
            )
            session.flush()

        # SQLite checks unique(event_id, name) per row, so a name swap collides
        # mid-flush; park kept rows on unique temp names before final names.
        for attribute_id in keep_ids:
            existing[attribute_id].name = attribute_id.hex
        session.flush()

        for position, (item, name) in enumerate(definitions):
            if item.id is not None:
                row = existing[item.id]
                row.name = name
                row.position = position
                row.show_on_ticket = item.show_on_ticket
                row.show_at_checkin = item.show_at_checkin
                row.ask_on_walk_in = item.ask_on_walk_in
            else:
                session.add(
                    schema.orm.EventAttribute(
                        id=uuid.uuid4(),
                        event_id=event_id,
                        name=name,
                        position=position,
                        show_on_ticket=item.show_on_ticket,
                        show_at_checkin=item.show_at_checkin,
                        ask_on_walk_in=item.ask_on_walk_in,
                    )
                )
        session.flush()
        rows = (
            session.execute(
                select(schema.orm.EventAttribute)
                .where(schema.orm.EventAttribute.event_id == event_id)
                .order_by(schema.orm.EventAttribute.position)
            )
            .scalars()
            .all()
        )
        return [_to_definition(row) for row in rows]


def write_mapped(
    session: Session,
    event_id: uuid.UUID,
    participant_id: uuid.UUID,
    values: list[tuple[uuid.UUID, str]],
) -> bool:
    """Upsert the mapped attribute values for one participant.

    True when any stored value changed or a row was inserted.
    """
    if not values:
        return False
    valid_ids = set(
        session.execute(
            select(schema.orm.EventAttribute.id).where(
                schema.orm.EventAttribute.event_id == event_id
            )
        ).scalars()
    )
    new_values: dict[uuid.UUID, str] = {}
    for attribute_id, value in values:
        if attribute_id in valid_ids:
            new_values[attribute_id] = value[: schema.rest.ATTRIBUTE_VALUE_MAX_LENGTH]
    if not new_values:
        return False
    existing = {
        attribute_id: value
        for attribute_id, value in session.execute(
            select(
                schema.orm.ParticipantAttribute.attribute_id,
                schema.orm.ParticipantAttribute.value,
            ).where(
                schema.orm.ParticipantAttribute.participant_id == participant_id,
                schema.orm.ParticipantAttribute.attribute_id.in_(new_values),
            )
        )
    }
    changed = False
    for attribute_id, value in new_values.items():
        if attribute_id in existing:
            if existing[attribute_id] != value:
                session.execute(
                    update(schema.orm.ParticipantAttribute)
                    .where(
                        schema.orm.ParticipantAttribute.participant_id
                        == participant_id,
                        schema.orm.ParticipantAttribute.attribute_id == attribute_id,
                    )
                    .values(value=value)
                )
                changed = True
        else:
            if not value:
                continue
            session.execute(
                insert(schema.orm.ParticipantAttribute).values(
                    participant_id=participant_id,
                    attribute_id=attribute_id,
                    value=value,
                )
            )
            changed = True
    return changed


def values_for(
    session: Session, participant_ids: typing.Iterable[uuid.UUID]
) -> dict[uuid.UUID, list[schema.rest.AttributeValue]]:
    ids = list(participant_ids)
    if not ids:
        return {}
    participants = session.execute(
        select(schema.orm.Participant, schema.orm.DataSource)
        .outerjoin(
            schema.orm.DataSource,
            schema.orm.Participant.managed_by_data_source_id
            == schema.orm.DataSource.id,
        )
        .where(schema.orm.Participant.id.in_(ids))
    ).all()
    if not participants:
        return {}

    event_ids = {participant.event_id for participant, _ in participants}
    definitions: dict[uuid.UUID, list[schema.orm.EventAttribute]] = {}
    for attribute in session.execute(
        select(schema.orm.EventAttribute)
        .where(schema.orm.EventAttribute.event_id.in_(event_ids))
        .order_by(schema.orm.EventAttribute.position)
    ).scalars():
        definitions.setdefault(attribute.event_id, []).append(attribute)

    stored = {
        (participant_id, attribute_id): value
        for participant_id, attribute_id, value in session.execute(
            select(
                schema.orm.ParticipantAttribute.participant_id,
                schema.orm.ParticipantAttribute.attribute_id,
                schema.orm.ParticipantAttribute.value,
            ).where(schema.orm.ParticipantAttribute.participant_id.in_(ids))
        )
    }

    source_ids = {source.id for _, source in participants if source is not None}
    mapped: dict[uuid.UUID, set[uuid.UUID]] = {}
    if source_ids:
        for source_id, attribute_id in session.execute(
            select(
                schema.orm.DataSourceAttribute.data_source_id,
                schema.orm.DataSourceAttribute.attribute_id,
            ).where(schema.orm.DataSourceAttribute.data_source_id.in_(source_ids))
        ):
            mapped.setdefault(source_id, set()).add(attribute_id)

    result: dict[uuid.UUID, list[schema.rest.AttributeValue]] = {}
    for participant, source in participants:
        locked_ids = (
            mapped.get(source.id, set())
            if source is not None
            and overwrites_details(source)
            and not participant.detached
            else set()
        )
        result[participant.id] = [
            schema.rest.AttributeValue(
                id=attribute.id,
                name=attribute.name,
                value=stored.get((participant.id, attribute.id), ""),
                locked=attribute.id in locked_ids,
                ask_on_walk_in=attribute.ask_on_walk_in,
            )
            for attribute in definitions.get(participant.event_id, [])
        ]
    return result
