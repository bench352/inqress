import csv
import datetime
import io
import logging
import math
import time
import typing
import uuid
import zoneinfo
from dataclasses import dataclass

import rapidfuzz
from sqlalchemy import delete, insert, select, update
from sqlalchemy.orm import Session

import config
import schema.enum
import schema.orm
import schema.rest
import schema.sse
import service.attributes
import service.checkin
import service.db
import service.email
import service.errors
import service.event_stream
import service.job_registry
import service.normalize
import service.sessions
import service.ticket

logger = logging.getLogger(__name__)

_FUZZY_THRESHOLD = 85


def _text(value: str | None) -> str | None:
    if value is None or not value.strip():
        return None
    return value.strip()


ExistingParticipant = schema.orm.Participant | schema.rest.ParticipantResponse


class DetachNotAllowed(Exception):
    """No managed source, or a row-tracking source without a row link."""


@dataclass
class _Match:
    participant: ExistingParticipant
    replace_name: bool


@dataclass
class _SessionContext:
    sessions: list[service.sessions.SessionSummary]
    times: dict[uuid.UUID, dict[uuid.UUID, str]]


def _contact_keys(
    new_p: schema.rest.ParticipantCreate,
    existing: ExistingParticipant,
    default_region: str,
) -> tuple[
    str | None,
    str | None,
    tuple[str, str] | None,
    tuple[str, str] | None,
]:
    new_email = _text(new_p.email)
    existing_email = _text(existing.email)
    new_phone = service.normalize.parse_phone(new_p.raw_phone, default_region)
    existing_phone = service.normalize.parse_phone(existing.raw_phone, default_region)
    return (
        new_email.lower() if new_email else None,
        existing_email.lower() if existing_email else None,
        new_phone,
        existing_phone,
    )


class _NameIndex:
    """Normalized-name lookup over the freshest participant values.

    EXACT mode resolves candidates from a name dict; FUZZY mode scores a
    precomputed lowercase name list. put() keeps both indexes current as rows
    are created or rewritten, so the row loop never rebuilds them.
    """

    def __init__(self, rows: typing.Sequence[ExistingParticipant]) -> None:
        self.by_id: dict[uuid.UUID, ExistingParticipant] = {}
        self._name_ids: dict[str, list[uuid.UUID]] = {}
        self._fuzzy_ids: list[uuid.UUID] = []
        self._fuzzy_names: list[str] = []
        self._pos: dict[uuid.UUID, int] = {}
        for row in rows:
            self.put(row.id, row)

    def put(self, pid: uuid.UUID, row: ExistingParticipant) -> None:
        self.by_id[pid] = row
        name = row.name.strip().lower()
        if pid in self._pos:
            pos = self._pos[pid]
            old = self._fuzzy_names[pos]
            if old == name:
                return
            self._name_ids[old].remove(pid)
            self._fuzzy_names[pos] = name
        else:
            self._pos[pid] = len(self._fuzzy_ids)
            self._fuzzy_ids.append(pid)
            self._fuzzy_names.append(name)
        self._name_ids.setdefault(name, []).append(pid)

    def candidates(
        self, new_name: str, name_match_mode: schema.enum.NameMatchMode
    ) -> list[tuple[ExistingParticipant, str]]:
        query = new_name.strip().lower()
        if name_match_mode is schema.enum.NameMatchMode.EXACT:
            return [(self.by_id[i], "exact") for i in self._name_ids.get(query, [])]
        # extract (not extractOne): every above-threshold name can join `sure`
        # or an ambiguity, so the full candidate set must survive.
        hits = rapidfuzz.process.extract(
            query,
            self._fuzzy_names,
            scorer=rapidfuzz.fuzz.token_sort_ratio,
            score_cutoff=_FUZZY_THRESHOLD,
            limit=None,
        )
        return [
            (
                self.by_id[self._fuzzy_ids[idx]],
                "exact" if self._fuzzy_names[idx] == query else "fuzzy",
            )
            for _choice, _score, idx in hits
        ]


