import dataclasses
import datetime
import uuid

from sqlalchemy import insert, select, update

import config
import schema.enum
import schema.orm
import schema.rest
import service.attributes
import service.db
import service.normalize
import service.participants
import service.ticket


@dataclasses.dataclass(frozen=True)
class _Spec:
    """A data source as plain values, so no session is needed while fetching."""

    id: uuid.UUID
    event_id: uuid.UUID
    name: str
    url: str
    headers: list[schema.rest.DataSourceHeader]
    sheet_name: str
    tracking: schema.enum.DataSourceTracking
    strategy: schema.enum.DuplicateStrategy | None
    name_match_mode: schema.enum.NameMatchMode | None
    activate_new: bool
    title_column: str | None
    name_column: str
    raw_phone_column: str | None
    email_column: str | None
    attribute_columns: tuple[tuple[uuid.UUID, str], ...] = ()


@dataclasses.dataclass(frozen=True)
class MappedRow:
    """One data row. None on a field means its column is not in this file."""

    row_number: int
    title: str | None
    name: str
    email: str | None
    raw_phone: str | None
    attributes: tuple[tuple[uuid.UUID, str], ...] = ()


@dataclasses.dataclass(frozen=True)
class RowValues:
    title: str | None
    name: str
    email: str | None
    raw_phone: str | None
    country_code: str | None
    phone: str | None
    attributes: tuple[tuple[uuid.UUID, str], ...] = ()


@dataclasses.dataclass(frozen=True)
class RowCreate:
    row_number: int
    values: RowValues


@dataclasses.dataclass(frozen=True)
class RowUpdate:
    participant_id: uuid.UUID
    values: RowValues


@dataclasses.dataclass(frozen=True)
class ExistingRow:
    """The stored values a row tracking pull can replace."""

    participant_id: uuid.UUID
    title: str | None
    name: str
    email: str | None
    raw_phone: str | None
    country_code: str | None
    phone: str | None
    detached: bool
    attributes: tuple[tuple[uuid.UUID, str], ...] = ()


def _differs(stored: ExistingRow, values: RowValues) -> bool:
    """True when a mapped field this pull can write holds a different value."""
    if stored.name != values.name:
        return True
    if values.title is not None and stored.title != (values.title or None):
        return True
    if values.email is not None and stored.email != (values.email or None):
        return True
    if values.raw_phone is not None and (
        stored.raw_phone != (values.raw_phone or None)
        or stored.country_code != values.country_code
        or stored.phone != values.phone
    ):
        return True
    stored_attributes = dict(stored.attributes)
    return any(
        stored_attributes.get(attribute_id, "")
        != value[: schema.rest.ATTRIBUTE_VALUE_MAX_LENGTH]
        for attribute_id, value in values.attributes
    )


@dataclasses.dataclass(frozen=True)
class RowPlan:
    creates: list[RowCreate]
    updates: list[RowUpdate]
    skipped: list[int]
    errors: list[str]


def _now() -> str:
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def sheet_columns(
    workbook: dict[str, tuple[list[str], list[list[str]], int]], sheet_name: str
) -> set[str]:
    entry = workbook.get(sheet_name)
    return set(entry[0]) if entry else set()


def map_numbered_rows(
    workbook: dict[str, tuple[list[str], list[list[str]], int]],
    spec: _Spec,
) -> list[MappedRow]:
    """Data rows with sheet-based row numbers (1-based, matching the original spreadsheet)."""
    if spec.sheet_name not in workbook:
        raise ValueError(f"Sheet '{spec.sheet_name}' was not found in the file")
    columns, rows, header_row = workbook[spec.sheet_name]
    if spec.name_column not in columns:
        raise ValueError(
            f"Column '{spec.name_column}' was not found in the file. Check that the "
            "file still has the name column, or save the data source with the "
            "column that holds the names."
        )
    title_index = (
        columns.index(spec.title_column) if spec.title_column in columns else None
    )
    name_index = columns.index(spec.name_column)
    email_index = (
        columns.index(spec.email_column) if spec.email_column in columns else None
    )
    phone_index = (
        columns.index(spec.raw_phone_column)
        if spec.raw_phone_column in columns
        else None
    )
    attribute_indices = [
        (attribute_id, columns.index(column_name))
        for attribute_id, column_name in spec.attribute_columns
        if column_name in columns
    ]

    def _cell(row: list[str], index: int | None) -> str | None:
        if index is None:
            return None
        return row[index].strip() if index < len(row) else ""

    mapped: list[MappedRow] = []
    for offset, row in enumerate(rows):
        sheet_row = header_row + 1 + offset
        mapped.append(
            MappedRow(
                row_number=sheet_row,
                title=_cell(row, title_index),
                name=_cell(row, name_index) or "",
                email=_cell(row, email_index),
                raw_phone=_cell(row, phone_index),
                attributes=tuple(
                    (attribute_id, _cell(row, index) or "")
                    for attribute_id, index in attribute_indices
                ),
            )
        )
    return mapped


