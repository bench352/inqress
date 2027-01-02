import datetime
import threading
import time
import uuid
from dataclasses import dataclass

import schema.enum
import schema.rest
import schema.sse
import service.companion_stream
import service.errors
import service.event_stream
import service.events
import service.push
import service.scheduler

_SAFETY_MS = 45_000
_QUIET_SECONDS = 15.0


@dataclass
class _ActiveRing:
    token: str


_lock = threading.Lock()
_active: dict[uuid.UUID, _ActiveRing] = {}
_quiet_until: dict[uuid.UUID, float] = {}


def _job_id(event_id: uuid.UUID) -> str:
    return f"ring-for-help-{event_id}"


def _push_job_id(event_id: uuid.UUID) -> str:
    return f"ring-for-help-push-{event_id}"


def _publish_started(event_id: uuid.UUID, token: str) -> None:
    started = schema.sse.SseEvent[schema.sse.RingForHelpData](
        event_type=schema.sse.SseEventType.RING_FOR_HELP,
        type=schema.sse.SseType.NOTIFICATION,
        data=schema.sse.RingForHelpData(token=token),
    )
    service.event_stream.event_stream_manager.send(event_id, started, sticky=True)
    # Sticky replay on the companion bus is not filtered by mode; the kiosk
    # ignores this frame and owns its ring screen locally.
    service.companion_stream.companion_stream_manager.send(
        event_id, started, modes={"scanner"}, sticky=True
    )


def _end(
    event_id: uuid.UUID,
    *,
    cut_sound: bool,
    token: str | None = None,
    drop_kiosk: bool = False,
) -> None:
    with _lock:
        active = _active.get(event_id)
        if active is None:
            return
        if token is not None and active.token != token:
            return
        del _active[event_id]
        _quiet_until[event_id] = time.monotonic() + _QUIET_SECONDS

    service.scheduler.remove_job(_job_id(event_id))
    ended = schema.sse.SseEvent[schema.sse.RingForHelpEndedData](
        event_type=schema.sse.SseEventType.RING_FOR_HELP_ENDED,
        type=schema.sse.SseType.NOTIFICATION,
        data=schema.sse.RingForHelpEndedData(cut_sound=cut_sound),
    )
    admin_stream = service.event_stream.event_stream_manager
    admin_stream.clear_sticky(event_id, schema.sse.SseEventType.RING_FOR_HELP)
    admin_stream.send(event_id, ended)
    companion_stream = service.companion_stream.companion_stream_manager
    companion_stream.clear_sticky(event_id, schema.sse.SseEventType.RING_FOR_HELP)
    companion_stream.send(event_id, ended, modes={"scanner"})
    if drop_kiosk:
        service.companion_stream.send_kiosk_command(event_id, "DROP_RING")


def _expire(event_id: uuid.UUID, token: str) -> None:
    _end(event_id, cut_sound=False, token=token)


def _push_ring(event_id: uuid.UUID, event_name: str, token: str) -> None:
    # The ring can end before this job runs; a push for a ring already hung up
    # would wake devices for nothing.
    with _lock:
        active = _active.get(event_id)
        if active is None or active.token != token:
            return
    service.push.send_push(
        f"Ring for help on {event_name}",
        "A guest is waiting for staff at the reception.",
        f"/admin/events/{event_id}",
        tag=f"ring-{event_id}",
        topic=f"ring-{str(event_id)[:16]}",
        ttl=300,
        urgency="high",
        require_interaction=True,
    )


def start(event_id: uuid.UUID) -> schema.rest.RingForHelpResponse:
    event = service.events.get_event(event_id)
    if event is None:
        raise service.errors.NotFound("Event not found")

    now = time.monotonic()
    with _lock:
        for expired in [k for k, t in _quiet_until.items() if t <= now]:
            del _quiet_until[expired]
        if event_id in _active:
            return schema.rest.RingForHelpResponse(result=schema.enum.RingResult.ACTIVE)
        if now < _quiet_until.get(event_id, 0.0):
            return schema.rest.RingForHelpResponse(result=schema.enum.RingResult.QUIET)
        token = uuid.uuid4().hex
        _active[event_id] = _ActiveRing(token=token)

    run_date = datetime.datetime.now(datetime.timezone.utc)
    service.scheduler.add_job(
        _expire,
        "date",
        run_date=run_date + datetime.timedelta(milliseconds=_SAFETY_MS),
        args=(event_id, token),
        id=_job_id(event_id),
        replace_existing=True,
    )
    _publish_started(event_id, token)
    # send_push blocks per subscription, up to its 30 s timeout each; the kiosk
    # only waits 10 s for this response.
    service.scheduler.add_job(
        _push_ring,
        "date",
        run_date=run_date,
        args=(event_id, event.name, token),
        id=_push_job_id(event_id),
        replace_existing=True,
    )
    return schema.rest.RingForHelpResponse(
        result=schema.enum.RingResult.STARTED, token=token
    )


def end(event_id: uuid.UUID, *, cut_sound: bool, token: str | None = None) -> None:
    _end(event_id, cut_sound=cut_sound, token=token)


def dismiss(event_id: uuid.UUID) -> None:
    _end(event_id, cut_sound=True, drop_kiosk=True)
