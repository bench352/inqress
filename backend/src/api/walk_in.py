import uuid

import fastapi

import schema.rest
import service.walk_in

router = fastapi.APIRouter(prefix="/walkIn", tags=["Walk-in"])


@router.get("/{event_id}")
def get_walk_in_form(event_id: uuid.UUID) -> schema.rest.WalkInFormResponse:
    return service.walk_in.get_form(event_id)


@router.post("/{event_id}")
def create_walk_in_signup(
    event_id: uuid.UUID, payload: schema.rest.WalkInSignupRequest
) -> schema.rest.WalkInCodeResponse:
    return service.walk_in.create_signup(event_id, payload)
