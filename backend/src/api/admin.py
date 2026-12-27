import logging
import uuid

import fastapi
import fastapi.responses

import schema.rest
import service.companion_stream
import service.events

logger = logging.getLogger(__name__)

comp_mgr = service.companion_stream.companion_stream_manager
router = fastapi.APIRouter(prefix="/admin", tags=["Admin"])


@router.get("/events/{event_id}/companion/token")
def get_companion_token(event_id: uuid.UUID) -> schema.rest.CompanionTokenResponse:
    token = service.events.get_companion_token(event_id)
    if token is None:
        raise fastapi.HTTPException(404, "Event not found")
    return schema.rest.CompanionTokenResponse(token=token)


@router.post("/events/{event_id}/companion/rotate")
def rotate_companion_token(event_id: uuid.UUID) -> schema.rest.CompanionTokenResponse:
    new_token = service.events.rotate_companion_token(event_id)
    if new_token is None:
        raise fastapi.HTTPException(404, "Event not found")
    # Close connected companion streams immediately; the heartbeat re-verify
    # in the stream loop is the backstop.
    comp_mgr.close_all(event_id)
    return schema.rest.CompanionTokenResponse(token=new_token)


@router.get("/events/{event_id}/kiosk/message")
def get_kiosk_message(event_id: uuid.UUID) -> schema.rest.KioskMessageResponse:
    msg = service.events.get_kiosk_message(event_id) or ""
    return schema.rest.KioskMessageResponse(message=msg)


@router.put("/events/{event_id}/kiosk/message")
def set_kiosk_message(
    event_id: uuid.UUID, payload: schema.rest.KioskMessageRequest
) -> schema.rest.KioskMessageResponse:
    if len(payload.message) > 280:
        raise fastapi.HTTPException(400, "Message too long (max 280 chars)")
    ok = service.events.set_kiosk_message(event_id, payload.message)
    if not ok:
        raise fastapi.HTTPException(404, "Event not found")
    # The kiosk shows this message on its welcome screen.
    service.companion_stream.send_kiosk_refresh(event_id)
    return schema.rest.KioskMessageResponse(message=payload.message)


@router.post("/events/{event_id}/companion/refresh")
def refresh_companions(event_id: uuid.UUID) -> dict:
    # Send refresh command to all
    service.companion_stream.send_kiosk_refresh(event_id)
    return {"ok": True}


@router.post("/events/{event_id}/companion/close-kiosks")
def close_kiosks(event_id: uuid.UUID) -> dict:
    sent = service.companion_stream.send_kiosk_command(event_id, "CLOSE")
    return {"ok": True, "sent": sent}