def _find_match(
    new_p: schema.rest.ParticipantCreate,
    candidates: list[tuple[ExistingParticipant, str]],
    name_match_mode: schema.enum.NameMatchMode,
    default_region: str,
) -> _Match | None | str:
    sure: list[ExistingParticipant] = []
    name_only: list[ExistingParticipant] = []
    exact_unconfirmed: list[ExistingParticipant] = []
    exact_holders: list[ExistingParticipant] = []

    for existing, relation in candidates:
        if relation == "exact":
            exact_holders.append(existing)

        new_email, existing_email, new_phone, existing_phone = _contact_keys(
            new_p, existing, default_region
        )
        emails_match = (
            new_email is not None
            and existing_email is not None
            and new_email == existing_email
        )
        phones_match = (
            new_phone is not None
            and existing_phone is not None
            and new_phone == existing_phone
        )
        # A shared contact confirms the match even when the other contact
        # differs: the row is correcting it, not describing someone else.
        if emails_match or phones_match:
            sure.append(existing)
            continue
        emails_differ = (
            new_email is not None
            and existing_email is not None
            and new_email != existing_email
        )
        phones_differ = (
            new_phone is not None
            and existing_phone is not None
            and new_phone != existing_phone
        )
        if emails_differ or phones_differ:
            continue
        if relation != "exact":
            continue
        if (
            new_email is None
            and existing_email is None
            and new_phone is None
            and existing_phone is None
        ):
            name_only.append(existing)
        else:
            exact_unconfirmed.append(existing)

    if len(sure) > 1:
        return "ambiguous"
    if len(sure) == 1:
        return _Match(
            participant=sure[0],
            replace_name=name_match_mode is schema.enum.NameMatchMode.FUZZY,
        )

    if len(exact_holders) == 1:
        holder = exact_holders[0]
        if holder in exact_unconfirmed or holder in name_only:
            return _Match(participant=holder, replace_name=False)
        return None

    if name_only or exact_unconfirmed:
        return "ambiguous"
    return None


def _apply_smart_merge(
    existing: ExistingParticipant,
    new_p: schema.rest.ParticipantCreate,
    default_region: str,
    replace_name: bool,
) -> dict:
    title = _text(new_p.title) or existing.title
    name = new_p.name if replace_name else existing.name
    email = (
        new_p.email
        if _text(existing.email) is None and _text(new_p.email) is not None
        else existing.email
    )
    raw_phone = (
        new_p.raw_phone
        if _text(existing.raw_phone) is None and _text(new_p.raw_phone) is not None
        else existing.raw_phone
    )

    return {
        "title": title,
        "name": name,
        "email": email,
        "raw_phone": raw_phone,
        **_compute_phone_values(raw_phone, default_region),
    }


def _apply_overwrite(
    new_p: schema.rest.ParticipantCreate,
    default_region: str,
    columns: set[str] | None = None,
) -> dict:
    title = new_p.title
    name = new_p.name
    email = new_p.email
    raw_phone = new_p.raw_phone

    phone_info = service.normalize.parse_phone(raw_phone, default_region)
    if phone_info:
        country_code, phone = phone_info
    else:
        country_code = None
        phone = None

    values = {
        "title": title,
        "name": name,
        "email": email,
        "raw_phone": raw_phone,
        "country_code": country_code,
        "phone": phone,
    }
    if columns is not None:
        values = {key: value for key, value in values.items() if key in columns}
    return values


def _compute_phone_values(raw_phone: str | None, default_region: str) -> dict:
    phone_info = service.normalize.parse_phone(raw_phone, default_region)
    if phone_info:
        country_code, phone = phone_info
    else:
        country_code = None
        phone = None
    return {"country_code": country_code, "phone": phone}


def _changed_values(existing: ExistingParticipant, values: dict) -> dict:
    """Only the fields whose stored value differs from the new one."""
    return {
        key: value for key, value in values.items() if getattr(existing, key) != value
    }


def _claim_differs(
    existing: ExistingParticipant,
    source_id: uuid.UUID | None,
    claimed_ids: set[uuid.UUID],
) -> bool:
    if source_id is None:
        return False
    return existing.id not in claimed_ids


