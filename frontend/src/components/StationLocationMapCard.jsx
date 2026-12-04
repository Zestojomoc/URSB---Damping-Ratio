import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet';
import {
  Crosshair,
  ExternalLink,
  Layers,
  Map as MapIcon,
  MapPin,
  Radio,
} from 'lucide-react';
import { getStatusTheme } from '../utils/formatters';

// University of Rizal System — Binangonan Campus (URSB)
// Central wing of the U-shaped 5-story academic building (F5MQ+62W, Manila E Rd, Binangonan, 1940 Rizal)
const URSB_COORDS = [14.48294, 121.18759];
const DEFAULT_ZOOM = 17;

const STATUS_MARKER_COLORS = {
  NORMAL: {
    dot: '#059669',
    ring: 'rgba(16, 185, 129, 0.55)',
    pill: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  ELEVATED: {
    dot: '#d97706',
    ring: 'rgba(245, 158, 11, 0.55)',
    pill: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  ANOMALY: {
    dot: '#e11d48',
    ring: 'rgba(244, 63, 94, 0.55)',
    pill: 'bg-rose-50 text-rose-800 border-rose-200',
  },
};

function MapController({ centerTrigger, markerRef }) {
  const map = useMap();

  useEffect(() => {
    if (centerTrigger === 0) return;
    map.flyTo(URSB_COORDS, DEFAULT_ZOOM, { duration: 0.85 });
    const timer = setTimeout(() => {
      if (markerRef.current) {
        markerRef.current.openPopup();
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [centerTrigger, map, markerRef]);

  return null;
}

export default function StationLocationMapCard({ telemetry }) {
  const [layerMode, setLayerMode] = useState('map'); // 'map' | 'satellite'
  const [centerTrigger, setCenterTrigger] = useState(0);
  const markerRef = useRef(null);

  const status = telemetry?.status || 'NORMAL';
  const theme = getStatusTheme(status);
  const markerColors = STATUS_MARKER_COLORS[status] || STATUS_MARKER_COLORS.NORMAL;

  const zetaPct = Number(telemetry?.zeta_combined ?? 3.36);
  const freqHz = Number(telemetry?.freq_hz ?? 2.36);
  const peakAccelG = Number(telemetry?.peak_accel_g ?? 0.0015);

  const customMarkerIcon = useMemo(
    () =>
      L.divIcon({
        className: 'shm-leaflet-div-icon',
        html: `
          <div class="shm-marker-wrap">
            <span class="shm-marker-pulse" style="background:${markerColors.ring};"></span>
            <span class="shm-marker-dot" style="background:${markerColors.dot};"></span>
            <span class="shm-marker-tag">AM.RE990</span>
          </div>
        `,
        iconSize: [32, 32],
        iconAnchor: [16, 16],
        popupAnchor: [0, -14],
      }),
    [markerColors.dot, markerColors.ring]
  );

  const handleCenterOnStation = () => {
    setCenterTrigger((n) => n + 1);
  };

  return (
    <section className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm sm:p-5">
      {/* Header Row: Title + Layer Switcher + Center Button */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <MapPin className="h-4 w-4 shrink-0 text-slate-500" />
            <h2 className="text-sm font-semibold text-slate-900">
              Sensor Station Location Map
            </h2>
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${markerColors.pill}`}
            >
              <Radio className="h-3 w-3" />
              AM.RE990 · {theme.shortLabel}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            University of Rizal System — Binangonan Campus (URSB) · F5MQ+62W, Manila E Rd, Binangonan, 1940 Rizal
          </p>
        </div>

        {/* Interactive Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex rounded-xl bg-slate-100 p-0.5"
            role="group"
            aria-label="Map layer mode"
          >
            <button
              type="button"
              onClick={() => setLayerMode('map')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                layerMode === 'map'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <MapIcon className="h-3.5 w-3.5" />
              <span>Map</span>
            </button>
            <button
              type="button"
              onClick={() => setLayerMode('satellite')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                layerMode === 'satellite'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Satellite</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleCenterOnStation}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 active:scale-[0.98]"
          >
            <Crosshair className="h-3.5 w-3.5 text-slate-500" />
            <span>Center on RE990</span>
          </button>
        </div>
      </div>

      {/* Interactive Leaflet Map Container (isolated z-index so sticky top header stays above) */}
      <div className="relative isolate z-0 mt-4 overflow-hidden rounded-xl border border-slate-200/80 bg-slate-100">
        <MapContainer
          center={URSB_COORDS}
          zoom={DEFAULT_ZOOM}
          scrollWheelZoom={false}
          className="h-[280px] w-full md:h-[380px]"
        >
          {layerMode === 'map' ? (
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              maxZoom={19}
            />
          ) : (
            <>
              <TileLayer
                attribution="Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics"
                url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
                maxZoom={19}
              />
              <TileLayer
                attribution=""
                url="https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}"
                maxZoom={19}
                opacity={0.85}
              />
            </>
          )}

          <MapController centerTrigger={centerTrigger} markerRef={markerRef} />

          <Marker ref={markerRef} position={URSB_COORDS} icon={customMarkerIcon}>
            <Popup maxWidth={270} minWidth={230}>
              <div className="space-y-2 font-sans text-slate-800">
                <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2">
                  <div>
                    <div className="font-mono text-xs font-bold text-slate-950">
                      Station AM.RE990
                    </div>
                    <div className="text-[11px] text-slate-500">
                      5th Floor / Roof Level · 100 Hz RS4D
                    </div>
                  </div>
                  <span
                    className={`inline-flex shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${theme.pillClass}`}
                  >
                    {theme.shortLabel}
                  </span>
                </div>

                <div className="text-[11px] leading-snug text-slate-600">
                  <strong className="font-semibold text-slate-800">Location:</strong>{' '}
                  University of Rizal System — Binangonan Campus, Binangonan, Rizal
                </div>

                <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-slate-50 p-2 font-mono text-[10.5px]">
                  <div>
                    <div className="text-[9.5px] text-slate-400">Damping ζ</div>
                    <div className="font-bold text-slate-900">{zetaPct.toFixed(2)}%</div>
                  </div>
                  <div>
                    <div className="text-[9.5px] text-slate-400">Freq f₁</div>
                    <div className="font-bold text-slate-900">{freqHz.toFixed(2)} Hz</div>
                  </div>
                  <div>
                    <div className="text-[9.5px] text-slate-400">Peak</div>
                    <div className="font-bold text-slate-900">{peakAccelG.toFixed(4)} g</div>
                  </div>
                </div>
              </div>
            </Popup>
          </Marker>
        </MapContainer>
      </div>

      {/* Compact Station Coordinate & Spec Footer Strip */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono">
          <span>
            <strong className="font-semibold text-slate-800">Coords:</strong> 14.4829° N, 121.1876° E
          </span>
          <span className="hidden text-slate-300 sm:inline">|</span>
          <span>
            <strong className="font-semibold text-slate-800">Plus Code:</strong> F5MQ+62W
          </span>
          <span className="hidden text-slate-300 md:inline">|</span>
          <span className="hidden md:inline">
            <strong className="font-semibold text-slate-800">Sensor:</strong> RS4D · ENE / ENN / EHZ · 100 Hz
          </span>
        </div>

        <a
          href={`https://www.google.com/maps/search/?api=1&query=${URSB_COORDS[0]},${URSB_COORDS[1]}`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 font-semibold text-slate-700 transition hover:text-slate-950"
        >
          <span>Open in Maps</span>
          <ExternalLink className="h-3 w-3" />
        </a>
      </div>
    </section>
  );
}
