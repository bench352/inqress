import secrets
import threading
import time
import uuid
from typing import NoReturn

import fastapi
from sqlalchemy import and_, func, insert, or_, select
from sqlalchemy.orm import Session

import config
import schema.enum
import schema.orm
import schema.rest
import service.db
import service.participants
import service.ticket

# shortcut: cap is per process and resets on restart, upgrade if the hour must survive a restart
_CAP = 30
_WINDOW_SECONDS = 3600.0
_creates: dict[uuid.UUID, list[float]] = {}
_creates_lock = threading.Lock()


def _text(value: str | None) -> str | None:
    if value is None or not value.strip():
        return None
    return value.strip()


def _take_slot(event_id: uuid.UUID) -> float | None:
    now = time.monotonic()
    with _creates_lock:
        stamps = [
            stamp
            for stamp in _creates.get(event_id, [])
            if now - stamp < _WINDOW_SECONDS
        ]
        if len(stamps) >= _CAP:
            _creates[event_id] = stamps
            return None
        stamps.append(now)
        _creates[event_id] = stamps
        return now


def _release_slot(event_id: uuid.UUID, stamp: float) -> None:
    with _creates_lock:
        stamps = _creates.get(event_id)
        if not stamps:
            return
        try:
            stamps.remove(stamp)
        except ValueError:
            return
        if not stamps:
            del _creates[event_id]


def _reject(status_code: int, detail: str) -> NoReturn:
    raise fastapi.HTTPException(status_code=status_code, detail=detail)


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
            _reject(fastapi.status.HTTP_404_NOT_FOUND, "Event not found")
        name, enabled, mode = row
        return schema.rest.WalkInFormResponse(
            event_name=name,
            open=bool(enabled) and mode == schema.enum.EventMode.LIVE,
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
    _reject(
        fastapi.status.HTTP_500_INTERNAL_SERVER_ERROR,
        "Could not assign a code.",
    )


def create_signup(
    event_id: uuid.UUID, payload: schema.rest.WalkInSignupRequest
) -> schema.rest.WalkInCodeResponse:
    name = _text(payload.name)
    if name is None:
        _reject(fastapi.status.HTTP_400_BAD_REQUEST, "Enter a name.")
    title = _text(payload.title)
    email = _text(payload.email)
    raw_phone = _text(payload.phone)
    if email is None and raw_phone is None:
        _reject(fastapi.status.HTTP_400_BAD_REQUEST, "Enter a phone or an email.")

    default_region = config.get_config().app.default_country_code
    phone_info = service.participants._parse_phone(raw_phone, default_region)
    if raw_phone is not None and phone_info is None:
        _reject(
            fastapi.status.HTTP_400_BAD_REQUEST, "That phone number could not be read."
        )

    stamp = _take_slot(event_id)
    if stamp is None:
        _reject(
            fastapi.status.HTTP_429_TOO_MANY_REQUESTS,
            "Too many signups. Try again later.",
        )

    try:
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
                _reject(fastapi.status.HTTP_404_NOT_FOUND, "Event not found")
            event_name, enabled, mode, private_pem = row
            if not enabled or mode != schema.enum.EventMode.LIVE:
                _reject(fastapi.status.HTTP_403_FORBIDDEN, "This form is closed.")
            # shortcut: two submits of the same email in one moment can both insert, upgrade with a unique index if that shows up
            if _duplicate(session, event_id, email, raw_phone, phone_info):
                _reject(fastapi.status.HTTP_409_CONFLICT, "Please see reception.")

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
            return schema.rest.WalkInCodeResponse(event_name=event_name, code=code)
    except Exception:
        _release_slot(event_id, stamp)
        raise
