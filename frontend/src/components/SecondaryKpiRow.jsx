import React from 'react';
import { Activity, Clock, RadioTower } from 'lucide-react';
import { getVibrationIntensity } from '../utils/formatters';

export default function SecondaryKpiRow({ telemetry, baseline }) {
  const freqHz = Number(telemetry?.freq_hz ?? 2.35);
  const baseFreq = Number(baseline?.freq_hz ?? 2.35);
  const freqDeltaPct = ((freqHz - baseFreq) / baseFreq) * 100;

  const settlingTimeS = Number(telemetry?.settling_time_s ?? 6.0);
  const peakAccelG = Number(telemetry?.peak_accel_g ?? 0.0015);
  const peakMg = peakAccelG * 1000;
  const intensity = getVibrationIntensity(peakAccelG);

  const freqAlert = Math.abs(freqDeltaPct) > 10;

  return (
    <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
      {/* KPI 1: Fundamental Natural Frequency */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-500">
            Fundamental Frequency (f₁)
          </span>
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-50 text-sky-600">
            <RadioTower className="h-4 w-4" />
          </div>
        </div>
        <div className="mt-2 flex items-baseline gap-2">
          <span className="font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {freqHz.toFixed(2)}
          </span>
          <span className="text-sm font-medium text-slate-500">Hz</span>
          <span
            className={`ml-auto rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold ${
              freqAlert
                ? 'bg-rose-50 text-rose-700'
                : 'bg-emerald-50 text-emerald-700'
            }`}
          >
            {freqDeltaPct >= 0 ? '+' : ''}
            {freqDeltaPct.toFixed(1)}%
          </span>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Calibrated baseline {baseFreq.toFixed(2)} Hz (±10% nominal stiffness window)
        </p>
      </div>

      {/* KPI 2: 95% Settling Time */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-500">
            95% Settling Time (tₛ)
          </span>
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
            <Clock className="h-4 w-4" />
          </div>
        </div>
        <div className="mt-2 flex items-baseline gap-2">
          <span className="font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {settlingTimeS.toFixed(2)}
          </span>
          <span className="text-sm font-medium text-slate-500">sec</span>
          <span className="ml-auto rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600">
            3 / (ζ·ωₙ)
          </span>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Estimated duration for 5th-floor sway amplitude to decay by 95%
        </p>
      </div>

      {/* KPI 3: Peak 5th-Floor Acceleration */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-500">
            Peak 5th-Floor Acceleration
          </span>
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
            <Activity className="h-4 w-4" />
          </div>
        </div>
        <div className="mt-2 flex items-baseline gap-2">
          <span className="font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {peakAccelG.toFixed(4)}
          </span>
          <span className="text-sm font-medium text-slate-500">g</span>
          <span
            className={`ml-auto inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${intensity.badgeClass}`}
          >
            {intensity.label}
          </span>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Equivalent to <span className="font-mono font-medium text-slate-700">{peakMg.toFixed(2)} mg</span> peak horizontal roof motion
        </p>
      </div>
    </section>
  );
}
