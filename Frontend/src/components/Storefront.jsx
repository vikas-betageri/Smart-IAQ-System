import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronRight,
  CircleHelp,
  CreditCard,
  Leaf,
  LogOut,
  Menu,
  PackageCheck,
  ShieldCheck,
  ShoppingBag,
  Wind,
  X,
} from 'lucide-react';
import { api, setAccessToken } from '../lib/api.js';
import { MobileBottomNav } from './MobileBottomNav.jsx';

const PRODUCT_SLUG = 'smart-iaq-mini';
const PAIRABLE_MINI_UNITS = [1, 2, 3];
const storeLinks = [
  ['/store', 'Home'],
  ['/product', 'The monitor'],
  ['/warranty', 'Warranty'],
  ['/contact', 'Contact'],
];

function money(amount, currency = 'INR') {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(Number(amount) || 0);
}

function readCart() {
  try {
    const stored = Number(localStorage.getItem('smartiaq_cart_quantity')) || 0;
    return Math.max(0, Math.min(5, stored));
  } catch {
    return 0;
  }
}

function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = resolve;
    script.onerror = () => reject(new Error('Could not load the secure payment form.'));
    document.body.appendChild(script);
  });
}

function AuthForm({ onSignedIn }) {
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setInfo('');
    try {
      const result =
        mode === 'login'
          ? await api.post('/auth/login', { email, password })
          : await api.post('/auth/register', { name, email, password, acceptedTerms });
      if (result.pendingApproval) {
        setInfo(result.message || 'Account created! Awaiting administrator approval before sign-in.');
        setPassword('');
        setMode('login');
        return;
      }
      setAccessToken(result.accessToken);
      onSignedIn(result.user);
    } catch (err) {
      setError(err.message || 'Could not sign in.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div>
        <h2 className="text-xl font-bold">{mode === 'login' ? 'Sign in to continue' : 'Create your account'}</h2>
        <p className="mt-1 text-sm text-slate-500">Checkout and order history are linked to your Smart IAQ account.</p>
      </div>
      {mode === 'register' && (
        <label className="block text-sm font-medium">
          Full name
          <input required minLength="2" value={name} onChange={(event) => setName(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5" autoComplete="name" />
        </label>
      )}
      <label className="block text-sm font-medium">
        Email
        <input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5" autoComplete="email" />
      </label>
      <label className="block text-sm font-medium">
        Password
        <input required type="password" minLength="8" value={password} onChange={(event) => setPassword(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
      </label>
      {mode === 'register' && (
        <label className="flex items-start gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={acceptedTerms} onChange={(event) => setAcceptedTerms(event.target.checked)} required className="mt-1" />
          <span>I agree to the terms and privacy notice.</span>
        </label>
      )}
      {info && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{info}</p>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <button disabled={busy} className="w-full rounded-lg bg-emerald-800 px-4 py-3 font-semibold text-white hover:bg-emerald-900 disabled:opacity-60">
        {busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
      </button>
      <button type="button" onClick={() => { setError(''); setMode(mode === 'login' ? 'register' : 'login'); }} className="w-full text-sm font-medium text-emerald-800 hover:underline">
        {mode === 'login' ? 'New here? Create an account' : 'Already registered? Sign in'}
      </button>
    </form>
  );
}

function Header({ quantity, user, onSignOut }) {
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
        <a href="/store" className="flex items-center gap-2 font-display text-lg font-bold text-slate-900">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-800 text-white"><Wind className="h-5 w-5" /></span>
          Smart IAQ
        </a>
        <nav className="hidden items-center gap-7 md:flex">
          {storeLinks.map(([href, label]) => <a key={href} href={href} className="text-sm font-medium text-slate-600 hover:text-emerald-800">{label}</a>)}
          <a href="/orders" className="text-sm font-medium text-slate-600 hover:text-emerald-800">My orders</a>
        </nav>
        <div className="flex items-center gap-2">
          <a href="/cart" aria-label={`Cart, ${quantity} items`} className="relative inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-800">
            <ShoppingBag className="h-4 w-4" /> <span className="hidden sm:inline">Cart</span>
            <span className="grid h-5 min-w-5 place-items-center rounded-full bg-emerald-800 px-1 text-xs text-white">{quantity}</span>
          </a>
          {user && (
            <button
              type="button"
              onClick={onSignOut}
              aria-label="Log out"
              title="Log out"
              className="inline-flex h-10 items-center gap-1 rounded-lg border border-slate-200 px-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Log out</span>
            </button>
          )}
          <button type="button" aria-label="Toggle menu" aria-expanded={menuOpen} aria-controls="store-mobile-menu" onClick={() => setMenuOpen(!menuOpen)} className="grid h-10 w-10 place-items-center rounded-lg border border-slate-200 md:hidden">
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          {user ? <a href="/app" className="hidden rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white sm:inline-flex">Dashboard</a> : <a href="/app" className="hidden rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white sm:inline-flex">Sign in</a>}
        </div>
      </div>
      {menuOpen && <nav id="store-mobile-menu" className="border-t border-slate-100 bg-white px-4 py-3 md:hidden">{storeLinks.map(([href, label]) => <a key={href} href={href} className="block py-3 text-sm font-medium text-slate-700">{label}</a>)}<a href="/orders" className="block py-3 text-sm font-medium text-slate-700">My orders</a><a href="/support" className="block py-3 text-sm font-medium text-slate-700">Support</a><a href="/app" className="mt-2 block rounded-lg bg-slate-900 px-4 py-3 text-center text-sm font-semibold text-white">{user ? 'Customer dashboard' : 'Sign in / create account'}</a></nav>}
    </header>
  );
}

function Footer() {
  return (
    <footer className="mt-20 border-t border-slate-200 bg-white">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-3">
        <div><a href="/store" className="font-display font-bold">Smart IAQ</a><p className="mt-2 max-w-sm text-sm leading-6 text-slate-500">Understand your indoor air with clear readings and useful alerts.</p></div>
        <div className="flex flex-col gap-2 text-sm text-slate-600"><a href="/product">Monitor details</a><a href="/warranty">Warranty & returns</a><a href="/orders/track">Track an order</a></div>
        <div className="flex flex-col gap-2 text-sm text-slate-600"><a href="/support">Customer support</a><a href="/app">Customer dashboard</a><p>© {new Date().getFullYear()} Smart IAQ</p></div>
      </div>
    </footer>
  );
}

function HomePage({ product, onAdd, quantity }) {
  return (
    <>
      <section className="overflow-hidden bg-[radial-gradient(ellipse_at_75%_35%,#d7e9dd_0%,#eff5f1_45%,#f8faf8_100%)]">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-12 sm:px-6 sm:py-16 md:grid-cols-2 md:py-20 lg:gap-16">
          <div className="max-w-xl">
            <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-emerald-900/10 bg-white/70 px-3 py-1.5 text-xs font-bold uppercase tracking-[0.15em] text-emerald-900"><Wind className="h-4 w-4" /> A clearer view of your indoor air</p>
            <h1 className="font-display text-[2.6rem] font-bold leading-[1.08] tracking-tight text-slate-950 sm:text-6xl">Make sense of the air around you.</h1>
            <p className="mt-5 max-w-lg text-base leading-7 text-slate-600 sm:text-lg sm:leading-8">See PM2.5, VOC Index, and CO₂ in one simple view—with a connected monitor and a private customer dashboard.</p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <a href="/product" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-emerald-900 px-5 py-3 font-semibold text-white shadow-sm transition hover:bg-emerald-950">Explore the monitor <ArrowRight className="h-4 w-4" /></a>
              <a href="#sensors" className="inline-flex min-h-12 items-center justify-center rounded-xl border border-slate-300 bg-white/80 px-5 py-3 font-semibold text-slate-800 transition hover:bg-white">What it measures</a>
            </div>
            <div className="mt-7 flex flex-wrap gap-x-5 gap-y-2 text-sm font-medium text-slate-600"><span className="inline-flex items-center gap-2"><Check className="h-4 w-4 text-emerald-700" /> Live readings</span><span className="inline-flex items-center gap-2"><Check className="h-4 w-4 text-emerald-700" /> Threshold alerts</span><span className="inline-flex items-center gap-2"><Check className="h-4 w-4 text-emerald-700" /> Private device data</span></div>
          </div>
          <div className="relative mx-auto w-full max-w-xl">
            <div className="absolute -inset-4 rounded-[2rem] bg-emerald-200/50 blur-2xl" />
            <div className="relative overflow-hidden rounded-[1.75rem] border border-white/80 bg-white/80 p-2 shadow-xl sm:p-3">
              <img src="/src/assets/images/smart_iaq_monitor_1796985189443.jpg" alt="Smart IAQ indoor air quality monitor with its setup card" className="aspect-[4/3] w-full rounded-[1.35rem] bg-slate-100 object-cover" />
              <div className="flex items-center justify-between gap-3 px-3 py-3 sm:px-4">
                <div><p className="text-sm font-bold text-slate-900">Smart IAQ Mini</p><p className="mt-0.5 text-xs text-slate-500">A simple view of three air signals</p></div>
                <a href="/product" className="shrink-0 rounded-lg bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-900 hover:bg-emerald-100">See details</a>
              </div>
            </div>
          </div>
        </div>
      </section>
      <section id="sensors" className="mx-auto max-w-7xl scroll-mt-24 px-4 py-14 sm:px-6 sm:py-16">
        <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"><div><p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-800">Designed for everyday clarity</p><h2 className="mt-2 font-display text-3xl font-bold tracking-tight sm:text-4xl">Three readings. One clearer picture.</h2></div><a href="/product" className="inline-flex min-h-10 items-center gap-1 self-start font-semibold text-emerald-800 hover:text-emerald-950 sm:self-auto">How the monitor works <ChevronRight className="h-4 w-4" /></a></div>
        <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">{[
          ['PM2.5', 'Fine particles from smoke, dust, and cooking.'],
          ['VOC Index', 'A sensor index that reflects changes in volatile organic compounds.'],
          ['CO₂', 'Carbon dioxide readings that can help you understand room ventilation.'],
        ].map(([label, text]) => <article key={label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md sm:p-6"><div className="mb-4 grid h-10 w-10 place-items-center rounded-xl bg-emerald-50 text-emerald-800"><Leaf className="h-5 w-5" /></div><h3 className="font-display text-lg font-bold">{label}</h3><p className="mt-2 text-sm leading-6 text-slate-600">{text}</p></article>)}</div>
      </section>
      <section className="mx-auto max-w-7xl px-4 pb-14 sm:px-6 sm:pb-16" aria-labelledby="pairable-sensors-title">
        <div className="mb-6">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-800">Compatible with your dashboard</p>
          <h2 id="pairable-sensors-title" className="mt-2 font-display text-3xl font-bold tracking-tight">Pairable IAQ sensors</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">These Smart IAQ Mini units use the supported IAQ-Mini-v1 model. Each can be paired to an account with its single-use setup code and monitored from the dashboard.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
          {PAIRABLE_MINI_UNITS.map((unit) => (
            <article key={unit} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-4 grid h-11 w-11 place-items-center rounded-xl bg-emerald-50 text-emerald-800">
                <Wind className="h-5 w-5" aria-hidden="true" />
              </div>
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-800">IAQ-Mini-v1 · Unit {unit}</p>
              <h3 className="mt-2 font-display text-lg font-bold">Smart IAQ Mini</h3>
              <p className="mt-2 text-sm leading-6 text-slate-600">Monitors PM2.5, VOC Index, and CO₂. Pair with a single-use setup code to view readings and alerts in the app.</p>
              <a href="/product" className="mt-4 inline-flex min-h-10 items-center gap-1 font-semibold text-emerald-800 hover:text-emerald-950">
                View sensor details <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </a>
            </article>
          ))}
        </div>
      </section>
      <ProductCard product={product} onAdd={onAdd} quantity={quantity} />
      <section className="mx-auto grid max-w-7xl gap-4 px-4 py-14 sm:px-6 sm:py-16 md:grid-cols-3">{[
        ['Clear, live context', 'See current values, trends, connection status, and when each reading was received.'],
        ['Alerts that matter', 'Set thresholds and get notified when a sensor reports sustained elevated readings.'],
        ['Your data, yours', 'Securely pair your monitor and view readings in your private customer dashboard.'],
      ].map(([title, text]) => <div key={title} className="rounded-xl bg-slate-50 p-5 sm:border-l-2 sm:border-emerald-700 sm:bg-transparent sm:pl-5 sm:pr-2"><h3 className="font-display font-bold">{title}</h3><p className="mt-2 text-sm leading-6 text-slate-600">{text}</p></div>)}</section>
    </>
  );
}

function ProductCard({ product, onAdd, quantity }) {
  if (!product) return <div className="mx-auto max-w-7xl px-4 py-12 text-slate-500">Loading monitor details…</div>;
  return (
    <section className="bg-slate-950 text-white">
      <div className="mx-auto grid max-w-7xl items-center gap-8 px-4 py-12 sm:px-6 sm:py-16 md:grid-cols-2">
        <div><p className="text-sm font-bold uppercase tracking-widest text-emerald-300">Smart IAQ Mini</p><h2 className="mt-3 font-display text-3xl font-bold">{product.name}</h2><p className="mt-3 max-w-lg leading-7 text-slate-300">{product.description}</p><p className="mt-6 font-display text-3xl font-bold">{money(product.price, product.currency)}</p><p className="mt-1 text-sm text-slate-400">One-time purchase · {product.inStock ? 'In stock' : 'Currently out of stock'}</p><div className="mt-6 flex flex-col gap-3 sm:flex-row"><a href="/product" className="rounded-lg border border-slate-600 px-4 py-3 text-center font-semibold">View details</a><button type="button" onClick={onAdd} disabled={!product.inStock || quantity >= 5} className="rounded-lg bg-emerald-500 px-5 py-3 font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50">{quantity >= 5 ? 'Cart limit reached' : 'Add to cart'}</button></div></div>
        <div className="rounded-3xl bg-white/5 p-6"><ul className="space-y-4">{(product.specs || []).map((spec) => <li key={spec} className="flex gap-3 text-sm text-slate-200"><Check className="h-4 w-4 shrink-0 text-emerald-300" />{spec}</li>)}</ul><p className="mt-6 border-t border-white/10 pt-5 text-xs leading-5 text-slate-400">Sensor readings are informational and depend on placement, calibration, and warm-up. This monitor is not a medical or life-safety device.</p></div>
      </div>
    </section>
  );
}

function ProductPage({ product, onAdd, quantity }) {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <div className="mb-6 text-sm text-slate-500"><a href="/store">Home</a> / Monitor</div>
      <div className="grid gap-8 lg:grid-cols-2 lg:gap-12">
        <img src="/src/assets/images/smart_iaq_monitor_1796985189443.jpg" alt="Smart IAQ indoor monitor with setup card" className="aspect-[4/3] max-h-[480px] w-full rounded-3xl border border-slate-200 bg-slate-50 object-contain p-2 sm:p-4" />
        <div className="py-2"><p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-800">Smart IAQ Mini · IAQ-Mini-v1</p><h1 className="mt-3 font-display text-3xl font-bold tracking-tight sm:text-4xl">{product?.name || 'Smart IAQ Mini'}</h1><p className="mt-4 leading-7 text-slate-600">{product?.description}</p><p className="mt-6 font-display text-3xl font-bold">{product ? money(product.price, product.currency) : 'Loading price…'}</p><p className="mt-1 text-sm text-slate-500">{product?.inStock ? 'In stock' : 'Out of stock'} · Secure pairing · Customer dashboard included</p><button type="button" onClick={onAdd} disabled={!product?.inStock || quantity >= 5} className="mt-6 min-h-12 w-full rounded-xl bg-emerald-900 px-5 py-3.5 font-semibold text-white hover:bg-emerald-950 disabled:opacity-50 sm:w-auto">{quantity >= 5 ? 'Cart limit reached' : 'Add to cart'}</button>
          <div className="mt-8 grid gap-3 sm:grid-cols-3">{[['PM2.5', 'µg/m³'], ['VOC', 'Index'], ['CO₂', 'ppm']].map(([label, unit]) => <div key={label} className="rounded-xl bg-slate-100 p-4"><p className="font-bold">{label}</p><p className="mt-1 text-sm text-slate-500">Readings in {unit}</p></div>)}</div>
        </div>
      </div>
      <div className="mt-16 grid gap-5 md:grid-cols-3">{[
        ['What is PM2.5?', 'Fine airborne particles 2.5 micrometres or smaller. Common sources include cooking, smoke, and dust.'],
        ['What does VOC mean?', 'Volatile organic compounds are gases from everyday products and activities. This model reports a sensor VOC Index, not a concentration in ppb.'],
        ['Why monitor CO₂?', 'Carbon dioxide builds up as people occupy a room. Its level can help you understand ventilation; it is not a direct measure of all indoor pollutants.'],
      ].map(([heading, body]) => <article key={heading} className="rounded-2xl border border-slate-200 p-6"><h2 className="font-display text-lg font-bold">{heading}</h2><p className="mt-3 text-sm leading-6 text-slate-600">{body}</p></article>)}</div>
      <div className="mt-8 rounded-2xl bg-amber-50 p-5 text-sm leading-6 text-amber-950">Smart IAQ readings are informational, can vary by placement and calibration, and do not diagnose illness or certify that a room is safe.</div>
    </div>
  );
}

function StorefrontPage({ page, product, quantity, setQuantity, user, setUser, onAdd, setError }) {
  const [orders, setOrders] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [formBusy, setFormBusy] = useState(false);
  const [success, setSuccess] = useState('');
  const [orderNumber, setOrderNumber] = useState('');
  const [trackEmail, setTrackEmail] = useState('');
  const [tracking, setTracking] = useState(null);
  const [address, setAddress] = useState({ fullName: '', phone: '', addressLine: '', city: '', state: '', postalCode: '' });
  const [ticket, setTicket] = useState({ subject: '', message: '', orderNumber: '' });

  useEffect(() => {
    if (!user || !['orders', 'support'].includes(page)) return;
    Promise.all([api.get('/orders'), api.get('/support/tickets')])
      .then(([orderData, ticketData]) => { setOrders(orderData.orders || []); setTickets(ticketData.tickets || []); })
      .catch((err) => setError(err.message));
  }, [page, user, setError]);

  const confirmedNumber = new URLSearchParams(window.location.search).get('order');
  const confirmedOrder = orders.find((order) => order.orderNumber === confirmedNumber);

  async function beginCheckout(event) {
    event.preventDefault();
    if (!user) return;
    setFormBusy(true);
    setError('');
    try {
      const payment = await api.post('/checkout', { productSlug: PRODUCT_SLUG, quantity, shippingAddress: address });
      await loadRazorpay();
      const checkout = new window.Razorpay({
        key: payment.razorpayKeyId,
        amount: payment.amount,
        currency: payment.currency,
        name: 'Smart IAQ',
        description: 'Smart IAQ Mini monitor',
        order_id: payment.razorpayOrderId,
        prefill: payment.customer,
        notes: { orderNumber: payment.orderNumber },
        theme: { color: '#065f46' },
        handler: async (response) => {
          try {
            await api.post('/payments/razorpay/verify', response);
            localStorage.removeItem('smartiaq_cart_quantity');
            window.location.assign(`/order-confirmation?order=${encodeURIComponent(payment.orderNumber)}`);
          } catch (err) {
            setError(err.message || 'Payment was received but could not be verified. Contact support with your order number.');
            setFormBusy(false);
          }
        },
        modal: {
          ondismiss: async () => {
            try { await api.post(`/orders/${encodeURIComponent(payment.orderId)}/cancel`, {}); } catch (err) { setError(err.message); }
            setFormBusy(false);
          },
        },
      });
      checkout.open();
    } catch (err) {
      setError(err.message || 'Could not start checkout.');
      setFormBusy(false);
    }
  }

  async function submitTicket(event) {
    event.preventDefault();
    setFormBusy(true);
    setError('');
    setSuccess('');
    try {
      await api.post('/support/tickets', ticket);
      setTicket({ subject: '', message: '', orderNumber: '' });
      setSuccess('Your support request has been submitted.');
      const result = await api.get('/support/tickets');
      setTickets(result.tickets || []);
    } catch (err) {
      setError(err.message || 'Could not submit your request.');
    } finally {
      setFormBusy(false);
    }
  }

  async function trackOrder(event) {
    event.preventDefault();
    setFormBusy(true);
    setError('');
    try {
      setTracking(await api.post('/orders/track', { orderNumber, email: trackEmail }));
    } catch (err) {
      setTracking(null);
      setError(err.message || 'Could not find that order.');
    } finally {
      setFormBusy(false);
    }
  }

  const pageTitle = {
    cart: 'Your cart',
    checkout: 'Secure checkout',
    orders: 'Your orders',
    support: 'Customer support',
    warranty: 'Warranty & returns',
    returns: 'Warranty & returns',
    contact: 'Contact Smart IAQ',
    'orders/track': 'Track your order',
    'order-confirmation': 'Order confirmed',
  }[page];

  if (page === 'store') return <HomePage product={product} onAdd={onAdd} quantity={quantity} />;
  if (page === 'product') return <ProductPage product={product} onAdd={onAdd} quantity={quantity} />;
  if (page === 'cart' && quantity === 0) {
    return (
      <main className="mx-auto min-h-[65vh] max-w-6xl px-4 py-10 sm:px-6">
        <p className="text-sm text-slate-500"><a href="/store">Home</a> <span className="mx-1">/</span> Cart</p>
        <h1 className="mt-3 font-display text-3xl font-bold">Your cart is empty</h1>
        <p className="mt-3 text-slate-600">Find the right monitor for your space.</p>
        <a href="/product" className="mt-6 inline-flex rounded-lg bg-emerald-800 px-5 py-3 font-semibold text-white">Explore Smart IAQ Mini</a>
      </main>
    );
  }
  if (page === 'checkout' && quantity === 0) {
    return (
      <main className="mx-auto min-h-[65vh] max-w-6xl px-4 py-10 sm:px-6">
        <p className="text-sm text-slate-500"><a href="/store">Home</a> <span className="mx-1">/</span> Checkout</p>
        <h1 className="mt-3 font-display text-3xl font-bold">Add a monitor before checkout</h1>
        <a href="/product" className="mt-6 inline-flex rounded-lg bg-emerald-800 px-5 py-3 font-semibold text-white">Explore Smart IAQ Mini</a>
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-[65vh] max-w-6xl px-4 py-10 sm:px-6">
      <p className="text-sm text-slate-500"><a href="/store">Home</a> <span className="mx-1">/</span> {pageTitle}</p>
      <h1 className="mt-3 font-display text-3xl font-bold">{pageTitle}</h1>
      {page === 'cart' && <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_340px]"><div className="flex min-w-0 flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:gap-5 sm:p-5"><img src="/src/assets/images/smart_iaq_monitor_1796985189443.jpg" alt="" className="h-36 w-full rounded-xl object-cover sm:h-28 sm:w-32" /><div className="min-w-0 flex-1"><h2 className="font-bold">{product?.name || 'Smart IAQ Mini'}</h2><p className="mt-1 text-sm text-slate-500">{product?.model}</p><label className="mt-4 flex items-center gap-2 text-sm">Quantity <select value={quantity} onChange={(event) => setQuantity(Number(event.target.value))} className="rounded border border-slate-300 p-2">{[1, 2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}</select></label></div><strong className="shrink-0 self-end sm:self-auto">{product ? money(product.price * quantity, product.currency) : '—'}</strong></div><aside className="h-fit rounded-2xl border border-slate-200 bg-white p-5"><h2 className="font-bold">Order summary</h2><div className="mt-4 flex justify-between text-sm"><span>Subtotal</span><span>{product ? money(product.price * quantity, product.currency) : '—'}</span></div><p className="mt-2 text-xs text-slate-500">Shipping and taxes confirmed at checkout.</p><a href="/checkout" className="mt-5 block rounded-lg bg-emerald-800 px-4 py-3 text-center font-semibold text-white">Continue to checkout</a></aside></div>}
      {page === 'checkout' && <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_350px]"><div className="space-y-6"><p className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-950">Payments are securely processed by Razorpay. Your card details are never stored by Smart IAQ.</p>{user ? <form onSubmit={beginCheckout} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5"><h2 className="font-bold">Shipping address</h2>{Object.entries({ fullName: 'Full name', phone: 'Phone', addressLine: 'Address', city: 'City', state: 'State', postalCode: 'PIN / postal code' }).map(([field, label]) => <label key={field} className="block text-sm font-medium">{label}<input required maxLength="160" value={address[field]} onChange={(event) => setAddress({ ...address, [field]: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5" autoComplete={field} /></label>)}<button disabled={formBusy || !product?.inStock} className="w-full rounded-lg bg-emerald-800 px-4 py-3 font-semibold text-white disabled:opacity-50">{formBusy ? 'Opening secure payment…' : `Pay ${product ? money(product.price * quantity, product.currency) : ''}`}</button><p className="text-xs text-slate-500">Orders can be tracked from your account after payment confirmation.</p></form> : <AuthForm onSignedIn={(nextUser) => { setUser(nextUser); setError(''); }} />}</div><aside className="h-fit rounded-2xl border border-slate-200 bg-white p-5"><h2 className="font-bold">Summary</h2><div className="mt-4 flex justify-between text-sm"><span>Smart IAQ Mini × {quantity}</span><span>{product ? money(product.price * quantity, product.currency) : '—'}</span></div><p className="mt-4 border-t border-slate-100 pt-4 text-lg font-bold">Total <span className="float-right">{product ? money(product.price * quantity, product.currency) : '—'}</span></p></aside></div>}
      {page === 'orders/track' && <form onSubmit={trackOrder} className="mt-8 max-w-xl space-y-4 rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-600">Enter your order number and the email used at checkout.</p><label className="block text-sm font-medium">Order number<input required value={orderNumber} onChange={(event) => setOrderNumber(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5" placeholder="SIAQ-…" /></label><label className="block text-sm font-medium">Checkout email<input required type="email" value={trackEmail} onChange={(event) => setTrackEmail(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5" /></label><button disabled={formBusy} className="rounded-lg bg-emerald-800 px-5 py-3 font-semibold text-white">{formBusy ? 'Looking up…' : 'Track order'}</button>{tracking && <div className="rounded-xl bg-emerald-50 p-4 text-sm"><p><strong>Order:</strong> {tracking.orderNumber}</p><p><strong>Status:</strong> {tracking.status}</p><p><strong>Payment:</strong> {tracking.paymentStatus}</p>{tracking.trackingNumber && <p><strong>Tracking:</strong> {tracking.trackingNumber}</p>}</div>}</form>}
      {page === 'order-confirmation' && <div className="mt-8 max-w-2xl rounded-2xl border border-emerald-200 bg-emerald-50 p-6"><div className="flex items-center gap-3"><PackageCheck className="h-8 w-8 text-emerald-800" /><div><h2 className="text-xl font-bold">Thank you for your order</h2><p className="mt-1 text-sm text-slate-600">Your payment has been verified.</p></div></div><p className="mt-5 text-sm"><strong>Order number:</strong> {confirmedNumber || 'Check your account for order details.'}</p><a href="/orders" className="mt-5 inline-flex items-center gap-2 font-semibold text-emerald-800">View your orders <ArrowRight className="h-4 w-4" /></a>{confirmedOrder && <p className="mt-3 text-sm text-slate-600">Status: {confirmedOrder.status}</p>}</div>}
      {['warranty', 'returns'].includes(page) && <div className="mt-8 grid gap-5 md:grid-cols-2"><article className="rounded-2xl border border-slate-200 bg-white p-6"><ShieldCheck className="h-6 w-6 text-emerald-800" /><h2 className="mt-3 font-bold">Warranty</h2><p className="mt-2 text-sm leading-6 text-slate-600">Keep your order confirmation and contact support with your serial number. Our team will confirm the warranty coverage and next steps for your product.</p></article><article className="rounded-2xl border border-slate-200 bg-white p-6"><PackageCheck className="h-6 w-6 text-emerald-800" /><h2 className="mt-3 font-bold">Returns</h2><p className="mt-2 text-sm leading-6 text-slate-600">Return eligibility and timelines depend on the purchase terms shown at checkout. Contact support with your order number before sending a product back; approved refunds are handled through the original payment method.</p></article></div>}
      {page === 'contact' && <div className="mt-8 max-w-2xl rounded-2xl border border-slate-200 bg-white p-6"><CircleHelp className="h-7 w-7 text-emerald-800" /><h2 className="mt-3 font-bold">We’re here to help</h2><p className="mt-2 text-sm leading-6 text-slate-600">For order, setup, or sensor questions, sign in and open a support ticket. For order status, use your order number and checkout email.</p><div className="mt-5 flex flex-wrap gap-3"><a href="/support" className="rounded-lg bg-emerald-800 px-4 py-3 font-semibold text-white">Contact support</a><a href="/orders/track" className="rounded-lg border border-slate-300 px-4 py-3 font-semibold">Track an order</a></div></div>}
      {page === 'orders' && (user ? <div className="mt-8 space-y-4">{orders.length ? orders.map((order) => <article key={order._id} className="rounded-2xl border border-slate-200 bg-white p-5"><div className="flex flex-wrap justify-between gap-3"><div><h2 className="font-bold">{order.orderNumber}</h2><p className="mt-1 text-sm text-slate-500">{new Date(order.createdAt).toLocaleDateString()}</p></div><span className="rounded-full bg-slate-100 px-3 py-1 text-sm">{order.status}</span></div><div className="mt-4 flex flex-wrap justify-between gap-2 text-sm"><span>{order.items?.map((item) => `${item.name} × ${item.quantity}`).join(', ')}</span><strong>{money(order.totalAmount, order.currency)}</strong></div>{order.trackingNumber && <p className="mt-2 text-sm text-slate-600">Tracking number: {order.trackingNumber}</p>}</article>) : <div className="rounded-2xl border border-slate-200 bg-white p-6 text-slate-600">No orders yet. <a className="font-semibold text-emerald-800" href="/product">Explore the monitor</a></div>}</div> : <div className="mt-8 max-w-lg"><AuthForm onSignedIn={(nextUser) => setUser(nextUser)} /></div>)}
      {page === 'support' && (user ? <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_1fr]"><form onSubmit={submitTicket} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5"><h2 className="font-bold">Send us a message</h2><label className="block text-sm font-medium">Subject<input required minLength="3" maxLength="120" value={ticket.subject} onChange={(event) => setTicket({ ...ticket, subject: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5" /></label><label className="block text-sm font-medium">Order number (optional)<input value={ticket.orderNumber} onChange={(event) => setTicket({ ...ticket, orderNumber: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5" /></label><label className="block text-sm font-medium">Message<textarea required minLength="10" maxLength="3000" rows="5" value={ticket.message} onChange={(event) => setTicket({ ...ticket, message: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5" /></label><button disabled={formBusy} className="rounded-lg bg-emerald-800 px-5 py-3 font-semibold text-white">{formBusy ? 'Sending…' : 'Submit request'}</button></form><section><h2 className="font-bold">Your support requests</h2><div className="mt-3 space-y-3">{tickets.length ? tickets.map((item) => <article key={item._id} className="rounded-xl border border-slate-200 bg-white p-4"><div className="flex justify-between gap-3"><strong>{item.subject}</strong><span className="text-xs uppercase text-slate-500">{item.status}</span></div><p className="mt-2 whitespace-pre-wrap text-sm text-slate-600">{item.message}</p>{item.reply && <div className="mt-3 rounded-lg bg-emerald-50 p-3 text-sm"><strong>Support reply</strong><p className="mt-1">{item.reply}</p></div>}</article>) : <p className="mt-3 text-sm text-slate-500">No support requests yet.</p>}</div></section></div> : <div className="mt-8 max-w-lg"><AuthForm onSignedIn={(nextUser) => setUser(nextUser)} /></div>)}
      {success && <p role="status" className="mt-4 text-sm font-medium text-emerald-800">{success}</p>}
      <div className="mt-10 flex items-center gap-2 text-xs text-slate-500"><CreditCard className="h-4 w-4" /> Payments are handled by Razorpay; Smart IAQ never stores full card details.</div>
    </main>
  );
}

export function Storefront() {
  const [product, setProduct] = useState(null);
  const [user, setUser] = useState(null);
  const [quantity, setQuantityState] = useState(readCart);
  const [error, setError] = useState('');
  const path = window.location.pathname.replace(/\/+$/, '') || '/store';
  const page = useMemo(() => {
    if (path === '/store' || path === '/') return 'store';
    if (path === '/product') return 'product';
    if (path === '/cart') return 'cart';
    if (path === '/checkout') return 'checkout';
    if (path === '/orders/track') return 'orders/track';
    if (path === '/orders') return 'orders';
    if (path === '/support') return 'support';
    if (path === '/warranty') return 'warranty';
    if (path === '/returns') return 'returns';
    if (path === '/contact') return 'contact';
    if (path === '/order-confirmation') return 'order-confirmation';
    return 'store';
  }, [path]);

  useEffect(() => {
    let active = true;
    api.get('/store/products')
      .then((result) => { if (active) setProduct(result.products?.find((item) => item.slug === PRODUCT_SLUG) || null); })
      .catch((err) => { if (active) setError(err.message || 'Could not load the product catalog.'); });
    api.post('/auth/refresh', {})
      .then((result) => {
        if (active && result?.accessToken) {
          setAccessToken(result.accessToken);
          setUser(result.user);
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    try { localStorage.setItem('smartiaq_cart_quantity', String(quantity)); } catch {}
  }, [quantity]);

  const setQuantity = (next) => setQuantityState(Math.max(0, Math.min(5, Number(next) || 0)));
  const handleSignOut = async () => {
    try {
      await api.post('/auth/logout', {});
    } catch (err) {
      setError(err.message || 'Could not complete server sign-out. The local session was cleared.');
    } finally {
      setAccessToken(null);
      setUser(null);
    }
  };
  const onAdd = () => {
    const next = Math.min(5, quantity + 1);
    setQuantity(next);
    try { localStorage.setItem('smartiaq_cart_quantity', String(next)); } catch {}
    window.location.assign('/cart');
  };

  const [storeMoreOpen, setStoreMoreOpen] = useState(false);
  const navigateToApp = (view) => {
    window.location.assign(view === 'dashboard' ? '/' : `/?view=${encodeURIComponent(view)}`);
  };

  return (
    <div className="min-h-screen bg-white text-slate-900 pb-20 lg:pb-0">
      <Header quantity={quantity} user={user} onSignOut={handleSignOut} />
      {error && <div role="alert" className="mx-auto mt-4 max-w-6xl rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}
      <StorefrontPage page={page} product={product} quantity={quantity} setQuantity={setQuantity} user={user} setUser={setUser} onAdd={onAdd} setError={setError} />
      <Footer />
      <MobileBottomNav
        activeTab="shop"
        onSelectTab={navigateToApp}
        onOpenMore={() => setStoreMoreOpen(true)}
      />
      {storeMoreOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 flex items-end bg-slate-950/60 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="More navigation"
        >
          <div className="w-full rounded-t-2xl border-t border-slate-200 bg-white p-5 space-y-2 shadow-xl">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <span className="text-sm font-semibold text-slate-900">{user ? user.name : 'Menu'}</span>
              <button type="button" onClick={() => setStoreMoreOpen(false)} aria-label="Close" className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500">
                <X className="w-5 h-5" />
              </button>
            </div>
            {user?.role === 'admin' && (
              <>
                <a href="/?view=admin" className="flex min-h-[48px] items-center gap-3 rounded-lg px-3 text-sm font-medium text-slate-800 hover:bg-slate-50">Admin dashboard</a>
                <a href="/?view=commerce" className="flex min-h-[48px] items-center gap-3 rounded-lg px-3 text-sm font-medium text-slate-800 hover:bg-slate-50">Store operations</a>
              </>
            )}
            <a href="/orders" className="flex min-h-[48px] items-center gap-3 rounded-lg px-3 text-sm font-medium text-slate-800 hover:bg-slate-50">My orders</a>
            <a href="/support" className="flex min-h-[48px] items-center gap-3 rounded-lg px-3 text-sm font-medium text-slate-800 hover:bg-slate-50">Customer support</a>
            <a href="/?view=settings" className="flex min-h-[48px] items-center gap-3 rounded-lg px-3 text-sm font-medium text-slate-800 hover:bg-slate-50">Account & Settings</a>
            <a href="/?view=help" className="flex min-h-[48px] items-center gap-3 rounded-lg px-3 text-sm font-medium text-slate-800 hover:bg-slate-50">Mobile manual & Feedback</a>
          </div>
        </div>
      )}
    </div>
  );
}