def plan_row_tracking(
    existing: dict[int, ExistingRow],
    rows: list[MappedRow],
    default_region: str,
) -> RowPlan:
    """Decide what a row tracking pull does, without touching the database."""
    creates: list[RowCreate] = []
    updates: list[RowUpdate] = []
    skipped: list[int] = []
    errors: list[str] = []
    for row in rows:
        stored = existing.get(row.row_number)
        if stored is not None and stored.detached:
            # The admin took this person over. Keep the row link, write nothing.
            skipped.append(row.row_number)
            continue
        name = row.name.strip()
        if not name:
            skipped.append(row.row_number)
            continue
        phone_info = service.normalize.parse_phone(row.raw_phone, default_region)
        if row.raw_phone and phone_info is None:
            errors.append(f"Row {row.row_number}: Invalid phone number")
            continue
        country_code, phone = phone_info if phone_info else (None, None)
        values = RowValues(
            title=row.title,
            name=name,
            email=row.email,
            raw_phone=row.raw_phone,
            country_code=country_code,
            phone=phone,
            attributes=row.attributes,
        )
        if stored is None:
            creates.append(RowCreate(row_number=row.row_number, values=values))
        elif _differs(stored, values):
            updates.append(
                RowUpdate(participant_id=stored.participant_id, values=values)
            )
    return RowPlan(creates=creates, updates=updates, skipped=skipped, errors=errors)


def _update_values(values: RowValues) -> dict[str, object]:
    """Only the columns mapped and present in this file are written."""
    result: dict[str, object] = {"name": values.name}
    if values.title is not None:
        result["title"] = values.title or None
    if values.email is not None:
        result["email"] = values.email or None
    if values.raw_phone is not None:
        result["raw_phone"] = values.raw_phone or None
        result["country_code"] = values.country_code
        result["phone"] = values.phone
    return result


