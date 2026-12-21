import React from 'react';
import {
  Bell,
  BellOff,
  CheckCircle2,
  Download,
  Send,
  Share,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';
import { useI18n } from '../lib/i18n.js';

export function OfflineIndicator({ isOnline }) {
  const { t } = useI18n();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="bg-amber-600 dark:bg-amber-900/95 text-white px-4 py-2 text-xs font-medium flex items-center justify-center gap-2 border-b border-amber-700/40"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{t('pwa.offlineBanner')}</span>
    </div>
  );
}

export function MobileInstallGuideModal({ open, onClose, isIOS, canPromptNative, onPromptNative }) {
  const { t } = useI18n();
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 dark:bg-black/75 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mobile-install-guide-title"
    >
      <div className="w-full sm:max-w-md bg-white dark:bg-[#121214] rounded-t-2xl sm:rounded-xl border border-slate-200 dark:border-[#27272B] p-6 shadow-xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-[#0F6B52]/10 dark:bg-emerald-500/15 text-[#0F6B52] dark:text-emerald-300 flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="mobile-install-guide-title" className="font-display text-lg font-bold text-slate-900 dark:text-zinc-100">
                {t('pwa.installModalTitle')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400">{t('pwa.installModalSub')}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('auth.close')}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-[#1B1B1E]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {canPromptNative && (
          <button
            type="button"
            onClick={onPromptNative}
            className="w-full min-h-[44px] px-4 py-2.5 text-sm font-medium text-white bg-[#0F6B52] hover:bg-[#0B533F] rounded-lg flex items-center justify-center gap-2"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>{t('pwa.installButton')}</span>
          </button>
        )}

        <div className="space-y-3 text-xs sm:text-sm text-slate-700 dark:text-zinc-200 leading-relaxed">
          {isIOS ? (
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#18181B] border border-slate-200 dark:border-[#27272B] space-y-2">
              <div className="font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
                <Share className="w-4 h-4 text-[#0F6B52] dark:text-emerald-400 shrink-0" aria-hidden="true" />
                <span>{t('pwa.iosStepsTitle')}</span>
              </div>
              <ol className="list-decimal pl-4 space-y-1 text-xs text-slate-600 dark:text-zinc-300">
                <li>{t('pwa.iosStep1')}</li>
                <li>{t('pwa.iosStep2')}</li>
                <li>{t('pwa.iosStep3')}</li>
              </ol>
            </div>
          ) : (
            <>
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#18181B] border border-slate-200 dark:border-[#27272B] space-y-1.5">
                <div className="font-semibold text-slate-900 dark:text-zinc-100">{t('pwa.androidStepsTitle')}</div>
                <ol className="list-decimal pl-4 space-y-1 text-xs text-slate-600 dark:text-zinc-300">
                  <li>{t('pwa.androidStep1')}</li>
                  <li>{t('pwa.androidStep2')}</li>
                </ol>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#18181B] border border-slate-200 dark:border-[#27272B] space-y-1.5">
                <div className="font-semibold text-slate-900 dark:text-zinc-100">{t('pwa.iosStepsTitle')}</div>
                <ol className="list-decimal pl-4 space-y-1 text-xs text-slate-600 dark:text-zinc-300">
                  <li>{t('pwa.iosStep1')}</li>
                  <li>{t('pwa.iosStep2')}</li>
                  <li>{t('pwa.iosStep3')}</li>
                </ol>
              </div>
            </>
          )}
        </div>

        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 min-h-[42px] text-sm font-medium text-slate-700 dark:text-zinc-200 bg-slate-100 dark:bg-[#1B1B1E] hover:bg-slate-200 dark:hover:bg-[#232327] rounded-lg"
          >
            {t('auth.close')}
          </button>
        </div>
      </div>
    </div>
  );
}

export function MobileAppActionCard({ pwaInstall, pushState, compact = false }) {
  const { t } = useI18n();
  const { isInstalled, isIOS, promptInstall } = pwaInstall;
  const {
    notificationsSupported,
    permission,
    isEnabled,
    busy,
    error,
    statusMsg,
    enableMobileNotifications,
    disableMobileNotifications,
    sendTestNotification,
  } = pushState;

  return (
    <div
      className={`rounded-xl border border-slate-200 dark:border-[#27272B] bg-slate-50/90 dark:bg-[#18181B] ${
        compact ? 'p-3.5 space-y-3' : 'p-5 space-y-4'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#0F6B52]/10 dark:bg-emerald-500/15 text-[#0F6B52] dark:text-emerald-300 flex items-center justify-center shrink-0">
            <Smartphone className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900 dark:text-zinc-100">{t('pwa.mobileAppTitle')}</div>
            <p className="text-xs text-slate-500 dark:text-zinc-400 leading-snug mt-0.5">{t('pwa.mobileAppDesc')}</p>
          </div>
        </div>
      </div>

      {/* Install for Mobile Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        {isInstalled ? (
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0F6B52] dark:text-emerald-300">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{t('pwa.installedLabel')}</span>
          </div>
        ) : (
          <button
            type="button"
            onClick={promptInstall}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-xs font-semibold text-white bg-[#0F6B52] hover:bg-[#0B533F] rounded-lg transition-colors"
          >
            <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{t('pwa.installButton')}</span>
          </button>
        )}

        {isIOS && !isInstalled && (
          <span className="text-[11px] text-slate-500 dark:text-zinc-400">{t('pwa.iosPushHint')}</span>
        )}
      </div>

      {/* Mobile Phone Notifications Row */}
      <div className="pt-2.5 border-t border-slate-200/80 dark:border-[#27272B] space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-800 dark:text-zinc-200">{t('pwa.pushTitle')}</div>
            <div className="text-[11px] text-slate-500 dark:text-zinc-400">
              {!notificationsSupported
                ? t('pwa.pushUnsupported')
                : permission === 'denied'
                  ? t('pwa.pushBlocked')
                  : isEnabled
                    ? t('pwa.pushActive')
                    : t('pwa.pushInactive')}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isEnabled ? (
              <button
                type="button"
                disabled={busy}
                onClick={disableMobileNotifications}
                className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-medium text-slate-700 dark:text-zinc-200 bg-white dark:bg-[#111113] border border-slate-300 dark:border-[#2C2C31] hover:bg-slate-100 dark:hover:bg-[#232327] rounded-lg disabled:opacity-60"
              >
                <BellOff className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t('pwa.disablePush')}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={busy || !notificationsSupported}
                onClick={enableMobileNotifications}
                className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-semibold text-[#0F6B52] dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 hover:bg-emerald-100 dark:hover:bg-emerald-950/80 rounded-lg disabled:opacity-50"
              >
                <Bell className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{busy ? t('common.processing') : t('pwa.enablePush')}</span>
              </button>
            )}
          </div>
        </div>

        {isEnabled && (
          <div className="flex items-center justify-end">
            <button
              type="button"
              disabled={busy}
              onClick={sendTestNotification}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0F6B52] dark:text-emerald-300 hover:underline py-1 disabled:opacity-60"
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t('pwa.testPush')}</span>
            </button>
          </div>
        )}

        {error && <div className="text-xs text-red-600 dark:text-red-400">{error}</div>}
        {statusMsg && !error && <div className="text-xs text-[#0F6B52] dark:text-emerald-300">{statusMsg}</div>}
      </div>
    </div>
  );
}
