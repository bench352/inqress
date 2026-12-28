import datetime
import threading
import uuid

import schema.rest
import service.scheduler


class JobRegistry:
    """Per-event job locks plus short-lived bulk-import results."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._active_jobs: dict[uuid.UUID, set[str]] = {}
        self._results: dict[
            uuid.UUID, tuple[datetime.datetime, schema.rest.BulkCreateResponse]
        ] = {}

    def is_job_active(self, event_id: uuid.UUID, job_type: str) -> bool:
        with self._lock:
            return job_type in self._active_jobs.get(event_id, set())

    def mark_job_active(self, event_id: uuid.UUID, job_type: str) -> bool:
        with self._lock:
            jobs = self._active_jobs.setdefault(event_id, set())
            if job_type in jobs:
                return False
            jobs.add(job_type)
            return True

    def mark_job_done(self, event_id: uuid.UUID, job_type: str) -> None:
        with self._lock:
            self._active_jobs.get(event_id, set()).discard(job_type)

    def store_result(
        self,
        result_id: uuid.UUID,
        data: schema.rest.BulkCreateResponse,
        ttl_minutes: int = 30,
    ) -> None:
        expiry = datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(
            minutes=ttl_minutes
        )
        with self._lock:
            self._results[result_id] = (expiry, data)
        service.scheduler.add_job(
            self._cleanup_result,
            "date",
            run_date=expiry,
            args=(result_id,),
            id=f"result-{result_id}",
        )

    def get_result(self, result_id: uuid.UUID) -> schema.rest.BulkCreateResponse | None:
        with self._lock:
            entry = self._results.get(result_id)
            if entry is None:
                return None
            expiry, data = entry
            if datetime.datetime.now(datetime.timezone.utc) > expiry:
                del self._results[result_id]
                return None
            return data

    def _cleanup_result(self, result_id: uuid.UUID) -> None:
        with self._lock:
            self._results.pop(result_id, None)


job_registry = JobRegistry()
