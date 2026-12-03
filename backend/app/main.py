import asyncio
import logging
from contextlib import asynccontextmanager
from time import perf_counter

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select

from app.api.router import api_router
from app.core.change_revision import ChangeDomain, change_revision
from app.core.config import settings
from app.core.database import SessionLocal
from app.modules.broadcast.models import BroadcastViewerSettings
from app.modules.broadcast.settings import audio_sources
from app.modules.broadcast.transport import reconcile_audio_sources
from app.modules.planning.reference_data import ensure_worship_set_plan_type

request_timing_logger = logging.getLogger("uvicorn.error.app.request_timing")
SLOW_REQUEST_MS = 1000


@asynccontextmanager
async def lifespan(_app: FastAPI):
    from app.modules.broadcast.recording import recover_orphaned_recordings
    from app.modules.broadcast.routes import purge_expired_recordings

    with SessionLocal() as session:
        purge_expired_recordings(session)
        recover_orphaned_recordings(session)
    with SessionLocal.begin() as session:
        ensure_worship_set_plan_type(session)
        viewer_settings = session.scalar(select(BroadcastViewerSettings).limit(1))
        configured_audio_sources = audio_sources(viewer_settings) if viewer_settings else []
    from app.modules.mixer.engine import engine as mixer_engine
    from app.modules.mixer.models import MixerConfiguration
    with SessionLocal() as session:
        mixer_config = session.get(MixerConfiguration, "xr18")
        mixer_host = mixer_config.host if mixer_config else None
    mixer_engine.arm_startup_mute()
    await mixer_engine.configure(mixer_host)
    reconcile_audio_sources(configured_audio_sources)
    from app.modules.mixer.automation import automation
    automation.start()

    async def maintain_contributions():
        from app.modules.broadcast.contributions import cleanup_contributions

        def maintain():
            from app.modules.music.harmony_imports import recognition_jobs

            recognition_jobs.cleanup()
            with SessionLocal() as session:
                cleanup_contributions(session)

        while True:
            try:
                await asyncio.to_thread(maintain)
            except Exception as error:
                logging.getLogger(__name__).warning(
                    "Remote contribution maintenance failed (%s)", type(error).__name__,
                )
            await asyncio.sleep(10)

    contribution_task = asyncio.create_task(maintain_contributions())
    try:
        yield
    finally:
        contribution_task.cancel()
        try:
            await contribution_task
        except asyncio.CancelledError:
            pass
        await automation.stop()
        from app.modules.music.harmony_imports import recognition_jobs
        await asyncio.to_thread(recognition_jobs.shutdown)
        from app.modules.broadcast.ptz import stop_cruises
        stop_cruises()
        from app.modules.mixer.engine import engine as mixer_engine
        await mixer_engine.stop()


def create_app() -> FastAPI:
    app = FastAPI(
        title=settings.app_name,
        version="0.1.0",
        description="Modern c-SPOT service planning API.",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["X-Preview-Start", "X-Preview-End", "Server-Timing", "X-Harmony-Warnings"],
    )

    @app.middleware("http")
    async def publish_durable_changes(request: Request, call_next):
        started_at = perf_counter()
        response = await call_next(request)
        if request.method in {"POST", "PUT", "PATCH", "DELETE"} and response.status_code < 400:
            prefixes: tuple[tuple[str, ChangeDomain], ...] = (
                ("/api/v1/planning", "planning"),
                # Library assets can be embedded directly in plan slides. In
                # particular, pre-service montage uploads change the Welcome
                # item returned by the planning API.
                ("/api/v1/library", "planning"),
                ("/api/v1/music", "music"),
                ("/api/v1/identity", "identity"),
            )
            for prefix, domain in prefixes:
                if request.url.path.startswith(prefix):
                    change_revision.bump(domain)
                    break
        duration_ms = (perf_counter() - started_at) * 1000
        metric = f"app;dur={duration_ms:.1f}"
        existing_timing = response.headers.get("Server-Timing")
        response.headers["Server-Timing"] = (
            f"{existing_timing}, {metric}" if existing_timing else metric
        )
        if duration_ms >= SLOW_REQUEST_MS:
            # Route templates exclude recording IDs, public tokens and queries.
            route = getattr(request.scope.get("route"), "path", "<unmatched>")
            request_timing_logger.warning(
                "Slow API request method=%s route=%s status=%s duration_ms=%.1f",
                request.method, route, response.status_code, duration_ms,
            )
        return response

    app.include_router(api_router)
    return app


app = create_app()
