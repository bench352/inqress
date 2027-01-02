import enum
import typing

import schema.rest

T = typing.TypeVar("T")


class SseEventType(enum.StrEnum):
    CREATE_PARTICIPANT = "CREATE_PARTICIPANT"
    SEND_EMAIL = "SEND_EMAIL"
    ATTENDANCE = "ATTENDANCE"
    ATTENDANCE_CLEARED = "ATTENDANCE_CLEARED"
    WALK_IN_WAITING = "WALK_IN_WAITING"
    WALK_IN_SIGNUP = "WALK_IN_SIGNUP"
    SCAN_REFUSAL = "SCAN_REFUSAL"
    GENERATE_TICKET_QR = "GENERATE_TICKET_QR"
    EXPORT_TICKET_ZIP = "EXPORT_TICKET_ZIP"
    EXPORT_TICKET_ZIP_READY = "EXPORT_TICKET_ZIP_READY"
    CHANGE_MODE = "CHANGE_MODE"
    CHANGE_SESSION = "CHANGE_SESSION"
    DATA_SOURCE_SYNC = "DATA_SOURCE_SYNC"
    CONTROL = "CONTROL"
    PARTICIPANT_CHANGED = "PARTICIPANT_CHANGED"
    RING_FOR_HELP = "RING_FOR_HELP"
    RING_FOR_HELP_ENDED = "RING_FOR_HELP_ENDED"


class SseType(enum.StrEnum):
    PROGRESS = "PROGRESS"
    NOTIFICATION = "NOTIFICATION"
    COMMAND = "COMMAND"


class SseEvent(schema.rest.RestModel, typing.Generic[T]):
    event_type: SseEventType
    type: SseType
    data: T


class CreateParticipantProgressData(schema.rest.RestModel):
    in_progress: bool
    num_completed: int
    num_total: int
    est_remain_min: int | None = None
    num_errors: int = 0


class CreateParticipantSuccessData(schema.rest.RestModel):
    type: str = "success"
    expire_on: str
    result_id: str


class CreateParticipantErrorData(schema.rest.RestModel):
    type: str = "error"
    detail: str


class SendEmailProgressData(schema.rest.RestModel):
    in_progress: bool
    num_completed: int
    num_total: int
    est_remain_min: int | None = None
    num_errors: int = 0


class SendEmailSuccessData(schema.rest.RestModel):
    type: str = "success"


class SendEmailErrorData(schema.rest.RestModel):
    type: str = "error"
    detail: str


class AttendanceNotificationData(schema.rest.RestModel):
    participant_id: str
    session_id: str
    title: str | None = None
    name: str
    check_in_method: str
    check_in_at: str
    attributes: list[schema.rest.CheckinAttribute] = []


class AttendanceClearedData(schema.rest.RestModel):
    participant_id: str
    session_id: str


class WalkInWaitingData(schema.rest.RestModel):
    participant_id: str


class ParticipantChangedData(schema.rest.RestModel):
    participant_id: str
    # Only the fields a mutation changed are set; the frontend refetches the list.
    is_ticket_ready: bool | None = None
    is_ticket_delivered: bool | None = None
    activated: bool | None = None
    walk_in_waiting: bool | None = None


class ScanRefusalData(schema.rest.RestModel):
    reason: str
    title: str | None = None
    name: str | None = None
    attributes: list[schema.rest.CheckinAttribute] = []


class GenerateTicketQrProgressData(schema.rest.RestModel):
    in_progress: bool
    num_completed: int
    num_total: int
    est_remain_min: int | None = None
    num_errors: int = 0


class GenerateTicketQrSuccessData(schema.rest.RestModel):
    type: str = "success"


class GenerateTicketQrErrorData(schema.rest.RestModel):
    type: str = "error"
    detail: str


class ExportTicketZipProgressData(schema.rest.RestModel):
    in_progress: bool
    num_completed: int
    num_total: int
    est_remain_min: int | None = None
    num_errors: int = 0


class ExportTicketZipSuccessData(schema.rest.RestModel):
    type: str = "success"
    download_id: str
    num_errors: int = 0


class ExportTicketZipErrorData(schema.rest.RestModel):
    type: str = "error"
    detail: str


class ChangeModeData(schema.rest.RestModel):
    value: str


class ActiveSessionData(schema.rest.RestModel):
    session_id: str
    name: str


class DataSourceSyncData(schema.rest.RestModel):
    source_id: str
    source_name: str
    in_progress: bool = False
    added: int = 0
    updated: int = 0
    skipped: int = 0
    errors: int = 0
    error_samples: list[str] = []
    detail: str | None = None


class ControlCommandData(schema.rest.RestModel):
    command: str
    params: dict = {}


class RingForHelpData(schema.rest.RestModel):
    token: str


class RingForHelpEndedData(schema.rest.RestModel):
    cut_sound: bool
