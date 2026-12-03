"""SQLite persistence layer and baseline seeding for AM.RE990 SHM."""

from __future__ import annotations

import json
import math
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import aiosqlite
import numpy as np

DB_PATH = Path(__file__).resolve().parent.parent / "re990_shm.sqlite"

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS telemetry_readings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp TEXT NOT NULL,
    zeta_combined REAL NOT NULL,
    zeta_ene REAL NOT NULL,
    zeta_enn REAL NOT NULL,
    freq_hz REAL NOT NULL,
    freq_ene_hz REAL DEFAULT 2.35,
    freq_enn_hz REAL DEFAULT 2.35,
    settling_time_s REAL NOT NULL,
    peak_accel_g REAL NOT NULL,
    status TEXT NOT NULL,
    status_reason TEXT NOT NULL,
    mode TEXT DEFAULT 'ambient',
    source TEXT DEFAULT 'baseline_seed'
);

CREATE INDEX IF NOT EXISTS idx_telemetry_timestamp
    ON telemetry_readings (timestamp DESC);

CREATE TABLE IF NOT EXISTS waveform_cache (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp TEXT NOT NULL,
    channel TEXT NOT NULL,
    sample_rate REAL NOT NULL,
    samples_json TEXT NOT NULL,
    decay_curve_json TEXT
);

CREATE INDEX IF NOT EXISTS idx_waveform_channel_ts
    ON waveform_cache (channel, timestamp DESC);

CREATE TABLE IF NOT EXISTS event_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp TEXT NOT NULL,
    event_type TEXT NOT NULL,
    severity TEXT NOT NULL,
    peak_accel_g REAL NOT NULL,
    zeta_measured REAL NOT NULL,
    settling_time_s REAL NOT NULL,
    plain_description TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_event_logs_timestamp
    ON event_logs (timestamp DESC);

CREATE TABLE IF NOT EXISTS window_searches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    searched_at TEXT NOT NULL,
    start_utc TEXT NOT NULL,
    end_utc TEXT NOT NULL,
    duration_minutes INTEGER NOT NULL,
    zeta_combined REAL NOT NULL,
    zeta_ene REAL NOT NULL,
    zeta_enn REAL NOT NULL,
    freq_hz REAL NOT NULL,
    freq_ene_hz REAL DEFAULT 2.35,
    freq_enn_hz REAL DEFAULT 2.35,
    settling_time_s REAL NOT NULL,
    peak_accel_g REAL NOT NULL,
    status TEXT NOT NULL,
    status_reason TEXT NOT NULL,
    mode TEXT DEFAULT 'ambient',
    raw_sample_count INTEGER DEFAULT 0,
    decay_curve_json TEXT
);

CREATE INDEX IF NOT EXISTS idx_window_searches_at
    ON window_searches (searched_at DESC);
