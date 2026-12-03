export function formatRelativeTime(isoString, nowMs = Date.now()) {
  if (!isoString) return 'Just now';
  const diffSec = Math.max(0, Math.round((nowMs - new Date(isoString).getTime()) / 1000));
  if (diffSec < 5) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ${mins % 60}m ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ${hrs % 24}h ago`;
}

export function formatTimestamp(isoString) {
  if (!isoString) return '—';
  const d = new Date(isoString);
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatShortTime(isoString, range = '24h') {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (range === '7d') {
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }
  return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

export function getVibrationIntensity(peakAccelG = 0) {
  if (peakAccelG >= 0.012) {
    return {
      label: 'Tremor',
      badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
      dotClass: 'bg-rose-500',
      description: 'Perceptible roof-level seismic or strong impulse motion',
    };
  }
  if (peakAccelG >= 0.004) {
    return {
      label: 'Micro-sway',
      badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
      dotClass: 'bg-amber-500',
      description: 'Light wind gust or ambient building sway activity',
    };
  }
  return {
    label: 'Calm',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dotClass: 'bg-emerald-500',
    description: 'Quiet ambient background vibration',
  };
}

export function getStatusTheme(status) {
  switch (status) {
    case 'ANOMALY':
      return {
        label: 'Structural Anomaly',
        shortLabel: 'Anomaly',
        bannerBg: 'bg-rose-50/90 border-rose-200',
        accentBar: 'bg-rose-500',
        iconBg: 'bg-rose-100 text-rose-700',
        titleText: 'text-rose-950',
        bodyText: 'text-rose-900/90',
        pillClass: 'bg-rose-100 text-rose-800 border-rose-200',
        strokeColor: '#e11d48',
      };
    case 'ELEVATED':
      return {
        label: 'Elevated Sway',
        shortLabel: 'Elevated',
        bannerBg: 'bg-amber-50/90 border-amber-200',
        accentBar: 'bg-amber-500',
        iconBg: 'bg-amber-100 text-amber-700',
        titleText: 'text-amber-950',
        bodyText: 'text-amber-900/90',
        pillClass: 'bg-amber-100 text-amber-800 border-amber-200',
        strokeColor: '#d97706',
      };
    default:
      return {
        label: 'Normal / Stable',
        shortLabel: 'Normal',
        bannerBg: 'bg-emerald-50/80 border-emerald-200',
        accentBar: 'bg-emerald-500',
        iconBg: 'bg-emerald-100 text-emerald-700',
        titleText: 'text-emerald-950',
        bodyText: 'text-emerald-900/85',
        pillClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
        strokeColor: '#059669',
      };
  }
}

export function formatUtcClock(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatUtcRange(startIso, endIso) {
  if (!startIso || !endIso) return '—';
  const s = new Date(startIso);
  const e = new Date(endIso);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return `${startIso} → ${endIso}`;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const sameDay =
    s.getUTCFullYear() === e.getUTCFullYear() &&
    s.getUTCMonth() === e.getUTCMonth() &&
    s.getUTCDate() === e.getUTCDate();
  const sDate = `${months[s.getUTCMonth()]} ${s.getUTCDate()}`;
  const eDate = `${months[e.getUTCMonth()]} ${e.getUTCDate()}`;
  if (sameDay) {
    return `${sDate}, ${formatUtcClock(startIso)}–${formatUtcClock(endIso)} UTC`;
  }
  return `${sDate} ${formatUtcClock(startIso)} → ${eDate} ${formatUtcClock(endIso)} UTC`;
}

export function formatEventType(eventType) {
  const map = {
    AMBIENT_CHECK: 'Routine Ambient Check',
    BASELINE_CALIBRATION: 'Baseline Calibration',
    WIND_SWAY: 'Wind-Induced Sway',
    MICRO_TREMOR: 'Micro-Tremor',
    ELEVATED_SWAY: 'Elevated Roof Sway',
    SEISMIC_TRIGGER: 'Seismic Trigger',
    SIMULATED_TREMOR: 'Simulated Tremor',
    SIMULATED_ANOMALY_TREMOR: 'Simulated Anomaly',
    WINDOW_SEARCH_EVENT: 'Searched Window Event',
  };
  return map[eventType] || eventType.replace(/_/g, ' ');
}