def _write_match(
    session,
    existing: ExistingParticipant,
    values: dict,
    source_id: uuid.UUID | None,
    claimed_ids: set[uuid.UUID],
) -> tuple[bool, schema.orm.Participant | None]:
    """Write the changed fields and take the claim. True when a field changed."""
    changed = _changed_values(existing, values)
    field_changed = bool(changed)
    if _claim_differs(existing, source_id, claimed_ids):
        changed["managed_by_data_source_id"] = source_id
    if not changed:
        return field_changed, None
    row = (
        session.execute(
            update(schema.orm.Participant)
            .where(schema.orm.Participant.id == existing.id)
            .values(**changed)
            .returning(schema.orm.Participant)
        )
        .scalars()
        .first()
    )
    return field_changed, row


def _reload(session, participant_id: uuid.UUID) -> schema.orm.Participant:
    return session.execute(
        select(schema.orm.Participant).where(
            schema.orm.Participant.id == participant_id
        )
    ).scalar_one()


def _managed_by(source: schema.orm.DataSource) -> schema.rest.ManagedBy:
    return schema.rest.ManagedBy(
        id=source.id,
        name=source.name,
        overwrites_details=service.attributes.overwrites_details(source),
    )


def _session_context(
    session: Session,
    event_id: uuid.UUID,
    participant_ids: list[uuid.UUID],
) -> _SessionContext:
    ordered = service.sessions.ordered_sessions(event_id, session)
    times = service.checkin.attendance_times(event_id, participant_ids, session)
    return _SessionContext(
        sessions=ordered.sessions,
        times=times,
    )


def _apply_sessions(
    response: schema.rest.ParticipantResponse,
    context: _SessionContext,
    participant_id: uuid.UUID,
) -> None:
    times = context.times.get(participant_id, {})
    response.sessions = [
        schema.rest.ParticipantSession(
            id=event_session.id,
            name=event_session.name,
            date=event_session.date,
            checked_in_at=times.get(event_session.id),
        )
        for event_session in context.sessions
    ]


def _to_response(
    row: schema.orm.Participant,
    source: schema.orm.DataSource | None,
    attributes: list[schema.rest.AttributeValue],
    session_context: _SessionContext,
) -> schema.rest.ParticipantResponse:
    response = schema.rest.ParticipantResponse.model_validate(row)
    response.attributes = attributes
    _apply_sessions(response, session_context, row.id)
    if source is not None:
        response.managed_by = _managed_by(source)
        # Every managed participant carries its real flag: the sync skips a
        # detached one, whatever the tracking mode.
        response.detached = row.detached
    else:
        # Unmanaged participants are never detached.
        response.detached = None
    return response


def _to_single_response(
    session: Session,
    row: schema.orm.Participant,
    source: schema.orm.DataSource | None,
    session_context: _SessionContext | None = None,
) -> schema.rest.ParticipantResponse:
    values = service.attributes.values_for(session, [row.id])
    if session_context is None:
        session_context = _session_context(session, row.event_id, [row.id])
    return _to_response(row, source, values.get(row.id, []), session_context)


def _managed_source(
    session, row: schema.orm.Participant
) -> schema.orm.DataSource | None:
    if row.managed_by_data_source_id is None:
        return None
    return session.get(schema.orm.DataSource, row.managed_by_data_source_id)


def list_participants(event_id: uuid.UUID) -> list[schema.rest.ParticipantResponse]:
    with service.db.get_session() as session:
        result = session.execute(
            select(schema.orm.Participant, schema.orm.DataSource)
            .outerjoin(
                schema.orm.DataSource,
                schema.orm.Participant.managed_by_data_source_id
                == schema.orm.DataSource.id,
            )
            .where(schema.orm.Participant.event_id == event_id)
            .order_by(schema.orm.Participant.name)
        )
        rows = result.all()
        participant_ids = [row.id for row, _ in rows]
        values = service.attributes.values_for(session, participant_ids)
        session_context = _session_context(session, event_id, participant_ids)
        return [
            _to_response(row, source, values.get(row.id, []), session_context)
            for row, source in rows
        ]


def _escape_formula(value: str) -> str:
    dangerous = ("=", "+", "-", "@", "\t", "\r", "\n", "＝", "＋", "－", "＠")
    if value.lstrip()[:1] in dangerous:
        return "'" + value
    return value


def _local_iso(value: str | None, zone: zoneinfo.ZoneInfo) -> str:
    if not value:
        return ""
    parsed = datetime.datetime.fromisoformat(value)
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=datetime.timezone.utc)
    return parsed.astimezone(zone).isoformat()


