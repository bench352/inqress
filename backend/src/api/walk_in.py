import uuid

import fastapi

import api.utils
import schema.rest
import service.errors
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
