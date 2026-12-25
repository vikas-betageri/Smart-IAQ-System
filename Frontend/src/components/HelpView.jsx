import React, { useEffect, useState } from 'react';
import {
  Activity,
  Bell,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Cpu,
  Download,
  HelpCircle,
  MessageSquare,
  Send,
  Share,
  Smartphone,
  Star,
  Terminal,
} from 'lucide-react';
import { api } from '../lib/api.js';
import { formatFullTimestamp } from '../lib/format.js';
import { useI18n } from '../lib/i18n.js';
import { ErrorBanner } from './SharedUI.jsx';

const FAQ_ITEMS = [
  {
    q: 'How do hardware Wi-Fi setup and web pairing differ?',
    a: 'Wi-Fi configuration happens directly on your physical Smart IAQ monitor following the hardware quick-start steps. Once the monitor reaches the internet, you enter its single-use pairing code in this web app to link it to your account.',
  },
  {
    q: 'Where do I find my pairing code, and what if it fails?',
    a: 'Your 12-character pairing code (for example, PAIR-XXXX-XXXX) is printed on the setup card inside the box or shown on the monitor screen during setup. Public serial numbers cannot be used to pair a monitor. If a code is invalid, expired, or already claimed, reset the monitor or generate a fresh pairing credential.',
  },
  {
    q: 'What do Online, Stale, and Offline mean?',
    a: 'Online means a valid reading arrived within the expected reporting interval. Stale means the latest reading is older than the expected interval (for example, over 3 minutes). Offline means no recent reading has been received (over 15 minutes)—current room air quality is unknown, so live readings are hidden until the monitor reports again.',
  },
  {
    q: 'How should I interpret PM2.5, VOC, and CO₂?',
    a: 'PM2.5 (µg/m³) tracks fine airborne particles from cooking, smoke, or dust. VOC tracks volatile organic compounds from cleaning products, paints, or aerosols—either as a sensor index (1–500) or in ppb depending on hardware model. CO₂ (ppm) is a ventilation indicator rather than a direct measure of all indoor pollutants. Readings are informational only and are not medical advice.',
  },
  {
    q: 'Why did a spike not trigger an alert right away?',
    a: 'Alert rules require a reading to remain above your configured threshold for a short persistence window (such as 3–5 minutes). This avoids unnecessary alerts from brief, transient spikes like opening an oven door.',
  },
];

