import math
import secrets
import threading
import time
import uuid

from sqlalchemy import and_, delete, func, insert, or_, select, update
from sqlalchemy.orm import Session

import config
import schema.enum
import schema.orm
import schema.rest
import schema.sse
import service.attributes
import service.checkin
import service.companion_stream
import service.db
import service.errors
import service.event_stream
import service.normalize
import service.participants
import service.sessions
import service.ticket

_CODE_MAX_MISSES = 5
_CODE_PAUSE_SECONDS = 30.0

# event_id -> (misses since last success, pause end on the monotonic clock)
_code_guard: dict[uuid.UUID, tuple[int, float | None]] = {}
_code_guard_lock = threading.Lock()
_accept_lock = threading.Lock()


def _text(value: str | None) -> str | None:
    if value is None or not value.strip():
        return None
    return value.strip()


def get_form(event_id: uuid.UUID) -> schema.rest.WalkInFormResponse:
    with service.db.get_session() as session:
        row = session.execute(
            select(
                schema.orm.Event.name,
                schema.orm.Event.walk_in_enabled,
                schema.orm.Event.mode,
            ).where(schema.orm.Event.id == event_id)
        ).first()
        if row is None:
            raise service.errors.NotFound("Event not found")
        name, enabled, mode = row
        active = service.sessions.active_session(event_id, session)
        attributes = session.execute(
            select(
                schema.orm.EventAttribute.id,
                schema.orm.EventAttribute.name,
            )
            .where(
                schema.orm.EventAttribute.event_id == event_id,
                schema.orm.EventAttribute.ask_on_walk_in.is_(True),
            )
            .order_by(schema.orm.EventAttribute.position)
        ).all()
        return schema.rest.WalkInFormResponse(
            event_name=name,
            session_name=active.name,
            session_date=active.date,
            open=bool(enabled) and mode == schema.enum.EventMode.LIVE,
            attributes=[
                schema.rest.WalkInFormAttribute(id=attribute_id, name=attribute_name)
                for attribute_id, attribute_name in attributes
            ],
        )


def _duplicate(
    session: Session,
    event_id: uuid.UUID,
    email: str | None,
    raw_phone: str | None,
    phone_info: tuple[str, str] | None,
) -> bool:
    clauses = []
    if email is not None:
        clauses.append(func.lower(schema.orm.Participant.email) == email.lower())
    if raw_phone is not None:
        clauses.append(schema.orm.Participant.raw_phone == raw_phone)
    if phone_info is not None:
        country_code, phone = phone_info
        clauses.append(
            and_(
                schema.orm.Participant.country_code == country_code,
                schema.orm.Participant.phone == phone,
            )
        )
    if not clauses:
        return False
    found = session.execute(
        select(schema.orm.Participant.id)
        .where(schema.orm.Participant.event_id == event_id, or_(*clauses))
        .limit(1)
    ).first()
    return found is not None


def _new_code(session: Session, event_id: uuid.UUID) -> str:
    for _ in range(8):
        code = f"{secrets.randbelow(1_000_000):06d}"
        taken = session.execute(
            select(schema.orm.Participant.id)
            .where(
                schema.orm.Participant.event_id == event_id,
                schema.orm.Participant.walk_in_code == code,
            )
            .limit(1)
        ).first()
        if taken is None:
            return code
    raise service.errors.DomainError("Could not assign a code.")


