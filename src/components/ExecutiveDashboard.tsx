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
  CONTRACTOR_GROUPS,
  exportRowsToCsv,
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
}) => {
  const [showFilters, setShowFilters] = useState(false);
  const [showColumnsMenu, setShowColumnsMenu] = useState(false);
  const [hoveredTrendIdx, setHoveredTrendIdx] = useState<number | null>(null);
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

  // Dynamic KPI scaling based on top fleetScope and contractor filter
  const scaleFactor = useMemo(() => {
    let factor = 1;
    if (fleetScope === 'owned') factor = 30 / 300;
    else if (fleetScope === 'contractors') factor = 270 / 300;
    else if (fleetScope === 'operational') factor = 238 / 300;

    if (filters.contractorId !== 'all') {
      const grp = CONTRACTOR_GROUPS.find((c) => c.id === filters.contractorId);
      if (grp) factor = grp.totalCount / 300;
    }
    if (filters.timeRange === '7d') factor *= 6.8;
    if (filters.timeRange === 'month') factor *= 27.5;
    return factor;
  }, [fleetScope, filters.contractorId, filters.timeRange]);

  const fleetCountScale = useMemo(() => {
    if (filters.contractorId !== 'all') {
      const grp = CONTRACTOR_GROUPS.find((c) => c.id === filters.contractorId);
      return grp ? grp.totalCount : 300;
    }
    if (fleetScope === 'owned') return 30;
    if (fleetScope === 'contractors') return 270;
    if (fleetScope === 'operational') return 238;
    return 300;
  }, [fleetScope, filters.contractorId]);

  const allocatedCount = Math.round((fleetCountScale * 238) / 300);
  const readyCount = Math.round((fleetCountScale * 276) / 300);
  const fuelConsumption = Math.round(4850 * scaleFactor);
  const idleHours = Math.round(128 * scaleFactor);
  const containerActual = Math.round(1842 * scaleFactor);
  const containerPlan = Math.round(2000 * scaleFactor);

  const filteredAlerts = useMemo(() => {
    return alerts.filter((a) => {
      if (filters.contractorId !== 'all') {
        const grp = CONTRACTOR_GROUPS.find((c) => c.id === filters.contractorId);
        if (grp && a.contractorName !== grp.name && a.contractorName !== 'کل ناوگان') {
          return false;
        }
      }
      if (filters.zoneId !== 'all') {
        const z = TERMINAL_ZONES.find((zn) => zn.id === filters.zoneId);
        if (z && a.zoneName !== z.name) return false;
      }
      return true;
    });
  }, [alerts, filters.contractorId, filters.zoneId]);

  const filteredContractors = useMemo(() => {
    if (filters.contractorId === 'all') return CONTRACTOR_GROUPS;
    return CONTRACTOR_GROUPS.filter((c) => c.id === filters.contractorId);
  }, [filters.contractorId]);

  const handleExportCsv = () => {
    const headers = ['اولویت', 'موضوع', 'واحد مسئول', 'خودرو یا پیمانکار', 'اثر احتمالی', 'زمان شناسایی', 'وضعیت'];
    const rows = filteredAlerts.slice(0, 6).map((a) => [
      a.severityLabel,
      a.title,
      a.unit,
      a.vehicleCode,
      a.impact,
      a.time,
      a.status,
    ]);
    exportRowsToCsv('nexora-executive-report.csv', headers, rows);
    onNotify('فایل گزارش اکسل (CSV) آماده و دانلود شد.');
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
              پیمانکار
            </label>
            <select
              value={filters.contractorId}
              onChange={(e) =>
                setFilters((f) => ({ ...f, contractorId: e.target.value }))
              }
              className="w-full h-[26px] px-sm py-0 rounded-sm border border-border-input bg-surface text-text-primary font-body text-body-md focus:border-border-focus focus:outline-none"
            >
              <option value="all">همه پیمانکاران</option>
              <option value="jediyat">جدیت کار بندر (۴۵)</option>
              <option value="peyvand">پیوند نیرو (۹۰)</option>
              <option value="ofogh">افق چکاد (۸۰)</option>
              <option value="sina">سینا (۶۰)</option>
              <option value="nemooneh">پیمانکار نمونه (۴۰)</option>
              <option value="owned">ناوگان ملکی (۳۰)</option>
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
                <span className="font-label text-label-md text-text-secondary">کل ناوگان اسکله</span>
                <Truck className="w-[16px] h-[16px] text-primary-action" aria-hidden="true" />
              </div>
              <div className="flex items-baseline gap-xs">
                <span className="font-kpi text-kpi-value text-text-primary tabular-nums">
                  {formatPersianNumber(fleetCountScale)}
                </span>
                <span className="font-label text-label-sm text-text-secondary">دستگاه</span>
              </div>
              <div className="mt-xs font-label text-label-sm text-text-secondary">
                ۲۷۰ پیمانکار • ۳۰ ملکی
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('live', { statusFilter: 'moving' })}
              className="text-right block bg-surface border border-border-standard rounded-sm p-md hover:border-border-focus hover:bg-surface-hover transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between mb-xs">
                <span className="font-label text-label-md text-text-secondary">
                  تخصیص‌یافته به عملیات
                </span>
                <ClipboardCheck className="w-[16px] h-[16px] text-primary-action" aria-hidden="true" />
              </div>
              <div className="flex items-baseline gap-xs">
                <span className="font-kpi text-kpi-value text-text-primary tabular-nums">
                  {formatPersianNumber(allocatedCount)}
                </span>
                <span className="font-label text-label-sm text-text-secondary">دستگاه (۷۹.۳٪)</span>
              </div>
              <div className="mt-xs font-label text-label-sm text-success">
                +۴ دستگاه نسبت به دیروز
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('vehicle360', { vehicleId: 'HOVA 5841' })}
              className="text-right block bg-surface border border-border-standard rounded-sm p-md hover:border-border-focus hover:bg-surface-hover transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between mb-xs">
                <span className="font-label text-label-md text-text-secondary">آمادگی فنی</span>
                <ShieldCheck className="w-[16px] h-[16px] text-success" aria-hidden="true" />
              </div>
              <div className="flex items-baseline gap-xs">
                <span className="font-kpi text-kpi-value text-text-primary tabular-nums">۹۲٪</span>
                <span className="font-label text-label-sm text-text-secondary">
                  {formatPersianNumber(readyCount)} آماده‌به‌کار
                </span>
              </div>
              <div className="mt-xs font-label text-label-sm text-text-secondary">
                تحقق برنامه: ۹۲.۱٪
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('live', { statusFilter: 'critical' })}
              className="text-right block bg-surface border border-border-standard rounded-sm p-md hover:border-border-focus hover:bg-surface-hover transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between mb-xs">
                <span className="font-label text-label-md text-text-secondary">هشدارهای بحرانی</span>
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
                <span className="font-label text-label-md text-text-secondary">بهره‌وری زمانی</span>
                <Clock className="w-[16px] h-[16px] text-primary-action" aria-hidden="true" />
              </div>
              <div className="font-kpi text-kpi-value text-text-primary tabular-nums">۷۴.۸٪</div>
              <div className="mt-xs font-label text-label-sm text-success">+۲.۱٪ نسبت به دیروز</div>
            </div>
            <div className="bg-surface border border-border-standard rounded-sm p-md">
              <div className="flex items-center justify-between mb-xs">
                <span className="font-label text-label-md text-text-secondary">جابه‌جایی کانتینر</span>
                <CheckCircle2 className="w-[16px] h-[16px] text-success" aria-hidden="true" />
              </div>
              <div className="font-kpi text-kpi-value text-text-primary tabular-nums">
                {formatPersianNumber(containerActual)}
              </div>
              <div className="mt-xs font-label text-label-sm text-text-secondary">
                از {formatPersianNumber(containerPlan)} برنامه (۹۲.۱٪)
              </div>
            </div>
            <div className="bg-surface border border-border-standard rounded-sm p-md">
              <div className="flex items-center justify-between mb-xs">
                <span className="font-label text-label-md text-text-secondary">کارکرد غیرمولد</span>
                <Hourglass className="w-[16px] h-[16px] text-idling" aria-hidden="true" />
              </div>
              <div className="font-kpi text-kpi-value text-text-primary tabular-nums">
                {formatPersianNumber(idleHours)} ساعت
              </div>
              <div className="mt-xs font-label text-label-sm text-on-idling-container">۱۴.۰٪ کل زمان شیفت</div>
            </div>
            <div className="bg-surface border border-border-standard rounded-sm p-md">
              <div className="flex items-center justify-between mb-xs">
                <span className="font-label text-label-md text-text-secondary">ناوگان پیمانکاران</span>
                <Handshake className="w-[16px] h-[16px] text-primary-action" aria-hidden="true" />
              </div>
              <div className="font-kpi text-kpi-value text-text-primary tabular-nums">۲۷۰ دستگاه</div>
              <div className="mt-xs font-label text-label-sm text-text-secondary">۴ شرکت فعال</div>
            </div>
          </>
        )}

        {(subView === 'financial' || subView === 'safety' || subView === 'health') && (
          <>
            <div className="bg-surface border border-border-standard rounded-sm p-md">
              <div className="flex items-center justify-between mb-xs">
                <span className="font-label text-label-md text-text-secondary">هزینه عملیاتی ماه</span>
                <Wallet className="w-[16px] h-[16px] text-primary-action" aria-hidden="true" />
              </div>
              <div className="font-kpi text-kpi-value text-text-primary tabular-nums">۸.۴ م.ت</div>
              <div className="mt-xs font-label text-label-sm text-text-secondary">۷۸۰ م.ت غیرمولد</div>
            </div>
            <div className="bg-surface border border-border-standard rounded-sm p-md">
              <div className="flex items-center justify-between mb-xs">
                <span className="font-label text-label-md text-text-secondary">مصرف سوخت امروز</span>
                <Fuel className="w-[16px] h-[16px] text-primary-action" aria-hidden="true" />
              </div>
              <div className="font-kpi text-kpi-value text-text-primary tabular-nums">
                {formatPersianNumber(fuelConsumption)} لیتر
              </div>
              <div className="mt-xs font-label text-label-sm text-text-secondary">میانگین ۲۰.۴ لیتر/کشنده</div>
            </div>
            <div className="bg-surface border border-border-standard rounded-sm p-md">
              <div className="flex items-center justify-between mb-xs">
                <span className="font-label text-label-md text-text-secondary">سرویس‌های معوق PM</span>
                <Wrench className="w-[16px] h-[16px] text-warning" aria-hidden="true" />
              </div>
              <div className="font-kpi text-kpi-value text-text-primary tabular-nums">۸ کشنده</div>
              <div className="mt-xs font-label text-label-sm text-on-warning-container">۲۴ مورد در آستانه سررسید</div>
            </div>
            <div className="bg-surface border border-border-standard rounded-sm p-md">
              <div className="flex items-center justify-between mb-xs">
                <span className="font-label text-label-md text-text-secondary">هشدارهای ایمنی</span>
                <AlertCircle className="w-[16px] h-[16px] text-critical" aria-hidden="true" />
              </div>
              <div className="font-kpi text-kpi-value text-critical tabular-nums">
                {toPersianDigits(filteredAlerts.length)} مورد
              </div>
              <div className="mt-xs font-label text-label-sm text-text-secondary">نیازمند پیگیری واحد نت و ایمنی</div>
            </div>
          </>
        )}
      </section>

      {/* ROW 1: Operational Performance Trend (8/12) + Fleet Movement Status Donut (4/12) */}
      {showRow1 && (
      <div className="grid grid-cols-12 gap-md">
        <article className="col-span-12 lg:col-span-8 bg-surface border border-border-standard rounded-sm overflow-hidden">
          <header className="flex items-center justify-between px-widget py-sm bg-surface-secondary border-b border-border-divider">
            <div className="flex items-center gap-toolbar">
              <TrendingUp className="w-[16px] h-[16px] text-primary-action" aria-hidden="true" />
              <h2 className="font-headline text-headline-sm text-text-primary">
                روند عملکرد عملیات و بهره‌وری ساعتی
              </h2>
            </div>
            <div className="flex items-center gap-md font-label text-label-sm text-text-secondary">
              <span className="flex items-center gap-xs">
                <span className="w-2.5 h-[2px] bg-primary-action inline-block" />
                تحقق واقعی (٪)
              </span>
              <span className="flex items-center gap-xs">
                <span className="w-2.5 h-[2px] bg-success inline-block" />
                بهره‌وری زمانی (٪)
              </span>
            </div>
          </header>
          <div className="p-widget relative">
            <svg viewBox="0 0 680 180" className="w-full h-[180px]" role="img" aria-label="نمودار روند عملکرد عملیات">
              <g stroke="#E8EBEF" strokeWidth="1">
                <line x1="40" y1="20" x2="660" y2="20" />
                <line x1="40" y1="55" x2="660" y2="55" />
                <line x1="40" y1="90" x2="660" y2="90" />
                <line x1="40" y1="125" x2="660" y2="125" />
                <line x1="40" y1="155" x2="660" y2="155" />
              </g>
              <g fill="#556270" fontFamily="Fira Sans" fontSize="10" textAnchor="end">
                <text x="34" y="24">100%</text>
                <text x="34" y="59">80%</text>
                <text x="34" y="94">60%</text>
                <text x="34" y="129">40%</text>
              </g>
              <line x1="40" y1="46" x2="660" y2="46" stroke="#8B95A1" strokeWidth="1" strokeDasharray="4 3" />
              <polyline
                fill="none"
                stroke="#326A8C"
                strokeWidth="2.2"
                points={TREND_POINTS.map((p) => `${p.x},${p.y1}`).join(' ')}
              />
              <polyline
                fill="none"
                stroke="#2E7D32"
                strokeWidth="2"
                points={TREND_POINTS.map((p) => `${p.x},${p.y2}`).join(' ')}
              />
              {TREND_POINTS.map((p, idx) => (
                <g
                  key={p.time}
                  onMouseEnter={() => setHoveredTrendIdx(idx)}
                  onMouseLeave={() => setHoveredTrendIdx(null)}
                  className="cursor-pointer"
                >
                  <line
                    x1={p.x}
                    y1="20"
                    x2={p.x}
                    y2="155"
                    stroke={hoveredTrendIdx === idx ? '#7297B4' : 'transparent'}
                    strokeDasharray="2 2"
                  />
                  <circle cx={p.x} cy={p.y1} r={hoveredTrendIdx === idx ? 4.5 : 3} fill="#326A8C" />
                  <circle cx={p.x} cy={p.y2} r={hoveredTrendIdx === idx ? 4 : 2.5} fill="#2E7D32" />
                  <text x={p.x} y="172" fill="#556270" fontFamily="Fira Sans" fontSize="10" textAnchor="middle">
                    {p.time}
                  </text>
                </g>
              ))}
            </svg>
            {hoveredTrendIdx !== null && (
              <div className="absolute top-3 left-6 bg-primary-dark text-on-primary px-sm py-xs rounded-sm text-label-sm shadow-sm flex items-center gap-sm tabular-nums">
                <span dir="ltr" className="font-code">{TREND_POINTS[hoveredTrendIdx].time}</span>
                <span>تحقق: {toPersianDigits(TREND_POINTS[hoveredTrendIdx].actual)}٪</span>
                <span>بهره‌وری: {toPersianDigits(TREND_POINTS[hoveredTrendIdx].util)}٪</span>
              </div>
            )}
          </div>
        </article>

        {/* 4/12: Fleet Movement Status Donut Chart */}
        <article className="col-span-12 lg:col-span-4 bg-surface border border-border-standard rounded-sm overflow-hidden">
          <header className="flex items-center justify-between px-widget py-sm bg-surface-secondary border-b border-border-divider">
            <div className="flex items-center gap-toolbar">
              <PieChart className="w-[16px] h-[16px] text-primary-action" aria-hidden="true" />
              <h2 className="font-headline text-headline-sm text-text-primary">
                وضعیت حرکتی ناوگان ({formatPersianNumber(fleetCountScale)})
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
            <svg width="136" height="136" viewBox="0 0 120 120" className="shrink-0" role="img" aria-label="نمودار وضعیت حرکتی ۳۰۰ کشنده">
              <circle cx="60" cy="60" r="42" fill="none" stroke="#EDF0F3" strokeWidth="16" />
              <circle cx="60" cy="60" r="42" fill="none" stroke="#2E7D32" strokeWidth="16" strokeDasharray="163.6 263.89" transform="rotate(-90 60 60)" />
              <circle cx="60" cy="60" r="42" fill="none" stroke="#B7791F" strokeWidth="16" strokeDasharray="56.3 263.89" strokeDashoffset="-163.6" transform="rotate(-90 60 60)" />
              <circle cx="60" cy="60" r="42" fill="none" stroke="#7955A8" strokeWidth="16" strokeDasharray="24.6 263.89" strokeDashoffset="-219.9" transform="rotate(-90 60 60)" />
              <circle cx="60" cy="60" r="42" fill="none" stroke="#7D8791" strokeWidth="16" strokeDasharray="12.3 263.89" strokeDashoffset="-244.5" transform="rotate(-90 60 60)" />
              <circle cx="60" cy="60" r="42" fill="none" stroke="#9CA3AF" strokeWidth="16" strokeDasharray="7.1 263.89" strokeDashoffset="-256.8" transform="rotate(-90 60 60)" />
              <text x="60" y="57" textAnchor="middle" fill="#263442" fontFamily="Vazirmatn" fontSize="18" fontWeight="700">
                {formatPersianNumber(fleetCountScale)}
              </text>
              <text x="60" y="72" textAnchor="middle" fill="#556270" fontFamily="Vazirmatn" fontSize="9">
                کل کشنده‌ها
              </text>
            </svg>
            <div className="flex-1 space-y-xs font-body text-body-md">
              {[
                { status: 'moving' as VehicleStatus, label: 'در حال حرکت', count: 186, color: 'bg-success' },
                { status: 'stopped' as VehicleStatus, label: 'متوقف (خاموش)', count: 64, color: 'bg-warning' },
                { status: 'idling' as VehicleStatus, label: 'کارکرد درجا', count: 28, color: 'bg-idling' },
                { status: 'offline' as VehicleStatus, label: 'آفلاین', count: 14, color: 'bg-offline' },
                { status: 'unknown' as VehicleStatus, label: 'بدون داده معتبر', count: 8, color: 'bg-unknown' },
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
                    {toPersianDigits(Math.round((item.count * fleetCountScale) / 300))}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </article>
      </div>
      )}

      {/* ROW 2: Contractor Performance Comparison (6/12) + Actual vs Planned Container Movements (6/12) */}
      {showRow2 && (
      <div className="grid grid-cols-12 gap-md">
        <article className="col-span-12 lg:col-span-6 bg-surface border border-border-standard rounded-sm overflow-hidden">
          <header className="flex items-center justify-between px-widget py-sm bg-surface-secondary border-b border-border-divider">
            <div className="flex items-center gap-toolbar">
              <Handshake className="w-[16px] h-[16px] text-primary-action" aria-hidden="true" />
              <h2 className="font-headline text-headline-sm text-text-primary">
                مقایسه عملکرد پیمانکاران
              </h2>
            </div>
            <span className="font-label text-label-sm text-text-secondary">
              بر اساس تحقق برنامه و آمادگی فنی
            </span>
          </header>
          <div className="p-widget space-y-sm">
            {filteredContractors.map((c) => {
              const barColor =
                c.id === 'owned'
                  ? 'bg-success'
                  : c.compliancePct < 85
                  ? 'bg-warning'
                  : 'bg-primary-action';
              return (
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
                    <span
                      className={`font-label tabular-nums ${
                        c.statusNote ? 'text-on-warning-container' : ''
                      }`}
                    >
                      {toPersianDigits(c.compliancePct)}٪
                      {c.statusNote ? ` (${c.statusNote})` : ''}
                    </span>
                  </div>
                  <div className="h-2 bg-surface-table-header rounded-sm overflow-hidden">
                    <div
                      className={`h-full ${barColor}`}
                      style={{ width: `${c.compliancePct}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </article>

        <article className="col-span-12 lg:col-span-6 bg-surface border border-border-standard rounded-sm overflow-hidden">
          <header className="flex items-center justify-between px-widget py-sm bg-surface-secondary border-b border-border-divider">
            <div className="flex items-center gap-toolbar">
              <BarChart3 className="w-[16px] h-[16px] text-primary-action" aria-hidden="true" />
              <h2 className="font-headline text-headline-sm text-text-primary">
                جابه‌جایی کانتینر: واقعی در برابر برنامه‌ریزی‌شده
              </h2>
            </div>
            <span className="font-label text-label-sm text-text-secondary tabular-nums">
              {formatPersianNumber(containerActual)} از {formatPersianNumber(containerPlan)} (۹۲.۱٪)
            </span>
          </header>
          <div className="p-widget">
            <svg viewBox="0 0 460 155" className="w-full h-[155px]" role="img" aria-label="نمودار مقایسه جابه‌جایی واقعی و برنامه‌ریزی‌شده">
              <g stroke="#E8EBEF" strokeWidth="1">
                <line x1="35" y1="20" x2="445" y2="20" />
                <line x1="35" y1="55" x2="445" y2="55" />
                <line x1="35" y1="90" x2="445" y2="90" />
                <line x1="35" y1="125" x2="445" y2="125" />
              </g>
              <rect x="55" y="35" width="16" height="90" fill="#DCE1E6" rx="2" />
              <rect x="73" y="42" width="16" height="83" fill="#326A8C" rx="2" />
              <rect x="130" y="25" width="16" height="100" fill="#DCE1E6" rx="2" />
              <rect x="148" y="30" width="16" height="95" fill="#326A8C" rx="2" />
              <rect x="205" y="20" width="16" height="105" fill="#DCE1E6" rx="2" />
              <rect x="223" y="28" width="16" height="97" fill="#326A8C" rx="2" />
              <rect x="280" y="30" width="16" height="95" fill="#DCE1E6" rx="2" />
              <rect x="298" y="38" width="16" height="87" fill="#326A8C" rx="2" />
              <rect x="355" y="40" width="16" height="85" fill="#DCE1E6" rx="2" />
              <rect x="373" y="50" width="16" height="75" fill="#326A8C" rx="2" />
              <g fill="#556270" fontFamily="Vazirmatn" fontSize="10" textAnchor="middle">
                <text x="72" y="142">۰۶-۰۸</text>
                <text x="147" y="142">۰۸-۱۰</text>
                <text x="222" y="142">۱۰-۱۲</text>
                <text x="297" y="142">۱۲-۱۴</text>
                <text x="372" y="142">۱۴-۱۴:۳۰</text>
              </g>
            </svg>
          </div>
        </article>
      </div>
      )}

      {/* ROW 3: Operational Zone Congestion Map (7/12) + Critical Operational Issues (5/12) */}
      {showRow3 && (
      <div className="grid grid-cols-12 gap-md">
        <article className="col-span-12 lg:col-span-7 bg-surface border border-border-standard rounded-sm overflow-hidden">
          <header className="flex items-center justify-between px-widget py-sm bg-surface-secondary border-b border-border-divider">
            <div className="flex items-center gap-toolbar">
              <MapIcon className="w-[16px] h-[16px] text-primary-action" aria-hidden="true" />
              <h2 className="font-headline text-headline-sm text-text-primary">
                نقشه تراکم مناطق عملیاتی ترمینال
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
          <div className="p-widget">
            <svg viewBox="0 0 600 185" className="w-full h-[185px] bg-surface-secondary border border-border-divider rounded-sm" role="img" aria-label="شماتیک تراکم مناطق ترمینال کانتینری">
              <rect x="0" y="0" width="600" height="24" fill="#EAF2F7" />
              <text x="300" y="16" textAnchor="middle" fill="#326A8C" fontFamily="Vazirmatn" fontSize="10">
                اسکله و حوضچه کانتینری
              </text>
              <line x1="0" y1="88" x2="600" y2="88" stroke="#DCE1E6" strokeWidth="6" />
              <line x1="300" y1="24" x2="300" y2="185" stroke="#DCE1E6" strokeWidth="6" />

              <g onClick={() => onNavigate('live')} className="cursor-pointer">
                <rect x="20" y="34" width="130" height="44" rx="3" fill="#FFF4DB" stroke="#B7791F" strokeWidth="1.5" />
                <text x="85" y="53" textAnchor="middle" fill="#263442" fontFamily="Vazirmatn" fontSize="10" fontWeight="600">محوطه بارگیری A</text>
                <text x="85" y="69" textAnchor="middle" fill="#7A4F10" fontFamily="Vazirmatn" fontSize="9">۲۱ خودرو • ۱۹ دقیقه انتظار</text>
              </g>

              <g onClick={() => onNavigate('live', { vehicleId: 'HOVA 5841' })} className="cursor-pointer">
                <rect x="165" y="34" width="125" height="44" rx="3" fill="#FDECEC" stroke="#C62828" strokeWidth="1.5" />
                <text x="227" y="53" textAnchor="middle" fill="#8E1B1B" fontFamily="Vazirmatn" fontSize="10" fontWeight="600">محوطه بارگیری B (پرتراکم)</text>
                <text x="227" y="69" textAnchor="middle" fill="#8E1B1B" fontFamily="Vazirmatn" fontSize="9">۳۴ خودرو • ۲۸ دقیقه انتظار</text>
              </g>

              <g onClick={() => onNavigate('live')} className="cursor-pointer">
                <rect x="315" y="34" width="130" height="44" rx="3" fill="#E8F5E9" stroke="#2E7D32" strokeWidth="1.5" />
                <text x="380" y="53" textAnchor="middle" fill="#1B5E20" fontFamily="Vazirmatn" fontSize="10" fontWeight="600">محوطه تخلیه C</text>
                <text x="380" y="69" textAnchor="middle" fill="#1B5E20" fontFamily="Vazirmatn" fontSize="9">۱۲ خودرو • ۸ دقیقه انتظار</text>
              </g>

              <g onClick={() => onNavigate('live')} className="cursor-pointer">
                <rect x="460" y="34" width="120" height="44" rx="3" fill="#EAF2F7" stroke="#326A8C" strokeWidth="1.2" />
                <text x="520" y="58" textAnchor="middle" fill="#192B3A" fontFamily="Vazirmatn" fontSize="10" fontWeight="600">دپوی کانتینر</text>
              </g>

              <rect x="20" y="102" width="110" height="40" rx="3" fill="#FFFFFF" stroke="#DCE1E6" />
              <text x="75" y="125" textAnchor="middle" fill="#263442" fontFamily="Vazirmatn" fontSize="10">پارکینگ کشنده‌ها</text>
              <rect x="145" y="102" width="110" height="40" rx="3" fill="#FFFFFF" stroke="#DCE1E6" />
              <text x="200" y="125" textAnchor="middle" fill="#263442" fontFamily="Vazirmatn" fontSize="10">تعمیرگاه مرکزی (۱۲)</text>
              <rect x="320" y="102" width="100" height="40" rx="3" fill="#FFFFFF" stroke="#DCE1E6" />
              <text x="370" y="125" textAnchor="middle" fill="#263442" fontFamily="Vazirmatn" fontSize="10">جایگاه سوخت</text>
              <rect x="435" y="102" width="145" height="40" rx="3" fill="#FDECEC" stroke="#C62828" strokeDasharray="4 2" />
              <text x="507" y="125" textAnchor="middle" fill="#8E1B1B" fontFamily="Vazirmatn" fontSize="10">محدوده ممنوعه</text>

              <rect x="240" y="152" width="120" height="24" rx="3" fill="#E8F5E9" stroke="#2E7D32" />
              <text x="300" y="168" textAnchor="middle" fill="#1B5E20" fontFamily="Vazirmatn" fontSize="9">
                دروازه ورود / خروج (۴ خودرو • ۳ دقیقه)
              </text>
            </svg>
          </div>
        </article>

        {/* 5/12: Critical operational issues */}
        <article className="col-span-12 lg:col-span-5 bg-surface border border-border-standard rounded-sm overflow-hidden">
          <header className="flex items-center justify-between px-widget py-sm bg-surface-secondary border-b border-border-divider">
            <div className="flex items-center gap-toolbar">
              <AlertTriangle className="w-[16px] h-[16px] text-critical" aria-hidden="true" />
              <h2 className="font-headline text-headline-sm text-text-primary">
                مسائل بحرانی عملیات
              </h2>
            </div>
            <span className="font-label text-label-sm text-critical font-semibold tabular-nums">
              {toPersianDigits(filteredAlerts.length)} مورد فعال
            </span>
          </header>
          <div className="divide-y divide-border-divider">
            <div className="p-sm flex items-center justify-between hover:bg-surface-hover">
              <div>
                <div className="font-label text-label-md text-text-primary">
                  افت فشار روغن موتور (<span dir="ltr" className="font-code text-primary-action">HOVA 5841</span>)
                </div>
                <div className="font-label text-label-sm text-text-secondary">
                  ثبت 0.8 bar — نیازمند بررسی فنی • افق چکاد
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('vehicle360', { vehicleId: 'HOVA 5841' })}
                className="px-sm py-xs rounded-sm border border-border-input font-label text-label-sm text-primary-action hover:bg-primary-light cursor-pointer shrink-0"
              >
                پرونده
              </button>
            </div>
            <div className="p-sm flex items-center justify-between hover:bg-surface-hover">
              <div>
                <div className="font-label text-label-md text-text-primary">
                  صف و تراکم شدید در محوطه بارگیری B
                </div>
                <div className="font-label text-label-sm text-text-secondary">
                  ۳۴ کشنده حاضر • متوسط انتظار ۲۸ دقیقه
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('live', { vehicleId: 'HOVA 5841' })}
                className="px-sm py-xs rounded-sm border border-border-input font-label text-label-sm text-primary-action hover:bg-primary-light cursor-pointer shrink-0"
              >
                نقشه
              </button>
            </div>
            <div className="p-sm flex items-center justify-between hover:bg-surface-hover">
              <div>
                <div className="font-label text-label-md text-text-primary">
                  افزایش مصرف سوخت تخمینی درجا — پیمانکار نمونه
                </div>
                <div className="font-label text-label-sm text-text-secondary">
                  ۲۲٪ بالاتر از میانگین ناوگان در شیفت روز
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  onNavigate('vehicle360', { vehicleId: 'NEMOONEH 118', vehicleTab: 'fuel' })
                }
                className="px-sm py-xs rounded-sm border border-border-input font-label text-label-sm text-primary-action hover:bg-primary-light cursor-pointer shrink-0"
              >
                گزارش
              </button>
            </div>
            <div className="p-sm flex items-center justify-between hover:bg-surface-hover">
              <div>
                <div className="font-label text-label-md text-text-primary">
                  ۸ کشنده دارای سرویس دوره‌ای معوق (PM)
                </div>
                <div className="font-label text-label-sm text-text-secondary">
                  از جمله HOVA 7529 و SHACMAN 203
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  onNavigate('vehicle360', { vehicleId: 'HOVA 7529', vehicleTab: 'maintenance' })
                }
                className="px-sm py-xs rounded-sm border border-border-input font-label text-label-sm text-primary-action hover:bg-primary-light cursor-pointer shrink-0"
              >
                برنامه PM
              </button>
            </div>
          </div>
        </article>
      </div>
      )}

      {/* ROW 4: Cost structure analysis + Fuel consumption trend + Technical readiness trend */}
      {showRow4 && (
      <div className="grid grid-cols-1 md:grid-cols-3 gap-md">
        <article className="bg-surface border border-border-standard rounded-sm overflow-hidden">
          <header className="px-widget py-sm bg-surface-secondary border-b border-border-divider flex items-center justify-between">
            <h2 className="font-headline text-headline-sm text-text-primary">
              تحلیل ساختار هزینه (ماه جاری)
            </h2>
            <span className="font-label text-label-sm text-text-secondary">۸.۴ میلیارد تومان</span>
          </header>
          <div className="p-widget space-y-xs font-body text-body-md">
            <div className="flex justify-between">
              <span>کارکرد پیمانکاران</span>
              <span className="font-label tabular-nums">۵.۲ م.ت (۶۱.۹٪)</span>
            </div>
            <div className="flex justify-between">
              <span>سوخت مصرفی واقعی</span>
              <span className="font-label tabular-nums">۱.۶ م.ت (۱۹.۰٪)</span>
            </div>
            <div className="flex justify-between">
              <span>نگهداری و تعمیرات</span>
              <span className="font-label tabular-nums">۸۲۰ م.ت (۹.۸٪)</span>
            </div>
            <div className="flex justify-between text-on-warning-container">
              <span>هزینه تخمینی غیرمولد</span>
              <span className="font-label tabular-nums">۷۸۰ م.ت (۹.۳٪)</span>
            </div>
          </div>
        </article>

        <article className="bg-surface border border-border-standard rounded-sm overflow-hidden">
          <header className="px-widget py-sm bg-surface-secondary border-b border-border-divider flex items-center justify-between">
            <h2 className="font-headline text-headline-sm text-text-primary">
              روند مصرف سوخت (۷ روزه)
            </h2>
            <span className="font-label text-label-sm text-text-secondary">
              امروز: {formatPersianNumber(fuelConsumption)} لیتر
            </span>
          </header>
          <div className="p-widget">
            <svg viewBox="0 0 300 85" className="w-full h-[85px]" role="img" aria-label="روند مصرف سوخت">
              <polyline fill="none" stroke="#326A8C" strokeWidth="2" points="20,45 65,38 110,42 155,30 200,34 245,28 285,32" />
              <polyline fill="none" stroke="#7955A8" strokeWidth="1.5" strokeDasharray="3 2" points="20,68 65,65 110,67 155,62 200,64 245,60 285,63" />
              <text x="20" y="80" fill="#556270" fontSize="9" fontFamily="Vazirmatn">شنبه</text>
              <text x="155" y="80" fill="#556270" fontSize="9" fontFamily="Vazirmatn">سه‌شنبه</text>
              <text x="275" y="80" fill="#556270" fontSize="9" fontFamily="Vazirmatn">امروز</text>
            </svg>
          </div>
        </article>

        <article className="bg-surface border border-border-standard rounded-sm overflow-hidden">
          <header className="px-widget py-sm bg-surface-secondary border-b border-border-divider flex items-center justify-between">
            <h2 className="font-headline text-headline-sm text-text-primary">
              روند آمادگی فنی ناوگان
            </h2>
            <span className="font-label text-label-sm text-success">
              ۹۲.۰٪ ({formatPersianNumber(readyCount)} دستگاه)
            </span>
          </header>
          <div className="p-widget">
            <svg viewBox="0 0 300 85" className="w-full h-[85px]" role="img" aria-label="روند آمادگی فنی">
              <line x1="15" y1="25" x2="285" y2="25" stroke="#8B95A1" strokeDasharray="3 3" strokeWidth="1" />
              <polyline fill="none" stroke="#2E7D32" strokeWidth="2" points="20,42 65,39 110,37 155,35 200,34 245,31 285,29" />
              <text x="20" y="80" fill="#556270" fontSize="9" fontFamily="Vazirmatn">۹۰.۲٪</text>
              <text x="155" y="80" fill="#556270" fontSize="9" fontFamily="Vazirmatn">۹۱.۴٪</text>
              <text x="270" y="80" fill="#2E7D32" fontSize="9" fontFamily="Vazirmatn">۹۲.۰٪</text>
            </svg>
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
                            if (row.id === 'ALT-103') {
                              onNavigate('live', { vehicleId: 'HOVA 5841' });
                            } else if (isVehicleCode) {
                              openLinkedVehicle(row.vehicleCode);
                            } else {
                              onNavigate('live');
                            }
                          }}
                          className="font-label text-label-sm text-primary-action hover:underline cursor-pointer whitespace-nowrap"
                        >
                          {row.id === 'ALT-101'
                            ? 'مشاهده پرونده'
                            : row.id === 'ALT-103'
                            ? 'مشاهده نقشه'
                            : row.id === 'ALT-104'
                            ? 'گزارش سوخت'
                            : row.id === 'ALT-105'
                            ? 'ثبت سرویس'
                            : 'بررسی مورد'}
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
