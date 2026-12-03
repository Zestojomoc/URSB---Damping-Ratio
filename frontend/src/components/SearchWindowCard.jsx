import React, { useState } from 'react';
import { AlertCircle, Calendar, Clock, Loader2, Search, SlidersHorizontal } from 'lucide-react';

const DURATION_PRESETS = [
  { label: '10 min', minutes: 10 },
  { label: '30 min', minutes: 30 },
  { label: '1 hr', minutes: 60 },
  { label: '6 hr', minutes: 360 },
  { label: '24 hr', minutes: 1440 },
];

function pad2(n) {
  return String(n).padStart(2, '0');
}

function getDefaultDateTime(tzMode = 'utc', hoursAgo = 2) {
  const target = new Date(Date.now() - hoursAgo * 3600 * 1000);
  if (tzMode === 'utc') {
    return {
      date: `${target.getUTCFullYear()}-${pad2(target.getUTCMonth() + 1)}-${pad2(target.getUTCDate())}`,
      time: `${pad2(target.getUTCHours())}:${pad2(target.getUTCMinutes())}`,
    };
  }
  return {
    date: `${target.getFullYear()}-${pad2(target.getMonth() + 1)}-${pad2(target.getDate())}`,
    time: `${pad2(target.getHours())}:${pad2(target.getMinutes())}`,
  };
}

