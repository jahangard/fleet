import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  BookmarkPlus,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Columns3,
  Download,
  Filter,
  Fuel,
  Gauge,
  Handshake,
  Hourglass,
  Map as MapIcon,
  PieChart,
  Printer,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
  Truck,
  Wallet,
  Wrench,
} from 'lucide-react';
import {
  formatPersianNumber,
  TERMINAL_ZONES,
  toPersianDigits,
} from '../data/fleetData';
import {
  DashboardFilters,
  ExecutiveSubView,
  FleetAlert,
  ScreenId,
  Vehicle,
  VehicleStatus,
} from '../types/fleet';
import type { SanitizedRadpooStatePayload } from '../types/radpoo';
import { exportWorkbookToExcel } from '../utils/excelExport';

interface ExecutiveDashboardProps {
  subView: ExecutiveSubView;
  fleetScope: string;
  vehicles: Vehicle[];
  alerts: FleetAlert[];
  onNavigate: (
    screen: ScreenId,
    options?: {
      vehicleId?: string;
      statusFilter?: VehicleStatus | 'all' | 'critical';
      contractorFilter?: string;
      vehicleTab?: string;
      navId?: string;
    }
  ) => void;
  onRefresh: () => void;
  onNotify: (msg: string) => void;
  radpooState?: SanitizedRadpooStatePayload | null;
}

const SUBVIEW_TITLES: Record<ExecutiveSubView, string> = {
  overview: 'نمای کلی مدیریت',
  operational: 'داشبورد عملیاتی',
  productivity: 'داشبورد بهره‌وری',
  contractors: 'داشبورد پیمانکاران',
  financial: 'داشبورد مالی',
  safety: 'داشبورد ایمنی',
  health: 'داشبورد سلامت فنی',
};

const TREND_POINTS = [
  { time: '06:00', actual: 82, util: 64, x: 60, y1: 64, y2: 88 },
  { time: '07:00', actual: 86, util: 69, x: 135, y1: 52, y2: 79 },
  { time: '08:00', actual: 90, util: 73, x: 210, y1: 44, y2: 72 },
  { time: '09:00', actual: 88, util: 71, x: 285, y1: 48, y2: 76 },
  { time: '10:00', actual: 92, util: 75, x: 360, y1: 38, y2: 68 },
  { time: '11:00', actual: 91, util: 74, x: 435, y1: 41, y2: 70 },
  { time: '12:00', actual: 94, util: 77, x: 510, y1: 34, y2: 64 },
  { time: '13:00', actual: 93, util: 75, x: 585, y1: 36, y2: 67 },
  { time: '14:30', actual: 95, util: 78, x: 645, y1: 32, y2: 63 },
];

