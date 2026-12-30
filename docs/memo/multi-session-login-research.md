# Research: multi-session login / per-session attendance

Verdict-first notes on the existing attendance model, taken from the `release-0.2.3` tree. Facts and
constraints only; no product design.

## Verdict

**InQRess has one attendance row per participant per event, enforced by the database and assumed by
every read path.** There is no session entity anywhere: `AttendanceLog` is unique on
`(event_id, participant_id)` (`backend/src/schema/orm.py:129-138`), `Participant.checkedInAt` is a
single scalar subquery over that table (`orm.py:160-165`), and every check-in path funnels through
`service.checkin.insert_attendance` (`backend/src/service/checkin.py:101-131`). `Event.date` is one
required date string for the whole event (`orm.py:29`), `Event.mode` is one mode per event
(`orm.py:30-32`), and neither REST responses nor SSE events carry a session identifier. Loosening
"one successful check-in per participant per event" therefore changes the schema, the column
property, every check-in/delete path, every UI/export/email/summary consumer, and the companion
payloads.

## 1. Attendance model

- `Event`: `date: Mapped[str]` required String (`backend/src/schema/orm.py:29`); `mode: Mapped[str]`
  default `EventMode.DISABLED` (`orm.py:30-32`). `EventMode` values are `disabled`, `test`, `live`
  (`backend/src/schema/enum.py:4-7`).
- `AttendanceLog` (`orm.py:129-157`): table args declare unique constraint
  `uq_attendance_event_participant` on `(event_id, participant_id)` plus
  `ix_attendance_log_participant_id` (`orm.py:131-138`). Columns: `id`, `event_id`,
  `participant_id`, `checked_in_at: str`, `method: str`, `device_info: str | None`, `is_test: int`
  default `0` (`orm.py:140-154`). Both FKs cascade on delete (`orm.py:143,148`).
- The constraint came from migration `d9e3c4d5e6f7`, which first deduplicated historical rows
  keeping the earliest check-in, preferring non-test (`ORDER BY is_test ASC, checked_in_at ASC, id
  ASC`), then created the unique constraint
  (`backend/src/alembic/versions/d9e3c4d5e6f7_unique_attendance_and_markdown_email_template.py:27-49`).
  The column types come from `ad4d1efc7092_initial_schema.py:30,57-70`.
- `Participant.checkedInAt` is a `column_property` scalar subquery selecting
  `AttendanceLog.checked_in_at` where `AttendanceLog.participant_id == Participant.id`
  (`orm.py:160-165`). It does not filter by `event_id` or `is_test`; it assumes at most one row per
  participant.
- `CheckinMethod` enum: `scan`, `phone`, `email`, `manual`, `walk-in` (`schema/enum.py:10-16`).
  `device_info` is always inserted as `None` (`service/checkin.py:116`).

## 2. Every path that inserts or deletes an attendance row

All inserts set `checked_in_at = datetime.datetime.now(datetime.timezone.utc).isoformat()` and
`device_info = None` (`service/checkin.py:109-118`). `is_test` is `1` exactly when `event.mode ==
test` on each path: scan (`checkin.py:341`), phone/email (`checkin.py:230`), manual
(`checkin.py:480`), walk-in (`service/walk_in.py:403`).

### Inserts