"""


def _iso_utc(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


async def init_db() -> None:
    """Create SQLite tables and populate realistic calibrated seed data if empty."""
    async with aiosqlite.connect(DB_PATH) as db:
        await db.executescript(SCHEMA_SQL)
        await db.commit()

        cursor = await db.execute("SELECT COUNT(*) FROM telemetry_readings")
        row = await cursor.fetchone()
        count = row[0] if row else 0

        if count == 0:
            await _seed_baseline_data(db)
            await db.commit()


async def _seed_baseline_data(db: aiosqlite.Connection) -> None:
    """Insert 7 days of calibrated 5-story baseline telemetry, waveforms, and event logs."""
    rng = np.random.default_rng(42)
    now = datetime.now(timezone.utc).replace(second=0, microsecond=0)

    # Generate 7 days of historical readings:
    # - Days 7..1 ago: 1-hour intervals (144 points)
    # - Last 24 hours: 15-minute intervals (96 points)
    timestamps: list[datetime] = []
    for h in range(168, 24, -1):
        timestamps.append(now - timedelta(hours=h))
    for m in range(24 * 60, 0, -15):
        timestamps.append(now - timedelta(minutes=m))
    timestamps.append(now - timedelta(seconds=30))

    telemetry_rows = []
    for idx, ts in enumerate(timestamps):
        hour_of_day = ts.hour + ts.minute / 60.0
        # Slight realistic diurnal thermal/occupancy variation
        diurnal = 0.18 * math.sin(2 * math.pi * (hour_of_day - 9) / 24.0)
        zeta_ene = float(np.clip(3.28 + diurnal + rng.normal(0, 0.16), 2.3, 4.6))
        zeta_enn = float(np.clip(3.45 - 0.5 * diurnal + rng.normal(0, 0.18), 2.4, 4.7))
        zeta_comb = round(0.5 * (zeta_ene + zeta_enn), 2)
        freq_ene = round(float(2.34 + rng.normal(0, 0.03)), 3)
        freq_enn = round(float(2.38 + rng.normal(0, 0.03)), 3)
        freq_hz = round(0.5 * (freq_ene + freq_enn), 3)
        peak_accel_g = round(float(np.clip(0.0014 + abs(rng.normal(0, 0.0005)), 0.0005, 0.005)), 5)
        status = "NORMAL"
        status_reason = (
            "Building oscillation damping is well within the 2.0%–5.0% calibrated structural baseline."
        )
        mode = "ambient"

        # Inject two historical elevated wind / transit micro-sway points for realistic chart richness
        if idx == len(timestamps) - 42:
            zeta_ene = 5.38
            zeta_enn = 5.12
            zeta_comb = 5.25
            peak_accel_g = 0.0094
            status = "ELEVATED"
            status_reason = (
                "Elevated rooftop lateral sway detected during gusty afternoon wind loading; "
                "damping momentarily rose to 5.25% before returning to baseline."
            )
            mode = "triggered"
        elif idx == len(timestamps) - 110:
            zeta_ene = 1.88
            zeta_enn = 2.06
            zeta_comb = 1.97
            peak_accel_g = 0.0086
            status = "ELEVATED"
            status_reason = (
                "Brief transient micro-sway recorded on the 5th floor; damping dipped slightly below "
                "2.0% and stabilized within normal limits."
            )
            mode = "triggered"

        omega_n = 2.0 * math.pi * freq_hz
        settling_time_s = round(3.0 / ((zeta_comb / 100.0) * omega_n), 2)

        telemetry_rows.append(
            (
                _iso_utc(ts),
                round(zeta_comb, 2),
                round(zeta_ene, 2),
                round(zeta_enn, 2),
                freq_hz,
                freq_ene,
                freq_enn,
                settling_time_s,
                peak_accel_g,
                status,
                status_reason,
                mode,
                "baseline_seed",
            )
        )

    await db.executemany(
        """
        INSERT INTO telemetry_readings (
            timestamp, zeta_combined, zeta_ene, zeta_enn, freq_hz,
            freq_ene_hz, freq_enn_hz, settling_time_s, peak_accel_g,
            status, status_reason, mode, source
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        telemetry_rows,
    )

    # Seed realistic 30-second waveforms (50 Hz downsampled for smooth UI rendering = 1500 samples)
    fs_vis = 50.0
    t_wave = np.arange(0, 30.0, 1.0 / fs_vis)
    f1 = 2.36
    ene_samples = (
        0.00085 * np.sin(2 * math.pi * f1 * t_wave + 0.3) * (1 + 0.35 * np.sin(0.4 * t_wave))
        + 0.00028 * np.sin(2 * math.pi * 4.15 * t_wave)
        + rng.normal(0, 0.00022, len(t_wave))
    )
    enn_samples = (
        0.00078 * np.sin(2 * math.pi * (f1 + 0.04) * t_wave + 1.1) * (1 + 0.30 * np.cos(0.35 * t_wave))
        + 0.00024 * np.sin(2 * math.pi * 4.30 * t_wave)
        + rng.normal(0, 0.00020, len(t_wave))
    )
    ehz_samples = (
        0.00042 * np.sin(2 * math.pi * 6.8 * t_wave)
        + rng.normal(0, 0.00018, len(t_wave))
    )

    # Seed RDT decay curve + fitted exponential envelope for Combined, ENE, ENN
    def make_seed_decay(zeta_pct: float, freq: float, axis: str) -> dict[str, Any]:
        t_dec = np.linspace(0.0, 6.0, 300)
        omega = 2.0 * math.pi * freq
        zeta = zeta_pct / 100.0
        env = np.exp(-zeta * omega * t_dec)
        sig = env * np.cos(omega * math.sqrt(max(1.0 - zeta**2, 0.01)) * t_dec)
        noisy_env = np.clip(env * (1.0 + rng.normal(0, 0.025, len(t_dec))), 0.01, 1.15)
        return {
            "axis": axis,
            "method": "RDT + Hilbert Envelope",
            "zeta_pct": round(zeta_pct, 2),
            "freq_hz": round(freq, 3),
            "t": [round(float(x), 3) for x in t_dec],
            "signal": [round(float(x), 4) for x in sig],
            "envelope": [round(float(x), 4) for x in noisy_env],
            "fit": [round(float(x), 4) for x in env],
        }

    seed_ts = _iso_utc(now - timedelta(seconds=30))
    decay_bundle = {
        "combined": make_seed_decay(3.36, 2.36, "Combined"),
        "ENE": make_seed_decay(3.28, 2.34, "ENE"),
        "ENN": make_seed_decay(3.45, 2.38, "ENN"),
    }

    waveform_rows = [
        (
            seed_ts,
            "ENE",
            fs_vis,
            json.dumps([round(float(v), 6) for v in ene_samples]),
            json.dumps(decay_bundle),
        ),
        (
            seed_ts,
            "ENN",
            fs_vis,
            json.dumps([round(float(v), 6) for v in enn_samples]),
            json.dumps(decay_bundle["ENN"]),
        ),
        (
            seed_ts,
            "EHZ",
            fs_vis,
            json.dumps([round(float(v), 6) for v in ehz_samples]),
            None,
        ),
    ]
    await db.executemany(
        """
        INSERT INTO waveform_cache (timestamp, channel, sample_rate, samples_json, decay_curve_json)
        VALUES (?, ?, ?, ?, ?)
        """,
        waveform_rows,
    )

    seed_events = [
        (
            _iso_utc(now - timedelta(hours=2, minutes=15)),
            "AMBIENT_CHECK",
            "NORMAL",
            0.0016,
            3.34,
            6.06,
            "Routine 5th-floor ambient modal check completed. Roof sway settled smoothly in 6.06 seconds with 3.34% damping.",
        ),
        (
            _iso_utc(now - timedelta(hours=10, minutes=30)),
            "WIND_SWAY",
            "ELEVATED",
            0.0094,
            5.25,
            3.86,
            "Afternoon wind gusts induced moderate East-West roof sway (0.0094 g). Damping remained strong and oscillation dissipated quickly.",
        ),
        (
            _iso_utc(now - timedelta(days=1, hours=4)),
            "MICRO_TREMOR",
            "ELEVATED",
            0.0086,
            1.97,
            10.28,
            "Minor regional micro-tremor felt at roof level (0.0086 g). Logarithmic ring-down measured 1.97% damping; structure returned to calm baseline.",
        ),
        (
            _iso_utc(now - timedelta(days=2, hours=8)),
            "BASELINE_CALIBRATION",
            "NORMAL",
            0.0013,
            3.41,
            5.92,
            "Automated Random Decrement calibration confirmed fundamental sway frequency at 2.36 Hz with stable damping within 2.0%–5.0% target.",
        ),
    ]
    await db.executemany(
        """
        INSERT INTO event_logs (
            timestamp, event_type, severity, peak_accel_g,
            zeta_measured, settling_time_s, plain_description
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        seed_events,
    )


async def insert_telemetry(reading: dict[str, Any]) -> int:
    async with aiosqlite.connect(DB_PATH) as db:
        cursor = await db.execute(
            """
            INSERT INTO telemetry_readings (
                timestamp, zeta_combined, zeta_ene, zeta_enn, freq_hz,
                freq_ene_hz, freq_enn_hz, settling_time_s, peak_accel_g,
                status, status_reason, mode, source
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                reading["timestamp"],
                reading["zeta_combined"],
                reading["zeta_ene"],
                reading["zeta_enn"],
                reading["freq_hz"],
                reading.get("freq_ene_hz", reading["freq_hz"]),
                reading.get("freq_enn_hz", reading["freq_hz"]),
                reading["settling_time_s"],
                reading["peak_accel_g"],
                reading["status"],
                reading["status_reason"],
                reading.get("mode", "ambient"),
                reading.get("source", "fdsn"),
            ),
        )
        await db.commit()
        return int(cursor.lastrowid)


