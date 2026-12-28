import logging
import queue
import uuid
from collections.abc import Iterable

import fastapi
import fastapi.sse

import api.utils
import schema.rest
import service.event_stream
import service.job_registry

logger = logging.getLogger(__name__)

manager = service.event_stream.event_stream_manager
router = fastapi.APIRouter(prefix="/events/{event_id}", tags=["Streams"])


@router.get("/streams", response_class=fastapi.sse.EventSourceResponse)
def stream_events(
    event_id: uuid.UUID,
) -> Iterable[fastapi.sse.ServerSentEvent]:
    api.utils.check_event_exists(event_id)

    q: queue.Queue = manager.subscribe(event_id)
    try:
        while True:
            try:
                event = q.get(timeout=15)
                yield fastapi.sse.ServerSentEvent(data=event.model_dump(by_alias=True))
            except queue.Empty:
                # Heartbeat as a data frame: a comment dispatches nothing, so the
                # client watchdog saw silence and cut a healthy idle stream.
                yield fastapi.sse.ServerSentEvent(data={})
    except GeneratorExit:
        pass
    finally:
        manager.unsubscribe(event_id, q)


@router.get("/importResult/{result_id}")
def get_import_result(
    event_id: uuid.UUID,
    result_id: uuid.UUID,
) -> schema.rest.BulkCreateResponse:
    api.utils.check_event_exists(event_id)
    result = service.job_registry.job_registry.get_result(result_id)
    if result is None:
        raise fastapi.HTTPException(
            status_code=fastapi.status.HTTP_404_NOT_FOUND,
            detail="Result not found or expired",
        )
    return result
