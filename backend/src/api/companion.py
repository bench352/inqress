import asyncio
import logging
import secrets
import uuid
from collections.abc import AsyncIterator

import fastapi
import fastapi.responses
import fastapi.sse
from sqlalchemy import select

import api.utils
import config
import schema.orm
import schema.rest
import service.auth
import service.checkin
import service.companion_stream
import service.db
import service.errors
import service.events
import service.ring_for_help
import service.sessions
import service.uploads
import service.walk_in

logger = logging.getLogger(__name__)
manager = service.companion_stream.companion_stream_manager

router = fastapi.APIRouter(tags=["Companion"])


def _companion_dep(event_id: uuid.UUID, request: fastapi.Request) -> None:
    try:
        service.auth.verify_companion_for_event(event_id, request)
    except service.errors.Unauthorized as exc:
        raise api.utils.http_error(exc)


@router.post("/companion/session", status_code=fastapi.status.HTTP_200_OK)
def create_companion_session(
    payload: schema.rest.CompanionSessionRequest,
    response: fastapi.Response,
) -> schema.rest.CompanionSessionResponse:
    """Public exchange: given eventId + token, set HttpOnly companion cookie if valid."""
    with service.db.get_session() as db:
        row = db.execute(
            select(
                schema.orm.Event.id,
                schema.orm.Event.name,
                schema.orm.Event.companion_token,
            ).where(schema.orm.Event.id == payload.event_id)
        ).first()
        if row is None:
            raise fastapi.HTTPException(status_code=404, detail="Event not found")

        event_id, name, current_token = row
        if not current_token or not secrets.compare_digest(
            payload.token, current_token
        ):
            raise fastapi.HTTPException(status_code=401, detail="Invalid pairing token")

    # Valid: set cookie (raw token value)
    service.auth.set_companion_cookie(response, payload.token)
    return schema.rest.CompanionSessionResponse(event_id=event_id, name=name)


@router.get("/companion/session", status_code=fastapi.status.HTTP_200_OK)
def get_companion_session(
    request: fastapi.Request,
) -> schema.rest.CompanionSessionResponse:
    """Public: validate the companion cookie and return the paired event."""
    token = request.cookies.get(service.auth.get_companion_cookie_name())
    if not token:
        raise fastapi.HTTPException(status_code=401, detail="Invalid pairing token")

    with service.db.get_session() as db:
        row = db.execute(
            select(schema.orm.Event.id, schema.orm.Event.name).where(
                schema.orm.Event.companion_token == token
            )
        ).first()
    if row is None:
        raise fastapi.HTTPException(status_code=401, detail="Invalid pairing token")
    return schema.rest.CompanionSessionResponse(event_id=row[0], name=row[1])


@router.delete("/companion/session", status_code=fastapi.status.HTTP_204_NO_CONTENT)
def delete_companion_session(response: fastapi.Response) -> None:
    """Public: drop the companion cookie. Idempotent — no error when absent."""
    service.auth.clear_companion_cookie(response)


@router.get(
    "/events/{event_id}/companion/streams",
    response_class=fastapi.sse.EventSourceResponse,
)
async def companion_streams(
    event_id: uuid.UUID,
    request: fastapi.Request,
    mode: str = fastapi.Query(..., pattern="^(kiosk|scanner)$"),
) -> AsyncIterator[fastapi.sse.ServerSentEvent]:
    # Verify companion auth (raises 401, no login redirect)
    try:
        await asyncio.to_thread(
            service.auth.verify_companion_for_event, event_id, request
        )
    except service.errors.Unauthorized as exc:
        raise api.utils.http_error(exc)

    seed = await asyncio.to_thread(
        service.companion_stream.active_session_event, event_id
    )
    q: asyncio.Queue = manager.subscribe(event_id, mode, seed=seed)
    try:
        while True:
            try:
                event = await asyncio.wait_for(q.get(), timeout=15)
            except asyncio.TimeoutError:
                # heartbeat
                yield fastapi.sse.ServerSentEvent(data="{}")
                # Re-verify token on heartbeat (catches rotate)
                try:
                    await asyncio.to_thread(
                        service.auth.verify_companion_for_event, event_id, request
                    )
                except service.errors.Unauthorized:
                    break
                continue
            if event is None:
                # Sentinel from close_all (token rotate): end the stream.
                break
            yield fastapi.sse.ServerSentEvent(data=event.model_dump(by_alias=True))
    finally:
        manager.unsubscribe(event_id, q)


