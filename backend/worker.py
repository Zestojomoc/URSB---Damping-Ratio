"""Background 60-second FDSN polling worker and WebSocket broadcaster."""

from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timezone
from typing import Any

from fastapi import WebSocket

import database
from signal_processor import RE990SignalProcessor

logger = logging.getLogger("re990.worker")

POLL_INTERVAL_SECONDS = 60


class SHMWorker:
    """Polls AM.RE990 via FDSN every 60 seconds, writes to SQLite, and notifies WS clients."""

    def __init__(self) -> None:
        self.processor = RE990SignalProcessor()
        self._task: asyncio.Task[None] | None = None
        self._stop_event = asyncio.Event()
        self._sync_lock = asyncio.Lock()
        self._clients: set[WebSocket] = set()

        self.state: dict[str, Any] = {
            "station": "AM.RE990",
            "location": "00",
            "floor": "5th Floor (Roof Level)",
            "online": True,
            "is_syncing": False,
            "source": "baseline_seed",
            "buffer_lag_s": 30.0,
            "last_sync_utc": None,
            "last_fdsn_success_utc": None,
            "last_error": None,
            "poll_interval_s": POLL_INTERVAL_SECONDS,
            "total_syncs": 0,
        }

    def start(self) -> None:
        if self._task is None or self._task.done():
            self._stop_event.clear()
            self._task = asyncio.create_task(self._run_loop(), name="re990-fdsn-worker")
            logger.info("Started AM.RE990 FDSN polling worker (interval=%ds)", POLL_INTERVAL_SECONDS)

    async def stop(self) -> None:
        self._stop_event.set()
        if self._task is not None:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
            self._task = None
            logger.info("Stopped AM.RE990 FDSN polling worker")

    async def register_ws(self, ws: WebSocket) -> None:
        await ws.accept()
        self._clients.add(ws)

    def unregister_ws(self, ws: WebSocket) -> None:
        self._clients.discard(ws)

    async def broadcast_snapshot(self, payload: dict[str, Any]) -> None:
        if not self._clients:
            return
        stale: list[WebSocket] = []
        for ws in list(self._clients):
            try:
                await ws.send_json(payload)
            except Exception:
                stale.append(ws)
        for ws in stale:
            self._clients.discard(ws)

    async def _run_loop(self) -> None:
        # Initial sync shortly after startup so UI starts immediately from SQLite seed
        await asyncio.sleep(1.0)
        while not self._stop_event.is_set():
            try:
                await self.sync_once()
            except Exception as exc:
                logger.exception("Unhandled error during FDSN sync cycle: %s", exc)
            try:
                await asyncio.wait_for(self._stop_event.wait(), timeout=POLL_INTERVAL_SECONDS)
            except asyncio.TimeoutError:
                continue

    async def sync_once(self) -> dict[str, Any]:
        """Run a single FDSN fetch + signal processing + SQLite persistence cycle."""
        async with self._sync_lock:
            self.state["is_syncing"] = True
            try:
                fetch_res = await asyncio.to_thread(self.processor.fetch_fdsn_window)
                processed = await asyncio.to_thread(self.processor.process_stream, fetch_res)

                telemetry = processed["telemetry"]
                waveforms = processed["waveforms"]
                event = processed["event"]

                telemetry["id"] = await database.insert_telemetry(telemetry)
                await database.save_waveforms(
                    timestamp=waveforms["timestamp"],
                    sample_rate=waveforms["sample_rate"],
                    channels=waveforms["channels"],
                    decay_bundle=waveforms["decay_curves"],
                )
                if event is not None:
                    event["id"] = await database.insert_event_log(event)

                now_iso = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
                self.state["last_sync_utc"] = now_iso
                self.state["source"] = fetch_res.source
                self.state["buffer_lag_s"] = fetch_res.buffer_lag_s
                self.state["total_syncs"] += 1

                if fetch_res.source in ("fdsn_live", "fdsn_delayed"):
                    self.state["online"] = True
                    self.state["last_fdsn_success_utc"] = now_iso
                    self.state["last_error"] = None
                else:
                    self.state["online"] = False
                    self.state["last_error"] = fetch_res.error_message

                snapshot = {
                    "type": "telemetry_update",
                    "sync_status": self.state,
                    "telemetry": telemetry,
                    "waveforms": waveforms,
                    "event": event,
                }
                await self.broadcast_snapshot(snapshot)
                return snapshot
            finally:
                self.state["is_syncing"] = False

    async def simulate_tremor(self, severity: str = "elevated") -> dict[str, Any]:
        """Generate a simulated tremor ring-down, persist to SQLite, and broadcast."""
        async with self._sync_lock:
            processed = await asyncio.to_thread(
                self.processor.generate_simulated_tremor, severity
            )
            telemetry = processed["telemetry"]
            waveforms = processed["waveforms"]
            event = processed["event"]

            telemetry["id"] = await database.insert_telemetry(telemetry)
            await database.save_waveforms(
                timestamp=waveforms["timestamp"],
                sample_rate=waveforms["sample_rate"],
                channels=waveforms["channels"],
                decay_bundle=waveforms["decay_curves"],
            )
            if event is not None:
                event["id"] = await database.insert_event_log(event)

            snapshot = {
                "type": "simulated_event",
                "sync_status": self.state,
                "telemetry": telemetry,
                "waveforms": waveforms,
                "event": event,
            }
            await self.broadcast_snapshot(snapshot)
            return snapshot
