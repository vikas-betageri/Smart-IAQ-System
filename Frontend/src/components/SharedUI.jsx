import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Globe,
  HelpCircle,
  MinusCircle,
  Moon,
  RefreshCw,
  Sun,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { FRESHNESS_META, METRIC_STATUS_STYLES, formatRelativeAge } from '../lib/format.js';
import { SUPPORTED_LANGUAGES, useI18n } from '../lib/i18n.js';

export function ThemeToggleButton({ compact = false }) {
  const { theme, setTheme, t } = useI18n();
  const isDark = theme === 'dark';

  return (
    <button
      type="button"
      onClick={() => setTheme(isDark ? 'light' : 'dark')}
      aria-label={isDark ? t('theme.switchToLight') : t('theme.switchToDark')}
      title={isDark ? t('theme.switchToLight') : t('theme.switchToDark')}
      className={`inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 dark:border-[#2C2C31] bg-white dark:bg-[#141416] text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-[#1E1E22] transition-colors shrink-0 ${
        compact ? 'min-h-[40px] min-w-[40px] px-2.5' : 'min-h-[40px] px-3 py-1.5 text-xs font-medium'
      }`}
    >
      {isDark ? <Sun className="w-4 h-4 text-amber-400" aria-hidden="true" /> : <Moon className="w-4 h-4 text-slate-600" aria-hidden="true" />}
      {!compact && <span className="whitespace-nowrap">{isDark ? t('theme.light') : t('theme.dark')}</span>}
    </button>
  );
}

