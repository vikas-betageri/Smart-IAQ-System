import React, { useEffect, useState } from 'react';
import {
  Check,
  Minus,
  PackageCheck,
  Plus,
  ShoppingBag,
  X,
} from 'lucide-react';
import monitorImage from '../assets/images/smart_iaq_monitor_1796985189443.jpg';
import { api, setAccessToken } from '../lib/api.js';
import { MobileBottomNav } from './MobileBottomNav.jsx';
import { ErrorBanner, LoadingSkeleton } from './SharedUI.jsx';

function formatMoney(amount, currency = 'INR') {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(Number(amount) || 0);
}

function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = resolve;
    script.onerror = () => reject(new Error('Could not load the payment form.'));
    document.body.appendChild(script);
  });
}

function InlineAuthForm({ onSignedIn }) {
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setInfo('');
    try {
      const res =
        mode === 'login'
          ? await api.post('/auth/login', { email, password })
          : await api.post('/auth/register', { name, email, password, acceptedTerms });
      if (res.pendingApproval) {
        setInfo(res.message || 'Account created! Wait for administrator approval before signing in.');
        setPassword('');
        setMode('login');
        return;
      }
      setAccessToken(res.accessToken);
      onSignedIn(res.accessToken, res.user);
    } catch (err) {
      setError(err.message || 'Could not sign in.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3.5">
      <p className="text-xs text-slate-600 dark:text-zinc-400">
        {mode === 'login' ? 'Sign in to place your order.' : 'Create an account to order a monitor.'}
      </p>
      {mode === 'register' && (
        <label className="block text-xs font-medium text-slate-700 dark:text-zinc-200">
          Full name
          <input required minLength="2" value={name} onChange={(e) => setName(e.target.value)} className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-[#3B3B40] bg-transparent px-3 text-sm" />
        </label>
      )}
      <label className="block text-xs font-medium text-slate-700 dark:text-zinc-200">
        Email
        <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-[#3B3B40] bg-transparent px-3 text-sm" />
      </label>
      <label className="block text-xs font-medium text-slate-700 dark:text-zinc-200">
        Password
        <input required type="password" minLength="8" value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-[#3B3B40] bg-transparent px-3 text-sm" />
      </label>
      {mode === 'register' && (
        <label className="flex items-start gap-2 text-xs text-slate-600 dark:text-zinc-400">
          <input type="checkbox" checked={acceptedTerms} onChange={(e) => setAcceptedTerms(e.target.checked)} required className="mt-0.5" />
          <span>I agree to the terms and privacy notice.</span>
        </label>
      )}
      {info && <p role="status" className="rounded-lg bg-emerald-50 dark:bg-emerald-950/45 p-3 text-xs text-emerald-800 dark:text-emerald-200">{info}</p>}
      {error && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{error}</p>}
      <button disabled={busy} className="w-full min-h-[46px] rounded-xl bg-[#0F6B52] hover:bg-[#0B533F] text-white text-sm font-semibold disabled:opacity-60">
        {busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
      </button>
      <button
        type="button"
        onClick={() => {
          setError('');
          setInfo('');
          setMode(mode === 'login' ? 'register' : 'login');
        }}
        className="w-full text-xs font-medium text-[#0F6B52] dark:text-emerald-400 hover:underline py-1"
      >
        {mode === 'login' ? 'New here? Create an account' : 'Already have an account? Sign in'}
      </button>
    </form>
  );
}

// Clean, focused Shop view: shows only devices available for buying with an in-page order modal.
// Never redirects to home or unmounts the bottom navigation bar.
export function Storefront({ user: externalUser, onAuthSuccess, onNavigate, embedded = false }) {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [quantity, setQuantity] = useState(1);
  const [address, setAddress] = useState({
    fullName: '',
    phone: '',
    addressLine: '',
    city: '',
    state: '',
    postalCode: '',
  });
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');
  const [orderDone, setOrderDone] = useState(null);
  const [localUser, setLocalUser] = useState(externalUser || null);
  const [storeMoreOpen, setStoreMoreOpen] = useState(false);

  const activeUser = externalUser || localUser;

  useEffect(() => {
    setLocalUser(externalUser || null);
  }, [externalUser]);

  const loadProducts = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/store/products');
      setProducts(res.products || []);
    } catch (err) {
      setError(err.message || 'Could not load available devices.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProducts();
  }, []);

  const openOrderModal = (product) => {
    setSelectedProduct(product);
    setQuantity(1);
    setCheckoutError('');
    setOrderDone(null);
  };

  const closeOrderModal = () => {
    if (checkoutBusy) return;
    setSelectedProduct(null);
    setCheckoutError('');
  };

  const handleCheckout = async (e) => {
    e.preventDefault();
    if (!selectedProduct || !activeUser) return;
    setCheckoutBusy(true);
    setCheckoutError('');
    try {
      const payment = await api.post('/checkout', {
        productSlug: selectedProduct.slug,
        quantity,
        shippingAddress: address,
      });
      await loadRazorpay();
      const checkout = new window.Razorpay({
        key: payment.razorpayKeyId,
        amount: payment.amount,
        currency: payment.currency,
        name: 'Smart IAQ',
        description: selectedProduct.name,
        order_id: payment.razorpayOrderId,
        prefill: payment.customer,
        notes: { orderNumber: payment.orderNumber },
        theme: { color: '#0F6B52' },
        handler: async (response) => {
          try {
            await api.post('/payments/razorpay/verify', response);
            setOrderDone({ orderNumber: payment.orderNumber, productName: selectedProduct.name, quantity });
            loadProducts();
          } catch (err) {
            setCheckoutError(err.message || `Payment received, verification failed. Save order #${payment.orderNumber}.`);
          } finally {
            setCheckoutBusy(false);
          }
        },
        modal: {
          ondismiss: async () => {
            await api.post(`/orders/${encodeURIComponent(payment.orderId)}/cancel`, {}).catch(() => {});
            setCheckoutBusy(false);
          },
        },
      });
      checkout.open();
    } catch (err) {
      setCheckoutError(err.message || 'Could not start checkout.');
      setCheckoutBusy(false);
    }
  };

  const handleBottomNav = (view) => {
    if (view === 'shop') return;
    if (onNavigate) {
      onNavigate(view);
    } else {
      window.location.assign(view === 'dashboard' ? '/' : `/?view=${encodeURIComponent(view)}`);
    }
  };

  const content = (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#0F6B52] dark:text-emerald-400">
            Shop
          </p>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-zinc-100 mt-0.5">
            Available Devices
          </h1>
          <p className="text-sm text-slate-600 dark:text-zinc-400 mt-0.5">
            Choose a Smart IAQ monitor to order.
          </p>
        </div>
        <div className="w-10 h-10 rounded-xl bg-[#0F6B52]/10 dark:bg-emerald-500/15 text-[#0F6B52] dark:text-emerald-300 flex items-center justify-center shrink-0">
          <ShoppingBag className="w-5 h-5" aria-hidden="true" />
        </div>
      </div>

      <ErrorBanner message={error} onRetry={loadProducts} />

      {loading ? (
        <LoadingSkeleton rows={2} />
      ) : products.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-[#242428] bg-white dark:bg-[#121214] p-8 text-center">
          <ShoppingBag className="w-8 h-8 mx-auto text-slate-400 mb-3" />
          <p className="text-sm font-semibold text-slate-900 dark:text-zinc-100">No devices available right now</p>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">Please check back soon.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {products.map((product) => (
            <article
              key={product.id || product.slug}
              className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-[#242428] bg-white dark:bg-[#121214] shadow-sm"
            >
              <div className="relative aspect-[4/3] bg-slate-100 dark:bg-[#18181B]">
                <img
                  src={monitorImage}
                  alt={product.name}
                  className="w-full h-full object-cover"
                />
                <span
                  className={`absolute top-3 right-3 rounded-full px-2.5 py-1 text-[11px] font-semibold backdrop-blur ${
                    product.inStock
                      ? 'bg-emerald-600/90 text-white'
                      : 'bg-slate-800/85 text-white'
                  }`}
                >
                  {product.inStock ? 'In stock' : 'Out of stock'}
                </span>
              </div>

              <div className="flex-1 flex flex-col p-4 sm:p-5 space-y-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                    {product.model}
                  </p>
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-zinc-100 mt-0.5">
                    {product.name}
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-zinc-400 mt-1 leading-relaxed">
                    {product.description}
                  </p>
                </div>

                {Array.isArray(product.specs) && product.specs.length > 0 && (
                  <ul className="space-y-1.5 text-xs text-slate-600 dark:text-zinc-300">
                    {product.specs.slice(0, 4).map((spec) => (
                      <li key={spec} className="flex items-start gap-2">
                        <Check className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#0F6B52] dark:text-emerald-400" />
                        <span>{spec}</span>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="mt-auto pt-3 border-t border-slate-100 dark:border-[#222226] flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-zinc-400">Price</p>
                    <p className="font-mono-num text-xl font-bold text-slate-900 dark:text-zinc-100">
                      {formatMoney(product.price, product.currency)}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!product.inStock}
                    onClick={() => openOrderModal(product)}
                    className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-xl bg-[#0F6B52] hover:bg-[#0B533F] text-white text-sm font-semibold transition-colors disabled:opacity-50"
                  >
                    <ShoppingBag className="w-4 h-4" />
                    <span>{product.inStock ? 'Buy now' : 'Unavailable'}</span>
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* In-page Order Modal (never redirects away from Shop) */}
      {selectedProduct && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 dark:bg-black/75 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label={`Order ${selectedProduct.name}`}
        >
          <div className="w-full sm:max-w-md max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-[#27272B] bg-white dark:bg-[#121214] p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-[#222226]">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-zinc-100">
                  {orderDone ? 'Order Confirmed' : selectedProduct.name}
                </h3>
                {!orderDone && (
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    {formatMoney(selectedProduct.price, selectedProduct.currency)} each
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={closeOrderModal}
                aria-label="Close"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-[#1E1E22]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {orderDone ? (
              <div className="space-y-4 text-center py-2">
                <div className="w-12 h-12 mx-auto rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-[#0F6B52] dark:text-emerald-300 flex items-center justify-center">
                  <PackageCheck className="w-6 h-6" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                    Thank you for your order!
                  </p>
                  <p className="text-xs text-slate-600 dark:text-zinc-400 mt-1">
                    {orderDone.productName} × {orderDone.quantity}
                  </p>
                  <p className="font-mono-num text-xs font-bold text-[#0F6B52] dark:text-emerald-400 mt-2">
                    Order #{orderDone.orderNumber}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closeOrderModal}
                  className="w-full min-h-[44px] rounded-xl bg-[#0F6B52] text-white text-sm font-semibold"
                >
                  Done
                </button>
              </div>
            ) : !activeUser ? (
              <InlineAuthForm
                onSignedIn={(token, authedUser) => {
                  setLocalUser(authedUser);
                  onAuthSuccess?.(token, authedUser);
                }}
              />
            ) : (
              <form onSubmit={handleCheckout} className="space-y-4">
                <div className="flex items-center justify-between rounded-xl bg-slate-50 dark:bg-[#18181B] border border-slate-200 dark:border-[#27272B] p-3">
                  <span className="text-xs font-semibold text-slate-700 dark:text-zinc-200">Quantity</span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                      aria-label="Decrease quantity"
                      className="w-9 h-9 rounded-lg border border-slate-300 dark:border-[#3B3B40] flex items-center justify-center"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="font-mono-num text-sm font-bold w-5 text-center">{quantity}</span>
                    <button
                      type="button"
                      onClick={() => setQuantity((q) => Math.min(5, q + 1))}
                      aria-label="Increase quantity"
                      className="w-9 h-9 rounded-lg border border-slate-300 dark:border-[#3B3B40] flex items-center justify-center"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {[
                    ['fullName', 'Full name', true],
                    ['phone', 'Phone', true],
                    ['addressLine', 'Street address', false],
                    ['city', 'City', true],
                    ['state', 'State', true],
                    ['postalCode', 'PIN / Postal code', true],
                  ].map(([field, label, half]) => (
                    <label
                      key={field}
                      className={`block text-xs font-medium text-slate-700 dark:text-zinc-200 ${half ? '' : 'sm:col-span-2'}`}
                    >
                      {label}
                      <input
                        required
                        maxLength="160"
                        value={address[field]}
                        onChange={(e) => setAddress({ ...address, [field]: e.target.value })}
                        className="mt-1 w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-[#3B3B40] bg-transparent px-3 text-sm"
                      />
                    </label>
                  ))}
                </div>

                {checkoutError && (
                  <p role="alert" className="rounded-lg bg-red-50 dark:bg-red-950/45 border border-red-200 dark:border-red-900/70 p-3 text-xs text-red-700 dark:text-red-300">
                    {checkoutError}
                  </p>
                )}

                <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-[#222226]">
                  <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">Total</span>
                  <strong className="font-mono-num text-lg text-slate-900 dark:text-zinc-100">
                    {formatMoney(selectedProduct.price * quantity, selectedProduct.currency)}
                  </strong>
                </div>

                <button
                  type="submit"
                  disabled={checkoutBusy}
                  className="w-full min-h-[46px] rounded-xl bg-[#0F6B52] hover:bg-[#0B533F] text-white text-sm font-semibold disabled:opacity-60"
                >
                  {checkoutBusy ? 'Opening payment…' : `Pay ${formatMoney(selectedProduct.price * quantity, selectedProduct.currency)}`}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );

  // When rendered inside SmartIAQShell, the shell already provides header, padding, and MobileBottomNav.
  if (embedded) return content;

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#09090A] text-slate-900 dark:text-zinc-100 pb-24 lg:pb-10">
      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {content}
      </main>
      <MobileBottomNav
        activeTab="shop"
        onSelectTab={handleBottomNav}
        onOpenMore={() => setStoreMoreOpen(true)}
      />
      {storeMoreOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 flex items-end bg-slate-950/60 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="More navigation"
        >
          <div className="w-full rounded-t-2xl border-t border-slate-200 dark:border-[#27272B] bg-white dark:bg-[#121214] p-5 space-y-2 shadow-xl">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-[#222226]">
              <span className="text-sm font-semibold">{activeUser ? activeUser.name : 'Menu'}</span>
              <button type="button" onClick={() => setStoreMoreOpen(false)} aria-label="Close" className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500">
                <X className="w-5 h-5" />
              </button>
            </div>
            <button type="button" onClick={() => handleBottomNav('dashboard')} className="w-full text-left min-h-[48px] px-3 rounded-lg text-sm font-medium hover:bg-slate-50 dark:hover:bg-[#1B1B1E]">Dashboard</button>
            <button type="button" onClick={() => handleBottomNav('settings')} className="w-full text-left min-h-[48px] px-3 rounded-lg text-sm font-medium hover:bg-slate-50 dark:hover:bg-[#1B1B1E]">Account & Settings</button>
            <button type="button" onClick={() => handleBottomNav('help')} className="w-full text-left min-h-[48px] px-3 rounded-lg text-sm font-medium hover:bg-slate-50 dark:hover:bg-[#1B1B1E]">Mobile Manual & Feedback</button>
          </div>
        </div>
      )}
    </div>
  );
}
