import uuid

import sqlalchemy.orm
from sqlalchemy import delete, insert, select

import schema.enum
import schema.orm
import schema.rest
import service.db


def _to_response(
    row: schema.orm.DataSource,
    attribute_columns: list[schema.rest.AttributeColumn],
) -> schema.rest.DataSourceResponse:
    response = schema.rest.DataSourceResponse.model_validate(row)
    response.attribute_columns = attribute_columns
    return response


def _attribute_columns(
    session: sqlalchemy.orm.Session, source_ids: list[uuid.UUID]
) -> dict[uuid.UUID, list[schema.rest.AttributeColumn]]:
    result: dict[uuid.UUID, list[schema.rest.AttributeColumn]] = {}
    if not source_ids:
        return result
    for source_id, attribute_id, column_name in session.execute(
        select(
            schema.orm.DataSourceAttribute.data_source_id,
            schema.orm.DataSourceAttribute.attribute_id,
            schema.orm.DataSourceAttribute.column_name,
        )
        .join(
            schema.orm.EventAttribute,
            schema.orm.EventAttribute.id == schema.orm.DataSourceAttribute.attribute_id,
        )
        .where(schema.orm.DataSourceAttribute.data_source_id.in_(source_ids))
        .order_by(schema.orm.EventAttribute.position)
    ):
        result.setdefault(source_id, []).append(
            schema.rest.AttributeColumn(id=attribute_id, column=column_name)
        )
    return result


def _replace_attribute_columns(
    session: sqlalchemy.orm.Session,
    event_id: uuid.UUID,
    source_id: uuid.UUID,
    columns: list[schema.rest.AttributeColumn],
) -> None:
    valid_ids = set(
        session.execute(
            select(schema.orm.EventAttribute.id).where(
                schema.orm.EventAttribute.event_id == event_id
            )
        ).scalars()
    )
    session.execute(
        delete(schema.orm.DataSourceAttribute).where(
            schema.orm.DataSourceAttribute.data_source_id == source_id
        )
    )
    values = [
        {
            "data_source_id": source_id,
            "attribute_id": attribute_id,
            "column_name": column,
        }
        for attribute_id, column in {
            item.id: item.column
            for item in columns
            if item.column.strip() and item.id in valid_ids
        }.items()
    ]
    if values:
        session.execute(insert(schema.orm.DataSourceAttribute).values(values))


def list_sources(event_id: uuid.UUID) -> list[schema.rest.DataSourceResponse]:
    with service.db.get_session() as session:
        rows = (
            session.execute(
                select(schema.orm.DataSource)
                .where(schema.orm.DataSource.event_id == event_id)
                .order_by(schema.orm.DataSource.name)
            )
            .scalars()
            .all()
        )
        columns = _attribute_columns(session, [row.id for row in rows])
        return [_to_response(row, columns.get(row.id, [])) for row in rows]


def get_source(
    event_id: uuid.UUID, source_id: uuid.UUID
) -> schema.rest.DataSourceResponse | None:
    with service.db.get_session() as session:
        row = (
            session.execute(
                select(schema.orm.DataSource).where(
                    schema.orm.DataSource.id == source_id,
                    schema.orm.DataSource.event_id == event_id,
                )
            )
            .scalars()
            .first()
        )
        if row is None:
            return None
        columns = _attribute_columns(session, [row.id])
        return _to_response(row, columns.get(row.id, []))


def has_row_links(source_id: uuid.UUID) -> bool:
    with service.db.get_session() as session:
        return (
            session.execute(
                select(schema.orm.DataSourceRow.row_number)
                .where(schema.orm.DataSourceRow.data_source_id == source_id)
                .limit(1)
            ).first()
            is not None
        )


def _ensure_name_free(
    session: sqlalchemy.orm.Session,
    event_id: uuid.UUID,
    name: str,
    exclude_id: uuid.UUID | None,
) -> None:
    query = select(schema.orm.DataSource.id).where(
        schema.orm.DataSource.event_id == event_id,
        schema.orm.DataSource.name == name,
    )
    if exclude_id is not None:
        query = query.where(schema.orm.DataSource.id != exclude_id)
    if session.execute(query).first() is not None:
        raise ValueError("A data source with this name already exists")


def _values(payload: schema.rest.DataSourceBase) -> dict:
    values = payload.model_dump(exclude={"clear_row_links", "attribute_columns"})
    values["name"] = values["name"].strip()
    values["sheet_name"] = values["sheet_name"].strip()
    if values["tracking"] == schema.enum.DataSourceTracking.ROW:
        values["strategy"] = None
        values["name_match_mode"] = None
    return values


def create_source(
    event_id: uuid.UUID, payload: schema.rest.DataSourceCreate
) -> schema.rest.DataSourceResponse:
    values = _values(payload)
    values["url"] = payload.url.strip()
    with service.db.get_session() as session:
        _ensure_name_free(session, event_id, values["name"], None)
        row = schema.orm.DataSource(id=uuid.uuid4(), event_id=event_id, **values)
        session.add(row)
        session.flush()
        _replace_attribute_columns(session, event_id, row.id, payload.attribute_columns)
        columns = _attribute_columns(session, [row.id])
        return _to_response(row, columns.get(row.id, []))


def update_source(
    event_id: uuid.UUID, source_id: uuid.UUID, payload: schema.rest.DataSourceUpdate
) -> schema.rest.DataSourceResponse | None:
    values = _values(payload)
    with service.db.get_session() as session:
        row = (
            session.execute(
                select(schema.orm.DataSource).where(
                    schema.orm.DataSource.id == source_id,
                    schema.orm.DataSource.event_id == event_id,
                )
            )
            .scalars()
            .first()
        )
        if row is None:
            return None
        _ensure_name_free(session, event_id, values["name"], source_id)
        if payload.clear_row_links:
            session.execute(
                delete(schema.orm.DataSourceRow).where(
                    schema.orm.DataSourceRow.data_source_id == source_id
                )
            )
        for key, value in values.items():
            setattr(row, key, value)
        _replace_attribute_columns(
            session, event_id, source_id, payload.attribute_columns
        )
        session.flush()
        columns = _attribute_columns(session, [row.id])
        return _to_response(row, columns.get(row.id, []))


def delete_source(event_id: uuid.UUID, source_id: uuid.UUID) -> bool:
    with service.db.get_session() as session:
        row = (
            session.execute(
                select(schema.orm.DataSource).where(
                    schema.orm.DataSource.id == source_id,
                    schema.orm.DataSource.event_id == event_id,
                )
            )
            .scalars()
            .first()
        )
        if row is None:
            return False
        session.delete(row)
        return True


def set_activated(
    event_id: uuid.UUID, source_id: uuid.UUID, activated: bool
) -> schema.rest.DataSourceResponse | None:
    with service.db.get_session() as session:
        row = (
            session.execute(
                select(schema.orm.DataSource).where(
                    schema.orm.DataSource.id == source_id,
                    schema.orm.DataSource.event_id == event_id,
                )
            )
            .scalars()
            .first()
        )
        if row is None:
            return None
        row.activated = activated
        session.flush()
        columns = _attribute_columns(session, [row.id])
        return _to_response(row, columns.get(row.id, []))