export const ExecutiveDashboard: React.FC<ExecutiveDashboardProps> = ({
  subView,
  fleetScope,
  vehicles,
  alerts,
  onNavigate,
  onRefresh,
  onNotify,
  radpooState,
}) => {
  const [showFilters, setShowFilters] = useState(false);
  const [showColumnsMenu, setShowColumnsMenu] = useState(false);
  const [filters, setFilters] = useState<DashboardFilters>({
    timeRange: 'today',
    contractorId: 'all',
    fleetGroup: 'all',
    zoneId: 'all',
    shift: 'day',
    comparePrev: true,
  });

  const [visibleColumns, setVisibleColumns] = useState({
    priority: true,
    subject: true,
    unit: true,
    target: true,
    impact: true,
    time: true,
    status: true,
    action: true,
  });

  const scopedVehicles = useMemo(() => {
    return vehicles.filter((v) => {
      if (fleetScope === 'operational' && (v.status === 'offline' || v.status === 'unknown')) {
        return false;
      }
      if (fleetScope === 'trucks' && v.vehicleType !== 'truck') return false;
      if (fleetScope === 'sedans' && v.vehicleType !== 'sedan') return false;
      if (filters.contractorId !== 'all' && v.contractorId !== filters.contractorId) {
        return false;
      }
      if (filters.zoneId !== 'all' && v.currentZoneId !== filters.zoneId) {
        return false;
      }
      return true;
    });
  }, [vehicles, fleetScope, filters.contractorId, filters.zoneId]);

  const dynamicStats = useMemo(() => {
    const total = scopedVehicles.length;
    const moving = scopedVehicles.filter((v) => v.status === 'moving').length;
    const stopped = scopedVehicles.filter((v) => v.status === 'stopped').length;
    const idling = scopedVehicles.filter((v) => v.status === 'idling').length;
    const offline = scopedVehicles.filter((v) => v.status === 'offline').length;
    const unknown = scopedVehicles.filter((v) => v.status === 'unknown').length;
    const located = scopedVehicles.filter((v) => v.lat !== null && v.lng !== null).length;
    const ready = scopedVehicles.filter((v) => v.technicalReadiness === 'آماده‌به‌کار').length;
    const trucks = scopedVehicles.filter((v) => v.vehicleType === 'truck').length;
    const sedans = scopedVehicles.filter((v) => v.vehicleType === 'sedan').length;
    const readyPct = total > 0 ? Math.round((ready / total) * 100) : 0;

    const schedules = radpooState?.maintenanceSchedules ?? [];
    const overduePm = schedules.filter((s) => s.status === 'سررسید گذشته').length;
    const dueSoonPm = schedules.filter((s) => s.status === 'نزدیک سررسید').length;
    const totalPmCost = schedules.reduce((acc, s) => acc + (s.costToman ?? 0), 0);

    return {
      total,
      moving,
      stopped,
      idling,
      offline,
      unknown,
      located,
      ready,
      readyPct,
      trucks,
      sedans,
      overduePm,
      dueSoonPm,
      totalPmCost,
      pmCount: schedules.length,
    };
  }, [scopedVehicles, radpooState]);

  const dynamicGroups = useMemo(() => {
    const map = new Map<
      string,
      { id: string; name: string; totalCount: number; movingCount: number; readyCount: number }
    >();
    for (const v of scopedVehicles) {
      let g = map.get(v.contractorId);
      if (!g) {
        g = {
          id: v.contractorId,
          name: v.contractorName,
          totalCount: 0,
          movingCount: 0,
          readyCount: 0,
        };
        map.set(v.contractorId, g);
      }
      g.totalCount += 1;
      if (v.status === 'moving') g.movingCount += 1;
      if (v.technicalReadiness === 'آماده‌به‌کار') g.readyCount += 1;
    }
    return Array.from(map.values()).map((g) => ({
      ...g,
      compliancePct: g.totalCount > 0 ? Math.round((g.readyCount / g.totalCount) * 100) : 0,
    }));
  }, [scopedVehicles]);

  const filteredAlerts = useMemo(() => {
    return alerts.filter((a) => {
      if (filters.zoneId !== 'all') {
        const z = TERMINAL_ZONES.find((zn) => zn.id === filters.zoneId);
        if (z && a.zoneName !== z.name) return false;
      }
      return true;
    });
  }, [alerts, filters.zoneId]);

  const handleExportCsv = () => {
    const alertHeaders = ['اولویت', 'موضوع', 'واحد مسئول', 'خودرو', 'اثر احتمالی', 'زمان شناسایی', 'وضعیت'];
    const alertRows = filteredAlerts.map((a) => [
      a.severityLabel,
      a.title,
      a.unit,
      a.vehicleCode,
      a.impact,
      a.time,
      a.status,
    ]);
    const fleetHeaders = ['گروه ناوگان', 'تعداد کل', 'در حال حرکت', 'نرخ آمادگی (٪)'];
    const fleetRows = dynamicGroups.map((g) => [
      g.name,
      g.totalCount,
      g.movingCount,
      g.compliancePct,
    ]);
    exportWorkbookToExcel('nexora-executive-report.xlsx', [
      { sheetName: 'هشدارها و رویدادها', headers: alertHeaders, rows: alertRows },
      { sheetName: 'خلاصه گروه‌های ناوگان', headers: fleetHeaders, rows: fleetRows },
    ]);
    onNotify('فایل اکسل (.xlsx) گزارش مدیریتی دانلود شد.');
  };

  const handleSaveView = () => {
    localStorage.setItem('nexora_saved_filters', JSON.stringify(filters));
    onNotify('نمای فعلی و فیلترهای انتخاب‌شده ذخیره شد.');
  };

  const openLinkedVehicle = (codeOrName: string) => {
    const found = vehicles.find((v) => v.code === codeOrName);
    if (found) {
      onNavigate('vehicle360', { vehicleId: found.id });
    } else {
      onNavigate('live');
    }
  };

  const showRow1 = subView === 'overview' || subView === 'productivity' || subView === 'operational';
  const showRow2 = subView === 'overview' || subView === 'productivity' || subView === 'contractors';
  const showRow3 = subView === 'overview' || subView === 'operational' || subView === 'safety';
  const showRow4 = subView === 'financial' || subView === 'health';

  return (
    <main className="flex-1 min-w-0 p-lg space-y-md">
      {/* Breadcrumb & Page Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-sm pb-sm border-b border-border-standard">
        <div>
          <nav
            aria-label="مسیر صفحه"
            className="flex items-center gap-xs font-label text-label-sm text-text-secondary mb-[2px]"
          >
            <span>داشبورد مدیریتی</span>
            <span>/</span>
            <span className="text-text-primary">{SUBVIEW_TITLES[subView]}</span>
          </nav>
          <h1 className="font-headline text-headline-lg text-text-primary text-balance">
            {subView === 'overview'
              ? 'داشبورد جامع مدیریت ناوگان — مجتمع بندری شهید رجایی'
              : `${SUBVIEW_TITLES[subView]} — مجتمع بندری شهید رجایی`}
          </h1>
        </div>

        {/* Standard Page Toolbar */}
        <div className="flex flex-wrap items-center gap-toolbar no-print relative">
          <button
            type="button"
            onClick={() => onNavigate('telemetry', { navId: 'mod:telemetry' })}
            className="inline-flex items-center gap-toolbar h-[30px] px-widget rounded-sm bg-surface text-text-primary border border-border-input hover:bg-surface-hover cursor-pointer"
          >
            <Gauge className="w-[15px] h-[15px] text-primary-action" aria-hidden="true" />
            <span className="font-label text-label-md whitespace-nowrap">گیج‌ها و نمودارها</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onRefresh();
              onNotify('اطلاعات داشبورد با آخرین داده‌های تله‌متری به‌روزرسانی شد.');
            }}
            className="inline-flex items-center gap-toolbar h-[30px] px-widget rounded-sm bg-surface text-text-primary border border-border-input hover:bg-surface-hover cursor-pointer"
          >
            <RefreshCw className="w-[15px] h-[15px] text-primary-action" aria-hidden="true" />
            <span className="font-label text-label-md whitespace-nowrap">تازه‌سازی</span>
          </button>

          <button
            type="button"
            onClick={() => setShowFilters((p) => !p)}
            className={`inline-flex items-center gap-toolbar h-[30px] px-widget rounded-sm border cursor-pointer ${
              showFilters
                ? 'bg-primary-light text-primary border-primary-action/40'
                : 'bg-surface text-text-primary border-border-input hover:bg-surface-hover'
            }`}
          >
            <Filter className="w-[15px] h-[15px] text-primary-action" aria-hidden="true" />
            <span className="font-label text-label-md whitespace-nowrap">فیلتر</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-toolbar h-[30px] px-widget rounded-sm bg-surface text-text-primary border border-border-input hover:bg-surface-hover cursor-pointer"
          >
            <Download className="w-[15px] h-[15px] text-primary-action" aria-hidden="true" />
            <span className="font-label text-label-md whitespace-nowrap">خروجی اکسل</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-toolbar h-[30px] px-widget rounded-sm bg-surface text-text-primary border border-border-input hover:bg-surface-hover cursor-pointer"
          >
            <Printer className="w-[15px] h-[15px] text-text-secondary" aria-hidden="true" />
            <span className="font-label text-label-md whitespace-nowrap">چاپ</span>
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setShowColumnsMenu((p) => !p)}
              className="inline-flex items-center gap-toolbar h-[30px] px-widget rounded-sm bg-surface text-text-primary border border-border-input hover:bg-surface-hover cursor-pointer"
            >
              <Columns3 className="w-[15px] h-[15px] text-text-secondary" aria-hidden="true" />
              <span className="font-label text-label-md whitespace-nowrap">تنظیم ستون‌ها</span>
            </button>
            {showColumnsMenu && (
              <div className="absolute left-0 top-9 w-[200px] bg-surface border border-border-standard rounded-sm shadow-md z-30 p-sm space-y-xs">
                <div className="font-label text-label-sm text-text-secondary border-b border-border-divider pb-xs">
                  ستون‌های جدول توجه مدیریت
                </div>
                {[
                  { key: 'priority', label: 'اولویت' },
                  { key: 'subject', label: 'موضوع' },
                  { key: 'unit', label: 'واحد مسئول' },
                  { key: 'target', label: 'خودرو یا پیمانکار' },
                  { key: 'impact', label: 'اثر احتمالی' },
                  { key: 'time', label: 'زمان شناسایی' },
                  { key: 'status', label: 'وضعیت' },
                ].map((col) => (
                  <label
                    key={col.key}
                    className="flex items-center gap-xs font-body text-body-md cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={visibleColumns[col.key as keyof typeof visibleColumns]}
                      onChange={(e) =>
                        setVisibleColumns((prev) => ({
                          ...prev,
                          [col.key]: e.target.checked,
                        }))
                      }
                      className="rounded-sm border-border-input text-primary-action"
                    />
                    <span>{col.label}</span>
                  </label>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleSaveView}
            className="inline-flex items-center gap-toolbar h-[30px] px-widget rounded-sm bg-primary-action text-on-primary-action hover:bg-primary-hover cursor-pointer"
          >
            <BookmarkPlus className="w-[15px] h-[15px]" aria-hidden="true" />
            <span className="font-label text-label-md whitespace-nowrap">ذخیره نمای فعلی</span>
          </button>
        </div>
      </div>

      {/* TOP FILTERS BAR */}
      {showFilters && (
        <section
          aria-label="فیلترهای داشبورد"
          className="bg-surface border border-border-standard rounded-sm p-sm flex flex-wrap items-end gap-widget no-print"
        >
          <div className="min-w-[140px]">
            <label className="block font-label text-label-sm text-text-secondary mb-xs">
              بازه زمانی
            </label>
            <select
              value={filters.timeRange}
              onChange={(e) =>
                setFilters((f) => ({
                  ...f,
                  timeRange: e.target.value as DashboardFilters['timeRange'],
                }))
              }
              className="w-full h-[26px] px-sm py-0 rounded-sm border border-border-input bg-surface text-text-primary font-body text-body-md focus:border-border-focus focus:outline-none"
            >
              <option value="today">امروز (۱۴۰۵/۰۹/۱۷)</option>
              <option value="7d">۷ روز گذشته</option>
              <option value="month">ماه جاری (آذر ۱۴۰۵)</option>
            </select>
          </div>

          <div className="min-w-[150px]">
            <label className="block font-label text-label-sm text-text-secondary mb-xs">
              گروه ناوگان
            </label>
            <select
              value={filters.contractorId}
              onChange={(e) =>
                setFilters((f) => ({ ...f, contractorId: e.target.value }))
              }
              className="w-full h-[26px] px-sm py-0 rounded-sm border border-border-input bg-surface text-text-primary font-body text-body-md focus:border-border-focus focus:outline-none"
            >
              <option value="all">همه گروه‌ها ({toPersianDigits(vehicles.length)})</option>
              {dynamicGroups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} ({toPersianDigits(g.totalCount)})
                </option>
              ))}
            </select>
          </div>

          <div className="min-w-[130px]">
            <label className="block font-label text-label-sm text-text-secondary mb-xs">
              گروه ناوگان
            </label>
            <select
              value={filters.fleetGroup}
              onChange={(e) =>
                setFilters((f) => ({
                  ...f,
                  fleetGroup: e.target.value as DashboardFilters['fleetGroup'],
                }))
              }
              className="w-full h-[26px] px-sm py-0 rounded-sm border border-border-input bg-surface text-text-primary font-body text-body-md focus:border-border-focus focus:outline-none"
            >
              <option value="all">همه گروه‌ها</option>
              <option value="terminal">کشنده‌های ترمینال</option>
              <option value="depot">کامیون‌های دپو</option>
            </select>
          </div>

          <div className="min-w-[140px]">
            <label className="block font-label text-label-sm text-text-secondary mb-xs">
              منطقه
            </label>
            <select
              value={filters.zoneId}
              onChange={(e) => setFilters((f) => ({ ...f, zoneId: e.target.value }))}
              className="w-full h-[26px] px-sm py-0 rounded-sm border border-border-input bg-surface text-text-primary font-body text-body-md focus:border-border-focus focus:outline-none"
            >
              <option value="all">همه مناطق</option>
              <option value="loading-a">محوطه بارگیری A</option>
              <option value="loading-b">محوطه بارگیری B</option>
              <option value="unloading-c">محوطه تخلیه C</option>
              <option value="depot">دپوی کانتینر</option>
            </select>
          </div>

          <div className="min-w-[130px]">
            <label className="block font-label text-label-sm text-text-secondary mb-xs">
              شیفت کاری
            </label>
            <select
              value={filters.shift}
              onChange={(e) =>
                setFilters((f) => ({
                  ...f,
                  shift: e.target.value as DashboardFilters['shift'],
                }))
              }
              className="w-full h-[26px] px-sm py-0 rounded-sm border border-border-input bg-surface text-text-primary font-body text-body-md focus:border-border-focus focus:outline-none"
            >
              <option value="day">شیفت روز (۰۶ تا ۱۸)</option>
              <option value="night">شیفت شب</option>
              <option value="all">تمام ۲۴ ساعت</option>
            </select>
          </div>

          <div className="flex items-center gap-xs h-[26px] mr-auto">
            <input
              id="compare-prev"
              type="checkbox"
              checked={filters.comparePrev}
              onChange={(e) =>
                setFilters((f) => ({ ...f, comparePrev: e.target.checked }))
              }
              className="rounded-sm border-border-input text-primary-action"
            />
            <label
              htmlFor="compare-prev"
              className="font-label text-label-md text-text-primary cursor-pointer"
            >
              مقایسه با دوره قبل
            </label>
          </div>
        </section>
      )}

      {/* FOCUSED 4-CARD EXECUTIVE KPI SUMMARY STRIP */}
      <section aria-label="شاخص‌های کلیدی عملکرد" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-md">
        {(subView === 'overview' || subView === 'operational') && (
          <>
            <button
              type="button"
              onClick={() => onNavigate('live', { statusFilter: 'all' })}
              className="text-right block bg-surface border border-border-standard rounded-sm p-md hover:border-border-focus hover:bg-surface-hover transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between mb-xs">
                <span className="font-label text-label-md text-text-secondary">کل ناوگان مجاز RADPOO</span>
                <Truck className="w-[16px] h-[16px] text-primary-action" aria-hidden="true" />
              </div>
              <div className="flex items-baseline gap-xs">
                <span className="font-kpi text-kpi-value text-text-primary tabular-nums">
                  {formatPersianNumber(dynamicStats.total)}
                </span>
                <span className="font-label text-label-sm text-text-secondary">دستگاه</span>
              </div>
              <div className="mt-xs font-label text-label-sm text-text-secondary">
                {toPersianDigits(dynamicStats.trucks)} کشنده • {toPersianDigits(dynamicStats.sedans)} سواری
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('live', { statusFilter: 'moving' })}
              className="text-right block bg-surface border border-border-standard rounded-sm p-md hover:border-border-focus hover:bg-surface-hover transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between mb-xs">
                <span className="font-label text-label-md text-text-secondary">
                  دارای مختصات GPS معتبر
                </span>
                <ClipboardCheck className="w-[16px] h-[16px] text-primary-action" aria-hidden="true" />
              </div>
              <div className="flex items-baseline gap-xs">
                <span className="font-kpi text-kpi-value text-text-primary tabular-nums">
                  {formatPersianNumber(dynamicStats.located)}
                </span>
                <span className="font-label text-label-sm text-text-secondary">
                  دستگاه ({toPersianDigits(dynamicStats.moving)} در حرکت)
                </span>
              </div>
              <div className="mt-xs font-label text-label-sm text-text-secondary">
                منبع: {radpooState?.dataSourceLabel ?? 'RADPOO'}
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('radpoo', { navId: 'mod:radpoo' })}
              className="text-right block bg-surface border border-border-standard rounded-sm p-md hover:border-border-focus hover:bg-surface-hover transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between mb-xs">
                <span className="font-label text-label-md text-text-secondary">آمادگی فنی</span>
                <ShieldCheck className="w-[16px] h-[16px] text-success" aria-hidden="true" />
              </div>
              <div className="flex items-baseline gap-xs">
                <span className="font-kpi text-kpi-value text-text-primary tabular-nums">
                  {toPersianDigits(dynamicStats.readyPct)}٪
                </span>
                <span className="font-label text-label-sm text-text-secondary">
                  {formatPersianNumber(dynamicStats.ready)} آماده‌به‌کار
                </span>
              </div>
              <div className="mt-xs font-label text-label-sm text-text-secondary">
                برنامه‌های PM ثبت‌شده: {toPersianDigits(dynamicStats.pmCount)}
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('live', { statusFilter: 'critical' })}
              className="text-right block bg-surface border border-border-standard rounded-sm p-md hover:border-border-focus hover:bg-surface-hover transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between mb-xs">
                <span className="font-label text-label-md text-text-secondary">هشدارهای واقعی فعال</span>
                <AlertCircle className="w-[16px] h-[16px] text-critical" aria-hidden="true" />
              </div>
              <div className="flex items-baseline gap-xs">
                <span className="font-kpi text-kpi-value text-critical tabular-nums">
                  {toPersianDigits(filteredAlerts.length)}
                </span>
                <span className="font-label text-label-sm text-text-secondary">مورد فعال</span>
              </div>
              <div className="mt-xs font-label text-label-sm text-primary-action">
                مشاهده در نقشه زنده ←
              </div>
            </button>
          </>
        )}

        {(subView === 'productivity' || subView === 'contractors') && (
          <>
            <div className="bg-surface border border-border-standard rounded-sm p-md">
              <div className="flex items-center justify-between mb-xs">
                <span className="font-label text-label-md text-text-secondary">داده‌های تاریخی (KPI)</span>
                <Clock className="w-[16px] h-[16px] text-primary-action" aria-hidden="true" />
              </div>
              <div className="font-kpi text-kpi-value text-text-primary">
                {radpooState?.historyStatus.kpisEnabled ? 'فعال' : 'غیرفعال'}
              </div>
              <div className="mt-xs font-label text-label-sm text-text-secondary">
                {radpooState?.historyStatus.lastMessage ?? 'نیازمند آزمایش OBJECT_GET_MESSAGES'}
              </div>
            </div>
            <div className="bg-surface border border-border-standard rounded-sm p-md">
              <div className="flex items-center justify-between mb-xs">
                <span className="font-label text-label-md text-text-secondary">دستگاه‌های در حرکت</span>
                <CheckCircle2 className="w-[16px] h-[16px] text-success" aria-hidden="true" />
              </div>
              <div className="font-kpi text-kpi-value text-text-primary tabular-nums">
                {formatPersianNumber(dynamicStats.moving)}
              </div>
              <div className="mt-xs font-label text-label-sm text-text-secondary">
                از {formatPersianNumber(dynamicStats.total)} خودرو
              </div>
            </div>
            <div className="bg-surface border border-border-standard rounded-sm p-md">
              <div className="flex items-center justify-between mb-xs">
                <span className="font-label text-label-md text-text-secondary">متوقف / درجا</span>
                <Hourglass className="w-[16px] h-[16px] text-idling" aria-hidden="true" />
              </div>
              <div className="font-kpi text-kpi-value text-text-primary tabular-nums">
                {formatPersianNumber(dynamicStats.stopped + dynamicStats.idling)} دستگاه
              </div>
              <div className="mt-xs font-label text-label-sm text-on-idling-container">
                {toPersianDigits(dynamicStats.idling)} سوئیچ باز بدون حرکت
              </div>
            </div>
            <div className="bg-surface border border-border-standard rounded-sm p-md">
              <div className="flex items-center justify-between mb-xs">
                <span className="font-label text-label-md text-text-secondary">دسته‌بندی ناوگان</span>
                <Handshake className="w-[16px] h-[16px] text-primary-action" aria-hidden="true" />
              </div>
              <div className="font-kpi text-kpi-value text-text-primary tabular-nums">
                {toPersianDigits(dynamicGroups.length)} گروه
              </div>
              <div className="mt-xs font-label text-label-sm text-text-secondary">
                محاسبه‌شده از فهرست زنده
              </div>
            </div>
          </>
        )}

        {(subView === 'financial' || subView === 'safety' || subView === 'health') && (
          <>
            <div className="bg-surface border border-border-standard rounded-sm p-md">
              <div className="flex items-center justify-between mb-xs">
                <span className="font-label text-label-md text-text-secondary">هزینه نگهداری ثبت‌شده</span>
                <Wallet className="w-[16px] h-[16px] text-primary-action" aria-hidden="true" />
              </div>
              <div className="font-kpi text-kpi-value text-text-primary tabular-nums">
                {dynamicStats.totalPmCost > 0
                  ? `${formatPersianNumber(dynamicStats.totalPmCost)} تومان`
                  : '۰ تومان'}
              </div>
              <div className="mt-xs font-label text-label-sm text-text-secondary">
                فقط هزینه‌های واقعی ثبت‌شده در PM
              </div>
            </div>
            <div className="bg-surface border border-border-standard rounded-sm p-md">
              <div className="flex items-center justify-between mb-xs">
                <span className="font-label text-label-md text-text-secondary">مصرف سوخت (CANbus/FMS)</span>
                <Fuel className="w-[16px] h-[16px] text-text-muted" aria-hidden="true" />
              </div>
              <div className="font-kpi text-kpi-value text-text-muted">غیرفعال</div>
              <div className="mt-xs font-label text-label-sm text-text-secondary">
                عدم ارائه سنسور سوخت از RADPOO
              </div>
            </div>
            <div className="bg-surface border border-border-standard rounded-sm p-md">
              <div className="flex items-center justify-between mb-xs">
                <span className="font-label text-label-md text-text-secondary">سرویس‌های معوق PM</span>
                <Wrench className="w-[16px] h-[16px] text-warning" aria-hidden="true" />
              </div>
              <div className="font-kpi text-kpi-value text-text-primary tabular-nums">
                {toPersianDigits(dynamicStats.overduePm)} مورد
              </div>
              <div className="mt-xs font-label text-label-sm text-on-warning-container">
                {toPersianDigits(dynamicStats.dueSoonPm)} مورد نزدیک سررسید
              </div>
            </div>
            <div className="bg-surface border border-border-standard rounded-sm p-md">
              <div className="flex items-center justify-between mb-xs">
                <span className="font-label text-label-md text-text-secondary">هشدارهای ایمنی و سلامت</span>
                <AlertCircle className="w-[16px] h-[16px] text-critical" aria-hidden="true" />
              </div>
              <div className="font-kpi text-kpi-value text-critical tabular-nums">
                {toPersianDigits(filteredAlerts.length)} مورد
              </div>
              <div className="mt-xs font-label text-label-sm text-text-secondary">
                برگرفته از قوانین تاییدشده RADPOO
              </div>
            </div>
          </>
        )}
      </section>

      {/* ROW 1: History / Telemetry Status (8/12) + Real Fleet Movement Status Donut (4/12) */}
      {showRow1 && (
      <div className="grid grid-cols-12 gap-md">
        <article className="col-span-12 lg:col-span-8 bg-surface border border-border-standard rounded-sm overflow-hidden">
          <header className="flex items-center justify-between px-widget py-sm bg-surface-secondary border-b border-border-divider">
            <div className="flex items-center gap-toolbar">
              <TrendingUp className="w-[16px] h-[16px] text-primary-action" aria-hidden="true" />
              <h2 className="font-headline text-headline-sm text-text-primary">
                پایش و وضعیت همگام‌سازی ناوگان RADPOO
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('radpoo', { navId: 'mod:radpoo' })}
              className="font-label text-label-sm text-primary-action hover:underline cursor-pointer"
            >
              مدیریت اتصال RADPOO ←
            </button>
          </header>
          <div className="p-widget space-y-sm">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-sm">
              <div className="p-sm border border-border-divider rounded-sm bg-surface-secondary">
                <div className="font-label text-label-sm text-text-secondary">وضعیت اتصال سرور</div>
                <div className="font-headline text-headline-sm text-primary mt-xs">
                  {radpooState?.dataSourceLabel ?? 'پیکربندی‌نشده'}
                </div>
              </div>
              <div className="p-sm border border-border-divider rounded-sm bg-surface-secondary">
                <div className="font-label text-label-sm text-text-secondary">پارامترهای کشف‌شده</div>
                <div className="font-headline text-headline-sm text-text-primary mt-xs tabular-nums">
                  {toPersianDigits(radpooState?.parameters.length ?? 28)} پارامتر
                </div>
              </div>
              <div className="p-sm border border-border-divider rounded-sm bg-surface-secondary">
                <div className="font-label text-label-sm text-text-secondary">پایش تاریخچه پیام‌ها</div>
                <div className="font-headline text-headline-sm text-text-primary mt-xs">
                  {radpooState?.historyStatus.kpisEnabled ? 'دارای رکورد' : 'غیرفعال / بدون رکورد'}
                </div>
              </div>
            </div>
            <div className="p-sm border border-border-divider rounded-sm bg-surface-app font-body text-body-md text-text-secondary">
              {!radpooState?.historyStatus.kpisEnabled
                ? 'نمودار روند ساعتی تاریخی تا زمان دریافت و تایید داده‌های OBJECT_GET_MESSAGES از RADPOO غیرفعال نگه داشته شده است تا از نمایش آمار ساختگی جلوگیری شود.'
                : 'تاریخچه پیام‌های ردیاب تایید شده است و گزارش‌های تحلیلی بر اساس داده‌های ثبت‌شده در دسترس قرار دارند.'}
            </div>
          </div>
        </article>

        {/* 4/12: Fleet Movement Status Donut Chart */}
        <article className="col-span-12 lg:col-span-4 bg-surface border border-border-standard rounded-sm overflow-hidden">
          <header className="flex items-center justify-between px-widget py-sm bg-surface-secondary border-b border-border-divider">
            <div className="flex items-center gap-toolbar">
              <PieChart className="w-[16px] h-[16px] text-primary-action" aria-hidden="true" />
              <h2 className="font-headline text-headline-sm text-text-primary">
                وضعیت حرکتی ناوگان ({formatPersianNumber(dynamicStats.total)})
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('live')}
              className="font-label text-label-sm text-primary-action hover:underline cursor-pointer"
            >
              نقشه زنده ←
            </button>
          </header>
          <div className="p-widget flex items-center gap-md">
            {(() => {
              const circ = 263.89;
              const tot = Math.max(1, dynamicStats.total);
              const segs = [
                { val: dynamicStats.moving, color: '#2E7D32' },
                { val: dynamicStats.stopped, color: '#B7791F' },
                { val: dynamicStats.idling, color: '#7955A8' },
                { val: dynamicStats.offline, color: '#7D8791' },
                { val: dynamicStats.unknown, color: '#9CA3AF' },
              ];
              let offset = 0;
              return (
                <svg width="136" height="136" viewBox="0 0 120 120" className="shrink-0" role="img" aria-label="نمودار وضعیت حرکتی ناوگان">
                  <circle cx="60" cy="60" r="42" fill="none" stroke="#EDF0F3" strokeWidth="16" />
                  {dynamicStats.total > 0 &&
                    segs.map((s, i) => {
                      const len = (s.val / tot) * circ;
                      const currentOffset = -offset;
                      offset += len;
                      if (len <= 0) return null;
                      return (
                        <circle
                          key={i}
                          cx="60"
                          cy="60"
                          r="42"
                          fill="none"
                          stroke={s.color}
                          strokeWidth="16"
                          strokeDasharray={`${len.toFixed(2)} ${circ}`}
                          strokeDashoffset={currentOffset.toFixed(2)}
                          transform="rotate(-90 60 60)"
                        />
                      );
                    })}
                  <text x="60" y="57" textAnchor="middle" fill="#263442" fontFamily="Vazirmatn" fontSize="18" fontWeight="700">
                    {formatPersianNumber(dynamicStats.total)}
                  </text>
                  <text x="60" y="72" textAnchor="middle" fill="#556270" fontFamily="Vazirmatn" fontSize="9">
                    کل ناوگان
                  </text>
                </svg>
              );
            })()}
            <div className="flex-1 space-y-xs font-body text-body-md">
              {[
                { status: 'moving' as VehicleStatus, label: 'در حال حرکت', count: dynamicStats.moving, color: 'bg-success' },
                { status: 'stopped' as VehicleStatus, label: 'متوقف', count: dynamicStats.stopped, color: 'bg-warning' },
                { status: 'idling' as VehicleStatus, label: 'سوئیچ باز', count: dynamicStats.idling, color: 'bg-idling' },
                { status: 'offline' as VehicleStatus, label: 'آفلاین / قطع ارتباط', count: dynamicStats.offline, color: 'bg-offline' },
                { status: 'unknown' as VehicleStatus, label: 'بدون داده معتبر', count: dynamicStats.unknown, color: 'bg-unknown' },
              ].map((item) => (
                <button
                  key={item.status}
                  type="button"
                  onClick={() => onNavigate('live', { statusFilter: item.status })}
                  className="w-full flex items-center justify-between hover:bg-surface-hover px-xs py-[2px] rounded-sm cursor-pointer"
                >
                  <span className="flex items-center gap-xs">
                    <span className={`w-2.5 h-2.5 rounded-sm ${item.color}`} />
                    {item.label}
                  </span>
                  <span className="font-label text-label-md tabular-nums">
                    {toPersianDigits(item.count)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </article>
      </div>
      )}

      {/* ROW 2: Dynamic Group Summary (6/12) + Electrical Health Matrix (6/12) */}
      {showRow2 && (
      <div className="grid grid-cols-12 gap-md">
        <article className="col-span-12 lg:col-span-6 bg-surface border border-border-standard rounded-sm overflow-hidden">
          <header className="flex items-center justify-between px-widget py-sm bg-surface-secondary border-b border-border-divider">
            <div className="flex items-center gap-toolbar">
              <Handshake className="w-[16px] h-[16px] text-primary-action" aria-hidden="true" />
              <h2 className="font-headline text-headline-sm text-text-primary">
                وضعیت گروه‌های ناوگان و آمادگی
              </h2>
            </div>
            <span className="font-label text-label-sm text-text-secondary">
              محاسبه‌شده از فهرست واقعی
            </span>
          </header>
          <div className="p-widget space-y-sm">
            {dynamicGroups.length === 0 ? (
              <div className="p-sm text-center text-label-sm text-text-muted">
                گروهی از ناوگان همگام‌سازی نشده است.
              </div>
            ) : (
              dynamicGroups.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onNavigate('live', { contractorFilter: c.id })}
                  className="w-full text-right space-y-[3px] hover:bg-surface-hover p-[2px] rounded-sm cursor-pointer block"
                >
                  <div className="flex justify-between font-body text-body-md">
                    <span>
                      {c.name} ({toPersianDigits(c.totalCount)} دستگاه)
                    </span>
                    <span className="font-label tabular-nums">
                      آمادگی {toPersianDigits(c.compliancePct)}٪ • {toPersianDigits(c.movingCount)} در حرکت
                    </span>
                  </div>
                  <div className="h-2 bg-surface-table-header rounded-sm overflow-hidden">
                    <div
                      className="h-full bg-primary-action"
                      style={{ width: `${c.compliancePct}%` }}
                    />
                  </div>
                </button>
              ))
            )}
          </div>
        </article>

        <article className="col-span-12 lg:col-span-6 bg-surface border border-border-standard rounded-sm overflow-hidden">
          <header className="flex items-center justify-between px-widget py-sm bg-surface-secondary border-b border-border-divider">
            <div className="flex items-center gap-toolbar">
              <BarChart3 className="w-[16px] h-[16px] text-primary-action" aria-hidden="true" />
              <h2 className="font-headline text-headline-sm text-text-primary">
                پراکندگی در محدوده‌های اسکله شهید رجایی
              </h2>
            </div>
            <span className="font-label text-label-sm text-text-secondary tabular-nums">
              {toPersianDigits(dynamicStats.located)} دستگاه دارای GPS
            </span>
          </header>
          <div className="p-widget space-y-xs">
            {TERMINAL_ZONES.map((z) => {
              const zoneCount = scopedVehicles.filter((v) => v.currentZoneId === z.id).length;
              return (
                <div key={z.id} className="flex items-center justify-between text-body-md py-[2px] border-b border-border-divider/60 last:border-0">
                  <span>{z.name}</span>
                  <span className="font-code text-code-sm tabular-nums text-primary-action">
                    {toPersianDigits(zoneCount)} خودرو
                  </span>
                </div>
              );
            })}
          </div>
        </article>
      </div>
      )}

      {/* ROW 3: Real Zone Occupancy + Active Alerts */}
      {showRow3 && (
      <div className="grid grid-cols-12 gap-md">
        <article className="col-span-12 lg:col-span-7 bg-surface border border-border-standard rounded-sm overflow-hidden">
          <header className="flex items-center justify-between px-widget py-sm bg-surface-secondary border-b border-border-divider">
            <div className="flex items-center gap-toolbar">
              <MapIcon className="w-[16px] h-[16px] text-primary-action" aria-hidden="true" />
              <h2 className="font-headline text-headline-sm text-text-primary">
                وضعیت محدوده‌های اسکله شهید رجایی
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('live')}
              className="font-label text-label-sm text-primary-action hover:underline cursor-pointer"
            >
              بازکردن مرکز کنترل زنده ←
            </button>
          </header>
          <div className="p-widget grid grid-cols-2 sm:grid-cols-4 gap-sm">
            {TERMINAL_ZONES.map((z) => {
              const count = scopedVehicles.filter((v) => v.currentZoneId === z.id).length;
              return (
                <button
                  key={z.id}
                  type="button"
                  onClick={() => onNavigate('live')}
                  className="p-sm border border-border-divider rounded-sm bg-surface-secondary hover:bg-surface-hover text-right cursor-pointer"
                >
                  <div className="font-label text-label-sm text-text-primary truncate">{z.name}</div>
                  <div className="font-headline text-headline-md text-primary-action mt-xs tabular-nums">
                    {toPersianDigits(count)} خودرو
                  </div>
                </button>
              );
            })}
          </div>
        </article>

        <article className="col-span-12 lg:col-span-5 bg-surface border border-border-standard rounded-sm overflow-hidden">
          <header className="flex items-center justify-between px-widget py-sm bg-surface-secondary border-b border-border-divider">
            <div className="flex items-center gap-toolbar">
              <AlertTriangle className="w-[16px] h-[16px] text-critical" aria-hidden="true" />
              <h2 className="font-headline text-headline-sm text-text-primary">
                رویدادها و هشدارهای فنی فعال
              </h2>
            </div>
            <span className="font-label text-label-sm text-critical font-semibold tabular-nums">
              {toPersianDigits(filteredAlerts.length)} مورد فعال
            </span>
          </header>
          <div className="divide-y divide-border-divider">
            {filteredAlerts.length === 0 ? (
              <div className="p-md text-center text-label-sm text-text-secondary">
                هشدار ایمنی، امنیتی یا سلامت برقی فعالی در داده‌های کنونی ثبت نشده است.
              </div>
            ) : (
              filteredAlerts.slice(0, 4).map((al) => (
                <div key={al.id} className="p-sm flex items-center justify-between hover:bg-surface-hover gap-sm">
                  <div className="min-w-0">
                    <div className="font-label text-label-md text-text-primary truncate">
                      {al.title} (<span dir="ltr" className="font-code text-primary-action">{al.vehicleCode}</span>)
                    </div>
                    <div className="font-label text-label-sm text-text-secondary truncate">
                      {al.description}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openLinkedVehicle(al.vehicleCode)}
                    className="px-sm py-xs rounded-sm border border-border-input font-label text-label-sm text-primary-action hover:bg-primary-light cursor-pointer shrink-0"
                  >
                    بررسی
                  </button>
                </div>
              ))
            )}
          </div>
        </article>
      </div>
      )}

      {/* ROW 4: Financial / Health / Maintenance Transparency */}
      {showRow4 && (
      <div className="grid grid-cols-1 md:grid-cols-3 gap-md">
        <article className="bg-surface border border-border-standard rounded-sm overflow-hidden">
          <header className="px-widget py-sm bg-surface-secondary border-b border-border-divider flex items-center justify-between">
            <h2 className="font-headline text-headline-sm text-text-primary">
              هزینه‌های واقعی نگهداری (PM)
            </h2>
            <span className="font-label text-label-sm text-text-secondary">
              {formatPersianNumber(dynamicStats.totalPmCost)} تومان
            </span>
          </header>
          <div className="p-widget space-y-xs font-body text-body-md">
            <div className="flex justify-between">
              <span>تعداد برنامه‌های سرویس ثبت‌شده</span>
              <span className="font-label tabular-nums">{toPersianDigits(dynamicStats.pmCount)} مورد</span>
            </div>
            <div className="flex justify-between">
              <span>سرویس‌های سررسید گذشته</span>
              <span className="font-label tabular-nums text-critical">{toPersianDigits(dynamicStats.overduePm)} مورد</span>
            </div>
            <div className="flex justify-between">
              <span>سرویس‌های نزدیک سررسید</span>
              <span className="font-label tabular-nums text-warning">{toPersianDigits(dynamicStats.dueSoonPm)} مورد</span>
            </div>
          </div>
        </article>

        <article className="bg-surface border border-border-standard rounded-sm overflow-hidden">
          <header className="px-widget py-sm bg-surface-secondary border-b border-border-divider flex items-center justify-between">
            <h2 className="font-headline text-headline-sm text-text-primary">
              مصرف سوخت و CANbus
            </h2>
            <span className="font-label text-label-sm text-text-muted">غیرفعال</span>
          </header>
          <div className="p-widget font-body text-body-md text-text-secondary">
            سنسورهای سطح سوخت، مصرف لحظه‌ای و دمای آب موتور از طریق RADPOO ارائه یا تایید نشده‌اند و ارقام تخمینی تولید نمی‌شوند.
          </div>
        </article>

        <article className="bg-surface border border-border-standard rounded-sm overflow-hidden">
          <header className="px-widget py-sm bg-surface-secondary border-b border-border-divider flex items-center justify-between">
            <h2 className="font-headline text-headline-sm text-text-primary">
              آمادگی فنی ناوگان
            </h2>
            <span className="font-label text-label-sm text-success">
              {toPersianDigits(dynamicStats.readyPct)}٪ ({formatPersianNumber(dynamicStats.ready)} دستگاه)
            </span>
          </header>
          <div className="p-widget font-body text-body-md text-text-secondary">
            وضعیت آمادگی بر اساس برچسب‌های فنی واقعی ثبت‌شده برای هر خودرو در نشست جاری محاسبه می‌شود.
          </div>
        </article>
      </div>
      )}

      {/* BOTTOM SECTION: COMPACT MANAGEMENT ATTENTION TABLE */}
      <section aria-label="جدول موارد نیازمند توجه مدیریت">
        <div className="flex items-center justify-between mb-xs">
          <h2 className="font-headline text-headline-md text-text-primary">
            موارد نیازمند توجه مدیریت
          </h2>
          <span className="font-label text-label-sm text-text-secondary">
            نمایش {toPersianDigits(Math.min(5, filteredAlerts.length))} مورد اولویت‌دار
          </span>
        </div>

        <div className="border border-border-standard rounded-sm overflow-x-auto bg-surface">
          <table className="w-full border-collapse text-right">
            <thead className="bg-surface-table-header border-b border-border-standard">
              <tr className="h-[34px]">
                {visibleColumns.priority && (
                  <th scope="col" className="px-widget py-xs font-label text-label-md text-on-surface-table-header whitespace-nowrap">
                    اولویت
                  </th>
                )}
                {visibleColumns.subject && (
                  <th scope="col" className="px-widget py-xs font-label text-label-md text-on-surface-table-header whitespace-nowrap">
                    موضوع
                  </th>
                )}
                {visibleColumns.unit && (
                  <th scope="col" className="px-widget py-xs font-label text-label-md text-on-surface-table-header whitespace-nowrap">
                    واحد مسئول
                  </th>
                )}
                {visibleColumns.target && (
                  <th scope="col" className="px-widget py-xs font-label text-label-md text-on-surface-table-header whitespace-nowrap">
                    خودرو یا پیمانکار
                  </th>
                )}
                {visibleColumns.impact && (
                  <th scope="col" className="px-widget py-xs font-label text-label-md text-on-surface-table-header whitespace-nowrap">
                    اثر احتمالی
                  </th>
                )}
                {visibleColumns.time && (
                  <th scope="col" className="px-widget py-xs font-label text-label-md text-on-surface-table-header whitespace-nowrap">
                    زمان شناسایی
                  </th>
                )}
                {visibleColumns.status && (
                  <th scope="col" className="px-widget py-xs font-label text-label-md text-on-surface-table-header whitespace-nowrap">
                    وضعیت
                  </th>
                )}
                {visibleColumns.action && (
                  <th scope="col" className="px-widget py-xs font-label text-label-md text-on-surface-table-header whitespace-nowrap">
                    عملیات
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-border-divider">
              {filteredAlerts.slice(0, 5).map((row) => {
                const badgeClass =
                  row.severity === 'critical' || row.severity === 'high'
                    ? 'bg-critical-container text-on-critical-container'
                    : row.severity === 'medium'
                    ? 'bg-warning-container text-on-warning-container'
                    : 'bg-info-container text-on-info-container';

                const isVehicleCode = /^[A-Z]+\s\d+$/.test(row.vehicleCode);

                return (
                  <tr key={row.id} className="h-[32px] hover:bg-surface-hover">
                    {visibleColumns.priority && (
                      <td className="px-widget py-xs">
                        <span className={`inline-block px-xs py-[1px] rounded-sm font-label text-label-sm ${badgeClass}`}>
                          {row.severityLabel}
                        </span>
                      </td>
                    )}
                    {visibleColumns.subject && (
                      <td className="px-widget py-xs font-body text-body-md">{row.title}</td>
                    )}
                    {visibleColumns.unit && (
                      <td className="px-widget py-xs font-body text-body-md text-text-secondary">
                        {row.unit}
                      </td>
                    )}
                    {visibleColumns.target && (
                      <td className="px-widget py-xs">
                        {isVehicleCode ? (
                          <button
                            type="button"
                            onClick={() => openLinkedVehicle(row.vehicleCode)}
                            dir="ltr"
                            className="font-code text-code-sm text-primary-action hover:underline cursor-pointer"
                          >
                            {row.vehicleCode}
                          </button>
                        ) : (
                          <span className="font-body text-body-md">{row.vehicleCode}</span>
                        )}
                      </td>
                    )}
                    {visibleColumns.impact && (
                      <td className="px-widget py-xs font-body text-body-md text-text-secondary">
                        {row.impact}
                      </td>
                    )}
                    {visibleColumns.time && (
                      <td className="px-widget py-xs tabular-nums">
                        <span dir="ltr" className="font-code text-code-xs text-text-secondary">
                          {row.time}
                        </span>
                      </td>
                    )}
                    {visibleColumns.status && (
                      <td className="px-widget py-xs">
                        <span
                          className={`font-label text-label-sm ${
                            row.severity === 'critical'
                              ? 'text-on-critical-container'
                              : row.status === 'در حال پیگیری'
                              ? 'text-primary-action'
                              : 'text-text-secondary'
                          }`}
                        >
                          {row.status}
                        </span>
                      </td>
                    )}
                    {visibleColumns.action && (
                      <td className="px-widget py-xs">
                        <button
                          type="button"
                          onClick={() => {
                            if (isVehicleCode) {
                              openLinkedVehicle(row.vehicleCode);
                            } else {
                              onNavigate('live');
                            }
                          }}
                          className="font-label text-label-sm text-primary-action hover:underline cursor-pointer whitespace-nowrap"
                        >
                          {isVehicleCode ? 'مشاهده پرونده' : 'بررسی مورد'}
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
};
