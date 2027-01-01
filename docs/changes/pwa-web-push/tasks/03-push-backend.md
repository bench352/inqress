# 03 — Push backend

Estimate: ~250 changed lines

## Scope

Store device subscriptions, generate VAPID keys, and send pushes.

## Spec

| Area | Change |
|---|---|
| `backend/pyproject.toml` | Add `pywebpush` (>= 2.5). |
| `backend/src/service/push.py` | VAPID bootstrap: generate a P-256 key pair into the data dir on first call, file mode 0600, never committed. `send_push(title, body, url, *, tag, topic, ttl, urgency, require_interaction)` sends to every row via `pywebpush.webpush`. VAPID `sub` is `mailto:` plus the SMTP sender from `resolve_from_address`; fallback `mailto:inqress@localhost`. A 404 or 410 response deletes the row. A 429 logs with `retry_after` and continues. `topic` is at most 32 characters (RFC 8030 §5.4); `send_push` raises `ValueError` above that. Public key exposed base64url. |
| `backend/src/schema/orm.py` | `PushSubscription`: endpoint unique, p256dh, auth, user_agent nullable, created_at, last_seen_at. `DataSource.push_error_notified` bool default false. |
| `backend/src/alembic/versions/<new>_add_push.py` | One revision on the current head: create `push_subscription`, add the `data_source` column. |
| `backend/src/api/push.py` | Session-authed router: `POST /api/push/subscriptions` upserts by endpoint. `DELETE /api/push/subscriptions` takes the endpoint in the body. |
| `backend/src/main.py` | Include the push router. |
| `backend/src/schema/rest.py`, `backend/src/api/admin.py` | Info response gains `pushPublicKey`. |

No config field is added, so the config examples stay as they are.

## Verify

- From `backend/`: `uv run ruff format --check src/`, `uv run ruff check src/`, `uv run mypy src/`.
- First start creates the key file under the data dir with mode 0600.
- Subscribe with a DevTools-generated subscription: the row exists and a test send delivers. DELETE removes the row. A stored endpoint answering 410 deletes its row.

Security: `auth` is a subscription secret and is never logged. The VAPID private key lives only in the data dir.
