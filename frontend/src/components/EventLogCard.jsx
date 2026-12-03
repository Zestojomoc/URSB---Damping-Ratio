import React, { useMemo, useState } from 'react';
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  Calendar,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  FileDown,
  Filter,
  Loader2,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import {
  formatEventType,
  formatTimestamp,
  getStatusTheme,
} from '../utils/formatters';

const STATUS_OPTIONS = [
  { id: 'ALL', label: 'All', activeClass: 'border-slate-900 bg-slate-900 text-white' },
  { id: 'NORMAL', label: 'Normal', activeClass: 'border-emerald-600 bg-emerald-600 text-white' },
  { id: 'ELEVATED', label: 'Elevated', activeClass: 'border-amber-500 bg-amber-500 text-white' },
  { id: 'ANOMALY', label: 'Anomaly', activeClass: 'border-rose-600 bg-rose-600 text-white' },
];

const ROW_LIMIT_OPTIONS = [
  { id: '5', label: '5 rows', desktopMaxH: 'max-h-[320px]', mobileMaxH: 'max-h-[370px]' },
  { id: '10', label: '10 rows', desktopMaxH: 'max-h-[580px]', mobileMaxH: 'max-h-[640px]' },
  { id: 'all', label: 'All', desktopMaxH: 'max-h-[75vh]', mobileMaxH: 'max-h-[75vh]' },
];

