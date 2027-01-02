import enum


class EventMode(enum.StrEnum):
    DISABLED = "disabled"
    TEST = "test"
    LIVE = "live"


class CheckinMethod(enum.StrEnum):
    SCAN = "scan"
    PHONE = "phone"
    EMAIL = "email"
    MANUAL = "manual"
    WALK_IN = "walk-in"


class DuplicateStrategy(enum.StrEnum):
    SKIP = "skip"
    OVERWRITE = "overwrite"
    SMART_MERGE = "smartMerge"


class NameMatchMode(enum.StrEnum):
    EXACT = "exact"
    FUZZY = "fuzzy"


class DataSourceTracking(enum.StrEnum):
    ROW = "row"
    MATCH = "match"


class RingResult(enum.StrEnum):
    STARTED = "started"
    ACTIVE = "active"
    QUIET = "quiet"