def create_signup(
    event_id: uuid.UUID, payload: schema.rest.WalkInSignupRequest
) -> schema.rest.WalkInCodeResponse:
    name = _text(payload.name)
    if name is None:
        raise service.errors.Validation("Enter a name.")
    title = _text(payload.title)
    email = _text(payload.email)
    raw_phone = _text(payload.phone)
    if email is None:
        raise service.errors.Validation("Enter an email.")
    local, _, domain = email.partition("@")
    if not local or not domain or "@" in domain:
        raise service.errors.Validation("Enter an email.")

    default_region = config.get_config().app.default_country_code
    phone_info = service.normalize.parse_phone(raw_phone, default_region)
    if raw_phone is not None and phone_info is None:
        raise service.errors.Validation(
            "Make sure you put in the correct phone number."
        )

    with service.db.get_session() as session:
        row = session.execute(
            select(
                schema.orm.Event.name,
                schema.orm.Event.walk_in_enabled,
                schema.orm.Event.mode,
                schema.orm.Event.paseto_private_key,
            ).where(schema.orm.Event.id == event_id)
        ).first()
        if row is None:
            raise service.errors.NotFound("Event not found")
        event_name, enabled, mode, private_pem = row
        if not enabled or mode != schema.enum.EventMode.LIVE:
            raise service.errors.Forbidden("This form is closed.")
        active = service.sessions.active_session(event_id, session)
        # shortcut: two submits of the same email in one moment can both insert, upgrade with a unique index if that shows up
        if _duplicate(session, event_id, email, raw_phone, phone_info):
            raise service.errors.Conflict("Please ask reception for help.")
        asked_ids = set(
            session.execute(
                select(schema.orm.EventAttribute.id).where(
                    schema.orm.EventAttribute.event_id == event_id,
                    schema.orm.EventAttribute.ask_on_walk_in.is_(True),
                )
            ).scalars()
        )

        country_code, phone = phone_info if phone_info else (None, None)
        participant_id = uuid.uuid4()
        code = _new_code(session, event_id)
        token = service.ticket.generate_ticket(
            service.ticket.paseto_key(private_pem),
            event_id,
            participant_id,
        )
        session.execute(
            insert(schema.orm.Participant).values(
                id=participant_id,
                event_id=event_id,
                title=title,
                name=name,
                email=email,
                raw_phone=raw_phone,
                country_code=country_code,
                phone=phone,
                ticket_token=token,
                is_ticket_delivered=False,
                activated=None,
                detached=False,
                walk_in_code=code,
                walk_in_waiting=False,
            )
        )
        service.attributes.write_mapped(
            session,
            event_id,
            participant_id,
            [
                (attribute.id, attribute.value)
                for attribute in payload.attributes
                if attribute.id in asked_ids
            ],
        )

    service.event_stream.event_stream_manager.send(
        event_id,
        schema.sse.SseEvent[schema.sse.WalkInWaitingData](
            event_type=schema.sse.SseEventType.WALK_IN_SIGNUP,
            type=schema.sse.SseType.NOTIFICATION,
            data=schema.sse.WalkInWaitingData(participant_id=str(participant_id)),
        ),
    )
    return schema.rest.WalkInCodeResponse(
        event_name=event_name,
        session_name=active.name,
        session_date=active.date,
        code=code,
    )


def _pause_remaining(event_id: uuid.UUID) -> int | None:
    now = time.monotonic()
    with _code_guard_lock:
        state = _code_guard.get(event_id)
        if state is None:
            return None
        _misses, pause_until = state
        if pause_until is None:
            return None
        if now >= pause_until:
            _code_guard.pop(event_id, None)
            return None
        return max(math.ceil(pause_until - now), 1)


def _record_miss(event_id: uuid.UUID) -> None:
    now = time.monotonic()
    with _code_guard_lock:
        misses, pause_until = _code_guard.get(event_id, (0, None))
        if pause_until is not None and now < pause_until:
            return
        if pause_until is not None:
            misses, pause_until = 0, None
        misses += 1
        if misses >= _CODE_MAX_MISSES:
            _code_guard[event_id] = (0, now + _CODE_PAUSE_SECONDS)
        else:
            _code_guard[event_id] = (misses, None)


def _clear_misses(event_id: uuid.UUID) -> None:
    with _code_guard_lock:
        _code_guard.pop(event_id, None)


