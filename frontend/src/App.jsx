import React, { useCallback, useEffect, useRef, useState } from 'react';
import Header from './components/Header';
import SearchWindowCard from './components/SearchWindowCard';
import SearchResultBanner from './components/SearchResultBanner';
import HeroBanner from './components/HeroBanner';
import DampingGaugeCard from './components/DampingGaugeCard';
import WaveformVisualizerCard from './components/WaveformVisualizerCard';
import StructuralSwayModelCard from './components/StructuralSwayModelCard';
import SecondaryKpiRow from './components/SecondaryKpiRow';
import TrendChartCard from './components/TrendChartCard';
import EventLogCard from './components/EventLogCard';
import StationLocationMapCard from './components/StationLocationMapCard';

export default function App() {
  const [dashboard, setDashboard] = useState(null);
  const [historyRange, setHistoryRange] = useState('24h');
  const [selectedAxis, setSelectedAxis] = useState('combined');
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingRange, setIsLoadingRange] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isSimulating, setIsSimulating] = useState(false);
  const [searchResult, setSearchResult] = useState(null);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState(null);
  const [searchErrorCode, setSearchErrorCode] = useState(null);
  const [toast, setToast] = useState(null);
  const [nowTick, setNowTick] = useState(Date.now());
  const wsRef = useRef(null);

  const showToast = useCallback((message, tone = 'info') => {
    setToast({ message, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(id);
  }, [toast]);

  // Keep relative timestamps fresh every 5 seconds
  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 5000);
    return () => clearInterval(id);
  }, []);

  const fetchDashboard = useCallback(async (range = '24h') => {
    try {
      const res = await fetch(`/api/dashboard?range=${range}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setDashboard(data);
    } catch (err) {
      console.error('Failed to fetch dashboard:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Initial load + fallback polling every 60s
  useEffect(() => {
    fetchDashboard(historyRange);
    const poll = setInterval(() => fetchDashboard(historyRange), 60000);
    return () => clearInterval(poll);
  }, [fetchDashboard, historyRange]);

  // Live WebSocket subscription
  useEffect(() => {
    let reconnectTimer = null;
    let unmounted = false;

    const connect = () => {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${proto}//${window.location.host}/ws/live`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'telemetry_update' || msg.type === 'simulated_event' || msg.type === 'connected') {
            setDashboard((prev) => {
              if (!prev) return prev;
              const nextHistory =
                msg.telemetry && msg.type !== 'connected'
                  ? [...prev.history, msg.telemetry].slice(-300)
                  : prev.history;
              const nextEvents =
                msg.event
                  ? [msg.event, ...prev.events.filter((e) => e.id !== msg.event.id)].slice(0, 50)
                  : prev.events;
              return {
                ...prev,
                sync_status: msg.sync_status || prev.sync_status,
                telemetry: msg.telemetry || prev.telemetry,
                waveforms: msg.waveforms || prev.waveforms,
                history: nextHistory,
                events: nextEvents,
              };
            });
          }
        } catch (err) {
          console.error('WS parse error:', err);
        }
      };

      ws.onclose = () => {
        if (!unmounted) {
          reconnectTimer = setTimeout(connect, 4000);
        }
      };
    };

    connect();
    return () => {
      unmounted = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (wsRef.current) wsRef.current.close();
    };
  }, []);

  const handleRangeChange = async (newRange) => {
    setHistoryRange(newRange);
    setIsLoadingRange(true);
    try {
      const res = await fetch(`/api/telemetry/history?range=${newRange}`);
      if (res.ok) {
        const data = await res.json();
        setDashboard((prev) => (prev ? { ...prev, history: data.history } : prev));
      }
    } finally {
      setIsLoadingRange(false);
    }
  };

  const handleSyncNow = async () => {
    setIsSyncing(true);
    try {
      const res = await fetch('/api/sync', { method: 'POST' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setSearchResult(null);
      setDashboard((prev) =>
        prev
          ? {
              ...prev,
              sync_status: data.sync_status || prev.sync_status,
              telemetry: data.telemetry || prev.telemetry,
              waveforms: data.waveforms || prev.waveforms,
              history: data.telemetry ? [...prev.history, data.telemetry].slice(-300) : prev.history,
              events: data.event
                ? [data.event, ...prev.events.filter((e) => e.id !== data.event.id)].slice(0, 50)
                : prev.events,
            }
          : prev
      );
      const src = data.sync_status?.source;
      showToast(
        src === 'fdsn_live' || src === 'fdsn_delayed'
          ? 'Synced fresh AM.RE990 waveforms from Raspberry Shake FDSN.'
          : 'AM.RE990 FDSN momentarily unavailable — processed calibrated ambient fallback.',
        src === 'fdsn_live' || src === 'fdsn_delayed' ? 'success' : 'warn'
      );
    } catch (err) {
      showToast(`Sync failed: ${err.message}`, 'error');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSimulateTremor = async (severity = 'elevated') => {
    setIsSimulating(true);
    try {
      const res = await fetch('/api/simulate-event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ severity }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setSearchResult(null);
      setDashboard((prev) =>
        prev
          ? {
              ...prev,
              telemetry: data.telemetry || prev.telemetry,
              waveforms: data.waveforms || prev.waveforms,
              history: data.telemetry ? [...prev.history, data.telemetry].slice(-300) : prev.history,
              events: data.event
                ? [data.event, ...prev.events.filter((e) => e.id !== data.event.id)].slice(0, 50)
                : prev.events,
            }
          : prev
      );
      showToast(
        severity === 'anomaly'
          ? 'Simulated structural anomaly processed via Logarithmic Decrement.'
          : 'Simulated 5th-floor tremor ring-down logged to re990_shm.sqlite.',
        severity === 'anomaly' ? 'error' : 'warn'
      );
    } catch (err) {
      showToast(`Simulation failed: ${err.message}`, 'error');
    } finally {
      setIsSimulating(false);
    }
  };

  const handleSearchWindow = async ({ startUtc, durationMinutes }) => {
    setIsSearching(true);
    setSearchError(null);
    setSearchErrorCode(null);
    try {
      const params = new URLSearchParams({
        start_utc: startUtc,
        duration_minutes: String(durationMinutes),
      });
      const res = await fetch(`/api/search?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) {
        const msg =
          typeof data?.detail === 'string'
            ? data.detail
            : Array.isArray(data?.detail)
              ? data.detail.map((d) => d.msg).join('; ')
              : `Search failed (HTTP ${res.status})`;
        setSearchError(msg);
        setSearchErrorCode(data?.error_code || 'error');
        return;
      }

      setSearchResult(data);
      if (data.event) {
        setDashboard((prev) =>
          prev
            ? {
                ...prev,
                events: [data.event, ...prev.events.filter((e) => e.id !== data.event.id)].slice(0, 50),
              }
            : prev
        );
      }
      showToast(
        `Analyzed ${durationMinutes}-min AM.RE990 window (ζ = ${Number(data.telemetry?.zeta_combined ?? 0).toFixed(2)}%) and saved to SQLite.`,
        'success'
      );
    } catch (err) {
      setSearchError(`Unable to reach search API: ${err.message}`);
      setSearchErrorCode('network');
    } finally {
      setIsSearching(false);
    }
  };

  const handleReturnToLatest = () => {
    setSearchResult(null);
    setSearchError(null);
    setSearchErrorCode(null);
    showToast('Returned to latest live AM.RE990 dashboard.', 'info');
  };

  const activeTelemetry = searchResult ? searchResult.telemetry : dashboard?.telemetry;
  const activeWaveforms = searchResult ? searchResult.waveforms : dashboard?.waveforms;
  const activeBaseline = searchResult ? searchResult.baseline : dashboard?.baseline;

  return (
    <div className="min-h-screen bg-slate-50 lab-grid-bg text-slate-900">
      <Header
        syncStatus={dashboard?.sync_status}
        isSyncing={isSyncing || Boolean(dashboard?.sync_status?.is_syncing)}
        onSyncNow={handleSyncNow}
        nowTick={nowTick}
      />

      {/* Floating Toast Notification */}
      {toast && (
        <div className="fixed bottom-4 right-4 z-50 max-w-sm rounded-xl border border-slate-200 bg-slate-900 px-4 py-3 text-xs font-medium text-white shadow-lg">
          {toast.message}
        </div>
      )}

      <main className="mx-auto max-w-7xl space-y-5 px-4 py-5 sm:px-6 lg:px-8">
        {isLoading && !dashboard ? (
          <div className="flex h-64 items-center justify-center rounded-2xl border border-slate-200 bg-white text-sm text-slate-500">
            Initializing AM.RE990 structural telemetry…
          </div>
        ) : (
          <>
            {/* 0. Custom Historical Time-Window Search Control */}
            <SearchWindowCard
              onSearch={handleSearchWindow}
              isSearching={isSearching}
              searchError={searchError}
              searchErrorCode={searchErrorCode}
              onDismissError={() => {
                setSearchError(null);
                setSearchErrorCode(null);
              }}
              isViewingSearch={Boolean(searchResult)}
            />

            {/* 1. Historical Search Results Banner OR Plain-Language Live Hero Health Banner */}
            {searchResult ? (
              <SearchResultBanner
                searchResult={searchResult}
                onReturnToLatest={handleReturnToLatest}
              />
            ) : (
              <HeroBanner
                telemetry={dashboard?.telemetry}
                isSimulating={isSimulating}
                onSimulateTremor={handleSimulateTremor}
              />
            )}

            {/* 2. Primary Damping Gauge + Interactive Waveform / Free-Decay Canvas */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="lg:col-span-4">
                <DampingGaugeCard
                  telemetry={activeTelemetry}
                  selectedAxis={selectedAxis}
                  onSelectAxis={setSelectedAxis}
                />
              </div>
              <div className="lg:col-span-8">
                <WaveformVisualizerCard
                  waveforms={activeWaveforms}
                  telemetry={activeTelemetry}
                  selectedAxis={selectedAxis}
                />
              </div>
            </div>

            {/* 2.5 Interactive 2.5D 5-Story Structural Sway & Damping Model */}
            <StructuralSwayModelCard
              telemetry={activeTelemetry}
              selectedAxis={selectedAxis}
            />

            {/* 3. Secondary KPI Row */}
            <SecondaryKpiRow
              telemetry={activeTelemetry}
              baseline={activeBaseline}
            />

            {/* 4. Historical 24h / 7d Trend Chart */}
            <TrendChartCard
              history={dashboard?.history || []}
              range={historyRange}
              onRangeChange={handleRangeChange}
              isLoadingRange={isLoadingRange}
            />

            {/* 5. Plain-English Event & Ring-Down Log */}
            <EventLogCard
              events={dashboard?.events || []}
              onNotify={showToast}
            />

            {/* 6. Sensor Station Location Map (Bottom of Dashboard) */}
            <StationLocationMapCard telemetry={activeTelemetry} />

            <footer className="pb-4 pt-1 text-center text-[11px] text-slate-400">
              AM.RE990 (Location 00) · Raspberry Shake 4D Roof-Level SHM · SQLite Local Telemetry Store
            </footer>
          </>
        )}
      </main>
    </div>
  );
}
