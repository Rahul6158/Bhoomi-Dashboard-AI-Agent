from datetime import datetime, timezone
from typing import Optional

from fastapi import FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware

from app.api.analytics import router as analytics_router
from app.api.assistant import router as assistant_router
from app.api.voice import router as voice_router
from app.integrations.sheet_store import sheet_store
from app.middleware.security import ProductionMiddleware
from config import CSV_FILE_PATH
from csv_store import read_all_records
from rpc_router import router as rpc_router

app = FastAPI(title="Scrutiny Support Management API", version="2.0.0")

app.add_middleware(ProductionMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(assistant_router)
app.include_router(analytics_router)
app.include_router(voice_router)
app.include_router(rpc_router)


@app.on_event("startup")
def on_startup():
    try:
        sheet_store.sync()
    except Exception:
        pass


@app.get("/api/health")
@app.get("/health")
@app.get("/")
def health_check(action: Optional[str] = Query(default=None)):
    recs = read_all_records()
    return {
        "success": True,
        "data": {
            "status": "ok",
            "service": "Scrutiny Support Management (FastAPI)",
            "csvFile": str(CSV_FILE_PATH),
            "recordCount": len(recs),
            "timestamp": datetime.now(timezone.utc).isoformat(),
        },
    }
