import uuid

from sqlalchemy import select, update

import config
import schema.orm
import schema.rest
import service.db
import service.email


def get_email_settings(event_id: uuid.UUID) -> schema.rest.EmailSettingsResponse | None:
    with service.db.get_session() as session:
        row = session.execute(
            select(
                schema.orm.Event.email_subject,
                schema.orm.Event.email_sender_name,
                schema.orm.Event.email_on_admission,
            ).where(schema.orm.Event.id == event_id)
        ).first()
        if row is None:
            return None
        result = schema.rest.EmailSettingsResponse(
            subject=row.email_subject,
            sender_name=row.email_sender_name,
            email_on_admission=row.email_on_admission,
        )
    cfg = config.get_config()
    sender_name = service.email.resolve_sender_name(
        result.sender_name, cfg.app.organization_name
    )
    from_header, from_error = service.email.resolve_from(
        cfg.email_smtp.from_address, cfg.email_smtp.username, sender_name
    )
    return result.model_copy(
        update={"from_header": from_header, "from_error": from_error}
    )


def update_email_settings(
    event_id: uuid.UUID, settings: schema.rest.EmailSettingsRequest
) -> bool:
    with service.db.get_session() as session:
        result = session.execute(
            update(schema.orm.Event)
            .where(schema.orm.Event.id == event_id)
            .values(
                email_subject=settings.subject,
                email_sender_name=settings.sender_name,
                email_on_admission=settings.email_on_admission,
            )
        )
        return result.rowcount > 0  # type: ignore[attr-defined]
