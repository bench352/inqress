# 05 — Ticket image

Needs: 01
Estimate: ~80 changed lines

## Scope

The ticket card draws ticket attributes under the name, one line each.

## Spec

| File | Change |
|---|---|
| `backend/src/assets/ticket_template.html` | `{{ ticketFacts }}` sits inside the participant pair after `{{ fullName }}`. |
| `backend/src/assets/ticket_template.css` | `.fact` is one 40px line capped at 1296px, ending in an ellipsis. `.fact .k` uppercases the label at 40px. Other sizes unchanged. |
| `backend/src/service/ticket.py` | `_ticket_facts_html` loads one query per render, in position order, skipping non-ticket and empty values, showing `-` for whitespace-only values, and escapes name and value into `.fact` lines. `_render_ticket_image` takes `ticket_facts_html` and injects it raw as `ticketFacts`. `generate_single_ticket_image` and `_export_zip_task` pass the lines from their existing sessions. |

## Verify

- From `backend/`: `uv run ruff check src/` and `uv run mypy src/`.
- Download a ticket for a guest with Area set and Table empty. Area is under the name. Table is absent.
- Set a value longer than the line. The date and the instruction still appear. The long value is one line and ends cut.