export function HelpView({ devices, onDataMutated, timezone, pwaInstall, pushState }) {
  const { t, language } = useI18n();
  const [openIdx, setOpenIdx] = useState(0);
  const [manualTab, setManualTab] = useState('android'); // 'android' | 'ios' | 'alerts' | 'monitor'
  const [simDeviceId, setSimDeviceId] = useState(devices[0]?.deviceId || '');
  const [simBusy, setSimBusy] = useState(false);
  const [simResult, setSimResult] = useState(null);
  const [simError, setSimError] = useState('');
  const [logs, setLogs] = useState(null);
  const [loadingLogs, setLoadingLogs] = useState(false);

  // Feedback form state
  const [rating, setRating] = useState(5);
  const [category, setCategory] = useState('app');
  const [fbMessage, setFbMessage] = useState('');
  const [fbBusy, setFbBusy] = useState(false);
  const [fbNotice, setFbNotice] = useState('');
  const [fbError, setFbError] = useState('');
  const [myFeedback, setMyFeedback] = useState([]);

  useEffect(() => {
    api.get('/feedback/mine')
      .then((res) => setMyFeedback(res.feedback || []))
      .catch(() => {});
  }, []);

  const submitFeedback = async (e) => {
    e.preventDefault();
    setFbBusy(true);
    setFbNotice('');
    setFbError('');
    try {
      await api.post('/feedback', { rating, category, message: fbMessage });
      setFbMessage('');
      setRating(5);
      setFbNotice('Thank you! Your feedback has been sent to the admin team.');
      const res = await api.get('/feedback/mine');
      setMyFeedback(res.feedback || []);
    } catch (err) {
      setFbError(err.message || 'Could not submit feedback.');
    } finally {
      setFbBusy(false);
    }
  };

  const activeSimDeviceId = devices.some((d) => d.deviceId === simDeviceId)
    ? simDeviceId
    : devices[0]?.deviceId || '';

  const runSimulation = async (scenario) => {
    if (!activeSimDeviceId) return;
    setSimBusy(true);
    setSimError('');
    setSimResult(null);
    try {
      const res = await api.post('/sandbox/simulate-reading', {
        deviceId: activeSimDeviceId,
        scenario,
      });
      setSimResult(res);
      onDataMutated();
    } catch (err) {
      setSimError(err.message || 'Simulation request returned an error.');
    } finally {
      setSimBusy(false);
    }
  };

  const loadLogs = async () => {
    setLoadingLogs(true);
    try {
      const res = await api.get('/ops/logs');
      setLogs(res.logs || []);
    } catch (err) {
      setSimError(err.message || 'Could not load operational logs.');
    } finally {
      setLoadingLogs(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-zinc-100">{t('help.title')}</h1>
        <p className="text-sm text-slate-600 dark:text-zinc-400 mt-0.5">{t('help.subtitle')}</p>
      </div>

      {/* MOBILE USER MANUAL */}
      <section className="bg-white dark:bg-[#121214] border border-emerald-200 dark:border-emerald-900/60 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#0F6B52]/10 dark:bg-emerald-500/15 text-[#0F6B52] dark:text-emerald-300 flex items-center justify-center shrink-0">
            <BookOpen className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#0F6B52] dark:text-emerald-400">Mobile-first guide</p>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-zinc-100">User Manual: Install & Monitor on Mobile</h2>
            <p className="text-xs text-slate-600 dark:text-zinc-400 mt-0.5">
              Step-by-step instructions to install Smart IAQ as a mobile app, allow alert pop-ups, and monitor your air daily.
            </p>
          </div>
        </div>

        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {[
            ['android', 'Android Install'],
            ['ios', 'iPhone / iPad'],
            ['alerts', 'Notifications'],
            ['monitor', 'Monitoring'],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setManualTab(key)}
              className={`shrink-0 min-h-[40px] px-3.5 rounded-full text-xs font-semibold border transition-colors ${
                manualTab === key
                  ? 'bg-[#0F6B52] text-white border-[#0F6B52]'
                  : 'bg-slate-50 dark:bg-[#18181B] text-slate-700 dark:text-zinc-300 border-slate-200 dark:border-[#2C2C31]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {manualTab === 'android' && (
          <div className="space-y-3 text-sm text-slate-700 dark:text-zinc-300">
            <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-zinc-100">
              <Smartphone className="w-4 h-4 text-[#0F6B52] dark:text-emerald-400" />
              <span>Installing on Android (Google Chrome)</span>
            </div>
            <ol className="list-decimal pl-5 space-y-2 text-xs sm:text-sm leading-relaxed">
              <li>Open <strong>https://smart-iaq-system-b.vercel.app</strong> in <strong>Google Chrome</strong>.</li>
              <li>Tap the <strong>Install Smart IAQ</strong> button below (or tap the <strong>⋮ three-dot menu</strong> in the top-right corner of Chrome).</li>
              <li>Select <strong>Add to Home screen</strong> or <strong>Install app</strong> and confirm.</li>
              <li>Launch <strong>Smart IAQ</strong> from your home screen icon for full-screen mobile access.</li>
              <li>Sign in — if you just registered, wait for administrator approval before logging in.</li>
            </ol>
            {pwaInstall && !pwaInstall.isInstalled && (
              <button
                type="button"
                onClick={pwaInstall.promptInstall}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl bg-[#0F6B52] hover:bg-[#0B533F] text-white text-xs font-semibold"
              >
                <Download className="w-4 h-4" /> Install app now
              </button>
            )}
          </div>
        )}

        {manualTab === 'ios' && (
          <div className="space-y-3 text-sm text-slate-700 dark:text-zinc-300">
            <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-zinc-100">
              <Share className="w-4 h-4 text-[#0F6B52] dark:text-emerald-400" />
              <span>Installing on iPhone / iPad (Safari)</span>
            </div>
            <ol className="list-decimal pl-5 space-y-2 text-xs sm:text-sm leading-relaxed">
              <li>Open <strong>https://smart-iaq-system-b.vercel.app</strong> in <strong>Safari</strong> (iOS requires Safari to install web apps).</li>
              <li>Tap the <strong>Share</strong> button (square with upward arrow) at the bottom of Safari.</li>
              <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
              <li>Tap <strong>Add</strong> in the top-right corner.</li>
              <li><strong>Important for alerts:</strong> Always open Smart IAQ from the new Home Screen icon (not inside Safari) to enable push notifications on iOS 16.4+.</li>
            </ol>
          </div>
        )}

        {manualTab === 'alerts' && (
          <div className="space-y-3 text-sm text-slate-700 dark:text-zinc-300">
            <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-zinc-100">
              <Bell className="w-4 h-4 text-[#0F6B52] dark:text-emerald-400" />
              <span>Enabling Mobile Notification Pop-ups</span>
            </div>
            <ol className="list-decimal pl-5 space-y-2 text-xs sm:text-sm leading-relaxed">
              <li>Tap <strong>Allow notifications</strong> below. Your phone browser will display the system permission pop-up.</li>
              <li>Tap <strong>Allow</strong>. A confirmation notification will appear right away.</li>
              <li>If you accidentally tapped Block: open phone <strong>Settings → Apps / Safari / Chrome → Notifications</strong> (or tap the lock icon next to the URL) and change Notifications to <strong>Allow</strong>.</li>
              <li>Use <strong>Send test alert</strong> anytime to confirm pop-ups appear on your phone lock screen.</li>
            </ol>
            {pushState && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={pushState.busy}
                  onClick={pushState.enableMobileNotifications}
                  className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl bg-[#0F6B52] hover:bg-[#0B533F] text-white text-xs font-semibold disabled:opacity-60"
                >
                  <Bell className="w-4 h-4" />
                  {pushState.permission === 'granted' ? 'Re-sync notifications' : 'Allow notifications'}
                </button>
                {pushState.permission === 'granted' && (
                  <button
                    type="button"
                    disabled={pushState.busy}
                    onClick={pushState.sendTestNotification}
                    className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl border border-emerald-300 dark:border-emerald-800 text-[#0F6B52] dark:text-emerald-300 text-xs font-semibold"
                  >
                    <Send className="w-4 h-4" /> Send test alert
                  </button>
                )}
              </div>
            )}
            {pushState?.error && <p className="text-xs text-red-600 dark:text-red-400">{pushState.error}</p>}
            {pushState?.statusMsg && !pushState?.error && <p className="text-xs text-[#0F6B52] dark:text-emerald-300">{pushState.statusMsg}</p>}
          </div>
        )}

        {manualTab === 'monitor' && (
          <div className="space-y-3 text-xs sm:text-sm text-slate-700 dark:text-zinc-300 leading-relaxed">
            <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-zinc-100">
              <Activity className="w-4 h-4 text-[#0F6B52] dark:text-emerald-400" />
              <span>Daily Mobile Monitoring Workflow</span>
            </div>
            <ul className="list-disc pl-5 space-y-2">
              <li><strong>Bottom Navigation Bar:</strong> Switch instantly between <strong>Home</strong> (live air status), <strong>Devices</strong> (pair & configure thresholds), <strong>History</strong> (24h / 7d / 30d charts), <strong>Alerts</strong> (active warnings), <strong>Shop</strong> (order monitors — the bottom bar stays visible!), and <strong>More</strong> (Settings, Manual, Feedback).</li>
              <li><strong>PM2.5 (µg/m³):</strong> Fine dust & smoke. Normal ≤ 15, Elevated 16–35, High &gt; 35.</li>
              <li><strong>VOC Index:</strong> Chemical vapors & odors. Normal ≤ 150, Elevated 151–250, High &gt; 250.</li>
              <li><strong>CO₂ (ppm):</strong> Ventilation check. Normal ≤ 1000, Elevated 1001–1500, High &gt; 1500. Open a window when CO₂ stays elevated.</li>
              <li><strong>Offline?</strong> Check monitor power/Wi-Fi. Old readings are hidden if offline &gt; 15 minutes so you never mistake stale data for live air.</li>
            </ul>
          </div>
        )}
      </section>

      {/* USER FEEDBACK FORM */}
      <section className="bg-white dark:bg-[#121214] border border-slate-200 dark:border-[#242428] rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-300 flex items-center justify-center shrink-0">
            <MessageSquare className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-zinc-100">Send Feedback</h2>
            <p className="text-xs text-slate-600 dark:text-zinc-400 mt-0.5">
              Share your experience or suggest improvements — the admin team reviews every submission.
            </p>
          </div>
        </div>

        <form onSubmit={submitFeedback} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <span className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1.5">Your rating</span>
              <div className="flex items-center gap-1" role="radiogroup" aria-label="Rating">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setRating(n)}
                    aria-label={`${n} star${n === 1 ? '' : 's'}`}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-[#1E1E22]"
                  >
                    <Star className={`w-6 h-6 ${n <= rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300 dark:text-zinc-600'}`} />
                  </button>
                ))}
              </div>
            </div>
            <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
              Category
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="mt-1.5 block min-h-[44px] rounded-xl border border-slate-300 dark:border-[#3B3B40] bg-white dark:bg-[#141416] px-3 text-sm text-slate-900 dark:text-zinc-100"
              >
                <option value="app">Mobile App</option>
                <option value="monitor">Air Monitor</option>
                <option value="alerts">Notifications / Alerts</option>
                <option value="general">General</option>
                <option value="other">Other</option>
              </select>
            </label>
          </div>

          <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400">
            Message
            <textarea
              required
              minLength="5"
              maxLength="2000"
              rows="3"
              value={fbMessage}
              onChange={(e) => setFbMessage(e.target.value)}
              placeholder="Tell us what works well or what we can improve…"
              className="mt-1.5 w-full rounded-xl border border-slate-300 dark:border-[#3B3B40] bg-transparent px-3.5 py-2.5 text-sm text-slate-900 dark:text-zinc-100"
            />
          </label>

          {fbError && <ErrorBanner message={fbError} />}
          {fbNotice && (
            <div role="status" className="rounded-xl bg-emerald-50 dark:bg-emerald-950/45 border border-emerald-200 dark:border-emerald-900/70 px-4 py-3 text-xs font-medium text-emerald-900 dark:text-emerald-200">
              {fbNotice}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="submit"
              disabled={fbBusy}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-xl bg-[#0F6B52] hover:bg-[#0B533F] text-white text-sm font-semibold disabled:opacity-60"
            >
              <Send className="w-4 h-4" />
              <span>{fbBusy ? 'Sending…' : 'Submit feedback'}</span>
            </button>
            <a href="/support" className="text-xs font-semibold text-[#0F6B52] dark:text-emerald-400 hover:underline">
              Need order or technical support? Contact Support →
            </a>
          </div>
        </form>

        {myFeedback.length > 0 && (
          <div className="pt-4 border-t border-slate-100 dark:border-[#222226] space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">Your recent feedback</h3>
            {myFeedback.slice(0, 5).map((item) => (
              <div key={item._id} className="rounded-xl bg-slate-50 dark:bg-[#18181B] border border-slate-200 dark:border-[#27272B] p-3 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-800 dark:text-zinc-200">★ {item.rating}/5 · {item.category}</span>
                  <span className="uppercase text-[10px] font-semibold text-slate-500">{item.status}</span>
                </div>
                <p className="text-slate-600 dark:text-zinc-300">{item.message}</p>
                {item.adminNote && (
                  <p className="text-[#0F6B52] dark:text-emerald-300 pt-1"><strong>Admin note:</strong> {item.adminNote}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="bg-white dark:bg-[#121214] border border-slate-200 dark:border-[#242428] rounded-xl divide-y divide-slate-200 dark:divide-[#222226]">
        {FAQ_ITEMS.map((item, idx) => {
          const isOpen = openIdx === idx;
          return (
            <div key={idx}>
              <button
                type="button"
                onClick={() => setOpenIdx(isOpen ? -1 : idx)}
                aria-expanded={isOpen}
                className="w-full px-5 py-4 min-h-[52px] text-left flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-[#18181B] transition-colors"
              >
                <span className="text-sm font-semibold text-slate-900 dark:text-zinc-100">{item.q}</span>
                {isOpen ? (
                  <ChevronUp className="w-4 h-4 text-slate-500 dark:text-zinc-400 shrink-0" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-500 dark:text-zinc-400 shrink-0" aria-hidden="true" />
                )}
              </button>
              {isOpen && (
                <div className="px-5 pb-4 text-sm text-slate-600 dark:text-zinc-300 leading-relaxed">{item.a}</div>
              )}
            </div>
          );
        })}
      </div>

      <div className="bg-white dark:bg-[#121214] border border-slate-200 dark:border-[#242428] rounded-xl p-5 sm:p-6 space-y-5">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-zinc-100">{t('hardwareRef.title')}</h2>
          <p className="text-xs text-slate-600 dark:text-zinc-400 mt-0.5 leading-relaxed">{t('hardwareRef.subtitle')}</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
          <div className="md:col-span-5">
            <img
              src="/src/assets/images/smart_iaq_monitor_1796985189443.jpg"
              alt={t('hardwareRef.imgAlt')}
              referrerPolicy="no-referrer"
              className="w-full aspect-[4/3] object-cover rounded-xl border border-slate-200 dark:border-[#2C2C31]"
            />
          </div>
          <div className="md:col-span-7 space-y-3">
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#18181B] border border-slate-200 dark:border-[#2C2C31] space-y-1">
              <div className="text-sm font-semibold text-slate-900 dark:text-zinc-100">{t('hardwareRef.miniTitle')}</div>
              <p className="text-xs text-slate-600 dark:text-zinc-300 leading-relaxed">{t('hardwareRef.miniDesc')}</p>
            </div>
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#18181B] border border-slate-200 dark:border-[#2C2C31] space-y-1">
              <div className="text-sm font-semibold text-slate-900 dark:text-zinc-100">{t('hardwareRef.proTitle')}</div>
              <p className="text-xs text-slate-600 dark:text-zinc-300 leading-relaxed">{t('hardwareRef.proDesc')}</p>
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-100 dark:border-[#222226] space-y-2">
          <div className="text-xs font-semibold text-slate-800 dark:text-zinc-200">{t('hardwareRef.connectTitle')}</div>
          <ol className="space-y-1.5 text-xs text-slate-600 dark:text-zinc-300 list-decimal pl-4 leading-relaxed">
            <li>{t('hardwareRef.step1')}</li>
            <li>{t('hardwareRef.step2')}</li>
            <li>{t('hardwareRef.step3')}</li>
          </ol>
        </div>
      </div>

      <div className="bg-white dark:bg-[#121214] border border-slate-200 dark:border-[#242428] rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-[#1B1B1E] text-slate-700 dark:text-zinc-300 flex items-center justify-center shrink-0">
            <Cpu className="w-4 h-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-zinc-100">{t('help.simTitle')}</h2>
            <p className="text-xs text-slate-600 dark:text-zinc-400 mt-0.5 leading-relaxed">{t('help.simDesc')}</p>
          </div>
        </div>

        {devices.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-zinc-400">{t('devices.noDevicesTitle')}</p>
        ) : (
          <div className="space-y-4">
            <div>
              <label htmlFor="sim-device" className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1.5">
                {t('help.targetMonitor')}
              </label>
              <select
                id="sim-device"
                value={activeSimDeviceId}
                onChange={(e) => setSimDeviceId(e.target.value)}
                className="w-full sm:w-72 min-h-[42px] px-3 py-2 text-sm bg-white dark:bg-[#0C0C0E] border border-slate-300 dark:border-[#2C2C31] rounded-lg text-slate-900 dark:text-zinc-100"
              >
                {devices.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.friendlyName} ({d.serialMasked})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={simBusy}
                onClick={() => runSimulation('normal')}
                className="px-3.5 py-2 min-h-[40px] text-xs font-medium text-white bg-[#0F6B52] hover:bg-[#0B533F] rounded-lg disabled:opacity-60"
              >
                {t('help.sendNormal')}
              </button>
              <button
                type="button"
                disabled={simBusy}
                onClick={() => runSimulation('sustained_high')}
                className="px-3.5 py-2 min-h-[40px] text-xs font-medium text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-950/75 border border-amber-200 dark:border-amber-800/70 rounded-lg disabled:opacity-60"
              >
                {t('help.triggerHigh')}
              </button>
              <button
                type="button"
                disabled={simBusy}
                onClick={() => runSimulation('recovery')}
                className="px-3.5 py-2 min-h-[40px] text-xs font-medium text-emerald-900 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-950/75 border border-emerald-200 dark:border-emerald-800/70 rounded-lg disabled:opacity-60"
              >
                {t('help.sendRecovery')}
              </button>
              <button
                type="button"
                disabled={simBusy}
                onClick={() => runSimulation('suspect')}
                className="px-3.5 py-2 min-h-[40px] text-xs font-medium text-slate-700 dark:text-zinc-200 bg-slate-100 dark:bg-[#1B1B1E] hover:bg-slate-200 dark:hover:bg-[#232327] rounded-lg disabled:opacity-60"
              >
                {t('help.sendSuspect')}
              </button>
              <button
                type="button"
                disabled={simBusy}
                onClick={() => runSimulation('duplicate')}
                className="px-3.5 py-2 min-h-[40px] text-xs font-medium text-slate-700 dark:text-zinc-200 bg-slate-100 dark:bg-[#1B1B1E] hover:bg-slate-200 dark:hover:bg-[#232327] rounded-lg disabled:opacity-60"
              >
                {t('help.testDuplicate')}
              </button>
            </div>

            {simError && <ErrorBanner message={simError} />}
            {simResult && (
              <div role="status" className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#18181B] border border-slate-200 dark:border-[#2C2C31] text-xs text-slate-700 dark:text-zinc-300 space-y-1">
                <div className="font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5 text-[#0F6B52] dark:text-emerald-400" aria-hidden="true" />
                  <span>Ingestion Response</span>
                </div>
                <div className="font-mono-num">
                  Accepted: {simResult.accepted} · Suspect flagged: {String(simResult.flaggedSuspect)} ·{' '}
                  {formatFullTimestamp(simResult.serverTime, timezone, language)}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="pt-4 border-t border-slate-100 dark:border-[#222226] space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-zinc-300">
              <Terminal className="w-4 h-4 text-slate-500 dark:text-zinc-400" aria-hidden="true" />
              <span>{t('help.opsTitle')}</span>
            </div>
            <button
              type="button"
              onClick={loadLogs}
              disabled={loadingLogs}
              className="px-3 py-1.5 min-h-[36px] text-xs font-medium text-slate-700 dark:text-zinc-200 bg-slate-100 dark:bg-[#1B1B1E] hover:bg-slate-200 dark:hover:bg-[#232327] rounded-lg"
            >
              {loadingLogs ? t('common.processing') : logs ? t('help.refreshLogs') : t('help.inspectLogs')}
            </button>
          </div>

          {logs && (
            <div className="max-h-56 overflow-y-auto border border-slate-200 dark:border-[#242428] rounded-lg divide-y divide-slate-100 dark:divide-[#222226] text-xs">
              {logs.length === 0 ? (
                <div className="p-3 text-slate-500 dark:text-zinc-400">No diagnostic events recorded yet.</div>
              ) : (
                logs.map((log, i) => (
                  <div key={i} className="p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <div className="text-slate-800 dark:text-zinc-200">
                      <span className="font-mono-num font-medium text-slate-600 dark:text-zinc-400">[{log.category}]</span>{' '}
                      {log.message}
                    </div>
                    <div className="font-mono-num text-slate-400 dark:text-zinc-500 whitespace-nowrap">
                      {log.deviceIdMasked ? `${log.deviceIdMasked} · ` : ''}
                      {formatFullTimestamp(log.createdAt, timezone, language)}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>

      <div className="flex items-start gap-2.5 text-xs text-slate-500 dark:text-zinc-400">
        <HelpCircle className="w-4 h-4 text-slate-400 dark:text-zinc-500 shrink-0 mt-0.5" aria-hidden="true" />
        <p>{t('help.footerNote')}</p>
      </div>
    </div>
  );
}