| Path | Entry | Insert |
|------|-------|--------|
| Scan | admin `POST /events/{id}/scan` (`api/checkin.py:14-18`), companion `POST .../companion/scan` (`api/companion.py:218-224`) | `scan_ticket` (`service/checkin.py:258-373`); pre-check at `311-321`, insert `"scan"` at `346-355` |
| Manual | admin `POST /events/{id}/checkin/manual` (`api/checkin.py:37-44`), companion `POST .../companion/checkin/manual` (`api/companion.py:280-286`), participant-dialog "Mark attended" (`frontend/src/api/participants.ts:38-44`) | `checkin_manual` (`service/checkin.py:472-501`); lookup/pre-check `515-571`, insert `"manual"` at `481-483` |
| Assisted | admin `POST /events/{id}/checkin/assisted` (`api/checkin.py:47-54`) | `checkin_assisted` writes **no** attendance; it sends CONTROL `SHOW_CONFIRMATION` to kiosks (`service/checkin.py:574-605`). The kiosk's `AssistedConfirmationDialog` then posts `companion/checkin/manual` on "Yes" (`frontend/src/pages/companion/kiosk/AssistedConfirmationDialog.tsx:89-100`), which inserts via `checkin_manual` |
| Phone | admin `api/checkin.py:21-27`, companion `api/companion.py:260-268` | `checkin_by_phone` (`service/checkin.py:376-422`) → `_checkin_participant` (`204-255`), pre-check `212-224`, insert `"phone"` at `235` |
| Email | admin `api/checkin.py:30-34`, companion `api/companion.py:271-277` | `checkin_by_email` (`service/checkin.py:425-469`) → `_checkin_participant`, insert `"email"` at `235` |
| Walk-in admit | admin `POST /events/{id}/walkIn/{pid}/admit` (`api/walk_in.py:63-74`); admin Approve button in `frontend/src/pages/eventDetail/components/WalkInAdmitDialog.tsx:54-71` | `service.walk_in.admit` (`service/walk_in.py:383-424`); sets `activated=True, walk_in_waiting=False` then `insert_attendance(..., "walk-in", is_test, session=session)` at `405-417` |

Test mode is not a separate insert path; any of the above run with `is_test=1` while the event is in
`test` mode.

### Deletes

- **Undo check-in**: `DELETE /events/{id}/participants/{pid}/attendance`
  (`backend/src/api/participants.py:292-306`) → `service.checkin.delete_attendance`
  (`service/checkin.py:134-151`). Deletes the row for `(event_id, participant_id)` and emits
  `ATTENDANCE_CLEARED` to the **admin** `event_stream_manager` only (`checkin.py:145-150`). UI entry
  is the participant details action `Undo check-in`
  (`frontend/src/pages/eventDetail/components/ParticipantDetailsDialog.tsx:540-577`).
- **Leaving Test mode**: `update_event_mode` deletes all `AttendanceLog` rows for the event with
  `is_test == 1` whenever the target mode is not `test`, in the same transaction as the mode update
  (`backend/src/service/events.py:97-117`). No SSE event is emitted for those deletions.
- **Cascade**: deleting an event or participant removes attendance rows via `ondelete="CASCADE"`
  (`orm.py:143,148`).

### Duplicate check-in responses

- **Scan**: returns HTTP 200 with `CheckinResponse{success: false}`; reason is `"Already checked in."`
  (with period) on both the pre-check and the constraint catch
  (`service/checkin.py:322-329,349-355`). It is a `CheckinErrorDetail` carrying `title`, `name`, and
  kiosk attributes (`checkin.py:83-98,259-272`), and also emits `SCAN_REFUSAL` to kiosk companions
  (`checkin.py:181-201`).
- **Phone / email**: HTTP 200 `success: false`, reason `"Already checked in"` (no period), returned
  from `_checkin_participant` before insert and again if the insert loses a race
  (`service/checkin.py:223-224,236-237`). Multiple matches instead return
  `CheckinConflictDetail` with reason `"Multiple participants share the same phone number"` /
  `"Multiple participants share the same email address"` (`checkin.py:410-420,457-467`).
- **Manual**: HTTP 200 `success: false`, reason `"Participant is already checked in"`; the lookup
  raises `Validation` and `checkin_manual` converts it to `refuse(...)`
  (`service/checkin.py:556-557,477-478`); post-insert race returns the same reason
  (`checkin.py:482-483`).
- **Assisted**: `_lookup_participant_for_checkin` raises `Validation("Participant is already checked
  in")`; the route maps it to HTTP 422 (`api/checkin.py:47-54`, `api/utils.py:29-33`).
- **Walk-in admit**: duplicate insert returns `Validation("Participant is already checked in")` →
  HTTP 422 (`service/walk_in.py:416-417`, `api/walk_in.py:67-74`, `api/utils.py:29-33`).
- **Constraint fallback**: `insert_attendance` catches `IntegrityError` whose message contains
  `"unique constraint failed"` and `"attendance_log"`, and returns `None`
  (`service/checkin.py:24-26,127-130`). Callers turn `None` into the duplicate refusal above.

### Does a test check-in block a later live check-in?

- While the event remains in `test`, yes: the unique constraint is not scoped by `is_test`, so a
  participant checked in during test cannot be checked in again (any method) until the row is removed
  (`orm.py:132-136`, `service/checkin.py:212-224,311-321,545-557`).
