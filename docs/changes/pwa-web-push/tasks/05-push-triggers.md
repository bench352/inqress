# 05 — Push triggers

Needs: 03
Estimate: ~130 changed lines

## Scope

Send pushes from the four server events: sync digest, data-source error and recovery, export ZIP, bulk email.

## Spec

| File | Change |
|---|---|
| `backend/src/service/data_source/sync.py` | `_push_notice` reads the event name and flag; `_set_push_error_notified` writes the flag. `sync_source` sends the onset push after a failure SSE when the flag is false: "Data sync could not work on {event}", body "Data sync from {source} encountered an error", tag/topic `ds-{sourceId}`/`ds-{sourceId[:16]}`, error URL, then sets the flag. After the success path: digest "New registrations on {event}", body "{N} new participants added via {source}", tag/topic `sync-{sourceId}`/`sync-{sourceId[:16]}`, event URL when `added > 0`; recovery "Data sync is restored on {event}", body "Error is resolved on {source}", data-sources URL when the flag is set, then clears the flag. All ttl 3600, urgency normal. |
| `backend/src/service/ticket.py` | `_export_zip_task`: after `EXPORT_TICKET_ZIP_READY`, push "Your ticket export is ready on {event}", body "Ticket images are ready to download", tag/topic `export-{eventId}`/`export-{eventId[:16]}`, event URL, ttl 3600. |
| `backend/src/service/email.py` | `bulk_send_task`: after the success toast, "Batch email delivery is completed on {event}"; in the outer except, "Batch email delivery crashed on {event}". Both bodies "{sent} sent, {failed} failed", tag/topic `email-{eventId}`/`email-{eventId[:16]}`, event URL, ttl 3600. |

## Verify

- From `backend/`: format, lint, type check.
- Manual sync adding rows sends one digest. A failing source pushes once, stays silent on the next polls, and pushes recovery after the fix. Export and bulk email send their pushes with the event URL.
