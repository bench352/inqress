import asyncio
import enum
import logging
import threading
import uuid

import schema.sse

logger = logging.getLogger(__name__)


class StickyPolicy(enum.Enum):
    """When a sticky event is forgotten."""

    UNTIL_TERMINAL = "until_terminal"
    UNTIL_LAST_UNSUBSCRIBE = "until_last_unsubscribe"


class StreamBus:
    """Per-event fan-out with replayable sticky events.

    ``sticky_policy`` decides when a sticky event is dropped: on a terminal
    progress event (admin streams) or when the last subscriber leaves
    (companion streams). Admin subscribers use ``mode=None``.

    Subscriptions are asyncio queues bound to the subscriber's running loop.
    Sync publishers push through ``loop.call_soon_threadsafe`` so a worker
    thread never enqueues from outside the subscriber's loop.
    """

    def __init__(self, *, sticky_policy: StickyPolicy) -> None:
        self._lock = threading.Lock()
        self._sticky_policy = sticky_policy
        self._connections: dict[
            uuid.UUID,
            list[tuple[asyncio.Queue, str | None, asyncio.AbstractEventLoop]],
        ] = {}
        self._sticky: dict[
            uuid.UUID, dict[schema.sse.SseEventType, schema.sse.SseEvent]
        ] = {}

    def subscribe(self, event_id: uuid.UUID, mode: str | None = None) -> asyncio.Queue:
        loop = asyncio.get_running_loop()
        q: asyncio.Queue = asyncio.Queue()
        with self._lock:
            self._connections.setdefault(event_id, []).append((q, mode, loop))
            for event in self._sticky.get(event_id, {}).values():
                q.put_nowait(event)
        return q

    def unsubscribe(self, event_id: uuid.UUID, q: asyncio.Queue) -> None:
        with self._lock:
            conns = self._connections.get(event_id, [])
            remaining = [(qq, m, lp) for qq, m, lp in conns if qq is not q]
            if remaining:
                self._connections[event_id] = remaining
            else:
                self._connections.pop(event_id, None)
                if self._sticky_policy is StickyPolicy.UNTIL_LAST_UNSUBSCRIBE:
                    self._sticky.pop(event_id, None)

    @staticmethod
    def _deliver(
        q: asyncio.Queue, loop: asyncio.AbstractEventLoop, item: object
    ) -> bool:
        """Thread-safe enqueue onto a subscriber's loop; skip closed loops."""
        if loop.is_closed():
            return False
        try:
            loop.call_soon_threadsafe(q.put_nowait, item)
        except RuntimeError:
            return False
        return True

    def send(
        self,
        event_id: uuid.UUID,
        event: schema.sse.SseEvent,
        *,
        modes: set[str] | None = None,
        sticky: bool = False,
    ) -> int:
        sent = 0
        with self._lock:
            if sticky:
                self._sticky.setdefault(event_id, {})[event.event_type] = event
            if (
                self._sticky_policy is StickyPolicy.UNTIL_TERMINAL
                and event.type == schema.sse.SseType.PROGRESS
                and hasattr(event.data, "in_progress")
                and not event.data.in_progress
            ):
                self._sticky.get(event_id, {}).pop(event.event_type, None)
            for q, m, loop in self._connections.get(event_id, []):
                if modes is None or m in modes:
                    if self._deliver(q, loop, event):
                        sent += 1
        return sent

    def clear_sticky(
        self, event_id: uuid.UUID, event_type: schema.sse.SseEventType
    ) -> None:
        with self._lock:
            self._sticky.get(event_id, {}).pop(event_type, None)

    def close_all(self, event_id: uuid.UUID) -> None:
        with self._lock:
            for q, _mode, loop in self._connections.get(event_id, []):
                self._deliver(q, loop, None)

    def count(self, event_id: uuid.UUID, mode: str | None = None) -> int:
        with self._lock:
            conns = self._connections.get(event_id, [])
            if mode is None:
                return len(conns)
            return sum(1 for _, m, _lp in conns if m == mode)

    def get_modes_counts(self, event_id: uuid.UUID) -> tuple[int, int]:
        with self._lock:
            conns = self._connections.get(event_id, [])
            kiosks = sum(1 for _, m, _lp in conns if m == "kiosk")
            scanners = sum(1 for _, m, _lp in conns if m == "scanner")
            return kiosks, scanners


event_stream_manager = StreamBus(sticky_policy=StickyPolicy.UNTIL_TERMINAL)