- After leaving `test`, no: `update_event_mode` deletes all `is_test == 1` rows in the same
  transaction as the mode change (`service/events.py:101-115`). `EventPut` carries only
  `name/description/date` (`schema/rest.py:27-30`), so `update_event_mode` is the only code path
  that writes `Event.mode`; no code path sets `live` without first running that delete. Consequence:
  the client switches to `live` after the delete committed; the admin list is refetched by the mode
  mutation invalidating `["participants", eventId]` (`frontend/src/pages/eventDetail/useEventDetail.ts:74-81`),
  while companions receive only `CHANGE_MODE` (`api/events.py:63-71`) — no `ATTENDANCE_CLEARED` is
  sent for the test-row deletion.

## 3. Consumers of event.date and the single checked-in flag/time

### `Event.date`

- **Storage/API**: String column (`orm.py:29`, `ad4d1efc7092_initial_schema.py:30`). Create accepts
  `datetime.date` (`schema/rest.py:24`) and inserts it directly (`service/events.py:46-57`); update
  dumps `EventPut` (`date: datetime.date`, `rest.py:30`) into the row (`events.py:69-81`). Response
  returns `date: str` (`rest.py:33-39`). Frontend sends `YYYY-MM-DD` from both dialogs
  (`AddEventDialog.tsx:47`, `EventSettings.tsx:304`) and has `EventItem.date: string`
  (`frontend/src/domain/events.ts:1-8`). Stored text is the `YYYY-MM-DD` form produced by the sqlite3
  default date adapter for the Python `date` value; the column itself is untyped text and has no
  timezone (sqlite3 docs: default adapters/converters).
- **Event detail UI**: header chip renders the raw string, `label={event.date}`
  (`frontend/src/pages/eventDetail/EventDetail.tsx:344-347`).
- **Events list**: card shows the raw `event.date` (`frontend/src/pages/eventsList/EventsList.tsx:152`)
  and the list sorts lexicographically by the string (`EventsList.tsx:47`).
- **Settings edit**: `DatePicker` initialised by `dayjs(event.date)` and saved as `YYYY-MM-DD`
  (`frontend/src/pages/eventDetail/EventSettings.tsx:292,304,325-337`).
- **Ticket image**: placeholder `eventDate` is the raw `event.date` for single and ZIP exports
  (`service/ticket.py:458,416` and `service/ticket.py:566,648`). No formatting or timezone
  conversion.
- **Email**: no event-date placeholder exists in the email renderer; placeholders are `title`,
  `fullName`, `eventName`, `senderName`, `ticketQR` (`service/markup.py:72-95`).
- **Exports / stats**: the only export is ticket images (`api/events.py:150-183`, `service/ticket.py`).
  There is no attendance/participant export endpoint and no backend attendance stats endpoint.
  Attendance summary is computed in the admin frontend from `participants` where `checkedInAt != null`
  (`EventDetail.tsx:230-231,411-417`; `AttendanceSummary.tsx:8-29`; `useEventDetail.ts:87-95`). The
  summary is rendered only when mode is not `disabled` (`EventDetail.tsx:411-417`).

### Single checked-in flag/time

- `checked_in_at` is stored as a UTC ISO-8601 string with offset
  (`service/checkin.py:109`), column `String` (`orm.py:151`). Sorting in the UI compares the strings
  lexicographically (`useEventDetail.ts:91-93`, `EventDetail.tsx:262-264`); display uses
  `dayjs(...).format("MMM D, YYYY h:mm A")`, i.e. local-time rendering of the offset timestamp
  (`ParticipantDetailsDialog.tsx:293`, `ParticipantCard.tsx:113`).
- REST: `ParticipantResponse.checked_in_at: str | None` (`schema/rest.py:163-182`), and
  `ConflictParticipant.checked_in_at` (`rest.py:208-215`). SSE: `AttendanceNotificationData` carries
  `check_in_method`, `check_in_at`, `attributes` (`schema/sse.py:74-80`); `AttendanceClearedData`
  carries only `participant_id` (`sse.py:83-84`). Frontend types mirror these: `ParticipantItem`
  (`frontend/src/pages/eventDetail/useEventDetail.ts:7-35`), companion `ConflictParticipant`
  (`frontend/src/pages/companion/kiosk/types.ts:18-31`). Check-in success payload
  (`CheckinSuccessDetail`) carries only `title`, `name`, `attributes` (`schema/rest.py:194-197`).
