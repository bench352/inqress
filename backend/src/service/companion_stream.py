import uuid

import schema.sse
import service.event_stream

companion_stream_manager = service.event_stream.StreamBus(
    sticky_policy=service.event_stream.StickyPolicy.UNTIL_LAST_UNSUBSCRIBE
)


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