@router.get("/events/{event_id}/companion/boothImage")
def get_booth_image_companion(
    event_id: uuid.UUID, _auth: None = fastapi.Depends(_companion_dep)
) -> fastapi.responses.Response:
    result = service.events.get_booth_image(event_id)
    if result is None:
        raise fastapi.HTTPException(
            status_code=fastapi.status.HTTP_404_NOT_FOUND,
            detail="Booth image not found",
        )
    image_bytes, _stored_type = result
    media_type = service.uploads.sniff_image_type(image_bytes)
    if media_type is None:
        raise fastapi.HTTPException(
            status_code=fastapi.status.HTTP_404_NOT_FOUND,
            detail="Booth image not found",
        )
    return fastapi.responses.Response(
        content=image_bytes,
        media_type=media_type,
        headers={"X-Content-Type-Options": "nosniff"},
    )


@router.get("/events/{event_id}/companion/waitingImage")
def get_waiting_image_companion(
    event_id: uuid.UUID, _auth: None = fastapi.Depends(_companion_dep)
) -> fastapi.responses.Response:
    result = service.events.get_waiting_image(event_id)
    if result is None:
        raise fastapi.HTTPException(
            status_code=fastapi.status.HTTP_404_NOT_FOUND,
            detail="Waiting image not found",
        )
    image_bytes, _stored_type = result
    media_type = service.uploads.sniff_image_type(image_bytes)
    if media_type is None:
        raise fastapi.HTTPException(
            status_code=fastapi.status.HTTP_404_NOT_FOUND,
            detail="Waiting image not found",
        )
    return fastapi.responses.Response(
        content=image_bytes,
        media_type=media_type,
        headers={"X-Content-Type-Options": "nosniff"},
    )


@router.get("/events/{event_id}/companion/accentColor")
def get_accent_color_companion(
    event_id: uuid.UUID, _auth: None = fastapi.Depends(_companion_dep)
) -> schema.rest.AccentColorResponse:
    color = service.events.get_accent_color(event_id)
    if color is None:
        raise fastapi.HTTPException(404, "Event not found")
    return schema.rest.AccentColorResponse(color_code=color)


@router.get("/events/{event_id}/companion/phones/countryCodes")
def get_country_codes_companion(
    event_id: uuid.UUID, _auth: None = fastapi.Depends(_companion_dep)
) -> schema.rest.CountryCodesResponse:
    # reuse, even though name has phones
    return service.events.get_unique_country_codes(event_id)


@router.get("/events/{event_id}/companion/display")
def get_companion_display(event_id: uuid.UUID, request: fastapi.Request) -> dict:
    try:
        service.auth.verify_companion_for_event(event_id, request)
    except service.errors.Unauthorized as exc:
        raise api.utils.http_error(exc)
    ev = service.events.get_event(event_id)
    if ev is None:
        raise fastapi.HTTPException(404, "Event not found")
    msg = service.events.get_kiosk_message(event_id) or (
        "Please present your QR code to the receptionist."
    )
    walk_in = service.events.get_walk_in_settings(event_id)
    with service.db.get_session() as db:
        active = service.sessions.active_session(event_id, db)
    return {
        "eventName": ev.name,
        "kioskMessage": msg,
        "mode": ev.mode,
        "emailConfigured": bool(config.get_config().email_smtp.host),
        "walkInEnabled": bool(walk_in and walk_in.enabled),
        "sessionId": str(active.id),
        "sessionName": active.name,
    }