export default function SearchWindowCard({
  onSearch,
  isSearching,
  searchError,
  searchErrorCode,
  onDismissError,
  isViewingSearch,
}) {
  const [tzMode, setTzMode] = useState('utc'); // 'utc' | 'local'
  const initial = getDefaultDateTime('utc', 2);
  const [dateStr, setDateStr] = useState(initial.date);
  const [timeStr, setTimeStr] = useState(initial.time);
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [customMinutes, setCustomMinutes] = useState('30');
  const [localValidationError, setLocalValidationError] = useState(null);

  const handleTzChange = (nextTz) => {
    if (nextTz === tzMode) return;
    // Convert current input timestamp cleanly between UTC and Local
    if (dateStr && timeStr) {
      const currentIso =
        tzMode === 'utc'
          ? `${dateStr}T${timeStr}:00Z`
          : new Date(`${dateStr}T${timeStr}:00`).toISOString();
      const dt = new Date(currentIso);
      if (!Number.isNaN(dt.getTime())) {
        if (nextTz === 'utc') {
          setDateStr(
            `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`
          );
          setTimeStr(`${pad2(dt.getUTCHours())}:${pad2(dt.getUTCMinutes())}`);
        } else {
          setDateStr(
            `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`
          );
          setTimeStr(`${pad2(dt.getHours())}:${pad2(dt.getMinutes())}`);
        }
      }
    }
    setTzMode(nextTz);
  };

  const handlePresetClick = (mins) => {
    setDurationMinutes(mins);
    setCustomMinutes(String(mins));
    setLocalValidationError(null);
  };

  const handleCustomChange = (val) => {
    setCustomMinutes(val);
    const parsed = parseInt(val, 10);
    if (!Number.isNaN(parsed)) {
      setDurationMinutes(parsed);
    }
    setLocalValidationError(null);
  };

  const handleQuickHoursAgo = (hrs) => {
    const dt = getDefaultDateTime(tzMode, hrs);
    setDateStr(dt.date);
    setTimeStr(dt.time);
    setLocalValidationError(null);
    if (onDismissError) onDismissError();
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    setLocalValidationError(null);

    if (!dateStr || !timeStr) {
      setLocalValidationError('Please select both a start date and time.');
      return;
    }

    const mins = parseInt(customMinutes, 10);
    if (Number.isNaN(mins) || mins < 1 || mins > 1440) {
      setLocalValidationError('Duration must be between 1 and 1440 minutes (24 hours).');
      return;
    }

    let startUtcIso;
    if (tzMode === 'utc') {
      startUtcIso = `${dateStr}T${timeStr}:00Z`;
    } else {
      const localDt = new Date(`${dateStr}T${timeStr}:00`);
      if (Number.isNaN(localDt.getTime())) {
        setLocalValidationError('Invalid date or time selected.');
        return;
      }
      startUtcIso = localDt.toISOString();
    }

    onSearch({ startUtc: startUtcIso, durationMinutes: mins });
  };

  const activeError = localValidationError || searchError;
  const isBufferWarning = !localValidationError && (searchErrorCode === 'buffer_delay' || searchErrorCode === 'no_data');

  return (
    <section
      className={`rounded-2xl border bg-white p-4 shadow-sm transition-colors sm:p-5 ${
        isViewingSearch ? 'border-indigo-200 ring-1 ring-indigo-100' : 'border-slate-200/90'
      }`}
    >
      {/* Top Row: Title + Timezone Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
            <Search className="h-3.5 w-3.5" />
          </div>
          <div>
            <h2 className="text-xs font-semibold text-slate-900 sm:text-sm">
              Historical Time-Window Search · <span className="font-mono">AM.RE990</span>
            </h2>
            <p className="text-[11px] text-slate-500">
              Query any 1 min – 24 hr FDSN archive window for damping (<span className="font-serif italic">ζ</span>), frequency, and ring-down analysis
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleQuickHoursAgo(2)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
          >
            2h ago
          </button>
          <button
            type="button"
            onClick={() => handleQuickHoursAgo(6)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
          >
            6h ago
          </button>
          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => handleTzChange('utc')}
              className={`rounded-md px-2 py-0.5 transition ${
                tzMode === 'utc' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              UTC
            </button>
            <button
              type="button"
              onClick={() => handleTzChange('local')}
              className={`rounded-md px-2 py-0.5 transition ${
                tzMode === 'local' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Local
            </button>
          </div>
        </div>
      </div>

      {/* Responsive Form Grid */}
      <form
        onSubmit={handleSubmit}
        className="mt-3.5 grid grid-cols-1 gap-3 md:grid-cols-12 md:items-end"
      >
        {/* Date Picker */}
        <div className="md:col-span-3 lg:col-span-2">
          <label
            htmlFor="shm-search-date"
            className="mb-1 flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500"
          >
            <Calendar className="h-3 w-3" />
            <span>Date ({tzMode.toUpperCase()})</span>
          </label>
          <input
            id="shm-search-date"
            type="date"
            value={dateStr}
            onChange={(e) => {
              setDateStr(e.target.value);
              setLocalValidationError(null);
            }}
            className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 font-mono text-xs text-slate-900 outline-none transition focus:border-slate-400 focus:bg-white focus:ring-2 focus:ring-slate-200"
          />
        </div>

        {/* Start Time Picker */}
        <div className="md:col-span-3 lg:col-span-2">
          <label
            htmlFor="shm-search-time"
            className="mb-1 flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500"
          >
            <Clock className="h-3 w-3" />
            <span>Start Time ({tzMode.toUpperCase()})</span>
          </label>
          <input
            id="shm-search-time"
            type="time"
            value={timeStr}
            onChange={(e) => {
              setTimeStr(e.target.value);
              setLocalValidationError(null);
            }}
            className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 font-mono text-xs text-slate-900 outline-none transition focus:border-slate-400 focus:bg-white focus:ring-2 focus:ring-slate-200"
          />
        </div>

        {/* Duration Presets + Custom Minutes */}
        <div className="md:col-span-6 lg:col-span-6">
          <label className="mb-1 flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <SlidersHorizontal className="h-3 w-3" />
            <span>Duration</span>
          </label>
          <div className="flex flex-wrap items-center gap-1.5">
            {DURATION_PRESETS.map((preset) => {
              const active = durationMinutes === preset.minutes && customMinutes === String(preset.minutes);
              return (
                <button
                  key={preset.minutes}
                  type="button"
                  onClick={() => handlePresetClick(preset.minutes)}
                  className={`rounded-lg border px-2.5 py-2 text-xs font-semibold transition ${
                    active
                      ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}

            <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5">
              <span className="text-[11px] font-medium text-slate-500">Custom:</span>
              <input
                aria-label="Custom duration in minutes"
                type="number"
                min={1}
                max={1440}
                value={customMinutes}
                onChange={(e) => handleCustomChange(e.target.value)}
                className="w-16 rounded border border-slate-200 bg-white px-2 py-0.5 text-right font-mono text-xs font-semibold text-slate-900 outline-none focus:border-slate-400"
              />
              <span className="text-[11px] text-slate-500">min</span>
            </div>
          </div>
        </div>

        {/* Submit Button */}
        <div className="md:col-span-12 lg:col-span-2">
          <button
            type="submit"
            disabled={isSearching}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSearching ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Fetching…</span>
              </>
            ) : (
              <>
                <Search className="h-3.5 w-3.5" />
                <span>Search Window</span>
              </>
            )}
          </button>
        </div>
      </form>

      {/* Clear Error / Buffer Delay Notice */}
      {activeError && (
        <div
          className={`mt-3 flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs ${
            isBufferWarning
              ? 'border-amber-200 bg-amber-50 text-amber-900'
              : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="min-w-0 flex-1 leading-relaxed">{activeError}</div>
        </div>
      )}
    </section>
  );
}
