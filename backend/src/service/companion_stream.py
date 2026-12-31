import uuid

import schema.sse
import service.db
import service.errors
import service.event_stream
import service.sessions

companion_stream_manager = service.event_stream.StreamBus(
    sticky_policy=service.event_stream.StickyPolicy.UNTIL_LAST_UNSUBSCRIBE
)


def active_session_event(event_id: uuid.UUID) -> schema.sse.SseEvent | None:
    """The current active session as a sticky companion frame, or None."""
    with service.db.get_session() as session:
        try:
            active = service.sessions.active_session(event_id, session)
        except service.errors.NotFound:
            return None
    return schema.sse.SseEvent[schema.sse.ActiveSessionData](
        event_type=schema.sse.SseEventType.CHANGE_SESSION,
        type=schema.sse.SseType.COMMAND,
        data=schema.sse.ActiveSessionData(session_id=str(active.id), name=active.name),
    )


def publish_active_session(event_id: uuid.UUID, session_id: str, name: str) -> None:
    """Send the active session to both companion modes."""
    event = schema.sse.SseEvent[schema.sse.ActiveSessionData](
        event_type=schema.sse.SseEventType.CHANGE_SESSION,
        type=schema.sse.SseType.COMMAND,
        data=schema.sse.ActiveSessionData(session_id=session_id, name=name),
    )
    companion_stream_manager.send(event_id, event, sticky=True)


def send_kiosk_command(
    event_id: uuid.UUID, command: str, params: dict | None = None
) -> int:
    """Send a control command to every connected kiosk of the event."""
    return companion_stream_manager.send(
        event_id,
        schema.sse.SseEvent[schema.sse.ControlCommandData](
            event_type=schema.sse.SseEventType.CONTROL,
            type=schema.sse.SseType.COMMAND,
            data=schema.sse.ControlCommandData(command=command, params=params or {}),
        ),
        modes={"kiosk"},
    )


def send_kiosk_refresh(event_id: uuid.UUID) -> None:
    """Tell the event's kiosks to reload their data."""
    send_kiosk_command(event_id, "REFRESH")
