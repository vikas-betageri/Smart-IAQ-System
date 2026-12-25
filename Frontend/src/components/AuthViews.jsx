import React, { useState } from 'react';
import { ArrowDown, ArrowRight, Check, Eye, EyeOff, ShieldCheck, Sparkles, Wind, X } from 'lucide-react';
import { api } from '../lib/api.js';
import { useI18n } from '../lib/i18n.js';
import { LanguageSelect, ThemeToggleButton } from './SharedUI.jsx';

function LegalModal({ type, onClose }) {
  const { t } = useI18n();
  if (!type) return null;
  const isPrivacy = type === 'privacy';
  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 dark:bg-black/75 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-modal-title"
    >
      <div className="w-full sm:max-w-lg bg-white dark:bg-[#121214] rounded-t-2xl sm:rounded-xl border border-slate-200 dark:border-[#27272B] p-6 shadow-xl max-h-[85vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-[#222226]">
          <h3 id="legal-modal-title" className="text-lg font-semibold text-slate-900 dark:text-zinc-100">
            {isPrivacy ? t('auth.privacyNotice') : t('auth.termsOfUse')}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('auth.close')}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-500 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-[#1B1B1E] hover:text-slate-900 dark:hover:text-zinc-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="py-4 space-y-3 text-sm text-slate-600 dark:text-zinc-300 leading-relaxed">
          {isPrivacy ? (
            <>
              <p>
                Smart IAQ collects only the minimum personal information required to operate your account and pair your monitors: your display name, email address, securely hashed password, and notification preferences.
              </p>
              <p>
                Device readings (PM2.5, VOC, and CO₂) are stored with timestamps and linked strictly to your authenticated account. Other customers cannot view your devices or history.
              </p>
              <p>
                You can unpair any monitor or request full account deletion at any time in Settings. Deleting your account removes your personal profile, alert history, and detaches your monitors.
              </p>
            </>
          ) : (
            <>
              <p>
                Smart IAQ is a consumer indoor air-quality companion application. Sensor readings are informational and may vary depending on monitor placement, room airflow, sensor warm-up, and calibration.
              </p>
              <p>
                This product is not a medical device, diagnostic instrument, or life-safety alarm, and does not guarantee that a space is free of pollutants.
              </p>
            </>
          )}
        </div>
        <div className="pt-2 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 min-h-[44px] text-sm font-medium text-white bg-[#0F6B52] hover:bg-[#0B533F] rounded-lg"
          >
            {t('auth.close')}
          </button>
        </div>
      </div>
    </div>
  );
}