- **Admin list grouping**: `EventDetail` partitions participants by `checkedInAt != null` and
  `activated`/walk-in/ticket flags (`EventDetail.tsx:241-280`) into sections `To be admitted`,
  `Attended`, `Not attended`, `Ticket not delivered`, `Ticket not ready`, `Deactivated`
  (`EventDetail.tsx:525-579`).
- **Participant list indicator**: `ParticipantCard` renders a footer below a divider with
  `CheckCircleIcon` and the local-formatted time only when `participant.checkedInAt` is truthy
  (`ParticipantCard.tsx:98-117`).
- **Participant details dialog**: conditional `Checked in at` row using `dayjs(...).format(...)`
  (`ParticipantDetailsDialog.tsx:288-297`); gates `Confirm at kiosk` (`426-440`), walk-in Review
  (`442-452`), and the Mark attended / Undo check-in action (`540-577`).
- **SSE patching**: admin `ATTENDANCE` sets `checkedInAt` on the matching participant;
  `ATTENDANCE_CLEARED` sets it to `null` (`useEventStream.tsx:351-386`).
- **Companion conflict picker**: uses `checkedInAt` to mark already-checked-in conflicting
  participants (`frontend/src/pages/companion/kiosk/ConflictPickerDialog.tsx:49,160`).
- **Kiosk/scanner results**: neither displays a check-in time. `CheckinSuccessDetail` has none
  (`schema/rest.py:194-197`); the kiosk converts `ATTENDANCE` SSE into a success detail with only
  `title/name/attributes`, discarding `checkInAt` (`useKioskStream.ts:145-159`); the kiosk result
  screen (`CheckinResultDisplay.tsx:154-184`) and scan notice (`ScanNotice.tsx:82-137`) show
  name/attributes only; the scanner result dialog shows name/attributes and "Check-in successful"
  (`CompanionScanner.tsx:584-660`). The scanner listens only to `CHANGE_MODE` and `CONTROL`, not
  `ATTENDANCE` (`CompanionScanner.tsx:249-266`).
- **Email**: ticket email rendering has no attendance field (`service/markup.py:72-95`).

## 4. Event mode control and how companions learn it

- **Admin UI**: `ToggleButtonGroup` with `disabled` / `test` / `live` sits in the event detail header
  card next to the "Attendance mode" label (`frontend/src/pages/eventDetail/EventDetail.tsx:368-383`).
  Selecting a different mode opens `ModeDialog` (`EventDetail.tsx:190-206,602-609`), whose copy says
  test attendance is removed on leaving Test and live attendance is kept on disable
  (`frontend/src/pages/eventDetail/components/ModeDialog.tsx:34-53`). The control is not on the
  event settings route.
- **Backend**: `PUT /events/{id}/mode` accepts `EventModeUpdate{mode}` (`api/events.py:54-58`,
  `schema/rest.py:42-43`) → `service.events.update_event_mode` (`service/events.py:97-117`). After
  the update, it sends a `CHANGE_MODE` SSE event (`ChangeModeData{value}`) to
  `companion_stream_manager` with `sticky=True` and no `modes` filter, so both `kiosk` and `scanner`
  subscribers receive it (`api/events.py:63-71`; `schema/sse.py:143-144`; fan-out mode filter
  `service/event_stream.py:86-98`). The admin event stream does not receive `CHANGE_MODE`.
- **Companion SSE**: `GET /events/{id}/companion/streams?mode=kiosk|scanner`
  (`api/companion.py:90-128`) subscribes to the companion bus with that mode. Companion bus uses
  `StickyPolicy.UNTIL_LAST_UNSUBSCRIBE` (`service/companion_stream.py:6-8`), and `subscribe` replays
  sticky events (`service/event_stream.py:51-58`), so a reconnecting device receives the latest
  sticky `CHANGE_MODE`.
