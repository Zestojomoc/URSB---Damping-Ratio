import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Building2,
  Gauge,
  Radio,
  RotateCcw,
  Sliders,
} from 'lucide-react';
import { getStatusTheme } from '../utils/formatters';

const FLOORS = [1, 2, 3, 4, 5];
const PHI = FLOORS.map((i) => Math.sin((Math.PI * i) / 10)); // [0.309, 0.588, 0.809, 0.951, 1.0]
const GAIN_OPTIONS = [250, 500, 1000];
const SPEED_OPTIONS = [
  { id: 1, label: '1x' },
  { id: 0.25, label: '0.25x Slow-Mo' },
];

const STATUS_PALETTES = {
  NORMAL: {
    primary: '#059669',
    soft: 'rgba(16, 185, 129, 0.14)',
    stroke: '#10b981',
    slabTop: '#ecfdf5',
    slabFront: '#d1fae5',
    slabSide: '#a7f3d0',
    badgeBg: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    barFill: 'bg-emerald-500',
  },
  ELEVATED: {
    primary: '#d97706',
    soft: 'rgba(245, 158, 11, 0.16)',
    stroke: '#f59e0b',
    slabTop: '#fffbeb',
    slabFront: '#fef3c7',
    slabSide: '#fde68a',
    badgeBg: 'bg-amber-50 text-amber-800 border-amber-200',
    barFill: 'bg-amber-500',
  },
  ANOMALY: {
    primary: '#e11d48',
    soft: 'rgba(244, 63, 94, 0.16)',
    stroke: '#f43f5e',
    slabTop: '#fff1f2',
    slabFront: '#ffe4e6',
    slabSide: '#fecdd3',
    badgeBg: 'bg-rose-50 text-rose-800 border-rose-200',
    barFill: 'bg-rose-500',
  },
};

