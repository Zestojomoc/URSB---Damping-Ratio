import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  Waves,
  Zap,
} from 'lucide-react';
import { getStatusTheme } from '../utils/formatters';

export default function HeroBanner({
  telemetry,
  isSimulating,
  onSimulateTremor,
}) {
  const status = telemetry?.status || 'NORMAL';
  const theme = getStatusTheme(status);

  const StatusIcon =
    status === 'ANOMALY'
      ? ShieldAlert
      : status === 'ELEVATED'
        ? AlertTriangle
        : CheckCircle2;

  const modeLabel =
    telemetry?.mode === 'triggered'
      ? 'Triggered Event Mode · Logarithmic Decrement'
      : 'Ambient Mode · Random Decrement (RDT)';

  return (
    <section
      className={`relative overflow-hidden rounded-2xl border p-4 shadow-sm transition-colors sm:p-5 ${theme.bannerBg}`}
    >
      <div className={`absolute inset-y-0 left-0 w-1.5 ${theme.accentBar}`} />

      <div className="flex flex-col justify-between gap-4 pl-2 lg:flex-row lg:items-center">
        <div className="flex items-start gap-3.5">
          <div className={`mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${theme.iconBg}`}>
            <StatusIcon className="h-6 w-6" />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Building Structural Status
              </span>
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${theme.pillClass}`}
              >
                {theme.label}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-slate-200/80 bg-white/80 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                <Waves className="h-3 w-3 text-slate-400" />
                {modeLabel}
              </span>
            </div>

            <p className={`text-sm font-medium leading-relaxed sm:text-base ${theme.titleText}`}>
              {telemetry?.status_reason ||
                'Building oscillation damping is well within the 2.0%–5.0% calibrated structural baseline.'}
            </p>
          </div>
        </div>

        {/* Action controls for testing ring-down workflow */}
        <div className="flex shrink-0 flex-wrap items-center gap-2 lg:flex-nowrap">
          <button
            type="button"
            disabled={isSimulating}
            onClick={() => onSimulateTremor('elevated')}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 sm:flex-none"
          >
            <Zap className={`h-3.5 w-3.5 text-amber-400 ${isSimulating ? 'animate-pulse' : ''}`} />
            <span>{isSimulating ? 'Simulating…' : 'Simulate Tremor Event'}</span>
          </button>

          <button
            type="button"
            disabled={isSimulating}
            onClick={() => onSimulateTremor('anomaly')}
            title="Simulate a high-drift stiffness softening anomaly (>10% f1 drop & <1.5% damping)"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-white/90 px-3 py-2.5 text-xs font-semibold text-rose-700 shadow-sm transition hover:bg-rose-50 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            <span>Test Anomaly</span>
          </button>
        </div>
      </div>
    </section>
  );
}
