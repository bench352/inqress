import uuid

import fastapi

import api.utils
import schema.rest
import service.checkin
import service.errors
import service.events

router_authed = fastapi.APIRouter(tags=["Check-in"])


@router_authed.post("/events/{event_id}/scan")
def scan_ticket(
    event_id: uuid.UUID, payload: schema.rest.ScanRequest
) -> schema.rest.CheckinResponse:
    return service.checkin.scan_ticket(event_id, payload.ticket)


@router_authed.post("/events/{event_id}/checkin/phone")
def checkin_by_phone(
    event_id: uuid.UUID, payload: schema.rest.PhoneCheckinRequest
) -> schema.rest.CheckinResponse:
    return service.checkin.checkin_by_phone(
        event_id, payload.country_code, payload.phone_no
    )


@router_authed.post("/events/{event_id}/checkin/email")
def checkin_by_email(
    event_id: uuid.UUID, payload: schema.rest.EmailCheckinRequest
) -> schema.rest.CheckinResponse:
    return service.checkin.checkin_by_email(event_id, payload.email)


@router_authed.post("/events/{event_id}/checkin/manual")
def checkin_manual(
    event_id: uuid.UUID, payload: schema.rest.ManualCheckinRequest
) -> schema.rest.CheckinResponse:
    try:
        return service.checkin.checkin_manual(
            event_id, payload.participant_id, payload.session_id
        )
    except service.errors.DomainError as exc:
        raise api.utils.http_error(exc)


@router_authed.post("/events/{event_id}/checkin/assisted")
def checkin_assisted(
    event_id: uuid.UUID, payload: schema.rest.AssistedCheckinRequest
) -> schema.rest.AssistedCheckinResponse:
    try:
        return service.checkin.checkin_assisted(event_id, payload.participant_id)
    except service.errors.DomainError as exc:
        raise api.utils.http_error(exc)


@router_authed.get("/events/{event_id}/phones/countryCodes")
def get_country_codes(event_id: uuid.UUID) -> schema.rest.CountryCodesResponse:
    return service.events.get_unique_country_codes(event_id)
