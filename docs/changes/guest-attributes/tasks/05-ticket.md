# 05 — Ticket image

Needs: 01
Estimate: ~80 changed lines

## Scope

The ticket card draws ticket attributes under the name, one line each.

## Spec

| File | Change |
|---|---|
| `backend/src/assets/ticket_template.html` | A block under the participant name. One line per ticket attribute that has a value. The label is uppercase, like PARTICIPANT. |
| `backend/src/assets/ticket_template.css` | Each fact is one line at 40px. Overflow ends in an ellipsis. The name, date, and instruction keep their current sizes. |
| `backend/src/service/ticket.py` | `_render_ticket_image` receives the lines from `generate_single_ticket_image` and `_export_zip_task`. Empty values and check-in-only attributes are omitted. The stored QR job is unchanged. |

## Verify

- From `backend/`: `uv run ruff check src/` and `uv run mypy src/`.
- Download a ticket for a guest with Area set and Table empty. Area is under the name. Table is absent.
- Set a value longer than the line. The date and the instruction still appear. The long value is one line and ends cut.
