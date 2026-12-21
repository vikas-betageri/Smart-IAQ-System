// Formatting and status presentation helpers ensuring consistent precision, units, and accessible status labels.

export function formatMetricValue(value, precision = 0) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  return Number(value).toFixed(precision);
}

export function formatTimestamp(isoString, timezone = 'UTC', locale = undefined) {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat(locale || undefined, {
      timeZone: timezone === 'browser' ? undefined : timezone,
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return date.toLocaleString();
  }
}

export function formatFullTimestamp(isoString, timezone = 'UTC', locale = undefined) {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat(locale || undefined, {
      timeZone: timezone === 'browser' ? undefined : timezone,
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(date);
  } catch {
    return date.toLocaleString();
  }
}

export function formatRelativeAge(isoString) {
  if (!isoString) return '—';
  const diffMs = Date.now() - new Date(isoString).getTime();
  if (Number.isNaN(diffMs)) return '—';
  if (diffMs < 60 * 1000) return '<1m';
  const mins = Math.floor(diffMs / 60000);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.floor(hrs / 24);
  return `${days}d`;
}

export const METRIC_STATUS_STYLES = {
  Normal: {
    label: 'Normal',
    textClass: 'text-emerald-700 dark:text-emerald-300',
    bgClass: 'bg-emerald-50 border-emerald-200 dark:bg-emerald-950/60 dark:border-emerald-800/80',
    iconName: 'check',
  },
  Elevated: {
    label: 'Elevated',
    textClass: 'text-amber-700 dark:text-amber-300',
    bgClass: 'bg-amber-50 border-amber-200 dark:bg-amber-950/60 dark:border-amber-800/80',
    iconName: 'alert',
  },
  High: {
    label: 'High',
    textClass: 'text-red-700 dark:text-red-300',
    bgClass: 'bg-red-50 border-red-200 dark:bg-red-950/60 dark:border-red-800/80',
    iconName: 'warning',
  },
  Suspect: {
    label: 'Suspect',
    textClass: 'text-slate-700 dark:text-zinc-300',
    bgClass: 'bg-slate-100 border-slate-300 dark:bg-[#1B1B1E] dark:border-[#2C2C31]',
    iconName: 'help',
  },
  Unavailable: {
    label: 'Unavailable',
    textClass: 'text-slate-600 dark:text-zinc-300',
    bgClass: 'bg-slate-100 border-slate-200 dark:bg-[#1B1B1E] dark:border-[#2C2C31]',
    iconName: 'minus',
  },
  Unknown: {
    label: 'Unknown',
    textClass: 'text-slate-600 dark:text-zinc-300',
    bgClass: 'bg-slate-100 border-slate-200 dark:bg-[#1B1B1E] dark:border-[#2C2C31]',
    iconName: 'minus',
  },
};

export const FRESHNESS_META = {
  online: {
    label: 'Online',
    textClass: 'text-emerald-700 dark:text-emerald-300',
    bgClass: 'bg-emerald-50 border-emerald-200 dark:bg-emerald-950/50 dark:border-emerald-800/70',
  },
  stale: {
    label: 'Stale',
    textClass: 'text-amber-700 dark:text-amber-300',
    bgClass: 'bg-amber-50 border-amber-200 dark:bg-amber-950/50 dark:border-amber-800/70',
  },
  offline: {
    label: 'Offline',
    textClass: 'text-red-700 dark:text-red-300',
    bgClass: 'bg-red-50 border-red-200 dark:bg-red-950/50 dark:border-red-800/70',
  },
  pending_first_reading: {
    label: 'Waiting for first reading',
    textClass: 'text-slate-700 dark:text-zinc-300',
    bgClass: 'bg-slate-100 border-slate-200 dark:bg-[#1B1B1E] dark:border-[#2C2C31]',
  },
  disabled: {
    label: 'Disabled',
    textClass: 'text-slate-600 dark:text-zinc-400',
    bgClass: 'bg-slate-100 border-slate-200 dark:bg-[#1B1B1E] dark:border-[#2C2C31]',
  },
};

export function getMetricSuggestion(t, metric) {
  const key = metric === 'voc' || metric === 'vocIndex' ? 'voc' : metric === 'co2' ? 'co2' : 'pm25';
  return {
    summary: t(`suggestions.${key}.summary`),
    steps: [
      t(`suggestions.${key}.step1`),
      t(`suggestions.${key}.step2`),
      t(`suggestions.${key}.step3`),
    ],
  };
}

