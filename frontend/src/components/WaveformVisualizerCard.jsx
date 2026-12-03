import React, { useEffect, useRef, useState } from 'react';
import { Activity, Pause, Play, TrendingDown } from 'lucide-react';
import { formatUtcClock, getStatusTheme, getVibrationIntensity } from '../utils/formatters';

const CHANNELS_META = [
  { id: 'ENE', label: 'ENE (East-West)', color: '#0284c7', bg: 'bg-sky-50 border-sky-200 text-sky-800' },
  { id: 'ENN', label: 'ENN (North-South)', color: '#7c3aed', bg: 'bg-violet-50 border-violet-200 text-violet-800' },
  { id: 'EHZ', label: 'EHZ (Vertical)', color: '#64748b', bg: 'bg-slate-100 border-slate-300 text-slate-700' },
];

export default function WaveformVisualizerCard({
  waveforms,
  telemetry,
  selectedAxis,
}) {
  const [activeTab, setActiveTab] = useState('live'); // 'live' | 'decay'
  const [visibleChannels, setVisibleChannels] = useState({
    ENE: true,
    ENN: true,
    EHZ: false,
  });
  const [isPlaying, setIsPlaying] = useState(true);

  const containerRef = useRef(null);
  const canvasRef = useRef(null);
  const scrollOffsetRef = useRef(0);
  const [canvasSize, setCanvasSize] = useState({ width: 700, height: 270 });

  const intensity = getVibrationIntensity(telemetry?.peak_accel_g ?? 0);
  const statusTheme = getStatusTheme(telemetry?.status || 'NORMAL');
  const isSearchWindow = Boolean(waveforms?.is_search_window);

  // Observe container resize so canvas stays sharp across desktop & mobile viewports
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const width = Math.max(260, Math.floor(rect.width));
      const height = width < 480 ? 235 : 275;
      setCanvasSize({ width, height });
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Draw Tab 1: Smooth scrolling Live Acceleration Stream OR full-window Search Waveform
  useEffect(() => {
    if (activeTab !== 'live') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const { width, height } = canvasSize;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const channelsData = waveforms?.channels || {};
    const fs = waveforms?.sample_rate || 50;
    const activeList = CHANNELS_META.filter(
      (c) => visibleChannels[c.id] && Array.isArray(channelsData[c.id]) && channelsData[c.id].length > 10
    );

    let rafId = null;
    let lastTime = performance.now();

    const drawFrame = (now) => {
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;
      if (!isSearchWindow && isPlaying) {
        scrollOffsetRef.current += dt * fs * 0.45; // smooth continuous scrolling pace
      }

      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);

      const padLeft = 52;
      const padRight = 14;
      const padTop = 18;
      const padBottom = 28;
      const plotW = width - padLeft - padRight;
      const plotH = height - padTop - padBottom;

      // Determine Y scale (in milligals / mg = g * 1000) across visible traces
      let maxAbsG = 0.0025;
      activeList.forEach((ch) => {
        const arr = channelsData[ch.id];
        for (let i = 0; i < arr.length; i++) {
          const v = Math.abs(arr[i]);
          if (v > maxAbsG) maxAbsG = v;
        }
      });
      maxAbsG = maxAbsG * 1.18;

      // Subtle lab grid
      ctx.strokeStyle = '#f1f5f9';
      ctx.lineWidth = 1;
      for (let i = 0; i <= 4; i++) {
        const y = padTop + (plotH * i) / 4;
        ctx.beginPath();
        ctx.moveTo(padLeft, y);
        ctx.lineTo(padLeft + plotW, y);
        ctx.stroke();
      }
      for (let i = 0; i <= 6; i++) {
        const x = padLeft + (plotW * i) / 6;
        ctx.beginPath();
        ctx.moveTo(x, padTop);
        ctx.lineTo(x, padTop + plotH);
        ctx.stroke();
      }

      // Zero centerline
      const midY = padTop + plotH / 2;
      ctx.strokeStyle = '#cbd5e1';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(padLeft, midY);
      ctx.lineTo(padLeft + plotW, midY);
      ctx.stroke();
      ctx.setLineDash([]);

      // Y-axis ticks (in mg for crisp readability)
      ctx.fillStyle = '#64748b';
      ctx.font = '500 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      const maxMg = maxAbsG * 1000;
      const yTicks = [maxMg, maxMg / 2, 0, -maxMg / 2, -maxMg];
      yTicks.forEach((val, idx) => {
        const y = padTop + (plotH * idx) / 4;
        const label = idx === 2 ? '0.0' : `${val > 0 ? '+' : ''}${val >= 10 ? val.toFixed(0) : val.toFixed(1)}`;
        ctx.fillText(label, padLeft - 8, y);
      });

      // Y-axis unit tag
      ctx.save();
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 9px Inter, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('mg (10⁻³ g)', 4, 11);
      ctx.restore();

      // X-axis labels
      ctx.fillStyle = '#64748b';
      ctx.font = '500 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';

      if (isSearchWindow && waveforms?.window_start_utc && waveforms?.window_end_utc) {
        const startMs = new Date(waveforms.window_start_utc).getTime();
        const endMs = new Date(waveforms.window_end_utc).getTime();
        const ticks = width < 440 ? 4 : 5;
        for (let i = 0; i <= ticks; i++) {
          const x = padLeft + (plotW * i) / ticks;
          const tIso = new Date(startMs + ((endMs - startMs) * i) / ticks).toISOString();
          const label = i === ticks ? `${formatUtcClock(tIso)} UTC` : formatUtcClock(tIso);
          ctx.textAlign = i === 0 ? 'left' : i === ticks ? 'right' : 'center';
          ctx.fillText(label, x, padTop + plotH + 8);
        }
      } else {
        const windowSec = 15;
        for (let i = 0; i <= 5; i++) {
          const x = padLeft + (plotW * i) / 5;
          const secAgo = Math.round(windowSec - (windowSec * i) / 5);
          ctx.fillText(secAgo === 0 ? 'Now' : `-${secAgo}s`, x, padTop + plotH + 8);
        }
      }

      // Plot each visible channel
      if (isSearchWindow) {
        // Full-window static plot (peak-preserving downsampled array across entire searched range)
        activeList.forEach((ch) => {
          const arr = channelsData[ch.id];
          const total = arr.length;
          ctx.strokeStyle = ch.color;
          ctx.lineWidth = ch.id === 'EHZ' ? 1.15 : 1.5;
          ctx.beginPath();
          for (let i = 0; i < total; i++) {
            const x = padLeft + (i / Math.max(1, total - 1)) * plotW;
            const y = midY - (arr[i] / maxAbsG) * (plotH * 0.46);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        });
      } else {
        const windowSec = 15;
        const windowSamples = Math.max(50, Math.floor(windowSec * fs));
        activeList.forEach((ch) => {
          const arr = channelsData[ch.id];
          const total = arr.length;
          const startIdx = Math.floor(scrollOffsetRef.current) % total;

          ctx.strokeStyle = ch.color;
          ctx.lineWidth = ch.id === 'EHZ' ? 1.25 : 1.75;
          ctx.beginPath();

          const points = Math.min(windowSamples, Math.max(200, Math.floor(plotW)));
          for (let p = 0; p < points; p++) {
            const sampleOffset = Math.floor((p / (points - 1)) * windowSamples);
            const idx = (startIdx + sampleOffset) % total;
            const valG = arr[idx];
            const x = padLeft + (p / (points - 1)) * plotW;
            const y = midY - (valG / maxAbsG) * (plotH * 0.46);
            if (p === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        });
      }

      // Subtle border around plot area
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      ctx.strokeRect(padLeft, padTop, plotW, plotH);

      if (!isSearchWindow && isPlaying) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    rafId = requestAnimationFrame(drawFrame);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [activeTab, waveforms, visibleChannels, isPlaying, canvasSize, isSearchWindow]);

  // Draw Tab 2: Damping Decay Envelope Fit
  useEffect(() => {
    if (activeTab !== 'decay') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const { width, height } = canvasSize;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const curves = waveforms?.decay_curves || {};
    const decay = curves[selectedAxis] || curves.combined || curves.ENE || curves.ENN;

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);

    const padLeft = 48;
    const padRight = 16;
    const padTop = 20;
    const padBottom = 30;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;
    const midY = padTop + plotH / 2;

    // Grid
    ctx.strokeStyle = '#f1f5f9';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const y = padTop + (plotH * i) / 4;
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(padLeft + plotW, y);
      ctx.stroke();
    }
    for (let i = 0; i <= 6; i++) {
      const x = padLeft + (plotW * i) / 6;
      ctx.beginPath();
      ctx.moveTo(x, padTop);
      ctx.lineTo(x, padTop + plotH);
      ctx.stroke();
    }

    // Zero line
    ctx.strokeStyle = '#cbd5e1';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(padLeft, midY);
    ctx.lineTo(padLeft + plotW, midY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Y ticks (-1.0 to +1.0 normalized amplitude)
    ctx.fillStyle = '#64748b';
    ctx.font = '500 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ['+1.0', '+0.5', '0.0', '-0.5', '-1.0'].forEach((lbl, idx) => {
      const y = padTop + (plotH * idx) / 4;
      ctx.fillText(lbl, padLeft - 8, y);
    });

    if (!decay || !Array.isArray(decay.t) || decay.t.length < 2) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '500 12px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Awaiting free-decay envelope data…', padLeft + plotW / 2, midY);
      return;
    }

    const tArr = decay.t;
    const sigArr = decay.signal || [];
    const envArr = decay.envelope || [];
    const fitArr = decay.fit || [];
    const maxT = Math.max(0.5, tArr[tArr.length - 1]);

    // X ticks (seconds)
    ctx.fillStyle = '#64748b';
    ctx.font = '500 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let i = 0; i <= 6; i++) {
      const x = padLeft + (plotW * i) / 6;
      const tSec = (maxT * i) / 6;
      ctx.fillText(`${tSec.toFixed(1)}s`, x, padTop + plotH + 8);
    }

    const mapX = (tVal) => padLeft + (tVal / maxT) * plotW;
    const mapY = (amp) => midY - Math.max(-1.12, Math.min(1.12, amp)) * (plotH * 0.45);

    // 1. Shaded exponential decay envelope band (+fit to -fit)
    ctx.fillStyle =
      telemetry?.status === 'ANOMALY'
        ? 'rgba(225, 29, 72, 0.08)'
        : telemetry?.status === 'ELEVATED'
          ? 'rgba(217, 119, 6, 0.09)'
          : 'rgba(16, 185, 129, 0.09)';
    ctx.beginPath();
    for (let i = 0; i < tArr.length; i++) {
      const x = mapX(tArr[i]);
      const y = mapY(fitArr[i] ?? 0);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    for (let i = tArr.length - 1; i >= 0; i--) {
      ctx.lineTo(mapX(tArr[i]), mapY(-(fitArr[i] ?? 0)));
    }
    ctx.closePath();
    ctx.fill();

    // 2. Extracted free-decay wave
    ctx.strokeStyle = '#0284c7';
    ctx.lineWidth = 1.65;
    ctx.beginPath();
    for (let i = 0; i < tArr.length; i++) {
      const x = mapX(tArr[i]);
      const y = mapY(sigArr[i] ?? 0);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // 3. Empirical Hilbert envelope
    if (envArr.length === tArr.length) {
      ctx.strokeStyle = 'rgba(100, 116, 139, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let i = 0; i < tArr.length; i++) {
        const x = mapX(tArr[i]);
        const y = mapY(envArr[i]);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // 4. Fitted Exponential Decay Curve (dashed, upper & lower)
    ctx.strokeStyle = statusTheme.strokeColor;
    ctx.lineWidth = 2.2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    for (let i = 0; i < tArr.length; i++) {
      const x = mapX(tArr[i]);
      const y = mapY(fitArr[i] ?? 0);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.lineWidth = 1.5;
    ctx.globalAlpha = 0.65;
    ctx.beginPath();
    for (let i = 0; i < tArr.length; i++) {
      const x = mapX(tArr[i]);
      const y = mapY(-(fitArr[i] ?? 0));
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.setLineDash([]);

    // Border
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.strokeRect(padLeft, padTop, plotW, plotH);
  }, [activeTab, waveforms, selectedAxis, canvasSize, telemetry, statusTheme]);

  const toggleChannel = (id) => {
    setVisibleChannels((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      // Ensure at least one channel stays selected
      if (!Object.values(next).some(Boolean)) return prev;
      return next;
    });
  };

  const activeDecay =
    waveforms?.decay_curves?.[selectedAxis] ||
    waveforms?.decay_curves?.combined ||
    waveforms?.decay_curves?.ENE;

  return (
    <div className="flex h-full flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
      <div>
        {/* Top Row: Tabs + Intensity Badge */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="inline-flex rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setActiveTab('live')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === 'live'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Activity className="h-3.5 w-3.5" />
              <span>{isSearchWindow ? 'Searched Window Waveform' : 'Live Acceleration Stream'}</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('decay')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === 'decay'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <TrendingDown className="h-3.5 w-3.5" />
              <span>Damping Decay Fit</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${intensity.badgeClass}`}
              title={intensity.description}
            >
              <span className={`h-2 w-2 rounded-full ${intensity.dotClass}`} />
              <span>Intensity: {intensity.label}</span>
            </span>

            {activeTab === 'live' && !isSearchWindow && (
              <button
                type="button"
                onClick={() => setIsPlaying((p) => !p)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                title={isPlaying ? 'Pause stream scrolling' : 'Resume stream scrolling'}
              >
                {isPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                <span className="hidden sm:inline">{isPlaying ? 'Pause' : 'Play'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Sub-toolbar: Channel toggles (Tab 1) OR Decay legend (Tab 2) */}
        {activeTab === 'live' ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {CHANNELS_META.map((ch) => {
                const active = visibleChannels[ch.id];
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => toggleChannel(ch.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                      active
                        ? ch.bg
                        : 'border-slate-200 bg-white text-slate-400 hover:text-slate-600'
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: active ? ch.color : '#cbd5e1' }}
                    />
                    <span>{ch.label}</span>
                  </button>
                );
              })}
            </div>
            <span className="font-mono text-[11px] text-slate-400">
              Bandpass 1.0–5.0 Hz · 5th Floor MEMS/Geophone
            </span>
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-3 text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-0.5 w-4 rounded bg-sky-600" />
                Free-Decay Wave ({activeDecay?.axis || selectedAxis})
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-0.5 w-4 rounded bg-slate-400" />
                Hilbert Envelope
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
                <span
                  className="h-0.5 w-4 border-t-2 border-dashed"
                  style={{ borderColor: statusTheme.strokeColor }}
                />
                Fit: e<sup>−ζωₙt</sup> (ζ = {Number(activeDecay?.zeta_pct ?? telemetry?.zeta_combined ?? 3.3).toFixed(2)}%)
              </span>
            </div>
            <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600">
              {activeDecay?.method || 'RDT + Hilbert Envelope'}
            </span>
          </div>
        )}

        {/* HTML5 Canvas */}
        <div ref={containerRef} className="mt-3 w-full overflow-hidden rounded-xl border border-slate-100 bg-white">
          <canvas
            ref={canvasRef}
            style={{ width: `${canvasSize.width}px`, height: `${canvasSize.height}px` }}
            className="block"
          />
        </div>
      </div>

      {/* Helpful Caption */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
        {activeTab === 'live' ? (
          isSearchWindow ? (
            <span>
              Full-window peak-preserving view ({waveforms?.duration_minutes ?? '—'} min ·{' '}
              <span className="font-mono">{Number(waveforms?.raw_sample_count ?? 0).toLocaleString()}</span> raw 100 Hz samples downsampled to{' '}
              <span className="font-mono">{Number(waveforms?.downsampled_points ?? 0).toLocaleString()}</span> pts for smooth rendering).
            </span>
          ) : (
            <span>
              Continuous horizontal (<span className="font-mono">ENE</span>, <span className="font-mono">ENN</span>) and vertical (<span className="font-mono">EHZ</span>) acceleration converted from RS4D counts to <span className="font-mono">g</span>.
            </span>
          )
        ) : (
          <span>
            Exponential decay envelope fitted over the fundamental mode ({Number(activeDecay?.freq_hz ?? telemetry?.freq_hz ?? 2.35).toFixed(2)} Hz) to extract <span className="font-serif italic">ζ</span>.
          </span>
        )}
      </div>
    </div>
  );
}