@router.post("/events/{event_id}/companion/scan")
def scan_ticket_companion(
    event_id: uuid.UUID,
    payload: schema.rest.ScanRequest,
    _auth: None = fastapi.Depends(_companion_dep),
) -> schema.rest.CheckinResponse:
    return service.checkin.scan_ticket(event_id, payload.ticket)


@router.post("/events/{event_id}/companion/walkIn/code")
def accept_walk_in_code_companion(
    event_id: uuid.UUID,
    payload: schema.rest.WalkInAcceptRequest,
    _auth: None = fastapi.Depends(_companion_dep),
) -> schema.rest.WalkInAcceptResponse:
    try:
        return service.walk_in.accept_code(event_id, payload.code)
    except service.errors.DomainError as exc:
        raise api.utils.http_error(exc)


@router.get("/events/{event_id}/companion/walkIn/waiting")
def get_walk_in_waiting_companion(
    event_id: uuid.UUID,
    _auth: None = fastapi.Depends(_companion_dep),
) -> schema.rest.WalkInAcceptResponse:
    return service.walk_in.get_waiting_guest(event_id)


@router.post(
    "/events/{event_id}/companion/walkIn/cancel",
    status_code=fastapi.status.HTTP_204_NO_CONTENT,
)
def cancel_walk_in_wait_companion(
    event_id: uuid.UUID,
    payload: schema.rest.WalkInCancelRequest,
    _auth: None = fastapi.Depends(_companion_dep),
) -> fastapi.responses.Response:
    service.walk_in.cancel_wait(event_id, payload.participant_id)
    return fastapi.responses.Response(status_code=fastapi.status.HTTP_204_NO_CONTENT)


@router.post("/events/{event_id}/companion/ringForHelp")
def ring_for_help_companion(
    event_id: uuid.UUID,
    _auth: None = fastapi.Depends(_companion_dep),
) -> schema.rest.RingForHelpResponse:
    try:
        return service.ring_for_help.start(event_id)
    except service.errors.DomainError as exc:
        raise api.utils.http_error(exc)


@router.post(
    "/events/{event_id}/companion/ringForHelp/end",
    status_code=fastapi.status.HTTP_204_NO_CONTENT,
)
def end_ring_for_help_companion(
    event_id: uuid.UUID,
    payload: schema.rest.RingForHelpEndRequest,
    _auth: None = fastapi.Depends(_companion_dep),
) -> fastapi.responses.Response:
    service.ring_for_help.end(
        event_id, cut_sound=payload.cut_sound, token=payload.token
    )
    return fastapi.responses.Response(status_code=fastapi.status.HTTP_204_NO_CONTENT)


@router.post("/events/{event_id}/companion/checkin/phone")
def checkin_by_phone_companion(
    event_id: uuid.UUID,
    payload: schema.rest.PhoneCheckinRequest,
    _auth: None = fastapi.Depends(_companion_dep),
) -> schema.rest.CheckinResponse:
    return service.checkin.checkin_by_phone(
        event_id, payload.country_code, payload.phone_no
    )


@router.post("/events/{event_id}/companion/checkin/email")
def checkin_by_email_companion(
    event_id: uuid.UUID,
    payload: schema.rest.EmailCheckinRequest,
    _auth: None = fastapi.Depends(_companion_dep),
) -> schema.rest.CheckinResponse:
    return service.checkin.checkin_by_email(event_id, payload.email)


@router.post("/events/{event_id}/companion/checkin/manual")
def checkin_manual_companion(
    event_id: uuid.UUID,
    payload: schema.rest.ManualCheckinRequest,
    _auth: None = fastapi.Depends(_companion_dep),
) -> schema.rest.CheckinResponse:
    return service.checkin.checkin_manual(event_id, payload.participant_id)