def attendance_csv(event_id: uuid.UUID, zone: zoneinfo.ZoneInfo) -> bytes:
    participants = list_participants(event_id)
    attributes = service.attributes.list_attributes(event_id)
    sessions = service.sessions.list_sessions(event_id).sessions

    output = io.StringIO()
    writer = csv.writer(output)
    headers = ["Title", "Name", "Phone", "Email"]
    headers.extend(attribute.name for attribute in attributes)
    headers.extend(session.name for session in sessions)
    writer.writerow([_escape_formula(value) for value in headers])

    # shortcut: duplicate session names stay duplicate headers, disambiguate if
    # an event reuses a name
    for participant in participants:
        values = {
            attribute.name: attribute.value for attribute in participant.attributes
        }
        times = {session.id: session.checked_in_at for session in participant.sessions}
        row = [
            participant.title or "",
            participant.name,
            f"{participant.country_code} {participant.phone}"
            if participant.country_code and participant.phone
            else "",
            participant.email or "",
        ]
        row.extend(values.get(attribute.name, "") for attribute in attributes)
        row.extend(_local_iso(times.get(session.id), zone) for session in sessions)
        writer.writerow([_escape_formula(value) for value in row])
    return output.getvalue().encode("utf-8-sig")


def get_participant(
    event_id: uuid.UUID, participant_id: uuid.UUID
) -> schema.rest.ParticipantResponse | None:
    with service.db.get_session() as session:
        result = session.execute(
            select(schema.orm.Participant, schema.orm.DataSource)
            .outerjoin(
                schema.orm.DataSource,
                schema.orm.Participant.managed_by_data_source_id
                == schema.orm.DataSource.id,
            )
            .where(
                schema.orm.Participant.id == participant_id,
                schema.orm.Participant.event_id == event_id,
            )
        )
        row = result.first()
        return _to_single_response(session, *row) if row else None


def update_participant(
    event_id: uuid.UUID,
    participant_id: uuid.UUID,
    payload: schema.rest.ParticipantPut,
) -> schema.rest.ParticipantResponse | None:
    cfg = config.get_config()
    default_region = cfg.app.default_country_code

    if (
        payload.raw_phone
        and service.normalize.parse_phone(payload.raw_phone, default_region) is None
    ):
        raise service.errors.Validation("Invalid phone number")

    phone_values = _compute_phone_values(payload.raw_phone, default_region)

    with service.db.get_session() as session:
        current = session.execute(
            select(schema.orm.Participant).where(
                schema.orm.Participant.id == participant_id,
                schema.orm.Participant.event_id == event_id,
            )
        ).scalar_one_or_none()
        if current is None:
            return None
        source = _managed_source(session, current)
        if (
            source is not None
            and _managed_by(source).overwrites_details
            and not current.detached
        ):
            identity_unchanged = (
                (payload.title or None) == (current.title or None)
                and payload.name == current.name
                and (payload.email or None) == (current.email or None)
                and (payload.raw_phone or None) == (current.raw_phone or None)
            )
            locked_changed = False
            if identity_unchanged:
                stored = {
                    value.id: value
                    for value in service.attributes.values_for(
                        session, [current.id]
                    ).get(current.id, [])
                }
                locked_changed = any(
                    stored.get(attribute.id) is not None
                    and stored[attribute.id].locked
                    and attribute.value != stored[attribute.id].value
                    for attribute in payload.attributes
                )
            if not identity_unchanged or locked_changed:
                raise service.errors.Conflict(
                    f"Managed by data source {source.name}. "
                    "Detach the participant to edit it."
                )
        result = session.execute(
            update(schema.orm.Participant)
            .where(
                schema.orm.Participant.id == participant_id,
                schema.orm.Participant.event_id == event_id,
            )
            .values(
                title=payload.title,
                name=payload.name,
                email=payload.email,
                raw_phone=payload.raw_phone,
                **phone_values,
            )
            .returning(schema.orm.Participant)
        )
        row = result.scalars().first()
        if row is None:
            return None
        service.attributes.write_mapped(
            session,
            event_id,
            participant_id,
            [(attribute.id, attribute.value) for attribute in payload.attributes],
        )
        response = _to_single_response(session, row, _managed_source(session, row))
    notify_participant_changed(event_id, participant_id)
    return response


