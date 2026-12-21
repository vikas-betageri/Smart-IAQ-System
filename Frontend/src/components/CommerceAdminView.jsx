import React, { useCallback, useEffect, useState } from 'react';
import { Activity, Boxes, CircleHelp, Cpu, PackageCheck, RefreshCw, ShoppingBag, Users } from 'lucide-react';
import { api } from '../lib/api.js';
import { ErrorBanner, LoadingSkeleton } from './SharedUI.jsx';

const tabs = [
  { key: 'inventory', label: 'Inventory', icon: Boxes },
  { key: 'orders', label: 'Orders', icon: ShoppingBag },
  { key: 'tickets', label: 'Support tickets', icon: CircleHelp },
  { key: 'devices', label: 'Device registry', icon: Cpu },
];

function dateLabel(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
}

export function CommerceAdminView() {
  const [tab, setTab] = useState('inventory');
  const [data, setData] = useState([]);
  const [overview, setOverview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    setNotice('');
    try {
      const endpoints = {
        inventory: '/admin/products',
        orders: '/admin/orders',
        tickets: '/admin/tickets',
        devices: '/admin/devices',
      };
      const [result, summary] = await Promise.all([
        api.get(endpoints[tab]),
        api.get('/admin/overview'),
      ]);
      setData(result.products || result.orders || result.tickets || result.devices || []);
      setOverview(summary);
    } catch (err) {
      setError(err.message || 'Could not load administration data.');
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => { load(); }, [load]);

  async function saveInventory(product, form) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api.patch(`/admin/products/${encodeURIComponent(product.slug)}`, {
        price: Number(form.get('price')),
        stock: Number(form.get('stock')),
      });
      setNotice('Inventory updated.');
      await load();
    } catch (err) {
      setError(err.message || 'Could not update inventory.');
    } finally {
      setBusy(false);
    }
  }

  async function updateOrder(order, form) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api.patch(`/admin/orders/${encodeURIComponent(order._id)}`, {
        status: form.get('status'),
        trackingNumber: form.get('trackingNumber'),
      });
      setNotice(`Order ${order.orderNumber} updated.`);
      await load();
    } catch (err) {
      setError(err.message || 'Could not update order.');
    } finally {
      setBusy(false);
    }
  }

  async function updateTicket(ticket, form) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api.patch(`/admin/tickets/${encodeURIComponent(ticket._id)}`, {
        status: form.get('status'),
        reply: form.get('reply'),
      });
      setNotice('Support ticket updated.');
      await load();
    } catch (err) {
      setError(err.message || 'Could not update support ticket.');
    } finally {
      setBusy(false);
    }
  }

  async function updateDevice(device, form) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api.patch(`/admin/devices/${encodeURIComponent(device.deviceId)}`, {
        status: form.get('status'),
        friendlyName: form.get('friendlyName'),
      });
      setNotice(`Device ${device.serialNumber} updated.`);
      await load();
    } catch (err) {
      setError(err.message || 'Could not update device.');
    } finally {
      setBusy(false);
    }
  }

  const stats = overview?.stats;

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">Store operations</p>
          <h1 className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-zinc-100">Commerce administration</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">Manage catalog inventory, customer orders, support, and connected devices.</p>
        </div>
        <button type="button" onClick={load} disabled={loading} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium dark:border-[#2C2C31] dark:bg-[#141416]">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </header>

      {stats && <section aria-label="Platform reports" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {[
          ['Customers', stats.customers, Users],
          ['Orders', stats.orders, ShoppingBag],
          ['Open tickets', stats.openTickets, CircleHelp],
          ['Connected monitors', stats.pairedDevices, Activity],
          ['Readings stored', stats.readings, PackageCheck],
        ].map(([label, value, Icon]) => <article key={label} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#242428] dark:bg-[#121214]"><div className="flex justify-between text-sm text-slate-500 dark:text-zinc-400"><span>{label}</span><Icon className="h-4 w-4 text-emerald-700 dark:text-emerald-400" /></div><p className="mt-2 font-mono-num text-2xl font-semibold">{value}</p></article>)}
      </section>}

      <nav className="flex gap-2 overflow-x-auto border-b border-slate-200 dark:border-[#242428]" aria-label="Administration sections">
        {tabs.map(({ key, label, icon: Icon }) => <button key={key} type="button" onClick={() => setTab(key)} className={`inline-flex min-h-11 shrink-0 items-center gap-2 border-b-2 px-3 text-sm font-medium ${tab === key ? 'border-emerald-700 text-emerald-800 dark:text-emerald-400' : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-zinc-400'}`}><Icon className="h-4 w-4" />{label}</button>)}
      </nav>

      <ErrorBanner message={error} onRetry={load} />
      {notice && <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">{notice}</p>}
      {loading ? <LoadingSkeleton rows={2} /> : (
        <section className="space-y-3">
          {tab === 'inventory' && (data.length ? data.map((product) => <form key={product._id} onSubmit={(event) => { event.preventDefault(); saveInventory(product, new FormData(event.currentTarget)); }} className="grid gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-[#242428] dark:bg-[#121214] md:grid-cols-[1fr_150px_150px_auto] md:items-end">
            <div><h2 className="font-semibold">{product.name}</h2><p className="mt-1 text-sm text-slate-500">{product.model} · {product.active ? 'Published' : 'Hidden'}</p></div>
            <label className="text-sm font-medium">Price (₹)<input name="price" type="number" min="1" step="1" required defaultValue={product.price} className="mt-1 w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-[#3B3B40]" /></label>
            <label className="text-sm font-medium">Available stock<input name="stock" type="number" min="0" step="1" required defaultValue={product.stock} className="mt-1 w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-[#3B3B40]" /></label>
            <button disabled={busy} className="min-h-10 rounded-lg bg-emerald-800 px-4 text-sm font-semibold text-white disabled:opacity-50">Save</button>
          </form>) : <p className="rounded-xl border border-slate-200 p-5 text-sm text-slate-500">No catalog products are configured.</p>)}

          {tab === 'orders' && (data.length ? data.map((order) => <form key={order._id} onSubmit={(event) => { event.preventDefault(); updateOrder(order, new FormData(event.currentTarget)); }} className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-[#242428] dark:bg-[#121214]">
            <div className="flex flex-wrap justify-between gap-3"><div><h2 className="font-semibold">{order.orderNumber}</h2><p className="mt-1 text-xs text-slate-500">{order.customer?.name} · {order.customer?.email} · {dateLabel(order.createdAt)}</p></div><div className="text-right text-sm"><p>{order.paymentStatus} · {order.status}</p><strong>{new Intl.NumberFormat('en-IN', { style: 'currency', currency: order.currency || 'INR', maximumFractionDigits: 0 }).format(order.totalAmount)}</strong></div></div>
            <p className="text-sm text-slate-600 dark:text-zinc-400">{order.items?.map((item) => `${item.name} × ${item.quantity}`).join(', ')}</p>
            <div className="grid gap-3 sm:grid-cols-[180px_1fr_auto]"><label className="text-xs font-medium">Fulfilment status<select name="status" defaultValue={order.status === 'awaiting_payment' ? 'processing' : order.status} className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 bg-transparent px-3 dark:border-[#3B3B40]"><option value="processing">Processing</option><option value="shipped">Shipped</option><option value="delivered">Delivered</option></select></label><label className="text-xs font-medium">Carrier tracking number<input name="trackingNumber" defaultValue={order.trackingNumber || ''} maxLength="100" className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 bg-transparent px-3 dark:border-[#3B3B40]" /></label><button disabled={busy || order.paymentStatus !== 'paid'} className="self-end rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-40">Update</button></div>
            <p className="text-xs text-slate-500">Ship to: {order.shippingAddress?.fullName}, {order.shippingAddress?.addressLine}, {order.shippingAddress?.city}, {order.shippingAddress?.state} {order.shippingAddress?.postalCode}</p>
          </form>) : <p className="rounded-xl border border-slate-200 p-5 text-sm text-slate-500">No orders yet.</p>)}

          {tab === 'tickets' && (data.length ? data.map((ticket) => <form key={ticket._id} onSubmit={(event) => { event.preventDefault(); updateTicket(ticket, new FormData(event.currentTarget)); }} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-[#242428] dark:bg-[#121214]">
            <div className="flex flex-wrap justify-between gap-2"><div><h2 className="font-semibold">{ticket.subject}</h2><p className="text-xs text-slate-500">{ticket.customer?.name} · {ticket.customer?.email} · {dateLabel(ticket.createdAt)} {ticket.orderNumber && `· ${ticket.orderNumber}`}</p></div><span className="text-xs uppercase text-slate-500">{ticket.status}</span></div>
            <p className="whitespace-pre-wrap text-sm text-slate-700 dark:text-zinc-300">{ticket.message}</p>
            <div className="grid gap-3 sm:grid-cols-[160px_1fr_auto]"><label className="text-xs font-medium">Status<select name="status" defaultValue={ticket.status} className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 bg-transparent px-3 dark:border-[#3B3B40]"><option value="open">Open</option><option value="resolved">Resolved</option></select></label><label className="text-xs font-medium">Reply<textarea name="reply" rows="2" maxLength="3000" defaultValue={ticket.reply || ''} className="mt-1 block w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-[#3B3B40]" /></label><button disabled={busy} className="self-end rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white">Save reply</button></div>
          </form>) : <p className="rounded-xl border border-slate-200 p-5 text-sm text-slate-500">No support tickets.</p>)}

          {tab === 'devices' && (data.length ? data.map((device) => <form key={device.deviceId} onSubmit={(event) => { event.preventDefault(); updateDevice(device, new FormData(event.currentTarget)); }} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-[#242428] dark:bg-[#121214] sm:grid-cols-[1fr_1fr_150px_auto] sm:items-end">
            <div><h2 className="font-semibold">{device.serialNumber}</h2><p className="mt-1 text-xs text-slate-500">{device.modelLabel} · {device.freshness} · {device.pairingStatus}</p></div>
            <label className="text-xs font-medium">Device label<input name="friendlyName" defaultValue={device.friendlyName} maxLength="40" className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 bg-transparent px-3 dark:border-[#3B3B40]" /></label>
            <label className="text-xs font-medium">Status<select name="status" defaultValue={device.status} className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 bg-transparent px-3 dark:border-[#3B3B40]"><option value="active">Active</option><option value="disabled">Disabled</option></select></label>
            <button disabled={busy} className="min-h-10 rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white">Save</button>
          </form>) : <p className="rounded-xl border border-slate-200 p-5 text-sm text-slate-500">No registered devices.</p>)}
        </section>
      )}
    </div>
  );
}
