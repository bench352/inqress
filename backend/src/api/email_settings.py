import uuid

import fastapi
import fastapi.responses

import schema.rest
import service.settings

router = fastapi.APIRouter(prefix="/events", tags=["Email settings"])


@router.get("/{event_id}/emailSettings")
def get_email_settings(event_id: uuid.UUID) -> schema.rest.EmailSettingsResponse:
    result = service.settings.get_email_settings(event_id)
    if result is None:
        raise fastapi.HTTPException(
            status_code=fastapi.status.HTTP_404_NOT_FOUND, detail="Event not found"
        )
    return result


@router.put("/{event_id}/emailSettings", status_code=fastapi.status.HTTP_204_NO_CONTENT)
def update_email_settings(
    event_id: uuid.UUID, payload: schema.rest.EmailSettingsRequest
) -> fastapi.responses.Response:
    updated = service.settings.update_email_settings(event_id, payload)
    if not updated:
        raise fastapi.HTTPException(
            status_code=fastapi.status.HTTP_404_NOT_FOUND, detail="Event not found"
        )
    return fastapi.responses.Response(status_code=fastapi.status.HTTP_204_NO_CONTENT)