def notify_participant_changed(
    event_id: uuid.UUID,
    participant_id: uuid.UUID,
    *,
    is_ticket_ready: bool | None = None,
    is_ticket_delivered: bool | None = None,
    activated: bool | None = None,
    walk_in_waiting: bool | None = None,
) -> None:
    """Tell admin tabs a participant mutated so they refetch without polling."""
    service.event_stream.event_stream_manager.send(
        event_id,
        schema.sse.SseEvent[schema.sse.ParticipantChangedData](
            event_type=schema.sse.SseEventType.PARTICIPANT_CHANGED,
            type=schema.sse.SseType.NOTIFICATION,
            data=schema.sse.ParticipantChangedData(
                participant_id=str(participant_id),
                is_ticket_ready=is_ticket_ready,
                is_ticket_delivered=is_ticket_delivered,
                activated=activated,
                walk_in_waiting=walk_in_waiting,
            ),
        ),
    )


def mark_ticket_delivered(
    event_id: uuid.UUID, participant_id: uuid.UUID, delivered: bool = True
) -> bool:
    with service.db.get_session() as session:
        result = session.execute(
            update(schema.orm.Participant)
            .where(
                schema.orm.Participant.id == participant_id,
                schema.orm.Participant.event_id == event_id,
            )
            .values(is_ticket_delivered=delivered)
        )
        changed = result.rowcount > 0  # type: ignore[attr-defined]
    if changed:
        notify_participant_changed(
            event_id, participant_id, is_ticket_delivered=delivered
        )
    return changed


def set_participant_activated(
    event_id: uuid.UUID, participant_id: uuid.UUID, activated: bool
) -> schema.rest.ParticipantResponse | None:
    response: schema.rest.ParticipantResponse | None = None
    with service.db.get_session() as session:
        result = session.execute(
            update(schema.orm.Participant)
            .where(
                schema.orm.Participant.id == participant_id,
                schema.orm.Participant.event_id == event_id,
            )
            .values(activated=activated)
            .returning(schema.orm.Participant)
        )
        row = result.scalars().first()
        if row is not None:
            response = _to_single_response(session, row, _managed_source(session, row))
    if response is not None:
        notify_participant_changed(event_id, participant_id, activated=activated)
    return response


def set_participant_detached(
    event_id: uuid.UUID, participant_id: uuid.UUID, detached: bool
) -> schema.rest.ParticipantResponse | None:
    """Stop or resume the source's writes. The row link and claim stay."""
    response: schema.rest.ParticipantResponse | None = None
    with service.db.get_session() as session:
        row = session.execute(
            select(schema.orm.Participant).where(
                schema.orm.Participant.id == participant_id,
                schema.orm.Participant.event_id == event_id,
            )
        ).scalar_one_or_none()
        if row is None:
            return None
        source = _managed_source(session, row)
        if source is None:
            raise DetachNotAllowed
        if source.tracking == schema.enum.DataSourceTracking.ROW:
            # A row-tracking sync can only skip a row it still remembers.
            link = session.execute(
                select(schema.orm.DataSourceRow.participant_id).where(
                    schema.orm.DataSourceRow.data_source_id == source.id,
                    schema.orm.DataSourceRow.participant_id == participant_id,
                )
            ).first()
            if link is None:
                raise DetachNotAllowed
        row.detached = detached
        session.flush()
        response = _to_single_response(session, row, source)
    notify_participant_changed(event_id, participant_id)
    return response


def bulk_delete(
    event_id: uuid.UUID, ids: list[uuid.UUID]
) -> schema.rest.BulkDeleteResponse:
    if not ids:
        return schema.rest.BulkDeleteResponse(num_deleted=0)
    with service.db.get_session() as session:
        managed = session.execute(
            select(schema.orm.Participant.id).where(
                schema.orm.Participant.event_id == event_id,
                schema.orm.Participant.id.in_(ids),
                schema.orm.Participant.managed_by_data_source_id.is_not(None),
            )
        ).first()
        if managed is not None:
            raise service.errors.Conflict(
                "Some participants are managed by a data source and cannot be deleted."
            )
        deleted_ids = (
            session.execute(
                delete(schema.orm.Participant)
                .where(
                    schema.orm.Participant.event_id == event_id,
                    schema.orm.Participant.id.in_(ids),
                )
                .returning(schema.orm.Participant.id)
            )
            .scalars()
            .all()
        )
    for participant_id in deleted_ids:
        notify_participant_changed(event_id, participant_id)
    return schema.rest.BulkDeleteResponse(num_deleted=len(deleted_ids))


