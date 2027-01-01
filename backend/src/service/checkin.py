import datetime
import logging
import uuid
from collections.abc import Sequence

from sqlalchemy import and_, delete, func, insert, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

import schema.enum
import schema.orm
import schema.rest
import schema.service
import schema.sse

import service.companion_stream
import service.db
import service.errors
import service.event_stream
import service.sessions
import service.ticket

logger = logging.getLogger(__name__)


def _is_duplicate_checkin(exc: IntegrityError) -> bool:
    message = str(exc.orig or exc).lower()
    return "unique constraint failed" in message and "attendance_log" in message


def _inactive_reason(activated: bool | None) -> str | None:
    """Why check-in is refused, or None when the participant may check in."""
    if activated is True:
        return None
    if activated is False:
        return "Ticket is deactivated."
    return "Participant is not yet admitted."


def _kiosk_attributes(
    event_id: uuid.UUID,
    participant_id: uuid.UUID,
    session: Session | None = None,
) -> list[schema.rest.CheckinAttribute]:
    """Check-in attributes in position order; a blank value becomes a dash."""
    if session is None:
        with service.db.get_session() as own:
            return _query_kiosk_attributes(event_id, participant_id, own)
    return _query_kiosk_attributes(event_id, participant_id, session)


def _query_kiosk_attributes(
    event_id: uuid.UUID,
    participant_id: uuid.UUID,
    session: Session,
) -> list[schema.rest.CheckinAttribute]:
    rows = session.execute(
        select(
            schema.orm.EventAttribute.name,
            schema.orm.ParticipantAttribute.value,
        )
        .outerjoin(
            schema.orm.ParticipantAttribute,
            and_(
                schema.orm.ParticipantAttribute.attribute_id
                == schema.orm.EventAttribute.id,
                schema.orm.ParticipantAttribute.participant_id == participant_id,
            ),
        )
        .where(
            schema.orm.EventAttribute.event_id == event_id,
            schema.orm.EventAttribute.show_at_checkin.is_(True),
        )
        .order_by(schema.orm.EventAttribute.position)
    ).all()
    return [
        schema.rest.CheckinAttribute(
            name=name,
            value=value if value and value.strip() else "-",
        )
        for name, value in rows
    ]


def refuse(
    reason: str,
    title: str | None = None,
    name: str | None = None,
    attributes: list[schema.rest.CheckinAttribute] | None = None,
) -> schema.rest.CheckinResponse:
    """Build a failed check-in response; only scan refusals carry title, name and attributes."""
    return schema.rest.CheckinResponse(
        success=False,
        detail=schema.rest.CheckinErrorDetail(
            reason=reason,
            title=title,
            name=name,
            attributes=attributes or [],
        ),
    )


def already_checked_in_reason(session_name: str) -> str:
    return f"Already checked in for {session_name}."


def _attendance_exists(
    session: Session, session_id: uuid.UUID, participant_id: uuid.UUID
) -> bool:
    return (
        session.execute(
            select(schema.orm.AttendanceLog).where(
                schema.orm.AttendanceLog.session_id == session_id,
                schema.orm.AttendanceLog.participant_id == participant_id,
            )
        )
        .scalars()
        .first()
        is not None
    )


def insert_attendance(
    event_id: uuid.UUID,
    participant_id: uuid.UUID,
    method: str,
    is_test: int,
    event_session_id: uuid.UUID,
    session: Session | None = None,
) -> str | None:
    """Insert a check-in. None means that participant is already checked in."""
    checked_in_at = datetime.datetime.now(datetime.timezone.utc).isoformat()
    values = {
        "id": uuid.uuid4(),
        "event_id": event_id,
        "session_id": event_session_id,
        "participant_id": participant_id,
        "checked_in_at": checked_in_at,
        "method": method,
        "device_info": None,
        "is_test": is_test,
    }
    try:
        if session is None:
            with service.db.get_session() as own:
                own.execute(insert(schema.orm.AttendanceLog).values(**values))
        else:
            # Savepoint: a duplicate rolls back only the insert, not the caller's tx.
            with session.begin_nested():
                session.execute(insert(schema.orm.AttendanceLog).values(**values))
    except IntegrityError as exc:
        if _is_duplicate_checkin(exc):
            return None
        raise
    return checked_in_at


