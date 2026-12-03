import React from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Database,
  History,
  ShieldAlert,
} from 'lucide-react';
import { formatUtcRange, getStatusTheme } from '../utils/formatters';

export default function SearchResultBanner({ searchResult, onReturnToLatest }) {
  if (!searchResult) return null;

  const { search_meta: meta, telemetry } = searchResult;
  const status = telemetry?.status || 'NORMAL';
  const theme = getStatusTheme(status);

  const StatusIcon =
    status === 'ANOMALY'
      ? ShieldAlert
      : status === 'ELEVATED'
        ? AlertTriangle
        : CheckCircle2;

  const durationLabel =
    meta?.duration_minutes >= 60 && meta?.duration_minutes % 60 === 0
      ? `${meta.duration_minutes / 60} hr`
      : `${meta?.duration_minutes ?? 0} min`;

  return (
    <section className="relative overflow-hidden rounded-2xl border border-indigo-200 bg-indigo-50/75 p-4 shadow-sm sm:p-5">
      <div className="absolute inset-y-0 left-0 w-1.5 bg-indigo-600" />

      <div className="flex flex-col justify-between gap-4 pl-2 lg:flex-row lg:items-center">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-600 px-2.5 py-0.5 text-[11px] font-semibold text-white">
              <History className="h-3 w-3" />
              Historical Window Search
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${theme.pillClass}`}
            >
              <StatusIcon className="h-3.5 w-3.5" />
              {theme.label}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-white/85 px-2.5 py-0.5 font-mono text-[11px] font-medium text-indigo-900">
              {durationLabel} · {formatUtcRange(meta?.start_utc, meta?.end_utc)}
            </span>
          </div>

          <p className="text-sm font-medium leading-relaxed text-slate-900 sm:text-base">
            {telemetry?.status_reason}
          </p>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
            <span>
              Damping <span className="font-serif italic">ζ</span>:{' '}
              <strong className="font-mono text-slate-950">
                {Number(telemetry?.zeta_combined ?? 0).toFixed(2)}%
              </strong>{' '}
              <span className="font-mono text-[11px] text-slate-500">
                (ENE {Number(telemetry?.zeta_ene ?? 0).toFixed(2)}% · ENN{' '}
                {Number(telemetry?.zeta_enn ?? 0).toFixed(2)}%)
              </span>
            </span>
            <span>
              f₁:{' '}
              <strong className="font-mono text-slate-950">
                {Number(telemetry?.freq_hz ?? 0).toFixed(2)} Hz
              </strong>
            </span>
            <span>
              Peak:{' '}
              <strong className="font-mono text-slate-950">
                {Number(telemetry?.peak_accel_g ?? 0).toFixed(4)} g
              </strong>
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] text-indigo-700">
              <Database className="h-3 w-3" />
              Saved to SQLite ({Number(meta?.raw_sample_count ?? 0).toLocaleString()} samples →{' '}
              {Number(meta?.downsampled_points ?? 0).toLocaleString()} pts)
            </span>
          </div>
        </div>

        <div className="shrink-0">
          <button
            type="button"
            onClick={onReturnToLatest}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-indigo-300 bg-white px-4 py-2.5 text-xs font-semibold text-indigo-900 shadow-sm transition hover:bg-indigo-50 active:scale-[0.98] sm:w-auto"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Return to Latest Dashboard</span>
          </button>
        </div>
      </div>
    </section>
  );
}
