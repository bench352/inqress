# 05 — Push triggers

Needs: 03
Estimate: ~130 changed lines

## Scope

Send pushes from the four server events: sync digest, data-source error and recovery, export ZIP, bulk email.

## Spec

| Area | Change |
|---|---|
| `backend/src/service/data_source/sync.py` | Success with `added > 0`: push title "{event} has new registrations", body "{N} new participants added via {source}", tag `sync-{sourceId}`, topic `sync-{sourceId[:16]}` (21 chars, within RFC 8030's 32-char topic cap), ttl 3600, url event detail. Failure while `push_error_notified` is false: onset push "{event}: data source error", body source name and the first line of the detail, tag `ds-{sourceId}`, url `/admin/events/{eventId}/dataSources?syncErrors={sourceId}`, then set the flag. Success while the flag is true: recovery push, then clear it. |
| Export ZIP publisher | The module emitting `EXPORT_TICKET_ZIP_READY` gains a push "Export ready: {event}", url event detail, ttl 3600. |
| Bulk email completion | The module finishing a batch gains a push "Email batch finished: {event}" or "Email batch failed: {event}" with sent and failed counts, url event detail, ttl 3600. |

## Verify

- From `backend/`: format, lint, type check.
- Manual sync adding rows sends one digest. A failing source pushes once, stays silent on the next polls, and pushes recovery after the fix. Export and bulk email send their pushes with the event URL.
