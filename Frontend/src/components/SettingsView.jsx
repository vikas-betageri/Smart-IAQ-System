import React, { useState } from 'react';
import { Globe, LogOut, Moon, Shield, Sun, Trash2, User } from 'lucide-react';
import { api } from '../lib/api.js';
import { SUPPORTED_LANGUAGES, useI18n } from '../lib/i18n.js';
import { ErrorBanner, FreshnessLabel } from './SharedUI.jsx';
import { MobileAppActionCard } from './PWAUI.jsx';

const TIMEZONES = [
  { value: 'browser', label: 'Browser / Device Local Time' },
  { value: 'UTC', label: 'UTC' },
  { value: 'America/New_York', label: 'Eastern Time (US)' },
  { value: 'America/Chicago', label: 'Central Time (US)' },
  { value: 'America/Los_Angeles', label: 'Pacific Time (US)' },
  { value: 'Europe/London', label: 'London (GMT/BST)' },
  { value: 'Europe/Berlin', label: 'Central Europe' },
  { value: 'Asia/Kolkata', label: 'India Standard Time' },
  { value: 'Asia/Tokyo', label: 'Tokyo' },
];

export function SettingsView({ user, devices, onUserUpdated, onSignOut, onNavigate, pwaInstall, pushState }) {
  const { t, language, setLanguage, theme, setTheme } = useI18n();
  const [name, setName] = useState(user?.name || '');
  const [timezone, setTimezone] = useState(user?.preferences?.timezone || 'UTC');
  const [inAppAlerts, setInAppAlerts] = useState(user?.preferences?.inAppAlerts !== false);
  const [emailAlerts, setEmailAlerts] = useState(Boolean(user?.preferences?.emailAlerts));
  const [smsAlerts, setSmsAlerts] = useState(Boolean(user?.preferences?.smsAlerts));
  const [phoneNumber, setPhoneNumber] = useState(user?.preferences?.phoneNumber || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState('');
  const [profileErr, setProfileErr] = useState('');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPw, setSavingPw] = useState(false);
  const [pwMsg, setPwMsg] = useState('');
  const [pwErr, setPwErr] = useState('');

  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteErr, setDeleteErr] = useState('');
  const [deleting, setDeleting] = useState(false);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileMsg('');
    setProfileErr('');
    try {
      const res = await api.patch('/me', {
        name,
        preferences: { timezone, inAppAlerts, emailAlerts, smsAlerts, phoneNumber, language, theme },
      });
      onUserUpdated(res.user);
      setProfileMsg('Profile and preferences saved.');
    } catch (err) {
      setProfileErr(err.message || 'Could not update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setSavingPw(true);
    setPwMsg('');
    setPwErr('');
    try {
      const res = await api.patch('/me/password', { currentPassword, newPassword });
      setPwMsg(res.message);
      setCurrentPassword('');
      setNewPassword('');
    } catch (err) {
      setPwErr(err.message || 'Could not update password.');
    } finally {
      setSavingPw(false);
    }
  };

  const handleDeleteAccount = async () => {
    setDeleting(true);
    setDeleteErr('');
    try {
      await api.post('/me/delete', { password: deletePassword, confirmText: deleteConfirmText });
      setShowDeleteModal(false);
      onSignOut();
    } catch (err) {
      setDeleteErr(err.message || 'Could not delete account.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-zinc-100">{t('settings.title')}</h1>
        <p className="text-sm text-slate-600 dark:text-zinc-400 mt-0.5">{t('settings.subtitle')}</p>
      </div>

      {/* Appearance & Language */}
      <div className="bg-white dark:bg-[#121214] border border-slate-200 dark:border-[#242428] rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-2.5 pb-4 border-b border-slate-100 dark:border-[#222226]">
          <Globe className="w-4 h-4 text-slate-500 dark:text-zinc-400" aria-hidden="true" />
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-zinc-100">{t('theme.appearance')}</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div>
            <div className="text-sm font-medium text-slate-700 dark:text-zinc-200 mb-2">{t('theme.themeLabel')}</div>
            <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-[#1B1B1E] rounded-lg" role="group" aria-label={t('theme.themeLabel')}>
              <button
                type="button"
                onClick={() => setTheme('light')}
                className={`inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  theme === 'light'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                }`}
              >
                <Sun className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t('theme.light')}</span>
              </button>
              <button
                type="button"
                onClick={() => setTheme('dark')}
                className={`inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  theme === 'dark'
                    ? 'bg-[#111113] text-zinc-100 shadow-sm border border-[#2C2C31]'
                    : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                }`}
              >
                <Moon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t('theme.dark')}</span>
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="settings-language" className="block text-sm font-medium text-slate-700 dark:text-zinc-200 mb-2">
              {t('theme.languageLabel')}
            </label>
            <select
              id="settings-language"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 text-sm bg-white dark:bg-[#0C0C0E] border border-slate-300 dark:border-[#2C2C31] rounded-lg text-slate-900 dark:text-zinc-100"
            >
              {SUPPORTED_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.native} ({lang.label})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Mobile App & Phone Notifications */}
      {pwaInstall && pushState && <MobileAppActionCard pwaInstall={pwaInstall} pushState={pushState} />}

      {/* Profile & Preferences */}
      <form onSubmit={handleSaveProfile} className="bg-white dark:bg-[#121214] border border-slate-200 dark:border-[#242428] rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-2.5 pb-4 border-b border-slate-100 dark:border-[#222226]">
          <User className="w-4 h-4 text-slate-500 dark:text-zinc-400" aria-hidden="true" />
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-zinc-100">{t('settings.profileTitle')}</h2>
        </div>

        {profileErr && <ErrorBanner message={profileErr} />}
        {profileMsg && (
          <div role="status" className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/45 border border-emerald-200 dark:border-emerald-900/80 text-sm text-emerald-800 dark:text-emerald-200">
            {profileMsg}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="settings-name" className="block text-sm font-medium text-slate-700 dark:text-zinc-200 mb-1.5">
              {t('settings.displayName')}
            </label>
            <input
              id="settings-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white dark:bg-[#0C0C0E] border border-slate-300 dark:border-[#2C2C31] rounded-lg text-slate-900 dark:text-zinc-100"
            />
          </div>

          <div>
            <label htmlFor="settings-email" className="block text-sm font-medium text-slate-700 dark:text-zinc-200 mb-1.5">
              {t('settings.email')}
            </label>
            <input
              id="settings-email"
              type="email"
              readOnly
              value={user?.email || ''}
              className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-slate-50 dark:bg-[#18181B] border border-slate-200 dark:border-[#2C2C31] rounded-lg text-slate-600 dark:text-zinc-400"
            />
          </div>
        </div>

        <div>
          <label htmlFor="settings-tz" className="block text-sm font-medium text-slate-700 dark:text-zinc-200 mb-1.5">
            {t('settings.timezone')}
          </label>
          <select
            id="settings-tz"
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
            className="w-full sm:w-80 min-h-[44px] px-3 py-2 text-sm bg-white dark:bg-[#0C0C0E] border border-slate-300 dark:border-[#2C2C31] rounded-lg text-slate-900 dark:text-zinc-100"
          >
            {TIMEZONES.map((tz) => (
              <option key={tz.value} value={tz.value}>
                {tz.label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-[#222226]">
          <div className="text-sm font-medium text-slate-800 dark:text-zinc-200">{t('settings.alertNotifications')}</div>
          <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-zinc-300 min-h-[40px] cursor-pointer">
            <input
              type="checkbox"
              checked={inAppAlerts}
              onChange={(e) => setInAppAlerts(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 dark:border-zinc-600 text-[#0F6B52]"
            />
            <span>{t('settings.inAppPref')}</span>
          </label>
          <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-zinc-300 min-h-[40px] cursor-pointer">
            <input
              type="checkbox"
              checked={emailAlerts}
              onChange={(e) => setEmailAlerts(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 dark:border-zinc-600 text-[#0F6B52]"
            />
            <span>{t('settings.emailPref')}</span>
          </label>
          <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-zinc-300 min-h-[40px] cursor-pointer">
            <input
              type="checkbox"
              checked={smsAlerts}
              onChange={(e) => setSmsAlerts(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 dark:border-zinc-600 text-[#0F6B52]"
            />
            <span>SMS alerts</span>
          </label>
          {smsAlerts && (
            <div className="max-w-sm">
              <label htmlFor="settings-phone" className="block text-sm font-medium text-slate-700 dark:text-zinc-200 mb-1.5">
                Phone number (international format)
              </label>
              <input
                id="settings-phone"
                type="tel"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="+14155552671"
                autoComplete="tel"
                className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white dark:bg-[#0C0C0E] border border-slate-300 dark:border-[#2C2C31] rounded-lg text-slate-900 dark:text-zinc-100"
              />
              <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">Use a number in E.164 format. SMS delivery requires the server’s Twilio configuration.</p>
            </div>
          )}
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingProfile}
            className="px-5 py-2.5 min-h-[44px] text-sm font-medium text-white bg-[#0F6B52] hover:bg-[#0B533F] rounded-lg transition-colors disabled:opacity-60"
          >
            {savingProfile ? t('devices.saving') : t('settings.savePrefs')}
          </button>
        </div>
      </form>

      {/* Paired Devices Overview */}
      <div className="bg-white dark:bg-[#121214] border border-slate-200 dark:border-[#242428] rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-[#222226]">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-zinc-100">{t('settings.pairedMonitors')}</h2>
          <button
            type="button"
            onClick={() => onNavigate('devices')}
            className="text-xs font-medium text-[#0F6B52] dark:text-emerald-400 hover:underline py-1"
          >
            {t('settings.manageDevices')}
          </button>
        </div>

        {devices.length === 0 ? (
          <p className="text-sm text-slate-600 dark:text-zinc-400">{t('devices.noDevicesTitle')}</p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-[#222226]">
            {devices.map((d) => (
              <div key={d.deviceId} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-medium text-slate-900 dark:text-zinc-100">{d.friendlyName}</div>
                  <div className="text-xs text-slate-500 dark:text-zinc-400 font-mono-num">{d.serialMasked}</div>
                </div>
                <FreshnessLabel freshness={d.freshness} lastSeenAt={d.lastSeenAt} />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Password & Sign Out */}
      <form onSubmit={handleChangePassword} className="bg-white dark:bg-[#121214] border border-slate-200 dark:border-[#242428] rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100 dark:border-[#222226]">
          <Shield className="w-4 h-4 text-slate-500 dark:text-zinc-400" aria-hidden="true" />
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-zinc-100">{t('settings.changePassword')}</h2>
        </div>

        {pwErr && <ErrorBanner message={pwErr} />}
        {pwMsg && (
          <div role="status" className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/45 border border-emerald-200 dark:border-emerald-900/80 text-sm text-emerald-800 dark:text-emerald-200">
            {pwMsg}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="cur-pw" className="block text-sm font-medium text-slate-700 dark:text-zinc-200 mb-1.5">
              {t('settings.currentPassword')}
            </label>
            <input
              id="cur-pw"
              type="password"
              required
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white dark:bg-[#0C0C0E] border border-slate-300 dark:border-[#2C2C31] rounded-lg text-slate-900 dark:text-zinc-100"
            />
          </div>
          <div>
            <label htmlFor="new-pw" className="block text-sm font-medium text-slate-700 dark:text-zinc-200 mb-1.5">
              {t('settings.newPassword')}
            </label>
            <input
              id="new-pw"
              type="password"
              required
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Min 8 chars, letter + number"
              className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white dark:bg-[#0C0C0E] border border-slate-300 dark:border-[#2C2C31] rounded-lg text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-medium text-slate-700 dark:text-zinc-200 bg-slate-100 dark:bg-[#1B1B1E] hover:bg-slate-200 dark:hover:bg-[#232327] rounded-lg transition-colors"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span>{t('settings.signOut')}</span>
          </button>

          <button
            type="submit"
            disabled={savingPw}
            className="px-5 py-2.5 min-h-[44px] text-sm font-medium text-white bg-slate-900 dark:bg-[#232327] hover:bg-slate-800 dark:hover:bg-[#2E2E34] border border-transparent dark:border-[#34343B] rounded-lg transition-colors disabled:opacity-60"
          >
            {savingPw ? t('common.processing') : t('settings.updatePassword')}
          </button>
        </div>
      </form>

      {/* Privacy & Account Deletion */}
      <div className="bg-white dark:bg-[#121214] border border-red-200 dark:border-red-900/80 rounded-xl p-5 sm:p-6 space-y-3">
        <h2 className="font-display text-base font-semibold text-red-800 dark:text-red-300">{t('settings.privacyDeleteTitle')}</h2>
        <p className="text-sm text-slate-600 dark:text-zinc-400 leading-relaxed">{t('settings.privacyDeleteDesc')}</p>
        <button
          type="button"
          onClick={() => setShowDeleteModal(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/45 hover:bg-red-100 dark:hover:bg-red-950/75 border border-red-200 dark:border-red-900/80 rounded-lg transition-colors"
        >
          <Trash2 className="w-4 h-4" aria-hidden="true" />
          <span>{t('settings.requestDeletion')}</span>
        </button>
      </div>

      {showDeleteModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 dark:bg-black/75 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="del-acct-title"
        >
          <div className="w-full sm:max-w-md bg-white dark:bg-[#121214] rounded-t-2xl sm:rounded-xl border border-slate-200 dark:border-[#27272B] p-6 shadow-xl space-y-4">
            <h3 id="del-acct-title" className="text-lg font-semibold text-slate-900 dark:text-zinc-100">
              {t('settings.privacyDeleteTitle')}
            </h3>
            <p className="text-sm text-slate-600 dark:text-zinc-400 leading-relaxed">
              Type <span className="font-mono-num font-bold text-slate-900 dark:text-zinc-100">DELETE</span> and confirm your password.
            </p>
            {deleteErr && <ErrorBanner message={deleteErr} />}
            <div className="space-y-3">
              <div>
                <label htmlFor="del-confirm-text" className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1">
                  DELETE
                </label>
                <input
                  id="del-confirm-text"
                  type="text"
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  placeholder="DELETE"
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white dark:bg-[#0C0C0E] border border-slate-300 dark:border-[#2C2C31] rounded-lg text-slate-900 dark:text-zinc-100"
                />
              </div>
              <div>
                <label htmlFor="del-pw" className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1">
                  {t('settings.currentPassword')}
                </label>
                <input
                  id="del-pw"
                  type="password"
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white dark:bg-[#0C0C0E] border border-slate-300 dark:border-[#2C2C31] rounded-lg text-slate-900 dark:text-zinc-100"
                />
              </div>
            </div>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowDeleteModal(false)}
                className="px-4 py-2.5 min-h-[44px] text-sm font-medium text-slate-700 dark:text-zinc-200 bg-white dark:bg-[#1B1B1E] border border-slate-300 dark:border-[#2C2C31] rounded-lg"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDeleteAccount}
                className="px-4 py-2.5 min-h-[44px] text-sm font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg disabled:opacity-60"
              >
                {deleting ? t('common.processing') : t('settings.requestDeletion')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
