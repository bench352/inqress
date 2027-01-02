import datetime
import logging
import uuid
from typing import NamedTuple

from sqlalchemy import select, update

import schema.enum
import schema.orm
import schema.rest
import schema.sse
import service.db
import service.email
import service.event_stream
import service.job_registry
import service.participants
import service.push
import service.scheduler
import service.ticket

from .fetch import fetch_bytes
from .planning import (
    _Spec,
    _apply_match,
    _apply_row_tracking,
    _now,
    map_numbered_rows,
    sheet_columns,
)
from .preview import parse_fetched_file

logger = logging.getLogger(__name__)


def _load_spec(source_id: uuid.UUID) -> _Spec | None:
    with service.db.get_session() as session:
        row = (
            session.execute(
                select(schema.orm.DataSource).where(
                    schema.orm.DataSource.id == source_id
                )
            )
            .scalars()
            .first()
        )
        if row is None:
            return None
        attribute_columns = tuple(
            (attribute_id, column_name)
            for attribute_id, column_name in session.execute(
                select(
                    schema.orm.DataSourceAttribute.attribute_id,
                    schema.orm.DataSourceAttribute.column_name,
                )
                .join(
                    schema.orm.EventAttribute,
                    schema.orm.EventAttribute.id
                    == schema.orm.DataSourceAttribute.attribute_id,
                )
                .where(schema.orm.DataSourceAttribute.data_source_id == row.id)
                .order_by(schema.orm.EventAttribute.position)
            ).all()
        )
        return _Spec(
            id=row.id,
            event_id=row.event_id,
            name=row.name,
            url=row.url,
            headers=[schema.rest.DataSourceHeader(**header) for header in row.headers],
            sheet_name=row.sheet_name,
            tracking=schema.enum.DataSourceTracking(row.tracking),
            strategy=(
                schema.enum.DuplicateStrategy(row.strategy)
                if row.strategy is not None
                else None
            ),
            name_match_mode=(
                schema.enum.NameMatchMode(row.name_match_mode)
                if row.name_match_mode is not None
                else None
            ),
            activate_new=row.activate_new,
            title_column=row.title_column,
            name_column=row.name_column,
            raw_phone_column=row.raw_phone_column,
            email_column=row.email_column,
            attribute_columns=attribute_columns,
        )


def _set_attempt(source_id: uuid.UUID) -> None:
    with service.db.get_session() as session:
        session.execute(
            update(schema.orm.DataSource)
            .where(schema.orm.DataSource.id == source_id)
            .values(last_attempt_at=_now())
        )


def _record_failure(source_id: uuid.UUID, message: str) -> None:
    with service.db.get_session() as session:
        session.execute(
            update(schema.orm.DataSource)
            .where(schema.orm.DataSource.id == source_id)
            .values(last_error=message)
        )


def _record_success(
    source_id: uuid.UUID, summary: schema.rest.DataSourceSummary
) -> None:
    with service.db.get_session() as session:
        session.execute(
            update(schema.orm.DataSource)
            .where(schema.orm.DataSource.id == source_id)
            .values(
                last_error=None,
                last_success_at=_now(),
                last_summary=summary.model_dump(by_alias=True),
            )
        )


class _PushNotice(NamedTuple):
    event_name: str
    notified: bool


def _push_notice(source_id: uuid.UUID) -> _PushNotice | None:
    with service.db.get_session() as session:
        row = session.execute(
            select(schema.orm.Event.name, schema.orm.DataSource.push_error_notified)
            .join(
                schema.orm.Event,
                schema.orm.Event.id == schema.orm.DataSource.event_id,
            )
            .where(schema.orm.DataSource.id == source_id)
        ).first()
    return None if row is None else _PushNotice(row[0], row[1])


def _set_push_error_notified(source_id: uuid.UUID, value: bool) -> None:
    with service.db.get_session() as session:
        session.execute(
            update(schema.orm.DataSource)
            .where(schema.orm.DataSource.id == source_id)
            .values(push_error_notified=value)
        )


def _send_sync_event(
    event_id: uuid.UUID,
    source_id: uuid.UUID,
    source_name: str,
    in_progress: bool,
    summary: schema.rest.DataSourceSummary | None = None,
    detail: str | None = None,
) -> None:
    """Tell the UI a sync started (kept for browsers that connect mid-sync) or ended."""
    service.event_stream.event_stream_manager.send(
        event_id,
        schema.sse.SseEvent[schema.sse.DataSourceSyncData](
            event_type=schema.sse.SseEventType.DATA_SOURCE_SYNC,
            type=schema.sse.SseType.PROGRESS,
            data=schema.sse.DataSourceSyncData(
                source_id=str(source_id),
                source_name=source_name,
                in_progress=in_progress,
                added=summary.added if summary else 0,
                updated=summary.updated if summary else 0,
                skipped=summary.skipped if summary else 0,
                errors=summary.errors if summary else 0,
                error_samples=summary.error_samples if summary else [],
                detail=detail,
            ),
        ),
        sticky=in_progress,
    )


def _error_text(error: Exception) -> str:
    text = str(error).strip()
    return text if text else error.__class__.__name__


class SyncFollowUp(NamedTuple):
    source_id: uuid.UUID
    event_id: uuid.UUID
    source_name: str
    added: int
    notice: _PushNotice | None
    admission_ids: list[uuid.UUID]


