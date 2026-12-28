"""One shared APScheduler 3.x background scheduler.

The app lifespan (main.py) starts and stops it. Periodic data-source sync and
delayed cleanup run as jobs here instead of on raw threads or timers. A small
thread pool with coalesce + max_instances=1 keeps a slow job from stacking up
behind itself; misfire_grace_time lets a briefly-blocked job still fire.
"""

import logging
import typing

from apscheduler.executors.pool import ThreadPoolExecutor  # type: ignore[import-untyped]
from apscheduler.job import Job  # type: ignore[import-untyped]
from apscheduler.jobstores.base import JobLookupError  # type: ignore[import-untyped]
from apscheduler.jobstores.memory import MemoryJobStore  # type: ignore[import-untyped]
from apscheduler.schedulers.background import (  # type: ignore[import-untyped]
    BackgroundScheduler,
)
from apscheduler.triggers.base import BaseTrigger  # type: ignore[import-untyped]

logger = logging.getLogger(__name__)

_scheduler = BackgroundScheduler(
    executors={"default": ThreadPoolExecutor(max_workers=4)},
    jobstores={"default": MemoryJobStore()},
    job_defaults={"coalesce": True, "misfire_grace_time": 60, "max_instances": 1},
)


def start() -> None:
    """Start the scheduler thread. Called once from the app lifespan."""
    _scheduler.start()
    logger.info("Background scheduler started")


def shutdown(wait: bool = False) -> None:
    """Stop the scheduler; wait=False lets the process exit without joining jobs."""
    _scheduler.shutdown(wait=wait)
    logger.info("Background scheduler stopped")


def add_job(
    func: typing.Callable[..., typing.Any],
    trigger: str | BaseTrigger | None = None,
    args: typing.Sequence[typing.Any] | None = None,
    kwargs: typing.Mapping[str, typing.Any] | None = None,
    id: str | None = None,
    replace_existing: bool = False,
    **trigger_args: typing.Any,
) -> Job:
    """Schedule a job (interval/date/cron) on the shared instance."""
    return _scheduler.add_job(
        func,
        trigger,
        args=args,
        kwargs=kwargs,
        id=id,
        replace_existing=replace_existing,
        **trigger_args,
    )


def remove_job(job_id: str, jobstore: str | None = None) -> None:
    """Remove a job by id; a missing id is a no-op so shutdown stays idempotent."""
    try:
        _scheduler.remove_job(job_id, jobstore=jobstore)
    except JobLookupError:
        pass
