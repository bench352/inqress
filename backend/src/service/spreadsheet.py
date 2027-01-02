import csv
import datetime
import io
import itertools
import math
import threading
import uuid
import zipfile

from collections.abc import Sequence

import openpyxl

import config
import schema.rest
import service.scheduler

CacheEntry = tuple[dict[str, tuple[list[str], list[list[str]], int]], datetime.datetime]
_cache: dict[uuid.UUID, CacheEntry] = {}
_cache_lock = threading.Lock()
_CACHE_TTL = datetime.timedelta(minutes=30)


def _cleanup(task_id: uuid.UUID) -> None:
    with _cache_lock:
        _cache.pop(task_id, None)


def _cell_text(value: object) -> str:
    # str(91234567.0) is '91234567.0'; the phone parser reads the dot as a separator.
    if isinstance(value, float) and math.isfinite(value) and value.is_integer():
        # shortcut: integer floats only; a non-integer or already-rounded sheet number cannot be recovered.
        return format(int(value), "d")
    return "" if value is None else str(value)


def _row_limit_error(limit: int) -> ValueError:
    return ValueError(f"Spreadsheet exceeds the import limit of {limit} rows")


def _take_first_nonempty_as_header(
    rows: Sequence[Sequence],
) -> tuple[list[str], list[list[str]], int]:
    """Skip leading blank rows; use the first non-empty row as the column headers.

    Returns (columns, data_rows, header_row) where header_row is 1-based
    in the original spreadsheet (first non-blank row)."""
    if not rows:
        return [], [], 0

    # skip leading rows that are entirely blank
    start = 0
    for i, row in enumerate(rows):
        if any(_cell_text(c).strip() for c in row):
            start = i
            break
    else:
        return [], [], 0

    columns = [_cell_text(c) for c in rows[start]]
    data = [
        [_cell_text(c) for c in row] for row in itertools.islice(rows, start + 1, None)
    ]
    header_row = start + 1  # convert 0-based index to 1-based sheet row
    return columns, data, header_row


def _parse_xlsx(file_bytes: bytes) -> dict[str, tuple[list[str], list[list[str]], int]]:
    app = config.get_config().app
    uncompressed_cap = (
        app.max_upload_mb * 1024 * 1024 * app.max_import_uncompressed_multiplier
    )
    # Reject zip bombs from the declared sizes before openpyxl inflates anything.
    with zipfile.ZipFile(io.BytesIO(file_bytes)) as zf:
        if sum(info.file_size for info in zf.infolist()) > uncompressed_cap:
            raise ValueError("Spreadsheet is too large when uncompressed")
    wb: openpyxl.Workbook | None = None
    try:
        wb = openpyxl.load_workbook(
            io.BytesIO(file_bytes), read_only=True, data_only=True
        )
        result: dict[str, tuple[list[str], list[list[str]], int]] = {}
        total_rows = 0
        for sheet_name in wb.sheetnames:
            rows: list[Sequence] = []
            for row in wb[sheet_name].iter_rows(values_only=True):
                total_rows += 1
                if total_rows > app.max_import_rows:
                    raise _row_limit_error(app.max_import_rows)
                rows.append(row)
            if not rows:
                result[sheet_name] = ([], [], 0)
                continue
            result[sheet_name] = _take_first_nonempty_as_header(rows)
        return result
    finally:
        if wb is not None:
            wb.close()


def _parse_csv(file_bytes: bytes) -> dict[str, tuple[list[str], list[list[str]], int]]:
    try:
        text = file_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        # Excel-on-Windows CSVs are usually cp1252, not UTF-8.
        try:
            text = file_bytes.decode("cp1252")
        except UnicodeDecodeError:
            raise ValueError("Unsupported file encoding") from None
    reader = csv.reader(io.StringIO(text))
    max_rows = config.get_config().app.max_import_rows
    rows: list[Sequence] = []
    for row in reader:
        if len(rows) >= max_rows:
            raise _row_limit_error(max_rows)
        rows.append(row)
    if not rows:
        return {"Sheet1": ([], [], 0)}
    columns, data, header_row = _take_first_nonempty_as_header(rows)
    return {"Sheet1": (columns, data, header_row)}


def parse_workbook(
    file_bytes: bytes, filename: str
) -> dict[str, tuple[list[str], list[list[str]], int]]:
    name_lower = filename.lower()
    if name_lower.endswith(".csv"):
        return _parse_csv(file_bytes)
    if name_lower.endswith(".xlsx"):
        return _parse_xlsx(file_bytes)
    raise ValueError("Only .xlsx and .csv files are supported")


def store_workbook(
    workbook: dict[str, tuple[list[str], list[list[str]], int]],
) -> uuid.UUID:
    task_id = uuid.uuid4()
    expiry = datetime.datetime.now(datetime.timezone.utc) + _CACHE_TTL
    with _cache_lock:
        _cache[task_id] = (workbook, expiry)
    service.scheduler.add_job(
        _cleanup, "date", run_date=expiry, args=(task_id,), id=f"workbook-{task_id}"
    )
    return task_id


def get_workbook(
    task_id: uuid.UUID,
) -> dict[str, tuple[list[str], list[list[str]], int]] | None:
    with _cache_lock:
        entry = _cache.get(task_id)
        if entry is None:
            return None
        workbook, expiry = entry
        if datetime.datetime.now(datetime.timezone.utc) > expiry:
            del _cache[task_id]
            return None
        return workbook


def map_rows(
    workbook: dict[str, tuple[list[str], list[list[str]], int]],
    sheet_name: str,
    title_column: str | None,
    name_column: str | None,
    raw_phone_column: str | None,
    email_column: str | None,
    attribute_columns: list[schema.rest.AttributeColumn] | None = None,
) -> list[schema.rest.ParticipantCreate]:
    if sheet_name not in workbook:
        raise ValueError(f"Sheet '{sheet_name}' not found in workbook")
    columns, rows, _ = workbook[sheet_name]
    idx_by_field: dict[str, int] = {}
    if title_column is not None and title_column in columns:
        idx_by_field["title"] = columns.index(title_column)
    if name_column is not None and name_column in columns:
        idx_by_field["name"] = columns.index(name_column)
    if raw_phone_column is not None and raw_phone_column in columns:
        idx_by_field["raw_phone"] = columns.index(raw_phone_column)
    if email_column is not None and email_column in columns:
        idx_by_field["email"] = columns.index(email_column)
    attribute_indices = [
        (attribute_id, columns.index(column))
        for attribute_id, column in {
            item.id: item.column
            for item in attribute_columns or []
            if item.column in columns
        }.items()
    ]

    def _get(row: list[str], idx: int) -> str:
        return row[idx] if idx < len(row) else ""

    result: list[schema.rest.ParticipantCreate] = []
    for row in rows:
        title = (
            (_get(row, idx_by_field["title"]).strip() or None)
            if "title" in idx_by_field
            else None
        )
        name = (
            _get(row, idx_by_field["name"]).strip() if "name" in idx_by_field else None
        )
        raw_phone = (
            _get(row, idx_by_field["raw_phone"]).strip()
            if "raw_phone" in idx_by_field
            else None
        )
        email = (
            _get(row, idx_by_field["email"]).strip()
            if "email" in idx_by_field
            else None
        )
        if not name:
            continue
        result.append(
            schema.rest.ParticipantCreate(
                title=title,
                name=name,
                email=email,
                raw_phone=raw_phone,
                attributes=[
                    schema.rest.AttributeWrite(
                        id=attribute_id, value=_get(row, idx).strip()
                    )
                    for attribute_id, idx in attribute_indices
                ],
            )
        )
    return result
