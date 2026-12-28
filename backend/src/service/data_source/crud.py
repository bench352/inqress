import uuid

import sqlalchemy.orm
from sqlalchemy import delete, select

import schema.enum
import schema.orm
import schema.rest
import service.db


def _to_response(row: schema.orm.DataSource) -> schema.rest.DataSourceResponse:
    return schema.rest.DataSourceResponse.model_validate(row)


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
        return [_to_response(row) for row in rows]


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
        return _to_response(row) if row is not None else None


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
    values = payload.model_dump(exclude={"clear_row_links"})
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
        return _to_response(row)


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
        session.flush()
        return _to_response(row)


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
        return _to_response(row)
