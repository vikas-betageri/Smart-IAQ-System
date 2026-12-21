import React, { useState } from 'react';
import { Activity, ChevronDown, ChevronUp, Cpu, HelpCircle, Terminal } from 'lucide-react';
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

export function HelpView({ devices, onDataMutated, timezone }) {
  const { t, language } = useI18n();
  const [openIdx, setOpenIdx] = useState(0);
  const [simDeviceId, setSimDeviceId] = useState(devices[0]?.deviceId || '');
  const [simBusy, setSimBusy] = useState(false);
  const [simResult, setSimResult] = useState(null);
  const [simError, setSimError] = useState('');
  const [logs, setLogs] = useState(null);
  const [loadingLogs, setLoadingLogs] = useState(false);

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