export function AuthViews({ onAuthSuccess }) {
  const { t } = useI18n();
  const [mode, setMode] = useState('login'); // 'login' | 'register' | 'forgot' | 'reset'
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');
  const [legalModal, setLegalModal] = useState(null);

  const switchMode = (next) => {
    setMode(next);
    setError('');
    setFieldError('');
    setInfoMessage('');
  };

  const startRegistration = () => {
    switchMode('register');
    document.getElementById('auth-panel')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setFieldError('');
    setInfoMessage('');
    setLoading(true);

    try {
      if (mode === 'login') {
        const res = await api.post('/auth/login', { email, password });
        onAuthSuccess(res.accessToken, res.user);
      } else if (mode === 'register') {
        const res = await api.post('/auth/register', { name, email, password, acceptedTerms });
        if (res.pendingApproval) {
          setInfoMessage(
            res.message || 'Account created! Your account is awaiting administrator approval before you can sign in.'
          );
          setPassword('');
          setMode('login');
        } else {
          onAuthSuccess(res.accessToken, res.user);
        }
      } else if (mode === 'forgot') {
        const res = await api.post('/auth/forgot-password', { email });
        setInfoMessage(res.message);
      } else if (mode === 'reset') {
        const res = await api.post('/auth/reset-password', { token: resetToken, newPassword });
        setInfoMessage(res.message);
        setMode('login');
      }
    } catch (err) {
      setError(err.message || 'Something went wrong. Please try again.');
      setFieldError(err.field || '');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#F6F8F3] dark:bg-[#09090A] text-slate-900 dark:text-zinc-100 flex flex-col">
      <div aria-hidden="true" className="pointer-events-none absolute -top-56 -left-40 h-[34rem] w-[34rem] rounded-full bg-emerald-200/35 dark:bg-emerald-900/10 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute top-[38rem] -right-48 h-[32rem] w-[32rem] rounded-full bg-lime-100/70 dark:bg-lime-900/5 blur-3xl" />
      <header className="relative z-10 border-b border-emerald-950/[0.06] dark:border-white/[0.06] bg-[#F6F8F3]/80 dark:bg-[#09090A]/80 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 min-h-[76px] sm:h-[76px] py-3 sm:py-0 flex flex-wrap sm:flex-nowrap items-center justify-between gap-x-3 gap-y-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#0F6B52] text-white flex items-center justify-center shrink-0 shadow-lg shadow-emerald-900/15">
              <Wind className="w-[18px] h-[18px]" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-zinc-100 whitespace-nowrap">{t('brand')}</span>
              <span className="hidden sm:block text-[10px] font-semibold tracking-[0.17em] text-slate-500 dark:text-zinc-400 uppercase">Indoor air, understood</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <a href="#how-it-works" className="hidden md:inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-600 dark:text-zinc-300 hover:text-[#0F6B52] dark:hover:text-emerald-300 transition-colors">
              How it works <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
            <div className="hidden sm:flex">
              <LanguageSelect id="auth-lang-select" compact />
            </div>
            <ThemeToggleButton compact />
            {mode !== 'login' ? (
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="px-3 py-2 min-h-[40px] text-xs sm:text-sm font-medium text-slate-700 dark:text-zinc-200 hover:text-slate-900 dark:hover:text-white whitespace-nowrap"
              >
                {t('auth.signIn')}
              </button>
            ) : (
              <button
                type="button"
                onClick={startRegistration}
                aria-label={t('auth.createAccount')}
                className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[42px] text-xs sm:text-sm font-semibold text-white bg-[#0F6B52] hover:bg-[#0B533F] rounded-full shadow-md shadow-emerald-950/10 transition-all hover:-translate-y-0.5 whitespace-nowrap"
              >
                <span className="hidden sm:inline">{t('auth.createAccount')}</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
          <div className="w-full flex justify-end sm:hidden">
            <LanguageSelect id="auth-lang-select-mobile" compact />
          </div>
        </div>
      </header>

      <main className="relative z-10 flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-12 sm:pt-14 sm:pb-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 xl:gap-20 items-center">
          {/* Left column */}
          <div className="lg:col-span-7 space-y-7 lg:space-y-9">
            <div className="max-w-2xl space-y-5">
              <p className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-white/80 dark:bg-[#141416] border border-emerald-900/10 dark:border-emerald-300/10 text-xs sm:text-sm font-semibold text-[#0F6B52] dark:text-emerald-300 shadow-sm">
                <Sparkles className="w-4 h-4" aria-hidden="true" /> {t('auth.tagline')}
              </p>
              <h1 className="font-display text-[2.7rem] sm:text-6xl xl:text-[4.35rem] leading-[1.06] font-bold tracking-[-0.045em] text-slate-950 dark:text-zinc-50 text-balance">
                {t('auth.heroTitle')}
              </h1>
              <p className="text-base sm:text-lg text-slate-600 dark:text-zinc-300 leading-relaxed max-w-xl">
                {t('auth.heroDesc')}
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={startRegistration}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3.5 min-h-[52px] text-sm font-semibold text-white bg-[#0F6B52] hover:bg-[#0B533F] rounded-full shadow-lg shadow-emerald-950/15 transition-all hover:-translate-y-0.5"
                >
                  {t('auth.createAccount')} <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
                  className="inline-flex items-center gap-2 px-4 py-3 min-h-[48px] text-sm font-semibold text-slate-700 dark:text-zinc-200 hover:text-[#0F6B52] dark:hover:text-emerald-300 transition-colors"
                >
                  Discover the monitor <ArrowDown className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div id="how-it-works" className="relative overflow-hidden rounded-[2rem] bg-[#133C31] p-2.5 sm:p-3 shadow-2xl shadow-emerald-950/15 scroll-mt-24">
              <div className="relative overflow-hidden rounded-[1.55rem] aspect-[1.35/1] sm:aspect-[1.7/1] lg:aspect-[1.45/1]">
                <img
                  src="/src/assets/images/smart_iaq_monitor_1796985189443.jpg"
                  alt="Smart indoor air quality monitor displaying PM2.5, VOC, and CO2 measurements"
                  className="absolute inset-0 w-full h-full object-cover object-center"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#071A14]/70 via-transparent to-[#071A14]/10" />
                <div className="absolute left-4 top-4 sm:left-6 sm:top-6 inline-flex items-center gap-2 rounded-full border border-white/25 bg-[#10281f]/60 px-3 py-1.5 text-[10px] sm:text-xs font-semibold tracking-[0.12em] text-white backdrop-blur-md uppercase">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 shadow-[0_0_10px_#6ee7b7]" />
                  Meet your air, clearly
                </div>
                <div className="absolute bottom-4 left-4 right-4 sm:bottom-6 sm:left-6 sm:right-6 flex items-end justify-between gap-4">
                  <div className="max-w-sm text-white">
                    <p className="text-xs sm:text-sm text-white/75">A thoughtful little monitor. A clearer view of home.</p>
                    <h2 className="font-display text-xl sm:text-2xl font-semibold mt-1">{t('auth.threeTitle')}</h2>
                  </div>
                  <div className="hidden sm:flex items-center gap-2 rounded-2xl border border-white/20 bg-white/10 px-3.5 py-3 text-white backdrop-blur-xl">
                    <div className="w-8 h-8 rounded-xl bg-emerald-300/20 flex items-center justify-center">
                      <Wind className="w-4 h-4 text-emerald-200" aria-hidden="true" />
                    </div>
                    <div>
                      <p className="text-[10px] text-white/65 uppercase tracking-wider">Designed for calm</p>
                      <p className="text-xs font-semibold">Know when to refresh your air</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { metric: 'PM2.5', unit: 'µg/m³', label: t('auth.pmDesc') },
                { metric: 'VOC', unit: 'Index / ppb', label: t('auth.vocDesc') },
                { metric: 'CO₂', unit: 'ppm', label: t('auth.co2Desc') },
              ].map((item) => (
                <div key={item.metric} className="flex items-start gap-3 rounded-2xl border border-emerald-950/[0.07] dark:border-white/[0.08] bg-white/65 dark:bg-[#121214]/70 p-4">
                  <span className="mt-0.5 w-6 h-6 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-[#0F6B52] dark:text-emerald-300 flex items-center justify-center shrink-0">
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400">{item.metric} · {item.unit}</p>
                    <p className="text-sm font-semibold text-slate-900 dark:text-zinc-100 mt-0.5">{item.label}</p>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-start gap-2.5 text-xs text-slate-500 dark:text-zinc-400 leading-relaxed max-w-2xl">
              <ShieldCheck className="w-4 h-4 text-slate-400 dark:text-zinc-500 shrink-0 mt-0.5" aria-hidden="true" />
              <p>{t('auth.disclaimerShort')}</p>
            </div>
          </div>

          {/* Right column: Auth card */}
          <div id="auth-panel" className="lg:col-span-5 w-full max-w-[440px] mx-auto lg:ml-auto lg:mr-0 scroll-mt-24">
            <div className="relative overflow-hidden bg-white dark:bg-[#121214] border border-emerald-950/[0.08] dark:border-white/[0.08] rounded-[1.75rem] p-6 sm:p-8 shadow-[0_24px_80px_-28px_rgba(12,54,38,0.22)]">
              <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#0F6B52] via-emerald-400 to-lime-300" />
              <div className="mb-6">
                <div className="mb-4 w-11 h-11 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 flex items-center justify-center text-[#0F6B52] dark:text-emerald-300">
                  <Wind className="w-5 h-5" aria-hidden="true" />
                </div>
                <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-zinc-100">
                  {mode === 'login' && t('auth.loginTitle')}
                  {mode === 'register' && t('auth.registerTitle')}
                  {mode === 'forgot' && t('auth.forgotTitle')}
                  {mode === 'reset' && t('auth.resetTitle')}
                </h2>
                <p className="text-sm text-slate-600 dark:text-zinc-400 mt-1">
                  {mode === 'login' && t('auth.loginSub')}
                  {mode === 'register' && t('auth.registerSub')}
                  {mode === 'forgot' && t('auth.forgotSub')}
                  {mode === 'reset' && t('auth.resetSub')}
                </p>
              </div>

              {error && (
                <div role="alert" className="mb-4 p-3.5 rounded-lg bg-red-50 dark:bg-red-950/45 border border-red-200 dark:border-red-900/80 text-sm text-red-800 dark:text-red-200">
                  {error}
                </div>
              )}
              {infoMessage && (
                <div role="status" className="mb-4 p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/45 border border-emerald-200 dark:border-emerald-900/80 text-sm text-emerald-800 dark:text-emerald-200">
                  {infoMessage}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                {mode === 'register' && (
                  <div>
                    <label htmlFor="auth-name" className="block text-sm font-medium text-slate-700 dark:text-zinc-200 mb-1.5">
                      {t('auth.fullName')}
                    </label>
                    <input
                      id="auth-name"
                      type="text"
                      required
                      autoComplete="name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Alex Mercer"
                      className={`w-full min-h-[44px] px-3.5 py-2 text-sm bg-white dark:bg-[#0C0C0E] border rounded-lg text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 ${
                        fieldError === 'name' ? 'border-red-500' : 'border-slate-300 dark:border-[#2C2C31]'
                      }`}
                    />
                  </div>
                )}

                {(mode === 'login' || mode === 'register' || mode === 'forgot') && (
                  <div>
                    <label htmlFor="auth-email" className="block text-sm font-medium text-slate-700 dark:text-zinc-200 mb-1.5">
                      {t('auth.email')}
                    </label>
                    <input
                      id="auth-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className={`w-full min-h-[44px] px-3.5 py-2 text-sm bg-white dark:bg-[#0C0C0E] border rounded-lg text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 ${
                        fieldError === 'email' ? 'border-red-500' : 'border-slate-300 dark:border-[#2C2C31]'
                      }`}
                    />
                  </div>
                )}

                {(mode === 'login' || mode === 'register') && (
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label htmlFor="auth-password" className="block text-sm font-medium text-slate-700 dark:text-zinc-200">
                        {t('auth.password')}
                      </label>
                      {mode === 'login' && (
                        <button
                          type="button"
                          onClick={() => switchMode('forgot')}
                          className="text-xs font-medium text-[#0F6B52] dark:text-emerald-400 hover:underline py-1"
                        >
                          {t('auth.forgotLink')}
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        id="auth-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className={`w-full min-h-[44px] pl-3.5 pr-11 py-2 text-sm bg-white dark:bg-[#0C0C0E] border rounded-lg text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 ${
                          fieldError === 'password' ? 'border-red-500' : 'border-slate-300 dark:border-[#2C2C31]'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-1 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    {mode === 'register' && (
                      <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1.5">{t('auth.pwPolicy')}</p>
                    )}
                  </div>
                )}

                {mode === 'reset' && (
                  <>
                    <div>
                      <label htmlFor="reset-token" className="block text-sm font-medium text-slate-700 dark:text-zinc-200 mb-1.5">
                        Reset token
                      </label>
                      <input
                        id="reset-token"
                        type="text"
                        required
                        value={resetToken}
                        onChange={(e) => setResetToken(e.target.value)}
                        className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white dark:bg-[#0C0C0E] border border-slate-300 dark:border-[#2C2C31] rounded-lg text-slate-900 dark:text-zinc-100"
                      />
                    </div>
                    <div>
                      <label htmlFor="reset-new-password" className="block text-sm font-medium text-slate-700 dark:text-zinc-200 mb-1.5">
                        {t('settings.newPassword')}
                      </label>
                      <input
                        id="reset-new-password"
                        type="password"
                        required
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white dark:bg-[#0C0C0E] border border-slate-300 dark:border-[#2C2C31] rounded-lg text-slate-900 dark:text-zinc-100"
                      />
                    </div>
                  </>
                )}

                {mode === 'register' && (
                  <div className="flex items-start gap-2.5 pt-1">
                    <input
                      id="accept-terms"
                      type="checkbox"
                      checked={acceptedTerms}
                      onChange={(e) => setAcceptedTerms(e.target.checked)}
                      className="mt-1 w-4 h-4 rounded border-slate-300 dark:border-zinc-600 text-[#0F6B52]"
                    />
                    <label htmlFor="accept-terms" className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">
                      {t('auth.acceptTermsPrefix')}{' '}
                      <button
                        type="button"
                        onClick={() => setLegalModal('privacy')}
                        className="text-[#0F6B52] dark:text-emerald-400 font-medium hover:underline"
                      >
                        {t('auth.privacyNotice')}
                      </button>{' '}
                      {t('auth.and')}{' '}
                      <button
                        type="button"
                        onClick={() => setLegalModal('terms')}
                        className="text-[#0F6B52] dark:text-emerald-400 font-medium hover:underline"
                      >
                        {t('auth.termsOfUse')}
                      </button>
                      .
                    </label>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[44px] px-4 py-2.5 text-sm font-medium text-white bg-[#0F6B52] hover:bg-[#0B533F] rounded-lg transition-colors disabled:opacity-60"
                >
                  {loading
                    ? t('auth.pleaseWait')
                    : mode === 'login'
                      ? t('auth.signIn')
                      : mode === 'register'
                        ? t('auth.createAccount')
                        : mode === 'forgot'
                          ? t('auth.sendReset')
                          : t('auth.setNewPw')}
                </button>
              </form>

              {mode === 'login' && (
                <div className="mt-5 pt-5 border-t border-slate-100 dark:border-[#222226] space-y-3">
                  <p className="text-xs text-center text-slate-500 dark:text-zinc-400">
                    {t('auth.newMonitor')}{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('register')}
                      className="font-medium text-[#0F6B52] dark:text-emerald-400 hover:underline"
                    >
                      {t('auth.createAccount')}
                    </button>
                  </p>
                </div>
              )}

              {mode === 'register' && (
                <p className="mt-5 pt-5 border-t border-slate-100 dark:border-[#222226] text-xs text-center text-slate-500 dark:text-zinc-400">
                  {t('auth.alreadyAccount')}{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="font-medium text-[#0F6B52] dark:text-emerald-400 hover:underline"
                  >
                    {t('auth.signIn')}
                  </button>
                </p>
              )}

              {(mode === 'forgot' || mode === 'reset') && (
                <div className="mt-5 pt-5 border-t border-slate-100 dark:border-[#222226] flex items-center justify-between text-xs text-slate-500 dark:text-zinc-400">
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="font-medium text-[#0F6B52] dark:text-emerald-400 hover:underline py-1"
                  >
                    {t('auth.backToSignIn')}
                  </button>
                  {mode === 'forgot' && (
                    <button
                      type="button"
                      onClick={() => switchMode('reset')}
                      className="font-medium text-slate-700 dark:text-zinc-300 hover:underline py-1"
                    >
                      {t('auth.haveToken')}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      <footer className="border-t border-slate-200 dark:border-[#222226] bg-white dark:bg-[#111113]/95 py-5">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 dark:text-zinc-400">
          <span>{t('auth.footerBrand')}</span>
          <div className="flex items-center gap-4">
            <a href="/store" className="hover:text-slate-800 dark:hover:text-zinc-200">
              Shop monitor
            </a>
            <button type="button" onClick={() => setLegalModal('privacy')} className="hover:text-slate-800 dark:hover:text-zinc-200">
              {t('auth.privacyNotice')}
            </button>
            <button type="button" onClick={() => setLegalModal('terms')} className="hover:text-slate-800 dark:hover:text-zinc-200">
              {t('auth.termsOfUse')}
            </button>
          </div>
        </div>
      </footer>

      <LegalModal type={legalModal} onClose={() => setLegalModal(null)} />
    </div>
  );
}
