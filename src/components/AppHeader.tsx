import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Building2,
  ChevronDown,
  HelpCircle,
  Info,
  Mail,
  Maximize2,
  Minimize2,
  Search,
  Truck,
} from 'lucide-react';
import { ContractorGroup, FleetAlert, ScreenId, Vehicle } from '../types/fleet';
import type { SanitizedRadpooStatePayload } from '../types/radpoo';
import { toPersianDigits } from '../data/fleetData';

interface AppHeaderProps {
  currentScreen: ScreenId;
  onNavigate: (screen: ScreenId, options?: { vehicleId?: string; navId?: string }) => void;
  selectedOrg: string;
  onChangeOrg: (org: string) => void;
  selectedFleetScope: string;
  onChangeFleetScope: (scope: string) => void;
  vehicles: Vehicle[];
  contractors: ContractorGroup[];
  alerts: FleetAlert[];
  onOpenHelp: () => void;
  onOpenAbout: () => void;
  lastRefreshTime: string;
  radpooState?: SanitizedRadpooStatePayload | null;
}

export const AppHeader: React.FC<AppHeaderProps> = ({
  onNavigate,
  selectedOrg,
  onChangeOrg,
  selectedFleetScope,
  onChangeFleetScope,
  vehicles,
  contractors,
  alerts,
  onOpenHelp,
  onOpenAbout,
  lastRefreshTime,
  radpooState,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [messagesOpen, setMessagesOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const searchRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef<HTMLDivElement>(null);
  const userRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (searchRef.current && !searchRef.current.contains(target)) setSearchOpen(false);
      if (notifRef.current && !notifRef.current.contains(target)) setNotifOpen(false);
      if (messagesRef.current && !messagesRef.current.contains(target)) setMessagesOpen(false);
      if (userRef.current && !userRef.current.contains(target)) setUserMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen?.().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const q = searchQuery.trim().toLowerCase();
  const matchedVehicles = vehicles
    .filter(
      (v) =>
        !q ||
        v.code.toLowerCase().includes(q) ||
        v.driverName.includes(searchQuery.trim()) ||
        v.contractorName.includes(searchQuery.trim()) ||
        v.currentZoneName.includes(searchQuery.trim())
    )
    .slice(0, 4);

  const matchedContractors = contractors
    .filter((c) => !q || c.name.includes(searchQuery.trim()))
    .slice(0, 2);

  const matchedAlerts = alerts
    .filter(
      (a) =>
        !q ||
        a.title.includes(searchQuery.trim()) ||
        a.vehicleCode.toLowerCase().includes(q)
    )
    .slice(0, 2);

  const totalFleetCount = radpooState?.fleetCount ?? vehicles.length;
  const activeCount = vehicles.filter((v) => v.status !== 'offline' && v.status !== 'unknown').length;
  const truckCount = vehicles.filter((v) => v.vehicleType === 'truck').length;
  const sedanCount = vehicles.filter((v) => v.vehicleType === 'sedan').length;

  const connStatus = (() => {
    const mode = radpooState?.connectionMode;
    if (mode === 'live_direct') {
      return { label: 'RADPOO مستقیم', dot: 'bg-success', title: 'اتصال مستقیم سمت سرور به api.radpoo.com' };
    }
    if (mode === 'live_gateway') {
      return { label: 'دروازه مجاز', dot: 'bg-success', title: 'اتصال از طریق دروازه مجاز RADPOO' };
    }
    if (mode === 'imported_snapshot') {
      return { label: 'اسنپ‌شات تاریخی', dot: 'bg-warning', title: 'داده تاریخی غیرزنده بارگذاری‌شده از JSON مجاز' };
    }
    if (mode === 'connectivity_error') {
      return { label: 'خطای اتصال RADPOO', dot: 'bg-critical', title: radpooState?.lastError || 'خطا در ارتباط با سرور RADPOO' };
    }
    return { label: 'پیکربندی‌نشده', dot: 'bg-offline', title: 'RADPOO_API_KEY در سرور تنظیم نشده یا اسنپ‌شات بارگذاری نشده است' };
  })();

  const activeAlertsCount = alerts.filter((a) => a.status !== 'بررسی‌شده').length;

  return (
    <header className="h-[52px] bg-primary text-on-primary border-b border-primary-dark px-md flex items-center justify-between shrink-0 z-30">
      {/* Right side (RTL Start): Brand + Jahangard, Org, Fleet, Global Search */}
      <div className="flex items-center gap-widget min-w-0">
        <button
          type="button"
          onClick={() => onNavigate('live')}
          className="flex items-center gap-sm pl-sm border-l border-primary-dark cursor-pointer text-right shrink-0"
        >
          <svg width="26" height="26" viewBox="0 0 28 28" fill="none" aria-hidden="true">
            <rect x="2" y="2" width="24" height="24" rx="4" fill="#326A8C" />
            <path
              d="M8 19V9L14 14L20 9V19"
              stroke="#FFFFFF"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="14" cy="19" r="1.5" fill="#EAF2F7" />
          </svg>
          <div className="leading-tight whitespace-nowrap">
            <div className="flex items-center gap-1.5">
              <span className="font-headline text-headline-sm text-on-primary">نکسورا</span>
              <span className="px-1.5 py-[1px] rounded-sm bg-primary-action/80 text-on-primary font-label text-[11px] font-medium">
                جهانگرد
              </span>
            </div>
            <div className="font-label text-label-sm text-primary-light">
              سامانه کنترل ناوگان شهید رجایی
            </div>
          </div>
        </button>

        {/* Org Selector */}
        <div className="hidden md:flex items-center gap-xs bg-primary-dark px-sm h-[30px] rounded-sm border border-primary-action/40 shrink-0">
          <Building2 className="w-[14px] h-[14px] text-primary-light shrink-0" aria-hidden="true" />
          <select
            aria-label="سازمان جاری"
            value={selectedOrg}
            onChange={(e) => onChangeOrg(e.target.value)}
            className="bg-transparent border-0 text-on-primary font-label text-label-md py-0 pr-0 pl-sm focus:outline-none cursor-pointer"
          >
            <option value="terminal-1" className="text-text-primary bg-surface">
              جدیت کار بندر — ترمینال کانتینری شهید رجایی
            </option>
            <option value="terminal-2" className="text-text-primary bg-surface">
              ترمینال کانتینری شماره ۲
            </option>
          </select>
        </div>

        {/* Fleet Selector (dynamic count from actual inventory) */}
        <div className="hidden lg:flex items-center gap-xs bg-primary-dark px-sm h-[30px] rounded-sm border border-primary-action/40 shrink-0">
          <Truck className="w-[14px] h-[14px] text-primary-light shrink-0" aria-hidden="true" />
          <select
            aria-label="انتخاب ناوگان"
            value={selectedFleetScope}
            onChange={(e) => onChangeFleetScope(e.target.value)}
            className="bg-transparent border-0 text-on-primary font-label text-label-md py-0 pr-0 pl-sm focus:outline-none cursor-pointer"
          >
            <option value="all" className="text-text-primary bg-surface">
              کل ناوگان مجاز ({toPersianDigits(totalFleetCount)})
            </option>
            <option value="operational" className="text-text-primary bg-surface">
              دارای داده فعال ({toPersianDigits(activeCount)})
            </option>
            <option value="trucks" className="text-text-primary bg-surface">
              کشنده‌ها ({toPersianDigits(truckCount)})
            </option>
            <option value="sedans" className="text-text-primary bg-surface">
              سواری‌ها ({toPersianDigits(sedanCount)})
            </option>
          </select>
        </div>

        {/* Global Search */}
        <div ref={searchRef} className="relative w-[220px] xl:w-[290px] shrink-0">
          <Search
            className="w-[15px] h-[15px] text-primary-light absolute right-sm top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onFocus={() => setSearchOpen(true)}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setSearchOpen(true);
            }}
            placeholder="جست‌وجوی خودرو، راننده، پیمانکار یا رویداد..."
            className="w-full h-8 pr-8 pl-sm rounded-sm bg-primary-dark border border-primary-action/50 text-on-primary placeholder:text-primary-light/70 font-body text-body-md focus:outline-none focus-visible:ring-2 focus-visible:ring-border-focus focus:border-border-focus"
          />
          {searchOpen && (
            <div className="absolute top-9 right-0 w-[340px] bg-surface text-text-primary border border-border-standard rounded-sm shadow-md z-50 p-xs">
              <div className="px-sm py-xs font-label text-label-sm text-text-secondary bg-surface-secondary border-b border-border-divider">
                کشنده‌ها
              </div>
              {matchedVehicles.length === 0 ? (
                <div className="px-sm py-xs font-body text-label-sm text-text-muted">
                  کشنده‌ای با این مشخصات یافت نشد
                </div>
              ) : (
                matchedVehicles.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => {
                      setSearchOpen(false);
                      onNavigate('vehicle360', { vehicleId: v.id });
                    }}
                    className="w-full flex items-center justify-between px-sm py-xs hover:bg-surface-hover rounded-sm cursor-pointer text-right"
                  >
                    <span dir="ltr" className="font-code text-code-sm text-primary-action font-medium">
                      {v.code}
                    </span>
                    <span className="font-label text-label-sm text-text-secondary">
                      {v.contractorName} • {v.status === 'idling' ? 'کارکرد درجا' : v.status === 'moving' ? 'در حال حرکت' : v.status === 'stopped' ? 'متوقف' : 'آفلاین'}
                    </span>
                  </button>
                ))
              )}

              {matchedContractors.length > 0 && (
                <>
                  <div className="px-sm py-xs font-label text-label-sm text-text-secondary bg-surface-secondary border-y border-border-divider mt-xs">
                    پیمانکاران
                  </div>
                  {matchedContractors.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setSearchOpen(false);
                        onNavigate('live');
                      }}
                      className="w-full flex items-center justify-between px-sm py-xs hover:bg-surface-hover rounded-sm cursor-pointer"
                    >
                      <span className="font-body text-body-md">{c.name}</span>
                      <span className="font-label text-label-sm text-text-secondary">
                        {toPersianDigits(c.totalCount)} کشنده
                      </span>
                    </button>
                  ))}
                </>
              )}

              {matchedAlerts.length > 0 && (
                <>
                  <div className="px-sm py-xs font-label text-label-sm text-text-secondary bg-surface-secondary border-y border-border-divider mt-xs">
                    رویدادها
                  </div>
                  {matchedAlerts.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => {
                        setSearchOpen(false);
                        const linkedVehicle = vehicles.find((v) => v.code === a.vehicleCode);
                        if (linkedVehicle) {
                          onNavigate('live', { vehicleId: linkedVehicle.id });
                        } else {
                          onNavigate('live');
                        }
                      }}
                      className="w-full flex items-center justify-between px-sm py-xs hover:bg-surface-hover rounded-sm cursor-pointer text-right gap-sm"
                    >
                      <span
                        className={`font-body text-body-md truncate ${
                          a.severity === 'critical' ? 'text-critical' : 'text-text-primary'
                        }`}
                      >
                        {a.title} — {a.vehicleCode}
                      </span>
                      <span dir="ltr" className="font-code text-code-xs text-text-secondary shrink-0">
                        {a.time}
                      </span>
                    </button>
                  ))}
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Left side (RTL End): Timestamp, Live Status, Notifications, Messages, Fullscreen, Help, User */}
      <div className="flex items-center gap-sm shrink-0">
        <button
          type="button"
          onClick={() => onNavigate('radpoo', { navId: 'mod:radpoo' })}
          className="hidden sm:flex items-center gap-xs px-sm h-7 rounded-sm bg-primary-dark border border-primary-action/40 hover:border-primary-light/60 whitespace-nowrap cursor-pointer"
          title={connStatus.title}
        >
          <span className={`w-2 h-2 rounded-full ${connStatus.dot}`} aria-hidden="true" />
          <span className="font-label text-label-sm text-on-primary">{connStatus.label}</span>
          <span className="hidden xl:inline text-primary-light/50">|</span>
          <span dir="ltr" className="hidden xl:inline font-code text-code-xs text-primary-light tabular-nums">
            {lastRefreshTime || '—'}
          </span>
        </button>

        {/* Notifications */}
        <div ref={notifRef} className="relative">
          <button
            type="button"
            onClick={() => {
              setNotifOpen((p) => !p);
              setMessagesOpen(false);
              setUserMenuOpen(false);
            }}
            aria-label={`هشدارها و اعلان‌ها (${toPersianDigits(activeAlertsCount)} مورد)`}
            className="relative inline-flex items-center justify-center w-8 h-8 rounded-sm hover:bg-primary-dark transition-colors cursor-pointer"
          >
            <Bell className="w-[17px] h-[17px]" aria-hidden="true" />
            <span className="absolute -top-0.5 -left-0.5 min-w-[16px] h-4 px-1 rounded-full bg-critical text-on-critical font-label text-[10px] flex items-center justify-center tabular-nums">
              {toPersianDigits(alerts.length)}
            </span>
          </button>
          {notifOpen && (
            <div className="absolute left-0 top-10 w-[320px] bg-surface text-text-primary border border-border-standard rounded-sm shadow-md z-50">
              <div className="px-sm py-xs bg-surface-secondary border-b border-border-divider flex items-center justify-between">
                <span className="font-headline text-headline-sm">هشدارها و اعلان‌های فعال</span>
                <button
                  type="button"
                  onClick={() => {
                    setNotifOpen(false);
                    onNavigate('live');
                  }}
                  className="font-label text-label-sm text-primary-action hover:underline cursor-pointer"
                >
                  مرکز کنترل زنده
                </button>
              </div>
              <div className="max-h-[280px] overflow-y-auto divide-y divide-border-divider">
                {alerts.slice(0, 5).map((alert) => (
                  <button
                    key={alert.id}
                    type="button"
                    onClick={() => {
                      setNotifOpen(false);
                      const v = vehicles.find((item) => item.code === alert.vehicleCode);
                      onNavigate(v ? 'vehicle360' : 'live', v ? { vehicleId: v.id } : undefined);
                    }}
                    className="w-full text-right px-sm py-xs hover:bg-surface-hover cursor-pointer block"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-label text-label-md text-text-primary">{alert.title}</span>
                      <span dir="ltr" className="font-code text-code-xs text-text-secondary">
                        {alert.time}
                      </span>
                    </div>
                    <div className="font-label text-label-sm text-text-secondary mt-[2px]">
                      {alert.vehicleCode} • {alert.status}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Messages */}
        <div ref={messagesRef} className="relative">
          <button
            type="button"
            onClick={() => {
              setMessagesOpen((p) => !p);
              setNotifOpen(false);
              setUserMenuOpen(false);
            }}
            aria-label="پیام‌های سیستم"
            className="inline-flex items-center justify-center w-8 h-8 rounded-sm hover:bg-primary-dark transition-colors cursor-pointer"
          >
            <Mail className="w-[17px] h-[17px]" aria-hidden="true" />
          </button>
          {messagesOpen && (
            <div className="absolute left-0 top-10 w-[300px] bg-surface text-text-primary border border-border-standard rounded-sm shadow-md z-50">
              <div className="px-sm py-xs bg-surface-secondary border-b border-border-divider flex items-center justify-between">
                <span className="font-headline text-headline-sm">گزارش وضعیت اتصال RADPOO</span>
                <button
                  type="button"
                  onClick={() => {
                    setMessagesOpen(false);
                    onNavigate('radpoo', { navId: 'mod:radpoo' });
                  }}
                  className="font-label text-label-sm text-primary-action hover:underline cursor-pointer"
                >
                  مرکز RADPOO
                </button>
              </div>
              <div className="divide-y divide-border-divider">
                <div className="p-sm">
                  <div className="font-label text-label-md">منبع داده فعال: {connStatus.label}</div>
                  <div className="font-body text-label-sm text-text-secondary mt-[2px]">
                    {radpooState?.dataSourceLabel || 'در انتظار همگام‌سازی سمت سرور'}
                  </div>
                  <div dir="ltr" className="font-code text-[10px] text-text-muted mt-xs">
                    ناوگان: {totalFleetCount} · مختصات معتبر: {radpooState?.validLocationCount ?? 0}
                  </div>
                </div>
                <div className="p-sm">
                  <div className="font-label text-label-md">تاریخچه مسیر (OBJECT_GET_MESSAGES)</div>
                  <div className="font-body text-label-sm text-text-secondary mt-[2px]">
                    {radpooState?.historyStatus.lastMessage ||
                      'بررسی پنجره ساعتی تاریخچه برای تایید فعال‌سازی KPIها در مرکز RADPOO قابل انجام است.'}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={toggleFullscreen}
          aria-label="نمای تمام‌صفحه"
          className="inline-flex items-center justify-center w-8 h-8 rounded-sm hover:bg-primary-dark transition-colors cursor-pointer"
        >
          {isFullscreen ? (
            <Minimize2 className="w-[17px] h-[17px]" aria-hidden="true" />
          ) : (
            <Maximize2 className="w-[17px] h-[17px]" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          onClick={onOpenAbout}
          aria-label="درباره ما"
          title="درباره ما"
          className="inline-flex items-center gap-1 px-xs h-8 rounded-sm hover:bg-primary-dark transition-colors cursor-pointer font-label text-label-sm text-primary-light hover:text-on-primary"
        >
          <Info className="w-[16px] h-[16px]" aria-hidden="true" />
          <span className="hidden xl:inline">درباره ما</span>
        </button>

        <button
          type="button"
          onClick={onOpenHelp}
          aria-label="راهنما"
          className="inline-flex items-center justify-center w-8 h-8 rounded-sm hover:bg-primary-dark transition-colors cursor-pointer"
        >
          <HelpCircle className="w-[17px] h-[17px]" aria-hidden="true" />
        </button>

        {/* User Profile */}
        <div ref={userRef} className="relative">
          <button
            type="button"
            onClick={() => {
              setUserMenuOpen((p) => !p);
              setNotifOpen(false);
              setMessagesOpen(false);
            }}
            className="flex items-center gap-xs pr-sm border-r border-primary-dark cursor-pointer text-right"
          >
            <div className="w-[28px] h-[28px] rounded-full bg-primary-action text-on-primary-action flex items-center justify-center font-label text-label-sm shrink-0">
              ا‌ج
            </div>
            <div className="hidden lg:block leading-tight whitespace-nowrap">
              <div className="font-label text-label-sm text-on-primary">امیر جوشعار</div>
              <div className="font-label text-[10px] text-primary-light">جدیت کار بندر</div>
            </div>
            <ChevronDown className="w-[14px] h-[14px] text-primary-light shrink-0" aria-hidden="true" />
          </button>
          {userMenuOpen && (
            <div className="absolute left-0 top-10 w-[220px] bg-surface text-text-primary border border-border-standard rounded-sm shadow-md z-50 py-xs">
              <div className="px-sm py-xs border-b border-border-divider">
                <div className="font-label text-label-md">امیر جوشعار</div>
                <div className="font-label text-label-sm text-text-secondary">
                  سرپرست عملیات • جدیت کار بندر
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  onNavigate('live');
                }}
                className="w-full text-right px-sm py-xs hover:bg-surface-hover font-body text-body-md cursor-pointer"
              >
                مرکز کنترل زنده (۳D / ۲D)
              </button>
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  onNavigate('telemetry');
                }}
                className="w-full text-right px-sm py-xs hover:bg-surface-hover font-body text-body-md cursor-pointer"
              >
                داشبورد گیج‌ها و نمودارها
              </button>
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  onNavigate('reports');
                }}
                className="w-full text-right px-sm py-xs hover:bg-surface-hover font-body text-body-md cursor-pointer"
              >
                گزارش تردد و خروجی اکسل
              </button>
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  onNavigate('executive');
                }}
                className="w-full text-right px-sm py-xs hover:bg-surface-hover font-body text-body-md cursor-pointer"
              >
                داشبورد مدیریتی
              </button>
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  onNavigate('radpoo', { navId: 'mod:radpoo' });
                }}
                className="w-full text-right px-sm py-xs hover:bg-surface-hover font-body text-body-md cursor-pointer"
              >
                اتصال و پایش RADPOO
              </button>
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  onOpenAbout();
                }}
                className="w-full text-right px-sm py-xs hover:bg-surface-hover font-body text-body-md cursor-pointer"
              >
                درباره ما و تماس با برنامه‌نویس
              </button>
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  onOpenHelp();
                }}
                className="w-full text-right px-sm py-xs hover:bg-surface-hover font-body text-body-md cursor-pointer"
              >
                راهنمای عملیاتی
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