- **SSE event type enum** (`schema/sse.py:9-24`): `ATTENDANCE`, `ATTENDANCE_CLEARED`, `SCAN_REFUSAL`,
  `WALK_IN_WAITING`, `WALK_IN_SIGNUP`, `CHANGE_MODE`, `CONTROL`, `PARTICIPANT_CHANGED`, plus
  progress/export types. On the companion bus: `CHANGE_MODE` goes to both modes; `ATTENDANCE` from
  `emit_attendance` goes to both `event_stream_manager` and `companion_stream_manager` with no mode
  filter (`service/checkin.py:154-178`); `SCAN_REFUSAL` is kiosk-only (`checkin.py:199-201`);
  `CONTROL` kiosk commands are kiosk-only (`service/companion_stream.py:11-23`), including
  `SHOW_CONFIRMATION` (`checkin.py:579-598`) and `CLEAR_WALK_IN` (`service/walk_in.py:368-380`).
  `WALK_IN_WAITING` goes to the admin bus only (`walk_in.py:318-325`). Admin bus uses
  `StickyPolicy.UNTIL_TERMINAL` (`event_stream.py:180`).
- **Display payload**: `GET /events/{id}/companion/display` returns exactly `eventName`,
  `kioskMessage`, `mode`, `walkInEnabled` (`api/companion.py:197-215`). Frontend kiosk `Display`
  type has all four (`frontend/src/pages/companion/kiosk/useKioskStream.ts:10-15`); scanner's local
  `Display` type omits `walkInEnabled` (`CompanionScanner.tsx:71-75`). Both fetch display on load,
  gate the camera when `mode` is not `test`/`live` (`CompanionScanner.tsx:203,330-333`), and patch
  `mode` on `CHANGE_MODE` (`CompanionScanner.tsx:250-258`; `useKioskStream.ts:123-135`, which also
  clears result/notice/waiting when switching to `disabled`). `CONTROL` handles `CLOSE`/`REFRESH` on
  the scanner (`CompanionScanner.tsx:259-266`) and `SHOW_CONFIRMATION` on the kiosk
  (`useKioskStream.ts:210+`).

## 5. Participant details dialog and list indicator

- File: `frontend/src/pages/eventDetail/components/ParticipantDetailsDialog.tsx`.
- **Frame/width**: `AppDialog` with `maxWidth="sm"` and `fullWidth`; `AppDialog` defaults
  `maxWidth="sm"`, always sets `fullWidth`, and switches to `fullScreen` below the `sm` breakpoint
  (`ParticipantDetailsDialog.tsx:302-327`; `frontend/src/components/AppDialog.tsx:66-94`;
  `frontend/src/hooks/useFullScreenDialog.ts:4-7`).
- **Sections** (top to bottom):
  1. Name heading + status chips: `Deactivated`, walk-in `Waiting`/`Walk-in` (only while
     `checkedInAt == null`), or `To be admitted` (`ParticipantDetailsDialog.tsx:330-351`).
  2. Detail rows: Email, Phone number, Ticket status, and conditional `Checked in at` formatted with
     dayjs in local time (`264-298,352-374`).
  3. `AttributeValueGrid` when attributes exist (`375-377`).
  4. Data-source sync alert with Detach/Re-attach (`379-410`).
  5. Action buttons: Admit/Reactivate (`412-424`), `Confirm at kiosk` (`426-440`, disabled when
     `checkedInAt`), `Review walk-in approvals` for walk-ins not checked in (`442-452`).
  6. Divider and action list: Edit details, Email ticket, Share ticket, Mark (not) delivered,
     Mark attended / Undo check-in, Deactivate ticket, Delete (`456-627`).
  7. Confirmation dialogs for deliver, attend, undo-attend, delete, deactivate, attach/detach
     (`631+`).
- **List check-in indicator**: `ParticipantCard` footer (`ParticipantCard.tsx:98-117`) — check icon
  plus `dayjs(...).format("MMM D, YYYY h:mm A")`, only when `checkedInAt` is set; the card is the
  grid item in the `Attended` section (`EventDetail.tsx:541-547`).

## 6. Event settings page pattern