def apply_participant_rows(
    event_id: uuid.UUID,
    payload: list[schema.rest.ParticipantCreate],
    strategy: schema.enum.DuplicateStrategy = schema.enum.DuplicateStrategy.SKIP,
    name_match_mode: schema.enum.NameMatchMode = schema.enum.NameMatchMode.EXACT,
    activate_new: bool = True,
    overwrite_columns: set[str] | None = None,
    on_row: typing.Callable[[str], None] | None = None,
    source_id: uuid.UUID | None = None,
) -> schema.rest.BulkCreateResponse:
    """Match rows against the event's participants and apply them. Sends nothing.

    overwrite_columns limits an Overwrite to those fields; None writes every field.
    on_row hears the outcome of each row: created, skipped, overwritten, merged,
    or error. source_id claims the matched participant for that data source; a
    row whose values already match is reported as skipped, never updated.
    """
    cfg = config.get_config()
    default_region = cfg.app.default_country_code

    created: list[schema.rest.ParticipantResponse] = []
    skipped: list[schema.rest.ParticipantCreate] = []
    overwritten: list[schema.rest.ParticipantResponse] = []
    merged: list[schema.rest.ParticipantResponse] = []
    errors: list[schema.rest.BulkCreateError] = []

    def _report(outcome: str) -> None:
        if on_row is not None:
            on_row(outcome)

    try:
        with service.db.get_session() as session:
            private_key = service.ticket.paseto_key(
                session.execute(
                    select(schema.orm.Event.paseto_private_key).where(
                        schema.orm.Event.id == event_id
                    )
                ).scalar_one()
            )
            claimed_ids: set[uuid.UUID] = set()
            if source_id is not None:
                claimed_ids = set(
                    session.execute(
                        select(schema.orm.Participant.id).where(
                            schema.orm.Participant.event_id == event_id,
                            schema.orm.Participant.managed_by_data_source_id
                            == source_id,
                        )
                    ).scalars()
                )
            existing_db = (
                session.execute(
                    select(schema.orm.Participant).where(
                        schema.orm.Participant.event_id == event_id
                    )
                )
                .scalars()
                .all()
            )
            session_context = _session_context(
                session, event_id, [row.id for row in existing_db]
            )
            attribute_definitions = service.attributes.event_definitions(
                session, event_id
            )
            valid_attribute_ids = {attribute.id for attribute in attribute_definitions}
            stored_attributes = service.attributes.stored_values(
                session, [row.id for row in existing_db]
            )
            source_ids = {
                row.managed_by_data_source_id
                for row in existing_db
                if row.managed_by_data_source_id is not None
            }
            if source_id is not None:
                source_ids.add(source_id)
            source_locks = service.attributes.source_attribute_ids(session, source_ids)
            attribute_batch = service.attributes.MappedAttributeBatch(
                valid_attribute_ids, session
            )

            def _row_response(
                row: schema.orm.Participant, stored: dict[uuid.UUID, str]
            ) -> schema.rest.ParticipantResponse:
                source = _managed_source(session, row)
                attributes = service.attributes.participant_values(
                    attribute_definitions,
                    stored,
                    source,
                    row.detached,
                    source_locks,
                )
                return _to_response(row, source, attributes, session_context)

            # Hoisted once; put() folds in each row's writes as they happen.
            index = _NameIndex(existing_db)
            for p in payload:
                if not p.name or not p.name.strip():
                    err = schema.rest.BulkCreateError(
                        participant=p, reason="Name is required"
                    )
                    errors.append(err)
                    _report("error")
                    continue

                found = _find_match(
                    p,
                    index.candidates(p.name, name_match_mode),
                    name_match_mode,
                    default_region,
                )
                if found == "ambiguous":
                    errors.append(
                        schema.rest.BulkCreateError(
                            participant=p,
                            reason="More than one participant has this name, and this row does not say which one.",
                        )
                    )
                    _report("error")
                    continue

                if found is not None:
                    assert isinstance(found, _Match)
                    dup = found.participant
                    if dup.detached:
                        # The admin took this person over: write nothing, not
                        # even the claim.
                        skipped.append(p)
                        _report("skipped")
                        continue
                    if (
                        strategy is not schema.enum.DuplicateStrategy.SKIP
                        and p.raw_phone
                        and service.normalize.parse_phone(p.raw_phone, default_region)
                        is None
                    ):
                        errors.append(
                            schema.rest.BulkCreateError(
                                participant=p, reason="Invalid phone number"
                            )
                        )
                        _report("error")
                        continue
                    if strategy is schema.enum.DuplicateStrategy.SKIP:
                        # A skip source owns nobody's details, but it still protects
                        # the people it matches from deletion (and being re-added).
                        if (
                            source_id is not None
                            and isinstance(dup, schema.orm.Participant)
                            and dup.managed_by_data_source_id is None
                        ):
                            session.execute(
                                update(schema.orm.Participant)
                                .where(schema.orm.Participant.id == dup.id)
                                .values(managed_by_data_source_id=source_id)
                            )
                        skipped.append(p)
                        _report("skipped")
                        continue
                    elif strategy is schema.enum.DuplicateStrategy.OVERWRITE:
                        values = _apply_overwrite(p, default_region, overwrite_columns)
                        field_changed, written_row = _write_match(
                            session, dup, values, source_id, claimed_ids
                        )
                        stored = stored_attributes.setdefault(dup.id, {})
                        attributes_changed = attribute_batch.plan(
                            dup.id,
                            [
                                (attribute.id, attribute.value)
                                for attribute in p.attributes
                            ],
                            stored,
                        )
                        if field_changed or attributes_changed:
                            row = written_row
                            if row is None:
                                row = (
                                    dup
                                    if isinstance(dup, schema.orm.Participant)
                                    else _reload(session, dup.id)
                                )
                            response = _row_response(row, stored)
                            overwritten.append(response)
                            index.put(response.id, response)
                            _report("overwritten")
                        else:
                            skipped.append(p)
                            _report("skipped")
                        continue
                    elif strategy is schema.enum.DuplicateStrategy.SMART_MERGE:
                        values = _apply_smart_merge(
                            dup, p, default_region, found.replace_name
                        )
                        field_changed, written_row = _write_match(
                            session, dup, values, source_id, claimed_ids
                        )
                        stored = stored_attributes.setdefault(dup.id, {})
                        attributes_changed = attribute_batch.plan(
                            dup.id,
                            [
                                (attribute.id, attribute.value)
                                for attribute in p.attributes
                            ],
                            stored,
                        )
                        if field_changed or attributes_changed:
                            row = written_row
                            if row is None:
                                row = (
                                    dup
                                    if isinstance(dup, schema.orm.Participant)
                                    else _reload(session, dup.id)
                                )
                            response = _row_response(row, stored)
                            merged.append(response)
                            index.put(response.id, response)
                            _report("merged")
                        else:
                            skipped.append(p)
                            _report("skipped")
                        continue

                phone_info = service.normalize.parse_phone(p.raw_phone, default_region)
                if p.raw_phone and phone_info is None:
                    err = schema.rest.BulkCreateError(
                        participant=p, reason="Invalid phone number"
                    )
                    errors.append(err)
                    _report("error")
                    continue

                country_code, phone = phone_info if phone_info else (None, None)

                try:
                    participant_id = uuid.uuid4()
                    token_str = service.ticket.generate_ticket(
                        private_key, event_id, participant_id
                    )
                    db_result = session.execute(
                        insert(schema.orm.Participant)
                        .values(
                            id=participant_id,
                            event_id=event_id,
                            title=p.title,
                            name=p.name,
                            email=p.email,
                            raw_phone=p.raw_phone,
                            country_code=country_code,
                            phone=phone,
                            ticket_token=token_str,
                            activated=True if activate_new else None,
                            managed_by_data_source_id=source_id,
                        )
                        .returning(schema.orm.Participant)
                    )
                    row = db_result.scalars().one()
                    stored = stored_attributes.setdefault(participant_id, {})
                    attribute_batch.plan(
                        participant_id,
                        [(attribute.id, attribute.value) for attribute in p.attributes],
                        stored,
                    )
                    session.flush()
                    response = _row_response(row, stored)
                    created.append(response)
                    index.put(response.id, response)
                    _report("created")
                except Exception as e:
                    logger.exception("Failed to create participant")
                    err = schema.rest.BulkCreateError(
                        participant=p, reason=f"Failed to create: {e}"
                    )
                    errors.append(err)
                    _report("error")

            attribute_batch.flush()

        return schema.rest.BulkCreateResponse(
            created=created,
            skipped=skipped,
            overwritten=overwritten,
            merged=merged,
            errors=errors,
        )

    except Exception:
        logger.exception("Applying participant rows failed for event %s", event_id)
        raise


