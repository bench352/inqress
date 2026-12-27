import uuid

import fastapi
import fastapi.responses

import service.companion_stream
import service.events
import service.uploads

router = fastapi.APIRouter(prefix="/events", tags=["Event images"])


@router.get("/{event_id}/boothImage")
def get_booth_image(event_id: uuid.UUID) -> fastapi.responses.Response:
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


@router.post("/{event_id}/boothImage", status_code=fastapi.status.HTTP_204_NO_CONTENT)
def upload_booth_image(
    event_id: uuid.UUID, file: fastapi.UploadFile = fastapi.File(...)
) -> fastapi.responses.Response:
    try:
        image_bytes, media_type = service.uploads.read_image(
            file.file, service.uploads.max_upload_bytes()
        )
    except service.uploads.ImageTooLarge:
        raise fastapi.HTTPException(
            status_code=fastapi.status.HTTP_413_CONTENT_TOO_LARGE,
            detail="File is too large",
        )
    except service.uploads.UnsupportedImage as exc:
        raise fastapi.HTTPException(
            status_code=fastapi.status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        )
    updated = service.events.set_booth_image(event_id, image_bytes, media_type)
    if not updated:
        raise fastapi.HTTPException(
            status_code=fastapi.status.HTTP_404_NOT_FOUND, detail="Event not found"
        )

    service.companion_stream.send_kiosk_refresh(event_id)
    return fastapi.responses.Response(status_code=fastapi.status.HTTP_204_NO_CONTENT)


@router.delete("/{event_id}/boothImage", status_code=fastapi.status.HTTP_204_NO_CONTENT)
def clear_booth_image(event_id: uuid.UUID) -> fastapi.responses.Response:
    if not service.events.clear_booth_image(event_id):
        raise fastapi.HTTPException(
            status_code=fastapi.status.HTTP_404_NOT_FOUND, detail="Event not found"
        )
    service.companion_stream.send_kiosk_refresh(event_id)
    return fastapi.responses.Response(status_code=fastapi.status.HTTP_204_NO_CONTENT)


@router.get("/{event_id}/walkIn/image")
def get_waiting_image(event_id: uuid.UUID) -> fastapi.responses.Response:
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


@router.post("/{event_id}/walkIn/image", status_code=fastapi.status.HTTP_204_NO_CONTENT)
def upload_waiting_image(
    event_id: uuid.UUID, file: fastapi.UploadFile = fastapi.File(...)
) -> fastapi.responses.Response:
    try:
        image_bytes, media_type = service.uploads.read_image(
            file.file, service.uploads.max_upload_bytes()
        )
    except service.uploads.ImageTooLarge:
        raise fastapi.HTTPException(
            status_code=fastapi.status.HTTP_413_CONTENT_TOO_LARGE,
            detail="File is too large",
        )
    except service.uploads.UnsupportedImage as exc:
        raise fastapi.HTTPException(
            status_code=fastapi.status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        )
    if not service.events.set_waiting_image(event_id, image_bytes, media_type):
        raise fastapi.HTTPException(
            status_code=fastapi.status.HTTP_404_NOT_FOUND, detail="Event not found"
        )
    service.companion_stream.send_kiosk_refresh(event_id)
    return fastapi.responses.Response(status_code=fastapi.status.HTTP_204_NO_CONTENT)


@router.delete(
    "/{event_id}/walkIn/image", status_code=fastapi.status.HTTP_204_NO_CONTENT
)
def clear_waiting_image(event_id: uuid.UUID) -> fastapi.responses.Response:
    if not service.events.clear_waiting_image(event_id):
        raise fastapi.HTTPException(
            status_code=fastapi.status.HTTP_404_NOT_FOUND, detail="Event not found"
        )
    service.companion_stream.send_kiosk_refresh(event_id)
    return fastapi.responses.Response(status_code=fastapi.status.HTTP_204_NO_CONTENT)
