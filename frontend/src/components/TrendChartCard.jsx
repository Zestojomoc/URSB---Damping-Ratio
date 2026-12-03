import React, { useMemo, useState } from 'react';
import { LineChart } from 'lucide-react';
import { formatShortTime, formatTimestamp } from '../utils/formatters';

export default function TrendChartCard({
  history = [],
  range,
  onRangeChange,
  isLoadingRange,
}) {
  const [hoverIdx, setHoverIdx] = useState(null);
  const [showAxes, setShowAxes] = useState(false);

  const width = 920;
  const height = 250;
  const pad = { top: 20, right: 20, bottom: 34, left: 46 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const { maxY, points, bandTopY, bandBottomY, xLabels } = useMemo(() => {
    const vals = history.flatMap((d) => [
      d.zeta_combined,
      ...(showAxes ? [d.zeta_ene, d.zeta_enn] : []),
    ]);
    const peak = Math.max(7.0, ...vals.map((v) => Number(v || 0)));
    const yCeiling = Math.ceil(peak);
    const mapY = (v) => pad.top + plotH - (Math.max(0, Math.min(yCeiling, v)) / yCeiling) * plotH;
    const n = Math.max(1, history.length);
    const mapX = (i) => pad.left + (n === 1 ? plotW / 2 : (i / (n - 1)) * plotW);

    const pts = history.map((d, i) => ({
      ...d,
      x: mapX(i),
      yComb: mapY(d.zeta_combined),
      yEne: mapY(d.zeta_ene),
      yEnn: mapY(d.zeta_enn),
    }));

    const labelCount = 6;
    const labels = [];
    if (pts.length > 0) {
      for (let i = 0; i < labelCount; i++) {
        const idx = Math.min(pts.length - 1, Math.round((i / (labelCount - 1)) * (pts.length - 1)));
        labels.push({
          x: pts[idx].x,
          text: formatShortTime(pts[idx].timestamp, range),
        });
      }
    }

    return {
      maxY: yCeiling,
      points: pts,
      bandTopY: mapY(5.0),
      bandBottomY: mapY(2.0),
      xLabels: labels,
    };
  }, [history, showAxes, range, plotW, plotH, pad.left, pad.top]);

  const makePath = (key) =>
    points.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p[key].toFixed(1)}`).join(' ');

  const hovered = hoverIdx !== null && points[hoverIdx] ? points[hoverIdx] : null;

  const handlePointerMove = (e) => {
    if (!points.length) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    let closest = 0;
    let bestDist = Infinity;
    for (let i = 0; i < points.length; i++) {
      const dist = Math.abs(points[i].x - relX);
      if (dist < bestDist) {
        bestDist = dist;
        closest = i;
      }
    }
    setHoverIdx(closest);
  };

  return (
    <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <LineChart className="h-4 w-4 text-slate-500" />
            <h2 className="text-sm font-semibold text-slate-900">
              Historical Damping Ratio Trend (<span className="font-serif italic">ζ</span>%)
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Shaded emerald region marks the calibrated <span className="font-mono font-medium text-emerald-700">2.0% – 5.0%</span> structural baseline band
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-600 select-none">
            <input
              type="checkbox"
              checked={showAxes}
              onChange={(e) => setShowAxes(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 text-slate-900 focus:ring-slate-400"
            />
            <span>Overlay ENE / ENN</span>
          </label>

          <div className="inline-flex rounded-xl bg-slate-100 p-1">
            {['24h', '7d'].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => onRangeChange(r)}
                className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                  range === r
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {r === '24h' ? 'Last 24h' : 'Last 7d'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Interactive SVG Trend Chart */}
      <div className="relative mt-4 w-full">
        {isLoadingRange && (
          <div className="absolute right-3 top-2 z-10 rounded-md bg-white/90 px-2 py-0.5 text-[11px] font-medium text-slate-500 shadow-sm">
            Loading {range}…
          </div>
        )}

        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-56 w-full select-none sm:h-64"
          onMouseMove={handlePointerMove}
          onMouseLeave={() => setHoverIdx(null)}
        >
          {/* Horizontal gridlines */}
          {Array.from({ length: maxY + 1 }, (_, v) => v)
            .filter((v) => v % 2 === 0 || v === 5 || v === maxY)
            .map((v) => {
              const y = pad.top + plotH - (v / maxY) * plotH;
              return (
                <g key={v}>
                  <line
                    x1={pad.left}
                    y1={y}
                    x2={pad.left + plotW}
                    y2={y}
                    stroke="#f1f5f9"
                    strokeWidth="1"
                  />
                  <text
                    x={pad.left - 8}
                    y={y + 3}
                    textAnchor="end"
                    className="fill-slate-400 font-mono text-[10px]"
                  >
                    {v}%
                  </text>
                </g>
              );
            })}

          {/* Normal Baseline Band (2.0% - 5.0%) */}
          <rect
            x={pad.left}
            y={bandTopY}
            width={plotW}
            height={Math.max(1, bandBottomY - bandTopY)}
            fill="#10b981"
            opacity="0.11"
          />
          <line
            x1={pad.left}
            y1={bandTopY}
            x2={pad.left + plotW}
            y2={bandTopY}
            stroke="#10b981"
            strokeWidth="1"
            strokeDasharray="4 4"
            opacity="0.6"
          />
          <line
            x1={pad.left}
            y1={bandBottomY}
            x2={pad.left + plotW}
            y2={bandBottomY}
            stroke="#10b981"
            strokeWidth="1"
            strokeDasharray="4 4"
            opacity="0.6"
          />

          {/* Optional ENE & ENN overlay traces */}
          {showAxes && points.length > 1 && (
            <>
              <path
                d={makePath('yEne')}
                fill="none"
                stroke="#0284c7"
                strokeWidth="1.35"
                opacity="0.55"
              />
              <path
                d={makePath('yEnn')}
                fill="none"
                stroke="#7c3aed"
                strokeWidth="1.35"
                opacity="0.55"
              />
            </>
          )}

          {/* Primary Combined Damping Line */}
          {points.length > 1 && (
            <path
              d={makePath('yComb')}
              fill="none"
              stroke="#0f172a"
              strokeWidth="2.2"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}

          {/* Highlight Elevated / Anomaly points */}
          {points.map((p, idx) => {
            if (p.status === 'NORMAL' && idx !== points.length - 1) return null;
            const fill =
              p.status === 'ANOMALY'
                ? '#e11d48'
                : p.status === 'ELEVATED'
                  ? '#d97706'
                  : '#059669';
            return (
              <circle
                key={p.id || idx}
                cx={p.x}
                cy={p.yComb}
                r={p.status === 'NORMAL' ? 3.5 : 4.5}
                fill={fill}
                stroke="#ffffff"
                strokeWidth="1.5"
              />
            );
          })}

          {/* Hover Crosshair */}
          {hovered && (
            <g>
              <line
                x1={hovered.x}
                y1={pad.top}
                x2={hovered.x}
                y2={pad.top + plotH}
                stroke="#94a3b8"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
              <circle
                cx={hovered.x}
                cy={hovered.yComb}
                r="5.5"
                fill="#0f172a"
                stroke="#ffffff"
                strokeWidth="2"
              />
            </g>
          )}

          {/* X-axis Labels */}
          {xLabels.map((lbl, idx) => (
            <text
              key={idx}
              x={lbl.x}
              y={height - 10}
              textAnchor="middle"
              className="fill-slate-400 font-mono text-[10px]"
            >
              {lbl.text}
            </text>
          ))}

          {/* Plot Border */}
          <rect
            x={pad.left}
            y={pad.top}
            width={plotW}
            height={plotH}
            fill="none"
            stroke="#e2e8f0"
            strokeWidth="1"
          />
        </svg>

        {/* Floating Tooltip Bar */}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
          {hovered ? (
            <>
              <span className="font-mono font-medium text-slate-800">
                {formatTimestamp(hovered.timestamp)}
              </span>
              <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
                <span>
                  Combined: <strong className="text-slate-950">{Number(hovered.zeta_combined).toFixed(2)}%</strong>
                </span>
                <span className="text-sky-700">ENE: {Number(hovered.zeta_ene).toFixed(2)}%</span>
                <span className="text-violet-700">ENN: {Number(hovered.zeta_enn).toFixed(2)}%</span>
                <span>f₁: {Number(hovered.freq_hz).toFixed(2)} Hz</span>
                <span>Peak: {Number(hovered.peak_accel_g).toFixed(4)} g</span>
              </div>
            </>
          ) : (
            <>
              <span className="text-slate-500">
                Hover or tap along the trend line to inspect exact modal measurements ({history.length} readings).
              </span>
              <div className="flex items-center gap-3 text-[11px]">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500/25 border border-emerald-400" />
                  Normal (2–5%)
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-amber-500" />
                  Elevated
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-rose-600" />
                  Anomaly
                </span>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
