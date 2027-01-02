import datetime
import re
import uuid

import pydantic.alias_generators

import schema.enum


ATTRIBUTE_VALUE_MAX_LENGTH = 200


class RestModel(pydantic.BaseModel):
    model_config = pydantic.ConfigDict(
        alias_generator=pydantic.alias_generators.to_camel,
        from_attributes=True,
        populate_by_name=True,
    )


class EventCreate(RestModel):
    name: str
    description: str = ""
    date: datetime.date


class EventPut(RestModel):
    name: str
    description: str


class EventResponse(RestModel):
    id: uuid.UUID
    name: str
    description: str
    mode: schema.enum.EventMode
    has_booth_image: bool
    sessions: list["SessionResponse"] = []


class EventModeUpdate(RestModel):
    mode: schema.enum.EventMode


def _clean_name(value: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError("Name is required")
    return cleaned


class SessionWrite(RestModel):
    id: uuid.UUID | None = None
    name: str
    date: datetime.date

    @pydantic.field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        return _clean_name(value)


class SessionsPut(RestModel):
    sessions: list[SessionWrite]


class SessionResponse(RestModel):
    id: uuid.UUID
    name: str
    date: str


class SessionListResponse(RestModel):
    sessions: list[SessionResponse]
    active_session_id: uuid.UUID


class ActiveSessionUpdate(RestModel):
    session_id: uuid.UUID


EventResponse.model_rebuild()


class EmailTemplateResponse(RestModel):
    text: str


class EmailTemplateRequest(RestModel):
    text: str


class EmailSettingsResponse(RestModel):
    subject: str | None = None
    sender_name: str | None = None
    email_on_admission: bool = False
    # Computed for the preview, not stored and not accepted on save.
    from_header: str | None = None
    from_error: str | None = None


class EmailSettingsRequest(RestModel):
    subject: str | None = None
    sender_name: str | None = None
    email_on_admission: bool = False

    @pydantic.field_validator("subject", "sender_name")
    @classmethod
    def clean(cls, v: str | None) -> str | None:
        if v is None:
            return None
        # Line breaks would otherwise reach a mail header.
        cleaned = " ".join(v.splitlines()).strip()
        if not cleaned:
            return None
        if len(cleaned) > 200:
            raise ValueError("must be at most 200 characters")
        return cleaned


class AccentColorRequest(RestModel):
    color_code: str

    @pydantic.field_validator("color_code")
    @classmethod
    def validate_hex_color(cls, v: str) -> str:
        if not re.match(r"^#[0-9a-fA-F]{6}$", v):
            raise ValueError("color_code must be a valid hex color (e.g., #FF0000)")
        return v


class AccentColorResponse(RestModel):
    color_code: str


class AttributeDefinition(RestModel):
    id: uuid.UUID | None = None
    name: str = pydantic.Field(max_length=40)
    position: int = 0
    show_on_ticket: bool = False
    show_at_checkin: bool = False
    ask_on_walk_in: bool = False


class AttributesPut(RestModel):
    attributes: list[AttributeDefinition] = []


class AttributeValue(RestModel):
    id: uuid.UUID
    name: str
    value: str = pydantic.Field(default="", max_length=ATTRIBUTE_VALUE_MAX_LENGTH)
    locked: bool = False
    ask_on_walk_in: bool = False


class AttributeColumn(RestModel):
    id: uuid.UUID
    column: str


class AttributeWrite(RestModel):
    id: uuid.UUID
    value: str = pydantic.Field(default="", max_length=ATTRIBUTE_VALUE_MAX_LENGTH)


class ParticipantCreate(RestModel):
    title: str | None = None
    name: str
    email: str | None = None
    raw_phone: str | None = None
    attributes: list[AttributeWrite] = []


class ParticipantPut(RestModel):
    title: str | None = None
    name: str
    email: str | None = None
    raw_phone: str | None = None
    attributes: list[AttributeWrite] = []

    @pydantic.field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        return _clean_name(value)


class ParticipantActivatedUpdate(RestModel):
    activated: bool


class ParticipantDetachedUpdate(RestModel):
    detached: bool


class ParticipantsCreateRequest(RestModel):
    strategy: schema.enum.DuplicateStrategy = schema.enum.DuplicateStrategy.SKIP
    name_match_mode: schema.enum.NameMatchMode = schema.enum.NameMatchMode.EXACT
    activate_new: bool = True
    data: list[ParticipantCreate] = []


class ManagedBy(RestModel):
    id: uuid.UUID
    name: str
    overwrites_details: bool


class ParticipantSession(RestModel):
    id: uuid.UUID
    name: str
    date: str
    checked_in_at: str | None = None


class ParticipantResponse(RestModel):
    id: uuid.UUID
    event_id: uuid.UUID
    title: str | None = None
    name: str
    email: str | None = None
    raw_phone: str | None = None
    country_code: str | None = None
    phone: str | None = None
    is_ticket_delivered: bool
    is_ticket_ready: bool
    sessions: list[ParticipantSession] = []
    activated: bool | None
    # None when the participant is not a walk-in.
    walk_in_code: str | None = None
    walk_in_waiting: bool = False
    # None when the participant is not managed by a data source.
    detached: bool | None = None
    managed_by: ManagedBy | None = None
    attributes: list[AttributeValue] = []


class ScanRequest(RestModel):
    ticket: str


class CheckinAttribute(RestModel):
    name: str
    value: str


class CheckinSuccessDetail(RestModel):
    title: str | None = None
    name: str
    attributes: list[CheckinAttribute] = []


class CheckinErrorDetail(RestModel):
    reason: str
    # Set when the refused scan identified the guest. Other check-in errors omit these.
    title: str | None = None
    name: str | None = None
    attributes: list[CheckinAttribute] = []


class ConflictParticipant(RestModel):
    id: uuid.UUID
    title: str | None = None
    name: str
    email: str | None = None
    country_code: str | None = None
    phone: str | None = None
    checked_in_at: str | None = None


class CheckinConflictDetail(RestModel):
    reason: str
    conflicting_participants: list[ConflictParticipant]


class CheckinResponse(RestModel):
    success: bool
    detail: CheckinSuccessDetail | CheckinConflictDetail | CheckinErrorDetail


class PhoneCheckinRequest(RestModel):
    country_code: str
    phone_no: str


class EmailCheckinRequest(RestModel):
    email: str


class ManualCheckinRequest(RestModel):
    participant_id: uuid.UUID
    session_id: uuid.UUID | None = None


class AssistedCheckinRequest(RestModel):
    participant_id: uuid.UUID


class AssistedCheckinResponse(RestModel):
    success: bool


class BulkCreateError(RestModel):
    participant: ParticipantCreate
    reason: str


class BulkCreateResponse(RestModel):
    created: list[ParticipantResponse]
    skipped: list[ParticipantCreate]
    overwritten: list[ParticipantResponse]
    merged: list[ParticipantResponse]
    errors: list[BulkCreateError]


class BulkDeleteResponse(RestModel):
    num_deleted: int


class CountryCodesResponse(RestModel):
    default: str
    options: list[str]


class SheetPreview(RestModel):
    columns: list[str]
    heads: list[list[str]]


class SpreadsheetPreviewResponse(RestModel):
    task_id: uuid.UUID
    expire_in: datetime.datetime
    sheets: dict[str, SheetPreview]


class RowMapping(RestModel):
    title_column: str | None = None
    name_column: str | None = None
    raw_phone_column: str | None = None
    email_column: str | None = None
    attribute_columns: list[AttributeColumn] = []


class SpreadsheetImportRequest(RestModel):
    task_id: uuid.UUID
    sheet_name: str
    strategy: schema.enum.DuplicateStrategy
    name_match_mode: schema.enum.NameMatchMode
    row_mapping: RowMapping
    activate_new: bool = True


class DataSourceHeader(RestModel):
    name: str
    value: str


class DataSourceBase(RestModel):
    name: str
    headers: list[DataSourceHeader] = []
    sheet_name: str
    tracking: schema.enum.DataSourceTracking
    strategy: schema.enum.DuplicateStrategy | None = None
    name_match_mode: schema.enum.NameMatchMode | None = None
    activate_new: bool = True
    title_column: str | None = None
    name_column: str
    raw_phone_column: str | None = None
    email_column: str | None = None
    attribute_columns: list[AttributeColumn] = []


class DataSourceCreate(DataSourceBase):
    url: str
    attribute_columns: list[AttributeColumn]


class DataSourceUpdate(DataSourceBase):
    clear_row_links: bool = False
    attribute_columns: list[AttributeColumn]


class DataSourceActivatedUpdate(RestModel):
    activated: bool


class DataSourceConflictDetail(RestModel):
    code: str
    message: str


class DataSourceSummary(RestModel):
    added: int = 0
    updated: int = 0
    skipped: int = 0
    errors: int = 0
    error_samples: list[str] = []


class DataSourceResponse(DataSourceBase):
    id: uuid.UUID
    url: str
    activated: bool
    last_attempt_at: str | None = None
    last_success_at: str | None = None
    last_error: str | None = None
    last_summary: DataSourceSummary | None = None
    sync_skipped: bool = False


class DataSourcePreviewRequest(RestModel):
    url: str
    headers: list[DataSourceHeader] = []


class DataSourcePreviewResponse(RestModel):
    sheets: dict[str, SheetPreview]


class PushSubscriptionKeys(RestModel):
    p256dh: str = pydantic.Field(min_length=1, max_length=200)
    auth: str = pydantic.Field(min_length=1, max_length=200)


class PushSubscriptionUpsert(RestModel):
    endpoint: str = pydantic.Field(min_length=1, max_length=2048)
    keys: PushSubscriptionKeys


class PushSubscriptionDelete(RestModel):
    endpoint: str = pydantic.Field(min_length=1, max_length=2048)


class InfoResponse(RestModel):
    org_name: str | None
    from_header: str
    from_error: str | None = None
    email_footer_enabled: bool
    email_configured: bool
    app_version: str
    max_upload_mb: int
    push_public_key: str


class CompanionSessionRequest(RestModel):
    event_id: uuid.UUID
    # Real pairing tokens are 43 chars; cap the field so a huge body is rejected early.
    token: str = pydantic.Field(max_length=128)


class CompanionSessionResponse(RestModel):
    event_id: uuid.UUID
    name: str


class CompanionTokenResponse(RestModel):
    token: str


class KioskMessageRequest(RestModel):
    message: str


class KioskMessageResponse(RestModel):
    message: str


class WalkInSettingsRequest(RestModel):
    enabled: bool


class WalkInSettingsResponse(RestModel):
    enabled: bool
    link: str
    has_waiting_image: bool


class WalkInSignupRequest(RestModel):
    title: str | None = pydantic.Field(default=None, max_length=20)
    name: str = pydantic.Field(max_length=200)
    phone: str | None = pydantic.Field(default=None, max_length=32)
    email: str | None = pydantic.Field(default=None, max_length=320)
    attributes: list[AttributeWrite] = []


class WalkInFormAttribute(RestModel):
    id: uuid.UUID
    name: str


class WalkInFormResponse(RestModel):
    event_name: str
    session_name: str
    session_date: str
    open: bool
    attributes: list[WalkInFormAttribute] = []


class WalkInCodeResponse(RestModel):
    event_name: str
    session_name: str
    session_date: str
    code: str


class WalkInAcceptRequest(RestModel):
    code: str = pydantic.Field(min_length=6, max_length=6)

    @pydantic.field_validator("code")
    @classmethod
    def validate_code(cls, v: str) -> str:
        if not (v.isascii() and v.isdigit()):
            raise ValueError("code must be 6 digits")
        return v


class WalkInGuest(RestModel):
    participant_id: uuid.UUID
    title: str | None = None
    name: str


class WalkInAcceptResponse(RestModel):
    guest: WalkInGuest | None = None


class WalkInCancelRequest(RestModel):
    participant_id: uuid.UUID


class RingForHelpResponse(RestModel):
    result: schema.enum.RingResult
    # Set only when this caller owns the ring, so it can end it later.
    token: str | None = None


class RingForHelpEndRequest(RestModel):
    cut_sound: bool
    # None ends whatever is active: admin dismiss is authoritative.
    token: str | None = None