def delete_attendance(
    event_id: uuid.UUID,
    participant_id: uuid.UUID,
    event_session_id: uuid.UUID | None = None,
) -> bool:
    """Remove a check-in for one session. True when a row was deleted."""
    with service.db.get_session() as session:
        target = service.sessions.resolve_session(event_id, event_session_id, session)
        result = session.execute(
            delete(schema.orm.AttendanceLog).where(
                schema.orm.AttendanceLog.event_id == event_id,
                schema.orm.AttendanceLog.session_id == target.id,
                schema.orm.AttendanceLog.participant_id == participant_id,
            )
        )
        deleted = result.rowcount > 0  # type: ignore[attr-defined]
        active = service.sessions.is_active_session(event_id, target.id, session)
    if deleted:
        evt = schema.sse.SseEvent[schema.sse.AttendanceClearedData](
            event_type=schema.sse.SseEventType.ATTENDANCE_CLEARED,
            type=schema.sse.SseType.NOTIFICATION,
            data=schema.sse.AttendanceClearedData(
                participant_id=str(participant_id),
                session_id=str(target.id),
            ),
        )
        service.event_stream.event_stream_manager.send(event_id, evt)
        if active:
            service.companion_stream.companion_stream_manager.send(event_id, evt)
    return deleted


def emit_attendance(
    event_id: uuid.UUID,
    participant_id: uuid.UUID,
    title: str | None,
    name: str,
    method: str,
    checked_in_at: str,
    event_session_id: uuid.UUID,
) -> list[schema.rest.CheckinAttribute]:
    with service.db.get_session() as session:
        attributes = _kiosk_attributes(event_id, participant_id, session=session)
        active = service.sessions.is_active_session(
            event_id, event_session_id, session=session
        )
    evt = schema.sse.SseEvent[schema.sse.AttendanceNotificationData](
        event_type=schema.sse.SseEventType.ATTENDANCE,
        type=schema.sse.SseType.NOTIFICATION,
        data=schema.sse.AttendanceNotificationData(
            participant_id=str(participant_id),
            session_id=str(event_session_id),
            title=title,
            name=name,
            check_in_method=method,
            check_in_at=checked_in_at,
            attributes=attributes,
        ),
    )
    service.event_stream.event_stream_manager.send(event_id, evt)
    if active:
        service.companion_stream.companion_stream_manager.send(event_id, evt)
    return attributes


def _emit_scan_refusal(
    event_id: uuid.UUID,
    reason: str,
    title: str | None = None,
    name: str | None = None,
    attributes: list[schema.rest.CheckinAttribute] | None = None,
) -> None:
    """Show a refused scan on the kiosks. Success stays on the attendance event."""
    evt = schema.sse.SseEvent[schema.sse.ScanRefusalData](
        event_type=schema.sse.SseEventType.SCAN_REFUSAL,
        type=schema.sse.SseType.NOTIFICATION,
        data=schema.sse.ScanRefusalData(
            reason=reason,
            title=title,
            name=name,
            attributes=attributes or [],
        ),
    )
    service.companion_stream.companion_stream_manager.send(
        event_id, evt, modes={"kiosk"}
    )


def attendance_times(
    event_id: uuid.UUID,
    participant_ids: Sequence[uuid.UUID],
    session: Session,
    session_id: uuid.UUID | None = None,
) -> dict[uuid.UUID, dict[uuid.UUID, str]]:
    """Check-in times by participant and session, optionally one session."""
    if not participant_ids:
        return {}
    query = select(
        schema.orm.AttendanceLog.participant_id,
        schema.orm.AttendanceLog.session_id,
        schema.orm.AttendanceLog.checked_in_at,
    ).where(
        schema.orm.AttendanceLog.event_id == event_id,
        schema.orm.AttendanceLog.participant_id.in_(participant_ids),
    )
    if session_id is not None:
        query = query.where(schema.orm.AttendanceLog.session_id == session_id)
    times: dict[uuid.UUID, dict[uuid.UUID, str]] = {}
    for participant_id, row_session_id, checked_in_at in session.execute(query).all():
        times.setdefault(participant_id, {})[row_session_id] = checked_in_at
    return times


