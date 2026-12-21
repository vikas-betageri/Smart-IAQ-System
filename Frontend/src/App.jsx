import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Bell,
  Cpu,
  Download,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  MoreHorizontal,
  Plus,
  ShoppingBag,
  Settings,
  ShieldCheck,
  Wind,
  X,
} from 'lucide-react';
import { api, setAccessToken } from './lib/api.js';
import { I18nProvider, useI18n } from './lib/i18n.js';
import { registerServiceWorker, useOnlineStatus, usePWAInstall, usePushNotifications } from './lib/pwa.js';
import { AuthViews } from './components/AuthViews.jsx';
import { DashboardView } from './components/DashboardView.jsx';
import { DevicesView, PairDeviceModal } from './components/DevicesView.jsx';
import { HistoryView } from './components/HistoryView.jsx';
import { AlertsView } from './components/AlertsView.jsx';
import { SettingsView } from './components/SettingsView.jsx';
import { AdminDashboardView } from './components/AdminDashboardView.jsx';
import { CommerceAdminView } from './components/CommerceAdminView.jsx';
import { HelpView } from './components/HelpView.jsx';
import { LanguageSelect, LoadingSkeleton, ThemeToggleButton } from './components/SharedUI.jsx';
import { MobileAppActionCard, MobileInstallGuideModal, OfflineIndicator } from './components/PWAUI.jsx';
import { Storefront } from './components/Storefront.jsx';

function readStoredPref(key, fallback) {
  try {
    return localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}

function writeStoredPref(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota errors
  }
}

