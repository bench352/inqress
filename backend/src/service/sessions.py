import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

import schema.orm
import service.errors

ADMISSION_SESSION_NAME = "Admission"


def active_session_id(event_id: uuid.UUID, session: Session) -> uuid.UUID:
    """The session check-ins write to. Until sessions are configurable, it is the only one."""
    session_id = session.execute(
        select(schema.orm.EventSession.id).where(
            schema.orm.EventSession.event_id == event_id
        )
    ).scalar_one_or_none()
    if session_id is None:
        raise service.errors.NotFound("Event has no session")
    return session_id
