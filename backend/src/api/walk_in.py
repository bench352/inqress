import uuid

import fastapi
import fastapi.responses

import api.utils
import schema.rest
import service.companion_stream
import service.email
import service.errors
import service.events
import service.walk_in

router = fastapi.APIRouter(prefix="/walkIn", tags=["Walk-in"])


@router.get("/{event_id}")
def get_walk_in_form(event_id: uuid.UUID) -> schema.rest.WalkInFormResponse:
    try:
        return service.walk_in.get_form(event_id)
    except service.errors.DomainError as exc:
        raise api.utils.http_error(
            exc, validation_status=fastapi.status.HTTP_400_BAD_REQUEST
        )


@router.post("/{event_id}")
def create_walk_in_signup(
    event_id: uuid.UUID, payload: schema.rest.WalkInSignupRequest
) -> schema.rest.WalkInCodeResponse:
    try:
        return service.walk_in.create_signup(event_id, payload)
    except service.errors.DomainError as exc:
        raise api.utils.http_error(
            exc, validation_status=fastapi.status.HTTP_400_BAD_REQUEST
        )


admin_router = fastapi.APIRouter(prefix="/events", tags=["Walk-in"])


@admin_router.get("/{event_id}/walkIn")
def get_walk_in_settings(event_id: uuid.UUID) -> schema.rest.WalkInSettingsResponse:
    result = service.events.get_walk_in_settings(event_id)
    if result is None:
        raise fastapi.HTTPException(
            status_code=fastapi.status.HTTP_404_NOT_FOUND, detail="Event not found"
        )
    return result


@admin_router.put("/{event_id}/walkIn", status_code=fastapi.status.HTTP_204_NO_CONTENT)
def set_walk_in_settings(
    event_id: uuid.UUID, payload: schema.rest.WalkInSettingsRequest
) -> fastapi.responses.Response:
    if not service.events.set_walk_in_enabled(event_id, payload.enabled):
        raise fastapi.HTTPException(
            status_code=fastapi.status.HTTP_404_NOT_FOUND, detail="Event not found"
        )
    service.companion_stream.send_kiosk_refresh(event_id)
    return fastapi.responses.Response(status_code=fastapi.status.HTTP_204_NO_CONTENT)


@admin_router.post(
    "/{event_id}/walkIn/{participant_id}/admit",
    status_code=fastapi.status.HTTP_204_NO_CONTENT,
)
def admit_walk_in(
    event_id: uuid.UUID,
    participant_id: uuid.UUID,
    background_tasks: fastapi.BackgroundTasks,
) -> fastapi.responses.Response:
    try:
        live = service.walk_in.admit(event_id, participant_id)
    except service.errors.DomainError as exc:
        raise api.utils.http_error(exc)
    background_tasks.add_task(
        service.email.walk_in_admitted_task, event_id, participant_id, live
    )
    return fastapi.responses.Response(status_code=fastapi.status.HTTP_204_NO_CONTENT)


@admin_router.post(
    "/{event_id}/walkIn/{participant_id}/dismiss",
    status_code=fastapi.status.HTTP_204_NO_CONTENT,
)
def dismiss_walk_in(
    event_id: uuid.UUID, participant_id: uuid.UUID
) -> fastapi.responses.Response:
    try:
        service.walk_in.dismiss(event_id, participant_id)
    except service.errors.DomainError as exc:
        raise api.utils.http_error(exc)
    return fastapi.responses.Response(status_code=fastapi.status.HTTP_204_NO_CONTENT)


@admin_router.delete(
    "/{event_id}/walkIn/{participant_id}",
    status_code=fastapi.status.HTTP_204_NO_CONTENT,
)
def remove_walk_in(
    event_id: uuid.UUID, participant_id: uuid.UUID
) -> fastapi.responses.Response:
    try:
        service.walk_in.remove(event_id, participant_id)
    except service.errors.DomainError as exc:
        raise api.utils.http_error(exc)
    return fastapi.responses.Response(status_code=fastapi.status.HTTP_204_NO_CONTENT)