export default function StructuralSwayModelCard({ telemetry, selectedAxis }) {
  const [axis, setAxis] = useState(selectedAxis === 'ENN' ? 'ENN' : 'ENE');
  const [speed, setSpeed] = useState(1);
  const [gain, setGain] = useState(500);
  const [pulseVersion, setPulseVersion] = useState(0);
  const [liveReadout, setLiveReadout] = useState({
    tSec: 0,
    roofDispMm: 0,
    envPct: 100,
    settled: false,
  });

  // Follow parent axis switcher when user clicks ENE or ENN in the Damping Gauge
  useEffect(() => {
    if (selectedAxis === 'ENE' || selectedAxis === 'ENN') {
      setAxis(selectedAxis);
    }
  }, [selectedAxis]);

  const containerRef = useRef(null);
  const canvasRef = useRef(null);
  const [canvasSize, setCanvasSize] = useState({ width: 680, height: 370 });

  // Derive physics parameters from live/searched telemetry for the active axis
  const physics = useMemo(() => {
    const status = telemetry?.status || 'NORMAL';
    const zetaPct = Number(
      axis === 'ENN'
        ? telemetry?.zeta_enn ?? telemetry?.zeta_combined ?? 3.45
        : telemetry?.zeta_ene ?? telemetry?.zeta_combined ?? 3.28
    );
    const freqHz = Number(
      axis === 'ENN'
        ? telemetry?.freq_enn_hz ?? telemetry?.freq_hz ?? 2.38
        : telemetry?.freq_ene_hz ?? telemetry?.freq_hz ?? 2.34
    );
    const peakAccelG = Math.max(0.0004, Number(telemetry?.peak_accel_g ?? 0.0016));

    const zeta = Math.max(0.004, Math.min(0.25, zetaPct / 100));
    const omegaN = 2 * Math.PI * Math.max(0.5, freqHz);
    const omegaD = omegaN * Math.sqrt(Math.max(1 - zeta * zeta, 0.01));
    const settlingTimeS = 3 / Math.max(zeta * omegaN, 0.01);

    // True peak roof displacement estimate (mm): A0 = (a_peak * g) / wn^2 * 1000
    const accelMs2 = peakAccelG * 9.80665;
    const trueAmpMm = (accelMs2 / (omegaN * omegaN)) * 1000;

    return {
      status,
      zetaPct,
      zeta,
      freqHz,
      omegaN,
      omegaD,
      settlingTimeS,
      peakAccelG,
      trueAmpMm,
    };
  }, [telemetry, axis]);

  const palette = STATUS_PALETTES[physics.status] || STATUS_PALETTES.NORMAL;
  const statusTheme = getStatusTheme(physics.status);

  // Re-trigger pulse when telemetry timestamp or axis changes
  useEffect(() => {
    setPulseVersion((v) => v + 1);
  }, [telemetry?.timestamp, axis]);

  const handleReplayPulse = useCallback(() => {
    setPulseVersion((v) => v + 1);
  }, []);

  // Responsive canvas observer
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const width = Math.max(260, Math.floor(rect.width));
      const height = width < 420 ? 335 : 375;
      setCanvasSize({ width, height });
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Animation loop driving the 2.5D 5-story first-mode oscillation + ghost peak trails
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const { width, height } = canvasSize;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let simTime = 0;
    let lastFrame = performance.now();
    let lastReadoutSync = 0;
    let prevSign = 1;
    // Store recent peak sway snapshots for ghost trails: { pxShift, createdAt }
    const ghostPeaks = [];

    const isCompact = width < 430;
    const marginLeft = isCompact ? 54 : 88;
    const marginRight = isCompact ? 18 : 162;
    const marginTop = isCompact ? 54 : 46;
    const marginBottom = 42;
    const plotW = width - marginLeft - marginRight;
    const centerX = marginLeft + plotW * 0.5;
    const baseY = height - marginBottom;
    const usableH = baseY - marginTop;
    const storyH = usableH / 5;

    // 2.5D building geometry dimensions
    const bldgW = Math.min(isCompact ? 96 : 134, Math.max(72, plotW * 0.44));
    const depthX = isCompact ? 10 : 15;
    const depthY = isCompact ? -6 : -9;
    const slabH = isCompact ? 10 : 12;
    const maxVisualShiftPx = Math.max(22, Math.min(72, (plotW - bldgW) * 0.44));

    // Scale true mm displacement * gain into canvas pixels with gentle saturation so it never clips
    // At typical ambient 0.08mm * 500x = 40mm -> ~34px; strong tremor saturates smoothly below maxVisualShiftPx
    const rawScaledMm = physics.trueAmpMm * gain;
    const pxScale = maxVisualShiftPx * Math.tanh(rawScaledMm / 58);
    // Ensure a small minimum visible sway on impulse replay even during ultra-quiet readings
    const effectiveMaxPx = Math.max(12, pxScale);
    let halfCyclePeak = effectiveMaxPx;

    const drawBuildingFrame = (roofPxShift, isGhost = false, ghostOpacity = 0.2) => {
      const floorCoords = [{ x: centerX, y: baseY }];
      for (let i = 0; i < 5; i++) {
        floorCoords.push({
          x: centerX + PHI[i] * roofPxShift,
          y: baseY - (i + 1) * storyH,
        });
      }

      ctx.save();
      if (isGhost) {
        ctx.globalAlpha = ghostOpacity;
      }

      const halfW = bldgW / 2;

      // 1. Back 2.5D structural columns (right-rear & left-rear)
      if (!isGhost) {
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1.6;
        [-halfW, halfW].forEach((offsetX) => {
          ctx.beginPath();
          ctx.moveTo(floorCoords[0].x + offsetX + depthX, floorCoords[0].y + depthY);
          for (let f = 1; f <= 5; f++) {
            const p0 = floorCoords[f - 1];
            const p1 = floorCoords[f];
            const midY = (p0.y + p1.y) / 2;
            ctx.bezierCurveTo(
              p0.x + offsetX + depthX,
              midY + depthY,
              p1.x + offsetX + depthX,
              midY + depthY,
              p1.x + offsetX + depthX,
              p1.y + depthY
            );
          }
          ctx.stroke();
        });
      }

      // 2. Translucent side & front elevation glass/structural fill per story
      for (let f = 1; f <= 5; f++) {
        const p0 = floorCoords[f - 1];
        const p1 = floorCoords[f];
        const isTop = f === 5;

        if (!isGhost) {
          // Right 2.5D side wall
          ctx.fillStyle = isTop ? palette.soft : 'rgba(226, 232, 240, 0.38)';
          ctx.beginPath();
          ctx.moveTo(p0.x + halfW, p0.y);
          ctx.lineTo(p0.x + halfW + depthX, p0.y + depthY);
          ctx.lineTo(p1.x + halfW + depthX, p1.y + depthY);
          ctx.lineTo(p1.x + halfW, p1.y);
          ctx.closePath();
          ctx.fill();

          // Front facade shear bay
          ctx.fillStyle = isTop ? palette.soft : 'rgba(248, 250, 252, 0.72)';
          ctx.beginPath();
          ctx.moveTo(p0.x - halfW, p0.y);
          ctx.lineTo(p0.x + halfW, p0.y);
          ctx.lineTo(p1.x + halfW, p1.y);
          ctx.lineTo(p1.x - halfW, p1.y);
          ctx.closePath();
          ctx.fill();

          // Subtle window bay mullions (2 interior verticals per floor)
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
          ctx.lineWidth = 1;
          [-0.33, 0.33].forEach((frac) => {
            ctx.beginPath();
            ctx.moveTo(p0.x + frac * halfW, p0.y - 2);
            ctx.lineTo(p1.x + frac * halfW, p1.y + slabH);
            ctx.stroke();
          });
        }
      }

      // 3. Front structural columns (elastic first-mode spline)
      ctx.strokeStyle = isGhost ? palette.stroke : '#334155';
      ctx.lineWidth = isGhost ? 1.2 : 2.4;
      if (isGhost) ctx.setLineDash([3, 3]);
      [-halfW, halfW].forEach((offsetX) => {
        ctx.beginPath();
        ctx.moveTo(floorCoords[0].x + offsetX, floorCoords[0].y);
        for (let f = 1; f <= 5; f++) {
          const p0 = floorCoords[f - 1];
          const p1 = floorCoords[f];
          const midY = (p0.y + p1.y) / 2;
          ctx.bezierCurveTo(
            p0.x + offsetX,
            midY,
            p1.x + offsetX,
            midY,
            p1.x + offsetX,
            p1.y
          );
        }
        ctx.stroke();
      });
      ctx.setLineDash([]);

      // 4. Floor slabs (Floors 1 to 5: coords[4] is the 5th-story floor slab with RS4D, coords[5] is 5F Roof)
      for (let f = 1; f <= 5; f++) {
        const p = floorCoords[f];
        const isSensorSlab = f === 4;
        const leftX = p.x - halfW - 2;
        const rightX = p.x + halfW + 2;

        if (isGhost) {
          ctx.strokeStyle = palette.stroke;
          ctx.lineWidth = isSensorSlab || f === 5 ? 1.8 : 1;
          ctx.beginPath();
          ctx.moveTo(leftX, p.y);
          ctx.lineTo(rightX, p.y);
          ctx.stroke();
          continue;
        }

        // Top 2.5D extruded roof/floor deck
        ctx.fillStyle = isSensorSlab ? palette.slabTop : '#f1f5f9';
        ctx.strokeStyle = isSensorSlab ? palette.primary : '#94a3b8';
        ctx.lineWidth = isSensorSlab ? 1.4 : 1;
        ctx.beginPath();
        ctx.moveTo(leftX, p.y);
        ctx.lineTo(leftX + depthX, p.y + depthY);
        ctx.lineTo(rightX + depthX, p.y + depthY);
        ctx.lineTo(rightX, p.y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Right 2.5D slab edge
        ctx.fillStyle = isSensorSlab ? palette.slabSide : '#cbd5e1';
        ctx.beginPath();
        ctx.moveTo(rightX, p.y);
        ctx.lineTo(rightX + depthX, p.y + depthY);
        ctx.lineTo(rightX + depthX, p.y + depthY + slabH);
        ctx.lineTo(rightX, p.y + slabH);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Front slab fascia
        ctx.fillStyle = isSensorSlab ? palette.slabFront : '#e2e8f0';
        ctx.fillRect(leftX, p.y, rightX - leftX, slabH);
        ctx.strokeRect(leftX, p.y, rightX - leftX, slabH);
      }

      ctx.restore();
      return floorCoords;
    };

    let rafId = null;

    const render = (now) => {
      const dtReal = Math.min(0.05, (now - lastFrame) / 1000);
      lastFrame = now;
      simTime += dtReal * speed;

      // Free-decay envelope: exp(-zeta * omega_n * t)
      const env = Math.exp(-physics.zeta * physics.omegaN * simTime);
      const settled = env <= 0.05;

      // After settling, keep a tiny 3% ambient micro-breathing floor so the model stays alive
      const visualEnv = Math.max(env, 0.025);
      const cosPhase = Math.cos(physics.omegaD * simTime);
      const normDisp = visualEnv * cosPhase;
      const roofPxShift = effectiveMaxPx * normDisp;
      const trueRoofMmNow = physics.trueAmpMm * env * cosPhase;

      // Detect half-cycle extrema to record faint ghost peak trails
      const currentSign = cosPhase >= 0 ? 1 : -1;
      if (!settled) {
        if (currentSign !== prevSign) {
          if (Math.abs(halfCyclePeak) > 3) {
            ghostPeaks.unshift({
              pxShift: halfCyclePeak,
              createdAt: simTime,
            });
            if (ghostPeaks.length > 6) ghostPeaks.pop();
          }
          prevSign = currentSign;
          halfCyclePeak = roofPxShift;
        } else if (Math.abs(roofPxShift) > Math.abs(halfCyclePeak)) {
          halfCyclePeak = roofPxShift;
        }
      }

      // Sync React live telemetry readout ~15fps to avoid unnecessary React renders
      if (now - lastReadoutSync > 65) {
        lastReadoutSync = now;
        setLiveReadout({
          tSec: simTime,
          roofDispMm: trueRoofMmNow,
          envPct: Math.max(0, Math.min(100, env * 100)),
          settled,
        });
      }

      // Clear & background
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);

      // Subtle lab blueprint grid
      ctx.strokeStyle = '#f1f5f9';
      ctx.lineWidth = 1;
      for (let gx = 20; gx < width; gx += 28) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, height);
        ctx.stroke();
      }
      for (let gy = 20; gy < height; gy += 28) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(width, gy);
        ctx.stroke();
      }

      // Horizontal floor elevation reference lines & left floor labels
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.textBaseline = 'middle';
      for (let f = 1; f <= 5; f++) {
        const fy = baseY - f * storyH;
        const slabMidY = fy + slabH / 2;
        ctx.strokeStyle = f === 4 ? palette.soft : 'rgba(226, 232, 240, 0.7)';
        ctx.lineWidth = f === 4 ? 1.5 : 1;
        ctx.beginPath();
        ctx.moveTo(marginLeft - 8, slabMidY);
        ctx.lineTo(width - (isCompact ? 10 : 14), slabMidY);
        ctx.stroke();

        // Floor label on left aligned to slab mid-thickness
        ctx.textAlign = 'right';
        ctx.fillStyle = f === 4 ? palette.primary : '#64748b';
        ctx.fillText(f === 5 ? '5F Roof' : `${f}F`, marginLeft - 14, slabMidY);
      }

      // Ground Foundation Base (fixed x = 0)
      const groundW = bldgW + 74;
      const groundLeft = centerX - groundW / 2;
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(groundLeft, baseY, groundW, 14);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(groundLeft - 10, baseY);
      ctx.lineTo(groundLeft + groundW + 10, baseY);
      ctx.stroke();

      // Diagonal foundation hatching
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1;
      for (let hx = groundLeft + 4; hx < groundLeft + groundW; hx += 10) {
        ctx.beginPath();
        ctx.moveTo(hx, baseY + 14);
        ctx.lineTo(hx + 6, baseY + 1);
        ctx.stroke();
      }

      ctx.fillStyle = '#64748b';
      ctx.font = '600 9.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('GROUND BASE (FIXED · φ₀ = 0)', centerX, baseY + 25);

      // Dashed vertical neutral rest centerline (x = 0)
      ctx.save();
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.25;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(centerX, baseY);
      ctx.lineTo(centerX, marginTop - 18);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = '#94a3b8';
      ctx.font = '500 9.5px "JetBrains Mono", monospace';
      ctx.textAlign = isCompact ? 'left' : 'center';
      ctx.fillText('Neutral Axis (x = 0)', isCompact ? 10 : centerX, isCompact ? 17 : marginTop - 28);

      // Draw faint ghost trails of recent peak sway positions
      ghostPeaks.forEach((gp, idx) => {
        const opacity = Math.max(0.05, 0.28 - idx * 0.05);
        drawBuildingFrame(gp.pxShift, true, opacity);
        // Subtle peak dot aligned to the sensor slab (floor slab directly below top story)
        const sensorSlabY = baseY - 4 * storyH;
        ctx.save();
        ctx.fillStyle = palette.stroke;
        ctx.globalAlpha = opacity * 1.4;
        ctx.beginPath();
        ctx.arc(centerX + PHI[3] * gp.pxShift, sensorSlabY + slabH / 2, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });

      // Draw primary animated 2.5D 5-story building
      const coords = drawBuildingFrame(roofPxShift, false, 1);

      // Draw instantaneous roof sway vector arrow cleanly above the 5F Roof slab
      const roofPos = coords[5];
      const sensorSlabPos = coords[4]; // Slab directly below top story (floor level of 5th story)
      const arrowY = roofPos.y + depthY - 8;
      if (Math.abs(roofPxShift) > 2) {
        ctx.strokeStyle = palette.primary;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(centerX, arrowY);
        ctx.lineTo(roofPos.x, arrowY);
        ctx.stroke();

        const dir = roofPxShift > 0 ? 1 : -1;
        ctx.fillStyle = palette.primary;
        ctx.beginPath();
        ctx.moveTo(roofPos.x, arrowY);
        ctx.lineTo(roofPos.x - dir * 6, arrowY - 3.5);
        ctx.lineTo(roofPos.x - dir * 6, arrowY + 3.5);
        ctx.closePath();
        ctx.fill();
      }

      // Active Sensor Marker centered horizontally & vertically on the 5th-story floor slab (coords[4])
      const sensorX = sensorSlabPos.x;
      const sensorY = sensorSlabPos.y + slabH / 2;
      const pulseR = 5.5 + ((now / 45) % 11);
      const pulseAlpha = Math.max(0, 0.5 - ((now / 45) % 11) / 22);

      // Desktop Right-Side Sensor Callout Card & Straight Horizontal Dashed Leader Line
      if (!isCompact) {
        const boxW = 144;
        const boxH = 74;
        const boxX = width - boxW - 10;
        const boxY = Math.max(14, Math.min(height - boxH - 18, sensorY - boxH / 2));
        const leaderEndY = sensorY;

        // Straight horizontal dashed leader line from center of the 5th-story floor slab to callout box
        ctx.save();
        ctx.strokeStyle = palette.stroke;
        ctx.lineWidth = 1.3;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(sensorX + 6, sensorY);
        ctx.lineTo(boxX, leaderEndY);
        ctx.stroke();
        ctx.restore();

        // Callout box
        ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
        ctx.strokeStyle = palette.stroke;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.roundRect(boxX, boxY, boxW, boxH, 8);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = palette.primary;
        ctx.font = '700 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.fillText('RS4D · AM.RE990', boxX + 9, boxY + 15);

        ctx.fillStyle = '#0f172a';
        ctx.font = '600 10px "JetBrains Mono", monospace';
        ctx.fillText(
          `Disp: ${trueRoofMmNow >= 0 ? '+' : ''}${trueRoofMmNow.toFixed(3)} mm`,
          boxX + 9,
          boxY + 33
        );

        ctx.fillStyle = '#475569';
        ctx.font = '500 9.5px "JetBrains Mono", monospace';
        ctx.fillText(
          `ζ = ${physics.zetaPct.toFixed(2)}%  f₁ = ${physics.freqHz.toFixed(2)}Hz`,
          boxX + 9,
          boxY + 49
        );
        ctx.fillText(`Ts(95%) = ${physics.settlingTimeS.toFixed(2)} s`, boxX + 9, boxY + 63);
      } else {
        // Compact mobile callout pill anchored top-right with dashed leader from 5F slab center
        const tag = 'RS4D · AM.RE990';
        ctx.font = '700 9.5px "JetBrains Mono", monospace';
        const tagW = ctx.measureText(tag).width + 16;
        const tagH = 22;
        const tagX = width - tagW - 8;
        const tagY = 6;

        ctx.save();
        ctx.strokeStyle = palette.stroke;
        ctx.lineWidth = 1.2;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(sensorX + 5, sensorY - 2);
        ctx.lineTo(tagX + 12, tagY + tagH);
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
        ctx.strokeStyle = palette.stroke;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.roundRect(tagX, tagY, tagW, tagH, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = palette.primary;
        ctx.textAlign = 'left';
        ctx.fillText(tag, tagX + 8, tagY + tagH / 2 + 0.5);
      }

      // Draw pulsing sensor beacon & solid dot on top of the 5F slab center so it stays crisp
      ctx.save();
      ctx.strokeStyle = palette.primary;
      ctx.lineWidth = 1.6;
      ctx.globalAlpha = pulseAlpha;
      ctx.beginPath();
      ctx.arc(sensorX, sensorY, pulseR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = palette.primary;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sensorX, sensorY, 4.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [canvasSize, physics, gain, speed, pulseVersion, palette]);

  return (
    <section className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm sm:p-5">
      {/* Top Header & Controls */}
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Building2 className="h-4 w-4 shrink-0 text-slate-500" />
            <h2 className="text-sm font-semibold text-slate-900">
              5-Story Structural Sway & Damping Model
            </h2>
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${palette.badgeBg}`}
            >
              <Radio className="h-3 w-3" />
              RS4D · AM.RE990 ({statusTheme.shortLabel})
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            First-mode elastic deflection{' '}
            <span className="font-mono text-slate-700">
              x<sub>i</sub>(t) = φ<sub>i</sub> · A<sub>0</sub> e<sup>−ζω<sub>n</sub>t</sup> cos(ω<sub>d</sub>t)
            </span>{' '}
            with{' '}
            <span className="font-mono text-slate-700">φ<sub>i</sub> = sin(π·i/10)</span>
          </p>
        </div>

        {/* Interactive Toolbar Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Axis Toggle */}
          <div className="inline-flex rounded-xl bg-slate-100 p-0.5" role="group" aria-label="Sway axis">
            {[
              { id: 'ENE', label: 'ENE · E-W' },
              { id: 'ENN', label: 'ENN · N-S' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setAxis(opt.id)}
                className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${axis === opt.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
                  }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Playback Speed Toggle */}
          <div className="inline-flex rounded-xl bg-slate-100 p-0.5" role="group" aria-label="Playback speed">
            {SPEED_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSpeed(opt.id)}
                className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${speed === opt.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
                  }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Visual Magnification / Gain */}
          <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2 py-1">
            <Sliders className="h-3 w-3 text-slate-400" />
            <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              Gain
            </span>
            <div className="inline-flex gap-0.5">
              {GAIN_OPTIONS.map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGain(g)}
                  className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] font-semibold transition ${gain === g
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-200/70'
                    }`}
                >
                  {g}x
                </button>
              ))}
            </div>
          </div>

          {/* Replay Ring-Down Pulse Button */}
          <button
            type="button"
            onClick={handleReplayPulse}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800 active:scale-[0.98]"
          >
            <RotateCcw className="h-3.5 w-3.5 text-emerald-400" />
            <span>Replay Ring-Down Pulse</span>
          </button>
        </div>
      </div>

      {/* Main Content Grid: 2.5D Canvas (left 8 cols) + Live Modal Telemetry Panel (right 4 cols) */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* 2.5D Building Canvas */}
        <div
          ref={containerRef}
          className="overflow-hidden rounded-xl border border-slate-200/80 bg-white lg:col-span-8"
        >
          <canvas
            ref={canvasRef}
            style={{ width: `${canvasSize.width}px`, height: `${canvasSize.height}px` }}
            className="block"
          />
        </div>

        {/* Right Telemetry & First-Mode Profile Readout Panel */}
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 lg:col-span-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800">
                5th-Floor Roof Telemetry ({axis})
              </span>
              <span className="font-mono text-[11px] text-slate-500">
                {gain}x visual gain
              </span>
            </div>

            {/* 2x2 Key Modal Metrics */}
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-slate-200/70 bg-white p-2.5">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  True Roof Disp.
                </div>
                <div className="mt-0.5 font-mono text-sm font-bold text-slate-900 tabular-nums">
                  ±{physics.trueAmpMm.toFixed(3)}{' '}
                  <span className="text-xs font-medium text-slate-500">mm</span>
                </div>
                <div className="font-mono text-[10px] text-slate-500 tabular-nums">
                  now: {liveReadout.roofDispMm >= 0 ? '+' : ''}
                  {liveReadout.roofDispMm.toFixed(3)} mm
                </div>
              </div>

              <div className="rounded-xl border border-slate-200/70 bg-white p-2.5">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Damping Ratio (ζ)
                </div>
                <div className="mt-0.5 font-mono text-sm font-bold text-slate-900 tabular-nums">
                  {physics.zetaPct.toFixed(2)}%
                </div>
                <div className="font-mono text-[10px] text-slate-500">
                  f₁ = {physics.freqHz.toFixed(2)} Hz
                </div>
              </div>

              <div className="rounded-xl border border-slate-200/70 bg-white p-2.5">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  95% Settling (Tₛ)
                </div>
                <div className="mt-0.5 font-mono text-sm font-bold text-slate-900 tabular-nums">
                  {physics.settlingTimeS.toFixed(2)}{' '}
                  <span className="text-xs font-medium text-slate-500">sec</span>
                </div>
                <div className="font-mono text-[10px] text-slate-500 tabular-nums">
                  t = {liveReadout.tSec.toFixed(1)} s
                </div>
              </div>

              <div className="rounded-xl border border-slate-200/70 bg-white p-2.5">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Peak Roof Accel
                </div>
                <div className="mt-0.5 font-mono text-sm font-bold text-slate-900 tabular-nums">
                  {physics.peakAccelG.toFixed(4)}{' '}
                  <span className="text-xs font-medium text-slate-500">g</span>
                </div>
                <div className="font-mono text-[10px] text-slate-500">
                  {(physics.peakAccelG * 1000).toFixed(2)} mg
                </div>
              </div>
            </div>

            {/* Live Ring-Down Decay Envelope Bar */}
            <div className="rounded-xl border border-slate-200/70 bg-white p-3">
              <div className="flex items-center justify-between text-[11px]">
                <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                  <Activity className="h-3.5 w-3.5 text-slate-400" />
                  Ring-Down Envelope
                </span>
                <span className="font-mono font-semibold text-slate-800 tabular-nums">
                  {liveReadout.settled ? 'Settled (<5%)' : `${liveReadout.envPct.toFixed(0)}% amp`}
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className={`h-full rounded-full transition-all duration-75 ${palette.barFill}`}
                  style={{ width: `${Math.max(2, liveReadout.envPct)}%` }}
                />
              </div>
            </div>

            {/* Fundamental Mode Shape Bar Breakdown (5F down to 1F) */}
            <div className="rounded-xl border border-slate-200/70 bg-white p-3">
              <div className="mb-2 flex items-center justify-between text-[11px]">
                <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                  <Gauge className="h-3.5 w-3.5 text-slate-400" />
                  1st-Mode Shape Profile (φᵢ)
                </span>
                <span className="font-mono text-[10px] text-slate-400">sin(π·i/10)</span>
              </div>
              <div className="space-y-1.5">
                {[5, 4, 3, 2, 1].map((floorNum) => {
                  const phi = PHI[floorNum - 1];
                  const isRoof = floorNum === 5;
                  return (
                    <div key={floorNum} className="flex items-center gap-2 text-[11px]">
                      <span
                        className={`w-10 shrink-0 font-mono font-semibold ${isRoof ? 'text-slate-900' : 'text-slate-500'
                          }`}
                      >
                        {isRoof ? '5F ★' : `${floorNum}F`}
                      </span>
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={`h-full rounded-full ${isRoof ? palette.barFill : 'bg-slate-400'
                            }`}
                          style={{ width: `${phi * 100}%` }}
                        />
                      </div>
                      <span className="w-10 text-right font-mono text-[10px] text-slate-600 tabular-nums">
                        {phi.toFixed(2)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <p className="text-[11px] leading-relaxed text-slate-500">
            Faint dashed ghost silhouettes trace recent peak sway reversals so you can visually watch the building's oscillation amplitude decay toward the neutral centerline.
          </p>
        </div>
      </div>
    </section>
  );
}