async def save_waveforms(
    timestamp: str,
    sample_rate: float,
    channels: dict[str, list[float]],
    decay_bundle: dict[str, Any],
) -> None:
    """Persist latest waveforms per channel and prune stale cache entries."""
    async with aiosqlite.connect(DB_PATH) as db:
        for ch, samples in channels.items():
            decay_json = None
            if ch == "ENE":
                decay_json = json.dumps(decay_bundle)
            elif ch in decay_bundle:
                decay_json = json.dumps(decay_bundle[ch])

            await db.execute(
                """
                INSERT INTO waveform_cache (timestamp, channel, sample_rate, samples_json, decay_curve_json)
                VALUES (?, ?, ?, ?, ?)
                """,
                (timestamp, ch, sample_rate, json.dumps(samples), decay_json),
            )
            # Keep only the 5 most recent snapshots per channel to keep SQLite compact
            await db.execute(
                """
                DELETE FROM waveform_cache
                WHERE channel = ? AND id NOT IN (
                    SELECT id FROM waveform_cache
                    WHERE channel = ?
                    ORDER BY id DESC
                    LIMIT 5
                )
                """,
                (ch, ch),
            )
        await db.commit()


async def insert_event_log(event: dict[str, Any]) -> int:
    async with aiosqlite.connect(DB_PATH) as db:
        cursor = await db.execute(
            """
            INSERT INTO event_logs (
                timestamp, event_type, severity, peak_accel_g,
                zeta_measured, settling_time_s, plain_description
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                event["timestamp"],
                event["event_type"],
                event["severity"],
                event["peak_accel_g"],
                event["zeta_measured"],
                event["settling_time_s"],
                event["plain_description"],
            ),
        )
        await db.commit()
        return int(cursor.lastrowid)


async def get_latest_telemetry() -> dict[str, Any] | None:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        cursor = await db.execute(
            """
            SELECT * FROM telemetry_readings
            WHERE COALESCE(source, '') != 'fdsn_search'
            ORDER BY id DESC LIMIT 1
            """
        )
        row = await cursor.fetchone()
        return dict(row) if row else None


async def get_telemetry_history(hours: int = 24) -> list[dict[str, Any]]:
    cutoff = _iso_utc(datetime.now(timezone.utc) - timedelta(hours=hours))
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        cursor = await db.execute(
            """
            SELECT id, timestamp, zeta_combined, zeta_ene, zeta_enn,
                   freq_hz, settling_time_s, peak_accel_g, status, mode, source
            FROM telemetry_readings
            WHERE timestamp >= ? AND COALESCE(source, '') != 'fdsn_search'
            ORDER BY timestamp ASC
            """,
            (cutoff,),
        )
        rows = await cursor.fetchall()
        result = [dict(r) for r in rows]
        if not result:
            cursor = await db.execute(
                """
                SELECT id, timestamp, zeta_combined, zeta_ene, zeta_enn,
                       freq_hz, settling_time_s, peak_accel_g, status, mode, source
                FROM telemetry_readings
                WHERE COALESCE(source, '') != 'fdsn_search'
                ORDER BY id DESC
                LIMIT 100
                """
            )
            rows = await cursor.fetchall()
            result = [dict(r) for r in reversed(rows)]
        return result


async def save_window_search(
    start_utc: str,
    end_utc: str,
    duration_minutes: int,
    telemetry: dict[str, Any],
    waveforms: dict[str, Any],
) -> int:
    """Persist custom FDSN time-window search results in window_searches and telemetry_readings."""
    searched_at = _iso_utc(datetime.now(timezone.utc))
    async with aiosqlite.connect(DB_PATH) as db:
        cursor = await db.execute(
            """
            INSERT INTO window_searches (
                searched_at, start_utc, end_utc, duration_minutes,
                zeta_combined, zeta_ene, zeta_enn, freq_hz, freq_ene_hz, freq_enn_hz,
                settling_time_s, peak_accel_g, status, status_reason, mode,
                raw_sample_count, decay_curve_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                searched_at,
                start_utc,
                end_utc,
                duration_minutes,
                telemetry["zeta_combined"],
                telemetry["zeta_ene"],
                telemetry["zeta_enn"],
                telemetry["freq_hz"],
                telemetry.get("freq_ene_hz", telemetry["freq_hz"]),
                telemetry.get("freq_enn_hz", telemetry["freq_hz"]),
                telemetry["settling_time_s"],
                telemetry["peak_accel_g"],
                telemetry["status"],
                telemetry["status_reason"],
                telemetry.get("mode", "ambient"),
                int(waveforms.get("raw_sample_count", 0)),
                json.dumps(waveforms.get("decay_curves", {})),
            ),
        )
        search_id = int(cursor.lastrowid)

        await db.execute(
            """
            INSERT INTO telemetry_readings (
                timestamp, zeta_combined, zeta_ene, zeta_enn, freq_hz,
                freq_ene_hz, freq_enn_hz, settling_time_s, peak_accel_g,
                status, status_reason, mode, source
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                telemetry["timestamp"],
                telemetry["zeta_combined"],
                telemetry["zeta_ene"],
                telemetry["zeta_enn"],
                telemetry["freq_hz"],
                telemetry.get("freq_ene_hz", telemetry["freq_hz"]),
                telemetry.get("freq_enn_hz", telemetry["freq_hz"]),
                telemetry["settling_time_s"],
                telemetry["peak_accel_g"],
                telemetry["status"],
                telemetry["status_reason"],
                telemetry.get("mode", "ambient"),
                "fdsn_search",
            ),
        )
        await db.commit()
        return search_id


async def get_recent_searches(limit: int = 10) -> list[dict[str, Any]]:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        cursor = await db.execute(
            """
            SELECT id, searched_at, start_utc, end_utc, duration_minutes,
                   zeta_combined, zeta_ene, zeta_enn, freq_hz, settling_time_s,
                   peak_accel_g, status, status_reason, mode, raw_sample_count
            FROM window_searches
            ORDER BY id DESC
            LIMIT ?
            """,
            (limit,),
        )
        rows = await cursor.fetchall()
        return [dict(r) for r in rows]


async def get_latest_waveforms() -> dict[str, Any]:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        channels: dict[str, Any] = {}
        decay_bundle: dict[str, Any] = {}
        latest_ts = None
        sample_rate = 50.0

        for ch in ("ENE", "ENN", "EHZ", "ENZ"):
            cursor = await db.execute(
                """
                SELECT timestamp, channel, sample_rate, samples_json, decay_curve_json
                FROM waveform_cache
                WHERE channel = ?
                ORDER BY id DESC
                LIMIT 1
                """,
                (ch,),
            )
            row = await cursor.fetchone()
            if row:
                latest_ts = latest_ts or row["timestamp"]
                sample_rate = row["sample_rate"]
                channels[ch] = json.loads(row["samples_json"])
                if ch == "ENE" and row["decay_curve_json"]:
                    parsed = json.loads(row["decay_curve_json"])
                    if "combined" in parsed:
                        decay_bundle = parsed
                    else:
                        decay_bundle["ENE"] = parsed
                elif row["decay_curve_json"] and ch not in decay_bundle:
                    decay_bundle[ch] = json.loads(row["decay_curve_json"])

        return {
            "timestamp": latest_ts,
            "sample_rate": sample_rate,
            "channels": channels,
            "decay_curves": decay_bundle,
        }


async def get_event_logs(limit: int = 50) -> list[dict[str, Any]]:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        cursor = await db.execute(
            """
            SELECT id, timestamp, event_type, severity, peak_accel_g,
                   zeta_measured, settling_time_s, plain_description
            FROM event_logs
            ORDER BY id DESC
            LIMIT ?
            """,
            (limit,),
        )
        rows = await cursor.fetchall()
        return [dict(r) for r in rows]
