from __future__ import annotations

import logging
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.api.analytics import router as analytics_router
from app.api.assistant import router as assistant_router
from app.api.voice import router as voice_router
from app.integrations.sheet_store import sheet_store
from app.middleware.security import ProductionMiddleware
from rpc_router import router as rpc_router

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
)

app = FastAPI(title=settings.app_name, version=settings.app_version)

app.add_middleware(ProductionMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def on_startup():
    try:
        sheet_store.sync()
    except Exception:
        # Will lazy-sync on first request if startup network is unavailable
        pass


@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "version": settings.app_version,
        "spreadsheet_name": sheet_store.spreadsheet_name,
        "synced_tabs": {k: len(v.get("rows", [])) for k, v in sheet_store.sheets.items()},
    }


app.include_router(assistant_router)
app.include_router(analytics_router)
app.include_router(voice_router)
app.include_router(rpc_router)
