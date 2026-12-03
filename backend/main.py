"""FastAPI REST & WebSocket server for the AM.RE990 Structural Health Monitoring app."""

from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, Field

import database
import pdf_report
from worker import SHMWorker

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)

worker = SHMWorker()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await database.init_db()
    worker.start()
    try:
        yield
    finally:
        await worker.stop()


app = FastAPI(
    title="AM.RE990 Structural Health Monitoring API",
    version="1.0.0",
    description="Continuous Damping Ratio (zeta) and Modal Frequency Monitoring for a 5-Story Building (RS4D)",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class SimulateRequest(BaseModel):
    severity: Literal["elevated", "anomaly"] = "elevated"


class ExportEventFilters(BaseModel):
    search: str = ""
    status: str = "ALL"
    event_type: str = "ALL"
    date: str = ""
    sort: str = "newest"


class ExportPdfRequest(BaseModel):
    events: list[dict] | None = None
    total_events: int | None = None
    filters: ExportEventFilters = Field(default_factory=ExportEventFilters)


@app.get("/api/health")
async def get_health():
    return {
        "status": "ok",
        "database": str(database.DB_PATH.name),
        "sync_status": worker.state,
    }


@app.get("/api/dashboard")
async def get_dashboard(range: Literal["24h", "7d"] = Query("24h")):
    hours = 168 if range == "7d" else 24
    latest = await database.get_latest_telemetry()
    history = await database.get_telemetry_history(hours=hours)
    waveforms = await database.get_latest_waveforms()
    events = await database.get_event_logs(limit=40)
    return {
        "sync_status": worker.state,
        "telemetry": latest,
        "history": history,
        "waveforms": waveforms,
        "events": events,
        "baseline": {
            "zeta_min_pct": 2.0,
            "zeta_max_pct": 5.0,
            "freq_hz": worker.processor.baseline_freq_hz,
        },
    }


@app.get("/api/telemetry/latest")
async def get_telemetry_latest():
    latest = await database.get_latest_telemetry()
    return {"sync_status": worker.state, "telemetry": latest}


@app.get("/api/telemetry/history")
async def get_telemetry_history(range: Literal["24h", "7d"] = Query("24h")):
    hours = 168 if range == "7d" else 24
    history = await database.get_telemetry_history(hours=hours)
    return {"range": range, "count": len(history), "history": history}


@app.get("/api/waveforms/latest")
async def get_waveforms_latest():
    return await database.get_latest_waveforms()


@app.get("/api/events")
async def get_events(limit: int = Query(50, ge=1, le=200)):
    events = await database.get_event_logs(limit=limit)
    return {"count": len(events), "events": events}


@app.get("/api/events/export-pdf")
async def export_events_pdf_get(
    search: str = Query(""),
    status: str = Query("ALL"),
    event_type: str = Query("ALL"),
    date: str = Query(""),
    sort: str = Query("newest"),
    limit: int = Query(200, ge=1, le=1000),
):
    """Export filtered SQLite event logs as a formatted multi-page PDF report."""
    all_events = await database.get_event_logs(limit=limit)
    filtered = pdf_report.filter_events(
        all_events,
        search=search,
        status=status,
        event_type=event_type,
        date=date,
        sort=sort,
    )
    filters_meta = {
        "search": search,
        "status": status,
        "event_type": event_type,
        "date": date,
        "sort": sort,
    }
    pdf_bytes = await asyncio.to_thread(
        pdf_report.build_events_pdf, filtered, filters_meta, len(all_events)
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": 'attachment; filename="RE990_SHM_Event_Report.pdf"'
        },
    )


@app.post("/api/events/export-pdf")
async def export_events_pdf_post(body: ExportPdfRequest | None = None):
    """Generate a PDF report from the exact filtered event rows & filter state sent by the UI."""
    req = body or ExportPdfRequest()
    filters_meta = req.filters.model_dump()

    if req.events is not None:
        filtered = req.events
        total_logged = req.total_events if req.total_events is not None else len(filtered)
    else:
        all_events = await database.get_event_logs(limit=500)
        filtered = pdf_report.filter_events(
            all_events,
            search=filters_meta["search"],
            status=filters_meta["status"],
            event_type=filters_meta["event_type"],
            date=filters_meta["date"],
            sort=filters_meta["sort"],
        )
        total_logged = len(all_events)

    pdf_bytes = await asyncio.to_thread(
        pdf_report.build_events_pdf, filtered, filters_meta, total_logged
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": 'attachment; filename="RE990_SHM_Event_Report.pdf"'
        },
    )