def _conflict_participants(
    event_id: uuid.UUID,
    participants: Sequence[schema.orm.Participant],
    session: Session,
) -> list[schema.rest.ConflictParticipant]:
    active_id = service.sessions.active_session_id(event_id, session)
    times = attendance_times(
        event_id,
        [participant.id for participant in participants],
        session,
        session_id=active_id,
    )
    result = []
    for participant in participants:
        conflict = schema.rest.ConflictParticipant.model_validate(participant)
        conflict.checked_in_at = times.get(participant.id, {}).get(active_id)
        result.append(conflict)
    return result


def _checkin_participant(
    event_id: uuid.UUID,
    event: schema.orm.Event,
    participant: schema.orm.Participant,
    method: str,
) -> schema.rest.CheckinResponse:
    """Check a resolved participant in; shared by the phone and email lookups."""
    with service.db.get_session() as session:
        try:
            target = service.sessions.active_session(event_id, session)
        except service.errors.DomainError as e:
            return refuse(e.detail)
        if _attendance_exists(session, target.id, participant.id):
            return refuse(already_checked_in_reason(target.name))

        inactive = _inactive_reason(participant.activated)
        if inactive is not None:
            return refuse(inactive)

        is_test = 1 if event.mode == schema.enum.EventMode.TEST else 0
        participant_title = participant.title
        participant_name = participant.name
        participant_id = participant.id

    checked_in_at = insert_attendance(
        event_id, participant_id, method, is_test, target.id
    )
    if checked_in_at is None:
        return refuse(already_checked_in_reason(target.name))

    attributes = emit_attendance(
        event_id,
        participant_id,
        participant_title,
        participant_name,
        method,
        checked_in_at,
        target.id,
    )

    return schema.rest.CheckinResponse(
        success=True,
        detail=schema.rest.CheckinSuccessDetail(
            title=participant_title,
            name=participant_name,
            attributes=attributes,
        ),
    )


def scan_ticket(event_id: uuid.UUID, ticket_token: str) -> schema.rest.CheckinResponse:
    def scan_refuse(
        reason: str,
        title: str | None = None,
        name: str | None = None,
        participant_id: uuid.UUID | None = None,
        session: Session | None = None,
    ) -> schema.rest.CheckinResponse:
        attributes = (
            _kiosk_attributes(event_id, participant_id, session)
            if participant_id is not None
            else []
        )
        _emit_scan_refusal(event_id, reason, title, name, attributes)
        return refuse(reason, title, name, attributes)

    with service.db.get_session() as session:
        event = (
            session.execute(
                select(schema.orm.Event).where(schema.orm.Event.id == event_id)
            )
            .scalars()
            .first()
        )
        if event is None:
            return scan_refuse("Event not found")

        try:
            payload = service.ticket.verify_ticket(
                event.paseto_public_key, ticket_token
            )
        except ValueError as e:
            return scan_refuse(str(e))

        if payload.event_id != event_id:
            return scan_refuse("Ticket is not for this event.")

        if event.mode == schema.enum.EventMode.DISABLED:
            return scan_refuse("Event check-in is not active")

        participant = (
            session.execute(
                select(schema.orm.Participant).where(
                    schema.orm.Participant.id == payload.participant_id,
                    schema.orm.Participant.event_id == event_id,
                )
            )
            .scalars()
            .first()
        )
        if participant is None:
            return scan_refuse("You are not registered for this event.")

        try:
            target = service.sessions.active_session(event_id, session)
        except service.errors.DomainError as e:
            return scan_refuse(e.detail)
        if _attendance_exists(session, target.id, payload.participant_id):
            return scan_refuse(
                already_checked_in_reason(target.name),
                participant.title,
                participant.name,
                participant.id,
                session=session,
            )

        inactive = _inactive_reason(participant.activated)
        if inactive is not None:
            return scan_refuse(
                inactive,
                participant.title,
                participant.name,
                participant.id,
                session=session,
            )

        is_test = 1 if event.mode == schema.enum.EventMode.TEST else 0
        participant_title = participant.title
        participant_name = participant.name
        participant_id = payload.participant_id

    checked_in_at = insert_attendance(
        event_id, participant_id, "scan", is_test, target.id
    )
    if checked_in_at is None:
        # The scan session above is closed here; attributes open their own.
        return scan_refuse(
            already_checked_in_reason(target.name),
            participant_title,
            participant_name,
            participant_id,
            session=None,
        )

    attributes = emit_attendance(
        event_id,
        participant_id,
        participant_title,
        participant_name,
        "scan",
        checked_in_at,
        target.id,
    )

    return schema.rest.CheckinResponse(
        success=True,
        detail=schema.rest.CheckinSuccessDetail(
            title=participant_title,
            name=participant_name,
            attributes=attributes,
        ),
    )