def accept_code(event_id: uuid.UUID, code: str) -> schema.rest.WalkInAcceptResponse:
    retry_after = _pause_remaining(event_id)
    if retry_after is not None:
        raise service.errors.TooManyAttempts("Too many attempts", retry_after)

    guest: schema.rest.WalkInGuest | None = None
    # shortcut: in-process lock fits the single uvicorn process (main.py); use an
    # atomic conditional UPDATE or a DB constraint if workers ever > 1.
    with _accept_lock, service.db.get_session() as session:
        event = session.execute(
            select(
                schema.orm.Event.walk_in_enabled,
                schema.orm.Event.mode,
            ).where(schema.orm.Event.id == event_id)
        ).first()
        if event is None:
            raise service.errors.NotFound("Event not found")
        enabled, mode = event
        if not enabled or mode != schema.enum.EventMode.LIVE:
            raise service.errors.Forbidden("Walk-in is closed.")
        row = session.execute(
            select(
                schema.orm.Participant.id,
                schema.orm.Participant.title,
                schema.orm.Participant.name,
                schema.orm.Participant.walk_in_waiting,
            ).where(
                schema.orm.Participant.event_id == event_id,
                schema.orm.Participant.walk_in_code == code.strip(),
                # An admitted guest's code is a miss: they cannot re-enter the wait.
                ~select(schema.orm.AttendanceLog.id)
                .where(
                    schema.orm.AttendanceLog.event_id == event_id,
                    schema.orm.AttendanceLog.participant_id
                    == schema.orm.Participant.id,
                )
                .exists(),
            )
        ).first()
        if row is not None:
            participant_id, title, name, already_waiting = row
            if not already_waiting:
                # One active wait per event: a second guest must wait their turn.
                busy = session.execute(
                    select(schema.orm.Participant.id)
                    .where(
                        schema.orm.Participant.event_id == event_id,
                        schema.orm.Participant.walk_in_waiting.is_(True),
                        schema.orm.Participant.id != participant_id,
                    )
                    .limit(1)
                ).first()
                if busy is not None:
                    raise service.errors.Conflict("Reception is busy. Please wait.")
                session.execute(
                    update(schema.orm.Participant)
                    .where(schema.orm.Participant.id == participant_id)
                    .values(walk_in_waiting=True)
                )
            guest = schema.rest.WalkInGuest(
                participant_id=participant_id, title=title, name=name
            )

    if guest is None:
        _record_miss(event_id)
        return schema.rest.WalkInAcceptResponse(guest=None)

    _clear_misses(event_id)
    service.event_stream.event_stream_manager.send(
        event_id,
        schema.sse.SseEvent[schema.sse.WalkInWaitingData](
            event_type=schema.sse.SseEventType.WALK_IN_WAITING,
            type=schema.sse.SseType.NOTIFICATION,
            data=schema.sse.WalkInWaitingData(participant_id=str(guest.participant_id)),
        ),
    )
    return schema.rest.WalkInAcceptResponse(guest=guest)


def get_waiting_guest(event_id: uuid.UUID) -> schema.rest.WalkInAcceptResponse:
    with service.db.get_session() as session:
        row = session.execute(
            select(
                schema.orm.Participant.id,
                schema.orm.Participant.title,
                schema.orm.Participant.name,
            )
            .where(
                schema.orm.Participant.event_id == event_id,
                schema.orm.Participant.walk_in_waiting.is_(True),
            )
            .limit(1)
        ).first()
    if row is None:
        return schema.rest.WalkInAcceptResponse(guest=None)
    participant_id, title, name = row
    return schema.rest.WalkInAcceptResponse(
        guest=schema.rest.WalkInGuest(
            participant_id=participant_id, title=title, name=name
        )
    )


