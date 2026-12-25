import React from 'react';
import {
  BarChart3,
  Bell,
  Cpu,
  LayoutDashboard,
  MoreHorizontal,
  ShoppingBag,
} from 'lucide-react';

export function MobileBottomNav({
  activeTab,
  unreadAlertsCount = 0,
  showDotOnMore = false,
  onSelectTab,
  onOpenMore,
}) {
  const tabs = [
    { key: 'dashboard', label: 'Home', icon: LayoutDashboard },
    { key: 'devices', label: 'Devices', icon: Cpu },
    { key: 'history', label: 'History', icon: BarChart3 },
    { key: 'alerts', label: 'Alerts', icon: Bell, badge: unreadAlertsCount },
  ];

  return (
    <nav
      aria-label="Mobile navigation"
      className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/95 dark:bg-[#111113]/95 backdrop-blur-md border-t border-slate-200 dark:border-[#222226] grid grid-cols-6 items-center pb-[env(safe-area-inset-bottom)]"
    >
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const active = activeTab === tab.key;
        return (
          <button
            key={tab.key}
            type="button"
            onClick={() => onSelectTab(tab.key)}
            aria-current={active ? 'page' : undefined}
            className={`relative h-full min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
              active
                ? 'text-[#0F6B52] dark:text-emerald-400'
                : 'text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
            }`}
          >
            <Icon className="w-5 h-5" aria-hidden="true" />
            <span className="truncate max-w-full px-0.5">{tab.label}</span>
            {tab.badge > 0 && (
              <span className="absolute top-1.5 right-2.5 font-mono-num text-[10px] font-bold px-1 rounded bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300">
                {tab.badge > 99 ? '99+' : tab.badge}
              </span>
            )}
          </button>
        );
      })}

      <button
        type="button"
        onClick={() => onSelectTab('shop')}
        aria-current={activeTab === 'shop' ? 'page' : undefined}
        className={`relative h-full min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
          activeTab === 'shop'
            ? 'text-[#0F6B52] dark:text-emerald-400'
            : 'text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
        }`}
      >
        <ShoppingBag className="w-5 h-5" aria-hidden="true" />
        <span className="truncate max-w-full px-0.5">Shop</span>
      </button>

      <button
        type="button"
        onClick={onOpenMore}
        aria-current={
          ['settings', 'help', 'admin', 'commerce'].includes(activeTab) ? 'page' : undefined
        }
        className={`relative h-full min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
          ['settings', 'help', 'admin', 'commerce'].includes(activeTab)
            ? 'text-[#0F6B52] dark:text-emerald-400'
            : 'text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
        }`}
      >
        <MoreHorizontal className="w-5 h-5" aria-hidden="true" />
        <span>More</span>
        {showDotOnMore && (
          <span
            aria-hidden="true"
            className="absolute top-2 right-3.5 w-2 h-2 rounded-full bg-[#0F6B52] dark:bg-emerald-400"
          />
        )}
      </button>
    </nav>
  );
}
