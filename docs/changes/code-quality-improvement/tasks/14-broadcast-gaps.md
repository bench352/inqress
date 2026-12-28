# 14 — broadcast-gaps

Needs: 12, 13
Estimate: ~130 changed lines

## Scope
Fill the 7 participant mutation gaps with admin SSE events so the frontend invalidates `participants`.

## Spec

| File | Change |
|---|---|
| `backend/src/schema/sse.py` | Participant-changed NOTIFICATION event type and data carrying `participant_id` plus changed `ParticipantResponse` fields (`rest.py:127-145`: `is_ticket_ready`, `is_ticket_delivered`, `activated`, `walk_in_waiting`). |
| `backend/src/service/data_source.py` | After `generate_qrs_task` (`:713`), emit participant-changed for `created_ids` so `isTicketReady` lands after QR writes. |
| `backend/src/service/walk_in.py` | - `admit` (`:361`) emits it for `activated`/`walk_in_waiting` after attendance<br>- `cancel_wait` (`:334`) emits it<br>- `dismiss` (`:411`) emits it<br>- `remove` (`:416`) emits it after delete |
| `backend/src/service/participants.py` | `mark_ticket_delivered` (`:419`) emits participant-changed with `is_ticket_delivered`; covers single email (`api/participants.py:249`, `:301`) and delivery mark/unmark (`:327`, `:340`). |
| `frontend/src/hooks/useEventStream.tsx` | Handle the new event type by invalidating `["participants", eventId]`. |

## Verify

- Backend: `uv run ruff format --check src/`, `uv run ruff check src/`, `uv run mypy src/`. Frontend: `npm run format:check`, `npm run lint`, `npx tsc -b`.
- Admitting, cancelling, dismissing, or removing a walk-in updates another open tab without the poll.
- Data-source QR generation, single email, and delivery mark/unmark update `isTicketReady`/`isTicketDelivered` in another tab.

## Verified

- Backend `uv run ruff format src/` (54 unchanged), `ruff check src/` (all passed), `mypy src/` (Success 54). Frontend `npm run format`/`format:check` (Prettier clean), `npm run lint` (no errors), `npx tsc -b` (no errors).
- Browser (`/tmp/opencode/t14/browserF.js`, dedicated EventSource + app refetch tracking via resource timing): delivery mark/unmark, walk-in admit/dismiss/cancel/remove each broadcast `PARTICIPANT_CHANGED` and the open admin tab refetched `/participants` in 18–29 ms — without the 30 s poll. Frames carried the changed fields (`isTicketDelivered` true/false; `activated`+`walkInWaiting`; remove → participant id only). 6/6 pass.
- Data-source QR gap (`browserG.js`): created a data source over a local CSV → sync created 2 participants → QR generation → 2 `PARTICIPANT_CHANGED` frames with `isTicketReady:true`, both participants `isTicketReady:true` in the list. Source deleted (204). Single email is covered by the same `mark_ticket_delivered` emit (`api/participants.py:299` calls it).

## Ruling

- Payload carries only the fields a mutation changed (optional `bool | None`); the frontend invalidates the whole `participants` list, so the fields are informational.
- One shared `notify_participant_changed` helper in `participants.py` (root cause once); `walk_in` and `data_source` call it. `dismiss` emits via its `cancel_wait` delegation — no duplicate emit.
- Emits fire after the session commits so a refetch sees committed state.
- `PARTICIPANT_CHANGED` carries no `.type`, so the task-13 coalescing gate passes it through immediately (never coalesced away).

PR: #90
