"""FastAPI entry point. Binds to 127.0.0.1 by default (see start.bat / BACKEND_HOST)."""
from __future__ import annotations

import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import APP_VERSION, ensure_dirs, get_settings
from .database import init_db
from .routers import circuits, courses, engineering, learning, materials, processing, progress, review_system, system

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")


def create_app() -> FastAPI:
    ensure_dirs()
    init_db()
    app = FastAPI(title="Video Learning Lab API", version=APP_VERSION)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
        allow_methods=["*"],
        allow_headers=["*"],
    )
    for r in (
        system.router,
        materials.router,
        circuits.router,
        progress.router,
        courses.router,
        processing.router,
        learning.router,
        review_system.router,
        engineering.router,
    ):
        app.include_router(r, prefix="/api")
    return app


app = create_app()

if __name__ == "__main__":
    import uvicorn

    s = get_settings()
    uvicorn.run("app.main:app", host=s.backend_host, port=s.backend_port)
