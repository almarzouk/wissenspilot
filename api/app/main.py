import logging
import time
import uuid

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.core.config import get_settings
from app.core.db import get_engine
from app.core.deps import SAFE_METHODS
from app.core.errors import install_error_handlers, problem
from app.routers import admin, archive, auth, chat, content, insights, quality, support, widget

log = logging.getLogger("wissenspilot.http")


def create_app() -> FastAPI:
    s = get_settings()
    logging.basicConfig(level=s.log_level, format='{"t":"%(asctime)s","lvl":"%(levelname)s","log":"%(name)s","msg":"%(message)s"}')
    app = FastAPI(
        title="WissensPilot API",
        version="1.0.0",
        description="Wissensassistent mit Quellenangaben und Berechtigungen pro Dokument (RAG).",
        docs_url="/api/docs" if s.app_env != "production" else None,
        redoc_url=None,
        openapi_url="/api/openapi.json" if s.app_env != "production" else None,
    )
    install_error_handlers(app)

    @app.middleware("http")
    async def guard_and_log(request: Request, call_next):  # type: ignore[no-untyped-def]
        given = request.headers.get("x-request-id") or ""
        rid = given[:64] if given and all(ch.isalnum() or ch in "-_" for ch in given[:64]) else uuid.uuid4().hex[:16]
        # CSRF defence in depth (cookies are SameSite=Lax): state-changing requests must come from our own origin.
        if request.method not in SAFE_METHODS and not request.url.path.startswith("/api/v1/public/"):
            origin = request.headers.get("origin")
            if origin and origin.rstrip("/") != s.public_origin.rstrip("/"):
                return problem(403, "bad_origin", "Anfrage von fremder Herkunft abgelehnt.")
        if int(request.headers.get("content-length") or 0) > 16 * 1024 * 1024:
            return problem(413, "too_large", "Die Anfrage ist zu groß.")
        started = time.monotonic()
        response = await call_next(request)
        response.headers["X-Request-ID"] = rid
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("Cache-Control", "no-store")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault("X-Frame-Options", "DENY")
        log.info(
            "%s %s %s %dms rid=%s", request.method, request.url.path, response.status_code, int((time.monotonic() - started) * 1000), rid
        )
        return response

    for r in (auth, admin, content, chat, widget, support, quality, insights, archive):
        app.include_router(r.router)

    @app.get("/api/health", tags=["health"])
    def health() -> JSONResponse:
        try:
            with get_engine().connect() as c:
                c.execute(text("SELECT 1"))
        except Exception:
            return JSONResponse({"status": "degraded", "database": "down"}, status_code=503)
        return JSONResponse({"status": "ok", "database": "up", "llm": s.effective_llm_provider, "embedder": s.embedder})

    return app


app = create_app()
