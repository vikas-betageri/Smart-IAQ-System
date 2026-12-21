import React, { useCallback, useEffect, useState } from 'react';
import { Activity, Bell, Cpu, RefreshCw, Users } from 'lucide-react';
import { api } from '../lib/api.js';
import { EmptyState, ErrorBanner, LoadingSkeleton } from './SharedUI.jsx';

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
}

function formatMetric(value, unit) {
  return typeof value === 'number' ? `${value}${unit ? ` ${unit}` : ''}` : '—';
}

export function AdminDashboardView() {
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setOverview(await api.get('/admin/overview'));
    } catch (err) {
      setError(err.message || 'Could not load the admin dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const stats = overview?.stats;
  const statCards = stats
    ? [
        { label: 'Customers', value: stats.customers, icon: Users },
        { label: 'Monitors', value: stats.devices, icon: Cpu },
        { label: 'Paired monitors', value: stats.pairedDevices, icon: Activity },
        { label: 'Readings stored', value: stats.readings, icon: Activity },
        { label: 'Active alerts', value: stats.activeAlerts, icon: Bell },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#0F6B52] dark:text-emerald-400">Administration</p>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-zinc-100 mt-1">
            Admin dashboard
          </h1>
          <p className="text-sm text-slate-600 dark:text-zinc-400 mt-1">Live account, monitor, and telemetry overview.</p>
        </div>
        <button
          type="button"
          onClick={loadOverview}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 px-3.5 py-2 min-h-[44px] text-sm font-medium text-slate-700 dark:text-zinc-200 bg-white dark:bg-[#141416] border border-slate-300 dark:border-[#2C2C31] hover:bg-slate-50 dark:hover:bg-[#1E1E22] rounded-lg transition-colors disabled:opacity-60"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Refresh</span>
        </button>
      </div>

      <ErrorBanner message={error} onRetry={loadOverview} />

      {loading && !overview ? (
        <LoadingSkeleton rows={2} />
      ) : (
        <>
          {statCards.length > 0 && (
            <section aria-label="Platform statistics" className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3 sm:gap-4">
              {statCards.map(({ label, value, icon: Icon }) => (
                <article
                  key={label}
                  className="bg-white dark:bg-[#121214] border border-slate-200 dark:border-[#242428] rounded-xl p-4 sm:p-5"
                >
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400">{label}</p>
                    <Icon className="w-4 h-4 shrink-0 text-[#0F6B52] dark:text-emerald-400" aria-hidden="true" />
                  </div>
                  <p className="font-mono-num text-2xl sm:text-3xl font-semibold text-slate-900 dark:text-zinc-100 mt-3">{value}</p>
                </article>
              ))}
            </section>
          )}

          <section className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <div className="bg-white dark:bg-[#121214] border border-slate-200 dark:border-[#242428] rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 dark:border-[#222226]">
                <h2 className="font-semibold text-slate-900 dark:text-zinc-100">Recent customers</h2>
              </div>
              {overview?.recentCustomers?.length ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="text-xs text-slate-500 dark:text-zinc-400 bg-slate-50 dark:bg-[#18181B]">
                      <tr>
                        <th className="px-5 py-3 font-medium">Name</th>
                        <th className="px-5 py-3 font-medium">Email</th>
                        <th className="px-5 py-3 font-medium whitespace-nowrap">Joined</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-[#222226]">
                      {overview.recentCustomers.map((customer) => (
                        <tr key={customer.id}>
                          <td className="px-5 py-3 font-medium text-slate-900 dark:text-zinc-100 whitespace-nowrap">{customer.name}</td>
                          <td className="px-5 py-3 text-slate-600 dark:text-zinc-400">{customer.email}</td>
                          <td className="px-5 py-3 text-slate-500 dark:text-zinc-400 whitespace-nowrap">{formatDate(customer.createdAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="p-5 text-sm text-slate-500 dark:text-zinc-400">No customer accounts yet.</div>
              )}
            </div>

            <div className="bg-white dark:bg-[#121214] border border-slate-200 dark:border-[#242428] rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 dark:border-[#222226]">
                <h2 className="font-semibold text-slate-900 dark:text-zinc-100">Latest readings</h2>
              </div>
              {overview?.recentReadings?.length ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="text-xs text-slate-500 dark:text-zinc-400 bg-slate-50 dark:bg-[#18181B]">
                      <tr>
                        <th className="px-5 py-3 font-medium">Monitor</th>
                        <th className="px-5 py-3 font-medium whitespace-nowrap">PM2.5</th>
                        <th className="px-5 py-3 font-medium whitespace-nowrap">VOC</th>
                        <th className="px-5 py-3 font-medium whitespace-nowrap">CO₂</th>
                        <th className="px-5 py-3 font-medium whitespace-nowrap">Received</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-[#222226]">
                      {overview.recentReadings.map((reading, index) => (
                        <tr key={`${reading.deviceId}-${reading.timestamp}-${index}`}>
                          <td className="px-5 py-3 font-medium text-slate-900 dark:text-zinc-100 whitespace-nowrap">{reading.deviceName}</td>
                          <td className="px-5 py-3 text-slate-600 dark:text-zinc-400 whitespace-nowrap">{formatMetric(reading.pm25, 'µg/m³')}</td>
                          <td className="px-5 py-3 text-slate-600 dark:text-zinc-400 whitespace-nowrap">{formatMetric(reading.voc, '')}</td>
                          <td className="px-5 py-3 text-slate-600 dark:text-zinc-400 whitespace-nowrap">{formatMetric(reading.co2, 'ppm')}</td>
                          <td className="px-5 py-3 text-slate-500 dark:text-zinc-400 whitespace-nowrap">{formatDate(reading.timestamp)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="p-5">
                  <EmptyState
                    icon={Activity}
                    title="No readings yet"
                    description="Incoming monitor telemetry will appear here. Demo readings are not generated."
                  />
                </div>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