@app.post("/api/sync")
async def trigger_manual_sync():
    result = await worker.sync_once()
    return result


@app.post("/api/simulate-event")
async def simulate_tremor_event(body: SimulateRequest | None = None):
    severity = body.severity if body else "elevated"
    result = await worker.simulate_tremor(severity=severity)
    return result


def _parse_utc_timestamp(raw: str) -> datetime:
    text = raw.strip()
    if text.endswith("Z"):
        text = text[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(text)
    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail=(
                f"Invalid start_utc timestamp '{raw}'. "
                "Use ISO-8601 UTC format such as '2026-12-03T04:00:00Z'."
            ),
        ) from exc
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


@app.get("/api/search")
async def search_time_window(
    start_utc: str = Query(
        ..., description="ISO-8601 UTC start timestamp, e.g. 2026-12-03T04:00:00Z"
    ),
    duration_minutes: int = Query(
        30, ge=1, le=1440, description="Duration in minutes (1 to 1440)"
    ),
):
    """Fetch a custom AM.RE990 time window via ObsPy FDSN, run SHM analysis, and save to SQLite."""
    start_dt = _parse_utc_timestamp(start_utc)
    end_dt = start_dt + timedelta(minutes=duration_minutes)

    fetch_res = await asyncio.to_thread(
        worker.processor.fetch_fdsn_range, start_dt, duration_minutes
    )

    if fetch_res.stream is None:
        status_code = 404
        if fetch_res.error_code == "timeout":
            status_code = 504
        elif fetch_res.error_code == "fdsn_error":
            status_code = 502
        return JSONResponse(
            status_code=status_code,
            content={
                "detail": fetch_res.error_message,
                "error_code": fetch_res.error_code or "no_data",
                "requested_start_utc": start_dt.isoformat().replace("+00:00", "Z"),
                "requested_end_utc": end_dt.isoformat().replace("+00:00", "Z"),
                "duration_minutes": duration_minutes,
            },
        )

    processed = await asyncio.to_thread(
        worker.processor.process_search_stream, fetch_res, duration_minutes
    )
    telemetry = processed["telemetry"]
    waveforms = processed["waveforms"]
    event = processed["event"]

    actual_start = fetch_res.window_start_utc or start_dt.isoformat().replace("+00:00", "Z")
    actual_end = fetch_res.window_end_utc

    search_id = await database.save_window_search(
        start_utc=actual_start,
        end_utc=actual_end,
        duration_minutes=duration_minutes,
        telemetry=telemetry,
        waveforms=waveforms,
    )

    if event is not None:
        event["plain_description"] = (
            f"[Custom Search {duration_minutes}m: {actual_start[:16].replace('T', ' ')} UTC] "
            + event["plain_description"]
        )
        event["id"] = await database.insert_event_log(event)

    return {
        "search_id": search_id,
        "search_meta": {
            "station": "AM.RE990",
            "location": "00",
            "requested_start_utc": start_dt.isoformat().replace("+00:00", "Z"),
            "requested_end_utc": end_dt.isoformat().replace("+00:00", "Z"),
            "start_utc": actual_start,
            "end_utc": actual_end,
            "duration_minutes": duration_minutes,
            "raw_sample_count": waveforms.get("raw_sample_count", 0),
            "downsampled_points": waveforms.get("downsampled_points", 0),
        },
        "telemetry": telemetry,
        "waveforms": waveforms,
        "event": event,
        "baseline": {
            "zeta_min_pct": 2.0,
            "zeta_max_pct": 5.0,
            "freq_hz": worker.processor.baseline_freq_hz,
        },
    }


@app.get("/api/search/recent")
async def get_recent_window_searches(limit: int = Query(10, ge=1, le=50)):
    searches = await database.get_recent_searches(limit=limit)
    return {"count": len(searches), "searches": searches}


@app.websocket("/ws/live")
async def websocket_live(ws: WebSocket):
    await worker.register_ws(ws)
    try:
        # Send immediate initial state on connect
        latest = await database.get_latest_telemetry()
        waveforms = await database.get_latest_waveforms()
        await ws.send_json(
            {
                "type": "connected",
                "sync_status": worker.state,
                "telemetry": latest,
                "waveforms": waveforms,
            }
        )
        while True:
            # Keep connection alive; respond to client pings
            msg = await ws.receive_text()
            if msg == "ping":
                await ws.send_json({"type": "pong"})
    except WebSocketDisconnect:
        worker.unregister_ws(ws)
    except Exception:
        worker.unregister_ws(ws)
