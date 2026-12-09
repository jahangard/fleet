import React, { useState } from 'react';
import { VehicleHistoryRecords } from './VehicleHistoryRecords';
import { VehicleInspector } from '../features/fleet-3d/VehicleInspector';
import {
  AlertCircle,
  AlertTriangle,
  BellRing,
  Edit3,
  FileText,
  Gauge,
  Map as MapIcon,
  ShieldAlert,
  Truck,
  UserPlus,
  Wrench,
} from 'lucide-react';
import {
  formatPersianNumber,
  latToWorldZ,
  lngToWorldX,
  PORT_GEO_FEATURES,
  TERMINAL_ZONES,
  toPersianDigits,
  TRACTOR_IMAGE_URL,
} from '../data/fleetData';
import {
  FleetAlert,
  MaintenanceRecord,
  ScreenId,
  Vehicle,
} from '../types/fleet';
import type { SanitizedRadpooStatePayload } from '../types/radpoo';

interface Vehicle360ProfileProps {
  vehicle: Vehicle | undefined;
  allVehicles: Vehicle[];
  alerts: FleetAlert[];
  maintenanceRecords: MaintenanceRecord[];
  activeTab: string;
  onChangeTab: (tab: string) => void;
  onSelectVehicle: (vehicleId: string) => void;
  onNavigate: (
    screen: ScreenId,
    options?: { vehicleId?: string; vehicleTab?: string; navId?: string }
  ) => void;
  onOpenEdit: () => void;
  onOpenBreakdown: () => void;
  onOpenService: () => void;
  onAcknowledgeAlert: (alertId: string) => void;
  onNotify: (msg: string) => void;
  radpooState?: SanitizedRadpooStatePayload | null;
  onAssignDriver?: (vehicleId: string, driverName: string | null) => Promise<void> | void;
}

const TABS = [
  { id: 'overview', label: 'نمای کلی و سلامت برق' },
  { id: 'location', label: 'موقعیت و تاریخچه' },
  { id: 'inspection3d', label: 'بازرسی سه‌بعدی' },
  { id: 'sensors', label: 'پارامترهای RADPOO' },
  { id: 'operations', label: 'عملکرد و مسافت' },
  { id: 'fuel', label: 'سوخت (غیرفعال)' },
  { id: 'alerts', label: 'ایمنی، امنیت و هشدارها' },
  { id: 'maintenance', label: 'نگهداری پیشگیرانه (PM)' },
  { id: 'drivers', label: 'تخصیص راننده' },
  { id: 'costs', label: 'هزینه‌های ثبت‌شده' },
  { id: 'documents', label: 'مستندات و دسترسی' },
];

