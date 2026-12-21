import React, { useState } from 'react';
import { AlertCircle, AlertTriangle, Bell, Check, CheckCircle2, Mail, Send, Smartphone, Wind } from 'lucide-react';
import { api } from '../lib/api.js';
import { formatFullTimestamp, getMetricSuggestion } from '../lib/format.js';
import { useI18n } from '../lib/i18n.js';
import { EmptyState, ErrorBanner } from './SharedUI.jsx';

export function AlertsView({ alerts, user, onAlertsChanged, onPreferencesUpdated, timezone, onNavigate, pushState }) {
  const { t, language } = useI18n();
  const [filter, setFilter] = useState('all');
  const [selectedId, setSelectedId] = useState(alerts[0]?.id || null);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');
  const [savingPref, setSavingPref] = useState(false);

  const filtered = alerts.filter((a) => {
    if (filter === 'active') return a.state === 'active' || a.state === 'acknowledged';
    if (filter === 'resolved') return a.state === 'resolved';
    return true;
  });

  const selectedAlert = filtered.find((a) => a.id === selectedId) || filtered[0] || null;

  const handleMarkRead = async (alertId) => {
    setBusyId(alertId);
    setError('');
    try {
      await api.patch(`/alerts/${encodeURIComponent(alertId)}/read`, {});
      onAlertsChanged();
    } catch (err) {
      setError(err.message || 'Could not mark alert as read.');
    } finally {
      setBusyId(null);
    }
  };

  const handleAcknowledge = async (alertId) => {
    setBusyId(alertId);
    setError('');
    try {
      await api.patch(`/alerts/${encodeURIComponent(alertId)}/acknowledge`, {});
      onAlertsChanged();
    } catch (err) {
      setError(err.message || 'Could not acknowledge alert.');
    } finally {
      setBusyId(null);
    }
  };

  const toggleChannel = async (channelKey, nextVal) => {
    setSavingPref(true);
    setError('');
    try {
      const res = await api.patch('/preferences', { [channelKey]: nextVal });
      onPreferencesUpdated(res.preferences);
    } catch (err) {
      setError(err.message || 'Could not update notification preferences.');
    } finally {
      setSavingPref(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-zinc-100">{t('alerts.title')}</h1>
          <p className="text-sm text-slate-600 dark:text-zinc-400 mt-0.5">{t('alerts.subtitle')}</p>
        </div>

        <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-[#1B1B1E] rounded-lg self-start sm:self-center" role="group" aria-label="Filter alerts">
          {[
            { key: 'all', label: t('alerts.all') },
            { key: 'active', label: t('alerts.active') },
            { key: 'resolved', label: t('alerts.resolved') },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilter(tab.key)}
              className={`px-3 py-1.5 min-h-[36px] text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                filter === tab.key
                  ? 'bg-white dark:bg-[#111113] text-slate-900 dark:text-zinc-100 shadow-sm'
                  : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Notification Channel Preferences */}
      <div className="bg-white dark:bg-[#121214] border border-slate-200 dark:border-[#242428] rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-0.5">
          <div className="text-sm font-semibold text-slate-900 dark:text-zinc-100">{t('alerts.channelsTitle')}</div>
          <div className="text-xs text-slate-500 dark:text-zinc-400">{t('alerts.channelsSub')}</div>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <label className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-zinc-200 cursor-pointer min-h-[40px]">
            <input
              type="checkbox"
              disabled={savingPref}
              checked={user?.preferences?.inAppAlerts !== false}
              onChange={(e) => toggleChannel('inAppAlerts', e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 dark:border-zinc-600 text-[#0F6B52]"
            />
            <span>{t('alerts.inAppLabel')}</span>
          </label>
          <label className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-zinc-200 cursor-pointer min-h-[40px]">
            <input
              type="checkbox"
              disabled={savingPref}
              checked={Boolean(user?.preferences?.emailAlerts)}
              onChange={(e) => toggleChannel('emailAlerts', e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 dark:border-zinc-600 text-[#0F6B52]"
            />
            <Mail className="w-3.5 h-3.5 text-slate-500 dark:text-zinc-400" aria-hidden="true" />
            <span>{t('alerts.emailLabel')}</span>
          </label>
          {pushState && (
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-zinc-200 cursor-pointer min-h-[40px]">
                <input
                  type="checkbox"
                  disabled={pushState.busy || !pushState.notificationsSupported}
                  checked={pushState.isEnabled}
                  onChange={(e) =>
                    e.target.checked
                      ? pushState.enableMobileNotifications()
                      : pushState.disableMobileNotifications()
                  }
                  className="w-4 h-4 rounded border-slate-300 dark:border-zinc-600 text-[#0F6B52]"
                />
                <Smartphone className="w-3.5 h-3.5 text-slate-500 dark:text-zinc-400" aria-hidden="true" />
                <span>{t('pwa.pushTitle')}</span>
              </label>
              {pushState.isEnabled && (
                <button
                  type="button"
                  disabled={pushState.busy}
                  onClick={pushState.sendTestNotification}
                  className="inline-flex items-center gap-1 px-2.5 py-1 min-h-[32px] text-xs font-medium text-[#0F6B52] dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 rounded-md hover:bg-emerald-100 dark:hover:bg-emerald-950/80"
                >
                  <Send className="w-3 h-3" aria-hidden="true" />
                  <span>{t('pwa.testPush')}</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {pushState?.error && <ErrorBanner message={pushState.error} />}
      {pushState?.statusMsg && !pushState?.error && (
        <div role="status" className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/45 border border-emerald-200 dark:border-emerald-900/80 text-xs text-emerald-800 dark:text-emerald-200">
          {pushState.statusMsg}
        </div>
      )}

      {error && <ErrorBanner message={error} />}

      {filtered.length === 0 ? (
        <EmptyState
          icon={Bell}
          title={filter === 'active' ? t('alerts.noActiveTitle') : t('alerts.noAlertsTitle')}
          description={t('alerts.noAlertsDesc')}
          actionLabel={t('alerts.adjustThresholds')}
          onAction={() => onNavigate('devices')}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Alert List */}
          <div className="lg:col-span-6 space-y-2.5">
            {filtered.map((a) => {
              const isSelected = selectedAlert?.id === a.id;
              const isResolved = a.state === 'resolved';
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setSelectedId(a.id)}
                  className={`w-full text-left p-4 rounded-xl border transition-colors ${
                    isSelected
                      ? 'bg-white dark:bg-[#121214] border-[#0F6B52] dark:border-emerald-500 ring-1 ring-[#0F6B52]/20 dark:ring-emerald-500/20'
                      : 'bg-white dark:bg-[#121214] border-slate-200 dark:border-[#242428] hover:border-slate-300 dark:hover:border-[#34343A]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      {isResolved ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                      ) : a.severity === 'high' ? (
                        <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
                      ) : (
                        <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                      )}
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-slate-900 dark:text-zinc-100 truncate">
                            {a.deviceName} · {a.metricLabel}
                          </span>
                          {!a.read && (
                            <span className="text-[11px] font-semibold text-[#0F6B52] dark:text-emerald-400">{t('alerts.unread')}</span>
                          )}
                        </div>
                        <div className="text-xs text-slate-600 dark:text-zinc-400 font-mono-num">
                          {a.observedValue} {a.unit} ({'>'} {a.threshold} {a.unit})
                        </div>
                        {!isResolved && (
                          <div className="text-xs text-[#0F6B52] dark:text-emerald-300 leading-snug line-clamp-2">
                            {getMetricSuggestion(t, a.metric).summary}
                          </div>
                        )}
                        <div className="text-xs text-slate-500 dark:text-zinc-400">
                          {formatFullTimestamp(a.openedAt, timezone, language)}
                        </div>
                      </div>
                    </div>

                    <span
                      className={`text-xs font-medium px-2 py-0.5 rounded-md border whitespace-nowrap shrink-0 ${
                        isResolved
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-950/50 dark:border-emerald-800/70 dark:text-emerald-300'
                          : a.state === 'acknowledged'
                            ? 'bg-slate-100 border-slate-300 text-slate-700 dark:bg-[#1B1B1E] dark:border-[#2C2C31] dark:text-zinc-300'
                            : 'bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-950/50 dark:border-amber-800/70 dark:text-amber-300'
                      }`}
                    >
                      {isResolved ? t('alerts.resolved') : a.state === 'acknowledged' ? t('alerts.acknowledged') : t('alerts.active')}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Alert Detail Panel */}
          {selectedAlert && (
            <div className="lg:col-span-6 bg-white dark:bg-[#121214] border border-slate-200 dark:border-[#242428] rounded-xl p-5 sm:p-6 space-y-5">
              <div className="pb-4 border-b border-slate-100 dark:border-[#222226] space-y-1">
                <div className="text-xs text-slate-500 dark:text-zinc-400">
                  {selectedAlert.deviceName} · {selectedAlert.severity === 'high' ? t('status.High') : t('status.Elevated')}
                </div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-zinc-100">
                  {selectedAlert.metricLabel} {'>'} {selectedAlert.threshold} {selectedAlert.unit}
                </h2>
              </div>

              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <div className="text-xs text-slate-500 dark:text-zinc-400">{t('alerts.latestObserved')}</div>
                  <div className="font-mono-num font-semibold text-slate-900 dark:text-zinc-100 mt-0.5">
                    {selectedAlert.observedValue} {selectedAlert.unit}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-zinc-400">{t('alerts.peakObserved')}</div>
                  <div className="font-mono-num font-semibold text-slate-900 dark:text-zinc-100 mt-0.5">
                    {selectedAlert.peakValue} {selectedAlert.unit}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-zinc-400">{t('alerts.openedAt')}</div>
                  <div className="font-mono-num text-xs text-slate-700 dark:text-zinc-300 mt-0.5">
                    {formatFullTimestamp(selectedAlert.openedAt, timezone, language)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-zinc-400">{t('alerts.duration')}</div>
                  <div className="font-mono-num text-xs text-slate-700 dark:text-zinc-300 mt-0.5">
                    {selectedAlert.durationMinutes} min
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-zinc-400">{t('alerts.recoveryBoundary')}</div>
                  <div className="font-mono-num text-xs text-slate-700 dark:text-zinc-300 mt-0.5">
                    ≤ {selectedAlert.recoveryThreshold} {selectedAlert.unit}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-zinc-400">{t('alerts.resolution')}</div>
                  <div className="font-mono-num text-xs text-slate-700 dark:text-zinc-300 mt-0.5">
                    {selectedAlert.resolvedAt
                      ? formatFullTimestamp(selectedAlert.resolvedAt, timezone, language)
                      : t('alerts.stillActive')}
                  </div>
                </div>
              </div>

              {(() => {
                const suggestion = getMetricSuggestion(t, selectedAlert.metric);
                const isResolved = selectedAlert.state === 'resolved';
                return (
                  <div className="p-4 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/80 dark:border-emerald-900/60 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-[#0F6B52] dark:text-emerald-300">
                        <Wind className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>{isResolved ? t('suggestions.resolvedTitle') : t('suggestions.title')}</span>
                      </div>
                      <span className="font-mono-num text-[11px] font-medium text-emerald-800 dark:text-emerald-300 whitespace-nowrap">
                        {t('suggestions.targetPrefix')} ≤ {selectedAlert.recoveryThreshold} {selectedAlert.unit}
                      </span>
                    </div>
                    <ul className="space-y-1.5 text-xs text-slate-700 dark:text-zinc-200 leading-relaxed list-disc pl-4">
                      {suggestion.steps.map((step, idx) => (
                        <li key={idx}>{step}</li>
                      ))}
                    </ul>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400">{t('suggestions.note')}</p>
                  </div>
                );
              })()}

              {selectedAlert.notificationDelivery?.length > 0 && (
                <div className="pt-4 border-t border-slate-100 dark:border-[#222226] space-y-2">
                  <div className="text-xs font-medium text-slate-500 dark:text-zinc-400">{t('alerts.deliveryLog')}</div>
                  <div className="space-y-1.5">
                    {selectedAlert.notificationDelivery.map((entry, idx) => (
                      <div key={idx} className="flex items-center justify-between text-xs text-slate-600 dark:text-zinc-300">
                        <span className="capitalize">{entry.channel.replace('_', '-')}</span>
                        <span className="font-mono-num text-slate-500 dark:text-zinc-400">{entry.status.replace(/_/g, ' ')}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-4 border-t border-slate-100 dark:border-[#222226] space-y-3">
                <div className="flex flex-wrap gap-2.5">
                  {!selectedAlert.read && (
                    <button
                      type="button"
                      disabled={busyId === selectedAlert.id}
                      onClick={() => handleMarkRead(selectedAlert.id)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[42px] text-xs font-medium text-slate-700 dark:text-zinc-200 bg-white dark:bg-[#1B1B1E] border border-slate-300 dark:border-[#2C2C31] hover:bg-slate-50 dark:hover:bg-[#232327] rounded-lg"
                    >
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t('alerts.markRead')}</span>
                    </button>
                  )}
                  {selectedAlert.state === 'active' && (
                    <button
                      type="button"
                      disabled={busyId === selectedAlert.id}
                      onClick={() => handleAcknowledge(selectedAlert.id)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[42px] text-xs font-medium text-white bg-[#0F6B52] hover:bg-[#0B533F] rounded-lg"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t('alerts.acknowledge')}</span>
                    </button>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-zinc-400 leading-relaxed">{t('alerts.ackNote')}</p>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
