# Code quality improvement

Applies the confirmed findings of the whole-project code review (release-0.2.3 @ 31623fd,
2026-12-27): 16 Important and 26 Nit. Behavior fixes (phases A–D) ship before pure refactors
(E–F). Replacements follow expand-then-contract.

## Deliverables

- The admin port binds loopback; LAN and companion traffic goes through Caddy TLS.
- Spreadsheet imports are bounded by config caps; a crafted xlsx/CSV cannot OOM the server.
- Check-ins survive large syncs (WAL + 30s timeout); import QR jobs take the `ticket_qr` lock;
  participant matching and the attendance lookup are indexed and batched.
- One APScheduler runs periodic sync and delayed cleanup; no per-result sleeping threads; clean
  SIGTERM shutdown.
- SSE uses async generators (no worker-thread pinning), one generic bus class plus a separate
  JobRegistry, and PROGRESS coalescing. Every participant mutation broadcasts, so the 30s poll is gone.
- The scanner surfaces camera errors and has a stream watchdog; kiosk/scanner SSE handler errors are logged.
- Frontend UX: error branches replace dead spinners, logout reports truth, one error toast,
  accessible names and keyboard sheet selection, virtualized walk-ins, tap-target floors,
  always-masked emails, no operator snackbar on the guest kiosk, a friendly walk-in rejection.
- Backend structure: one error contract, public helpers, split `data_source` and events
  sub-resource routers, lifespan-driven runtime.
- Frontend structure: shared domain types, an `EventLayout` route, split `useEventStream` and
  kiosk hooks, a typed API layer.

## Design

### SSE flow

```mermaid
flowchart LR
  title Flow: sync publish to throttled browser frame
  Pub[Sync service<br/>publish] --> Bus[Generic bus<br/>coalescer]
  Bus -->|keep latest PROGRESS<br/>per type+job| Q[asyncio.Queue<br/>per subscription]
  Bus -->|pass through<br/>NOTIFICATION/ATTENDANCE/CONTROL| Q
  Q --> Gen[Async SSE generator<br/>api/streams.py]
  Gen -->|flush interval| Browser[EventSource]
```

Key: `-->` is an in-process call or frame. Publishers stay sync and call
`loop.call_soon_threadsafe`. The generator holds no worker thread. Terminal success/error
supersedes pending progress. No hard queue cap; async disconnect cleanup drops stalled subscribers.

### Structure

Async is confined to the two SSE generators; all routes and services stay sync. The scheduler
keeps the poller's logic — one interval job re-reads fresh config and runs `_is_due` per source —
and replaces only the thread-loop mechanics. One generic bus class runs two instances (event,
companion) with a sticky-policy parameter; job locks and results move to a separate JobRegistry.

## Decisions

- Chose async SSE generators over raising AnyIO tokens, because tokens still pin one thread per
  stream; async is a documented exception to the sync-routes convention (generators touch no DB).
- Chose APScheduler 3.11.4 project-wide over `daemon=True` timers, because it consolidates the
  poller and cleanup into one scheduler and deletes the loop; 4.x is alpha.
- Chose to fill the 7 broadcast gaps before dropping the 30s poll, because SSE must cover every
  participant mutation first.
- Chose PROGRESS coalescing over a hard queue cap, because coalescing bounds growth without an
  unaudited constant.
- Chose one generic bus class with two instances over two divergent managers, because the pub-sub
  logic is identical and only sticky cleanup differs.
- Chose `"Please ask reception for help."` (30 chars) over the long wording, because the kiosk
  error slot is one line (~33 chars) by design.
- Chose config-driven spreadsheet caps tied to `max_upload_mb` over fixed constants
  (`max_import_rows: 100000`, uncompressed = `max_upload_mb × 10`).
- Chose SQLite WAL + `timeout=30` over chunking batch writes, because chunking changes transaction
  semantics and the single-admin load does not need it.

## Tasks

