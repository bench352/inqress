import uuid
import zoneinfo

import fastapi
import fastapi.responses

import api.utils
import schema.rest
import schema.sse
import service.attributes
import service.companion_stream
import service.errors
import service.events
import service.filenames
import service.job_registry
import service.participants
import service.ring_for_help
import service.sessions
import service.ticket

router = fastapi.APIRouter(prefix="/events", tags=["Events"])


@router.get("")
def list_events() -> list[schema.rest.EventResponse]:
    return service.events.list_events()


@router.post("", status_code=fastapi.status.HTTP_201_CREATED)
def create_event(payload: schema.rest.EventCreate) -> schema.rest.EventResponse:
    return service.events.create_event(payload)


@router.get("/{event_id}")
def get_event(event_id: uuid.UUID) -> schema.rest.EventResponse:
    event = service.events.get_event(event_id)
    if event is None:
        raise fastapi.HTTPException(
            status_code=fastapi.status.HTTP_404_NOT_FOUND, detail="Event not found"
        )
    return event


@router.put("/{event_id}")
def update_event(
    event_id: uuid.UUID, payload: schema.rest.EventPut
) -> schema.rest.EventResponse:
    event = service.events.update_event(event_id, payload)
    if event is None:
        raise fastapi.HTTPException(
            status_code=fastapi.status.HTTP_404_NOT_FOUND, detail="Event not found"
        )
    # The kiosk renders the event name, so it needs to reload to pick it up.
    service.companion_stream.send_kiosk_refresh(event_id)
    return event


@router.put("/{event_id}/mode")
def update_event_mode(
    event_id: uuid.UUID, payload: schema.rest.EventModeUpdate
) -> schema.rest.EventResponse:
    event = service.events.update_event_mode(event_id, payload.mode)
    if event is None:
        raise fastapi.HTTPException(
            status_code=fastapi.status.HTTP_404_NOT_FOUND, detail="Event not found"
        )
    service.companion_stream.companion_stream_manager.send(
        event_id,
        schema.sse.SseEvent[schema.sse.ChangeModeData](
            event_type=schema.sse.SseEventType.CHANGE_MODE,
            type=schema.sse.SseType.COMMAND,
            data=schema.sse.ChangeModeData(value=payload.mode),
        ),
        sticky=True,
    )
    return event


@router.delete("/{event_id}")
def delete_event(event_id: uuid.UUID) -> schema.rest.EventResponse:
    deleted_event = service.events.delete_event(event_id)
    if deleted_event is None:
        raise fastapi.HTTPException(
            status_code=fastapi.status.HTTP_404_NOT_FOUND, detail="Event not found"
        )
    return deleted_event


@router.post(
    "/{event_id}/ringForHelp/dismiss",
    status_code=fastapi.status.HTTP_204_NO_CONTENT,
)
def dismiss_ring_for_help(event_id: uuid.UUID) -> fastapi.responses.Response:
    api.utils.check_event_exists(event_id)
    service.ring_for_help.dismiss(event_id)
    return fastapi.responses.Response(status_code=fastapi.status.HTTP_204_NO_CONTENT)


@router.get("/{event_id}/attributes")
def list_event_attributes(
    event_id: uuid.UUID,
) -> list[schema.rest.AttributeDefinition]:
    api.utils.check_event_exists(event_id)
    return service.attributes.list_attributes(event_id)


@router.put("/{event_id}/attributes")
def replace_event_attributes(
    event_id: uuid.UUID, payload: schema.rest.AttributesPut
) -> list[schema.rest.AttributeDefinition]:
    api.utils.check_event_exists(event_id)
    try:
        return service.attributes.replace_attributes(event_id, payload)
    except service.errors.DomainError as exc:
        raise api.utils.http_error(exc)


@router.get("/{event_id}/sessions")
def list_sessions(event_id: uuid.UUID) -> schema.rest.SessionListResponse:
    api.utils.check_event_exists(event_id)
    try:
        return service.sessions.list_sessions(event_id)
    except service.errors.DomainError as exc:
        raise api.utils.http_error(exc)


def _publish_active_session(
    event_id: uuid.UUID, result: schema.rest.SessionListResponse
) -> None:
    active = next(
        session for session in result.sessions if session.id == result.active_session_id
    )
    service.companion_stream.publish_active_session(
        event_id, str(active.id), active.name
    )


@router.put("/{event_id}/sessions")
def save_sessions(
    event_id: uuid.UUID, payload: schema.rest.SessionsPut
) -> schema.rest.SessionListResponse:
    api.utils.check_event_exists(event_id)
    try:
        result = service.sessions.save_sessions(event_id, payload)
    except service.errors.DomainError as exc:
        raise api.utils.http_error(exc)
    _publish_active_session(event_id, result)
    return result


@router.put("/{event_id}/sessions/active")
def set_active_session(
    event_id: uuid.UUID, payload: schema.rest.ActiveSessionUpdate
) -> schema.rest.SessionListResponse:
    api.utils.check_event_exists(event_id)
    try:
        result = service.sessions.set_active_session(event_id, payload.session_id)
    except service.errors.DomainError as exc:
        raise api.utils.http_error(exc)
    _publish_active_session(event_id, result)
    return result


