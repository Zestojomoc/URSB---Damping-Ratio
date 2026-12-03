import React from 'react';
import { Gauge, Info } from 'lucide-react';

const AXIS_OPTIONS = [
  { id: 'combined', label: 'Combined', subtitle: 'ENE + ENN Avg' },
  { id: 'ENE', label: 'East-West', code: 'ENE', subtitle: 'Longitudinal' },
  { id: 'ENN', label: 'North-South', code: 'ENN', subtitle: 'Transverse' },
];

// Semicircular SVG arc helper (0% to 8% scale)
const MAX_ZETA = 8.0;
const CX = 150;
const CY = 148;
const R = 112;

function polarToCartesian(cx, cy, radius, angleDeg) {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(rad),
    y: cy + radius * Math.sin(rad),
  };
}

function describeArc(cx, cy, radius, startVal, endVal) {
  const startAngle = 180 + (startVal / MAX_ZETA) * 180;
  const endAngle = 180 + (endVal / MAX_ZETA) * 180;
  const start = polarToCartesian(cx, cy, radius, startAngle);
  const end = polarToCartesian(cx, cy, radius, endAngle);
  const largeArc = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${radius} ${radius} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

export default function DampingGaugeCard({
  telemetry,
  selectedAxis,
  onSelectAxis,
}) {
  const zetaMap = {
    combined: telemetry?.zeta_combined ?? 3.36,
    ENE: telemetry?.zeta_ene ?? 3.28,
    ENN: telemetry?.zeta_enn ?? 3.45,
  };
  const freqMap = {
    combined: telemetry?.freq_hz ?? 2.36,
    ENE: telemetry?.freq_ene_hz ?? telemetry?.freq_hz ?? 2.34,
    ENN: telemetry?.freq_enn_hz ?? telemetry?.freq_hz ?? 2.38,
  };

  const zetaVal = Number(zetaMap[selectedAxis] ?? 3.36);
  const freqVal = Number(freqMap[selectedAxis] ?? 2.36);
  const clampedVal = Math.max(0, Math.min(MAX_ZETA, zetaVal));
  const needleAngleDeg = 180 + (clampedVal / MAX_ZETA) * 180;
  const tip = polarToCartesian(CX, CY, R - 18, needleAngleDeg);
  const dot = polarToCartesian(CX, CY, R, needleAngleDeg);

  let valueColor = 'text-emerald-700';
  let dotFill = '#059669';
  let rangeNote = 'Within 2.0%–5.0% target';
  if (zetaVal < 1.5 || zetaVal > 6.5) {
    valueColor = 'text-rose-700';
    dotFill = '#e11d48';
    rangeNote = zetaVal < 1.5 ? 'Critically low damping (<1.5%)' : 'Abnormally high damping (>6.5%)';
  } else if (zetaVal < 2.0 || zetaVal > 5.0) {
    valueColor = 'text-amber-700';
    dotFill = '#d97706';
    rangeNote = zetaVal < 2.0 ? 'Slightly below 2.0% nominal' : 'Slightly above 5.0% nominal';
  }

  return (
    <div className="flex h-full flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
      <div>
        {/* Card Header */}
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Gauge className="h-4 w-4 text-slate-500" />
              <h2 className="text-sm font-semibold text-slate-900">
                Damping Ratio (<span className="font-serif italic">ζ</span>)
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Calibrated 5-story target band: <span className="font-mono font-medium text-emerald-700">2.0% – 5.0%</span>
            </p>
          </div>
          <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-600">
            f₁ {freqVal.toFixed(2)} Hz
          </span>
        </div>

        {/* Axis Switcher Tabs */}
        <div className="mt-4 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
          {AXIS_OPTIONS.map((opt) => {
            const active = selectedAxis === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onSelectAxis(opt.id)}
                className={`rounded-lg px-2 py-1.5 text-center text-xs font-semibold transition ${
                  active
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>{opt.label}</span>
                {opt.code && (
                  <span className="ml-1 hidden font-mono text-[10px] text-slate-400 sm:inline">
                    {opt.code}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Semicircular SVG Gauge */}
        <div className="relative mx-auto mt-3 w-full max-w-[300px]">
          <svg
            viewBox="0 0 300 178"
            className="w-full overflow-visible"
            role="img"
            aria-label={`Damping ratio ${zetaVal.toFixed(2)} percent`}
          >
            {/* Background track */}
            <path
              d={describeArc(CX, CY, R, 0, MAX_ZETA)}
              fill="none"
              stroke="#e2e8f0"
              strokeWidth="18"
              strokeLinecap="round"
            />
            {/* Anomaly Low: 0 - 1.5% */}
            <path
              d={describeArc(CX, CY, R, 0, 1.5)}
              fill="none"
              stroke="#fecdd3"
              strokeWidth="18"
              strokeLinecap="butt"
            />
            {/* Elevated Low: 1.5 - 2.0% */}
            <path
              d={describeArc(CX, CY, R, 1.5, 2.0)}
              fill="none"
              stroke="#fde68a"
              strokeWidth="18"
              strokeLinecap="butt"
            />
            {/* Calibrated Normal Target Arc: 2.0 - 5.0% */}
            <path
              d={describeArc(CX, CY, R, 2.0, 5.0)}
              fill="none"
              stroke="#10b981"
              strokeWidth="18"
              strokeLinecap="butt"
              opacity="0.88"
            />
            {/* Elevated High: 5.0 - 6.5% */}
            <path
              d={describeArc(CX, CY, R, 5.0, 6.5)}
              fill="none"
              stroke="#fde68a"
              strokeWidth="18"
              strokeLinecap="butt"
            />
            {/* Anomaly High: 6.5 - 8.0% */}
            <path
              d={describeArc(CX, CY, R, 6.5, 8.0)}
              fill="none"
              stroke="#fecdd3"
              strokeWidth="18"
              strokeLinecap="butt"
            />

            {/* Tick Labels */}
            {[0, 2, 5, 8].map((tick) => {
              const angle = 180 + (tick / MAX_ZETA) * 180;
              const inner = polarToCartesian(CX, CY, R - 13, angle);
              const outer = polarToCartesian(CX, CY, R + 13, angle);
              const lbl = polarToCartesian(CX, CY, R + 24, angle);
              return (
                <g key={tick}>
                  <line
                    x1={inner.x}
                    y1={inner.y}
                    x2={outer.x}
                    y2={outer.y}
                    stroke="#64748b"
                    strokeWidth={tick === 2 || tick === 5 ? 1.8 : 1.1}
                  />
                  <text
                    x={lbl.x}
                    y={lbl.y + 3}
                    textAnchor="middle"
                    className="fill-slate-500 font-mono text-[10px] font-medium"
                  >
                    {tick}%
                  </text>
                </g>
              );
            })}

            {/* Needle line */}
            <line
              x1={CX}
              y1={CY}
              x2={tip.x}
              y2={tip.y}
              stroke="#0f172a"
              strokeWidth="3"
              strokeLinecap="round"
              className="transition-all duration-500 ease-out"
            />
            <circle cx={CX} cy={CY} r="6" fill="#0f172a" />
            <circle cx={CX} cy={CY} r="2.5" fill="#ffffff" />

            {/* Indicator Dot on Arc */}
            <circle
              cx={dot.x}
              cy={dot.y}
              r="7"
              fill={dotFill}
              stroke="#ffffff"
              strokeWidth="2.5"
              className="transition-all duration-500 ease-out"
            />
          </svg>

          {/* Center Numeric Readout */}
          <div className="-mt-7 text-center">
            <div className={`font-mono text-4xl font-bold tracking-tight tabular-nums ${valueColor}`}>
              {zetaVal.toFixed(2)}
              <span className="ml-0.5 text-xl font-semibold">%</span>
            </div>
            <p className="mt-1 text-xs font-medium text-slate-600">{rangeNote}</p>
          </div>
        </div>
      </div>

      {/* Axis Comparison Footer */}
      <div className="mt-4 space-y-2.5 border-t border-slate-100 pt-3.5">
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-xl bg-slate-50 px-3 py-2">
            <div className="text-[11px] font-medium text-slate-500">East-West (ENE)</div>
            <div className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
              {Number(telemetry?.zeta_ene ?? 3.28).toFixed(2)}%
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 px-3 py-2">
            <div className="text-[11px] font-medium text-slate-500">North-South (ENN)</div>
            <div className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
              {Number(telemetry?.zeta_enn ?? 3.45).toFixed(2)}%
            </div>
          </div>
        </div>

        <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-slate-500">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
          <span>
            Higher <span className="font-serif italic">ζ</span> means roof sway dissipates energy faster. Sudden drops below 1.5% or spikes above 6.5% may indicate stiffness or non-structural changes.
          </span>
        </p>
      </div>
    </div>
  );
}
