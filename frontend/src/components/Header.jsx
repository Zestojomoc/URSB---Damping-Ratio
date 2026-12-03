import React from 'react';
import { Activity, RefreshCw, Radio, WifiOff } from 'lucide-react';
import { formatRelativeTime } from '../utils/formatters';

export default function Header({ syncStatus, isSyncing, onSyncNow, nowTick }) {
  const source = syncStatus?.source || 'baseline_seed';
  const isFdsnLive = source === 'fdsn_live' || source === 'fdsn_delayed';
  const lagSeconds = Math.round(syncStatus?.buffer_lag_s ?? 30);
  const lagLabel =
    lagSeconds >= 120 ? `${Math.round(lagSeconds / 60)}m` : `${lagSeconds}s`;
  const lastUpdated = formatRelativeTime(syncStatus?.last_sync_utc, nowTick);

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        {/* Station Identity */}
        <div className="flex min-w-0 items-center gap-3">
          <img
            src="/urs-logo.png"
            alt="University of Rizal System Seal"
            className="h-9 w-auto shrink-0 object-contain sm:h-11"
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <h1 className="truncate text-sm font-semibold tracking-tight text-slate-900 sm:text-base">
                <span className="font-mono font-bold text-slate-950">AM.RE990</span>
                <span className="mx-1.5 text-slate-300">•</span>
                <span>5th Floor (Roof Level)</span>
              </h1>
            </div>
            <p className="truncate text-xs text-slate-500">
              Raspberry Shake 4D (RS4D) · 100 Hz Structural Health Monitor
            </p>
          </div>
        </div>

        {/* Live Sync Status Pill & Manual Sync */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <div
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
              isFdsnLive
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : source === 'baseline_seed'
                  ? 'border-sky-200 bg-sky-50 text-sky-800'
                  : 'border-amber-200 bg-amber-50 text-amber-800'
            }`}
            title={syncStatus?.last_error || 'Raspberry Shake FDSN Web Service telemetry status'}
          >
            {isFdsnLive ? (
              <span className="relative flex h-2 w-2 shrink-0">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
              </span>
            ) : source === 'baseline_seed' ? (
              <Radio className="h-3.5 w-3.5 animate-pulse text-sky-600" />
            ) : (
              <WifiOff className="h-3.5 w-3.5 text-amber-600" />
            )}

            <span className="whitespace-nowrap font-semibold">
              {isFdsnLive
                ? 'Online • FDSN Synced'
                : source === 'baseline_seed'
                  ? 'Connecting • FDSN'
                  : 'Calibration Fallback • FDSN'}
            </span>

            <span className="hidden text-slate-300 sm:inline">|</span>
            <span className="hidden items-center gap-1 font-mono text-[11px] opacity-80 sm:inline-flex">
              <Activity className="h-3 w-3" />
              {lastUpdated} · lag {lagLabel}
            </span>
          </div>

          <button
            type="button"
            onClick={onSyncNow}
            disabled={isSyncing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin text-emerald-600' : 'text-slate-500'}`} />
            <span>{isSyncing ? 'Syncing…' : 'Sync Now'}</span>
          </button>
        </div>
      </div>

      {/* Mobile compact meta row */}
      <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-4 py-1 text-[11px] text-slate-500 sm:hidden">
        <span className="font-mono">Updated: {lastUpdated}</span>
        <span className="font-mono">FDSN buffer lag: {lagLabel}</span>
      </div>
    </header>
  );
}