def _apply_row_tracking(
    spec: _Spec, rows: list[MappedRow]
) -> tuple[schema.rest.DataSourceSummary, list[uuid.UUID]]:
    default_region = config.get_config().app.default_country_code
    with service.db.get_session() as session:
        stored_rows = session.execute(
            select(
                schema.orm.DataSourceRow.row_number,
                schema.orm.DataSourceRow.participant_id,
                schema.orm.Participant.title,
                schema.orm.Participant.name,
                schema.orm.Participant.email,
                schema.orm.Participant.raw_phone,
                schema.orm.Participant.country_code,
                schema.orm.Participant.phone,
                schema.orm.Participant.detached,
            )
            .join(
                schema.orm.Participant,
                schema.orm.Participant.id == schema.orm.DataSourceRow.participant_id,
            )
            .where(schema.orm.DataSourceRow.data_source_id == spec.id)
        ).all()
        mapped_ids = [attribute_id for attribute_id, _ in spec.attribute_columns]
        participant_ids = [row[1] for row in stored_rows]
        stored_attributes: dict[uuid.UUID, list[tuple[uuid.UUID, str]]] = {}
        if participant_ids and mapped_ids:
            for participant_id, attribute_id, value in session.execute(
                select(
                    schema.orm.ParticipantAttribute.participant_id,
                    schema.orm.ParticipantAttribute.attribute_id,
                    schema.orm.ParticipantAttribute.value,
                ).where(
                    schema.orm.ParticipantAttribute.participant_id.in_(participant_ids),
                    schema.orm.ParticipantAttribute.attribute_id.in_(mapped_ids),
                )
            ):
                stored_attributes.setdefault(participant_id, []).append(
                    (attribute_id, value)
                )
        existing = {
            row_number: ExistingRow(
                participant_id=participant_id,
                title=title,
                name=name,
                email=email,
                raw_phone=raw_phone,
                country_code=country_code,
                phone=phone,
                detached=detached,
                attributes=tuple(stored_attributes.get(participant_id, [])),
            )
            for (
                row_number,
                participant_id,
                title,
                name,
                email,
                raw_phone,
                country_code,
                phone,
                detached,
            ) in stored_rows
        }
    plan = plan_row_tracking(existing, rows, default_region)

    created_ids: list[uuid.UUID] = []
    with service.db.get_session() as session:
        private_key = service.ticket.paseto_key(
            session.execute(
                select(schema.orm.Event.paseto_private_key).where(
                    schema.orm.Event.id == spec.event_id
                )
            ).scalar_one()
        )
        attribute_batch = service.attributes.MappedAttributeBatch(
            service.attributes.event_attribute_ids(session, spec.event_id), session
        )
        stored_attribute_maps = service.attributes.stored_values(
            session, [row_update.participant_id for row_update in plan.updates]
        )
        for create in plan.creates:
            values = create.values
            participant_id = uuid.uuid4()
            session.execute(
                insert(schema.orm.Participant).values(
                    id=participant_id,
                    event_id=spec.event_id,
                    title=values.title or None,
                    name=values.name,
                    email=values.email or None,
                    raw_phone=values.raw_phone or None,
                    country_code=values.country_code,
                    phone=values.phone,
                    ticket_token=service.ticket.generate_ticket(
                        private_key, spec.event_id, participant_id
                    ),
                    activated=True if spec.activate_new else None,
                    managed_by_data_source_id=spec.id,
                )
            )
            session.execute(
                insert(schema.orm.DataSourceRow).values(
                    data_source_id=spec.id,
                    row_number=create.row_number,
                    participant_id=participant_id,
                )
            )
            attribute_batch.plan(
                participant_id,
                list(values.attributes),
                stored_attribute_maps.setdefault(participant_id, {}),
            )
            created_ids.append(participant_id)
        for row_update in plan.updates:
            session.execute(
                update(schema.orm.Participant)
                .where(schema.orm.Participant.id == row_update.participant_id)
                .values(**_update_values(row_update.values))
            )
            attribute_batch.plan(
                row_update.participant_id,
                list(row_update.values.attributes),
                stored_attribute_maps.setdefault(row_update.participant_id, {}),
            )
        attribute_batch.flush()
        # Rows whose values matched still belong to this source — unless the
        # admin detached them; a detached participant is never (re-)claimed.
        session.execute(
            update(schema.orm.Participant)
            .where(
                schema.orm.Participant.id.in_(
                    select(schema.orm.DataSourceRow.participant_id).where(
                        schema.orm.DataSourceRow.data_source_id == spec.id
                    )
                ),
                schema.orm.Participant.managed_by_data_source_id.is_(None)
                | (schema.orm.Participant.managed_by_data_source_id != spec.id),
                schema.orm.Participant.detached.is_(False),
            )
            .values(managed_by_data_source_id=spec.id)
        )

    summary = schema.rest.DataSourceSummary(
        added=len(plan.creates),
        updated=len(plan.updates),
        skipped=len(plan.skipped),
        errors=len(plan.errors),
        # Every failing row, so the UI can list them all.
        # shortcut: cap this if a source with thousands of bad rows ever bloats
        # the stored summary and the sources response.
        error_samples=plan.errors,
    )
    return summary, created_ids


def _mapped_fields(spec: _Spec, columns: set[str]) -> set[str]:
    fields = {"name"}
    if spec.title_column in columns:
        fields.add("title")
    if spec.email_column in columns:
        fields.add("email")
    if spec.raw_phone_column in columns:
        fields.update({"raw_phone", "country_code", "phone"})
    return fields


def _apply_match(
    spec: _Spec,
    rows: list[MappedRow],
    columns: set[str],
) -> tuple[schema.rest.DataSourceSummary, list[uuid.UUID]]:
    named = [row for row in rows if row.name.strip()]
    payload = [
        schema.rest.ParticipantCreate(
            title=row.title or None,
            name=row.name.strip(),
            email=row.email or None,
            raw_phone=row.raw_phone or None,
            attributes=[
                schema.rest.AttributeWrite(id=attribute_id, value=value)
                for attribute_id, value in row.attributes
            ],
        )
        for row in named
    ]
    strategy = spec.strategy or schema.enum.DuplicateStrategy.SKIP
    match_mode = spec.name_match_mode or schema.enum.NameMatchMode.EXACT
    result = service.participants.apply_participant_rows(
        spec.event_id,
        payload,
        strategy,
        match_mode,
        spec.activate_new,
        overwrite_columns=(
            _mapped_fields(spec, columns)
            if strategy is schema.enum.DuplicateStrategy.OVERWRITE
            else None
        ),
        source_id=spec.id,
    )
    row_numbers = {id(person): row.row_number for person, row in zip(payload, named)}
    summary = schema.rest.DataSourceSummary(
        added=len(result.created),
        updated=len(result.overwritten) + len(result.merged),
        skipped=len(result.skipped) + len(rows) - len(named),
        errors=len(result.errors),
        # Every failing row, so the UI can list them all (see _apply_row_tracking).
        error_samples=[
            f"Row {row_numbers[id(error.participant)]}: {error.reason}"
            for error in result.errors
        ],
    )
    return summary, [participant.id for participant in result.created]
