import uuid

import fastapi

import service.errors
import service.events


def http_error(
    exc: service.errors.DomainError,
    *,
    validation_status: int = fastapi.status.HTTP_422_UNPROCESSABLE_ENTITY,
) -> fastapi.HTTPException:
    """Translate a service-layer error into the matching HTTP error."""
    if isinstance(exc, service.errors.TooManyAttempts):
        return fastapi.HTTPException(
            status_code=fastapi.status.HTTP_429_TOO_MANY_REQUESTS,
            detail=exc.detail,
            headers={"Retry-After": str(exc.retry_after)},
        )
    if isinstance(exc, service.errors.NotFound):
        status_code = fastapi.status.HTTP_404_NOT_FOUND
    elif isinstance(exc, service.errors.Conflict):
        status_code = fastapi.status.HTTP_409_CONFLICT
    elif isinstance(exc, service.errors.Forbidden):
        status_code = fastapi.status.HTTP_403_FORBIDDEN
    elif isinstance(exc, service.errors.Unauthorized):
        status_code = fastapi.status.HTTP_401_UNAUTHORIZED
    elif isinstance(exc, service.errors.Validation):
        status_code = validation_status
    else:
        status_code = fastapi.status.HTTP_500_INTERNAL_SERVER_ERROR
    return fastapi.HTTPException(status_code=status_code, detail=exc.detail)


def check_event_exists(event_id: uuid.UUID):
    event = service.events.get_event(event_id)
    if event is None:
        raise fastapi.HTTPException(
            status_code=fastapi.status.HTTP_404_NOT_FOUND, detail="Event not found"
        )
    return event
