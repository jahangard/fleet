import React, { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  BrainCircuit,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Crosshair,
  FileSpreadsheet,
  Fuel,
  Gauge,
  Handshake,
  Info,
  Layers,
  LayoutDashboard,
  PanelRightClose,
  PanelRightOpen,
  Route,
  Server,
  Settings,
  ShieldCheck,
  TrendingUp,
  Truck,
  Wrench,
} from 'lucide-react';
import { ExecutiveSubView, LiveSubView, ScreenId } from '../types/fleet';

interface AppSidebarProps {
  currentScreen: ScreenId;
  executiveSubView: ExecutiveSubView;
  liveSubView: LiveSubView;
  activeNavId: string;
  selectedVehicleCode?: string;
  onNavigate: (
    screen: ScreenId,
    options?: {
      execSub?: ExecutiveSubView;
      liveSub?: LiveSubView;
      vehicleTab?: string;
      navId?: string;
    }
  ) => void;
  onOpenAbout: () => void;
}

export const AppSidebar: React.FC<AppSidebarProps> = ({
  currentScreen,
  activeNavId,
  selectedVehicleCode,
  onNavigate,
  onOpenAbout,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [expandedGroup, setExpandedGroup] = useState<string>('live');

  useEffect(() => {
    if (activeNavId.startsWith('exec:')) setExpandedGroup('dashboard');
    else if (activeNavId.startsWith('live:')) setExpandedGroup('live');
    else if (activeNavId.startsWith('fleet:')) setExpandedGroup('fleet');
    else setExpandedGroup('');
  }, [activeNavId]);

  const handleGroupToggle = (
    groupId: string,
    defaultScreen: ScreenId,
    defaultNavId: string,
    defaultOptions: {
      execSub?: ExecutiveSubView;
      liveSub?: LiveSubView;
      vehicleTab?: string;
    }
  ) => {
    if (collapsed) {
      setExpandedGroup(groupId);
      onNavigate(defaultScreen, { ...defaultOptions, navId: defaultNavId });
      return;
    }

    if (expandedGroup === groupId) {
      setExpandedGroup('');
    } else {
      setExpandedGroup(groupId);
      onNavigate(defaultScreen, { ...defaultOptions, navId: defaultNavId });
    }
  };

  const isDashboardGroupActive = activeNavId.startsWith('exec:');
  const isLiveGroupActive = activeNavId.startsWith('live:');
  const isFleetGroupActive = activeNavId.startsWith('fleet:');

  const renderSectionLabel = (title: string) =>
    !collapsed ? (
      <div className="px-sm pt-md pb-[4px] font-label text-[10px] text-text-muted tracking-wide select-none">
        {title}
      </div>
    ) : (
      <div className="my-xs border-t border-border-divider" />
    );

  const renderNavButton = (
    id: string,
    label: string,
    IconComponent: React.FC<{ className?: string }>,
    onClick: () => void,
    forceActive = false
  ) => {
    const isActive = forceActive || activeNavId === id;
    return (
      <button
        key={id}
        type="button"
        onClick={onClick}
        title={label}
        className={`w-full flex items-center gap-sm px-sm py-[8px] rounded-sm font-label text-label-md cursor-pointer transition-colors ${
          isActive
            ? 'bg-primary-light/85 text-primary font-medium'
            : 'text-text-primary hover:bg-surface-hover'
        }`}
      >
        <IconComponent
          className={`w-[16px] h-[16px] shrink-0 ${
            isActive ? 'text-primary-action' : 'text-text-secondary'
          }`}
        />
        {!collapsed && <span className="truncate">{label}</span>}
      </button>
    );
  };

  return (
    <aside
      className={`${
        collapsed ? 'w-[50px]' : 'w-[228px]'
      } bg-surface border-l border-border-standard flex flex-col shrink-0 transition-all duration-panel-slide`}
    >
      <div className="flex items-center justify-between px-widget py-sm border-b border-border-divider h-[40px]">
        {!collapsed && (
          <span className="font-label text-label-sm text-text-secondary whitespace-nowrap">
            ناوبری سامانه
          </span>
        )}
        <button
          type="button"
          onClick={() => setCollapsed((p) => !p)}
          aria-label={collapsed ? 'بازکردن منو' : 'جمع‌کردن منو'}
          className="inline-flex items-center justify-center w-[26px] h-[26px] rounded-sm hover:bg-surface-hover text-text-secondary cursor-pointer mx-auto"
        >
          {collapsed ? (
            <PanelRightOpen className="w-[16px] h-[16px]" aria-hidden="true" />
          ) : (
            <PanelRightClose className="w-[16px] h-[16px]" aria-hidden="true" />
          )}
        </button>
      </div>

      <nav aria-label="ناوبری اصلی" className="flex-1 overflow-y-auto px-sm pb-md space-y-[3px]">
        {/* بخش ۱: عملیات زنده */}
        {renderSectionLabel('عملیات زنده')}

        <div>
          <button
            type="button"
            onClick={() =>
              handleGroupToggle('live', 'live', 'live:map', { liveSub: 'map' })
            }
            title="مرکز کنترل زنده"
            className={`w-full flex items-center justify-between px-sm py-[8px] rounded-sm font-label text-label-md cursor-pointer transition-colors ${
              isLiveGroupActive
                ? 'bg-primary-light/85 text-primary font-medium'
                : 'text-text-primary hover:bg-surface-hover'
            }`}
          >
            <span className="flex items-center gap-sm min-w-0">
              <Crosshair
                className={`w-[16px] h-[16px] shrink-0 ${
                  isLiveGroupActive ? 'text-primary-action' : 'text-text-secondary'
                }`}
                aria-hidden="true"
              />
              {!collapsed && <span className="truncate">مرکز کنترل زنده</span>}
            </span>
            {!collapsed &&
              (expandedGroup === 'live' ? (
                <ChevronUp className="w-[14px] h-[14px] text-text-muted shrink-0" />
              ) : (
                <ChevronDown className="w-[14px] h-[14px] text-text-muted shrink-0" />
              ))}
          </button>
          {!collapsed && expandedGroup === 'live' && (
            <div className="pr-lg py-xs space-y-[2px]">
              {[
                { id: 'map', label: 'نقشه زنده ناوگان' },
                { id: 'sensors', label: 'مانیتورینگ سنسورها' },
                { id: 'alarms', label: 'مرکز هشدارها' },
                { id: 'wallboard', label: 'نمای اتاق کنترل' },
              ].map((sub) => {
                const navKey = `live:${sub.id}`;
                const isActive = activeNavId === navKey;
                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() =>
                      onNavigate('live', {
                        liveSub: sub.id as LiveSubView,
                        navId: navKey,
                      })
                    }
                    className={`w-full text-right block px-sm py-[5px] rounded-sm font-label text-label-sm cursor-pointer ${
                      isActive
                        ? 'bg-surface-selected text-primary font-medium'
                        : 'text-text-secondary hover:bg-surface-hover font-body'
                    }`}
                  >
                    {sub.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {renderNavButton(
          'mod:zones',
          'مدیریت مناطق اسکله',
          Layers,
          () => onNavigate('live', { liveSub: 'zones', navId: 'mod:zones' })
        )}
        {renderNavButton(
          'mod:history',
          'تاریخچه و مسیر تردد',
          Route,
          () => onNavigate('live', { liveSub: 'history', navId: 'mod:history' })
        )}

        {/* بخش ۲: تحلیل و داشبوردها */}
        {renderSectionLabel('تحلیل و داشبوردها')}

        {renderNavButton(
          'mod:telemetry',
          'داشبورد گیج‌ها و نمودارها',
          Gauge,
          () => onNavigate('telemetry', { navId: 'mod:telemetry' }),
          currentScreen === 'telemetry'
        )}

        <div>
          <button
            type="button"
            onClick={() =>
              handleGroupToggle('dashboard', 'executive', 'exec:overview', {
                execSub: 'overview',
              })
            }
            title="داشبورد مدیریتی"
            className={`w-full flex items-center justify-between px-sm py-[8px] rounded-sm font-label text-label-md cursor-pointer transition-colors ${
              isDashboardGroupActive
                ? 'bg-primary-light/85 text-primary font-medium'
                : 'text-text-primary hover:bg-surface-hover'
            }`}
          >
            <span className="flex items-center gap-sm min-w-0">
              <LayoutDashboard
                className={`w-[16px] h-[16px] shrink-0 ${
                  isDashboardGroupActive ? 'text-primary-action' : 'text-text-secondary'
                }`}
                aria-hidden="true"
              />
              {!collapsed && <span className="truncate">داشبورد مدیریتی</span>}
            </span>
            {!collapsed &&
              (expandedGroup === 'dashboard' ? (
                <ChevronUp className="w-[14px] h-[14px] text-text-muted shrink-0" />
              ) : (
                <ChevronDown className="w-[14px] h-[14px] text-text-muted shrink-0" />
              ))}
          </button>
          {!collapsed && expandedGroup === 'dashboard' && (
            <div className="pr-lg py-xs space-y-[2px]">
              {[
                { id: 'overview', label: 'نمای کلی مدیریت' },
                { id: 'operational', label: 'داشبورد عملیاتی' },
                { id: 'productivity', label: 'داشبورد بهره‌وری' },
                { id: 'contractors', label: 'داشبورد پیمانکاران' },
                { id: 'financial', label: 'داشبورد مالی' },
                { id: 'safety', label: 'داشبورد ایمنی' },
                { id: 'health', label: 'داشبورد سلامت فنی' },
              ].map((sub) => {
                const navKey = `exec:${sub.id}`;
                const isActive = activeNavId === navKey;
                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() =>
                      onNavigate('executive', {
                        execSub: sub.id as ExecutiveSubView,
                        navId: navKey,
                      })
                    }
                    className={`w-full text-right block px-sm py-[5px] rounded-sm font-label text-label-sm cursor-pointer ${
                      isActive
                        ? 'bg-surface-selected text-primary font-medium'
                        : 'text-text-secondary hover:bg-surface-hover font-body'
                    }`}
                  >
                    {sub.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {renderNavButton(
          'mod:reports',
          'گزارش تردد و خروجی اکسل',
          FileSpreadsheet,
          () => onNavigate('reports', { navId: 'mod:reports' }),
          currentScreen === 'reports'
        )}
        {renderNavButton(
          'mod:bi',
          'هوش تجاری',
          TrendingUp,
          () => onNavigate('executive', { execSub: 'financial', navId: 'mod:bi' })
        )}
        {renderNavButton(
          'mod:ai',
          'هوش مصنوعی و پیش‌بینی',
          BrainCircuit,
          () => onNavigate('executive', { execSub: 'health', navId: 'mod:ai' })
        )}

        {/* بخش ۳: ناوگان و نگهداری */}
        {renderSectionLabel('ناوگان و نگهداری')}

        <div>
          <button
            type="button"
            onClick={() =>
              handleGroupToggle('fleet', 'vehicle360', 'fleet:vehicles', {
                vehicleTab: 'overview',
              })
            }
            title="مدیریت ناوگان"
            className={`w-full flex items-center justify-between px-sm py-[8px] rounded-sm font-label text-label-md cursor-pointer transition-colors ${
              isFleetGroupActive
                ? 'bg-primary-light/85 text-primary font-medium'
                : 'text-text-primary hover:bg-surface-hover'
            }`}
          >
            <span className="flex items-center gap-sm min-w-0">
              <Truck
                className={`w-[16px] h-[16px] shrink-0 ${
                  isFleetGroupActive ? 'text-primary-action' : 'text-text-secondary'
                }`}
                aria-hidden="true"
              />
              {!collapsed && <span className="truncate">مدیریت ناوگان</span>}
            </span>
            {!collapsed &&
              (expandedGroup === 'fleet' ? (
                <ChevronUp className="w-[14px] h-[14px] text-text-muted shrink-0" />
              ) : (
                <ChevronDown className="w-[14px] h-[14px] text-text-muted shrink-0" />
              ))}
          </button>
          {!collapsed && expandedGroup === 'fleet' && (
            <div className="pr-lg py-xs space-y-[2px]">
              {[
                {
                  navKey: 'fleet:vehicles',
                  label: selectedVehicleCode
                    ? `پرونده خودرو (${selectedVehicleCode})`
                    : 'پرونده خودرو',
                  onClick: () =>
                    onNavigate('vehicle360', {
                      vehicleTab: 'overview',
                      navId: 'fleet:vehicles',
                    }),
                },
                {
                  navKey: 'fleet:groups',
                  label: 'گروه‌های ناوگان',
                  onClick: () =>
                    onNavigate('executive', {
                      execSub: 'contractors',
                      navId: 'fleet:groups',
                    }),
                },
                {
                  navKey: 'fleet:contractors',
                  label: 'پیمانکاران',
                  onClick: () =>
                    onNavigate('executive', {
                      execSub: 'contractors',
                      navId: 'fleet:contractors',
                    }),
                },
                {
                  navKey: 'fleet:drivers',
                  label: 'رانندگان و تخصیص',
                  onClick: () =>
                    onNavigate('vehicle360', {
                      vehicleTab: 'drivers',
                      navId: 'fleet:drivers',
                    }),
                },
                {
                  navKey: 'fleet:trackers',
                  label: 'ردیاب‌ها و سنسورها',
                  onClick: () =>
                    onNavigate('vehicle360', {
                      vehicleTab: 'sensors',
                      navId: 'fleet:trackers',
                    }),
                },
              ].map((sub) => {
                const isActive = activeNavId === sub.navKey;
                return (
                  <button
                    key={sub.navKey}
                    type="button"
                    onClick={sub.onClick}
                    className={`w-full text-right block px-sm py-[5px] rounded-sm font-label text-label-sm cursor-pointer ${
                      isActive
                        ? 'bg-surface-selected text-primary font-medium'
                        : 'text-text-secondary hover:bg-surface-hover font-body'
                    }`}
                  >
                    {sub.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {renderNavButton(
          'mod:operations',
          'مدیریت عملیات',
          ClipboardList,
          () => onNavigate('executive', { execSub: 'operational', navId: 'mod:operations' })
        )}
        {renderNavButton(
          'mod:fuel',
          'مدیریت سوخت',
          Fuel,
          () => onNavigate('vehicle360', { vehicleTab: 'fuel', navId: 'mod:fuel' })
        )}
        {renderNavButton(
          'mod:maintenance',
          'نگهداری و تعمیرات',
          Wrench,
          () => onNavigate('vehicle360', { vehicleTab: 'maintenance', navId: 'mod:maintenance' })
        )}
        {renderNavButton(
          'mod:safety',
          'ایمنی و کنترل',
          ShieldCheck,
          () => onNavigate('executive', { execSub: 'safety', navId: 'mod:safety' })
        )}
        {renderNavButton(
          'mod:contractors',
          'کنترل پیمانکاران',
          Handshake,
          () => onNavigate('executive', { execSub: 'contractors', navId: 'mod:contractors' })
        )}

        {/* بخش ۴: سامانه */}
        {renderSectionLabel('سامانه')}

        {renderNavButton(
          'mod:radpoo',
          'اتصال و پایش RADPOO',
          Server,
          () => onNavigate('radpoo', { navId: 'mod:radpoo' }),
          currentScreen === 'radpoo'
        )}
        {renderNavButton(
          'mod:settings',
          'تنظیمات و کالیبراسیون',
          Settings,
          () => onNavigate('radpoo', { navId: 'mod:settings' })
        )}
        {renderNavButton(
          'mod:about',
          'درباره ما',
          Info,
          onOpenAbout
        )}
      </nav>

      {!collapsed && (
        <div className="px-widget py-xs border-t border-border-divider bg-surface-secondary flex items-center justify-between text-label-sm text-text-secondary">
          <span className="flex items-center gap-xs truncate">
            <Activity className="w-[13px] h-[13px] text-primary-action shrink-0" aria-hidden="true" />
            <span className="truncate">جدیت کار بندر · شیفت روز</span>
          </span>
          <span dir="ltr" className="font-code text-code-xs tabular-nums shrink-0">
            06-18
          </span>
        </div>
      )}
    </aside>
  );
};