export function LanguageSelect({ id = 'lang-select', compact = false }) {
  const { language, setLanguage, t } = useI18n();

  return (
    <div className="inline-flex items-center gap-1.5 shrink-0">
      <label htmlFor={id} className="sr-only">
        {t('theme.languageLabel')}
      </label>
      <div className="relative inline-flex items-center">
        <Globe className="w-3.5 h-3.5 text-slate-500 dark:text-zinc-400 absolute left-2.5 pointer-events-none" aria-hidden="true" />
        <select
          id={id}
          value={language}
          onChange={(e) => setLanguage(e.target.value)}
          className={`min-h-[40px] pl-8 pr-2.5 py-1.5 text-xs font-medium bg-white dark:bg-[#141416] border border-slate-200 dark:border-[#2C2C31] rounded-lg text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-[#1E1E22] transition-colors ${
            compact ? 'max-w-[110px]' : ''
          }`}
        >
          {SUPPORTED_LANGUAGES.map((lang) => (
            <option key={lang.code} value={lang.code}>
              {lang.native}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

export function StatusLabel({ status }) {
  const { t } = useI18n();
  const meta = METRIC_STATUS_STYLES[status] || METRIC_STATUS_STYLES.Unavailable;
  const Icon =
    meta.iconName === 'check'
      ? CheckCircle2
      : meta.iconName === 'alert'
        ? AlertCircle
        : meta.iconName === 'warning'
          ? AlertTriangle
          : meta.iconName === 'help'
            ? HelpCircle
            : MinusCircle;

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-medium rounded-md border whitespace-nowrap shrink-0 ${meta.bgClass} ${meta.textClass}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{t(`status.${status}`) || meta.label}</span>
    </span>
  );
}

export function FreshnessLabel({ freshness, lastSeenAt }) {
  const { t } = useI18n();
  const meta = FRESHNESS_META[freshness] || FRESHNESS_META.offline;
  const Icon =
    freshness === 'online'
      ? Wifi
      : freshness === 'stale' || freshness === 'pending_first_reading'
        ? Clock
        : WifiOff;

  return (
    <div className="inline-flex items-center gap-2 flex-wrap">
      <span
        className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-medium rounded-md border whitespace-nowrap shrink-0 ${meta.bgClass} ${meta.textClass}`}
      >
        <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{t(`status.${freshness}`) || meta.label}</span>
      </span>
      {lastSeenAt && (
        <span className="text-xs text-slate-500 dark:text-zinc-400 font-mono-num whitespace-nowrap">
          {t('status.updated')} {formatRelativeAge(lastSeenAt)}
        </span>
      )}
    </div>
  );
}

export function ErrorBanner({ message, onRetry }) {
  const { t } = useI18n();
  if (!message) return null;
  return (
    <div
      role="alert"
      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-red-50 dark:bg-red-950/45 border border-red-200 dark:border-red-900/80 text-red-800 dark:text-red-200 text-sm"
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-red-600 dark:text-red-400" aria-hidden="true" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-medium rounded-lg bg-white dark:bg-[#141416] border border-red-200 dark:border-red-800/80 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950 transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{t('common.retry')}</span>
        </button>
      )}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, description, actionLabel, onAction }) {
  return (
    <div className="bg-white dark:bg-[#121214] border border-slate-200 dark:border-[#242428] rounded-xl p-6 sm:p-10 text-center max-w-xl mx-auto">
      {Icon && (
        <div className="w-11 h-11 rounded-lg bg-slate-100 dark:bg-[#1B1B1E] text-slate-600 dark:text-zinc-300 flex items-center justify-center mx-auto mb-4">
          <Icon className="w-5 h-5" aria-hidden="true" />
        </div>
      )}
      <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-zinc-100 mb-2">{title}</h2>
      <p className="text-sm text-slate-600 dark:text-zinc-400 leading-relaxed mb-6">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="inline-flex items-center justify-center px-5 py-2.5 min-h-[44px] text-sm font-medium text-white bg-[#0F6B52] hover:bg-[#0B533F] rounded-lg transition-colors whitespace-nowrap"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function LoadingSkeleton({ rows = 3 }) {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading content">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[1, 2, 3].map((i) => (
          <div key={i} className="bg-white dark:bg-[#121214] border border-slate-200 dark:border-[#242428] rounded-xl p-5 animate-pulse">
            <div className="h-3.5 w-24 bg-slate-200 dark:bg-[#232327] rounded mb-4" />
            <div className="h-8 w-28 bg-slate-200 dark:bg-[#232327] rounded mb-3" />
            <div className="h-3 w-36 bg-slate-100 dark:bg-[#1B1B1E] rounded" />
          </div>
        ))}
      </div>
      {rows > 1 && (
        <div className="bg-white dark:bg-[#121214] border border-slate-200 dark:border-[#242428] rounded-xl p-5 animate-pulse space-y-3">
          <div className="h-4 w-48 bg-slate-200 dark:bg-[#232327] rounded" />
          <div className="h-3 w-full bg-slate-100 dark:bg-[#1B1B1E] rounded" />
          <div className="h-3 w-4/5 bg-slate-100 dark:bg-[#1B1B1E] rounded" />
        </div>
      )}
    </div>
  );
}

export function ConfirmModal({ open, title, message, confirmLabel, destructive, loading, onConfirm, onCancel }) {
  const { t } = useI18n();
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 dark:bg-black/75 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div className="w-full sm:max-w-md bg-white dark:bg-[#121214] rounded-t-2xl sm:rounded-xl border border-slate-200 dark:border-[#27272B] p-6 shadow-xl">
        <h3 id="confirm-modal-title" className="text-lg font-semibold text-slate-900 dark:text-zinc-100 mb-2">
          {title}
        </h3>
        <p className="text-sm text-slate-600 dark:text-zinc-400 leading-relaxed mb-6">{message}</p>
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="w-full sm:w-auto px-4 py-2.5 min-h-[44px] text-sm font-medium text-slate-700 dark:text-zinc-200 bg-white dark:bg-[#1B1B1E] border border-slate-300 dark:border-[#2C2C31] hover:bg-slate-50 dark:hover:bg-[#232327] rounded-lg transition-colors whitespace-nowrap"
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={`w-full sm:w-auto px-4 py-2.5 min-h-[44px] text-sm font-medium text-white rounded-lg transition-colors whitespace-nowrap disabled:opacity-60 ${
              destructive ? 'bg-red-600 hover:bg-red-700' : 'bg-[#0F6B52] hover:bg-[#0B533F]'
            }`}
          >
            {loading ? t('common.processing') : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
