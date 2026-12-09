import React, { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BellRing,
  Download,
  Edit3,
  FileText,
  Gauge,
  Map as MapIcon,
  Truck,
  Wrench,
} from 'lucide-react';
import {
  exportRowsToCsv,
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

interface Vehicle360ProfileProps {
  vehicle: Vehicle;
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
}

const TABS = [
  { id: 'overview', label: 'نمای کلی' },
  { id: 'location', label: 'موقعیت و تردد' },
  { id: 'sensors', label: 'اطلاعات سنسورها' },
  { id: 'operations', label: 'عملکرد عملیاتی' },
  { id: 'fuel', label: 'سوخت' },
  { id: 'alerts', label: 'هشدارها و تخلفات' },
  { id: 'maintenance', label: 'نگهداری و تعمیرات' },
  { id: 'drivers', label: 'رانندگان و تخصیص‌ها' },
  { id: 'costs', label: 'هزینه‌ها' },
  { id: 'documents', label: 'مستندات' },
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
}) => {
  const [imgError, setImgError] = useState(false);

  const vehicleAlerts = alerts.filter((a) => a.vehicleCode === vehicle.code);
  const vehicleMaintRecords = maintenanceRecords.filter(
    (r) => r.vehicleCode === vehicle.code
  );

  const fuelPct = Math.round(
    (vehicle.telemetry.fuelLevelLiters / vehicle.telemetry.fuelCapacityLiters) * 100
  );

  const statusBadge = (() => {
    switch (vehicle.status) {
      case 'moving':
        return {
          bg: 'bg-success-container text-on-success-container',
          dot: 'bg-success',
          label: 'در حال حرکت',
        };
      case 'stopped':
        return {
          bg: 'bg-warning-container text-on-warning-container',
          dot: 'bg-warning',
          label: 'متوقف',
        };
      case 'idling':
        return {
          bg: 'bg-idling-container text-on-idling-container',
          dot: 'bg-idling',
          label: 'کارکرد درجا',
        };
      case 'offline':
        return {
          bg: 'bg-surface-table-header text-text-secondary',
          dot: 'bg-offline',
          label: 'آفلاین',
        };
      default:
        return {
          bg: 'bg-surface-table-header text-text-secondary',
          dot: 'bg-unknown',
          label: 'نامشخص',
        };
    }
  })();

  const timelineColor = (cat: string) => {
    switch (cat) {
      case 'moving':
        return 'bg-success';
      case 'stopped':
        return 'bg-warning';
      case 'idling':
        return 'bg-idling';
      case 'offline':
        return 'bg-offline';
      default:
        return 'bg-primary-action';
    }
  };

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
  const westBwPts = PORT_GEO_FEATURES.westBreakwater
    .map(([la, ln]) => {
      const p = toMiniSvg(la, ln);
      return `${p.x},${p.y}`;
    })
    .join(' ');
  const eastBwPts = PORT_GEO_FEATURES.eastBreakwater
    .map(([la, ln]) => {
      const p = toMiniSvg(la, ln);
      return `${p.x},${p.y}`;
    })
    .join(' ');
  const vehicleRoutePts = vehicle.geoRoute
    .map(([la, ln]) => {
      const p = toMiniSvg(la, ln);
      return `${p.x},${p.y}`;
    })
    .join(' ');
  const vehiclePin = toMiniSvg(vehicle.lat, vehicle.lng);

  return (
    <main className="flex-1 min-w-0 p-lg space-y-md">
      {/* Breadcrumb + Quick Vehicle Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-sm">
        <nav
          aria-label="مسیر صفحه"
          className="flex items-center gap-xs font-label text-label-sm text-text-secondary"
        >
          <button
            type="button"
            onClick={() => onNavigate('executive')}
            className="hover:text-primary-action cursor-pointer"
          >
            مدیریت ناوگان
          </button>
          <span>/</span>
          <button
            type="button"
            onClick={() => onNavigate('live')}
            className="hover:text-primary-action cursor-pointer"
          >
            کشنده‌ها
          </button>
          <span>/</span>
          <span dir="ltr" className="font-code text-text-primary">
            {vehicle.code}
          </span>
        </nav>

        <div className="flex items-center gap-xs">
          <span className="font-label text-label-sm text-text-secondary">
            تغییر کشنده فعال:
          </span>
          <select
            aria-label="انتخاب کشنده"
            value={vehicle.id}
            onChange={(e) => onSelectVehicle(e.target.value)}
            className="h-[26px] px-sm py-0 rounded-sm border border-border-input bg-surface font-code text-code-xs text-text-primary focus:border-border-focus focus:outline-none"
          >
            {allVehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {v.code} — {v.contractorName}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 16. HEADER SUMMARY RECORD BAR */}
      <section
        aria-label="خلاصه پرونده کشنده"
        className="bg-surface border border-border-standard rounded-sm p-widget"
      >
        <div className="flex flex-wrap items-start justify-between gap-md">
          {/* Vehicle Thumbnail & Core Identity */}
          <div className="flex items-start gap-md">
            {!imgError ? (
              <img
                src={TRACTOR_IMAGE_URL}
                alt={`تصویر کشنده ${vehicle.code}`}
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
                <h1 className="font-headline text-headline-lg text-text-primary text-balance">
                  پرونده جامع کشنده —{' '}
                  <span dir="ltr" className="font-code text-primary">
                    {vehicle.code}
                  </span>
                </h1>
                <span className="text-border-standard">·</span>
                <span className="inline-flex items-center gap-xs font-label text-label-sm text-text-primary">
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
                      <AlertCircle className="w-[14px] h-[14px]" aria-hidden="true" />
                      ۱ هشدار بحرانی (نیازمند بررسی فنی)
                    </span>
                  </>
                )}
              </div>

              {/* Key Attributes Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-lg gap-y-xs font-body text-body-md pt-xs">
                <div>
                  <span className="text-text-secondary">مدل:</span>{' '}
                  <span dir="ltr" className="font-code">
                    {vehicle.model}
                  </span>
                </div>
                <div>
                  <span className="text-text-secondary">پیمانکار:</span>{' '}
                  {vehicle.contractorName}
                </div>
                <div>
                  <span className="text-text-secondary">راننده فعلی:</span>{' '}
                  {vehicle.driverName}
                </div>
                <div>
                  <span className="text-text-secondary">آمادگی فنی:</span>{' '}
                  <span
                    className={`font-label ${
                      vehicle.technicalReadiness === 'آماده‌به‌کار'
                        ? 'text-success'
                        : 'text-warning'
                    }`}
                  >
                    {vehicle.technicalReadiness}
                  </span>
                </div>
                <div>
                  <span className="text-text-secondary">پلاک:</span> {vehicle.plate}
                </div>
                <div>
                  <span className="text-text-secondary">منطقه فعلی:</span>{' '}
                  {vehicle.currentZoneName}
                </div>
                <div>
                  <span className="text-text-secondary">آخرین GPS:</span>{' '}
                  <span dir="ltr" className="font-code tabular-nums">
                    {vehicle.lastUpdateDateTime}
                  </span>
                </div>
                <div>
                  <span className="text-text-secondary">ردیاب:</span>{' '}
                  <span dir="ltr" className="font-code">
                    {vehicle.trackerId}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Header Actions */}
          <div className="flex flex-wrap items-center gap-toolbar">
            <button
              type="button"
              onClick={onOpenEdit}
              className="inline-flex items-center gap-toolbar h-[30px] px-widget rounded-sm bg-surface text-text-primary border border-border-input hover:bg-surface-hover cursor-pointer"
            >
              <Edit3 className="w-[15px] h-[15px] text-primary-action" aria-hidden="true" />
              <span className="font-label text-label-md whitespace-nowrap">ویرایش</span>
            </button>
            <button
              type="button"
              onClick={() =>
                onNavigate('telemetry', {
                  vehicleId: vehicle.id,
                  navId: 'mod:telemetry',
                })
              }
              className="inline-flex items-center gap-toolbar h-[30px] px-widget rounded-sm bg-surface text-text-primary border border-border-input hover:bg-surface-hover cursor-pointer"
            >
              <Gauge className="w-[15px] h-[15px] text-primary-action" aria-hidden="true" />
              <span className="font-label text-label-md whitespace-nowrap">گیج‌های زنده</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('live', { vehicleId: vehicle.id })}
              className="inline-flex items-center gap-toolbar h-[30px] px-widget rounded-sm bg-surface text-text-primary border border-border-input hover:bg-surface-hover cursor-pointer"
            >
              <MapIcon className="w-[15px] h-[15px] text-primary-action" aria-hidden="true" />
              <span className="font-label text-label-md whitespace-nowrap">نمایش روی نقشه</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeTab('alerts')}
              className="inline-flex items-center gap-toolbar h-[30px] px-widget rounded-sm bg-surface text-text-primary border border-border-input hover:bg-surface-hover cursor-pointer"
            >
              <BellRing className="w-[15px] h-[15px] text-critical" aria-hidden="true" />
              <span className="font-label text-label-md whitespace-nowrap">مشاهده رویدادها</span>
            </button>
            <button
              type="button"
              onClick={onOpenBreakdown}
              className="inline-flex items-center gap-toolbar h-[30px] px-widget rounded-sm bg-surface text-text-primary border border-border-input hover:bg-surface-hover cursor-pointer"
            >
              <AlertTriangle className="w-[15px] h-[15px] text-warning" aria-hidden="true" />
              <span className="font-label text-label-md whitespace-nowrap">ثبت خرابی</span>
            </button>
            <button
              type="button"
              onClick={onOpenService}
              className="inline-flex items-center gap-toolbar h-[30px] px-widget rounded-sm bg-primary-action text-on-primary-action hover:bg-primary-hover cursor-pointer"
            >
              <Wrench className="w-[15px] h-[15px]" aria-hidden="true" />
              <span className="font-label text-label-md whitespace-nowrap">ثبت سرویس</span>
            </button>
          </div>
        </div>
      </section>

      {/* 10 HORIZONTAL TABS */}
      <div className="bg-surface border border-border-standard rounded-sm">
        <div
          role="tablist"
          aria-label="بخش‌های پرونده خودرو"
          className="flex items-center gap-xs px-widget bg-surface-secondary border-b border-border-standard overflow-x-auto"
        >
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

        {/* TAB 1: OVERVIEW */}
        {activeTab === 'overview' && (
          <div role="tabpanel" className="p-widget space-y-widget">
            {/* TOP ROW: Mini Map (4/12) + Current Sensor Summary (8/12) */}
            <div className="grid grid-cols-12 gap-widget">
              <article className="col-span-12 lg:col-span-4 border border-border-standard rounded-sm overflow-hidden bg-surface">
                <header className="px-widget py-xs bg-surface-secondary border-b border-border-divider flex items-center justify-between">
                  <h2 className="font-headline text-headline-sm text-text-primary">
                    موقعیت فعلی در اسکله شهید رجایی
                  </h2>
                  <span dir="ltr" className="font-code text-code-xs text-text-secondary">
                    {vehicle.lat.toFixed(4)}, {vehicle.lng.toFixed(4)}
                  </span>
                </header>
                <div className="p-xs">
                  <svg
                    viewBox="0 0 340 182"
                    className="w-full h-[182px] bg-[#E9EDF1] rounded-sm border border-border-divider"
                    role="img"
                    aria-label={`موقعیت کشنده ${vehicle.code} در ${vehicle.currentZoneName}`}
                  >
                    {/* Persian Gulf Water (South) */}
                    <rect x="0" y="92" width="340" height="90" fill="#CFE2F2" />
                    {/* Port Terminal Land Mass & Piers */}
                    <rect x="0" y="0" width="340" height="92" fill="#F2F4F7" />
                    <polygon points={westBwPts} fill="none" stroke="#8B95A1" strokeWidth="4" strokeLinecap="round" />
                    <polygon points={eastBwPts} fill="none" stroke="#8B95A1" strokeWidth="4" strokeLinecap="round" />
                    <polygon points={basin2Pts} fill="#BBD6EC" stroke="#648BAE" strokeWidth="1" />
                    <polygon points={basin1Pts} fill="#BBD6EC" stroke="#648BAE" strokeWidth="1" />
                    <text x="88" y="120" textAnchor="middle" fill="#244E73" fontFamily="Vazirmatn" fontSize="8">
                      حوضچه ۲ (فاز ۲)
                    </text>
                    <text x="195" y="120" textAnchor="middle" fill="#244E73" fontFamily="Vazirmatn" fontSize="8">
                      حوضچه ۱ (فاز ۱)
                    </text>

                    {/* Geo-referenced Terminal Zones */}
                    {TERMINAL_ZONES.map((z) => {
                      const sw = toMiniSvg(z.geoBounds[0][0], z.geoBounds[0][1]);
                      const ne = toMiniSvg(z.geoBounds[1][0], z.geoBounds[1][1]);
                      const rx = Math.min(sw.x, ne.x);
                      const ry = Math.min(sw.y, ne.y);
                      const rw = Math.abs(ne.x - sw.x);
                      const rh = Math.abs(ne.y - sw.y);
                      const isActiveZone = z.id === vehicle.currentZoneId;
                      return (
                        <rect
                          key={z.id}
                          x={rx}
                          y={ry}
                          width={rw}
                          height={rh}
                          rx="2"
                          fill={isActiveZone ? '#DCEAF5' : '#FFFFFF'}
                          fillOpacity={isActiveZone ? 0.95 : 0.75}
                          stroke={isActiveZone ? '#326A8C' : '#CBD3DC'}
                          strokeWidth={isActiveZone ? 1.4 : 0.8}
                        />
                      );
                    })}

                    {/* Port Arterial Roads */}
                    {PORT_GEO_FEATURES.mainRoads.map((rd, idx) => {
                      const p1 = toMiniSvg(rd[0][0], rd[0][1]);
                      const p2 = toMiniSvg(rd[1][0], rd[1][1]);
                      return (
                        <line
                          key={idx}
                          x1={p1.x}
                          y1={p1.y}
                          x2={p2.x}
                          y2={p2.y}
                          stroke="#D5DCE4"
                          strokeWidth="2"
                        />
                      );
                    })}

                    {/* Vehicle Live Route */}
                    {vehicleRoutePts && (
                      <polyline
                        points={vehicleRoutePts}
                        fill="none"
                        stroke="#326A8C"
                        strokeWidth="2"
                        strokeDasharray="4 2.5"
                      />
                    )}

                    {/* Current Vehicle Geo Pin */}
                    <circle
                      cx={vehiclePin.x}
                      cy={vehiclePin.y}
                      r="9"
                      fill={vehicle.hasCriticalAlert ? '#C62828' : '#326A8C'}
                      fillOpacity="0.2"
                      stroke={vehicle.hasCriticalAlert ? '#C62828' : '#326A8C'}
                      strokeWidth="1.2"
                    />
                    <circle
                      cx={vehiclePin.x}
                      cy={vehiclePin.y}
                      r="4"
                      fill={vehicle.hasCriticalAlert ? '#C62828' : '#24384B'}
                      stroke="#FFFFFF"
                      strokeWidth="1.2"
                    />
                    <rect x="6" y="6" width="128" height="18" rx="2" fill="#FFFFFF" fillOpacity="0.88" stroke="#DCE1E6" strokeWidth="0.8" />
                    <text x="70" y="18" textAnchor="middle" fill="#263442" fontFamily="Vazirmatn" fontSize="8.5" fontWeight="600">
                      {vehicle.currentZoneName}
                    </text>
                  </svg>
                </div>
              </article>

              <article className="col-span-12 lg:col-span-8 border border-border-standard rounded-sm overflow-hidden bg-surface">
                <header className="px-widget py-xs bg-surface-secondary border-b border-border-divider flex items-center justify-between">
                  <h2 className="font-headline text-headline-sm text-text-primary">
                    خلاصه وضعیت سنسورها (زنده)
                  </h2>
                  <span className="font-label text-label-sm text-text-secondary">
                    آخرین به‌روزرسانی:{' '}
                    <span dir="ltr" className="font-code">
                      {vehicle.lastUpdateDateTime.split(' ')[1]}
                    </span>
                  </span>
                </header>
                <div className="p-sm grid grid-cols-2 sm:grid-cols-4 gap-sm">
                  <div
                    className={`p-sm border rounded-sm ${
                      vehicle.telemetry.oilPressureBar > 0 &&
                      vehicle.telemetry.oilPressureBar < 1.5
                        ? 'border-critical/40 bg-critical-container/30'
                        : 'border-border-divider bg-surface-secondary'
                    }`}
                  >
                    <div className="font-label text-label-sm text-text-secondary">
                      فشار روغن موتور
                    </div>
                    <div
                      dir="ltr"
                      className={`font-code text-headline-md font-semibold mt-xs ${
                        vehicle.telemetry.oilPressureBar > 0 &&
                        vehicle.telemetry.oilPressureBar < 1.5
                          ? 'text-critical'
                          : 'text-text-primary'
                      }`}
                    >
                      {vehicle.telemetry.oilPressureBar} bar
                    </div>
                    <div
                      className={`font-label text-label-sm mt-xs ${
                        vehicle.telemetry.oilPressureBar > 0 &&
                        vehicle.telemetry.oilPressureBar < 1.5
                          ? 'text-on-critical-container'
                          : 'text-success'
                      }`}
                    >
                      {vehicle.telemetry.oilPressureBar > 0 &&
                      vehicle.telemetry.oilPressureBar < 1.5
                        ? 'نیازمند بررسی فنی'
                        : 'در محدوده عادی'}
                    </div>
                  </div>

                  <div
                    className={`p-sm border rounded-sm ${
                      vehicle.telemetry.coolantTempC >= 93
                        ? 'border-warning/40 bg-warning-container/30'
                        : 'border-border-divider bg-surface-secondary'
                    }`}
                  >
                    <div className="font-label text-label-sm text-text-secondary">
                      حرارت آب موتور
                    </div>
                    <div dir="ltr" className="font-code text-headline-md text-text-primary font-semibold mt-xs">
                      {vehicle.telemetry.coolantTempC} °C
                    </div>
                    <div
                      className={`font-label text-label-sm mt-xs ${
                        vehicle.telemetry.coolantTempC >= 93
                          ? 'text-on-warning-container'
                          : 'text-success'
                      }`}
                    >
                      {vehicle.telemetry.coolantTempC >= 93
                        ? 'نزدیک آستانه هشدار'
                        : 'در محدوده عادی'}
                    </div>
                  </div>

                  <div className="p-sm border border-border-divider bg-surface-secondary rounded-sm">
                    <div className="font-label text-label-sm text-text-secondary">
                      دمای روغن گیربکس
                    </div>
                    <div dir="ltr" className="font-code text-headline-md text-text-primary font-semibold mt-xs">
                      {vehicle.telemetry.transmissionOilTempC} °C
                    </div>
                    <div className="font-label text-label-sm text-success mt-xs">
                      در محدوده عادی
                    </div>
                  </div>

                  <div className="p-sm border border-border-divider bg-surface-secondary rounded-sm">
                    <div className="font-label text-label-sm text-text-secondary">ولتاژ دینام</div>
                    <div dir="ltr" className="font-code text-headline-md text-text-primary font-semibold mt-xs">
                      {vehicle.telemetry.alternatorVoltage} V
                    </div>
                    <div className="font-label text-label-sm text-success mt-xs">شارژ پایدار</div>
                  </div>

                  <div className="p-sm border border-border-divider bg-surface-secondary rounded-sm">
                    <div className="font-label text-label-sm text-text-secondary">
                      فشار ریل سوخت
                    </div>
                    <div dir="ltr" className="font-code text-headline-md text-text-primary font-semibold mt-xs">
                      {vehicle.telemetry.fuelRailPressureBar.toLocaleString()} bar
                    </div>
                    <div className="font-label text-label-sm text-text-secondary mt-xs">عادی</div>
                  </div>

                  <div className="p-sm border border-border-divider bg-surface-secondary rounded-sm">
                    <div className="font-label text-label-sm text-text-secondary">
                      میزان سوخت مخزن
                    </div>
                    <div dir="ltr" className="font-code text-headline-md text-text-primary font-semibold mt-xs">
                      {vehicle.telemetry.fuelLevelLiters} L ({fuelPct}%)
                    </div>
                    <div className="font-label text-label-sm text-text-secondary mt-xs">
                      ظرفیت کل: {toPersianDigits(vehicle.telemetry.fuelCapacityLiters)} لیتر
                    </div>
                  </div>

                  <div className="p-sm border border-border-divider bg-surface-secondary rounded-sm">
                    <div className="font-label text-label-sm text-text-secondary">
                      ساعت کارکرد موتور
                    </div>
                    <div dir="ltr" className="font-code text-headline-md text-text-primary font-semibold mt-xs">
                      {vehicle.telemetry.engineHours.toLocaleString()} h
                    </div>
                    <div className="font-label text-label-sm text-text-secondary mt-xs">
                      ۱۸۰ ساعت تا PM
                    </div>
                  </div>

                  <div className="p-sm border border-border-divider bg-surface-secondary rounded-sm">
                    <div className="font-label text-label-sm text-text-secondary">مسافت‌شمار کل</div>
                    <div dir="ltr" className="font-code text-headline-md text-text-primary font-semibold mt-xs">
                      {vehicle.telemetry.odometerKm.toLocaleString()} km
                    </div>
                    <div className="font-label text-label-sm text-text-secondary mt-xs">
                      امروز: {vehicle.telemetry.todayDistanceKm} km
                    </div>
                  </div>
                </div>
              </article>
            </div>

            {/* TODAY'S ACTIVITY TIMELINE */}
            <article className="border border-border-standard rounded-sm overflow-hidden bg-surface">
              <header className="px-widget py-xs bg-surface-secondary border-b border-border-divider flex flex-wrap items-center justify-between gap-sm">
                <h2 className="font-headline text-headline-sm text-text-primary">
                  نوار زمانی فعالیت‌های امروز (۰۶:۰۰ تا ۱۴:۳۰)
                </h2>
                <div className="flex flex-wrap items-center gap-md font-label text-label-sm">
                  <span className="flex items-center gap-xs">
                    <span className="w-2.5 h-2.5 rounded-sm bg-success" />
                    در حال حرکت (۵س ۴۸د)
                  </span>
                  <span className="flex items-center gap-xs">
                    <span className="w-2.5 h-2.5 rounded-sm bg-warning" />
                    توقف (۱س ۱۰د)
                  </span>
                  <span className="flex items-center gap-xs">
                    <span className="w-2.5 h-2.5 rounded-sm bg-idling" />
                    کارکرد درجا (۱س ۱۲د)
                  </span>
                  <span className="flex items-center gap-xs">
                    <span className="w-2.5 h-2.5 rounded-sm bg-offline" />
                    قطع ارتباط (۱۰د)
                  </span>
                  <span className="flex items-center gap-xs">
                    <span className="w-2.5 h-2.5 rounded-sm bg-primary-action" />
                    تعمیرات (۱۰د)
                  </span>
                </div>
              </header>
              <div className="p-widget">
                <div className="h-[22px] w-full rounded-sm overflow-hidden flex border border-border-standard">
                  {vehicle.timeline.map((seg, i) => (
                    <div
                      key={i}
                      className={timelineColor(seg.category)}
                      style={{ width: `${seg.widthPct}%` }}
                      title={`${seg.label}: ${seg.timeRange}`}
                    />
                  ))}
                </div>
                <div dir="ltr" className="flex justify-between font-code text-code-xs text-text-secondary mt-xs">
                  <span>06:00</span>
                  <span>08:00</span>
                  <span>10:00</span>
                  <span>12:00</span>
                  <span>14:30</span>
                </div>
              </div>
            </article>

            {/* BOTTOM ROW: Operational KPIs + Upcoming PM + Recent Alerts + Last Repair */}
            <div className="grid grid-cols-12 gap-widget">
              <article className="col-span-12 md:col-span-3 border border-border-standard rounded-sm bg-surface overflow-hidden">
                <header className="px-widget py-xs bg-surface-secondary border-b border-border-divider">
                  <h2 className="font-headline text-headline-sm text-text-primary">
                    شاخص‌های عملیاتی امروز
                  </h2>
                </header>
                <div className="p-sm space-y-xs font-body text-body-md">
                  <div className="flex justify-between">
                    <span>جابه‌جایی کانتینر</span>
                    <span className="font-label tabular-nums">
                      {toPersianDigits(vehicle.containersMovedToday)} کانتینر
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>مسافت طی‌شده</span>
                    <span dir="ltr" className="font-code">
                      {vehicle.telemetry.todayDistanceKm} km
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>بهره‌وری زمانی</span>
                    <span className="font-label text-success tabular-nums">
                      {toPersianDigits(vehicle.timeUtilizationPct)}٪
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>مصرف سوخت امروز</span>
                    <span className="font-label tabular-nums">
                      {toPersianDigits(vehicle.fuelConsumedTodayLiters)} لیتر
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>مصرف تخمینی درجا</span>
                    <span className="font-label text-on-idling-container tabular-nums">
                      {toPersianDigits(vehicle.idleFuelTodayLiters)} لیتر
                    </span>
                  </div>
                </div>
              </article>

              <article className="col-span-12 md:col-span-3 border border-border-standard rounded-sm bg-surface overflow-hidden">
                <header className="px-widget py-xs bg-surface-secondary border-b border-border-divider">
                  <h2 className="font-headline text-headline-sm text-text-primary">
                    سرویس‌های دوره‌ای پیش‌رو (PM)
                  </h2>
                </header>
                <div className="p-sm space-y-sm font-body text-body-md">
                  {vehicle.upcomingPm.map((pm, idx) => (
                    <div
                      key={idx}
                      className={`p-xs rounded-sm border ${
                        pm.urgent
                          ? 'bg-warning-container/40 border-warning/30'
                          : 'bg-surface-secondary border-border-divider'
                      }`}
                    >
                      <div className="font-label text-label-md text-text-primary">{pm.title}</div>
                      <div
                        className={`font-label text-label-sm mt-[2px] ${
                          pm.urgent ? 'text-on-warning-container' : 'text-text-secondary'
                        }`}
                      >
                        {pm.dueInfo}
                      </div>
                    </div>
                  ))}
                </div>
              </article>

              <article className="col-span-12 md:col-span-3 border border-border-standard rounded-sm bg-surface overflow-hidden">
                <header className="px-widget py-xs bg-surface-secondary border-b border-border-divider">
                  <h2 className="font-headline text-headline-sm text-text-primary">
                    هشدارهای اخیر خودرو
                  </h2>
                </header>
                <div className="divide-y divide-border-divider font-body text-body-md">
                  {vehicleAlerts.length === 0 ? (
                    <div className="p-sm text-text-secondary">هشدار فعالی ثبت نشده است.</div>
                  ) : (
                    vehicleAlerts.slice(0, 3).map((a) => (
                      <div key={a.id} className="p-sm">
                        <div className="flex justify-between">
                          <span
                            className={`font-label ${
                              a.severity === 'critical'
                                ? 'text-critical'
                                : 'text-on-warning-container'
                            }`}
                          >
                            {a.title}
                          </span>
                          <span dir="ltr" className="font-code text-code-xs text-text-secondary">
                            {a.time}
                          </span>
                        </div>
                        <div className="font-label text-label-sm text-text-secondary mt-[2px]">
                          وضعیت: {a.status}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </article>

              <article className="col-span-12 md:col-span-3 border border-border-standard rounded-sm bg-surface overflow-hidden">
                <header className="px-widget py-xs bg-surface-secondary border-b border-border-divider">
                  <h2 className="font-headline text-headline-sm text-text-primary">
                    اطلاعات آخرین تعمیر
                  </h2>
                </header>
                <div className="p-sm space-y-xs font-body text-body-md">
                  <div className="font-label text-label-md text-text-primary">
                    {vehicleMaintRecords[0]?.title || vehicle.lastRepair.title}
                  </div>
                  <div className="flex justify-between text-text-secondary">
                    <span>تاریخ پذیرش:</span>
                    <span dir="ltr" className="font-code">
                      {vehicleMaintRecords[0]?.date || vehicle.lastRepair.date}
                    </span>
                  </div>
                  <div className="flex justify-between text-text-secondary">
                    <span>تعمیرگاه:</span>
                    <span>{vehicleMaintRecords[0]?.workshop || vehicle.lastRepair.workshop}</span>
                  </div>
                  <div className="flex justify-between text-text-secondary">
                    <span>وضعیت:</span>
                    <span className="text-success font-label">
                      {vehicleMaintRecords[0]?.status || vehicle.lastRepair.status}
                    </span>
                  </div>
                </div>
              </article>
            </div>
          </div>
        )}

        {/* TAB 2: LOCATION & TRIPS */}
        {activeTab === 'location' && (
          <div role="tabpanel" className="p-widget space-y-widget">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-headline-md">تاریخچه تردد و ورود/خروج مناطق امروز</h2>
              <button
                type="button"
                onClick={() => onNavigate('live', { vehicleId: vehicle.id })}
                className="px-sm py-xs rounded-sm bg-primary-action text-on-primary-action font-label text-label-sm cursor-pointer"
              >
                مشاهده مسیر زنده روی نقشه
              </button>
            </div>
            <div className="border border-border-standard rounded-sm overflow-x-auto">
              <table className="w-full border-collapse text-right">
                <thead className="bg-surface-table-header border-b border-border-standard">
                  <tr className="h-[34px]">
                    <th className="px-widget py-xs font-label text-label-md">ساعت</th>
                    <th className="px-widget py-xs font-label text-label-md">منطقه</th>
                    <th className="px-widget py-xs font-label text-label-md">رویداد</th>
                    <th className="px-widget py-xs font-label text-label-md">سرعت</th>
                    <th className="px-widget py-xs font-label text-label-md">مدت توقف</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-divider">
                  {[
                    { time: '14:15', zone: 'محوطه بارگیری B', event: 'توقف و کارکرد درجا در صف بارگیری', speed: '0 km/h', dur: '۱۵ دقیقه' },
                    { time: '13:35', zone: 'مسیر تردد اصلی', event: 'عبور به سمت اسکله بارگیری B', speed: '22 km/h', dur: '—' },
                    { time: '12:50', zone: 'دپوی کانتینر', event: 'تحویل کانتینر ۴۰ فوت وارداتی', speed: '0 km/h', dur: '۸ دقیقه' },
                    { time: '11:35', zone: 'تعمیرگاه مرکزی', event: 'بازدید کوتاه فشار باد ترمز', speed: '0 km/h', dur: '۱۰ دقیقه' },
                  ].map((r, i) => (
                    <tr key={i} className="h-[32px] hover:bg-surface-hover">
                      <td dir="ltr" className="px-widget py-xs font-code text-code-xs text-right">{r.time}</td>
                      <td className="px-widget py-xs">{r.zone}</td>
                      <td className="px-widget py-xs">{r.event}</td>
                      <td dir="ltr" className="px-widget py-xs font-code text-code-xs text-right">{r.speed}</td>
                      <td className="px-widget py-xs">{r.dur}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: SENSORS */}
        {activeTab === 'sensors' && (
          <div role="tabpanel" className="p-widget space-y-widget">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-headline-md">جدول کامل تله‌متری سنسورهای CAN-Bus</h2>
              <span className="font-label text-label-sm text-text-secondary">
                ردیاب: <span dir="ltr" className="font-code">{vehicle.trackerId}</span>
              </span>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-sm">
              {[
                { name: 'فشار روغن موتور', val: `${vehicle.telemetry.oilPressureBar} bar`, range: '1.5 - 5.0 bar', warn: vehicle.telemetry.oilPressureBar < 1.5 && vehicle.telemetry.oilPressureBar > 0 },
                { name: 'دمای آب موتور', val: `${vehicle.telemetry.coolantTempC} °C`, range: '80 - 92 °C', warn: vehicle.telemetry.coolantTempC >= 93 },
                { name: 'دور موتور (RPM)', val: `${vehicle.telemetry.rpm} rpm`, range: '600 - 2,100 rpm', warn: false },
                { name: 'ولتاژ باتری', val: `${vehicle.telemetry.batteryVoltage} V`, range: '24.0 - 28.5 V', warn: false },
                { name: 'دمای روغن گیربکس', val: `${vehicle.telemetry.transmissionOilTempC} °C`, range: '70 - 95 °C', warn: false },
                { name: 'فشار ریل سوخت', val: `${vehicle.telemetry.fuelRailPressureBar} bar`, range: '1,200 - 1,800 bar', warn: false },
                { name: 'تعداد ماهواره GPS', val: `${vehicle.telemetry.satellites}`, range: '>= 6', warn: false },
                { name: 'قدرت سیگنال GSM', val: `${vehicle.telemetry.signalStrengthPct}%`, range: '>= 50%', warn: false },
              ].map((s, idx) => (
                <div
                  key={idx}
                  className={`p-sm border rounded-sm ${
                    s.warn
                      ? 'border-critical/40 bg-critical-container/25'
                      : 'border-border-standard bg-surface-secondary'
                  }`}
                >
                  <div className="font-label text-label-sm text-text-secondary">{s.name}</div>
                  <div dir="ltr" className={`font-code text-headline-md font-semibold mt-xs ${s.warn ? 'text-critical' : 'text-text-primary'}`}>
                    {s.val}
                  </div>
                  <div dir="ltr" className="font-code text-code-xs text-text-muted mt-xs">
                    Nominal: {s.range}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 4: OPERATIONS */}
        {activeTab === 'operations' && (
          <div role="tabpanel" className="p-widget space-y-widget">
            <h2 className="font-headline text-headline-md">عملکرد جابه‌جایی و بهره‌وری شیفت</h2>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-sm">
              <div className="p-sm border border-border-standard rounded-sm bg-surface-secondary">
                <div className="text-text-secondary text-label-sm">تعداد کانتینر جابه‌جا شده</div>
                <div className="font-kpi text-kpi-value mt-xs tabular-nums">
                  {toPersianDigits(vehicle.containersMovedToday)}
                </div>
              </div>
              <div className="p-sm border border-border-standard rounded-sm bg-surface-secondary">
                <div className="text-text-secondary text-label-sm">بهره‌وری زمانی شیفت</div>
                <div className="font-kpi text-kpi-value text-success mt-xs tabular-nums">
                  {toPersianDigits(vehicle.timeUtilizationPct)}٪
                </div>
              </div>
              <div className="p-sm border border-border-standard rounded-sm bg-surface-secondary">
                <div className="text-text-secondary text-label-sm">مسافت پیموده‌شده امروز</div>
                <div dir="ltr" className="font-code text-kpi-value mt-xs">
                  {vehicle.telemetry.todayDistanceKm} km
                </div>
              </div>
              <div className="p-sm border border-border-standard rounded-sm bg-surface-secondary">
                <div className="text-text-secondary text-label-sm">متوسط زمان هر سیکل</div>
                <div className="font-kpi text-kpi-value mt-xs tabular-nums">۲۱ دقیقه</div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: FUEL */}
        {activeTab === 'fuel' && (
          <div role="tabpanel" className="p-widget space-y-widget">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-headline-md">تحلیل مصرف سوخت و رویدادهای سوخت‌گیری</h2>
              <button
                type="button"
                onClick={() => {
                  exportRowsToCsv(
                    `${vehicle.code}-fuel.csv`,
                    ['تاریخ', 'مقدار سوخت‌گیری (لیتر)', 'جایگاه', 'مصرف درجا'],
                    [
                      ['1405/09/16', '210', 'جایگاه سوخت مرکزی', '5.8'],
                      ['1405/09/14', '240', 'جایگاه سوخت مرکزی', '6.1'],
                    ]
                  );
                  onNotify('گزارش سوخت خودرو دانلود شد.');
                }}
                className="inline-flex items-center gap-xs px-sm py-xs rounded-sm border border-border-input font-label text-label-sm hover:bg-surface-hover cursor-pointer"
              >
                <Download className="w-[14px] h-[14px]" />
                خروجی اکسل سوخت
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-sm">
              <div className="p-sm border border-border-standard rounded-sm bg-surface-secondary">
                <div className="text-text-secondary text-label-sm">موجودی فعلی مخزن</div>
                <div dir="ltr" className="font-code text-headline-md font-semibold mt-xs">
                  {vehicle.telemetry.fuelLevelLiters} / {vehicle.telemetry.fuelCapacityLiters} L ({fuelPct}%)
                </div>
              </div>
              <div className="p-sm border border-border-standard rounded-sm bg-surface-secondary">
                <div className="text-text-secondary text-label-sm">مصرف کل امروز</div>
                <div className="font-headline text-headline-md font-semibold mt-xs tabular-nums">
                  {toPersianDigits(vehicle.fuelConsumedTodayLiters)} لیتر
                </div>
              </div>
              <div className="p-sm border border-border-standard rounded-sm bg-surface-secondary">
                <div className="text-text-secondary text-label-sm">مصرف غیرمولد (درجا)</div>
                <div className="font-headline text-headline-md font-semibold text-on-idling-container mt-xs tabular-nums">
                  {toPersianDigits(vehicle.idleFuelTodayLiters)} لیتر
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 6: ALERTS */}
        {activeTab === 'alerts' && (
          <div role="tabpanel" className="p-widget space-y-widget">
            <h2 className="font-headline text-headline-md">هشدارها و تخلفات ثبت‌شده برای {vehicle.code}</h2>
            <div className="border border-border-standard rounded-sm divide-y divide-border-divider">
              {vehicleAlerts.length === 0 ? (
                <div className="p-md text-text-secondary">هیچ هشدار فعالی برای این خودرو وجود ندارد.</div>
              ) : (
                vehicleAlerts.map((a) => (
                  <div key={a.id} className="p-sm flex flex-wrap items-center justify-between gap-sm">
                    <div>
                      <div className="font-label text-label-md text-critical">{a.title}</div>
                      <div className="font-body text-label-sm text-text-secondary">
                        {a.description} • ساعت {a.time} • وضعیت: {a.status}
                      </div>
                    </div>
                    {a.status !== 'بررسی‌شده' && (
                      <button
                        type="button"
                        onClick={() => onAcknowledgeAlert(a.id)}
                        className="px-sm py-xs rounded-sm bg-primary-action text-on-primary-action font-label text-label-sm hover:bg-primary-hover cursor-pointer"
                      >
                        تایید و ثبت پیگیری
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* TAB 7: MAINTENANCE */}
        {activeTab === 'maintenance' && (
          <div role="tabpanel" className="p-widget space-y-widget">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-headline-md">سوابق تعمیرات و سرویس‌های دوره‌ای (PM)</h2>
              <button
                type="button"
                onClick={onOpenService}
                className="px-sm py-xs rounded-sm bg-primary-action text-on-primary-action font-label text-label-sm hover:bg-primary-hover cursor-pointer"
              >
                + ثبت دستور کار جدید
              </button>
            </div>
            <div className="border border-border-standard rounded-sm overflow-x-auto">
              <table className="w-full border-collapse text-right">
                <thead className="bg-surface-table-header border-b border-border-standard">
                  <tr className="h-[34px]">
                    <th className="px-widget py-xs font-label text-label-md">شناسه</th>
                    <th className="px-widget py-xs font-label text-label-md">نوع</th>
                    <th className="px-widget py-xs font-label text-label-md">شرح اقدام</th>
                    <th className="px-widget py-xs font-label text-label-md">تعمیرگاه</th>
                    <th className="px-widget py-xs font-label text-label-md">تاریخ</th>
                    <th className="px-widget py-xs font-label text-label-md">وضعیت</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-divider">
                  {vehicleMaintRecords.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-widget py-md text-text-secondary">
                        {vehicle.lastRepair.title} — {vehicle.lastRepair.date} ({vehicle.lastRepair.status})
                      </td>
                    </tr>
                  ) : (
                    vehicleMaintRecords.map((rec) => (
                      <tr key={rec.id} className="h-[32px] hover:bg-surface-hover">
                        <td dir="ltr" className="px-widget py-xs font-code text-code-xs text-right">{rec.id}</td>
                        <td className="px-widget py-xs">{rec.type === 'breakdown' ? 'خرابی' : 'سرویس PM'}</td>
                        <td className="px-widget py-xs">{rec.title}</td>
                        <td className="px-widget py-xs text-text-secondary">{rec.workshop}</td>
                        <td dir="ltr" className="px-widget py-xs font-code text-code-xs text-right">{rec.date}</td>
                        <td className="px-widget py-xs font-label text-success">{rec.status}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 8: DRIVERS */}
        {activeTab === 'drivers' && (
          <div role="tabpanel" className="p-widget space-y-widget">
            <h2 className="font-headline text-headline-md">رانندگان تخصیص‌یافته به کشنده</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-sm">
              <div className="p-sm border border-border-standard rounded-sm bg-surface-secondary">
                <div className="font-label text-label-md text-primary">شیفت روز (فعال)</div>
                <div className="mt-xs font-headline text-headline-sm">{vehicle.driverName}</div>
                <div className="text-label-sm text-text-secondary mt-xs">
                  تلفن تماس: <span dir="ltr" className="font-code">{vehicle.driverPhone}</span> • گواهینامه پایه یک معتبر
                </div>
              </div>
              <div className="p-sm border border-border-standard rounded-sm bg-surface-secondary">
                <div className="font-label text-label-md text-text-secondary">شیفت شب</div>
                <div className="mt-xs font-headline text-headline-sm">جواد قاسمی</div>
                <div className="text-label-sm text-text-secondary mt-xs">
                  ساعت کاری: ۱۸:۰۰ تا ۰۶:۰۰ • امتیاز ایمنی: ۹۴ از ۱۰۰
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 9: COSTS */}
        {activeTab === 'costs' && (
          <div role="tabpanel" className="p-widget space-y-widget">
            <h2 className="font-headline text-headline-md">تحلیل هزینه ماه جاری کشنده {vehicle.code}</h2>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-sm">
              <div className="p-sm border border-border-standard rounded-sm bg-surface-secondary">
                <div className="text-text-secondary text-label-sm">هزینه کارکرد پیمانکار</div>
                <div className="font-headline text-headline-md mt-xs tabular-nums">۱۹.۵ میلیون تومان</div>
              </div>
              <div className="p-sm border border-border-standard rounded-sm bg-surface-secondary">
                <div className="text-text-secondary text-label-sm">هزینه سوخت مصرفی</div>
                <div className="font-headline text-headline-md mt-xs tabular-nums">۵.۴ میلیون تومان</div>
              </div>
              <div className="p-sm border border-border-standard rounded-sm bg-surface-secondary">
                <div className="text-text-secondary text-label-sm">نگهداری و قطعات</div>
                <div className="font-headline text-headline-md mt-xs tabular-nums">۳.۱ میلیون تومان</div>
              </div>
              <div className="p-sm border border-border-standard rounded-sm bg-surface-secondary">
                <div className="text-text-secondary text-label-sm">هزینه غیرمولد درجا</div>
                <div className="font-headline text-headline-md text-on-warning-container mt-xs tabular-nums">
                  {formatPersianNumber(Math.round(vehicle.idleFuelTodayLiters * 420000))} تومان
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 10: DOCUMENTS */}
        {activeTab === 'documents' && (
          <div role="tabpanel" className="p-widget space-y-widget">
            <h2 className="font-headline text-headline-md">اسناد، بیمه‌نامه و معاینه فنی خودرو</h2>
            <div className="divide-y divide-border-divider border border-border-standard rounded-sm">
              {[
                { name: 'بیمه‌نامه شخص ثالث و بدنه ناوگان ترمینال', exp: '۱۴۰۶/۰۴/۱۵', status: 'معتبر' },
                { name: 'گواهی معاینه فنی سنگین کشنده', exp: '۱۴۰۵/۱۲/۲۸', status: 'معتبر' },
                { name: 'کارت هوشمند ناوگان و مجوز تردد اسکله', exp: '۱۴۰۶/۰۸/۰۱', status: 'معتبر' },
              ].map((doc, i) => (
                <div key={i} className="p-sm flex items-center justify-between">
                  <div className="flex items-center gap-sm">
                    <FileText className="w-[16px] h-[16px] text-primary-action" />
                    <div>
                      <div className="font-label text-label-md">{doc.name}</div>
                      <div className="text-label-sm text-text-secondary">
                        اعتبار تا: {doc.exp} • وضعیت: {doc.status}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNotify(`سند «${doc.name}» برای چاپ آماده شد.`)}
                    className="px-sm py-xs rounded-sm border border-border-input font-label text-label-sm hover:bg-surface-hover cursor-pointer"
                  >
                    دریافت فایل
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </main>
  );
};