function SmartIAQShell({
  booting,
  user,
  setUser,
  config,
  devices,
  setDevices,
  selectedDeviceId,
  setSelectedDeviceId,
  latestPayload,
  setLatestPayload,
  alerts,
  loadingData,
  dataError,
  loadWorkspaceData,
  handleSelectDevice,
  handleAuthSuccess,
  handleSignOut,
  isOnline,
  pwaInstall,
  pushState,
}) {
  const { t } = useI18n();
  const [page, setPage] = useState(() => {
    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('view') === 'alerts') {
      return 'alerts';
    }
    return 'dashboard';
  });
  const [historyMetric, setHistoryMetric] = useState(null);
  const [pairModalOpen, setPairModalOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

  const timezone = user?.preferences?.timezone || 'UTC';

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return undefined;
    const onMessage = (event) => {
      if (event.data?.type === 'OPEN_ALERTS_VIEW') {
        setPage('alerts');
        setMobileMoreOpen(false);
      }
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, []);

  useEffect(() => {
    if (user) {
      setPage(user.role === 'admin' ? 'admin' : 'dashboard');
    }
  }, [user?.id]);

  if (booting) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-transparent p-6 max-w-5xl mx-auto">
        <LoadingSkeleton rows={2} />
      </div>
    );
  }

  if (!user) {
    return (
      <AuthViews
        onAuthSuccess={(token, authedUser) => {
          setPage('dashboard');
          handleAuthSuccess(token, authedUser);
        }}
      />
    );
  }

  const unreadAlertsCount = alerts.filter((a) => !a.read).length;
  const selectedDevice = devices.find((d) => d.deviceId === selectedDeviceId) || devices[0] || null;

  const navItems = [
    { key: 'dashboard', label: t('nav.dashboard'), icon: LayoutDashboard },
    ...(user.role === 'admin'
      ? [
          { key: 'admin', label: 'Admin dashboard', icon: ShieldCheck },
          { key: 'commerce', label: 'Store operations', icon: ShoppingBag },
        ]
      : []),
    { key: 'devices', label: t('nav.devices'), icon: Cpu },
    { key: 'history', label: t('nav.history'), icon: BarChart3 },
    { key: 'alerts', label: t('nav.alerts'), icon: Bell, badge: unreadAlertsCount },
    { key: 'settings', label: t('nav.settings'), icon: Settings },
    { key: 'help', label: t('nav.help'), icon: HelpCircle },
  ];

  const navigate = (nextPage) => {
    setPage(nextPage);
    setMobileMoreOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-transparent text-slate-900 dark:text-zinc-100 flex flex-col lg:flex-row overflow-x-hidden">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white dark:bg-[#111113] border-r border-slate-200 dark:border-[#222226] sticky top-0 h-screen">
        <div className="h-16 px-5 flex items-center justify-between gap-2 border-b border-slate-200 dark:border-[#222226]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#0F6B52] text-white flex items-center justify-center shrink-0">
              <Wind className="w-4 h-4" aria-hidden="true" />
            </div>
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-zinc-100 whitespace-nowrap">
              {t('brand')}
            </span>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            aria-label={t('settings.signOut')}
            title={t('settings.signOut')}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center gap-1 rounded-lg text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-[#1B1B1E] shrink-0"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span className="text-xs font-medium">{t('settings.signOut')}</span>
          </button>
        </div>

        <div className="p-4">
          <a
            href="/store"
            className="mb-2 flex min-h-[40px] items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-[#2C2C31] dark:text-zinc-200 dark:hover:bg-[#1E1E22]"
          >
            <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            <span>Shop monitor</span>
          </a>
          <button
            type="button"
            onClick={() => setPairModalOpen(true)}
            className="w-full min-h-[44px] px-4 py-2.5 flex items-center justify-center gap-2 text-sm font-medium text-white bg-[#0F6B52] hover:bg-[#0B533F] rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>{t('nav.addDevice')}</span>
          </button>
        </div>

        <nav className="flex-1 px-3 space-y-1 overflow-y-auto" aria-label="Primary navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = page === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => navigate(item.key)}
                className={`w-full min-h-[44px] px-3 py-2 rounded-lg flex items-center justify-between text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#0F6B52]/10 dark:bg-emerald-500/15 text-[#0F6B52] dark:text-emerald-300'
                    : 'text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-[#1B1B1E] hover:text-slate-900 dark:hover:text-zinc-100'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </span>
                {item.badge > 0 && (
                  <span className="font-mono-num text-xs font-semibold px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200 dark:border-[#222226] space-y-3">
          {!pwaInstall.isInstalled && (
            <button
              type="button"
              onClick={pwaInstall.promptInstall}
              className="w-full min-h-[40px] px-3 py-2 rounded-lg flex items-center justify-center gap-2 text-xs font-medium text-[#0F6B52] dark:text-emerald-300 bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 hover:bg-emerald-100 dark:hover:bg-emerald-950/70 transition-colors"
            >
              <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{t('pwa.installButton')}</span>
            </button>
          )}

          <div className="flex items-center justify-between gap-2">
            <LanguageSelect id="sidebar-lang-select" compact />
            <ThemeToggleButton compact />
          </div>

          <div className="flex items-center justify-between gap-2 px-1">
            <div className="min-w-0">
              <div className="text-sm font-medium text-slate-900 dark:text-zinc-100 truncate">{user.name}</div>
              <div className="text-xs text-slate-500 dark:text-zinc-400 truncate">{user.email}</div>
            </div>
            <button
              type="button"
              onClick={() => navigate('settings')}
              aria-label={t('nav.accountSettings')}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-[#1B1B1E] hover:text-slate-900 dark:hover:text-zinc-100 shrink-0"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        <OfflineIndicator isOnline={isOnline} />

        {/* Mobile & Tablet Compact Sticky Top Bar (<1024px) */}
        <header className="lg:hidden sticky top-0 z-30 h-14 px-4 bg-white/95 dark:bg-[#111113]/92 backdrop-blur-md border-b border-slate-200 dark:border-[#222226] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-[#0F6B52] text-white flex items-center justify-center shrink-0">
              <Wind className="w-3.5 h-3.5" aria-hidden="true" />
            </div>
            <span className="font-display text-base font-bold text-slate-900 dark:text-zinc-100 whitespace-nowrap truncate">
              {t('brand')}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleSignOut}
              aria-label={t('settings.signOut')}
              title={t('settings.signOut')}
              className="inline-flex items-center gap-1 px-2 min-h-[40px] text-xs font-medium text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-[#1B1B1E] rounded-lg whitespace-nowrap"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">{t('settings.signOut')}</span>
            </button>
            <ThemeToggleButton compact />
            <button
              type="button"
              onClick={() => setPairModalOpen(true)}
              aria-label={t('nav.addDevice')}
              title={t('nav.addDevice')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[40px] text-xs font-medium text-white bg-[#0F6B52] hover:bg-[#0B533F] rounded-lg whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{t('nav.addDevice')}</span>
            </button>
          </div>
        </header>

        {/* Page Viewport */}
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-8 pb-24 lg:pb-10">
          {page === 'dashboard' && (
            <DashboardView
              user={user}
              devices={devices}
              selectedDevice={selectedDevice}
              latestPayload={latestPayload}
              alerts={alerts}
              loading={loadingData}
              error={dataError}
              onRetry={() => loadWorkspaceData()}
              onSelectDevice={handleSelectDevice}
              onOpenPairModal={() => setPairModalOpen(true)}
              onNavigate={navigate}
              onOpenHistoryMetric={(devId, metricKey) => {
                setSelectedDeviceId(devId);
                setHistoryMetric(metricKey);
                navigate('history');
              }}
              timezone={timezone}
            />
          )}

          {page === 'admin' && user.role === 'admin' && <AdminDashboardView />}
          {page === 'commerce' && user.role === 'admin' && <CommerceAdminView />}

          {page === 'devices' && (
            <DevicesView
              devices={devices}
              selectedDeviceId={selectedDeviceId}
              onSelectDevice={handleSelectDevice}
              onOpenPairModal={() => setPairModalOpen(true)}
              onDeviceUpdated={(updated) => {
                setDevices((prev) => prev.map((d) => (d.deviceId === updated.deviceId ? updated : d)));
                if (latestPayload?.device?.deviceId === updated.deviceId) {
                  setLatestPayload((prev) => (prev ? { ...prev, device: updated } : prev));
                }
              }}
              onDeviceRemoved={() => {
                loadWorkspaceData(null);
              }}
              onOpenHistory={(devId) => {
                setSelectedDeviceId(devId);
                setHistoryMetric(null);
                navigate('history');
              }}
              timezone={timezone}
              metricDefs={config?.metrics}
            />
          )}

          {page === 'history' && (
            <HistoryView
              devices={devices}
              selectedDeviceId={selectedDeviceId}
              initialMetric={historyMetric}
              onSelectDevice={handleSelectDevice}
              timezone={timezone}
            />
          )}

          {page === 'alerts' && (
            <AlertsView
              alerts={alerts}
              user={user}
              onAlertsChanged={() => loadWorkspaceData()}
              onPreferencesUpdated={(prefs) => setUser((u) => (u ? { ...u, preferences: prefs } : u))}
              timezone={timezone}
              onNavigate={navigate}
              pushState={pushState}
            />
          )}

          {page === 'settings' && (
            <SettingsView
              user={user}
              devices={devices}
              onUserUpdated={(updatedUser) => setUser(updatedUser)}
              onSignOut={() => {
                setMobileMoreOpen(false);
                handleSignOut();
              }}
              onNavigate={navigate}
              pwaInstall={pwaInstall}
              pushState={pushState}
            />
          )}

          {page === 'help' && (
            <HelpView
              devices={devices}
              onDataMutated={() => loadWorkspaceData()}
              timezone={timezone}
            />
          )}
        </main>
      </div>

      {/* Mobile & Tablet Fixed Bottom Tab Navigation (<1024px) */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/95 dark:bg-[#111113]/95 backdrop-blur-md border-t border-slate-200 dark:border-[#222226] grid grid-cols-6 items-center"
      >
        {[
          { key: 'dashboard', label: t('nav.dashboardShort'), icon: LayoutDashboard },
          { key: 'devices', label: t('nav.devicesShort'), icon: Cpu },
          { key: 'history', label: t('nav.history'), icon: BarChart3 },
          { key: 'alerts', label: t('nav.alerts'), icon: Bell, badge: unreadAlertsCount },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = page === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => navigate(tab.key)}
              className={`relative h-full min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                active ? 'text-[#0F6B52] dark:text-emerald-400' : 'text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
              }`}
            >
              <Icon className="w-5 h-5" aria-hidden="true" />
              <span className="truncate max-w-full px-0.5">{tab.label}</span>
              {tab.badge > 0 && (
                <span className="absolute top-1.5 right-3 font-mono-num text-[10px] font-bold px-1 rounded bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300">
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}

        <a
          href="/store"
          className="relative h-full min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100"
        >
          <ShoppingBag className="w-5 h-5" aria-hidden="true" />
          <span className="truncate max-w-full px-0.5">Shop</span>
        </a>

        <button
          type="button"
          onClick={() => setMobileMoreOpen(true)}
          className={`relative h-full min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
            page === 'settings' || page === 'help' || page === 'admin' || page === 'commerce'
              ? 'text-[#0F6B52] dark:text-emerald-400'
              : 'text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
          }`}
        >
          <MoreHorizontal className="w-5 h-5" aria-hidden="true" />
          <span>{t('nav.more')}</span>
          {(!pwaInstall.isInstalled || !pushState.isEnabled) && (
            <span
              aria-hidden="true"
              className="absolute top-2 right-4 w-2 h-2 rounded-full bg-[#0F6B52] dark:bg-emerald-400"
            />
          )}
        </button>
      </nav>

      {/* Mobile "More" Bottom Sheet (opened by 5th mobile nav button) */}
      {mobileMoreOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 flex items-end bg-slate-950/60 dark:bg-black/75 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label={t('nav.more')}
        >
          <div className="w-full max-h-[85vh] overflow-y-auto bg-white dark:bg-[#121214] rounded-t-2xl border-t border-slate-200 dark:border-[#27272B] p-5 space-y-3 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-[#222226]">
              <div className="text-sm font-semibold text-slate-900 dark:text-zinc-100">{user.name}</div>
              <button
                type="button"
                onClick={() => setMobileMoreOpen(false)}
                aria-label={t('auth.close')}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500 dark:text-zinc-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Install for Mobile & Mobile Phone Notifications inside More Menu */}
            <MobileAppActionCard pwaInstall={pwaInstall} pushState={pushState} compact />

            <div className="flex items-center justify-between gap-3 py-1">
              <LanguageSelect id="mobile-lang-select" />
              <ThemeToggleButton />
            </div>

            <a
              href="/store"
              className="flex min-h-[48px] items-center gap-3 rounded-lg px-3 text-sm font-medium text-slate-800 hover:bg-slate-50 dark:text-zinc-200 dark:hover:bg-[#1B1B1E]"
            >
              <ShoppingBag className="h-4 w-4 text-slate-500 dark:text-zinc-400" aria-hidden="true" />
              <span>Shop monitor</span>
            </a>

            {user.role === 'admin' && (
              <button
                type="button"
                onClick={() => navigate('admin')}
                className="w-full min-h-[48px] px-3 rounded-lg flex items-center gap-3 text-sm font-medium text-slate-800 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-[#1B1B1E]"
              >
                <ShieldCheck className="w-4 h-4 text-slate-500 dark:text-zinc-400" aria-hidden="true" />
                <span>Admin dashboard</span>
              </button>
            )}

            {user.role === 'admin' && (
              <button
                type="button"
                onClick={() => navigate('commerce')}
                className="w-full min-h-[48px] px-3 rounded-lg flex items-center gap-3 text-sm font-medium text-slate-800 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-[#1B1B1E]"
              >
                <ShoppingBag className="w-4 h-4 text-slate-500 dark:text-zinc-400" aria-hidden="true" />
                <span>Store operations</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => navigate('settings')}
              className="w-full min-h-[48px] px-3 rounded-lg flex items-center gap-3 text-sm font-medium text-slate-800 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-[#1B1B1E]"
            >
              <Settings className="w-4 h-4 text-slate-500 dark:text-zinc-400" aria-hidden="true" />
              <span>{t('nav.accountSettings')}</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('help')}
              className="w-full min-h-[48px] px-3 rounded-lg flex items-center gap-3 text-sm font-medium text-slate-800 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-[#1B1B1E]"
            >
              <HelpCircle className="w-4 h-4 text-slate-500 dark:text-zinc-400" aria-hidden="true" />
              <span>{t('nav.helpAndSim')}</span>
            </button>
          </div>
        </div>
      )}

      <MobileInstallGuideModal
        open={pwaInstall.installModalOpen}
        onClose={pwaInstall.closeInstallModal}
        isIOS={pwaInstall.isIOS}
        canPromptNative={pwaInstall.canPromptNative}
        onPromptNative={pwaInstall.promptInstall}
      />

      <PairDeviceModal
        open={pairModalOpen}
        onClose={() => setPairModalOpen(false)}
        onPaired={(newDev) => {
          loadWorkspaceData(newDev.deviceId);
          setPage('dashboard');
        }}
      />
    </div>
  );
}

function SmartIAQApp() {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState(null);
  const [config, setConfig] = useState(null);

  const [language, setLanguageState] = useState(() => readStoredPref('smartiaq_lang', 'en'));
  const [theme, setThemeState] = useState(() => readStoredPref('smartiaq_theme', 'light'));

  const [devices, setDevices] = useState([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState(null);
  const [latestPayload, setLatestPayload] = useState(null);
  const [alerts, setAlerts] = useState([]);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState('');

  const isOnline = useOnlineStatus();
  const pwaInstall = usePWAInstall();
  const handlePreferencesUpdated = useCallback((prefs) => {
    setUser((u) => (u ? { ...u, preferences: prefs } : u));
  }, []);
  const pushState = usePushNotifications({ user, onPreferencesUpdated: handlePreferencesUpdated });

  useEffect(() => {
    registerServiceWorker();
  }, []);

  // Keep <html class="dark"> and <html lang="..."> synced
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    writeStoredPref('smartiaq_theme', theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = language;
    writeStoredPref('smartiaq_lang', language);
  }, [language]);

  const handleLanguageChange = async (nextLang) => {
    setLanguageState(nextLang);
    if (user) {
      try {
        const res = await api.patch('/preferences', { language: nextLang });
        setUser((u) => (u ? { ...u, preferences: res.preferences } : u));
      } catch {
        // Local preference already applied
      }
    }
  };

  const handleThemeChange = async (nextTheme) => {
    setThemeState(nextTheme);
    if (user) {
      try {
        const res = await api.patch('/preferences', { theme: nextTheme });
        setUser((u) => (u ? { ...u, preferences: res.preferences } : u));
      } catch {
        // Local preference already applied
      }
    }
  };

  useEffect(() => {
    let mounted = true;
    async function init() {
      try {
        const cfg = await api.get('/config');
        if (mounted) setConfig(cfg);
      } catch {
        // Non-fatal
      }

      try {
        const res = await api.post('/auth/refresh', {});
        if (mounted && res?.accessToken) {
          setAccessToken(res.accessToken);
          setUser(res.user);
          if (res.user?.preferences?.language) setLanguageState(res.user.preferences.language);
          if (res.user?.preferences?.theme) setThemeState(res.user.preferences.theme);
        }
      } catch {
        // Not signed in
      } finally {
        if (mounted) setBooting(false);
      }
    }
    init();
    return () => {
      mounted = false;
    };
  }, []);

  const loadWorkspaceData = useCallback(async (targetDeviceId = null) => {
    setLoadingData(true);
    setDataError('');
    try {
      const [devRes, alertRes] = await Promise.all([api.get('/devices'), api.get('/alerts')]);
      const list = devRes.devices || [];
      const alertList = alertRes.alerts || [];
      setDevices(list);
      setAlerts(alertList);
      pushState.notifyNewAlertsIfEnabled(alertList);

      const activeId =
        targetDeviceId && list.some((d) => d.deviceId === targetDeviceId)
          ? targetDeviceId
          : selectedDeviceId && list.some((d) => d.deviceId === selectedDeviceId)
            ? selectedDeviceId
            : list[0]?.deviceId || null;

      setSelectedDeviceId(activeId);

      if (activeId) {
        const latestRes = await api.get(`/devices/${encodeURIComponent(activeId)}/latest`);
        setLatestPayload(latestRes);
      } else {
        setLatestPayload(null);
      }
    } catch (err) {
      setDataError(err.message || 'Could not load your monitor data.');
    } finally {
      setLoadingData(false);
    }
  }, [selectedDeviceId]);

  useEffect(() => {
    if (user) {
      loadWorkspaceData();
    }
  }, [user?.id]);

  useEffect(() => {
    if (!user) return;
    const timer = setInterval(() => {
      loadWorkspaceData();
    }, 25000);
    return () => clearInterval(timer);
  }, [user, loadWorkspaceData]);

  const handleSelectDevice = async (deviceId) => {
    setSelectedDeviceId(deviceId);
    try {
      const latestRes = await api.get(`/devices/${encodeURIComponent(deviceId)}/latest`);
      setLatestPayload(latestRes);
    } catch (err) {
      setDataError(err.message || 'Could not switch monitor.');
    }
  };

  const handleAuthSuccess = (accessToken, authedUser) => {
    setAccessToken(accessToken);
    setUser(authedUser);
    if (authedUser?.preferences?.language) setLanguageState(authedUser.preferences.language);
    if (authedUser?.preferences?.theme) setThemeState(authedUser.preferences.theme);
  };

  const handleSignOut = async () => {
    try {
      await api.post('/auth/logout', {});
    } catch {
      // Ignore
    }
    setAccessToken(null);
    setUser(null);
    setDevices([]);
    setAlerts([]);
    setLatestPayload(null);
    setSelectedDeviceId(null);
  };

  return (
    <I18nProvider
      language={language}
      setLanguage={handleLanguageChange}
      theme={theme}
      setTheme={handleThemeChange}
    >
      <SmartIAQShell
        booting={booting}
        user={user}
        setUser={setUser}
        config={config}
        devices={devices}
        setDevices={setDevices}
        selectedDeviceId={selectedDeviceId}
        setSelectedDeviceId={setSelectedDeviceId}
        latestPayload={latestPayload}
        setLatestPayload={setLatestPayload}
        alerts={alerts}
        loadingData={loadingData}
        dataError={dataError}
        loadWorkspaceData={loadWorkspaceData}
        handleSelectDevice={handleSelectDevice}
        handleAuthSuccess={handleAuthSuccess}
        handleSignOut={handleSignOut}
        isOnline={isOnline}
        pwaInstall={pwaInstall}
        pushState={pushState}
      />
    </I18nProvider>
  );
}

export default function App() {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  const commercePaths = [
    '/store',
    '/product',
    '/cart',
    '/checkout',
    '/orders',
    '/support',
    '/warranty',
    '/returns',
    '/contact',
    '/order-confirmation',
  ];
  if (commercePaths.some((route) => path === route || path.startsWith(`${route}/`))) {
    return <Storefront />;
  }
  return <SmartIAQApp />;
}
