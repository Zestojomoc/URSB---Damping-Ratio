# AM.RE990 • 5-Story Structural Health Monitoring (SHM)

Full-stack Structural Health Monitoring web application for a 5-story building monitored by a **Raspberry Shake 4D (RS4D)** seismic sensor (`AM.RE990`, location `00`, 100 Hz) installed on the 5th floor.

## Features
- **Live FDSN Telemetry & Signal Processing (`/backend`):** Polls `AM.RE990` (`ENE`, `ENN`, `EHZ`) every 60 seconds via ObsPy `Client("RASPISHAKE")`, applies StationXML sensitivity/response removal, 4th-order Butterworth bandpass filtering (`1.0–5.0 Hz`), Welch PSD fundamental frequency ($f_1$) estimation, Random Decrement + Hilbert envelope damping ($\zeta\%$), and Logarithmic Decrement for triggered events.
- **Historical Time-Window Search:** Query any 1 min – 24 hr FDSN archive window (`GET /api/search`) with peak-preserving min/max downsampling and SQLite persistence (`re990_shm.sqlite`).
- **Interactive React + Tailwind Dashboard (`/frontend`):**
  - Semicircular Damping Ratio ($\zeta$) gauge against the `2.0% – 5.0%` target baseline with `Combined / ENE / ENN` tabs.
  - HiDPI HTML5 Canvas Live Acceleration Stream & Damping Decay Envelope Fit visualizer.
  - Interactive 2.5D **5-Story Structural Sway & Damping Model** driven by first-mode elastic deflection with ghost peak trails, gain controls, slow-mo playback, and pulse replay.
  - 24h / 7d Historical Damping Ratio trend chart.
  - Scrollable, searchable, filterable Plain-English Event & Ring-Down Log with **Download PDF Report** (`POST/GET /api/events/export-pdf`).

## Quick Start

### 1. One-Time Setup
```powershell
# Backend
python -m venv backend\.venv
backend\.venv\Scripts\pip.exe install -r backend\requirements.txt

# Frontend
npm --prefix frontend install
```

### 2. Run Locally (Two Terminals)
```powershell
# Terminal 1 — FastAPI backend (port 8000)
backend\.venv\Scripts\uvicorn.exe --app-dir backend main:app --host 127.0.0.1 --port 8000

# Terminal 2 — React + Vite frontend (port 5173)
npm --prefix frontend run dev
```

Open **http://127.0.0.1:5173/** in your browser.