- [x] [01 — deploy-bind](tasks/01-deploy-bind.md)
- [x] [02 — spreadsheet-caps](tasks/02-spreadsheet-caps.md)
- [ ] [03 — sqlite-wal](tasks/03-sqlite-wal.md)
- [x] [04 — qr-job-lock](tasks/04-qr-job-lock.md)
- [x] [05 — attendance-index](tasks/05-attendance-index.md)
- [x] [06 — matching-perf](tasks/06-matching-perf.md)
- [x] [07 — batch-qr](tasks/07-batch-qr.md)
- [x] [08 — apscheduler-setup](tasks/08-apscheduler-setup.md)
- [x] [09 — poller-to-scheduler](tasks/09-poller-to-scheduler.md)
- [x] [10 — cleanup-to-scheduler](tasks/10-cleanup-to-scheduler.md)
- [x] [11 — eventbus-merge](tasks/11-eventbus-merge.md)
- [x] [12 — async-sse](tasks/12-async-sse.md)
- [x] [13 — progress-coalescing](tasks/13-progress-coalescing.md)
- [x] [14 — broadcast-gaps](tasks/14-broadcast-gaps.md)
- [ ] [15 — drop-poll](tasks/15-drop-poll.md)
- [ ] [16 — scanner-watchdog](tasks/16-scanner-watchdog.md)
- [ ] [17 — sse-catch-log](tasks/17-sse-catch-log.md)
- [ ] [18 — stoppedref-fix](tasks/18-stoppedref-fix.md)
- [ ] [19 — camera-gate](tasks/19-camera-gate.md)
- [ ] [20 — event-error-branch](tasks/20-event-error-branch.md)
- [ ] [21 — logout-boolean](tasks/21-logout-boolean.md)
- [ ] [22 — mutation-onerror](tasks/22-mutation-onerror.md)
- [ ] [23 — aria-labels](tasks/23-aria-labels.md)
- [ ] [24 — sheet-cardaction](tasks/24-sheet-cardaction.md)
- [ ] [25 — virtualize-walkins](tasks/25-virtualize-walkins.md)
- [ ] [26 — get-error-message](tasks/26-get-error-message.md)
- [ ] [27 — tap-targets](tasks/27-tap-targets.md)
- [ ] [28 — emptystate-gate](tasks/28-emptystate-gate.md)
- [ ] [29 — masking](tasks/29-masking.md)
- [ ] [30 — kiosk-snackbar](tasks/30-kiosk-snackbar.md)
- [ ] [31 — walkin-message](tasks/31-walkin-message.md)
- [ ] [32 — error-contract](tasks/32-error-contract.md)
- [ ] [33 — normalize-module](tasks/33-normalize-module.md)
- [ ] [34 — refresh-helper](tasks/34-refresh-helper.md)
- [ ] [35 — data-source-split](tasks/35-data-source-split.md)
- [ ] [36 — events-router-split](tasks/36-events-router-split.md)
- [ ] [37 — runtime-lifespan](tasks/37-runtime-lifespan.md)
- [ ] [38 — checkin-dedup](tasks/38-checkin-dedup.md)
- [ ] [39 — merge-fix](tasks/39-merge-fix.md)
- [ ] [40 — domain-types](tasks/40-domain-types.md)
- [ ] [41 — event-layout](tasks/41-event-layout.md)
- [ ] [42 — use-event-stream-split](tasks/42-use-event-stream-split.md)
- [ ] [43 — kiosk-hooks](tasks/43-kiosk-hooks.md)
- [ ] [44 — api-layer](tasks/44-api-layer.md)

## References

- [Research memo](../../memo/code-quality-improvement-research.md) — APScheduler, async SSE, spreadsheet
  bomb, SQLite WAL verdicts with primary sources.
- `docs/changes/walk-in-guests/` — walk-in intent; tasks 03/05 updated by task 31.
- AnyIO threads docs; FastAPI async-def and `fastapi.sse`; APScheduler 3.x docs; Python
  `zipfile`/`sqlite3`/`threading`; openpyxl read-only docs; OWASP decompression bomb.