# 42 — use-event-stream-split

Needs: 12,13
Estimate: ~160 changed lines

## Scope
Split `useEventStream` into shared SSE transport, table-driven event dispatch, and a zip-download hook beside its sole consumer.

## Spec

| File | Change |
|---|---|
| frontend/src/hooks/useSseStream.ts | New. Extract EventSource connect/reconnect/watchdog/401-check transport from `useEventStream.tsx:207-256,513-535`; parameterized by url and handlers; also used by kiosk/scanner. |
| frontend/src/pages/eventDetail/useEventStream.tsx | Move hook here from `hooks/` (sole consumer `EventDetail.tsx:88`). Replace the four PROGRESS/NOTIFICATION branches (`337-399`) with a table `{ eventType, setProgress, doneText, failText }[]`; replace the five ref-sync effects (`118-136`) with one refs-object effect; keep dispatch pure and all notifications/invalidations intact. |
| frontend/src/pages/eventDetail/useTicketZipDownload.ts | New. Extract `ticketZipDownloadId`, `ticketZipErrorCount`, `downloadTicketZip` (`146-205`). |
| frontend/src/pages/eventDetail/components/ActionsSection.tsx | Drop local `ProgressState` (`14-20`); import the exported type from `../useEventStream`. |
| frontend/src/pages/eventDetail/EventDetail.tsx | Update `useEventStream` import path. |

## Verify
- `cd frontend && npm run format:check`
- `cd frontend && npm run lint`
- `cd frontend && npx tsc -b`
- Start a participant import → progress updates and success toast offers View result.
- Export ticket zip → download card appears and download succeeds; failed export shows error toast.
- Stop the backend → stream reconnects after ~3s and invalidates participants.

## Verified

- `cd frontend && npm run format && npm run format:check` — Prettier clean.
- `cd frontend && npm run lint` — no errors.
- `cd frontend && npx tsc -b` — no errors.
- Container rebuilt healthy; browser: import of 150 participants showed the "Importing participants… 0 / 150 completed" progress card, then the success toast offered View result → ImportResultDialog opened.
- Browser: ticket image export showed the progress card, then "Ticket images export are ready to download" card; Download button triggered GET /ticketImages/{id} and the "Ticket images downloaded." toast; a synthetic EXPORT_TICKET_ZIP error frame showed the "Ticket export failed: …" toast.
- Browser: synthetic SSE error on the live stream reconnected with a new EventSource after ~3s and refetched /participants.

## Ruling

`useEventStream` now lives in `pages/eventDetail/`; after task 41 the `useEventStream` import sites are `EventLayout.tsx` and `useEventLayout.ts` (EventDetail reads the stream through layout context). `useSseStream` parses frames and logs malformed ones as before and stores its callbacks in a ref so changing handlers never reconnects. `useTicketZipDownload` owns the download id, error count and `offerTicketZip(downloadId, numErrors)` used by the ready notification. The four job progress/notification branches share one table; the remaining event types keep their own branches.

PR: #118
