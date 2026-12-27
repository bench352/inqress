import datetime
import logging
import uuid

import fastapi
from sqlalchemy import delete, func, insert, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

import schema.enum
import schema.orm
import schema.rest
import schema.service
import schema.sse

import service.companion_stream
import service.db
import service.event_stream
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


def _insert_attendance(
    event_id: uuid.UUID,
    participant_id: uuid.UUID,
    method: str,
    is_test: int,
    session: Session | None = None,
) -> str | None:
    """Insert a check-in. None means that participant is already checked in."""
    checked_in_at = datetime.datetime.now(datetime.timezone.utc).isoformat()
    values = {
        "id": uuid.uuid4(),
        "event_id": event_id,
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


def delete_attendance(event_id: uuid.UUID, participant_id: uuid.UUID) -> bool:
    """Remove a check-in. True when an attendance row was deleted."""
    with service.db.get_session() as session:
        result = session.execute(
            delete(schema.orm.AttendanceLog).where(
                schema.orm.AttendanceLog.event_id == event_id,
                schema.orm.AttendanceLog.participant_id == participant_id,
            )
        )
        deleted = result.rowcount > 0  # type: ignore[attr-defined]
    if deleted:
        evt = schema.sse.SseEvent[schema.sse.AttendanceClearedData](
            event_type=schema.sse.SseEventType.ATTENDANCE_CLEARED,
            type=schema.sse.SseType.NOTIFICATION,
            data=schema.sse.AttendanceClearedData(participant_id=str(participant_id)),
        )
        service.event_stream.event_stream_manager.send(event_id, evt)
    return deleted


def _emit_attendance(
    event_id: uuid.UUID,
    participant_id: uuid.UUID,
    title: str | None,
    name: str,
    method: str,
    checked_in_at: str,
) -> None:
    evt = schema.sse.SseEvent[schema.sse.AttendanceNotificationData](
        event_type=schema.sse.SseEventType.ATTENDANCE,
        type=schema.sse.SseType.NOTIFICATION,
        data=schema.sse.AttendanceNotificationData(
            participant_id=str(participant_id),
            title=title,
            name=name,
            check_in_method=method,
            check_in_at=checked_in_at,
        ),
    )
    service.event_stream.event_stream_manager.send(event_id, evt)
    # Also deliver attendance to companion devices (kiosk shows scanner success etc.)
    service.companion_stream.companion_stream_manager.send(event_id, evt)


def _emit_scan_refusal(
    event_id: uuid.UUID,
    reason: str,
    title: str | None = None,
    name: str | None = None,
) -> None:
    """Show a refused scan on the kiosks. Success stays on the attendance event."""
    evt = schema.sse.SseEvent[schema.sse.ScanRefusalData](
        event_type=schema.sse.SseEventType.SCAN_REFUSAL,
        type=schema.sse.SseType.NOTIFICATION,
        data=schema.sse.ScanRefusalData(reason=reason, title=title, name=name),
    )
    service.companion_stream.companion_stream_manager.send(
        event_id, evt, modes={"kiosk"}
    )


def scan_ticket(event_id: uuid.UUID, ticket_token: str) -> schema.rest.CheckinResponse:
    def refuse(
        reason: str, title: str | None = None, name: str | None = None
    ) -> schema.rest.CheckinResponse:
        _emit_scan_refusal(event_id, reason, title, name)
        return schema.rest.CheckinResponse(
            success=False,
            detail=schema.rest.CheckinErrorDetail(
                reason=reason, title=title, name=name
            ),
        )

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

        try:
            payload = service.ticket.verify_ticket(
                event.paseto_public_key, ticket_token
            )
        except ValueError as e:
            return refuse(str(e))

        if payload.event_id != event_id:
            return refuse("Ticket is not for this event.")

        if event.mode == schema.enum.EventMode.DISABLED:
            return refuse("Event check-in is not active")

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
            return refuse("You are not registered for this event.")

        already_checked_in = (
            session.execute(
                select(schema.orm.AttendanceLog).where(
                    schema.orm.AttendanceLog.event_id == event_id,
                    schema.orm.AttendanceLog.participant_id == payload.participant_id,
                )
            )
            .scalars()
            .first()
            is not None
        )
        if already_checked_in:
            return refuse("Already checked in.", participant.title, participant.name)

        inactive = _inactive_reason(participant.activated)
        if inactive is not None:
            return refuse(inactive, participant.title, participant.name)

        is_test = 1 if event.mode == schema.enum.EventMode.TEST else 0
        participant_title = participant.title
        participant_name = participant.name
        participant_id = payload.participant_id

    checked_in_at = _insert_attendance(event_id, participant_id, "scan", is_test)
    if checked_in_at is None:
        return refuse("Already checked in.", participant_title, participant_name)

    _emit_attendance(
        event_id,
        participant_id,
        participant_title,
        participant_name,
        "scan",
        checked_in_at,
    )

    return schema.rest.CheckinResponse(
        success=True,
        detail=schema.rest.CheckinSuccessDetail(
            title=participant_title,
            name=participant_name,
        ),
    )


def checkin_by_phone(
    event_id: uuid.UUID, country_code: str, phone_no: str
) -> schema.rest.CheckinResponse:
    if not country_code or not phone_no:
        return schema.rest.CheckinResponse(
            success=False,
            detail=schema.rest.CheckinErrorDetail(
                reason="No participant found with this phone number"
            ),
        )

    with service.db.get_session() as session:
        event = (
            session.execute(
                select(schema.orm.Event).where(schema.orm.Event.id == event_id)
            )
            .scalars()
            .first()
        )
        if event is None:
            return schema.rest.CheckinResponse(
                success=False,
                detail=schema.rest.CheckinErrorDetail(reason="Event not found"),
            )

        if event.mode == schema.enum.EventMode.DISABLED:
            return schema.rest.CheckinResponse(
                success=False,
                detail=schema.rest.CheckinErrorDetail(
                    reason="Event check-in is not active"
                ),
            )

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
            return schema.rest.CheckinResponse(
                success=False,
                detail=schema.rest.CheckinErrorDetail(
                    reason="No participant found with this phone number"
                ),
            )

        if len(participants) > 1:
            conflicting = [
                schema.rest.ParticipantResponse.model_validate(p) for p in participants
            ]
            return schema.rest.CheckinResponse(
                success=False,
                detail=schema.rest.CheckinConflictDetail(
                    reason="Multiple participants share the same phone number",
                    conflicting_participants=conflicting,
                ),
            )

        participant = participants[0]

        already_checked_in = (
            session.execute(
                select(schema.orm.AttendanceLog).where(
                    schema.orm.AttendanceLog.event_id == event_id,
                    schema.orm.AttendanceLog.participant_id == participant.id,
                )
            )
            .scalars()
            .first()
            is not None
        )
        if already_checked_in:
            return schema.rest.CheckinResponse(
                success=False,
                detail=schema.rest.CheckinErrorDetail(reason="Already checked in"),
            )

        inactive = _inactive_reason(participant.activated)
        if inactive is not None:
            return schema.rest.CheckinResponse(
                success=False,
                detail=schema.rest.CheckinErrorDetail(reason=inactive),
            )

        is_test = 1 if event.mode == schema.enum.EventMode.TEST else 0
        participant_title = participant.title
        participant_name = participant.name
        participant_id = participant.id

    checked_in_at = _insert_attendance(event_id, participant_id, "phone", is_test)
    if checked_in_at is None:
        return schema.rest.CheckinResponse(
            success=False,
            detail=schema.rest.CheckinErrorDetail(reason="Already checked in"),
        )

    _emit_attendance(
        event_id,
        participant_id,
        participant_title,
        participant_name,
        "phone",
        checked_in_at,
    )

    return schema.rest.CheckinResponse(
        success=True,
        detail=schema.rest.CheckinSuccessDetail(
            title=participant_title,
            name=participant_name,
        ),
    )


def checkin_by_email(event_id: uuid.UUID, email: str) -> schema.rest.CheckinResponse:
    email = (email or "").strip().lower()
    if not email:
        return schema.rest.CheckinResponse(
            success=False,
            detail=schema.rest.CheckinErrorDetail(
                reason="No participant found with this email address"
            ),
        )

    with service.db.get_session() as session:
        event = (
            session.execute(
                select(schema.orm.Event).where(schema.orm.Event.id == event_id)
            )
            .scalars()
            .first()
        )
        if event is None:
            return schema.rest.CheckinResponse(
                success=False,
                detail=schema.rest.CheckinErrorDetail(reason="Event not found"),
            )

        if event.mode == schema.enum.EventMode.DISABLED:
            return schema.rest.CheckinResponse(
                success=False,
                detail=schema.rest.CheckinErrorDetail(
                    reason="Event check-in is not active"
                ),
            )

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
            return schema.rest.CheckinResponse(
                success=False,
                detail=schema.rest.CheckinErrorDetail(
                    reason="No participant found with this email address"
                ),
            )

        if len(participants) > 1:
            conflicting = [
                schema.rest.ParticipantResponse.model_validate(p) for p in participants
            ]
            return schema.rest.CheckinResponse(
                success=False,
                detail=schema.rest.CheckinConflictDetail(
                    reason="Multiple participants share the same email address",
                    conflicting_participants=conflicting,
                ),
            )

        participant = participants[0]

        already_checked_in = (
            session.execute(
                select(schema.orm.AttendanceLog).where(
                    schema.orm.AttendanceLog.event_id == event_id,
                    schema.orm.AttendanceLog.participant_id == participant.id,
                )
            )
            .scalars()
            .first()
            is not None
        )
        if already_checked_in:
            return schema.rest.CheckinResponse(
                success=False,
                detail=schema.rest.CheckinErrorDetail(reason="Already checked in"),
            )

        inactive = _inactive_reason(participant.activated)
        if inactive is not None:
            return schema.rest.CheckinResponse(
                success=False,
                detail=schema.rest.CheckinErrorDetail(reason=inactive),
            )

        is_test = 1 if event.mode == schema.enum.EventMode.TEST else 0
        participant_title = participant.title
        participant_name = participant.name
        participant_id = participant.id

    checked_in_at = _insert_attendance(event_id, participant_id, "email", is_test)
    if checked_in_at is None:
        return schema.rest.CheckinResponse(
            success=False,
            detail=schema.rest.CheckinErrorDetail(reason="Already checked in"),
        )

    _emit_attendance(
        event_id,
        participant_id,
        participant_title,
        participant_name,
        "email",
        checked_in_at,
    )

    return schema.rest.CheckinResponse(
        success=True,
        detail=schema.rest.CheckinSuccessDetail(
            title=participant_title,
            name=participant_name,
        ),
    )


def checkin_manual(
    event_id: uuid.UUID, participant_id: uuid.UUID
) -> schema.rest.CheckinResponse:
    try:
        info = _lookup_participant_for_checkin(event_id, participant_id)
    except fastapi.HTTPException as e:
        return schema.rest.CheckinResponse(
            success=False, detail=schema.rest.CheckinErrorDetail(reason=str(e.detail))
        )

    is_test = 1 if info.event_mode == schema.enum.EventMode.TEST else 0
    checked_in_at = _insert_attendance(event_id, participant_id, "manual", is_test)
    if checked_in_at is None:
        return schema.rest.CheckinResponse(
            success=False,
            detail=schema.rest.CheckinErrorDetail(
                reason="Participant is already checked in"
            ),
        )

    _emit_attendance(
        event_id,
        participant_id,
        info.participant_title,
        info.participant_name,
        "manual",
        checked_in_at,
    )

    return schema.rest.CheckinResponse(
        success=True,
        detail=schema.rest.CheckinSuccessDetail(
            title=info.participant_title,
            name=info.participant_name,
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
    event_id: uuid.UUID, participant_id: uuid.UUID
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
            raise fastapi.HTTPException(status_code=404, detail="Event not found")

        if event.mode == schema.enum.EventMode.DISABLED:
            raise fastapi.HTTPException(
                status_code=422, detail="Event check-in is not active"
            )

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
            raise fastapi.HTTPException(status_code=404, detail="Participant not found")

        already_checked_in = (
            session.execute(
                select(schema.orm.AttendanceLog).where(
                    schema.orm.AttendanceLog.event_id == event_id,
                    schema.orm.AttendanceLog.participant_id == participant_id,
                )
            )
            .scalars()
            .first()
            is not None
        )
        if already_checked_in:
            raise fastapi.HTTPException(
                status_code=422, detail="Participant is already checked in"
            )

        inactive = _inactive_reason(participant.activated)
        if inactive is not None:
            raise fastapi.HTTPException(status_code=422, detail=inactive)

        return schema.service.CheckinInfo(
            event_mode=schema.enum.EventMode(event.mode),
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
        raise fastapi.HTTPException(
            status_code=422,
            detail="No kiosk is currently connected for this event",
        )

    return schema.rest.AssistedCheckinResponse(success=True)