def checkin_by_phone(
    event_id: uuid.UUID, country_code: str, phone_no: str
) -> schema.rest.CheckinResponse:
    if not country_code or not phone_no:
        return refuse("No participant found with this phone number")

    with service.db.get_session() as session:
        event = (
            session.execute(
                select(schema.orm.Event).where(schema.orm.Event.id == event_id)
            )
            .scalars()
            .first()
        )
        if event is None:
            return refuse("Event not found")

        if event.mode == schema.enum.EventMode.DISABLED:
            return refuse("Event check-in is not active")

        participants = (
            session.execute(
                select(schema.orm.Participant).where(
                    schema.orm.Participant.event_id == event_id,
                    schema.orm.Participant.country_code == country_code,
                    schema.orm.Participant.phone == phone_no,
                )
            )
            .scalars()
            .all()
        )
        if not participants:
            return refuse("No participant found with this phone number")

        if len(participants) > 1:
            try:
                conflicting = _conflict_participants(event_id, participants, session)
            except service.errors.DomainError as e:
                return refuse(e.detail)
            return schema.rest.CheckinResponse(
                success=False,
                detail=schema.rest.CheckinConflictDetail(
                    reason="Multiple participants share the same phone number",
                    conflicting_participants=conflicting,
                ),
            )

        return _checkin_participant(event_id, event, participants[0], "phone")


def checkin_by_email(event_id: uuid.UUID, email: str) -> schema.rest.CheckinResponse:
    email = (email or "").strip().lower()
    if not email:
        return refuse("No participant found with this email address")

    with service.db.get_session() as session:
        event = (
            session.execute(
                select(schema.orm.Event).where(schema.orm.Event.id == event_id)
            )
            .scalars()
            .first()
        )
        if event is None:
            return refuse("Event not found")

        if event.mode == schema.enum.EventMode.DISABLED:
            return refuse("Event check-in is not active")

        participants = (
            session.execute(
                select(schema.orm.Participant).where(
                    schema.orm.Participant.event_id == event_id,
                    func.lower(schema.orm.Participant.email) == email,
                )
            )
            .scalars()
            .all()
        )
        if not participants:
            return refuse("No participant found with this email address")

        if len(participants) > 1:
            try:
                conflicting = _conflict_participants(event_id, participants, session)
            except service.errors.DomainError as e:
                return refuse(e.detail)
            return schema.rest.CheckinResponse(
                success=False,
                detail=schema.rest.CheckinConflictDetail(
                    reason="Multiple participants share the same email address",
                    conflicting_participants=conflicting,
                ),
            )

        return _checkin_participant(event_id, event, participants[0], "email")