@router.get("/{event_id}/emailTemplate")
def get_email_template(event_id: uuid.UUID) -> schema.rest.EmailTemplateResponse:
    result = service.events.get_email_template(event_id)
    if result is None:
        raise fastapi.HTTPException(
            status_code=fastapi.status.HTTP_404_NOT_FOUND, detail="Event not found"
        )
    return result


@router.put("/{event_id}/emailTemplate", status_code=fastapi.status.HTTP_204_NO_CONTENT)
def update_email_template(
    event_id: uuid.UUID, payload: schema.rest.EmailTemplateRequest
) -> fastapi.responses.Response:
    updated = service.events.update_email_template(event_id, payload.text)
    if not updated:
        raise fastapi.HTTPException(
            status_code=fastapi.status.HTTP_404_NOT_FOUND, detail="Event not found"
        )
    return fastapi.responses.Response(status_code=fastapi.status.HTTP_204_NO_CONTENT)


@router.get("/{event_id}/accentColor")
def get_accent_color(event_id: uuid.UUID) -> schema.rest.AccentColorResponse:
    color = service.events.get_accent_color(event_id)
    if color is None:
        raise fastapi.HTTPException(
            status_code=fastapi.status.HTTP_404_NOT_FOUND, detail="Event not found"
        )
    return schema.rest.AccentColorResponse(color_code=color)


@router.put("/{event_id}/accentColor", status_code=fastapi.status.HTTP_204_NO_CONTENT)
def set_accent_color(
    event_id: uuid.UUID, payload: schema.rest.AccentColorRequest
) -> fastapi.responses.Response:
    updated = service.events.set_accent_color(event_id, payload.color_code)
    if not updated:
        raise fastapi.HTTPException(
            status_code=fastapi.status.HTTP_404_NOT_FOUND, detail="Event not found"
        )

    service.companion_stream.send_kiosk_refresh(event_id)
    return fastapi.responses.Response(status_code=fastapi.status.HTTP_204_NO_CONTENT)


@router.post("/{event_id}/ticketImages", status_code=fastapi.status.HTTP_202_ACCEPTED)
def start_ticket_images_export(
    event_id: uuid.UUID, background_tasks: fastapi.BackgroundTasks
) -> fastapi.responses.Response:
    if not service.job_registry.job_registry.mark_job_active(event_id, "ticket_zip"):
        raise fastapi.HTTPException(
            status_code=fastapi.status.HTTP_409_CONFLICT,
            detail="A ticket export is already running for this event",
        )
    background_tasks.add_task(service.ticket.export_zip_and_notify, event_id)
    return fastapi.responses.Response(status_code=fastapi.status.HTTP_202_ACCEPTED)


@router.get("/{event_id}/ticketImages/{download_id}")
def download_ticket_images(
    event_id: uuid.UUID,
    download_id: uuid.UUID,
) -> fastapi.responses.FileResponse:
    archive_path = service.ticket.get_ticket_zip(event_id, download_id)
    if archive_path is None:
        raise fastapi.HTTPException(
            status_code=fastapi.status.HTTP_404_NOT_FOUND,
            detail="Export not found or expired",
        )
    # The file stays until its timer expires, so a failed download can be retried.
    return fastapi.responses.FileResponse(
        archive_path,
        media_type="application/zip",
        headers={
            "Content-Disposition": service.filenames.attachment_disposition(
                "tickets.zip"
            )
        },
    )


@router.get("/{event_id}/attendance")
def export_attendance(
    event_id: uuid.UUID,
    timezone: str = fastapi.Query(..., max_length=64),
) -> fastapi.responses.Response:
    api.utils.check_event_exists(event_id)
    try:
        zone = zoneinfo.ZoneInfo(timezone)
    except zoneinfo.ZoneInfoNotFoundError, ValueError:
        raise fastapi.HTTPException(
            status_code=fastapi.status.HTTP_400_BAD_REQUEST,
            detail="Unknown timezone",
        )
    try:
        body = service.participants.attendance_csv(event_id, zone)
    except service.errors.DomainError as exc:
        raise api.utils.http_error(exc)
    return fastapi.responses.Response(
        content=body,
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": service.filenames.attachment_disposition(
                "attendance.csv"
            )
        },
    )


@router.get("/{event_id}/participants/{participant_id}/ticketImage")
def export_single_ticket_image(
    event_id: uuid.UUID,
    participant_id: uuid.UUID,
) -> fastapi.responses.Response:
    try:
        img_bytes, safe_name = service.ticket.generate_single_ticket_image(
            event_id, participant_id
        )
    except ValueError as e:
        raise fastapi.HTTPException(
            status_code=fastapi.status.HTTP_404_NOT_FOUND,
            detail=str(e),
        )
    filename = f"{safe_name} - {participant_id}.png"
    return fastapi.responses.Response(
        content=img_bytes.getvalue(),
        media_type="image/png",
        headers={
            "Content-Disposition": service.filenames.attachment_disposition(filename)
        },
    )
