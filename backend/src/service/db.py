import contextlib
import pathlib
import typing

from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session

_DB_DIR = pathlib.Path(__file__).resolve().parent.parent.parent / "data"
_DB_PATH = _DB_DIR / "inqress.db"

_DB_DIR.mkdir(parents=True, exist_ok=True)
ENGINE = create_engine(f"sqlite:///{_DB_PATH}", connect_args={"timeout": 30})


@event.listens_for(ENGINE, "connect")
def _set_sqlite_pragma(dbapi_connection, connection_record):
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys = ON")
    # WAL lets check-ins read while a large import/sync writes.
    cursor.execute("PRAGMA journal_mode=WAL")
    cursor.close()


def dispose_engine() -> None:
    """Close the engine's pooled connections on shutdown."""
    ENGINE.dispose()


@contextlib.contextmanager
def get_session() -> typing.Generator[Session, None, None]:
    session = Session(ENGINE)
    try:
        yield session
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()
