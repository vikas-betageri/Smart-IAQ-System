import React, { useState } from 'react';
import {
  Battery,
  CheckCircle2,
  ChevronRight,
  Cpu,
  History,
  Plus,
  QrCode,
  Save,
  Sliders,
  Trash2,
  Wifi,
} from 'lucide-react';
import { api } from '../lib/api.js';
import { formatFullTimestamp, formatMetricValue } from '../lib/format.js';
import { useI18n } from '../lib/i18n.js';
import { ConfirmModal, EmptyState, ErrorBanner, FreshnessLabel, StatusLabel } from './SharedUI.jsx';

export function PairDeviceModal({ open, onClose, onPaired }) {
  const { t } = useI18n();
  const [serialNumber, setSerialNumber] = useState('');
  const [pairingCode, setPairingCode] = useState('');
  const [friendlyName, setFriendlyName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [pairedDevice, setPairedDevice] = useState(null);
  const [generatedDemoCode, setGeneratedDemoCode] = useState(null);
  const [qrStatus, setQrStatus] = useState('');

  if (!open) return null;

  const handleClose = () => {
    setSerialNumber('');
    setPairingCode('');
    setFriendlyName('');
    setError('');
    setPairedDevice(null);
    setQrStatus('');
    onClose();
  };

  const handlePair = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.post('/devices/pair', {
        serialNumber: serialNumber.trim(),
        pairingCode: pairingCode.trim(),
        friendlyName: friendlyName.trim() || undefined,
      });
      setPairedDevice(res.device);
      onPaired(res.device);
    } catch (err) {
      setError(err.message || 'Could not pair monitor.');
    } finally {
      setLoading(false);
    }
  };

  const handleGenerateDemoCode = async (model = 'IAQ-Mini-v1') => {
    setError('');
    try {
      const res = await api.post('/sandbox/generate-pairing-code', { model });
      setGeneratedDemoCode(res);
      setSerialNumber(res.serialNumber || '');
      setPairingCode(res.pairingCode);
    } catch (err) {
      setError(err.message || 'Could not generate test pairing code.');
    }
  };

  const handleCheckQrSupport = async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setQrStatus('Camera QR scanning is not available in this browser. Please enter the pairing code manually.');
      return;
    }
    setQrStatus('Camera access requested — entering the printed code below is fastest in preview.');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 dark:bg-black/75 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pair-modal-title"
    >
      <div className="w-full sm:max-w-lg bg-white dark:bg-[#121214] rounded-t-2xl sm:rounded-xl border border-slate-200 dark:border-[#27272B] p-6 shadow-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-[#222226]">
          <h2 id="pair-modal-title" className="font-display text-lg font-semibold text-slate-900 dark:text-zinc-100">
            {pairedDevice ? t('devices.pairSuccessTitle') : t('devices.pairTitle')}
          </h2>
          <button
            type="button"
            onClick={handleClose}
            className="px-3 py-1.5 min-h-[40px] text-sm font-medium text-slate-600 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-[#1B1B1E]"
          >
            {t('auth.close')}
          </button>
        </div>

        {pairedDevice ? (
          <div className="py-5 space-y-5">
            <div className="flex items-start gap-3 p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/45 border border-emerald-200 dark:border-emerald-900/80">
              <CheckCircle2 className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <div className="text-sm font-semibold text-emerald-900 dark:text-emerald-100">{pairedDevice.friendlyName}</div>
                <div className="text-xs text-emerald-800 dark:text-emerald-300 font-mono-num">
                  {pairedDevice.serialMasked} · {pairedDevice.modelLabel}
                </div>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#18181B] border border-slate-200 dark:border-[#2C2C31] space-y-2">
              <FreshnessLabel freshness={pairedDevice.freshness} lastSeenAt={pairedDevice.lastSeenAt} />
              <p className="text-xs text-slate-600 dark:text-zinc-300 leading-relaxed pt-1">
                {t('dashboard.waitingDesc')}
              </p>
            </div>

            <button
              type="button"
              onClick={handleClose}
              className="w-full min-h-[44px] px-4 py-2.5 text-sm font-medium text-white bg-[#0F6B52] hover:bg-[#0B533F] rounded-lg"
            >
              {t('devices.goToDashboard')}
            </button>
          </div>
        ) : (
          <form onSubmit={handlePair} className="py-5 space-y-4">
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#18181B] border border-slate-200 dark:border-[#2C2C31] flex flex-col sm:flex-row items-start sm:items-center gap-3.5">
              <img
                src="/src/assets/images/smart_iaq_monitor_1796985189443.jpg"
                alt={t('hardwareRef.imgAlt')}
                referrerPolicy="no-referrer"
                className="w-24 sm:w-28 aspect-[4/3] object-cover rounded-lg border border-slate-200 dark:border-[#2C2C31] shrink-0"
              />
              <div className="text-xs text-slate-600 dark:text-zinc-300 space-y-1 leading-relaxed">
                <p className="font-semibold text-slate-900 dark:text-zinc-100">
                  {t('hardwareRef.miniTitle')} · {t('hardwareRef.proTitle')}
                </p>
                <p>1. {t('hardwareRef.step1')}</p>
                <p>
                  2. {t('hardwareRef.step2')}
                </p>
              </div>
            </div>

            {error && <ErrorBanner message={error} />}

            <div>
              <label htmlFor="device-serial-input" className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-zinc-200">
                Device serial number
              </label>
              <input
                id="device-serial-input"
                type="text"
                required
                value={serialNumber}
                onChange={(e) => setSerialNumber(e.target.value)}
                placeholder="IAQ-…"
                autoComplete="off"
                className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono-num uppercase bg-white dark:bg-[#0C0C0E] border border-slate-300 dark:border-[#2C2C31] rounded-lg text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="pairing-code-input" className="block text-sm font-medium text-slate-700 dark:text-zinc-200">
                  {t('devices.pairCodeLabel')}
                </label>
                <button
                  type="button"
                  onClick={handleCheckQrSupport}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#0F6B52] dark:text-emerald-400 hover:underline py-1"
                >
                  <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t('devices.scanQr')}</span>
                </button>
              </div>
              <input
                id="pairing-code-input"
                type="text"
                required
                value={pairingCode}
                onChange={(e) => setPairingCode(e.target.value)}
                placeholder="PAIR-XXXX-XXXX"
                className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono-num uppercase bg-white dark:bg-[#0C0C0E] border border-slate-300 dark:border-[#2C2C31] rounded-lg text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500"
              />
              {qrStatus && <p className="text-xs text-slate-600 dark:text-zinc-400 mt-1.5">{qrStatus}</p>}
            </div>

            <div>
              <label htmlFor="friendly-name-input" className="block text-sm font-medium text-slate-700 dark:text-zinc-200 mb-1.5">
                {t('devices.roomNameLabel')}
              </label>
              <input
                id="friendly-name-input"
                type="text"
                maxLength={40}
                value={friendlyName}
                onChange={(e) => setFriendlyName(e.target.value)}
                placeholder="e.g., Nursery, Kitchen, Home Office"
                className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white dark:bg-[#0C0C0E] border border-slate-300 dark:border-[#2C2C31] rounded-lg text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[44px] px-4 py-2.5 text-sm font-medium text-white bg-[#0F6B52] hover:bg-[#0B533F] rounded-lg transition-colors disabled:opacity-60"
            >
              {loading ? t('devices.verifyingCode') : t('devices.pairButton')}
            </button>

            <div className="pt-4 border-t border-slate-200 dark:border-[#222226] space-y-2">
              <div className="text-xs font-medium text-slate-500 dark:text-zinc-400">Testing without physical hardware?</div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleGenerateDemoCode('IAQ-Mini-v1')}
                  className="px-3 py-1.5 min-h-[38px] text-xs font-medium text-slate-700 dark:text-zinc-200 bg-slate-100 dark:bg-[#1B1B1E] hover:bg-slate-200 dark:hover:bg-[#232327] rounded-lg transition-colors"
                >
                  Generate Mini Pairing Code
                </button>
                <button
                  type="button"
                  onClick={() => handleGenerateDemoCode('IAQ-Pro-v1')}
                  className="px-3 py-1.5 min-h-[38px] text-xs font-medium text-slate-700 dark:text-zinc-200 bg-slate-100 dark:bg-[#1B1B1E] hover:bg-slate-200 dark:hover:bg-[#232327] rounded-lg transition-colors"
                >
                  Generate Pro Pairing Code
                </button>
              </div>
              {generatedDemoCode && (
                <p className="text-xs text-slate-600 dark:text-zinc-300">
                  {generatedDemoCode.modelLabel} · Serial {generatedDemoCode.serialNumber}:{' '}
                  <span className="font-mono-num font-semibold text-slate-900 dark:text-zinc-100">{generatedDemoCode.pairingCode}</span>
                </p>
              )}
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export function DevicesView({
  devices,
  selectedDeviceId,
  onSelectDevice,
  onOpenPairModal,
  onDeviceUpdated,
  onDeviceRemoved,
  onOpenHistory,
  timezone,
  metricDefs,
}) {
  const { t, language } = useI18n();
  const [detailId, setDetailId] = useState(selectedDeviceId || devices[0]?.deviceId || null);
  const activeDevice = devices.find((d) => d.deviceId === detailId) || devices[0] || null;

  const [renameVal, setRenameVal] = useState(activeDevice?.friendlyName || '');
  const [rulesDraft, setRulesDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [confirmUnpair, setConfirmUnpair] = useState(false);
  const [unpairing, setUnpairing] = useState(false);

  const selectForDetail = (dev) => {
    setDetailId(dev.deviceId);
    onSelectDevice(dev.deviceId);
    setRenameVal(dev.friendlyName);
    setRulesDraft(null);
    setFeedback('');
    setError('');
  };

  const currentRules = rulesDraft || activeDevice?.alertRules || {};

  const handleSaveDevice = async (e) => {
    e.preventDefault();
    if (!activeDevice) return;
    setSaving(true);
    setError('');
    setFeedback('');
    try {
      const res = await api.patch(`/devices/${encodeURIComponent(activeDevice.deviceId)}`, {
        friendlyName: renameVal,
        alertRules: currentRules,
      });
      onDeviceUpdated(res.device);
      setRulesDraft(null);
      setFeedback(t('devices.savedMsg'));
    } catch (err) {
      setError(err.message || 'Could not update monitor.');
    } finally {
      setSaving(false);
    }
  };

  const handleUnpair = async () => {
    if (!activeDevice) return;
    setUnpairing(true);
    setError('');
    try {
      await api.delete(`/devices/${encodeURIComponent(activeDevice.deviceId)}`);
      setConfirmUnpair(false);
      onDeviceRemoved(activeDevice.deviceId);
    } catch (err) {
      setError(err.message || 'Could not remove monitor.');
      setConfirmUnpair(false);
    } finally {
      setUnpairing(false);
    }
  };

  if (devices.length === 0) {
    return (
      <EmptyState
        icon={Cpu}
        title={t('devices.noDevicesTitle')}
        description={t('devices.noDevicesDesc')}
        actionLabel={t('dashboard.addMonitor')}
        onAction={onOpenPairModal}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-zinc-100">{t('devices.title')}</h1>
          <p className="text-sm text-slate-600 dark:text-zinc-400 mt-0.5">{t('devices.subtitle')}</p>
        </div>
        <button
          type="button"
          onClick={onOpenPairModal}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-medium text-white bg-[#0F6B52] hover:bg-[#0B533F] rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>{t('nav.addDevice')}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Device list */}
        <div className="lg:col-span-5 space-y-3">
          {devices.map((dev) => {
            const isSelected = activeDevice?.deviceId === dev.deviceId;
            return (
              <button
                key={dev.deviceId}
                type="button"
                onClick={() => selectForDetail(dev)}
                className={`w-full text-left p-4 rounded-xl border transition-colors flex items-center justify-between gap-3 min-h-[72px] ${
                  isSelected
                    ? 'bg-white dark:bg-[#121214] border-[#0F6B52] dark:border-emerald-500 ring-1 ring-[#0F6B52]/20 dark:ring-emerald-500/20'
                    : 'bg-white dark:bg-[#121214] border-slate-200 dark:border-[#242428] hover:border-slate-300 dark:hover:border-[#34343A]'
                }`}
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="font-semibold text-slate-900 dark:text-zinc-100 truncate">{dev.friendlyName}</div>
                  <div className="text-xs text-slate-500 dark:text-zinc-400 font-mono-num truncate">
                    {dev.serialMasked} · {dev.modelLabel}
                  </div>
                  <FreshnessLabel freshness={dev.freshness} lastSeenAt={dev.lastSeenAt} />
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 dark:text-zinc-500 shrink-0" aria-hidden="true" />
              </button>
            );
          })}
        </div>

        {/* Selected device detail */}
        {activeDevice && (
          <div className="lg:col-span-7 bg-white dark:bg-[#121214] border border-slate-200 dark:border-[#242428] rounded-xl p-5 sm:p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-slate-100 dark:border-[#222226]">
              <div className="space-y-1.5 min-w-0">
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-zinc-100 truncate">{activeDevice.friendlyName}</h2>
                <div className="text-xs text-slate-500 dark:text-zinc-400 font-mono-num">
                  {activeDevice.serialMasked} · {activeDevice.modelLabel} ·{' '}
                  {formatFullTimestamp(activeDevice.lastSeenAt, timezone, language)}
                </div>
                <div className="pt-1">
                  <FreshnessLabel freshness={activeDevice.freshness} lastSeenAt={null} />
                </div>
              </div>
              <button
                type="button"
                onClick={() => onOpenHistory(activeDevice.deviceId)}
                className="inline-flex items-center justify-center gap-2 px-3.5 py-2 min-h-[44px] text-xs font-medium text-slate-700 dark:text-zinc-200 bg-slate-50 dark:bg-[#1B1B1E] hover:bg-slate-100 dark:hover:bg-[#232327] border border-slate-200 dark:border-[#2C2C31] rounded-lg whitespace-nowrap shrink-0"
              >
                <History className="w-4 h-4" aria-hidden="true" />
                <span>{t('devices.viewHistory')}</span>
              </button>
            </div>

            {(activeDevice.firmware || activeDevice.signalStrength !== null || activeDevice.batteryLevel !== null) && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pb-5 border-b border-slate-100 dark:border-[#222226]">
                {activeDevice.firmware && (
                  <div>
                    <div className="text-xs text-slate-500 dark:text-zinc-400">{t('devices.firmware')}</div>
                    <div className="text-sm font-medium font-mono-num text-slate-900 dark:text-zinc-100 mt-0.5">v{activeDevice.firmware}</div>
                  </div>
                )}
                {activeDevice.signalStrength !== null && (
                  <div>
                    <div className="text-xs text-slate-500 dark:text-zinc-400 flex items-center gap-1">
                      <Wifi className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t('devices.wifiSignal')}</span>
                    </div>
                    <div className="text-sm font-medium font-mono-num text-slate-900 dark:text-zinc-100 mt-0.5">
                      {activeDevice.signalStrength} dBm
                    </div>
                  </div>
                )}
                {activeDevice.batteryLevel !== null && (
                  <div>
                    <div className="text-xs text-slate-500 dark:text-zinc-400 flex items-center gap-1">
                      <Battery className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t('devices.battery')}</span>
                    </div>
                    <div className="text-sm font-medium font-mono-num text-slate-900 dark:text-zinc-100 mt-0.5">
                      {activeDevice.batteryLevel}%
                    </div>
                  </div>
                )}
              </div>
            )}

            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 mb-3">{t('devices.latestParams')}</h3>
              {activeDevice.freshness === 'pending_first_reading' || !activeDevice.metrics ? (
                <p className="text-sm text-slate-600 dark:text-zinc-400 p-4 rounded-lg bg-slate-50 dark:bg-[#18181B] border border-slate-200 dark:border-[#2C2C31]">
                  {t('devices.noReadingsYet')}
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {['pm25', 'voc', 'co2'].map((k) => {
                    const m = activeDevice.metrics[k];
                    if (!m) return null;
                    return (
                      <div key={k} className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#18181B] border border-slate-200 dark:border-[#2C2C31] space-y-1.5">
                        <div className="text-xs text-slate-500 dark:text-zinc-400">{m.label}</div>
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-lg font-bold font-mono-num text-slate-900 dark:text-zinc-100">
                            {activeDevice.freshness === 'offline' ? '—' : formatMetricValue(m.value, m.precision)}
                          </span>
                          <span className="text-xs text-slate-500 dark:text-zinc-400">{m.unit}</span>
                        </div>
                        <StatusLabel status={m.status} />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {error && <ErrorBanner message={error} />}
            {feedback && (
              <div role="status" className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/45 border border-emerald-200 dark:border-emerald-900/80 text-sm text-emerald-800 dark:text-emerald-200">
                {feedback}
              </div>
            )}

            <form onSubmit={handleSaveDevice} className="space-y-5 pt-2 border-t border-slate-100 dark:border-[#222226]">
              <div>
                <label htmlFor="rename-device-input" className="block text-sm font-medium text-slate-700 dark:text-zinc-200 mb-1.5">
                  {t('devices.friendlyName')}
                </label>
                <input
                  id="rename-device-input"
                  type="text"
                  maxLength={40}
                  value={renameVal}
                  onChange={(e) => setRenameVal(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white dark:bg-[#0C0C0E] border border-slate-300 dark:border-[#2C2C31] rounded-lg text-slate-900 dark:text-zinc-100"
                />
              </div>

              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-slate-500 dark:text-zinc-400" aria-hidden="true" />
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">{t('devices.alertThresholds')}</h3>
                </div>
                <p className="text-xs text-slate-500 dark:text-zinc-400 leading-relaxed">{t('devices.alertThresholdsDesc')}</p>

                <div className="space-y-3">
                  {(activeDevice.capabilities || []).map((metricKey) => {
                    const def = metricDefs?.[metricKey];
                    const rule = currentRules[metricKey];
                    if (!def || !rule) return null;

                    return (
                      <div
                        key={metricKey}
                        className="p-3.5 rounded-lg border border-slate-200 dark:border-[#2C2C31] bg-slate-50/50 dark:bg-[#18181B] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-0.5">
                          <label className="flex items-center gap-2.5 text-sm font-medium text-slate-900 dark:text-zinc-100 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(rule.enabled)}
                              onChange={(e) => {
                                setRulesDraft({
                                  ...currentRules,
                                  [metricKey]: { ...rule, enabled: e.target.checked },
                                });
                              }}
                              className="w-4 h-4 rounded border-slate-300 dark:border-zinc-600 text-[#0F6B52]"
                            />
                            <span>
                              {def.label} ({def.unit})
                            </span>
                          </label>
                          <div className="text-xs text-slate-500 dark:text-zinc-400 pl-6">
                            {t('devices.allowedRange')}: {def.minConfigurableThreshold}–{def.maxConfigurableThreshold} {def.unit}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 pl-6 sm:pl-0">
                          <label htmlFor={`thresh-${metricKey}`} className="sr-only">
                            {def.label} threshold
                          </label>
                          <input
                            id={`thresh-${metricKey}`}
                            type="number"
                            min={def.minConfigurableThreshold}
                            max={def.maxConfigurableThreshold}
                            disabled={!rule.enabled}
                            value={rule.threshold}
                            onChange={(e) => {
                              setRulesDraft({
                                ...currentRules,
                                [metricKey]: { ...rule, threshold: Number(e.target.value) },
                              });
                            }}
                            className="w-24 min-h-[40px] px-2.5 py-1.5 text-sm font-mono-num bg-white dark:bg-[#0C0C0E] border border-slate-300 dark:border-[#2C2C31] rounded-lg text-slate-900 dark:text-zinc-100 disabled:opacity-50"
                          />
                          <span className="text-xs text-slate-500 dark:text-zinc-400 whitespace-nowrap">{def.unit}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmUnpair(true)}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 min-h-[44px] text-sm font-medium text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/50 border border-red-200 dark:border-red-900/80 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                  <span>{t('devices.unpairMonitor')}</span>
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] text-sm font-medium text-white bg-[#0F6B52] hover:bg-[#0B533F] rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap"
                >
                  <Save className="w-4 h-4" aria-hidden="true" />
                  <span>{saving ? t('devices.saving') : t('devices.saveChanges')}</span>
                </button>
              </div>
            </form>
          </div>
        )}
      </div>

      <ConfirmModal
        open={confirmUnpair}
        title={`${t('devices.unpairMonitor')}: ${activeDevice?.friendlyName}?`}
        message="Removing this monitor stops new readings from appearing in your account. Historical readings are retained according to the data retention policy until the monitor is reset or your account is deleted."
        confirmLabel={t('devices.unpairMonitor')}
        destructive
        loading={unpairing}
        onConfirm={handleUnpair}
        onCancel={() => setConfirmUnpair(false)}
      />
    </div>
  );
}