def checkin_manual(
    event_id: uuid.UUID,
    participant_id: uuid.UUID,
    event_session_id: uuid.UUID | None = None,
) -> schema.rest.CheckinResponse:
    try:
        info = _lookup_participant_for_checkin(
            event_id, participant_id, event_session_id
        )
    except service.errors.DomainError as e:
        return refuse(e.detail)

    is_test = 1 if info.event_mode == schema.enum.EventMode.TEST else 0
    checked_in_at = insert_attendance(
        event_id, participant_id, "manual", is_test, info.session_id
    )
    if checked_in_at is None:
        return refuse(already_checked_in_reason(info.session_name))

    attributes = emit_attendance(
        event_id,
        participant_id,
        info.participant_title,
        info.participant_name,
        "manual",
        checked_in_at,
        info.session_id,
    )

    return schema.rest.CheckinResponse(
        success=True,
        detail=schema.rest.CheckinSuccessDetail(
            title=info.participant_title,
            name=info.participant_name,
            attributes=attributes,
        ),
    )


def get_ticket_image(event_id: uuid.UUID, participant_id: uuid.UUID) -> bytes | None:
    with service.db.get_session() as session:
        result = session.execute(
            select(schema.orm.Participant.ticket_img).where(
                schema.orm.Participant.id == participant_id,
                schema.orm.Participant.event_id == event_id,
            )
        )
        return result.scalars().first()


def _lookup_participant_for_checkin(
    event_id: uuid.UUID,
    participant_id: uuid.UUID,
    event_session_id: uuid.UUID | None = None,
) -> schema.service.CheckinInfo:
    with service.db.get_session() as session:
        event = (
            session.execute(
                select(schema.orm.Event).where(schema.orm.Event.id == event_id)
            )
            .scalars()
            .first()
        )
        if event is None:
            raise service.errors.NotFound("Event not found")

        if event.mode == schema.enum.EventMode.DISABLED:
            raise service.errors.Validation("Event check-in is not active")

        participant = (
            session.execute(
                select(schema.orm.Participant).where(
                    schema.orm.Participant.id == participant_id,
                    schema.orm.Participant.event_id == event_id,
                )
            )
            .scalars()
            .first()
        )
        if participant is None:
            raise service.errors.NotFound("Participant not found")

        target = service.sessions.resolve_session(event_id, event_session_id, session)
        if _attendance_exists(session, target.id, participant_id):
            raise service.errors.Validation(already_checked_in_reason(target.name))

        inactive = _inactive_reason(participant.activated)
        if inactive is not None:
            raise service.errors.Validation(inactive)

        return schema.service.CheckinInfo(
            event_mode=schema.enum.EventMode(event.mode),
            session_id=target.id,
            session_name=target.name,
            participant_id=participant.id,
            participant_title=participant.title,
            participant_name=participant.name,
            participant_country_code=participant.country_code,
            participant_phone=participant.phone,
            participant_email=participant.email,
        )


def checkin_assisted(
    event_id: uuid.UUID, participant_id: uuid.UUID
) -> schema.rest.AssistedCheckinResponse:
    info = _lookup_participant_for_checkin(event_id, participant_id)

    comp_mgr = service.companion_stream.companion_stream_manager
    sent = comp_mgr.send(
        event_id,
        schema.sse.SseEvent[schema.sse.ControlCommandData](
            event_type=schema.sse.SseEventType.CONTROL,
            type=schema.sse.SseType.COMMAND,
            data=schema.sse.ControlCommandData(
                command="SHOW_CONFIRMATION",
                params={
                    "participantId": str(info.participant_id),
                    "title": info.participant_title,
                    "name": info.participant_name,
                    "countryCode": info.participant_country_code,
                    "phone": info.participant_phone,
                    "email": info.participant_email,
                },
            ),
        ),
        modes={"kiosk"},
    )

    if sent == 0:
        raise service.errors.Validation(
            "No kiosk is currently connected for this event"
        )

    return schema.rest.AssistedCheckinResponse(success=True)
