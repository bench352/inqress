# 02 — spreadsheet-caps

Estimate: ~70 changed lines

## Scope
Bound spreadsheet imports with config-driven row and uncompressed-size caps.

## Spec

| File | Change |
|---|---|
| backend/src/config.py | `AppConfig`: add `max_import_rows` (default 100000, ge=1) and `max_import_uncompressed_multiplier` (default 10, ge=1). Uncompressed cap = `max_upload_mb * 1024 * 1024 * multiplier`. |
| backend/src/service/spreadsheet.py | - `_parse_xlsx`: sum `zipfile.ZipFile(...).infolist()` `file_size` and raise `ValueError` over the uncompressed cap before `load_workbook`; keep `read_only=True, data_only=True`; cap rows during `iter_rows` iteration instead of `list(...)`; always `wb.close()`.<br>- `_parse_csv`: cap rows while reading `csv.reader` instead of `list(reader)`.<br>- `_take_first_nonempty_as_header`: avoid building a second full copy of rows where feasible.<br>- Past either cap, raise `ValueError` with a clear message. |
| deploy/config.yaml.example | Document `max_import_rows` and `max_import_uncompressed_multiplier` under `app:` with their defaults. |
| local_dev/config.yaml.example | Same fields under `app:` (AGENTS.md Config rule). |

## Verify
- `uv run ruff format --check src/`
- `uv run ruff check src/`
- `uv run mypy src/`
- Upload a CSV with more rows than `max_import_rows` → 400/`ValueError`, not OOM.
- Crafted xlsx whose uncompressed zip total exceeds the cap → rejected before `load_workbook`.