def _run_followup(followup: SyncFollowUp) -> None:
    """Push and admission mail, run after the import lock is released."""
    try:
        notice = followup.notice
        if notice is not None:
            if followup.added > 0:
                service.push.send_push(
                    f"New registrations on {notice.event_name}",
                    f"{followup.added} new participants added via "
                    f"{followup.source_name}",
                    f"/admin/events/{followup.event_id}",
                    tag=f"sync-{followup.source_id}",
                    topic=f"sync-{str(followup.source_id)[:16]}",
                    ttl=3600,
                    urgency="normal",
                    require_interaction=False,
                )
            if notice.notified:
                if service.push.send_push(
                    f"Data sync is restored on {notice.event_name}",
                    f"Error is resolved on {followup.source_name}",
                    f"/admin/events/{followup.event_id}/dataSources",
                    tag=f"ds-{followup.source_id}",
                    topic=f"ds-{str(followup.source_id)[:16]}",
                    ttl=3600,
                    urgency="normal",
                    require_interaction=False,
                ):
                    _set_push_error_notified(followup.source_id, False)
        if followup.admission_ids:
            service.email.send_admission_emails(
                followup.event_id, followup.admission_ids
            )
    except Exception:
        logger.exception(
            "Data source follow-up failed for source %s", followup.source_id
        )


def schedule_followup(followup: SyncFollowUp) -> None:
    """Queue push and admission mail after the import lock is released."""
    service.scheduler.add_job(
        _run_followup,
        "date",
        run_date=datetime.datetime.now(datetime.timezone.utc),
        args=(followup,),
    )


def sync_source(source_id: uuid.UUID, event_id: uuid.UUID) -> SyncFollowUp | None:
    """Fetch one source and apply it. The caller holds the event's import lock."""
    spec = _load_spec(source_id)
    if spec is None:
        # Deleted before the job ran. Clear the sticky progress without a toast.
        _send_sync_event(event_id, source_id, "", in_progress=False)
        return None
    _set_attempt(spec.id)
    _send_sync_event(spec.event_id, spec.id, spec.name, in_progress=True)
    try:
        data, content_type = fetch_bytes(spec.url, spec.headers)
        workbook = parse_fetched_file(data, content_type, spec.url)
        fresh = _load_spec(source_id)
        if fresh is None:
            # Deleted while downloading. Do not apply its rows; just end the job
            # so the "Syncing..." chip clears.
            _send_sync_event(event_id, source_id, "", in_progress=False)
            return None
        rows = map_numbered_rows(workbook, fresh)
        if fresh.tracking is schema.enum.DataSourceTracking.ROW:
            summary, created_ids = _apply_row_tracking(fresh, rows)
        else:
            summary, created_ids = _apply_match(
                fresh, rows, sheet_columns(workbook, fresh.sheet_name)
            )
    except Exception as e:
        logger.warning("Data source '%s' sync failed: %s", spec.name, e)
        if _load_spec(spec.id) is None:
            _send_sync_event(event_id, source_id, "", in_progress=False)
            return None
        detail = _error_text(e)
        _record_failure(spec.id, detail)
        _send_sync_event(
            spec.event_id, spec.id, spec.name, in_progress=False, detail=detail
        )
        notice = _push_notice(spec.id)
        if notice is not None and not notice.notified:
            if service.push.send_push(
                f"Data sync could not work on {notice.event_name}",
                f"Data sync from {spec.name} encountered an error",
                f"/admin/events/{spec.event_id}/dataSources?syncErrors={spec.id}",
                tag=f"ds-{spec.id}",
                topic=f"ds-{str(spec.id)[:16]}",
                ttl=3600,
                urgency="normal",
                require_interaction=False,
            ):
                _set_push_error_notified(spec.id, True)
        return None

    _record_success(spec.id, summary)
    _send_sync_event(
        spec.event_id, spec.id, spec.name, in_progress=False, summary=summary
    )
    if summary.added or summary.updated or summary.skipped or summary.errors:
        logger.info(
            "Data source '%s' synced: %d added, %d updated, %d skipped, %d with errors",
            spec.name,
            summary.added,
            summary.updated,
            summary.skipped,
            summary.errors,
        )
    if created_ids and service.job_registry.job_registry.mark_job_active(
        spec.event_id, "ticket_qr"
    ):
        try:
            service.ticket.generate_qrs_task(spec.event_id, created_ids, notify=False)
        except Exception:
            logger.exception(
                "Ticket image generation failed for data source '%s'", spec.name
            )
        finally:
            service.job_registry.job_registry.mark_job_done(spec.event_id, "ticket_qr")
        for pid in created_ids:
            service.participants.notify_participant_changed(
                spec.event_id, pid, is_ticket_ready=True
            )
    admission_ids = created_ids if created_ids and fresh.activate_new else []
    notice = _push_notice(spec.id)
    if notice is not None and summary.added == 0 and not notice.notified:
        notice = None
    if notice is None and not admission_ids:
        return None
    return SyncFollowUp(
        source_id=spec.id,
        event_id=spec.event_id,
        source_name=spec.name,
        added=summary.added,
        notice=notice,
        admission_ids=admission_ids,
    )


def run_sync_task(source_id: uuid.UUID, event_id: uuid.UUID) -> None:
    """Save and Sync now call this. They have taken the event's import lock."""
    followup: SyncFollowUp | None = None
    try:
        followup = sync_source(source_id, event_id)
    finally:
        service.job_registry.job_registry.mark_job_done(event_id, "import")
    if followup is not None:
        schedule_followup(followup)
