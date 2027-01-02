import datetime
import logging

from sqlalchemy import select

import config
import schema.orm
import service.db
import service.job_registry
import service.scheduler

from .sync import schedule_followup, sync_source

logger = logging.getLogger(__name__)


def _is_due(last_attempt_at: str | None, cutoff: datetime.datetime) -> bool:
    if last_attempt_at is None:
        return True
    try:
        attempted = datetime.datetime.fromisoformat(last_attempt_at)
    except ValueError:
        return True
    if attempted.tzinfo is None:
        attempted = attempted.replace(tzinfo=datetime.timezone.utc)
    return attempted <= cutoff


def _poll_once() -> None:
    # fresh=: the interval is re-read from the file, so the due window must match it.
    minutes = max(1, config.get_config(fresh=True).app.data_source_poll_minutes)
    cutoff = datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(
        minutes=minutes
    )
    with service.db.get_session() as session:
        due = [
            (row.id, row.event_id)
            for row in session.execute(
                select(schema.orm.DataSource).where(
                    schema.orm.DataSource.activated.is_(True)
                )
            )
            .scalars()
            .all()
            if _is_due(row.last_attempt_at, cutoff)
        ]

    if not due:
        return
    logger.info("Data source poll: %d source(s) due", len(due))

    registry = service.job_registry.job_registry
    for source_id, event_id in due:
        if not registry.mark_job_active(event_id, "import"):
            continue
        followup = None
        try:
            followup = sync_source(source_id, event_id)
        except Exception:
            logger.exception("Data source %s sync failed in a poll cycle", source_id)
        finally:
            registry.mark_job_done(event_id, "import")
        if followup is not None:
            schedule_followup(followup)


def _poll_interval_seconds() -> float:
    """Seconds between poll cycles, re-read from the config file every time."""
    minutes = max(1, config.get_config(fresh=True).app.data_source_poll_minutes)
    return float(minutes * 60)


def _poll_job() -> None:
    """One scheduler tick: sync due sources, then re-arm at the fresh interval."""
    try:
        _poll_once()
    except Exception:
        logger.exception("Data source poll cycle failed")
    # Re-arm with the freshly read interval so an edited config applies on the
    # next tick without a restart.
    service.scheduler.add_job(
        _poll_job,
        trigger="interval",
        seconds=_poll_interval_seconds(),
        id="data_source_poller",
        replace_existing=True,
    )


def schedule_poller() -> None:
    """Register the single interval poll job on the shared scheduler."""
    service.scheduler.add_job(
        _poll_job,
        trigger="interval",
        seconds=_poll_interval_seconds(),
        id="data_source_poller",
        replace_existing=True,
    )
    logger.info(
        "Data source poller scheduled every %d minute(s)",
        int(_poll_interval_seconds() // 60),
    )


def unschedule_poller() -> None:
    """Remove the poll job; a missing job is a no-op."""
    service.scheduler.remove_job("data_source_poller")