def cancel_wait(event_id: uuid.UUID, participant_id: uuid.UUID) -> None:
    with service.db.get_session() as session:
        session.execute(
            update(schema.orm.Participant)
            .where(
                schema.orm.Participant.event_id == event_id,
                schema.orm.Participant.id == participant_id,
            )
            .values(walk_in_waiting=False)
        )
    service.participants.notify_participant_changed(
        event_id, participant_id, walk_in_waiting=False
    )


def _send_clear_walk_in(event_id: uuid.UUID, participant_id: uuid.UUID) -> None:
    service.companion_stream.companion_stream_manager.send(
        event_id,
        schema.sse.SseEvent[schema.sse.ControlCommandData](
            event_type=schema.sse.SseEventType.CONTROL,
            type=schema.sse.SseType.COMMAND,
            data=schema.sse.ControlCommandData(
                command="CLEAR_WALK_IN",
                params={"participantId": str(participant_id)},
            ),
        ),
        modes={"kiosk"},
    )


def admit(event_id: uuid.UUID, participant_id: uuid.UUID) -> bool:
    """Admit a waiting guest. Returns whether the event was Live (ticket email due)."""
    with service.db.get_session() as session:
        row = session.execute(
            select(schema.orm.Participant, schema.orm.Event.mode)
            .join(
                schema.orm.Event,
                schema.orm.Event.id == schema.orm.Participant.event_id,
            )
            .where(
                schema.orm.Participant.event_id == event_id,
                schema.orm.Participant.id == participant_id,
            )
        ).first()
        if row is None:
            raise service.errors.NotFound("Participant not found")
        participant, mode = row
        if not participant.walk_in_waiting:
            raise service.errors.Validation("This guest is not waiting at a kiosk.")
        if mode == schema.enum.EventMode.DISABLED:
            raise service.errors.Validation("Event check-in is not active")
        is_test = 1 if mode == schema.enum.EventMode.TEST else 0
        title, name = participant.title, participant.name
        target = service.sessions.active_session(event_id, session)
        session.execute(
            update(schema.orm.Participant)
            .where(
                schema.orm.Participant.event_id == event_id,
                schema.orm.Participant.id == participant_id,
            )
            .values(activated=True, walk_in_waiting=False, walk_in_code=None)
        )
        checked_in_at = service.checkin.insert_attendance(
            event_id,
            participant_id,
            "walk-in",
            is_test,
            target.id,
            session=session,
        )
        if checked_in_at is None:
            raise service.errors.Validation(
                service.checkin.already_checked_in_reason(target.name)
            )

    service.checkin.emit_attendance(
        event_id, participant_id, title, name, "walk-in", checked_in_at, target.id
    )
    service.participants.notify_participant_changed(
        event_id, participant_id, activated=True, walk_in_waiting=False
    )
    return mode == schema.enum.EventMode.LIVE


def dismiss(event_id: uuid.UUID, participant_id: uuid.UUID) -> None:
    cancel_wait(event_id, participant_id)
    _send_clear_walk_in(event_id, participant_id)


def remove(event_id: uuid.UUID, participant_id: uuid.UUID) -> None:
    with service.db.get_session() as session:
        row = session.execute(
            select(
                schema.orm.Participant.walk_in_waiting,
                schema.orm.Participant.managed_by_data_source_id,
            ).where(
                schema.orm.Participant.event_id == event_id,
                schema.orm.Participant.id == participant_id,
                schema.orm.Participant.walk_in_code.is_not(None),
            )
        ).first()
        if row is None:
            raise service.errors.NotFound("Walk-in guest not found")
        was_waiting, managed_by = row
        if managed_by is not None:
            raise service.errors.Conflict(
                "Some participants are managed by a data source and cannot be deleted."
            )
        session.execute(
            delete(schema.orm.Participant).where(
                schema.orm.Participant.event_id == event_id,
                schema.orm.Participant.id == participant_id,
            )
        )
    service.participants.notify_participant_changed(event_id, participant_id)
    if was_waiting:
        _send_clear_walk_in(event_id, participant_id)
