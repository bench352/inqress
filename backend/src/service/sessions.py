import datetime
import uuid
from dataclasses import dataclass

from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

import schema.orm
import schema.rest
import service.db
import service.errors

ADMISSION_SESSION_NAME = "Admission"


@dataclass(frozen=True)
class SessionSummary:
    id: uuid.UUID
    name: str
    date: str


def _summary(row: schema.orm.EventSession) -> SessionSummary:
    return SessionSummary(id=row.id, name=row.name, date=row.date)


def format_span(dates: list[str]) -> str:
    days = sorted(set(dates))
    if not days:
        return ""
    first = datetime.date.fromisoformat(days[0])
    last = datetime.date.fromisoformat(days[-1])
    if first == last:
        return first.strftime("%b %-d, %Y")
    if first.year == last.year:
        return f"{first.strftime('%b %-d')} – {last.strftime('%b %-d, %Y')}"
    return f"{first.strftime('%b %-d, %Y')} – {last.strftime('%b %-d, %Y')}"


def active_session(event_id: uuid.UUID, session: Session) -> SessionSummary:
    """The session check-ins and companions follow."""
    row = session.execute(
        select(schema.orm.EventSession).where(
            schema.orm.EventSession.event_id == event_id,
            schema.orm.EventSession.is_active.is_(True),
        )
    ).scalar_one_or_none()
    if row is None:
        raise service.errors.NotFound("Event has no active session")
    return _summary(row)


def active_session_id(event_id: uuid.UUID, session: Session) -> uuid.UUID:
    return active_session(event_id, session).id


def session_for_event(
    event_id: uuid.UUID, session_id: uuid.UUID, session: Session
) -> SessionSummary:
    row = session.execute(
        select(schema.orm.EventSession).where(
            schema.orm.EventSession.id == session_id,
            schema.orm.EventSession.event_id == event_id,
        )
    ).scalar_one_or_none()
    if row is None:
        raise service.errors.NotFound("Session not found")
    return _summary(row)


def resolve_session(
    event_id: uuid.UUID, session_id: uuid.UUID | None, session: Session
) -> SessionSummary:
    if session_id is not None:
        return session_for_event(event_id, session_id, session)
    return active_session(event_id, session)


def is_active_session(
    event_id: uuid.UUID,
    session_id: uuid.UUID,
    session: Session | None = None,
) -> bool:
    if session is None:
        with service.db.get_session() as own:
            return is_active_session(event_id, session_id, own)
    found = session.execute(
        select(schema.orm.EventSession.id).where(
            schema.orm.EventSession.event_id == event_id,
            schema.orm.EventSession.id == session_id,
            schema.orm.EventSession.is_active.is_(True),
        )
    ).first()
    return found is not None


@dataclass(frozen=True)
class OrderedSessions:
    sessions: list[SessionSummary]
    active_id: uuid.UUID


def ordered_sessions(event_id: uuid.UUID, session: Session) -> OrderedSessions:
    rows = (
        session.execute(
            select(schema.orm.EventSession)
            .where(schema.orm.EventSession.event_id == event_id)
            .order_by(schema.orm.EventSession.position, schema.orm.EventSession.id)
        )
        .scalars()
        .all()
    )
    active_id = next((row.id for row in rows if row.is_active), None)
    if active_id is None:
        raise service.errors.NotFound("Event has no active session")
    return OrderedSessions(
        sessions=[_summary(row) for row in rows],
        active_id=active_id,
    )


def _list_response(
    event_id: uuid.UUID, session: Session
) -> schema.rest.SessionListResponse:
    ordered = ordered_sessions(event_id, session)
    return schema.rest.SessionListResponse(
        sessions=[
            schema.rest.SessionResponse(id=row.id, name=row.name, date=row.date)
            for row in ordered.sessions
        ],
        active_session_id=ordered.active_id,
    )


def list_sessions(event_id: uuid.UUID) -> schema.rest.SessionListResponse:
    with service.db.get_session() as session:
        return _list_response(event_id, session)


def set_active_session(
    event_id: uuid.UUID, session_id: uuid.UUID
) -> schema.rest.SessionListResponse:
    with service.db.get_session() as session:
        session_for_event(event_id, session_id, session)
        session.execute(
            update(schema.orm.EventSession)
            .where(schema.orm.EventSession.event_id == event_id)
            .values(is_active=False)
        )
        session.execute(
            update(schema.orm.EventSession)
            .where(schema.orm.EventSession.id == session_id)
            .values(is_active=True)
        )
        return _list_response(event_id, session)


def save_sessions(
    event_id: uuid.UUID, payload: schema.rest.SessionsPut
) -> schema.rest.SessionListResponse:
    with service.db.get_session() as session:
        if session.get(schema.orm.Event, event_id) is None:
            raise service.errors.NotFound("Event not found")
        if not payload.sessions:
            raise service.errors.Validation("At least one session is required")

        existing = (
            session.execute(
                select(schema.orm.EventSession).where(
                    schema.orm.EventSession.event_id == event_id
                )
            )
            .scalars()
            .all()
        )
        existing_ids = {row.id for row in existing}
        old_active_id = next((row.id for row in existing if row.is_active), None)

        planned: list[tuple[uuid.UUID, str, str]] = []
        seen_ids: set[uuid.UUID] = set()
        for item in payload.sessions:
            session_id = item.id or uuid.uuid4()
            if session_id in seen_ids:
                raise service.errors.Validation("Session ids must be unique")
            if item.id is not None and item.id not in existing_ids:
                raise service.errors.NotFound("Session not found")
            seen_ids.add(session_id)
            planned.append((session_id, item.name, item.date.isoformat()))

        removed_ids = existing_ids - seen_ids
        if removed_ids:
            checked_in = session.execute(
                select(schema.orm.AttendanceLog.id)
                .where(schema.orm.AttendanceLog.session_id.in_(removed_ids))
                .limit(1)
            ).first()
            if checked_in is not None:
                raise service.errors.Conflict(
                    "Cannot remove a session that has check-ins"
                )
            session.execute(
                delete(schema.orm.EventSession).where(
                    schema.orm.EventSession.id.in_(removed_ids)
                )
            )

        active_id = old_active_id if old_active_id in seen_ids else planned[0][0]
        session.execute(
            update(schema.orm.EventSession)
            .where(schema.orm.EventSession.event_id == event_id)
            .values(is_active=False)
        )
        for position, (session_id, name, date) in enumerate(planned):
            if session_id in existing_ids:
                session.execute(
                    update(schema.orm.EventSession)
                    .where(schema.orm.EventSession.id == session_id)
                    .values(
                        name=name,
                        date=date,
                        position=position,
                        is_active=session_id == active_id,
                    )
                )
            else:
                session.add(
                    schema.orm.EventSession(
                        id=session_id,
                        event_id=event_id,
                        name=name,
                        date=date,
                        position=position,
                        is_active=session_id == active_id,
                    )
                )
        session.flush()
        return _list_response(event_id, session)