export const Vehicle360Profile: React.FC<Vehicle360ProfileProps> = ({
  vehicle,
  allVehicles,
  alerts,
  maintenanceRecords,
  activeTab,
  onChangeTab,
  onSelectVehicle,
  onNavigate,
  onOpenEdit,
  onOpenBreakdown,
  onOpenService,
  onAcknowledgeAlert,
  onNotify,
  radpooState,
  onAssignDriver,
}) => {
  const [imgError, setImgError] = useState(false);
  const [driverDraft, setDriverDraft] = useState(vehicle?.radpoo?.driverName ?? '');

  if (!vehicle) {
    return (
      <main className="flex-1 min-w-0 p-lg">
        <div className="bg-surface border border-border-standard rounded-sm p-lg text-center space-y-sm py-12">
          <Truck className="w-10 h-10 text-text-muted mx-auto" />
          <h1 className="font-headline text-headline-md text-text-primary">
            هیچ خودرویی برای نمایش پرونده ۳۶۰ در ناوگان بارگذاری نشده است
          </h1>
          <p className="font-body text-body-md text-text-secondary max-w-md mx-auto">
            لطفاً از مرکز یکپارچه‌سازی RADPOO اتصال زنده را همگام‌سازی کنید یا اسنپ‌شات JSON واقعی
            را وارد نمایید.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('radpoo', { navId: 'mod:radpoo' })}
            className="h-[34px] px-md rounded-sm bg-primary-action text-on-primary-action font-label text-label-md cursor-pointer"
          >
            اتصال و ورود داده RADPOO
          </button>
        </div>
      </main>
    );
  }

  const rp = vehicle.radpoo;
  const vehicleAlerts = alerts.filter((a) => a.vehicleCode === vehicle.code);
  const vehicleMaintRecords = maintenanceRecords.filter(
    (r) => r.vehicleCode === vehicle.code
  );
  const vehicleSchedules =
    radpooState?.maintenanceSchedules.filter((s) => s.vehicleId === vehicle.id) ?? [];

  const statusBadge = (() => {
    switch (vehicle.status) {
      case 'moving':
        return {
          dot: 'bg-success',
          label: 'در حال حرکت',
        };
      case 'stopped':
        return {
          dot: 'bg-warning',
          label: 'متوقف',
        };
      case 'idling':
        return {
          dot: 'bg-idling',
          label: 'سوئیچ باز / درجا',
        };
      case 'offline':
        return {
          dot: 'bg-offline',
          label: 'آفلاین / قطعی ارتباط',
        };
      default:
        return {
          dot: 'bg-unknown',
          label: 'نامشخص',
        };
    }
  })();

  const toMiniSvg = (lat: number, lng: number) => ({
    x: Number((170 + lngToWorldX(lng) * 0.96).toFixed(1)),
    y: Number((88 + latToWorldZ(lat) * 0.56).toFixed(1)),
  });

  const basin1Pts = PORT_GEO_FEATURES.basin1
    .map(([la, ln]) => {
      const p = toMiniSvg(la, ln);
      return `${p.x},${p.y}`;
    })
    .join(' ');
  const basin2Pts = PORT_GEO_FEATURES.basin2
    .map(([la, ln]) => {
      const p = toMiniSvg(la, ln);
      return `${p.x},${p.y}`;
    })
    .join(' ');

  const hasCoords = vehicle.lat !== null && vehicle.lng !== null;
  const vehiclePin = hasCoords ? toMiniSvg(vehicle.lat!, vehicle.lng!) : null;

  const totalScheduledCost = vehicleSchedules.reduce(
    (sum, s) => sum + (s.costToman ?? 0),
    0
  );

  return (
    <main className="flex-1 min-w-0 p-lg space-y-md">
      {/* Breadcrumb + Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-sm">
        <nav className="flex items-center gap-xs font-label text-label-sm text-text-secondary">
          <button
            type="button"
            onClick={() => onNavigate('radpoo', { navId: 'mod:radpoo' })}
            className="hover:text-primary-action cursor-pointer"
          >
            ناوگان مجاز RADPOO
          </button>
          <span>/</span>
          <span dir="ltr" className="font-code text-text-primary">
            {vehicle.code}
          </span>
        </nav>

        <div className="flex items-center gap-xs">
          <span className="font-label text-label-sm text-text-secondary">انتخاب خودرو:</span>
          <select
            aria-label="انتخاب خودرو"
            value={vehicle.id}
            onChange={(e) => {
              onSelectVehicle(e.target.value);
              const nextV = allVehicles.find((item) => item.id === e.target.value);
              setDriverDraft(nextV?.radpoo?.driverName ?? '');
            }}
            className="h-[28px] px-sm rounded-sm border border-border-input bg-surface font-code text-code-xs text-text-primary"
          >
            {allVehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {v.code} ({v.radpoo?.maskedImei ?? v.trackerId})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* HEADER SUMMARY RECORD BAR */}
      <section className="bg-surface border border-border-standard rounded-sm p-widget">
        <div className="flex flex-wrap items-start justify-between gap-md">
          <div className="flex items-start gap-md">
            {!imgError ? (
              <img
                src={TRACTOR_IMAGE_URL}
                alt={`تصویر خودرو ${vehicle.code}`}
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="w-[104px] h-[78px] object-cover rounded-sm border border-border-standard shrink-0"
              />
            ) : (
              <div className="w-[104px] h-[78px] rounded-sm border border-border-standard bg-primary-light flex flex-col items-center justify-center shrink-0 text-primary">
                <Truck className="w-6 h-6 mb-1" />
                <span dir="ltr" className="font-code text-[10px] font-semibold">
                  {vehicle.code}
                </span>
              </div>
            )}

            <div className="space-y-xs">
              <div className="flex flex-wrap items-center gap-sm">
                <h1 className="font-headline text-headline-lg text-text-primary">
                  پرونده ۳۶۰ —{' '}
                  <span dir="ltr" className="font-code text-primary">
                    {vehicle.code}
                  </span>
                </h1>
                <span className="text-border-standard">·</span>
                <span className="inline-flex items-center gap-xs font-label text-label-sm">
                  <span className={`w-2 h-2 rounded-full ${statusBadge.dot}`} />
                  <span>{statusBadge.label}</span>
                  <span dir="ltr" className="font-code text-text-secondary tabular-nums">
                    ({vehicle.speedKmh} km/h)
                  </span>
                </span>
                {vehicle.hasCriticalAlert && (
                  <>
                    <span className="text-border-standard">·</span>
                    <span className="inline-flex items-center gap-1 font-label text-label-sm text-critical">
                      <AlertCircle className="w-[14px] h-[14px]" />
                      نیازمند بررسی فنی / هشدار فعال
                    </span>
                  </>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-lg gap-y-xs font-body text-body-md pt-xs">
                <div>
                  <span className="text-text-secondary">سخت‌افزار (device):</span>{' '}
                  <span dir="ltr" className="font-code">
                    {rp?.hardwareDevice ?? 'نامشخص'}
                  </span>
                </div>
                <div>
                  <span className="text-text-secondary">فیلد model (تاییدنشده):</span>{' '}
                  {rp?.reportedModelUnverified ?? '—'}
                </div>
                <div>
                  <span className="text-text-secondary">راننده تخصیص‌یافته:</span>{' '}
                  {rp?.driverName ?? 'تخصیص‌داده‌نشده'}
                </div>
                <div>
                  <span className="text-text-secondary">آمادگی فنی:</span>{' '}
                  <span className="font-label text-primary">{vehicle.technicalReadiness}</span>
                </div>
                <div>
                  <span className="text-text-secondary">پلاک / ترانزیت:</span>{' '}
                  {rp?.plateNumber || rp?.transitNumber || 'ثبت‌نشده'}
                </div>
                <div>
                  <span className="text-text-secondary">منبع داده:</span>{' '}
                  {rp?.dataSourceLabel ?? 'RADPOO'}
                </div>
                <div>
                  <span className="text-text-secondary">آخرین dt_tracker:</span>{' '}
                  <span dir="ltr" className="font-code tabular-nums">
                    {rp?.dtTracker ?? 'ناموجود'}
                  </span>
                </div>
                <div>
                  <span className="text-text-secondary">IMEI ماسک‌شده:</span>{' '}
                  <span dir="ltr" className="font-code">
                    {rp?.maskedImei ?? vehicle.trackerId}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-toolbar">
            <button
              type="button"
              onClick={onOpenEdit}
              className="inline-flex items-center gap-toolbar h-[30px] px-widget rounded-sm bg-surface border border-border-input hover:bg-surface-hover cursor-pointer"
            >
              <Edit3 className="w-[15px] h-[15px] text-primary-action" />
              <span className="font-label text-label-md">ویرایش وضعیت</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('telemetry', { vehicleId: vehicle.id, navId: 'mod:telemetry' })}
              className="inline-flex items-center gap-toolbar h-[30px] px-widget rounded-sm bg-surface border border-border-input hover:bg-surface-hover cursor-pointer"
            >
              <Gauge className="w-[15px] h-[15px] text-primary-action" />
              <span className="font-label text-label-md">گیج‌های سلامت</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('live', { vehicleId: vehicle.id })}
              className="inline-flex items-center gap-toolbar h-[30px] px-widget rounded-sm bg-surface border border-border-input hover:bg-surface-hover cursor-pointer"
            >
              <MapIcon className="w-[15px] h-[15px] text-primary-action" />
              <span className="font-label text-label-md">نمایش روی نقشه</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeTab('alerts')}
              className="inline-flex items-center gap-toolbar h-[30px] px-widget rounded-sm bg-surface border border-border-input hover:bg-surface-hover cursor-pointer"
            >
              <BellRing className="w-[15px] h-[15px] text-critical" />
              <span className="font-label text-label-md">رویدادها</span>
            </button>
            <button
              type="button"
              onClick={onOpenBreakdown}
              className="inline-flex items-center gap-toolbar h-[30px] px-widget rounded-sm bg-surface border border-border-input hover:bg-surface-hover cursor-pointer"
            >
              <AlertTriangle className="w-[15px] h-[15px] text-warning" />
              <span className="font-label text-label-md">ثبت خرابی</span>
            </button>
            <button
              type="button"
              onClick={onOpenService}
              className="inline-flex items-center gap-toolbar h-[30px] px-widget rounded-sm bg-primary-action text-on-primary-action hover:bg-primary-hover cursor-pointer"
            >
              <Wrench className="w-[15px] h-[15px]" />
              <span className="font-label text-label-md">ثبت سرویس</span>
            </button>
          </div>
        </div>
      </section>

      {/* TABS */}
      <div className="bg-surface border border-border-standard rounded-sm">
        <div role="tablist" className="flex items-center gap-xs px-widget bg-surface-secondary border-b border-border-standard overflow-x-auto">
          {TABS.map((t) => {
            const isSelected = activeTab === t.id;
            return (
              <button
                key={t.id}
                role="tab"
                aria-selected={isSelected}
                onClick={() => onChangeTab(t.id)}
                className={`px-widget py-sm border-b-2 font-label text-label-md whitespace-nowrap cursor-pointer ${
                  isSelected
                    ? 'border-primary-action text-primary font-medium'
                    : 'border-transparent text-text-secondary hover:text-text-primary'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {/* TAB 1: OVERVIEW & ELECTRICAL HEALTH */}
        {activeTab === 'overview' && (
          <div role="tabpanel" className="p-widget space-y-widget">
            <div className="grid grid-cols-12 gap-widget">
              <article className="col-span-12 lg:col-span-4 border border-border-standard rounded-sm overflow-hidden bg-surface">
                <header className="px-widget py-xs bg-surface-secondary border-b border-border-divider flex items-center justify-between">
                  <h2 className="font-headline text-headline-sm">موقعیت تاییدشده GPS</h2>
                  <span dir="ltr" className="font-code text-code-xs text-text-secondary">
                    {hasCoords ? `${vehicle.lat!.toFixed(4)}, ${vehicle.lng!.toFixed(4)}` : 'مختصات نامعتبر / ناموجود'}
                  </span>
                </header>
                <div className="p-xs">
                  {!hasCoords ? (
                    <div className="h-[182px] bg-surface-secondary rounded-sm border border-border-divider flex flex-col items-center justify-center text-center p-md text-text-secondary font-body text-label-sm">
                      <span>مختصات معتبر برای این خودرو در آخرین پاسخ دریافت نشده است (loc_valid ≠ true).</span>
                    </div>
                  ) : (
                    <svg viewBox="0 0 340 182" className="w-full h-[182px] bg-[#E9EDF1] rounded-sm border border-border-divider">
                      <rect x="0" y="92" width="340" height="90" fill="#CFE2F2" />
                      <rect x="0" y="0" width="340" height="92" fill="#F2F4F7" />
                      <polygon points={basin2Pts} fill="#BBD6EC" stroke="#648BAE" strokeWidth="1" />
                      <polygon points={basin1Pts} fill="#BBD6EC" stroke="#648BAE" strokeWidth="1" />
                      {TERMINAL_ZONES.map((z) => {
                        const sw = toMiniSvg(z.geoBounds[0][0], z.geoBounds[0][1]);
                        const ne = toMiniSvg(z.geoBounds[1][0], z.geoBounds[1][1]);
                        return (
                          <rect
                            key={z.id}
                            x={Math.min(sw.x, ne.x)}
                            y={Math.min(sw.y, ne.y)}
                            width={Math.abs(ne.x - sw.x)}
                            height={Math.abs(ne.y - sw.y)}
                            rx="2"
                            fill="#FFFFFF"
                            fillOpacity="0.7"
                            stroke="#CBD3DC"
                            strokeWidth="0.8"
                          />
                        );
                      })}
                      {vehiclePin && (
                        <>
                          <circle cx={vehiclePin.x} cy={vehiclePin.y} r="9" fill="#326A8C" fillOpacity="0.2" stroke="#326A8C" strokeWidth="1.2" />
                          <circle cx={vehiclePin.x} cy={vehiclePin.y} r="4.5" fill="#24384B" stroke="#FFFFFF" strokeWidth="1.2" />
                        </>
                      )}
                    </svg>
                  )}
                </div>
              </article>

              <article className="col-span-12 lg:col-span-8 border border-border-standard rounded-sm overflow-hidden bg-surface">
                <header className="px-widget py-xs bg-surface-secondary border-b border-border-divider flex items-center justify-between">
                  <h2 className="font-headline text-headline-sm">سلامت برق، تغذیه و ردیاب (با منبع و زمان)</h2>
                  <span className="font-label text-label-sm text-text-secondary">
                    تازگی داده:{' '}
                    {rp?.freshnessSeconds !== null && rp?.freshnessSeconds !== undefined
                      ? `${toPersianDigits(Math.round(rp.freshnessSeconds / 60))} دقیقه قبل`
                      : 'نامشخص'}
                  </span>
                </header>
                <div className="p-sm grid grid-cols-2 sm:grid-cols-4 gap-sm">
                  {[
                    {
                      label: 'ولتاژ تغذیه خارجی',
                      src: rp?.electrical.externalVoltage,
                    },
                    {
                      label: 'ولتاژ باتری داخلی ردیاب',
                      src: rp?.electrical.internalBatteryVoltage,
                    },
                    {
                      label: 'شارژ باتری ردیاب (نه سوخت)',
                      src: rp?.electrical.trackerBatteryPct,
                    },
                    {
                      label: 'جریان شارژ باتری',
                      src: rp?.electrical.batteryCurrent,
                    },
                    {
                      label: 'سیگنال GSM',
                      src: rp?.electrical.gsmSignal,
                    },
                    {
                      label: 'وضعیت GNSS',
                      src: rp?.electrical.gnssStatus,
                    },
                    {
                      label: 'دقت PDOP / HDOP',
                      src: rp?.electrical.pdop,
                    },
                    {
                      label: 'وضعیت سوئیچ (io239)',
                      src: rp?.electrical.ignition,
                    },
                  ].map((item, idx) => (
                    <div key={idx} className="p-sm border border-border-divider bg-surface-secondary rounded-sm">
                      <div className="font-label text-label-sm text-text-secondary">{item.label}</div>
                      <div dir="ltr" className="font-code text-headline-sm font-semibold mt-xs text-text-primary">
                        {item.src && item.src.value !== null ? `${item.src.value} ${item.src.unit ?? ''}` : 'ناموجود'}
                      </div>
                      <div className="font-label text-[10px] text-text-muted mt-xs truncate">
                        {item.src?.source ?? '—'} · {item.src?.timestamp ?? 'بدون زمان'}
                      </div>
                    </div>
                  ))}
                </div>
              </article>
            </div>
          </div>
        )}

        {/* TAB 2: LOCATION & BOUNDED HISTORY */}
        {activeTab === 'location' && (
          <div role="tabpanel" className="p-widget space-y-widget">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-sm">
              <div className="p-sm border border-border-divider rounded-sm bg-surface-secondary">
                <div className="text-label-sm text-text-secondary">زمان ردیاب (dt_tracker)</div>
                <div dir="ltr" className="font-code text-body-md mt-xs">{rp?.dtTracker ?? 'ناموجود'}</div>
              </div>
              <div className="p-sm border border-border-divider rounded-sm bg-surface-secondary">
                <div className="text-label-sm text-text-secondary">زمان سرور (dt_server)</div>
                <div dir="ltr" className="font-code text-body-md mt-xs">{rp?.dtServer ?? 'ناموجود'}</div>
              </div>
              <div className="p-sm border border-border-divider rounded-sm bg-surface-secondary">
                <div className="text-label-sm text-text-secondary">ارتفاع از سطح دریا (altitude)</div>
                <div dir="ltr" className="font-code text-body-md mt-xs">
                  {rp?.altitude !== null && rp?.altitude !== undefined ? `${rp.altitude} m` : 'ناموجود'}
                </div>
              </div>
              <div className="p-sm border border-border-divider rounded-sm bg-surface-secondary">
                <div className="text-label-sm text-text-secondary">اعتبار موقعیت (loc_valid)</div>
                <div className="font-label text-body-md mt-xs">
                  {rp?.locValid ? 'معتبر (Valid)' : 'نامعتبر / صفر'}
                </div>
              </div>
            </div>

            <div className="p-md border border-border-standard rounded-sm bg-surface-secondary/50 font-body text-body-md space-y-xs">
              <div className="font-headline text-headline-sm">وضعیت بازیابی سوابق تاریخی (OBJECT_GET_MESSAGES)</div>
              <p className="text-text-secondary">
                {radpooState?.historyStatus.lastMessage ??
                  'تست بازه تاریخی هنوز انجام نشده است. از بخش یکپارچه‌سازی RADPOO می‌توان با آخرین dt_tracker آزمایش کرد.'}
              </p>
            </div>
          </div>
        )}

        {activeTab === 'location' && <div className="px-widget pb-widget"><VehicleHistoryRecords key={vehicle.id} vehicleId={vehicle.id} /></div>}

        {activeTab === 'inspection3d' && <VehicleInspector key={vehicle.id} vehicle={vehicle} />}

        {/* TAB 3: RADPOO PARAMETERS & UNSUPPORTED MATRIX */}
        {activeTab === 'sensors' && (
          <div role="tabpanel" className="p-widget space-y-widget">
            <h2 className="font-headline text-headline-md">پارامترهای خام مشاهده‌شده برای {vehicle.code}</h2>
            {!rp || Object.keys(rp.rawParamsSummary).length === 0 ? (
              <div className="p-md border border-border-divider rounded-sm text-text-secondary">
                هیچ پارامتر تله‌متری از آخرین پاسخ RADPOO برای این خودرو ثبت نشده است.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-sm">
                {Object.entries(rp.rawParamsSummary).map(([k, v]) => {
                  const dictEntry = radpooState?.parameters.find((p) => p.key === k);
                  return (
                    <div key={k} className="p-sm border border-border-standard rounded-sm bg-surface-secondary">
                      <div dir="ltr" className="font-code text-code-xs text-primary font-semibold">{k}</div>
                      <div dir="ltr" className="font-code text-headline-sm mt-xs">{v !== null ? String(v) : 'null'}</div>
                      <div className="font-label text-[10px] text-text-secondary mt-xs">
                        {dictEntry?.candidateDefinition ?? 'تاییدنشده'}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="p-sm border border-warning/40 bg-warning-container/30 rounded-sm font-label text-label-sm text-on-warning-container">
              سنسورهای CANbus / ECU (دور موتور RPM، دمای آب موتور، فشار روغن، فشار ریل سوخت و کد خطای ECU) در داده‌های فعلی RADPOO پشتیبانی و تایید نشده‌اند (مقدار: ناموجود).
            </div>
          </div>
        )}

        {/* TAB 4: OPERATIONS & ODOMETER / ENGINE HOURS */}
        {activeTab === 'operations' && (
          <div role="tabpanel" className="p-widget space-y-widget">
            <h2 className="font-headline text-headline-md">مسافت‌شمار و ساعت کارکرد (همراه وضعیت تایید واحد)</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-sm">
              <div className="p-sm border border-border-standard rounded-sm bg-surface-secondary">
                <div className="text-text-secondary text-label-sm">odometer موجودی</div>
                <div dir="ltr" className="font-code text-kpi-value mt-xs">
                  {rp?.odometerKmNormalized !== null && rp?.odometerKmNormalized !== undefined
                    ? `${rp.odometerKmNormalized} km`
                    : rp?.odometerRaw !== null && rp?.odometerRaw !== undefined
                    ? `${rp.odometerRaw} (واحد تاییدنشده)`
                    : 'ناموجود'}
                </div>
              </div>
              <div className="p-sm border border-border-standard rounded-sm bg-surface-secondary">
                <div className="text-text-secondary text-label-sm">engine_hours موجودی</div>
                <div dir="ltr" className="font-code text-kpi-value mt-xs">
                  {rp?.engineHoursNormalized !== null && rp?.engineHoursNormalized !== undefined
                    ? `${rp.engineHoursNormalized} h`
                    : rp?.engineHoursRaw !== null && rp?.engineHoursRaw !== undefined
                    ? `${rp.engineHoursRaw} (واحد تاییدنشده)`
                    : 'ناموجود'}
                </div>
              </div>
              <div className="p-sm border border-border-standard rounded-sm bg-surface-secondary">
                <div className="text-text-secondary text-label-sm">پارامتر io16 (Total Odometer)</div>
                <div dir="ltr" className="font-code text-kpi-value mt-xs">
                  {rp?.io16KmNormalized !== null && rp?.io16KmNormalized !== undefined
                    ? `${rp.io16KmNormalized} km`
                    : rp?.io16Raw !== null && rp?.io16Raw !== undefined
                    ? `${rp.io16Raw} (مقیاس تاییدنشده)`
                    : 'ناموجود'}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: FUEL (EXPLICITLY DISABLED) */}
        {activeTab === 'fuel' && (
          <div role="tabpanel" className="p-widget space-y-sm">
            <div className="p-md border border-warning/40 bg-warning-container/40 rounded-sm flex items-start gap-sm">
              <AlertTriangle className="w-5 h-5 text-warning shrink-0 mt-0.5" />
              <div className="space-y-xs">
                <div className="font-headline text-headline-sm">ماژول سطح و مصرف سوخت غیرفعال است</div>
                <p className="font-body text-body-md text-text-secondary">
                  بر اساس ممیزی فنی RADPOO، هیچ سنسور سطح یا مصرف سوخت کالیبره‌شده‌ای برای این
                  ناوگان تایید نشده است. پارامتر <code className="font-code">io113</code> مربوط به
                  شارژ باتری داخلی ردیاب است و <code className="font-code">io9</code> بدون نصب
                  سنسور و کالیبراسیون رسمی نباید به‌عنوان سطح سوخت تفسیر شود.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* TAB 6: SAFETY, SECURITY & ALERTS */}
        {activeTab === 'alerts' && (
          <div role="tabpanel" className="p-widget space-y-widget">
            <h2 className="font-headline text-headline-md">
              هشدارهای سلامت، رفتار راننده و رویدادهای امنیتی ردیاب ({vehicle.code})
            </h2>
            <div className="border border-border-standard rounded-sm divide-y divide-border-divider">
              {vehicleAlerts.length === 0 ? (
                <div className="p-md text-text-secondary">
                  هیچ هشدار فعال یا رویداد تاییدشده‌ای برای این خودرو ثبت نشده است.
                </div>
              ) : (
                vehicleAlerts.map((a) => (
                  <div key={a.id} className="p-sm flex flex-wrap items-center justify-between gap-sm">
                    <div className="space-y-0.5">
                      <div className="font-label text-label-md text-critical flex items-center gap-xs">
                        <ShieldAlert className="w-4 h-4 shrink-0" />
                        <span>{a.title}</span>
                      </div>
                      <div className="font-body text-label-sm text-text-secondary">
                        {a.description} · زمان: {a.time}
                      </div>
                    </div>
                    {a.status !== 'بررسی‌شده' && (
                      <button
                        type="button"
                        onClick={() => onAcknowledgeAlert(a.id)}
                        className="px-sm py-xs rounded-sm bg-primary-action text-on-primary-action font-label text-label-sm cursor-pointer"
                      >
                        تایید پیگیری
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* TAB 7: PREVENTIVE MAINTENANCE */}
        {activeTab === 'maintenance' && (
          <div role="tabpanel" className="p-widget space-y-widget">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-headline-md">برنامه‌های نگهداری پیشگیرانه و تعمیرات واقعی</h2>
              <button
                type="button"
                onClick={onOpenService}
                className="px-sm py-xs rounded-sm bg-primary-action text-on-primary-action font-label text-label-sm cursor-pointer"
              >
                + ثبت دستور کار جدید
              </button>
            </div>
            {vehicleSchedules.length === 0 && vehicleMaintRecords.length === 0 ? (
              <div className="p-md border border-border-divider rounded-sm text-text-secondary">
                هیچ رکورد تعمیر یا برنامه نگهداری پیشگیرانه برای این خودرو ثبت نشده است.
              </div>
            ) : (
              <div className="border border-border-standard rounded-sm overflow-x-auto">
                <table className="w-full border-collapse text-right">
                  <thead className="bg-surface-table-header border-b border-border-standard">
                    <tr className="h-[34px]">
                      <th className="px-widget py-xs font-label text-label-md">عنوان</th>
                      <th className="px-widget py-xs font-label text-label-md">معیار / نوع</th>
                      <th className="px-widget py-xs font-label text-label-md">هدف / سررسید</th>
                      <th className="px-widget py-xs font-label text-label-md">هزینه (تومان)</th>
                      <th className="px-widget py-xs font-label text-label-md">وضعیت</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-divider">
                    {vehicleSchedules.map((s) => (
                      <tr key={s.id} className="h-[34px]">
                        <td className="px-widget py-xs">{s.title}</td>
                        <td className="px-widget py-xs">{s.scheduleType}</td>
                        <td dir="ltr" className="px-widget py-xs font-code text-code-xs text-right">
                          {s.dueDate ?? s.dueMetricValue ?? s.intervalValue}
                        </td>
                        <td className="px-widget py-xs tabular-nums">
                          {s.costToman !== null ? formatPersianNumber(s.costToman) : '—'}
                        </td>
                        <td className="px-widget py-xs font-label text-primary">{s.status}</td>
                      </tr>
                    ))}
                    {vehicleMaintRecords.map((rec) => (
                      <tr key={rec.id} className="h-[34px]">
                        <td className="px-widget py-xs">{rec.title}</td>
                        <td className="px-widget py-xs">{rec.type === 'breakdown' ? 'خرابی' : 'سرویس'}</td>
                        <td dir="ltr" className="px-widget py-xs font-code text-code-xs text-right">
                          {rec.date}
                        </td>
                        <td className="px-widget py-xs">—</td>
                        <td className="px-widget py-xs font-label text-success">{rec.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 8: EXPLICIT DRIVER ASSIGNMENT */}
        {activeTab === 'drivers' && (
          <div role="tabpanel" className="p-widget space-y-widget">
            <h2 className="font-headline text-headline-md">مدیریت تخصیص راننده به خودرو</h2>
            <p className="font-body text-label-sm text-text-secondary">
              رویدادهای رفتار رانندگی تا زمانی که تخصیص معتبر راننده به این خودرو ثبت نشود، به هیچ
              راننده‌ای منتسب نخواهند شد.
            </p>
            <div className="flex flex-wrap items-center gap-sm max-w-lg">
              <input
                type="text"
                placeholder="نام و نام خانوادگی راننده..."
                value={driverDraft}
                onChange={(e) => setDriverDraft(e.target.value)}
                className="flex-1 h-[34px] px-sm rounded-sm border border-border-input bg-surface text-body-md"
              />
              <button
                type="button"
                onClick={async () => {
                  await onAssignDriver?.(vehicle.id, driverDraft.trim() || null);
                  onNotify(
                    driverDraft.trim()
                      ? `راننده «${driverDraft.trim()}» به ${vehicle.code} تخصیص داده شد.`
                      : `تخصیص راننده برای ${vehicle.code} پاک شد.`
                  );
                }}
                className="h-[34px] px-md rounded-sm bg-primary-action text-on-primary-action font-label text-label-md flex items-center gap-xs cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                <span>ثبت تخصیص راننده</span>
              </button>
            </div>
          </div>
        )}

        {/* TAB 9: ACTUAL RECORDED COSTS */}
        {activeTab === 'costs' && (
          <div role="tabpanel" className="p-widget space-y-widget">
            <h2 className="font-headline text-headline-md">هزینه‌های ثبت‌شده واقعی ({vehicle.code})</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-sm">
              <div className="p-sm border border-border-standard rounded-sm bg-surface-secondary">
                <div className="text-text-secondary text-label-sm">مجموع هزینه سرویس‌های PM ثبت‌شده</div>
                <div className="font-headline text-headline-md mt-xs tabular-nums">
                  {totalScheduledCost > 0
                    ? `${formatPersianNumber(totalScheduledCost)} تومان`
                    : 'هزینه‌ای ثبت نشده است'}
                </div>
              </div>
              <div className="p-sm border border-border-standard rounded-sm bg-surface-secondary">
                <div className="text-text-secondary text-label-sm">هزینه سوخت و کارکرد</div>
                <div className="font-body text-body-md text-text-secondary mt-xs">
                  غیرفعال — تا زمان تایید داده‌های کالیبره سوخت محاسبه نمی‌شود.
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 10: PRIVACY & ACCESS RESTRICTION */}
        {activeTab === 'documents' && (
          <div role="tabpanel" className="p-widget space-y-widget">
            <h2 className="font-headline text-headline-md">وضعیت حریم خصوصی و دسترسی شناسه‌های دستگاه</h2>
            <div className="border border-border-standard rounded-sm divide-y divide-border-divider">
              {[
                { label: 'IMEI دستگاه', value: `${rp?.maskedImei ?? '—'} (دسترسی محدود در سرور)` },
                { label: 'شماره سیم‌کارت اول (sim_number)', value: rp?.hasSim1 ? 'موجود و محافظت‌شده در سرور' : 'ثبت‌نشده' },
                { label: 'شماره سیم‌کارت دوم (sim2_number)', value: rp?.hasSim2 ? 'موجود و محافظت‌شده در سرور' : 'ثبت‌نشده' },
                { label: 'شماره شاسی (VIN)', value: rp?.hasVin ? 'موجود و محافظت‌شده در سرور' : 'ثبت‌نشده' },
              ].map((row, idx) => (
                <div key={idx} className="p-sm flex items-center justify-between text-body-md">
                  <span className="flex items-center gap-xs font-label">
                    <FileText className="w-4 h-4 text-primary-action" />
                    {row.label}
                  </span>
                  <span className="text-text-secondary">{row.value}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </main>
  );
};