- Event-scoped routes are children of `/admin/events/$eventId` (`EventLayout` →
  `EventDetail` at `/`, `EventSettings` at `/settings`) in `frontend/src/router.tsx:143-160,252-262`.
  Separate event-scoped admin routes: `/ticketDelivery` (`TicketDelivery.tsx`), `/attributes`
  (`GuestAttributes.tsx`), `/dataSources` (`DataSources.tsx`, `DataSourceEditor.tsx`); event routes
  outside the layout: `/customizeKiosk` (`CustomizeKiosk.tsx`), `/walkIn` (`WalkInSettings.tsx`)
  (`router.tsx:162-234`). App-wide settings live at `/admin/settings`
  (`frontend/src/pages/settings/Settings.tsx`, `router.tsx:230-234`).
- `EventSettings.tsx:98-254` holds the event information form (name, description, date) and a list
  linking to Ticket delivery, Kiosk customization, Walk-in guests, Additional attributes, Data
  sources, Export ticket images, Delete event. Attendance mode is not here; it is on the event
  detail header (section 4).
- Guest attributes settings live at `/admin/events/$eventId/attributes`
  (`frontend/src/pages/guestAttributes/GuestAttributes.tsx`). That form edits rows locally and saves
  on submit via `saveMutation.mutate` (`GuestAttributes.tsx:362-387,506-514`). Save-on-click is the
  existing settings pattern; missing autosave is not a finding.

## 7. Walk-in admit

- Scanning/posting a walk-in code (`POST .../companion/walkIn/code` → `service.walk_in.accept_code`,
  `api/companion.py:227-236`, `service/walk_in.py:250-326`) only marks `walk_in_waiting = True` and
  notifies the admin stream with `WALK_IN_WAITING`; it writes **no** attendance row.
- Attendance is written at the moment the admin approves the waiting guest: the
  `WalkInAdmitDialog` posts `/api/events/{id}/walkIn/{pid}/admit` (`WalkInAdmitDialog.tsx:54-71`,
  after optionally saving editable non-walk-in attributes via PUT participant), which calls
  `service.walk_in.admit`. In one DB session it sets `activated=True, walk_in_waiting=False` and
  inserts the `"walk-in"` attendance row with `is_test` based on current mode
  (`service/walk_in.py:383-417`); it then emits `ATTENDANCE` to both buses (`419-421`) and
  `PARTICIPANT_CHANGED` to the admin bus (`422-424`). If the insert finds an existing row, the
  transaction rolls back and the request returns 422 (`416-417`, `api/utils.py:29-33`).
- Kiosk walk-in wait has no cancel by design; the wait clears via `ATTENDANCE` / `CLEAR_WALK_IN`
  (`useKioskStream.ts:136-159` and its CONTROL handler). Not reported as a finding.

## Constraints relevant to per-session attendance

- Uniqueness is enforced in the DB (`orm.py:132-136`) and assumed by `Participant.checkedInAt`
  (`orm.py:160-165`), which returns at most one time; with multiple rows its scalar subquery has no
  ordering.
- `insert_attendance` returns `None` on any unique violation, and every caller maps that to the
  duplicate refusal (`service/checkin.py:127-131` and callers above); no caller passes session
  context.
- `AttendanceLog` has no session/date column; `Event` has one `date` and one `mode` (`orm.py:29-32`).
- `EventResponse`, `ParticipantResponse`, `ConflictParticipant`, `CheckinSuccessDetail`, the SSE
  `ATTENDANCE` payload, and the companion display payload carry no session identity
  (`schema/rest.py:33-40,163-182,194-197,208-225`; `schema/sse.py:74-80`; `api/companion.py:210-215`).
- All UI grouping, summary, sorting, and duplicate gating key on the single `checkedInAt` value
  (`EventDetail.tsx:241-280`; `useEventDetail.ts:87-95`; `ParticipantCard.tsx:98-117`;
  `ParticipantDetailsDialog.tsx:288-297,435,540-577`; `useEventStream.tsx:351-386`).
- Test-mode cleanup deletes by `event_id` + `is_test` only (`service/events.py:102-108`); undo
  deletes by `event_id` + `participant_id` only (`service/checkin.py:137-142`).
- No backend tests exist in this tree (no `test*` files under `backend/`).

## Sources

All file:line references above are from this repository on `release-0.2.3`. Library behavior cited:
Python sqlite3 default date adapters/converters,
https://docs.python.org/3/library/sqlite3.html#default-adapters-and-converters (used for the stored
`YYYY-MM-DD` text of `Event.date` from a Python `datetime.date`).
