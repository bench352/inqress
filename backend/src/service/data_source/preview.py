import schema.rest
import service.spreadsheet

from .fetch import _download_filename, fetch_bytes


def parse_fetched_file(
    data: bytes, content_type: str, url: str
) -> dict[str, tuple[list[str], list[list[str]], int]]:
    if not data.strip():
        raise ValueError("The link returned an empty file")
    head = data[:1024].lstrip().lower()
    if head.startswith(b"<!doctype html") or head.startswith(b"<html"):
        raise ValueError(
            "The link returned a web page, not a CSV or Excel file. "
            "Use a direct download link."
        )
    return service.spreadsheet.parse_workbook(
        data, _download_filename(url, content_type, data)
    )


def preview(
    url: str, headers: list[schema.rest.DataSourceHeader]
) -> schema.rest.DataSourcePreviewResponse:
    data, content_type = fetch_bytes(url, headers)
    workbook = parse_fetched_file(data, content_type, url)
    sheets = {
        name: schema.rest.SheetPreview(columns=columns, heads=rows[:5])
        for name, (columns, rows, _) in workbook.items()
    }
    return schema.rest.DataSourcePreviewResponse(sheets=sheets)
