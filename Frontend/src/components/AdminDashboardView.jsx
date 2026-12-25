import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Bell,
  Check,
  CircleHelp,
  Copy,
  Cpu,
  Edit3,
  MessageSquare,
  Plus,
  RefreshCw,
  ShieldCheck,
  Star,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
  Users,
  X,
} from 'lucide-react';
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

function StatusPill({ status }) {
  const styles = {
    active: 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-900/70',
    pending_approval: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900/70',
    rejected: 'bg-red-50 text-red-800 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-900/70',
    disabled: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700',
    new: 'bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-900/70',
    reviewed: 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-900/70',
    open: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900/70',
    resolved: 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-900/70',
  };
  const labels = {
    pending_approval: 'Pending',
  };
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${styles[status] || styles.disabled}`}>
      {labels[status] || String(status || '').replace(/_/g, ' ')}
    </span>
  );
}

function ModalShell({ title, onClose, children }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 dark:bg-black/75 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-[#27272B] bg-white dark:bg-[#121214] p-5 sm:p-6 shadow-2xl space-y-4">
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-[#222226]">
          <h3 className="font-display text-lg font-bold text-slate-900 dark:text-zinc-100">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-[#1E1E22]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function AdminDashboardView() {
  const [tab, setTab] = useState('overview'); // 'overview' | 'users' | 'monitors' | 'feedback' | 'support'
  const [overview, setOverview] = useState(null);
  const [users, setUsers] = useState([]);
  const [devices, setDevices] = useState([]);
  const [feedbackItems, setFeedbackItems] = useState([]);
  const [tickets, setTickets] = useState([]);

  const [userFilter, setUserFilter] = useState('all'); // 'all' | 'pending_approval' | 'active' | 'rejected'
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [createdPairing, setCreatedPairing] = useState(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Modals
  const [userModal, setUserModal] = useState(null); // { mode: 'create'|'edit', data }
  const [deviceModal, setDeviceModal] = useState(null); // { mode: 'create'|'edit', data }

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.get('/admin/bootstrap');
      setOverview(data.overview || null);
      setUsers(data.users || []);
      setDevices(data.devices || []);
      setFeedbackItems(data.feedback || []);
      setTickets(data.tickets || []);
    } catch (err) {
      setError(err.message || 'Could not load admin dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const flashNotice = (msg) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 4000);
  };

  // --- User Actions ---
  const handleApproval = async (userId, nextStatus) => {
    setBusy(true);
    setError('');
    try {
      await api.patch(`/admin/users/${encodeURIComponent(userId)}`, { accountStatus: nextStatus });
      flashNotice(nextStatus === 'active' ? 'User approved and can now sign in.' : 'User request rejected.');
      await loadAll();
    } catch (err) {
      setError(err.message || 'Could not update user status.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveUser = async (e) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const payload = {
      name: String(form.get('name') || '').trim(),
      email: String(form.get('email') || '').trim(),
      role: String(form.get('role') || 'customer'),
      accountStatus: String(form.get('accountStatus') || 'active'),
    };
    const password = String(form.get('password') || '');
    if (userModal.mode === 'create' || password) {
      payload.password = password;
    }

    setBusy(true);
    setError('');
    try {
      if (userModal.mode === 'create') {
        await api.post('/admin/users', payload);
        flashNotice('User account created.');
      } else {
        await api.patch(`/admin/users/${encodeURIComponent(userModal.data.id)}`, payload);
        flashNotice('User account updated.');
      }
      setUserModal(null);
      await loadAll();
    } catch (err) {
      setError(err.message || 'Could not save user.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteUser = async (user) => {
    if (!window.confirm(`Delete ${user.name} (${user.email})? Their paired monitors will be unassigned.`)) return;
    setBusy(true);
    setError('');
    try {
      await api.delete(`/admin/users/${encodeURIComponent(user.id)}`);
      flashNotice('User deleted.');
      await loadAll();
    } catch (err) {
      setError(err.message || 'Could not delete user.');
    } finally {
      setBusy(false);
    }
  };

  // --- Monitor Actions ---
  const handleSaveDevice = async (e) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const ownerUserId = String(form.get('ownerUserId') || '');
    const payload = {
      friendlyName: String(form.get('friendlyName') || '').trim(),
      model: String(form.get('model') || 'IAQ-Mini-v1'),
      status: String(form.get('status') || 'active'),
      ownerUserId: ownerUserId || null,
    };

    setBusy(true);
    setError('');
    setCreatedPairing(null);
    try {
      if (deviceModal.mode === 'create') {
        const customId = String(form.get('deviceId') || '').trim();
        if (customId) payload.deviceId = customId;
        const res = await api.post('/admin/devices', payload);
        if (res.pairingCode) {
          setCreatedPairing({ deviceId: res.device.serialNumber, pairingCode: res.pairingCode });
        }
        flashNotice(`Monitor ${res.device.serialNumber} added.`);
      } else {
        await api.patch(`/admin/devices/${encodeURIComponent(deviceModal.data.deviceId)}`, payload);
        flashNotice(`Monitor ${deviceModal.data.serialNumber} updated.`);
      }
      setDeviceModal(null);
      await loadAll();
    } catch (err) {
      setError(err.message || 'Could not save monitor.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteDevice = async (device) => {
    if (!window.confirm(`Delete monitor ${device.serialNumber} (${device.friendlyName}) and ALL its stored readings?`)) return;
    setBusy(true);
    setError('');
    try {
      await api.delete(`/admin/devices/${encodeURIComponent(device.deviceId)}`);
      flashNotice(`Monitor ${device.serialNumber} deleted.`);
      await loadAll();
    } catch (err) {
      setError(err.message || 'Could not delete monitor.');
    } finally {
      setBusy(false);
    }
  };

  // --- Feedback Actions ---
  const handleUpdateFeedback = async (item, nextStatus, adminNote) => {
    setBusy(true);
    setError('');
    try {
      await api.patch(`/admin/feedback/${encodeURIComponent(item.id || item._id)}`, {
        status: nextStatus,
        adminNote,
      });
      flashNotice('Feedback updated.');
      await loadAll();
    } catch (err) {
      setError(err.message || 'Could not update feedback.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteFeedback = async (item) => {
    if (!window.confirm('Delete this feedback entry?')) return;
    setBusy(true);
    setError('');
    try {
      await api.delete(`/admin/feedback/${encodeURIComponent(item.id || item._id)}`);
      flashNotice('Feedback deleted.');
      await loadAll();
    } catch (err) {
      setError(err.message || 'Could not delete feedback.');
    } finally {
      setBusy(false);
    }
  };

  // --- Support Ticket Actions ---
  const handleUpdateTicket = async (ticket, form) => {
    setBusy(true);
    setError('');
    try {
      await api.patch(`/admin/tickets/${encodeURIComponent(ticket._id)}`, {
        status: form.get('status'),
        reply: form.get('reply'),
      });
      flashNotice('Support ticket reply saved.');
      await loadAll();
    } catch (err) {
      setError(err.message || 'Could not update support ticket.');
    } finally {
      setBusy(false);
    }
  };

  const stats = overview?.stats || {};
  const pendingUsers = users.filter((u) => u.accountStatus === 'pending_approval');
  const filteredUsers = userFilter === 'all' ? users : users.filter((u) => u.accountStatus === userFilter);

  const navTabs = [
    { key: 'overview', label: 'Overview', icon: ShieldCheck },
    { key: 'users', label: 'Users', icon: Users, badge: stats.pendingUsers || pendingUsers.length },
    { key: 'monitors', label: 'Monitors', icon: Cpu },
    { key: 'feedback', label: 'Feedback', icon: MessageSquare, badge: stats.newFeedback || 0 },
    { key: 'support', label: 'Support', icon: CircleHelp, badge: stats.openTickets || 0 },
  ];

  const statCards = [
    { label: 'Pending approvals', value: stats.pendingUsers ?? pendingUsers.length, icon: UserCheck, target: 'users', highlight: (stats.pendingUsers ?? pendingUsers.length) > 0 },
    { label: 'Customers', value: stats.customers ?? 0, icon: Users, target: 'users' },
    { label: 'Monitors', value: stats.devices ?? 0, icon: Cpu, target: 'monitors' },
    { label: 'Readings stored', value: stats.readings ?? 0, icon: Activity, target: 'overview' },
    { label: 'New feedback', value: stats.newFeedback ?? 0, icon: MessageSquare, target: 'feedback' },
    { label: 'Open support', value: stats.openTickets ?? 0, icon: CircleHelp, target: 'support' },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#0F6B52] dark:text-emerald-400">Administration</p>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-zinc-100 mt-0.5">
            Admin dashboard
          </h1>
          <p className="text-sm text-slate-600 dark:text-zinc-400 mt-0.5">
            Manage users, approvals, monitors, feedback, and support requests.
          </p>
        </div>
        <button
          type="button"
          onClick={loadAll}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-medium text-slate-700 dark:text-zinc-200 bg-white dark:bg-[#141416] border border-slate-300 dark:border-[#2C2C31] hover:bg-slate-50 dark:hover:bg-[#1E1E22] rounded-xl transition-colors disabled:opacity-60"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Refresh</span>
        </button>
      </div>

      {/* Mobile-friendly scrollable tabs */}
      <nav aria-label="Admin sections" className="flex gap-1.5 overflow-x-auto pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 border-b border-slate-200 dark:border-[#242428]">
        {navTabs.map(({ key, label, icon: Icon, badge }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`inline-flex shrink-0 items-center gap-2 min-h-[44px] px-3.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
              tab === key
                ? 'border-[#0F6B52] text-[#0F6B52] dark:border-emerald-400 dark:text-emerald-300'
                : 'border-transparent text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
            }`}
          >
            <Icon className="w-4 h-4" aria-hidden="true" />
            <span>{label}</span>
            {badge > 0 && (
              <span className="font-mono-num text-[11px] font-bold px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                {badge}
              </span>
            )}
          </button>
        ))}
      </nav>

      <ErrorBanner message={error} onRetry={loadAll} />
      {notice && (
        <div role="status" className="rounded-xl bg-emerald-50 dark:bg-emerald-950/45 border border-emerald-200 dark:border-emerald-900/70 px-4 py-3 text-sm font-medium text-emerald-900 dark:text-emerald-200">
          {notice}
        </div>
      )}

      {createdPairing && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/70 dark:bg-emerald-950/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#0F6B52] dark:text-emerald-400">New Monitor Pairing Code</p>
            <p className="text-sm text-slate-800 dark:text-zinc-100 mt-0.5">
              Monitor <strong className="font-mono-num">{createdPairing.deviceId}</strong> — share code:{' '}
              <strong className="font-mono-num text-base">{createdPairing.pairingCode}</strong>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard?.writeText(createdPairing.pairingCode).catch(() => {});
                setCopiedCode(true);
                setTimeout(() => setCopiedCode(false), 2000);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-lg bg-[#0F6B52] text-white text-xs font-semibold"
            >
              {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedCode ? 'Copied' : 'Copy'}</span>
            </button>
            <button type="button" onClick={() => setCreatedPairing(null)} className="p-2 text-slate-500">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {loading && !overview ? (
        <LoadingSkeleton rows={3} />
      ) : !overview ? (
        <div className="rounded-2xl border border-slate-200 dark:border-[#242428] bg-white dark:bg-[#121214] p-6 text-center space-y-3">
          <p className="text-sm text-slate-600 dark:text-zinc-300">
            Admin statistics could not be loaded right now.
          </p>
          <button
            type="button"
            onClick={loadAll}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-xl bg-[#0F6B52] text-white text-sm font-semibold"
          >
            <RefreshCw className="w-4 h-4" /> Retry
          </button>
        </div>
      ) : (
        <>
          {/* OVERVIEW TAB */}
          {tab === 'overview' && (
            <div className="space-y-5">
              <section aria-label="Platform statistics" className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
                {statCards.map(({ label, value, icon: Icon, target, highlight }) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => setTab(target)}
                    className={`text-left rounded-xl border p-4 transition-colors ${
                      highlight
                        ? 'border-amber-300 bg-amber-50/70 dark:border-amber-800/80 dark:bg-amber-950/30'
                        : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-[#242428] dark:bg-[#121214] dark:hover:bg-[#18181B]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs text-slate-600 dark:text-zinc-400">{label}</p>
                      <Icon className={`w-4 h-4 shrink-0 ${highlight ? 'text-amber-600 dark:text-amber-400' : 'text-[#0F6B52] dark:text-emerald-400'}`} />
                    </div>
                    <p className="font-mono-num text-2xl font-semibold text-slate-900 dark:text-zinc-100 mt-2">{value}</p>
                  </button>
                ))}
              </section>

              {/* Pending Approval Alert Banner */}
              {pendingUsers.length > 0 && (
                <section className="rounded-2xl border border-amber-200 dark:border-amber-900/70 bg-amber-50/60 dark:bg-amber-950/25 p-4 sm:p-5 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="font-semibold text-amber-950 dark:text-amber-200 flex items-center gap-2">
                      <UserCheck className="w-4 h-4" />
                      Pending user approvals ({pendingUsers.length})
                    </h2>
                    <button type="button" onClick={() => { setUserFilter('pending_approval'); setTab('users'); }} className="text-xs font-semibold text-amber-900 dark:text-amber-300 underline">
                      View all
                    </button>
                  </div>
                  <div className="space-y-2">
                    {pendingUsers.slice(0, 5).map((u) => (
                      <div key={u.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-white dark:bg-[#141416] border border-amber-200/70 dark:border-amber-900/50 p-3.5">
                        <div className="min-w-0">
                          <p className="font-semibold text-sm text-slate-900 dark:text-zinc-100 truncate">{u.name}</p>
                          <p className="text-xs text-slate-500 dark:text-zinc-400 truncate">{u.email} · {formatDate(u.createdAt)}</p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleApproval(u.id, 'active')}
                            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 rounded-lg bg-[#0F6B52] hover:bg-[#0B533F] text-white text-xs font-semibold disabled:opacity-60"
                          >
                            <Check className="w-3.5 h-3.5" /> Approve
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleApproval(u.id, 'rejected')}
                            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-900/70 text-xs font-semibold disabled:opacity-60"
                          >
                            <UserX className="w-3.5 h-3.5" /> Reject
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              <section className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                <div className="bg-white dark:bg-[#121214] border border-slate-200 dark:border-[#242428] rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-100 dark:border-[#222226] flex items-center justify-between">
                    <h2 className="font-semibold text-slate-900 dark:text-zinc-100">Latest feedback & support</h2>
                    <button type="button" onClick={() => setTab('feedback')} className="text-xs font-semibold text-[#0F6B52] dark:text-emerald-400">View all</button>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-[#222226]">
                    {!feedbackItems.length && !tickets.length ? (
                      <p className="p-5 text-sm text-slate-500 dark:text-zinc-400">No feedback or support messages yet.</p>
                    ) : (
                      <>
                        {feedbackItems.slice(0, 3).map((item) => (
                          <div key={item.id} className="p-4 space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-slate-900 dark:text-zinc-100">
                                ★ {item.rating}/5 · {item.customer?.name || 'User'} ({item.category})
                              </span>
                              <StatusPill status={item.status} />
                            </div>
                            <p className="text-xs text-slate-600 dark:text-zinc-400 line-clamp-2">{item.message}</p>
                          </div>
                        ))}
                        {tickets.slice(0, 3).map((t) => (
                          <div key={t._id} className="p-4 space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-slate-900 dark:text-zinc-100">
                                Support: {t.subject}
                              </span>
                              <StatusPill status={t.status} />
                            </div>
                            <p className="text-xs text-slate-600 dark:text-zinc-400 truncate">
                              {t.customer?.name || 'Customer'} ({t.customer?.email || '—'})
                            </p>
                          </div>
                        ))}
                      </>
                    )}
                  </div>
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
                            <th className="px-4 py-3 font-medium">Monitor</th>
                            <th className="px-4 py-3 font-medium whitespace-nowrap">PM2.5</th>
                            <th className="px-4 py-3 font-medium whitespace-nowrap">VOC</th>
                            <th className="px-4 py-3 font-medium whitespace-nowrap">CO₂</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-[#222226]">
                          {overview.recentReadings.slice(0, 6).map((reading, index) => (
                            <tr key={`${reading.deviceId}-${reading.timestamp}-${index}`}>
                              <td className="px-4 py-3 font-medium text-slate-900 dark:text-zinc-100 whitespace-nowrap">{reading.deviceName}</td>
                              <td className="px-4 py-3 text-slate-600 dark:text-zinc-400 whitespace-nowrap">{formatMetric(reading.pm25, 'µg/m³')}</td>
                              <td className="px-4 py-3 text-slate-600 dark:text-zinc-400 whitespace-nowrap">{formatMetric(reading.voc, '')}</td>
                              <td className="px-4 py-3 text-slate-600 dark:text-zinc-400 whitespace-nowrap">{formatMetric(reading.co2, 'ppm')}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="p-5">
                      <EmptyState icon={Activity} title="No readings yet" description="Incoming monitor telemetry will appear here." />
                    </div>
                  )}
                </div>
              </section>
            </div>
          )}

          {/* USERS TAB */}
          {tab === 'users' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex gap-1.5 overflow-x-auto pb-1">
                  {[
                    ['all', `All (${users.length})`],
                    ['pending_approval', `Pending (${pendingUsers.length})`],
                    ['active', 'Active'],
                    ['rejected', 'Rejected'],
                  ].map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setUserFilter(k)}
                      className={`shrink-0 min-h-[38px] px-3 rounded-full text-xs font-semibold border transition-colors ${
                        userFilter === k
                          ? 'bg-[#0F6B52] text-white border-[#0F6B52]'
                          : 'bg-white dark:bg-[#141416] text-slate-600 dark:text-zinc-300 border-slate-200 dark:border-[#2C2C31]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setUserModal({ mode: 'create', data: { name: '', email: '', role: 'customer', accountStatus: 'active' } })}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-[#0F6B52] hover:bg-[#0B533F] text-white text-sm font-semibold"
                >
                  <UserPlus className="w-4 h-4" /> Add user
                </button>
              </div>

              {filteredUsers.length === 0 ? (
                <EmptyState icon={Users} title="No matching users" description="Adjust your filter or add a new user account." />
              ) : (
                <div className="grid gap-3 md:grid-cols-2">
                  {filteredUsers.map((u) => (
                    <article key={u.id} className="rounded-xl border border-slate-200 dark:border-[#242428] bg-white dark:bg-[#121214] p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="font-semibold text-slate-900 dark:text-zinc-100 truncate">{u.name}</h3>
                          <p className="text-xs text-slate-500 dark:text-zinc-400 truncate">{u.email}</p>
                        </div>
                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <StatusPill status={u.accountStatus || 'active'} />
                          <span className="text-[11px] font-medium uppercase text-slate-400">{u.role}</span>
                        </div>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-zinc-400">
                        Monitors: <strong className="text-slate-700 dark:text-zinc-200">{u.deviceCount || 0}</strong> · Joined {formatDate(u.createdAt)}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {u.accountStatus === 'pending_approval' && (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleApproval(u.id, 'active')}
                              className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 rounded-lg bg-[#0F6B52] text-white text-xs font-semibold"
                            >
                              <Check className="w-3.5 h-3.5" /> Approve
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleApproval(u.id, 'rejected')}
                              className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 rounded-lg bg-red-50 text-red-700 border border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-900/60 text-xs font-semibold"
                            >
                              <UserX className="w-3.5 h-3.5" /> Reject
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => setUserModal({ mode: 'edit', data: u })}
                          className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 rounded-lg border border-slate-200 dark:border-[#2C2C31] text-xs font-medium text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-[#1E1E22]"
                        >
                          <Edit3 className="w-3.5 h-3.5" /> Edit
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDeleteUser(u)}
                          className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 rounded-lg border border-red-200 dark:border-red-900/60 text-xs font-medium text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Delete
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* MONITORS TAB */}
          {tab === 'monitors' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-sm text-slate-600 dark:text-zinc-400">
                  {devices.length} registered monitor{devices.length === 1 ? '' : 's'}
                </p>
                <button
                  type="button"
                  onClick={() =>
                    setDeviceModal({
                      mode: 'create',
                      data: { deviceId: '', friendlyName: '', model: 'IAQ-Mini-v1', status: 'active', ownerUserId: '' },
                    })
                  }
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-[#0F6B52] hover:bg-[#0B533F] text-white text-sm font-semibold"
                >
                  <Plus className="w-4 h-4" /> Add monitor
                </button>
              </div>

              {devices.length === 0 ? (
                <EmptyState icon={Cpu} title="No monitors yet" description="Add a monitor to generate a pairing code or assign it to a user." />
              ) : (
                <div className="grid gap-3 md:grid-cols-2">
                  {devices.map((d) => (
                    <article key={d.deviceId} className="rounded-xl border border-slate-200 dark:border-[#242428] bg-white dark:bg-[#121214] p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="font-semibold text-slate-900 dark:text-zinc-100 truncate">{d.friendlyName}</h3>
                          <p className="font-mono-num text-xs text-slate-500 dark:text-zinc-400">{d.serialNumber} · {d.modelLabel}</p>
                        </div>
                        <StatusPill status={d.status} />
                      </div>
                      <div className="text-xs text-slate-600 dark:text-zinc-400 space-y-1">
                        <p>Owner: <strong className="text-slate-800 dark:text-zinc-200">{d.owner ? `${d.owner.name} (${d.owner.email})` : 'Unassigned'}</strong></p>
                        <p>Readings: <strong className="font-mono-num text-slate-800 dark:text-zinc-200">{d.readingCount ?? 0}</strong> · Freshness: <span className="capitalize">{d.freshness?.replace(/_/g, ' ')}</span></p>
                      </div>
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setDeviceModal({ mode: 'edit', data: d })}
                          className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 rounded-lg border border-slate-200 dark:border-[#2C2C31] text-xs font-medium text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-[#1E1E22]"
                        >
                          <Edit3 className="w-3.5 h-3.5" /> Edit / Assign
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDeleteDevice(d)}
                          className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 rounded-lg border border-red-200 dark:border-red-900/60 text-xs font-medium text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Delete
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* FEEDBACK TAB */}
          {tab === 'feedback' && (
            <div className="space-y-3">
              {feedbackItems.length === 0 ? (
                <EmptyState icon={MessageSquare} title="No user feedback yet" description="Feedback submitted by users from Help & Manual will appear here." />
              ) : (
                feedbackItems.map((item) => (
                  <form
                    key={item.id}
                    onSubmit={(e) => {
                      e.preventDefault();
                      const form = new FormData(e.currentTarget);
                      handleUpdateFeedback(item, String(form.get('status')), String(form.get('adminNote') || ''));
                    }}
                    className="rounded-xl border border-slate-200 dark:border-[#242428] bg-white dark:bg-[#121214] p-4 sm:p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center gap-0.5 text-amber-500">
                            {Array.from({ length: 5 }).map((_, idx) => (
                              <Star key={idx} className={`w-3.5 h-3.5 ${idx < item.rating ? 'fill-amber-400' : 'text-slate-300 dark:text-zinc-600'}`} />
                            ))}
                          </span>
                          <span className="text-xs font-semibold uppercase text-slate-500">{item.category}</span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
                          {item.customer?.name || 'User'} · {item.customer?.email || '—'} · {formatDate(item.createdAt)}
                        </p>
                      </div>
                      <StatusPill status={item.status} />
                    </div>
                    <p className="whitespace-pre-wrap text-sm text-slate-800 dark:text-zinc-200">{item.message}</p>
                    <div className="grid gap-3 sm:grid-cols-[140px_1fr_auto_auto] sm:items-end">
                      <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                        Status
                        <select name="status" defaultValue={item.status} className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 dark:border-[#3B3B40] bg-transparent px-3 text-sm">
                          <option value="new">New</option>
                          <option value="reviewed">Reviewed</option>
                        </select>
                      </label>
                      <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                        Admin note
                        <input name="adminNote" defaultValue={item.adminNote || ''} maxLength="1000" placeholder="Optional response or note" className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 dark:border-[#3B3B40] bg-transparent px-3 text-sm" />
                      </label>
                      <button disabled={busy} className="min-h-[42px] px-4 rounded-lg bg-[#0F6B52] text-white text-xs font-semibold disabled:opacity-50">
                        Save
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleDeleteFeedback(item)}
                        className="min-h-[42px] px-3 rounded-lg border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 text-xs font-semibold"
                      >
                        Delete
                      </button>
                    </div>
                  </form>
                ))
              )}
            </div>
          )}

          {/* SUPPORT TAB */}
          {tab === 'support' && (
            <div className="space-y-3">
              {tickets.length === 0 ? (
                <EmptyState icon={CircleHelp} title="No support messages" description="Customer support requests sent from the Storefront will appear here." />
              ) : (
                tickets.map((ticket) => (
                  <form
                    key={ticket._id}
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleUpdateTicket(ticket, new FormData(e.currentTarget));
                    }}
                    className="rounded-xl border border-slate-200 dark:border-[#242428] bg-white dark:bg-[#121214] p-4 sm:p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="font-semibold text-slate-900 dark:text-zinc-100">{ticket.subject}</h3>
                        <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                          {ticket.customer?.name || 'Customer'} · {ticket.customer?.email || '—'} · {formatDate(ticket.createdAt)}
                          {ticket.orderNumber ? ` · Order ${ticket.orderNumber}` : ''}
                        </p>
                      </div>
                      <StatusPill status={ticket.status} />
                    </div>
                    <p className="whitespace-pre-wrap text-sm text-slate-700 dark:text-zinc-300">{ticket.message}</p>
                    <div className="grid gap-3 sm:grid-cols-[150px_1fr_auto] sm:items-end">
                      <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                        Status
                        <select name="status" defaultValue={ticket.status} className="mt-1 block min-h-[42px] w-full rounded-lg border border-slate-300 dark:border-[#3B3B40] bg-transparent px-3 text-sm">
                          <option value="open">Open</option>
                          <option value="resolved">Resolved</option>
                        </select>
                      </label>
                      <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                        Reply
                        <textarea name="reply" rows="2" maxLength="3000" defaultValue={ticket.reply || ''} className="mt-1 block w-full rounded-lg border border-slate-300 dark:border-[#3B3B40] bg-transparent px-3 py-2 text-sm" />
                      </label>
                      <button disabled={busy} className="min-h-[42px] px-4 rounded-lg bg-[#0F6B52] text-white text-xs font-semibold disabled:opacity-50">
                        Save reply
                      </button>
                    </div>
                  </form>
                ))
              )}
            </div>
          )}
        </>
      )}

      {/* User Create / Edit Modal */}
      {userModal && (
        <ModalShell
          title={userModal.mode === 'create' ? 'Add user account' : 'Edit user account'}
          onClose={() => setUserModal(null)}
        >
          <form onSubmit={handleSaveUser} className="space-y-4">
            <label className="block text-sm font-medium text-slate-700 dark:text-zinc-200">
              Full name
              <input name="name" required minLength="2" defaultValue={userModal.data.name} className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-[#3B3B40] bg-transparent px-3.5 text-sm" />
            </label>
            <label className="block text-sm font-medium text-slate-700 dark:text-zinc-200">
              Email address
              <input name="email" type="email" required defaultValue={userModal.data.email} className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-[#3B3B40] bg-transparent px-3.5 text-sm" />
            </label>
            <label className="block text-sm font-medium text-slate-700 dark:text-zinc-200">
              {userModal.mode === 'create' ? 'Password (min 8 chars, letter + number)' : 'New password (leave blank to keep current)'}
              <input name="password" type="password" required={userModal.mode === 'create'} minLength="8" className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-[#3B3B40] bg-transparent px-3.5 text-sm" />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm font-medium text-slate-700 dark:text-zinc-200">
                Role
                <select name="role" defaultValue={userModal.data.role || 'customer'} className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-[#3B3B40] bg-white dark:bg-[#141416] px-3 text-sm">
                  <option value="customer">Customer</option>
                  <option value="admin">Admin</option>
                </select>
              </label>
              <label className="block text-sm font-medium text-slate-700 dark:text-zinc-200">
                Status
                <select name="accountStatus" defaultValue={userModal.data.accountStatus || 'active'} className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-[#3B3B40] bg-white dark:bg-[#141416] px-3 text-sm">
                  <option value="active">Active (Approved)</option>
                  <option value="pending_approval">Pending approval</option>
                  <option value="rejected">Rejected</option>
                </select>
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setUserModal(null)} className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-[#2C2C31] text-sm font-medium">
                Cancel
              </button>
              <button disabled={busy} className="min-h-[44px] px-5 rounded-xl bg-[#0F6B52] text-white text-sm font-semibold disabled:opacity-60">
                {busy ? 'Saving…' : userModal.mode === 'create' ? 'Create user' : 'Save changes'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* Monitor Create / Edit Modal */}
      {deviceModal && (
        <ModalShell
          title={deviceModal.mode === 'create' ? 'Add monitor' : 'Edit monitor'}
          onClose={() => setDeviceModal(null)}
        >
          <form onSubmit={handleSaveDevice} className="space-y-4">
            {deviceModal.mode === 'create' && (
              <label className="block text-sm font-medium text-slate-700 dark:text-zinc-200">
                Serial / Device ID (optional — auto-generated if blank)
                <input name="deviceId" placeholder="e.g. IAQ-M1-1234AB" maxLength="32" className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-[#3B3B40] bg-transparent px-3.5 text-sm font-mono-num uppercase" />
              </label>
            )}
            <label className="block text-sm font-medium text-slate-700 dark:text-zinc-200">
              Monitor name
              <input name="friendlyName" required maxLength="40" defaultValue={deviceModal.data.friendlyName} placeholder="e.g. Living Room Monitor" className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-[#3B3B40] bg-transparent px-3.5 text-sm" />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm font-medium text-slate-700 dark:text-zinc-200">
                Model
                <select name="model" defaultValue={deviceModal.data.model || 'IAQ-Mini-v1'} className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-[#3B3B40] bg-white dark:bg-[#141416] px-3 text-sm">
                  <option value="IAQ-Mini-v1">Smart IAQ Mini</option>
                  <option value="IAQ-Pro-v1">Smart IAQ Pro</option>
                </select>
              </label>
              <label className="block text-sm font-medium text-slate-700 dark:text-zinc-200">
                Status
                <select name="status" defaultValue={deviceModal.data.status || 'active'} className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-[#3B3B40] bg-white dark:bg-[#141416] px-3 text-sm">
                  <option value="active">Active</option>
                  <option value="disabled">Disabled</option>
                </select>
              </label>
            </div>
            <label className="block text-sm font-medium text-slate-700 dark:text-zinc-200">
              Assign to user (optional)
              <select name="ownerUserId" defaultValue={deviceModal.data.ownerUserId || ''} className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-[#3B3B40] bg-white dark:bg-[#141416] px-3 text-sm">
                <option value="">Unassigned (generate pairing code)</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.email}){u.role === 'admin' ? ' — Admin' : ''}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setDeviceModal(null)} className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-[#2C2C31] text-sm font-medium">
                Cancel
              </button>
              <button disabled={busy} className="min-h-[44px] px-5 rounded-xl bg-[#0F6B52] text-white text-sm font-semibold disabled:opacity-60">
                {busy ? 'Saving…' : deviceModal.mode === 'create' ? 'Add monitor' : 'Save changes'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}
    </div>
  );
}
