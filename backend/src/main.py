import contextlib
import logging
import os
import pathlib

import fastapi.responses
import fastapi.staticfiles
import uvicorn

import api.admin
import api.auth
import api.checkin
import api.companion
import api.data_source
import api.email_settings
import api.event_images
import api.events
import api.health
import api.info
import api.participants
import api.push
import api.spreadsheet
import api.streams
import api.walk_in
import config
import service.auth
import service.runtime

# force= because an imported library may call bare basicConfig() first, which
# would otherwise make this a no-op and drop every INFO log the app writes.
logging.basicConfig(level=logging.INFO, force=True)
# WeasyPrint logs seven INFO lines per rendered card; keep only its warnings so a
# bulk export stays one line per step.
logging.getLogger("weasyprint").setLevel(logging.WARNING)
logger = logging.getLogger(__name__)


@contextlib.asynccontextmanager
async def lifespan(app: fastapi.FastAPI):
    service.runtime.start()
    try:
        yield
    finally:
        service.runtime.stop()


app_version = os.getenv("APP_VERSION", "0.0.0")

cfg = config.get_config()
app = fastapi.FastAPI(
    title="InQRess",
    version=app_version,
    lifespan=lifespan,
    docs_url=None,
    redoc_url=None,
    openapi_url="/openapi.json" if cfg.server.api_docs else None,
)

_SWAGGER_UI_DIR = pathlib.Path(__file__).resolve().parent / "assets" / "swagger-ui"

if cfg.server.api_docs:
    app.mount(
        "/docs-assets", fastapi.staticfiles.StaticFiles(directory=_SWAGGER_UI_DIR)
    )

    @app.get("/docs", include_in_schema=False)
    def swagger_ui() -> fastapi.responses.FileResponse:
        return fastapi.responses.FileResponse(_SWAGGER_UI_DIR / "index.html")


# Enforced CSP. 'wasm-unsafe-eval' lets the self-hosted scanner WASM compile
# without re-enabling JS eval. See frontend/src/wasm-pin.ts.
_CSP_POLICY = (
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; "
    "style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; "
    "font-src 'self' data:; connect-src 'self'; object-src 'none'; "
    "base-uri 'self'; form-action 'self'"
)


@app.middleware("http")
async def _session_cookie_refresh(request, call_next):
    response = await call_next(request)
    refresh = getattr(request.state, "session_cookie_refresh", None)
    # Let an explicit cookie (logout clearing it, login setting it) win.
    if refresh is not None and "set-cookie" not in response.headers:
        service.auth.set_session_cookie(response, *refresh)
    return response


@app.middleware("http")
async def _csp(request, call_next):
    response = await call_next(request)
    response.headers["Content-Security-Policy"] = _CSP_POLICY
    return response


@app.middleware("http")
async def _static_file_headers(request, call_next):
    response = await call_next(request)
    # The SPA fallback is HTML for any missing path, so it keeps its own headers.
    if response.headers.get("content-type", "").startswith("text/html"):
        return response
    path = request.url.path
    if path in ("/sw.js", "/registerSW.js") or path.startswith("/workbox-"):
        response.headers["Cache-Control"] = "no-cache"
        response.headers["Content-Type"] = "text/javascript"
    elif path == "/manifest.webmanifest":
        response.headers["Cache-Control"] = "no-cache"
        response.headers["Content-Type"] = "application/manifest+json"
    elif path.startswith("/assets/"):
        response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
    return response


public_router = fastapi.APIRouter(prefix="/api")
public_router.include_router(api.health.router)
public_router.include_router(api.companion.router)
public_router.include_router(api.auth.router)
# Door link. No session cookie.
public_router.include_router(api.walk_in.router)

# All authenticated routes now use the session cookie
admin_router = fastapi.APIRouter(
    prefix="/api",
    dependencies=[fastapi.Depends(api.auth.require_session)],
)
admin_router.include_router(api.events.router)
admin_router.include_router(api.email_settings.router)
admin_router.include_router(api.event_images.router)
admin_router.include_router(api.walk_in.admin_router)
admin_router.include_router(api.participants.router)
admin_router.include_router(api.participants.bulk_email_router)
admin_router.include_router(api.push.router)
admin_router.include_router(api.checkin.router_authed)
admin_router.include_router(api.spreadsheet.router)
admin_router.include_router(api.data_source.router)
admin_router.include_router(api.streams.router)
admin_router.include_router(api.admin.router)
admin_router.include_router(api.info.router)

app.include_router(public_router)
app.include_router(admin_router)

frontend_dir = os.environ.get("FRONTEND_DIR")
if frontend_dir:
    logger.info("Mounting frontend from %s", frontend_dir)
    static = fastapi.staticfiles.StaticFiles(directory=frontend_dir, html=True)

    @app.get("/{path:path}", include_in_schema=False)
    async def frontend_spa(path: str, request: fastapi.Request):
        path = path.lstrip("/")
        full_path, stat_path = static.lookup_path(path)
        if stat_path is not None:
            return await static.get_response(path, request.scope)
        return await static.get_response("index.html", request.scope)


if __name__ == "__main__":
    uvicorn.run(
        "main:app",
        host=cfg.server.host,
        port=cfg.server.port,
        reload=cfg.server.debug,
    )