def bulk_create_and_notify(
    event_id: uuid.UUID,
    payload: list[schema.rest.ParticipantCreate],
    strategy: schema.enum.DuplicateStrategy = schema.enum.DuplicateStrategy.SKIP,
    name_match_mode: schema.enum.NameMatchMode = schema.enum.NameMatchMode.EXACT,
    activate_new: bool = True,
) -> None:
    manager = service.event_stream.event_stream_manager
    registry = service.job_registry.job_registry
    num_total = len(payload)
    start_time = time.monotonic()
    counts = {"created": 0, "skipped": 0, "overwritten": 0, "merged": 0, "error": 0}

    def _send_progress(in_progress: bool) -> None:
        num_completed = sum(counts.values())
        est = None
        if in_progress and num_completed > 0:
            elapsed = time.monotonic() - start_time
            est_sec = (elapsed / num_completed) * (num_total - num_completed)
            est = max(1, math.ceil(est_sec / 60))
        manager.send(
            event_id,
            schema.sse.SseEvent[schema.sse.CreateParticipantProgressData](
                event_type=schema.sse.SseEventType.CREATE_PARTICIPANT,
                type=schema.sse.SseType.PROGRESS,
                data=schema.sse.CreateParticipantProgressData(
                    in_progress=in_progress,
                    num_completed=num_completed,
                    num_total=num_total,
                    est_remain_min=est,
                    num_errors=counts["error"],
                ),
            ),
            sticky=True,
        )

    def _on_row(outcome: str) -> None:
        counts[outcome] += 1
        _send_progress(in_progress=True)

    admitted_ids: list[uuid.UUID] = []
    try:
        _send_progress(in_progress=True)
        result = apply_participant_rows(
            event_id,
            payload,
            strategy,
            name_match_mode,
            activate_new,
            on_row=_on_row,
        )
        _send_progress(in_progress=False)

        result_id = uuid.uuid4()
        registry.store_result(result_id, result)
        expire_on = (
            datetime.datetime.now(datetime.timezone.utc)
            + datetime.timedelta(minutes=30)
        ).isoformat()

        manager.send(
            event_id,
            schema.sse.SseEvent[schema.sse.CreateParticipantSuccessData](
                event_type=schema.sse.SseEventType.CREATE_PARTICIPANT,
                type=schema.sse.SseType.NOTIFICATION,
                data=schema.sse.CreateParticipantSuccessData(
                    expire_on=expire_on,
                    result_id=str(result_id),
                ),
            ),
        )

        if result.created and registry.mark_job_active(event_id, "ticket_qr"):
            try:
                service.ticket.generate_qrs_task(
                    event_id, [a.id for a in result.created]
                )
            except Exception:
                logger.exception("Ticket generation failed for event %s", event_id)
            finally:
                registry.mark_job_done(event_id, "ticket_qr")

        admitted_ids = [
            participant.id
            for participant in result.created
            if participant.activated is True
        ]

    except Exception:
        logger.exception("Bulk create participants task failed for event %s", event_id)

        manager.send(
            event_id,
            schema.sse.SseEvent[schema.sse.CreateParticipantErrorData](
                event_type=schema.sse.SseEventType.CREATE_PARTICIPANT,
                type=schema.sse.SseType.NOTIFICATION,
                data=schema.sse.CreateParticipantErrorData(detail="Import task failed"),
            ),
        )

    finally:
        registry.mark_job_done(event_id, "import")

    if admitted_ids:
        service.email.send_admission_emails(event_id, admitted_ids)
