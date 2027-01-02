"""Runtime start and stop for the app lifespan.

Reads config fresh on start so the import graph carries no process-wide state.
"""

import logging
import pathlib

from alembic.config import Config
from alembic import command

import config
import service.companion_stream
import service.data_source
import service.db
import service.event_stream
import service.scheduler

logger = logging.getLogger(__name__)


def start() -> None:
    """Run migrations, warn about rate limiting, and start background jobs."""
    rate_limit = config.get_config().auth.login_rate_limit
    if rate_limit.enabled and not rate_limit.trusted_proxies:
        logger.warning(
            "Login rate limiting is enabled but trusted_proxies is empty; "
            "behind a reverse proxy all clients share one bucket and a few "
            "failed logins can lock everyone out. Set "
            "auth.login_rate_limit.trusted_proxies to your proxy's address."
        )
    logger.info("Running DB migrations")
    alembic_cfg = Config(
        str(pathlib.Path(__file__).resolve().parents[1] / "alembic.ini")
    )
    command.upgrade(alembic_cfg, "head")
    logger.info("DB migrations completed!")
    service.scheduler.start()
    service.data_source.schedule_poller()


def stop() -> None:
    """Stop background jobs, dispose the engine, and end open streams."""
    service.data_source.unschedule_poller()
    service.scheduler.shutdown(wait=False)
    service.db.dispose_engine()
    service.event_stream.event_stream_manager.shutdown()
    service.companion_stream.companion_stream_manager.shutdown()
