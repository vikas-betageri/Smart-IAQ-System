import React from 'react';
import {
  AlertCircle,
  ArrowRight,
  Bell,
  Clock,
  HelpCircle,
  Plus,
  RefreshCw,
  WifiOff,
} from 'lucide-react';
import { formatFullTimestamp, formatMetricValue, formatTimestamp, getMetricSuggestion } from '../lib/format.js';
import { useI18n } from '../lib/i18n.js';
import { EmptyState, ErrorBanner, FreshnessLabel, LoadingSkeleton, StatusLabel } from './SharedUI.jsx';

function Sparkline({ points, metricStatus }) {
  if (!points || points.length < 2) return null;
  const values = points.map((p) => p.v);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const w = 160;
  const h = 36;
  const pad = 3;

  const coords = points.map((p, idx) => {
    const x = pad + (idx / (points.length - 1)) * (w - pad * 2);
    const y = h - pad - ((p.v - min) / range) * (h - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const strokeColor =
    metricStatus === 'High'
      ? '#DC2626'
      : metricStatus === 'Elevated'
        ? '#D97706'
        : '#10B981';

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-9 overflow-visible" aria-hidden="true">
      <polyline
        fill="none"
        stroke={strokeColor}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={coords.join(' ')}
      />
    </svg>
  );
}

export function DashboardView({
  user,
  devices,
  selectedDevice,
  latestPayload,
  alerts,
  loading,
  error,
  onRetry,
  onSelectDevice,
  onOpenPairModal,
  onNavigate,
  onOpenHistoryMetric,
  timezone,
}) {
  const { t, language } = useI18n();

  if (loading && !latestPayload && devices.length > 0) {
    return <LoadingSkeleton rows={2} />;
  }

  if (!loading && devices.length === 0) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-zinc-100">
            {t('dashboard.welcome')}, {user?.name?.split(' ')[0] || ''}
          </h1>
          <p className="text-sm text-slate-600 dark:text-zinc-400 mt-1">{t('dashboard.pairPrompt')}</p>
        </div>
        <EmptyState
          icon={Plus}
          title={t('dashboard.noMonitorTitle')}
          description={t('dashboard.noMonitorDesc')}
          actionLabel={t('dashboard.addMonitor')}
          onAction={onOpenPairModal}
        />
      </div>
    );
  }

  const device = latestPayload?.device || selectedDevice;
  const sparklines = latestPayload?.sparklines || {};
  const deviceAlerts = alerts.filter(
    (a) => a.deviceId === device?.deviceId && (a.state === 'active' || a.state === 'acknowledged')
  );

  const freshness = device?.freshness || 'offline';
  const metrics = device?.metrics || null;

  let summaryHeadline = t('dashboard.summaryPending');
  let summaryTone = 'neutral';
  if (freshness === 'offline') {
    summaryHeadline = t('dashboard.summaryOffline');
    summaryTone = 'offline';
  } else if (freshness === 'pending_first_reading') {
    summaryHeadline = t('dashboard.summaryPending');
    summaryTone = 'neutral';
  } else if (metrics) {
    const statuses = [metrics.pm25?.status, metrics.voc?.status, metrics.co2?.status];
    if (statuses.includes('High')) {
      summaryHeadline = t('dashboard.summaryHigh');
      summaryTone = 'high';
    } else if (statuses.includes('Elevated')) {
      summaryHeadline = t('dashboard.summaryElevated');
      summaryTone = 'elevated';
    } else if (statuses.every((s) => s === 'Normal')) {
      summaryHeadline = t('dashboard.summaryNormal');
      summaryTone = 'normal';
    } else {
      summaryHeadline = t('dashboard.summaryPartial');
      summaryTone = 'neutral';
    }
  }

  return (
    <div className="space-y-6">
      {error && <ErrorBanner message={error} onRetry={onRetry} />}

      {/* Top Greeting & Device Context */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-zinc-100 truncate">
            {device?.friendlyName || t('nav.dashboard')}
          </h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-500 dark:text-zinc-400">
            <span>{user?.name}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">{device?.serialMasked}</span>
            <span aria-hidden="true">·</span>
            <FreshnessLabel freshness={freshness} lastSeenAt={device?.lastSeenAt} />
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
          {devices.length > 1 && (
            <div className="min-w-0 flex-1 sm:flex-initial">
              <label htmlFor="dashboard-device-select" className="sr-only">
                {t('history.monitor')}
              </label>
              <select
                id="dashboard-device-select"
                value={device?.deviceId || ''}
                onChange={(e) => onSelectDevice(e.target.value)}
                className="w-full sm:w-48 min-h-[44px] px-3 py-2 text-sm font-medium bg-white dark:bg-[#141416] border border-slate-300 dark:border-[#2C2C31] rounded-lg text-slate-900 dark:text-zinc-100"
              >
                {devices.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.friendlyName}
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            type="button"
            onClick={onRetry}
            aria-label={t('dashboard.refresh')}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[44px] text-sm font-medium text-slate-700 dark:text-zinc-200 bg-white dark:bg-[#141416] border border-slate-300 dark:border-[#2C2C31] hover:bg-slate-50 dark:hover:bg-[#1E1E22] rounded-lg transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{t('dashboard.refresh')}</span>
          </button>
        </div>
      </div>

      {/* Freshness / Stale / Offline / Neutral Summary Notice */}
      <div
        className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          summaryTone === 'offline' || summaryTone === 'high'
            ? 'bg-red-50 dark:bg-red-950/45 border-red-200 dark:border-red-900/80 text-red-900 dark:text-red-200'
            : summaryTone === 'elevated' || freshness === 'stale'
              ? 'bg-amber-50 dark:bg-amber-950/45 border-amber-200 dark:border-amber-900/80 text-amber-900 dark:text-amber-200'
              : 'bg-white dark:bg-[#121214] border-slate-200 dark:border-[#242428] text-slate-800 dark:text-zinc-200'
        }`}
      >
        <div className="flex items-start gap-3">
          {freshness === 'offline' ? (
            <WifiOff className="w-5 h-5 text-red-700 dark:text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
          ) : freshness === 'stale' ? (
            <Clock className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
          ) : (
            <AlertCircle
              className={`w-5 h-5 shrink-0 mt-0.5 ${
                summaryTone === 'high'
                  ? 'text-red-700 dark:text-red-400'
                  : summaryTone === 'elevated'
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-[#0F6B52] dark:text-emerald-400'
              }`}
              aria-hidden="true"
            />
          )}
          <div className="space-y-0.5">
            <div className="text-sm font-semibold">{summaryHeadline}</div>
            <div className="text-xs opacity-85 font-mono-num">
              {device?.lastSeenAt ? formatFullTimestamp(device.lastSeenAt, timezone, language) : t('dashboard.noReading')}
            </div>
          </div>
        </div>
        {(freshness === 'offline' || freshness === 'stale' || freshness === 'pending_first_reading') && (
          <button
            type="button"
            onClick={() => onNavigate('help')}
            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-medium bg-white/90 dark:bg-[#18181B]/90 hover:bg-white dark:hover:bg-[#232327] border border-current/20 rounded-lg whitespace-nowrap shrink-0 self-start sm:self-center"
          >
            <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t('dashboard.troubleshooting')}</span>
          </button>
        )}
      </div>

      {/* Active Alert Summary Banner */}
      {deviceAlerts.length > 0 && (
        <div className="p-4 rounded-xl bg-white dark:bg-[#121214] border border-amber-300 dark:border-amber-800/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <Bell className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <div className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                {deviceAlerts.length} · {t('alerts.active')} ({device.friendlyName})
              </div>
              <div className="text-xs text-slate-600 dark:text-zinc-400 font-mono-num">
                {deviceAlerts
                  .map((a) => `${a.metricLabel}: ${a.observedValue} ${a.unit} (> ${a.threshold} ${a.unit})`)
                  .join(' · ')}
              </div>
              <div className="text-xs text-[#0F6B52] dark:text-emerald-300 leading-relaxed pt-0.5">
                {deviceAlerts
                  .map((a) => `${a.metricLabel}: ${getMetricSuggestion(t, a.metric).summary}`)
                  .join(' ')}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('alerts')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs font-medium text-slate-900 dark:text-zinc-100 bg-slate-100 dark:bg-[#1B1B1E] hover:bg-slate-200 dark:hover:bg-[#232327] rounded-lg whitespace-nowrap shrink-0 self-start sm:self-center"
          >
            <span>{t('dashboard.reviewAlerts')}</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Main Three Metric Cards */}
      {freshness === 'pending_first_reading' ? (
        <EmptyState
          icon={Clock}
          title={t('dashboard.waitingTitle')}
          description={t('dashboard.waitingDesc')}
          actionLabel={t('dashboard.viewSetupHelp')}
          onAction={() => onNavigate('help')}
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[
            { key: 'pm25', sparkKey: 'pm25', title: 'PM2.5', subtitle: t('dashboard.pmSub') },
            {
              key: 'voc',
              sparkKey: 'voc',
              title: metrics?.voc?.label || device?.vocLabel || 'VOC',
              subtitle: device?.vocMode === 'voc' ? t('dashboard.vocSubPpb') : t('dashboard.vocSubIndex'),
            },
            { key: 'co2', sparkKey: 'co2', title: 'CO₂', subtitle: t('dashboard.co2Sub') },
          ].map((card) => {
            const m = metrics?.[card.key];
            const isOffline = freshness === 'offline';
            const displayVal = isOffline || !m || m.value === null ? '—' : formatMetricValue(m.value, m.precision);
            const displayUnit = m?.unit || (card.key === 'pm25' ? 'µg/m³' : card.key === 'co2' ? 'ppm' : device?.vocUnit || 'Index');
            const status = isOffline ? 'Unknown' : m?.status || 'Unavailable';

            return (
              <div
                key={card.key}
                className="bg-white dark:bg-[#121214] border border-slate-200 dark:border-[#242428] rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-zinc-100">{card.title}</h2>
                    <p className="text-xs text-slate-500 dark:text-zinc-400">{card.subtitle}</p>
                  </div>
                  <StatusLabel status={status} />
                </div>

                <div className="flex items-baseline gap-2">
                  <span className="font-mono-num text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 dark:text-zinc-50">
                    {displayVal}
                  </span>
                  <span className="text-sm font-medium text-slate-500 dark:text-zinc-400">{displayUnit}</span>
                </div>

                {!isOffline && sparklines[card.sparkKey]?.length >= 2 && (
                  <div className="pt-1">
                    <Sparkline points={sparklines[card.sparkKey]} metricStatus={status} />
                  </div>
                )}

                <div className="pt-3 border-t border-slate-100 dark:border-[#222226] flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-zinc-400">
                  <span className="font-mono-num truncate">
                    {isOffline
                      ? t('dashboard.offlineLabel')
                      : device?.lastSeenAt
                        ? formatTimestamp(device.lastSeenAt, timezone, language)
                        : t('dashboard.noReading')}
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenHistoryMetric(device.deviceId, m?.key || card.key)}
                    className="font-medium text-[#0F6B52] dark:text-emerald-400 hover:underline py-1 whitespace-nowrap shrink-0"
                  >
                    {t('dashboard.historyLink')}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Calm non-medical disclosure */}
      <div className="bg-white dark:bg-[#121214] border border-slate-200 dark:border-[#242428] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600 dark:text-zinc-400">
        <p className="leading-relaxed">{t('dashboard.disclosure')}</p>
        <button
          type="button"
          onClick={() => onNavigate('help')}
          className="font-medium text-[#0F6B52] dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0 self-start sm:self-center"
        >
          {t('dashboard.howToInterpret')}
        </button>
      </div>
    </div>
  );
}
