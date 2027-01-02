import base64
import datetime
import json
import logging
import os
import pathlib
import threading

import sqlalchemy
import sqlalchemy.dialects.sqlite
from cryptography.hazmat.primitives import serialization
from py_vapid import Vapid  # type: ignore[import-untyped]
from pywebpush import WebPushException, webpush  # type: ignore[import-untyped]

import config
import schema.orm
import service.db
import service.from_address

logger = logging.getLogger(__name__)

_KEY_FILE_NAME = "vapid_private.pem"
_vapid_lock = threading.Lock()
_vapid_cache: Vapid | None = None


def _key_path() -> pathlib.Path:
    data_dir = pathlib.Path(__file__).resolve().parent.parent.parent / "data"
    return data_dir / _KEY_FILE_NAME


def _load_vapid() -> Vapid:
    global _vapid_cache
    with _vapid_lock:
        if _vapid_cache is not None:
            return _vapid_cache
        path = _key_path()
        if path.exists():
            os.chmod(path, 0o600)
            try:
                _vapid_cache = Vapid.from_file(private_key_file=str(path))
                return _vapid_cache
            except Exception:
                # Unreadable key file: regenerate, like service/auth.py.
                path.unlink(missing_ok=True)
        path.parent.mkdir(parents=True, exist_ok=True)
        vapid = Vapid()
        vapid.generate_keys()
        tmp = path.with_name(f"{path.name}.tmp")
        fd = os.open(tmp, os.O_CREAT | os.O_TRUNC | os.O_WRONLY, 0o600)
        try:
            with os.fdopen(fd, "wb") as handle:
                handle.write(vapid.private_pem())
            os.replace(tmp, path)  # readers never see a partial key
        except Exception:
            tmp.unlink(missing_ok=True)
            raise
        _vapid_cache = vapid
        return _vapid_cache


def public_key() -> str:
    raw = _load_vapid().public_key.public_bytes(
        serialization.Encoding.X962,
        serialization.PublicFormat.UncompressedPoint,
    )
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _vapid_sub() -> str:
    cfg = config.get_config()
    try:
        address = service.from_address.resolve_from_address(
            cfg.email_smtp.from_address, cfg.email_smtp.username
        )
    except ValueError:
        address = ""
    if "@" not in address:
        address = "inqress@localhost"
    return f"mailto:{address}"


def upsert_subscription(
    endpoint: str, p256dh: str, auth: str, user_agent: str | None
) -> None:
    now = datetime.datetime.now(datetime.timezone.utc)
    statement = sqlalchemy.dialects.sqlite.insert(schema.orm.PushSubscription).values(
        endpoint=endpoint,
        p256dh=p256dh,
        auth=auth,
        user_agent=user_agent,
        created_at=now,
        last_seen_at=now,
    )
    statement = statement.on_conflict_do_update(
        index_elements=["endpoint"],
        set_={
            "p256dh": p256dh,
            "auth": auth,
            "user_agent": user_agent,
            "last_seen_at": now,
        },
    )
    with service.db.get_session() as session:
        session.execute(statement)


def delete_subscription(endpoint: str) -> None:
    with service.db.get_session() as session:
        session.execute(
            sqlalchemy.delete(schema.orm.PushSubscription).where(
                schema.orm.PushSubscription.endpoint == endpoint
            )
        )


def send_push(
    title: str,
    body: str,
    url: str,
    *,
    tag: str,
    topic: str,
    ttl: int,
    urgency: str,
    require_interaction: bool,
) -> bool:
    try:
        if len(topic) > 32:
            raise ValueError(f"Push topic exceeds 32 chars (RFC 8030): {topic!r}")
        with service.db.get_session() as session:
            rows = session.execute(
                sqlalchemy.select(
                    schema.orm.PushSubscription.endpoint,
                    schema.orm.PushSubscription.p256dh,
                    schema.orm.PushSubscription.auth,
                )
            ).all()
        if not rows:
            return False
        vapid = _load_vapid()
        sub = _vapid_sub()
        payload = json.dumps(
            {
                "title": title,
                "body": body,
                "tag": tag,
                "requireInteraction": require_interaction,
                "data": {"url": url},
            }
        )
        for endpoint, p256dh, auth in rows:
            try:
                webpush(
                    subscription_info={
                        "endpoint": endpoint,
                        "keys": {"p256dh": p256dh, "auth": auth},
                    },
                    data=payload,
                    vapid_private_key=vapid,
                    vapid_claims={"sub": sub},
                    headers={"Urgency": urgency, "Topic": topic},
                    ttl=ttl,
                    timeout=30,
                )
            except WebPushException as error:
                status = error.status_code
                if status is None:
                    # Local validation message (e.g. malformed key), no response text.
                    logger.warning("Push rejected locally: %s", error.message)
                elif status in (404, 410):
                    delete_subscription(endpoint)
                elif status == 429:
                    logger.warning(
                        "Push rate limited (429), retry_after=%s", error.retry_after
                    )
                else:
                    logger.warning("Push failed with status %s", status)
            except Exception as error:
                # Do not log the exception text: it can contain subscription keys.
                logger.warning("Push failed: %s", error.__class__.__name__)
    except Exception as error:
        # Do not log the exception text: it can contain subscription keys.
        logger.warning("Push failed: %s", error.__class__.__name__)
        return False
    return True