function toLocalDateKey(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export default function EventLogCard({ events = [], onNotify }) {
  const [expandedId, setExpandedId] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [eventTypeFilter, setEventTypeFilter] = useState('ALL');
  const [dateFilter, setDateFilter] = useState('');
  const [sortOrder, setSortOrder] = useState('newest'); // 'newest' | 'oldest'
  const [rowWindow, setRowWindow] = useState('5'); // '5' | '10' | 'all'
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [exportError, setExportError] = useState(null);

  const toggleExpand = (id) => {
    setExpandedId((prev) => (prev === id ? null : id));
  };

  // Derive sorted unique event titles from currently loaded events
  const eventTypeOptions = useMemo(() => {
    const labelSet = new Set();
    events.forEach((ev) => {
      labelSet.add(formatEventType(ev.event_type));
    });
    return Array.from(labelSet).sort((a, b) => a.localeCompare(b));
  }, [events]);

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const matched = events.filter((ev) => {
      if (statusFilter !== 'ALL' && (ev.severity || 'NORMAL') !== statusFilter) {
        return false;
      }

      const eventTitle = formatEventType(ev.event_type);
      if (eventTypeFilter !== 'ALL' && eventTitle !== eventTypeFilter) {
        return false;
      }

      if (dateFilter) {
        const localDate = toLocalDateKey(ev.timestamp);
        const utcDate = typeof ev.timestamp === 'string' ? ev.timestamp.slice(0, 10) : '';
        if (localDate !== dateFilter && utcDate !== dateFilter) {
          return false;
        }
      }

      if (q) {
        const theme = getStatusTheme(ev.severity);
        const haystack = [
          ev.plain_description,
          eventTitle,
          ev.event_type,
          theme.label,
          theme.shortLabel,
          ev.severity,
          formatTimestamp(ev.timestamp),
          ev.timestamp,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();

        if (!haystack.includes(q)) {
          return false;
        }
      }

      return true;
    });

    return [...matched].sort((a, b) => {
      const ta = new Date(a.timestamp || 0).getTime();
      const tb = new Date(b.timestamp || 0).getTime();
      if (ta === tb) {
        return sortOrder === 'newest' ? (b.id || 0) - (a.id || 0) : (a.id || 0) - (b.id || 0);
      }
      return sortOrder === 'newest' ? tb - ta : ta - tb;
    });
  }, [events, searchQuery, statusFilter, eventTypeFilter, dateFilter, sortOrder]);

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    statusFilter !== 'ALL' ||
    eventTypeFilter !== 'ALL' ||
    dateFilter !== '';

  const resetFilters = () => {
    setSearchQuery('');
    setStatusFilter('ALL');
    setEventTypeFilter('ALL');
    setDateFilter('');
    setSortOrder('newest');
  };

  const handleDownloadPdf = async () => {
    setIsExportingPdf(true);
    setExportError(null);
    try {
      const res = await fetch('/api/events/export-pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          events: filteredEvents,
          total_events: events.length,
          filters: {
            search: searchQuery.trim(),
            status: statusFilter,
            event_type: eventTypeFilter,
            date: dateFilter,
            sort: sortOrder,
          },
        }),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'RE990_SHM_Event_Report.pdf';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      if (onNotify) {
        onNotify(
          `Downloaded RE990_SHM_Event_Report.pdf (${filteredEvents.length} ${
            filteredEvents.length === 1 ? 'event' : 'events'
          }).`,
          'success'
        );
      }
    } catch (err) {
      setExportError(`Could not generate PDF report (${err.message}).`);
      if (onNotify) {
        onNotify(`PDF export failed: ${err.message}`, 'error');
      }
    } finally {
      setIsExportingPdf(false);
    }
  };

  const activeWindowConfig =
    ROW_LIMIT_OPTIONS.find((opt) => opt.id === rowWindow) || ROW_LIMIT_OPTIONS[0];

  return (
    <section className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm sm:p-5">
      {/* Header Row: Title + Filtered Count + Row-Limit Curtain Selector */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <ClipboardList className="h-4 w-4 shrink-0 text-slate-500" />
            <h2 className="text-sm font-semibold text-slate-900">
              Plain-English Event & Ring-Down Log
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Automatically logged ambient checks, wind gusts, seismic triggers, and simulated tremor tests from{' '}
            <span className="font-mono">re990_shm.sqlite</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          <span className="rounded-full border border-slate-200/80 bg-slate-50 px-2.5 py-1 font-mono text-[11px] font-medium text-slate-600 tabular-nums">
            Showing {filteredEvents.length} of {events.length} {events.length === 1 ? 'event' : 'events'}
          </span>

          <div
            className="inline-flex items-center rounded-xl bg-slate-100 p-0.5"
            role="group"
            aria-label="Visible window height"
          >
            {ROW_LIMIT_OPTIONS.map((opt) => {
              const active = rowWindow === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRowWindow(opt.id)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                    active
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={isExportingPdf || filteredEvents.length === 0}
            title="Download filtered event log as a formatted PDF report"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isExportingPdf ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Generating…</span>
              </>
            ) : (
              <>
                <FileDown className="h-3.5 w-3.5" />
                <span>Download PDF</span>
              </>
            )}
          </button>
        </div>
      </div>

      {exportError && (
        <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          {exportError}
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <div className="mt-4 space-y-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
        {/* Row 1: Search input + Status Filter Pills */}
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          {/* Live Search Input */}
          <div className="relative min-w-0 flex-1 lg:max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search summary, event type, status, or timestamp…"
              aria-label="Search events"
              className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-8 text-xs text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-slate-400 focus:ring-2 focus:ring-slate-200"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Status Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {STATUS_OPTIONS.map((opt) => {
              const active = statusFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStatusFilter(opt.id)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                    active
                      ? opt.activeClass
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Row 2: Event-Type Dropdown + Date Filter + Sort Toggle + Reset */}
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
            {/* Event Type Dropdown */}
            <div className="relative flex items-center">
              <Filter className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
              <select
                aria-label="Filter by event type"
                value={eventTypeFilter}
                onChange={(e) => setEventTypeFilter(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-7 text-xs font-medium text-slate-700 outline-none transition focus:border-slate-400 focus:ring-2 focus:ring-slate-200 sm:w-auto sm:min-w-[185px]"
              >
                <option value="ALL">All event types</option>
                {eventTypeOptions.map((title) => (
                  <option key={title} value={title}>
                    {title}
                  </option>
                ))}
              </select>
            </div>

            {/* Date Filter */}
            <div className="flex items-center gap-1">
              <div className="relative flex flex-1 items-center sm:flex-initial">
                <Calendar className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="date"
                  aria-label="Filter by date"
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-2.5 font-mono text-xs text-slate-700 outline-none transition focus:border-slate-400 focus:ring-2 focus:ring-slate-200 sm:w-auto"
                />
              </div>
              {dateFilter && (
                <button
                  type="button"
                  onClick={() => setDateFilter('')}
                  aria-label="Clear date filter"
                  className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                  title="Clear date filter"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Reset</span>
              </button>
            )}

            {/* Sort Toggle (Newest / Oldest) */}
            <button
              type="button"
              onClick={() => setSortOrder((prev) => (prev === 'newest' ? 'oldest' : 'newest'))}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
              title="Toggle chronological sort order"
            >
              {sortOrder === 'newest' ? (
                <>
                  <ArrowDownWideNarrow className="h-3.5 w-3.5 text-slate-500" />
                  <span>Newest</span>
                </>
              ) : (
                <>
                  <ArrowUpNarrowWide className="h-3.5 w-3.5 text-slate-500" />
                  <span>Oldest</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Empty States or Scrollable Curtain Event Views */}
      {events.length === 0 ? (
        <div className="mt-4 rounded-xl border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500">
          No structural vibration events logged yet.
        </div>
      ) : filteredEvents.length === 0 ? (
        <div className="mt-4 flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/40 px-4 py-8 text-center">
          <p className="text-sm font-medium text-slate-700">
            No events match your current search or filter criteria.
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Try clearing the search query or selecting a broader status, event type, or date.
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="mt-3.5 inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800 active:scale-[0.98]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset Filters</span>
          </button>
        </div>
      ) : (
        <>
          {/* Desktop Scrollable Curtain Table with Sticky Header */}
          <div
            className={`mt-4 hidden overflow-y-auto overflow-x-auto rounded-xl border border-slate-200/80 md:block ${activeWindowConfig.desktopMaxH}`}
          >
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 bg-slate-50/95 backdrop-blur-sm shadow-[inset_0_-1px_0_0_rgb(226,232,240)]">
                <tr className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 pl-3.5 pr-4">Timestamp</th>
                  <th className="px-3 py-2.5">Event / Status</th>
                  <th className="px-3 py-2.5 text-right">Peak Accel</th>
                  <th className="px-3 py-2.5 text-right">Damping (ζ)</th>
                  <th className="px-3 py-2.5 text-right">Settling (tₛ)</th>
                  <th className="py-2.5 pl-4 pr-3.5">Plain-Language Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filteredEvents.map((ev) => {
                  const theme = getStatusTheme(ev.severity);
                  return (
                    <tr key={ev.id} className="transition hover:bg-slate-50/80">
                      <td className="whitespace-nowrap py-3 pl-3.5 pr-4 font-mono text-[11px] text-slate-600">
                        {formatTimestamp(ev.timestamp)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">
                        <div className="flex items-center gap-2">
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${theme.pillClass}`}
                          >
                            {theme.shortLabel}
                          </span>
                          <span className="font-medium text-slate-800">
                            {formatEventType(ev.event_type)}
                          </span>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right font-mono font-medium text-slate-800 tabular-nums">
                        {Number(ev.peak_accel_g).toFixed(4)} g
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right font-mono font-semibold text-slate-900 tabular-nums">
                        {Number(ev.zeta_measured).toFixed(2)}%
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right font-mono text-slate-700 tabular-nums">
                        {Number(ev.settling_time_s).toFixed(2)} s
                      </td>
                      <td className="py-3 pl-4 pr-3.5 text-xs leading-relaxed text-slate-600">
                        {ev.plain_description}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Scrollable Curtain with Sticky Sub-header & Expandable Cards */}
          <div
            className={`mt-4 overflow-y-auto overflow-x-hidden rounded-xl border border-slate-200/80 bg-slate-50/30 md:hidden ${activeWindowConfig.mobileMaxH}`}
          >
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200/80 bg-slate-50/95 px-3 py-2 text-[11px] font-semibold text-slate-500 backdrop-blur-sm">
              <span>Tap an event to inspect details</span>
              <span className="font-mono text-slate-600">
                {sortOrder === 'newest' ? 'Newest first' : 'Oldest first'}
              </span>
            </div>

            <div className="space-y-2 p-2.5">
              {filteredEvents.map((ev) => {
                const theme = getStatusTheme(ev.severity);
                const isOpen = expandedId === ev.id;
                return (
                  <div
                    key={ev.id}
                    className="overflow-hidden rounded-xl border border-slate-200/80 bg-white"
                  >
                    <button
                      type="button"
                      onClick={() => toggleExpand(ev.id)}
                      className="flex w-full items-center justify-between gap-3 p-3 text-left"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${theme.pillClass}`}
                          >
                            {theme.shortLabel}
                          </span>
                          <span className="truncate text-xs font-semibold text-slate-900">
                            {formatEventType(ev.event_type)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] text-slate-500">
                          <span>{formatTimestamp(ev.timestamp)}</span>
                          <span>·</span>
                          <span className="font-semibold text-slate-700">
                            ζ {Number(ev.zeta_measured).toFixed(2)}%
                          </span>
                        </div>
                      </div>
                      {isOpen ? (
                        <ChevronUp className="h-4 w-4 shrink-0 text-slate-400" />
                      ) : (
                        <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                      )}
                    </button>

                    {isOpen && (
                      <div className="border-t border-slate-200/70 bg-slate-50/40 px-3 py-3 text-xs">
                        <p className="leading-relaxed text-slate-700">
                          {ev.plain_description}
                        </p>
                        <div className="mt-2.5 grid grid-cols-3 gap-2 rounded-lg border border-slate-200/70 bg-white p-2 font-mono text-[11px]">
                          <div>
                            <div className="text-[10px] text-slate-400">Peak</div>
                            <div className="font-semibold text-slate-800">
                              {Number(ev.peak_accel_g).toFixed(4)} g
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] text-slate-400">Damping</div>
                            <div className="font-semibold text-slate-800">
                              {Number(ev.zeta_measured).toFixed(2)}%
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] text-slate-400">Settling</div>
                            <div className="font-semibold text-slate-800">
                              {Number(ev.settling_time_s).toFixed(2)} s
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
