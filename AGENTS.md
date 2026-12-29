# AGENTS.md

## Project overview

InQRess is a single-admin QR ticketing and check-in system.

- Backend: FastAPI in `backend/src/`
- Frontend: React + Vite, built into the same Docker image
- Release image: `Dockerfile`
- Release deployment files: `deploy/` (`docker-compose.yml`, `config.yaml.example`, `Caddyfile`); install steps in `docs/setup.md`
- Dev environment: same image via `dev-compose.yaml` + Compose Watch
- Auth: HttpOnly session cookie (`__Host-inqress_session` when `cookie_secure: true`)
- Config: `backend/src/config.py` (pydantic models) + YAML loaded via `CONFIG_PATH`

## Target resolutions

### Admin UI (mobile-first responsive)

Fully responsive across all form factors. Design mobile-first, then scale up.

| Target                            | Viewport width                              | Notes                                                                 |
|-----------------------------------|---------------------------------------------|-----------------------------------------------------------------------|
| iPhone SE (floor)                 | 375 px                                      | Smallest supported width — all content must remain usable             |
| Foldable (Galaxy Z Fold 6 cover)  | ~369 px (folded), ~707 px (unfolded)        | Test the fold/unfold transition — layout must reflow without breaking |
| Tablet (iPad Mini / iPad Pro 11") | 744–834 px portrait, 1133–1210 px landscape |                                                                       |
| Desktop                           | 1280–1920+ px                               |                                                                       |

Key constraints:
- Use MUI breakpoints (`xs` / `sm` / `md` / `lg` / `xl`) for layout adaptation.
- No hover-dependent interactions — every action must work with tap/click only.

### Companion Scanner (mobile-first)

Runs on a phone held in hand at the check-in booth. Touch-only.

| Target                | Viewport        | Notes                                                         |
|-----------------------|-----------------|---------------------------------------------------------------|
| iPhone SE (floor)     | 375 × 667       | Minimum supported — all scanner UI must fit without scrolling |
| Standard phones       | 390–430 px wide |                                                               |
| Foldable cover screen | ~369 px         | Same floor as admin                                           |

Key constraints:
- Touch-only — no right-click, no hover states.
- Camera viewfinder must fill the available width with minimal chrome.
- Result dialogs and overlays must be readable at 375 px wide.
- Respect iOS safe-area insets (top 20 px on iPhone SE).

### Companion Kiosk (touchscreen-first)

Runs unattended at events on a dedicated display. Touch-only.

| Target                                | Viewport               | Notes                                  |
|---------------------------------------|------------------------|----------------------------------------|
| **15.6" 1080p touchscreen** (primary) | 1920 × 1080            | Design target — fixed landscape, DPR 1 |
| iPad Pro 11" (ideal secondary)        | 1210 × 834 (landscape) | Must be fully usable                   |
| iPad Mini (ideal secondary)           | 1133 × 744 (landscape) | Must be fully usable                   |

Key constraints:
- Fixed landscape orientation — no portrait layout needed.
- Touch-only — no right-click, no hover states.
- Design for arm's-length interaction: larger text, higher contrast, prominent buttons.
- The primary target (1920×1080) is the design baseline; tablets are a graceful adaptation, not the design driver.
- No browser chrome in kiosk mode — the viewport is the full screen.

## Development server

Before starting work, check if a dev server is already running:

```bash
docker compose -f dev-compose.yaml ps
```

If `inqress-inqress-1` is up and healthy, use it. Do not start a second stack.

If it is not running:

1. Check if `local_dev/config.yaml` exists. If not, copy one from `local_dev/config.yaml.example`.
2. Start the auto-reload dev server using Docker Compose with the following command:

   ```bash
   docker compose -f dev-compose.yaml watch
   ```

- Backend source changes under `backend/src/` are synced and restart the container.
- Frontend, `pyproject.toml`, `uv.lock`, or `Dockerfile` changes trigger a cached rebuild.
- UI is available at `http://localhost:7000`.
- Logs: `docker compose -f dev-compose.yaml logs --tail 80`

### Logging into the dev instance

The Chrome browser with remote debugging is available. Use it to access `http://localhost:7000` and perform operation freely.

If a login form is presented, read credentials from the local config file `local_dev/config.yaml`, fill the username and password fields, then submit the form.

> Note: Only perform a full-stack browser inspection when the user specifically requested it. For usual implementation, just perform linting and formatting

## Linting and formatting (must pass CI)

Run these commands from the respective directories. Fix all issues before committing.

### Frontend (`frontend/`)

```bash
npm run format          # write
npm run format:check    # CI check
npm run lint            # eslint
npx tsc -b              # type check
```

### Backend (`backend/`)

```bash
uv run ruff format src/           # write
uv run ruff format --check src/   # CI check
uv run ruff check src/            # lint
uv run mypy src/                  # type check
```

CI runs the check variants only. The write commands are how you reach a clean state.

## Consistency rules

These relationships must be kept in sync. Breaking any of them causes runtime or startup failures.

### Config
- New required fields must be added in `backend/src/config.py`
- The same fields must also appear in `deploy/config.yaml.example` (release) and `local_dev/config.yaml.example` (dev), or rely on pydantic defaults
- YAML uses snake_case. Release: the operator copies `deploy/config.yaml.example` to `~/.inqress/config.yaml`; `deploy/docker-compose.yml` mounts `${HOME}/.inqress:/app/data` and sets no `CONFIG_PATH`, so the app reads the default `/app/data/config.yaml`. Dev compose mounts `local_dev/config.yaml` (the live file, not the example) at `/app/config.yaml` and sets `CONFIG_PATH=/app/config.yaml`.

### Database schema
- `backend/src/schema/orm.py` must match the live tables and the chain of alembic revisions that live in `backend/src/alembic/versions/`.
- Never autogenerate from a drifted model.

### Auth
- Streams and authenticated routes use the session cookie only.
- No `Authorization: Basic` and no `?token=` query parameter on any endpoint.

### Frontend ↔ Backend
- REST response shapes in `backend/src/schema/rest.py` (camelCase) must match what `frontend/src/api.ts` and the generated hooks expect.
- Any change to a response model requires corresponding frontend updates.

### Frontend

- Use native MUI components to achieve UI functionalities if it is already supported, following the conventional usage and layout illustrated in official MUI documentation (use `mui-mcp` to read it)
- Rely on native components props for styling. Only use inline `sx` if certain functionalities is not already natively supported.
- Keep MUI default control sizes (`size`, padding, minWidth). Override only when a specific visual or functional need requires it.

### Backend runtime & scheduling
- Routes and services are **sync by convention** (the async ecosystem behaves inconsistently). The only async exception is the two SSE generators in `api/streams.py` and `api/companion.py`: async generators over an `asyncio.Queue` that touch no DB; auth stays in sync `Depends`. Do not make other routes async.
- **APScheduler 3.x** (`service/scheduler.py`) is the project-wide scheduler for periodic sync and delayed cleanup. No raw `threading.Timer` and no custom poller thread loops. Use a small executor, `coalesce=True`, `misfire_grace_time`, `max_instances=1`, and lifespan `shutdown(wait=False)`.
- No hard-coded capacity limits (queue caps, row caps) without a capacity audit. Prefer coalescing or config-driven bounds tied to existing config (e.g. spreadsheet caps tied to `max_upload_bytes`).
- Do not change existing data or transaction logic without a significant measured performance issue (e.g. prefer WAL + `timeout` over chunking batch writes).

## Never

- Do not put real secrets, passwords, or API keys in any committed file. (Exception being `NeverGonnaGiveYouUp` and `NeverGonnaLetYouDown`, which are admin credentials used for the reusable local dev server)
- Do not create a second Dockerfile for development.
- Do not mount or copy `local_dev/` into the release image.
- Do not set `trusted_proxies: ["0.0.0.0/0"]`.
- Do not introduce a second Alembic head.
- Do not re-introduce query-token or Basic auth on streams.
- Do not edit generated files or compiled output (`frontend/dist`, `.venv`, etc.).

## Additional notes

- SSE connections are intentionally left open after logout for the simplicity of application logic (they only close on browser refresh or network error).
- `server.api_docs: false` by default. Only enable it in `local_dev/config.yaml`.
- `cookie_secure: true` is required for production behind a TLS-terminating proxy.