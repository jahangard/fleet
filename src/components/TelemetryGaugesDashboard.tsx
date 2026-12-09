import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  BatteryCharging,
  Check,
  Download,
  Gauge,
  Layers,
  Pause,
  Play,
  Radio,
  SlidersHorizontal,
  Truck,
  Zap,
} from 'lucide-react';
import {
  exportRowsToCsv,
  toPersianDigits,
} from '../data/fleetData';
import { ScreenId, Vehicle, VehicleStatus } from '../types/fleet';
import type { SanitizedRadpooStatePayload } from '../types/radpoo';

interface TelemetryGaugesDashboardProps {
  vehicles: Vehicle[];
  selectedVehicleId: string;
  isLiveStreaming: boolean;
  onToggleLiveStreaming: () => void;
  onSelectVehicle: (vehicleId: string) => void;
  onNavigate: (
    screen: ScreenId,
    options?: { vehicleId?: string; vehicleTab?: string; navId?: string }
  ) => void;
  onNotify: (msg: string) => void;
  lastRefreshTime: string;
  radpooState?: SanitizedRadpooStatePayload | null;
}

type ScopeMode = 'single' | 'group' | 'custom';

interface TelemetrySample {
  time: string;
  avgSpeed: number;
  avgExtVolt: number;
  avgTrackerBat: number;
  avgGsm: number;
}

interface RadialGaugeProps {
  title: string;
  value: number | null;
  max: number;
  min?: number;
  unit: string;
  formattedValue: string;
  subtitle: string;
  statusLabel: string;
  statusTone: 'normal' | 'warning' | 'critical';
  zones: Array<{ from: number; to: number; color: string }>;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number
) {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 0 ${end.x.toFixed(
    2
  )} ${end.y.toFixed(2)}`;
}

const RadialGauge: React.FC<RadialGaugeProps> = ({
  title,
  value,
  min = 0,
  max,
  unit,
  formattedValue,
  subtitle,
  statusLabel,
  statusTone,
  zones,
}) => {
  const cx = 100;
  const cy = 96;
  const radius = 72;
  const startAngle = -125;
  const totalSweep = 250;

  const hasValue = value !== null && Number.isFinite(value);
  const clamped = hasValue ? Math.min(max, Math.max(min, value)) : min;
  const ratio = hasValue && max > min ? (clamped - min) / (max - min) : 0;
  const needleAngle = startAngle + ratio * totalSweep;

  const statusTextClass = !hasValue
    ? 'text-text-muted'
    : statusTone === 'critical'
    ? 'text-critical'
    : statusTone === 'warning'
    ? 'text-warning'
    : 'text-success';

  const activeColor = !hasValue
    ? '#9AA5B1'
    : statusTone === 'critical'
    ? '#C62828'
    : statusTone === 'warning'
    ? '#B7791F'
    : '#326A8C';

  const ticks = Array.from({ length: 11 }, (_, idx) => {
    const tRatio = idx / 10;
    const ang = startAngle + tRatio * totalSweep;
    const isMajor = idx % 2 === 0;
    const outer = polarToCartesian(cx, cy, radius - 9, ang);
    const inner = polarToCartesian(cx, cy, radius - (isMajor ? 18 : 14), ang);
    return { x1: outer.x, y1: outer.y, x2: inner.x, y2: inner.y, isMajor };
  });

  return (
    <article className="bg-surface border border-border-standard rounded-sm p-md flex flex-col items-center justify-between">
      <div className="w-full flex items-center justify-between mb-xs">
        <h3 className="font-headline text-headline-sm text-text-primary">{title}</h3>
        <span className={`font-label text-label-sm font-medium ${statusTextClass}`}>
          {hasValue ? statusLabel : 'ناموجود'}
        </span>
      </div>

      <svg
        viewBox="0 0 200 156"
        className="w-full max-w-[215px] h-[156px]"
        role="img"
        aria-label={`${title}: ${formattedValue} ${unit}`}
      >
        <path
          d={describeArc(cx, cy, radius, startAngle, startAngle + totalSweep)}
          fill="none"
          stroke="#EDF0F3"
          strokeWidth="10"
          strokeLinecap="round"
        />

        {zones.map((z, idx) => {
          const zStart =
            startAngle + Math.max(0, (z.from - min) / (max - min)) * totalSweep;
          const zEnd =
            startAngle + Math.min(1, (z.to - min) / (max - min)) * totalSweep;
          if (zEnd <= zStart) return null;
          return (
            <path
              key={idx}
              d={describeArc(cx, cy, radius + 7, zStart, zEnd)}
              fill="none"
              stroke={z.color}
              strokeWidth="2.5"
              strokeOpacity="0.65"
              strokeLinecap="round"
            />
          );
        })}

        {hasValue && ratio > 0.005 && (
          <path
            d={describeArc(cx, cy, radius, startAngle, needleAngle)}
            fill="none"
            stroke={activeColor}
            strokeWidth="10"
            strokeLinecap="round"
          />
        )}

        {ticks.map((t, i) => (
          <line
            key={i}
            x1={t.x1}
            y1={t.y1}
            x2={t.x2}
            y2={t.y2}
            stroke={t.isMajor ? '#8B95A1' : '#C8D0D8'}
            strokeWidth={t.isMajor ? '1.5' : '1'}
          />
        ))}

        <text x="36" y="142" textAnchor="middle" fill="#8B95A1" fontFamily="Fira Sans" fontSize="9">
          {min}
        </text>
        <text x="164" y="142" textAnchor="middle" fill="#8B95A1" fontFamily="Fira Sans" fontSize="9">
          {max}
        </text>

        <g
          style={{
            transform: `rotate(${needleAngle}deg)`,
            transformOrigin: `${cx}px ${cy}px`,
            transition: 'transform 380ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
        >
          <polygon
            points={`${cx - 2.6},${cy + 8} ${cx + 2.6},${cy + 8} ${cx},${cy - radius + 16}`}
            fill={hasValue ? '#192B3A' : '#9AA5B1'}
          />
          <circle cx={cx} cy={cy} r="6.5" fill="#24384B" stroke="#FFFFFF" strokeWidth="2" />
        </g>

        <text
          x={cx}
          y={cy + 34}
          textAnchor="middle"
          fill="#263442"
          fontFamily="Fira Sans"
          fontSize="20"
          fontWeight="700"
          className="tabular-nums"
        >
          {formattedValue}
        </text>
        <text x={cx} y={cy + 49} textAnchor="middle" fill="#556270" fontFamily="Fira Sans" fontSize="10">
          {unit}
        </text>
      </svg>

      <div className="w-full pt-xs border-t border-border-divider flex items-center justify-between text-label-sm text-text-secondary">
        <span className="truncate">{subtitle}</span>
        <span dir="ltr" className="font-code text-code-xs tabular-nums shrink-0">
          {formattedValue} {unit}
        </span>
      </div>
    </article>
  );
};

function avgNullable(nums: Array<number | null | undefined>): number | null {
  const valid = nums.filter((n): n is number => typeof n === 'number' && Number.isFinite(n));
  if (valid.length === 0) return null;
  const sum = valid.reduce((a, b) => a + b, 0);
  return Math.round((sum / valid.length) * 10) / 10;
}

export const TelemetryGaugesDashboard: React.FC<TelemetryGaugesDashboardProps> = ({
  vehicles,
  selectedVehicleId,
  isLiveStreaming,
  onToggleLiveStreaming,
  onSelectVehicle,
  onNavigate,
  onNotify,
  lastRefreshTime,
  radpooState,
}) => {
  const [scopeMode, setScopeMode] = useState<ScopeMode>('group');
  const [selectedGroupId, setSelectedGroupId] = useState<string>('all');
  const [customVehicleIds, setCustomVehicleIds] = useState<string[]>([]);
  const [chartMetric, setChartMetric] = useState<'speed' | 'battery' | 'gsm'>('speed');
  const [historyBuffer, setHistoryBuffer] = useState<TelemetrySample[]>([]);
  const [hoveredSampleIdx, setHoveredSampleIdx] = useState<number | null>(null);

  useEffect(() => {
    if (vehicles.length > 0 && customVehicleIds.length === 0) {
      setCustomVehicleIds(vehicles.slice(0, 4).map((v) => v.id));
    }
  }, [vehicles, customVehicleIds.length]);

  const activeVehicles = useMemo(() => {
    if (scopeMode === 'single') {
      const found = vehicles.find((v) => v.id === selectedVehicleId) ?? vehicles[0];
      return found ? [found] : [];
    }
    if (scopeMode === 'group') {
      if (selectedGroupId === 'all') return vehicles;
      return vehicles.filter((v) => v.contractorId === selectedGroupId);
    }
    const idSet = new Set(customVehicleIds);
    return vehicles.filter((v) => idSet.has(v.id));
  }, [scopeMode, vehicles, selectedVehicleId, selectedGroupId, customVehicleIds]);

  const voltageScaled = Boolean(radpooState?.verificationConfig.applyTeltonikaVoltageScale);
  const pdopScaled = Boolean(radpooState?.verificationConfig.applyTeltonikaPdopScale);

  const aggregates = useMemo(() => {
    const count = activeVehicles.length;
    if (count === 0) {
      return {
        count: 0,
        movingCount: 0,
        alertCount: 0,
        avgSpeed: null as number | null,
        avgExtVoltage: null as number | null,
        avgTrackerBatPct: null as number | null,
        avgGsmSignal: null as number | null,
        avgPdop: null as number | null,
        ignitionOnCount: 0,
      };
    }

    const movingCount = activeVehicles.filter((v) => v.status === 'moving').length;
    const alertCount = activeVehicles.filter((v) => v.hasCriticalAlert || v.alertCount > 0).length;
    const avgSpeed = avgNullable(activeVehicles.map((v) => v.speedKmh));
    const avgExtVoltage = avgNullable(
      activeVehicles.map((v) => v.radpoo?.electrical.externalVoltage.value ?? v.telemetry.alternatorVoltage)
    );
    const avgTrackerBatPct = avgNullable(
      activeVehicles.map((v) => v.radpoo?.electrical.trackerBatteryPct.value ?? null)
    );
    const avgGsmSignal = avgNullable(
      activeVehicles.map((v) => v.radpoo?.electrical.gsmSignal.value ?? v.telemetry.signalStrengthPct)
    );
    const avgPdop = avgNullable(
      activeVehicles.map((v) => v.radpoo?.electrical.pdop.value ?? null)
    );
    const ignitionOnCount = activeVehicles.filter(
      (v) => (v.radpoo?.electrical.ignition.value ?? (v.engineOn ? 1 : 0)) === 1
    ).length;

    return {
      count,
      movingCount,
      alertCount,
      avgSpeed,
      avgExtVoltage,
      avgTrackerBatPct,
      avgGsmSignal,
      avgPdop,
      ignitionOnCount,
    };
  }, [activeVehicles]);

  useEffect(() => {
    if (aggregates.count === 0) {
      setHistoryBuffer([]);
      return;
    }
    const tStr = lastRefreshTime.split(' ')[1] || lastRefreshTime;
    const next: TelemetrySample = {
      time: tStr,
      avgSpeed: aggregates.avgSpeed ?? 0,
      avgExtVolt: aggregates.avgExtVoltage ?? 0,
      avgTrackerBat: aggregates.avgTrackerBatPct ?? 0,
      avgGsm: aggregates.avgGsmSignal ?? 0,
    };
    setHistoryBuffer((prev) => {
      if (prev.length > 0 && prev[prev.length - 1].time === tStr) return prev;
      return [...prev.slice(-15), next];
    });
  }, [lastRefreshTime, aggregates]);

  const toggleCustomVehicle = (id: string) => {
    setCustomVehicleIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const applyCustomPreset = (preset: 'moving' | 'critical' | 'all' | 'clear') => {
    if (preset === 'clear') setCustomVehicleIds([]);
    else if (preset === 'all') setCustomVehicleIds(vehicles.map((v) => v.id));
    else if (preset === 'moving')
      setCustomVehicleIds(vehicles.filter((v) => v.status === 'moving').map((v) => v.id));
    else if (preset === 'critical')
      setCustomVehicleIds(
        vehicles.filter((v) => v.hasCriticalAlert || v.alertCount > 0).map((v) => v.id)
      );
  };

  const getStatusText = (s: VehicleStatus) => {
    switch (s) {
      case 'moving':
        return 'در حال حرکت';
      case 'stopped':
        return 'متوقف';
      case 'idling':
        return 'سوئیچ باز / درجا';
      case 'offline':
        return 'آفلاین / قطعی ارتباط';
      default:
        return 'نامشخص';
    }
  };

  const scopeTitle = useMemo(() => {
    if (scopeMode === 'single' && activeVehicles[0]) {
      return `سلامت برق، ردیاب و سرعت: ${activeVehicles[0].code}`;
    }
    if (scopeMode === 'group') {
      return `نمای تجمیعی سلامت برق و ردیاب ناوگان (${toPersianDigits(activeVehicles.length)} دستگاه)`;
    }
    return `نمای ترکیبی سفارشی (${toPersianDigits(activeVehicles.length)} خودرو)`;
  }, [scopeMode, activeVehicles]);

  const handleExportTelemetryCsv = () => {
    const headers = [
      'کد خودرو',
      'IMEI ماسک‌شده',
      'سخت‌افزار (device)',
      'وضعیت',
      'سرعت (km/h)',
      'ولتاژ خارجی (io66)',
      'شارژ باتری ردیاب % (io113)',
      'سیگنال GSM (io21)',
      'PDOP (io181)',
      'سوئیچ (io239)',
      'زمان ردیاب (dt_tracker)',
    ];
    const rows = activeVehicles.map((v) => [
      v.code,
      v.radpoo?.maskedImei ?? v.trackerId,
      v.radpoo?.hardwareDevice ?? 'نامشخص',
      getStatusText(v.status),
      v.speedKmh,
      v.radpoo?.electrical.externalVoltage.value ?? 'ناموجود',
      v.radpoo?.electrical.trackerBatteryPct.value ?? 'ناموجود',
      v.radpoo?.electrical.gsmSignal.value ?? 'ناموجود',
      v.radpoo?.electrical.pdop.value ?? 'ناموجود',
      v.radpoo?.electrical.ignition.value ?? 'ناموجود',
      v.lastUpdateDateTime,
    ]);
    exportRowsToCsv('nexora-electrical-telemetry.csv', headers, rows);
    onNotify('گزارش تله‌متری برق و ردیاب با موفقیت دانلود شد.');
  };

  const speedChartPoints = useMemo(() => {
    if (historyBuffer.length < 2) return '';
    return historyBuffer
      .map((pt, i) => {
        const x = 36 + (i / (historyBuffer.length - 1)) * 520;
        const y = 18 + (1 - Math.min(1, pt.avgSpeed / 60)) * 135;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }, [historyBuffer]);

  const extVoltMax = voltageScaled ? 32 : 32000;

  return (
    <main className="flex-1 min-w-0 p-lg space-y-md">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-md pb-sm border-b border-border-standard">
        <div className="space-y-xs">
          <div className="flex items-center gap-xs font-label text-label-sm text-text-secondary">
            <span>داشبورد سلامت برق، ردیاب و گیج‌ها</span>
            <span aria-hidden="true">·</span>
            <span>{radpooState?.dataSourceLabel ?? 'منبع سامانه'}</span>
            <span aria-hidden="true">·</span>
            <span dir="ltr" className="font-code">
              {lastRefreshTime}
            </span>
          </div>
          <h1 className="font-headline text-headline-lg text-text-primary flex items-center gap-sm">
            <Gauge className="w-5 h-5 text-primary-action" aria-hidden="true" />
            <span>{scopeTitle}</span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-sm">
          <div
            className="inline-flex rounded-sm border border-border-input bg-surface-secondary overflow-hidden"
            role="group"
            aria-label="انتخاب نوع نمایش ناوگان"
          >
            {[
              { id: 'single' as ScopeMode, label: 'تک خودرو' },
              { id: 'group' as ScopeMode, label: 'گروهی' },
              { id: 'custom' as ScopeMode, label: 'ترکیب دلخواه' },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setScopeMode(m.id)}
                className={`h-[32px] px-widget font-label text-label-md cursor-pointer whitespace-nowrap transition-colors ${
                  scopeMode === m.id
                    ? 'bg-primary text-on-primary'
                    : 'text-text-secondary hover:bg-surface-hover'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onToggleLiveStreaming}
            className={`h-[32px] px-widget rounded-sm border flex items-center gap-xs font-label text-label-md cursor-pointer whitespace-nowrap ${
              isLiveStreaming
                ? 'bg-success text-on-success border-success'
                : 'bg-surface text-text-primary border-border-input hover:bg-surface-hover'
            }`}
          >
            {isLiveStreaming ? <Pause className="w-[14px] h-[14px]" /> : <Play className="w-[14px] h-[14px]" />}
            <span>{isLiveStreaming ? 'به‌روزرسانی فعال' : 'توقف موقت'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportTelemetryCsv}
            disabled={activeVehicles.length === 0}
            className="h-[32px] px-widget rounded-sm border border-border-input bg-surface text-text-primary hover:bg-surface-hover disabled:opacity-50 flex items-center gap-xs font-label text-label-md cursor-pointer whitespace-nowrap"
          >
            <Download className="w-[14px] h-[14px] text-primary-action" />
            <span>خروجی CSV</span>
          </button>
        </div>
      </div>

      {/* Explicit Unsupported Engine/Fuel Notice */}
      <div className="p-sm rounded-sm bg-surface-secondary border border-border-divider flex flex-wrap items-center justify-between gap-sm font-label text-label-sm text-text-secondary">
        <span className="flex items-center gap-xs">
          <AlertTriangle className="w-4 h-4 text-warning shrink-0" />
          <span>
            شاخص‌های سوخت (Fuel Level)، دور موتور (RPM)، دمای آب و خطاهای CANbus/ECU در RADPOO
            تایید نشده‌اند و غیرفعال هستند؛ توجه: <code className="font-code">io113</code> درصد باتری
            داخلی ردیاب است و نه سوخت.
          </span>
        </span>
        <button
          type="button"
          onClick={() => onNavigate('radpoo', { navId: 'mod:radpoo' })}
          className="text-primary-action hover:underline cursor-pointer"
        >
          تنظیم ضرایب و آستانه‌ها در مرکز RADPOO ←
        </button>
      </div>

      {/* Scope Bar */}
      <section className="bg-surface border border-border-standard rounded-sm p-md space-y-sm">
        <div className="flex flex-wrap items-center justify-between gap-md">
          {scopeMode === 'single' && (
            <div className="flex flex-wrap items-center gap-md">
              <div className="flex items-center gap-sm">
                <label htmlFor="single-vehicle-select" className="font-label text-label-md text-text-secondary">
                  انتخاب خودرو:
                </label>
                <select
                  id="single-vehicle-select"
                  value={selectedVehicleId}
                  onChange={(e) => onSelectVehicle(e.target.value)}
                  className="h-[32px] min-w-[240px] px-sm rounded-sm border border-border-input bg-surface font-body text-body-md text-text-primary"
                >
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.code} — {v.trackerId} ({getStatusText(v.status)})
                    </option>
                  ))}
                </select>
              </div>
              {activeVehicles[0] && (
                <div className="flex flex-wrap items-center gap-sm text-body-md text-text-secondary">
                  <span>راننده: {activeVehicles[0].driverName}</span>
                  <span>·</span>
                  <span>سخت‌افزار: {activeVehicles[0].radpoo?.hardwareDevice ?? 'نامشخص'}</span>
                  <span>·</span>
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate('vehicle360', {
                        vehicleId: activeVehicles[0].id,
                        navId: 'fleet:vehicles',
                      })
                    }
                    className="font-label text-primary-action hover:underline cursor-pointer"
                  >
                    مشاهده پرونده ۳۶۰ ←
                  </button>
                </div>
              )}
            </div>
          )}

          {scopeMode === 'group' && (
            <div className="flex flex-wrap items-center gap-md">
              <div className="flex items-center gap-sm">
                <label htmlFor="group-fleet-select" className="font-label text-label-md text-text-secondary">
                  گروه ناوگان:
                </label>
                <select
                  id="group-fleet-select"
                  value={selectedGroupId}
                  onChange={(e) => setSelectedGroupId(e.target.value)}
                  className="h-[32px] min-w-[220px] px-sm rounded-sm border border-border-input bg-surface font-body text-body-md text-text-primary"
                >
                  <option value="all">کل ناوگان فعلی ({toPersianDigits(vehicles.length)} دستگاه)</option>
                </select>
              </div>
              <div className="flex items-center gap-sm text-body-md text-text-secondary tabular-nums">
                <span>در حال حرکت: {toPersianDigits(aggregates.movingCount)}</span>
                <span>·</span>
                <span>سوئیچ باز (io239): {toPersianDigits(aggregates.ignitionOnCount)}</span>
                <span>·</span>
                <span>دارای هشدار: {toPersianDigits(aggregates.alertCount)}</span>
              </div>
            </div>
          )}

          {scopeMode === 'custom' && (
            <div className="w-full space-y-sm">
              <div className="flex flex-wrap items-center justify-between gap-sm">
                <div className="flex items-center gap-xs font-label text-label-md text-text-primary">
                  <SlidersHorizontal className="w-4 h-4 text-primary-action" />
                  <span>
                    انتخاب دلخواه ({toPersianDigits(customVehicleIds.length)} از {toPersianDigits(vehicles.length)})
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-xs">
                  <button
                    type="button"
                    onClick={() => applyCustomPreset('moving')}
                    className="h-[28px] px-sm rounded-sm border border-border-input bg-surface-secondary font-label text-label-sm cursor-pointer"
                  >
                    فقط متحرک
                  </button>
                  <button
                    type="button"
                    onClick={() => applyCustomPreset('critical')}
                    className="h-[28px] px-sm rounded-sm border border-border-input bg-surface-secondary font-label text-label-sm cursor-pointer"
                  >
                    دارای هشدار
                  </button>
                  <button
                    type="button"
                    onClick={() => applyCustomPreset('all')}
                    className="h-[28px] px-sm rounded-sm border border-border-input bg-surface-secondary font-label text-label-sm cursor-pointer"
                  >
                    انتخاب همه
                  </button>
                  <button
                    type="button"
                    onClick={() => applyCustomPreset('clear')}
                    className="h-[28px] px-sm rounded-sm border border-border-input bg-surface font-label text-label-sm cursor-pointer"
                  >
                    پاک کردن
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-xs max-h-[120px] overflow-y-auto">
                {vehicles.map((v) => {
                  const checked = customVehicleIds.includes(v.id);
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => toggleCustomVehicle(v.id)}
                      className={`h-[32px] px-sm rounded-sm border flex items-center justify-between gap-xs cursor-pointer ${
                        checked
                          ? 'bg-surface-selected border-primary-action text-primary font-medium'
                          : 'bg-surface border-border-divider text-text-secondary'
                      }`}
                    >
                      <span dir="ltr" className="font-code text-code-xs truncate">
                        {v.code}
                      </span>
                      {checked && <Check className="w-3.5 h-3.5 text-primary-action shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </section>

      {activeVehicles.length === 0 ? (
        <div className="bg-surface border border-border-standard rounded-sm p-lg text-center space-y-sm py-12">
          <Truck className="w-10 h-10 text-text-muted mx-auto" />
          <h2 className="font-headline text-headline-md text-text-primary">
            داده‌ای برای نمایش گیج‌های تله‌متری وجود ندارد
          </h2>
          <p className="font-body text-body-md text-text-secondary max-w-md mx-auto">
            برای مشاهده گیج‌های واقعی سرعت، ولتاژ تغذیه و سلامت ردیاب، اتصال زنده RADPOO را
            همگام‌سازی کنید یا فایل اسنپ‌شات JSON مجاز را وارد نمایید.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('radpoo', { navId: 'mod:radpoo' })}
            className="h-[34px] px-md rounded-sm bg-primary-action text-on-primary-action hover:bg-primary-hover font-label text-label-md cursor-pointer"
          >
            رفتن به مرکز اتصال RADPOO
          </button>
        </div>
      ) : (
        <>
          {/* ROW 1: 4 VERIFIED RADIAL GAUGES (Speed, External Voltage, Tracker Battery %, GSM Signal) */}
          <section
            aria-label="گیج‌های سلامت برق، ردیاب و سرعت"
            className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-md"
          >
            <RadialGauge
              title={scopeMode === 'single' ? 'سرعت لحظه‌ای' : 'میانگین سرعت ناوگان'}
              value={aggregates.avgSpeed}
              min={0}
              max={80}
              unit="km/h"
              formattedValue={aggregates.avgSpeed !== null ? String(aggregates.avgSpeed) : '—'}
              subtitle={`${toPersianDigits(aggregates.movingCount)} از ${toPersianDigits(
                aggregates.count
              )} متحرک`}
              statusLabel={
                (aggregates.avgSpeed ?? 0) > 60
                  ? 'سرعت بالا'
                  : (aggregates.avgSpeed ?? 0) > 0
                  ? 'در حرکت'
                  : 'توقف'
              }
              statusTone={(aggregates.avgSpeed ?? 0) > 60 ? 'warning' : 'normal'}
              zones={[
                { from: 0, to: 45, color: '#2E7D32' },
                { from: 45, to: 65, color: '#B7791F' },
                { from: 65, to: 80, color: '#C62828' },
              ]}
            />

            <RadialGauge
              title="ولتاژ تغذیه خارجی (io66)"
              value={aggregates.avgExtVoltage}
              min={0}
              max={extVoltMax}
              unit={voltageScaled ? 'V' : 'خام'}
              formattedValue={
                aggregates.avgExtVoltage !== null ? String(aggregates.avgExtVoltage) : '—'
              }
              subtitle={voltageScaled ? 'ضریب 0.001 تاییدشده' : 'مقدار خام (واحد تاییدنشده)'}
              statusLabel="تغذیه ردیاب"
              statusTone="normal"
              zones={[
                { from: 0, to: extVoltMax * 0.35, color: '#C62828' },
                { from: extVoltMax * 0.35, to: extVoltMax * 0.85, color: '#2E7D32' },
                { from: extVoltMax * 0.85, to: extVoltMax, color: '#B7791F' },
              ]}
            />

            <RadialGauge
              title="باتری داخلی ردیاب (io113)"
              value={aggregates.avgTrackerBatPct}
              min={0}
              max={100}
              unit="%"
              formattedValue={
                aggregates.avgTrackerBatPct !== null ? String(aggregates.avgTrackerBatPct) : '—'
              }
              subtitle="شارژ داخلی ردیاب (نه سوخت!)"
              statusLabel={
                aggregates.avgTrackerBatPct !== null && aggregates.avgTrackerBatPct < 25
                  ? 'کم‌شارژ'
                  : 'عادی'
              }
              statusTone={
                aggregates.avgTrackerBatPct !== null && aggregates.avgTrackerBatPct < 25
                  ? 'critical'
                  : 'normal'
              }
              zones={[
                { from: 0, to: 25, color: '#C62828' },
                { from: 25, to: 50, color: '#B7791F' },
                { from: 50, to: 100, color: '#2E7D32' },
              ]}
            />

            <RadialGauge
              title="سیگنال GSM و دقت GNSS"
              value={aggregates.avgGsmSignal}
              min={0}
              max={5}
              unit="سطح"
              formattedValue={
                aggregates.avgGsmSignal !== null ? String(aggregates.avgGsmSignal) : '—'
              }
              subtitle={`PDOP: ${aggregates.avgPdop ?? '—'} (${pdopScaled ? 'تاییدشده' : 'خام'})`}
              statusLabel={
                aggregates.avgGsmSignal !== null && aggregates.avgGsmSignal < 2 ? 'ضعیف' : 'مطلوب'
              }
              statusTone={
                aggregates.avgGsmSignal !== null && aggregates.avgGsmSignal < 2
                  ? 'warning'
                  : 'normal'
              }
              zones={[
                { from: 0, to: 1.5, color: '#C62828' },
                { from: 1.5, to: 3, color: '#B7791F' },
                { from: 3, to: 5, color: '#2E7D32' },
              ]}
            />
          </section>

          {/* ROW 2: TREND & COMPARISON */}
          <div className="grid grid-cols-12 gap-md">
            <article className="col-span-12 lg:col-span-6 bg-surface border border-border-standard rounded-sm overflow-hidden">
              <header className="px-md py-sm bg-surface-secondary border-b border-border-divider flex items-center justify-between">
                <div className="flex items-center gap-xs">
                  <Activity className="w-4 h-4 text-primary-action" />
                  <h2 className="font-headline text-headline-sm text-text-primary">
                    روند ثبت‌شده سرعت میانگین ناوگان منتخب
                  </h2>
                </div>
                <span className="font-label text-label-sm text-text-secondary">
                  تعداد نمونه: {toPersianDigits(historyBuffer.length)}
                </span>
              </header>
              <div className="p-md relative">
                {historyBuffer.length < 2 ? (
                  <div className="h-[180px] flex items-center justify-center text-text-secondary font-body text-body-md">
                    با هر همگام‌سازی واقعی جدید، روند واقعی در این نمودار ثبت می‌شود.
                  </div>
                ) : (
                  <svg viewBox="0 0 580 175" className="w-full h-[180px]" role="img">
                    <g stroke="#E8EBEF" strokeWidth="1">
                      <line x1="36" y1="18" x2="556" y2="18" />
                      <line x1="36" y1="63" x2="556" y2="63" />
                      <line x1="36" y1="108" x2="556" y2="108" />
                      <line x1="36" y1="153" x2="556" y2="153" />
                    </g>
                    <g fill="#8B95A1" fontFamily="Fira Sans" fontSize="9" textAnchor="end">
                      <text x="30" y="21">60</text>
                      <text x="30" y="66">40</text>
                      <text x="30" y="111">20</text>
                      <text x="30" y="156">0</text>
                    </g>
                    {speedChartPoints && (
                      <polyline fill="none" stroke="#326A8C" strokeWidth="2.4" points={speedChartPoints} />
                    )}
                    {historyBuffer.map((pt, idx) => {
                      const x = 36 + (idx / (historyBuffer.length - 1)) * 520;
                      const ySpd = 18 + (1 - Math.min(1, pt.avgSpeed / 60)) * 135;
                      return (
                        <g
                          key={idx}
                          onMouseEnter={() => setHoveredSampleIdx(idx)}
                          onMouseLeave={() => setHoveredSampleIdx(null)}
                        >
                          <circle cx={x} cy={ySpd} r={hoveredSampleIdx === idx ? 4.5 : 3} fill="#326A8C" />
                        </g>
                      );
                    })}
                  </svg>
                )}
                {hoveredSampleIdx !== null && historyBuffer[hoveredSampleIdx] && (
                  <div className="absolute top-3 left-4 bg-primary-dark text-on-primary px-sm py-xs rounded-sm text-label-sm shadow-sm">
                    {historyBuffer[hoveredSampleIdx].time}: {historyBuffer[hoveredSampleIdx].avgSpeed} km/h
                  </div>
                )}
              </div>
            </article>

            <article className="col-span-12 lg:col-span-6 bg-surface border border-border-standard rounded-sm overflow-hidden">
              <header className="px-md py-sm bg-surface-secondary border-b border-border-divider flex flex-wrap items-center justify-between gap-sm">
                <div className="flex items-center gap-xs">
                  <Layers className="w-4 h-4 text-primary-action" />
                  <h2 className="font-headline text-headline-sm text-text-primary">
                    مقایسه سلامت برق و سیگنال ردیاب‌ها
                  </h2>
                </div>
                <div className="inline-flex rounded-sm border border-border-input bg-surface overflow-hidden">
                  {[
                    { id: 'speed' as const, label: 'سرعت' },
                    { id: 'battery' as const, label: 'باتری ردیاب' },
                    { id: 'gsm' as const, label: 'سیگنال GSM' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setChartMetric(tab.id)}
                      className={`px-sm py-[3px] font-label text-label-sm cursor-pointer ${
                        chartMetric === tab.id
                          ? 'bg-primary text-on-primary'
                          : 'text-text-secondary hover:bg-surface-hover'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </header>

              <div className="p-md space-y-sm max-h-[212px] overflow-y-auto">
                {activeVehicles.slice(0, 30).map((v) => {
                  const bat = v.radpoo?.electrical.trackerBatteryPct.value;
                  const gsm = v.radpoo?.electrical.gsmSignal.value;
                  const pct =
                    chartMetric === 'speed'
                      ? Math.min(100, Math.round((v.speedKmh / 60) * 100))
                      : chartMetric === 'battery'
                      ? bat ?? 0
                      : Math.min(100, Math.round(((gsm ?? 0) / 5) * 100));
                  const labelText =
                    chartMetric === 'speed'
                      ? `${v.speedKmh} km/h`
                      : chartMetric === 'battery'
                      ? bat !== null && bat !== undefined
                        ? `${bat}%`
                        : 'ناموجود'
                      : gsm !== null && gsm !== undefined
                      ? `${gsm}`
                      : 'ناموجود';

                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => {
                        onSelectVehicle(v.id);
                        setScopeMode('single');
                      }}
                      className="w-full text-right p-xs rounded-sm hover:bg-surface-hover cursor-pointer block"
                    >
                      <div className="flex items-center justify-between text-label-sm mb-[3px]">
                        <span className="font-code font-medium text-text-primary">{v.code}</span>
                        <span dir="ltr" className="font-code text-text-secondary tabular-nums">
                          {labelText}
                        </span>
                      </div>
                      <div className="h-2 bg-surface-table-header rounded-sm overflow-hidden">
                        <div className="h-full bg-primary-action" style={{ width: `${Math.max(2, pct)}%` }} />
                      </div>
                    </button>
                  );
                })}
              </div>
            </article>
          </div>

          {/* ROW 3: REAL ELECTRICAL & TRACKER HEALTH TABLE */}
          <section>
            <div className="flex items-center justify-between mb-xs">
              <h2 className="font-headline text-headline-md text-text-primary">
                ماتریس تشخیصی برق و سلامت ردیاب به تفکیک خودرو
              </h2>
              <span className="font-label text-label-sm text-text-secondary">
                نمایش حداکثر ۱۰۰ ردیف اول · فیلتر شده ({toPersianDigits(activeVehicles.length)} خودرو)
              </span>
            </div>

            <div className="bg-surface border border-border-standard rounded-sm overflow-x-auto">
              <table className="w-full border-collapse text-right">
                <thead className="bg-surface-table-header border-b border-border-standard">
                  <tr className="h-[38px]">
                    <th className="px-sm font-label text-label-md">خودرو / ردیاب</th>
                    <th className="px-sm font-label text-label-md">وضعیت</th>
                    <th className="px-sm font-label text-label-md">ولتاژ خارجی (io66)</th>
                    <th className="px-sm font-label text-label-md">باتری ردیاب (io113 / io67)</th>
                    <th className="px-sm font-label text-label-md">GSM / GNSS / PDOP</th>
                    <th className="px-sm font-label text-label-md">سوئیچ / خواب / تازگی داده</th>
                    <th className="px-sm font-label text-label-md">عملیات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-divider">
                  {activeVehicles.slice(0, 100).map((v) => {
                    const el = v.radpoo?.electrical;
                    return (
                      <tr key={v.id} className="h-[46px] hover:bg-surface-hover">
                        <td className="px-sm py-xs">
                          <div className="font-code text-code-sm font-semibold text-primary-action">
                            {v.code}
                          </div>
                          <div className="font-code text-code-xs text-text-secondary">
                            {v.radpoo?.hardwareDevice ?? 'سخت‌افزار نامشخص'} · {v.radpoo?.maskedImei ?? ''}
                          </div>
                        </td>
                        <td className="px-sm py-xs font-label text-label-sm">
                          <div>{getStatusText(v.status)}</div>
                          <div dir="ltr" className="font-code text-code-xs text-text-secondary">
                            {v.speedKmh} km/h
                          </div>
                        </td>
                        <td dir="ltr" className="px-sm py-xs font-code text-code-xs text-right">
                          <span className="inline-flex items-center gap-1">
                            <Zap className="w-3 h-3 text-primary-action" />
                            {el?.externalVoltage.value ?? '—'} {el?.externalVoltage.unit ?? ''}
                          </span>
                        </td>
                        <td dir="ltr" className="px-sm py-xs font-code text-code-xs text-right">
                          <span className="inline-flex items-center gap-1">
                            <BatteryCharging className="w-3 h-3 text-success" />
                            {el?.trackerBatteryPct.value ?? '—'}% · {el?.internalBatteryVoltage.value ?? '—'}
                          </span>
                        </td>
                        <td dir="ltr" className="px-sm py-xs font-code text-code-xs text-right">
                          <span className="inline-flex items-center gap-1">
                            <Radio className="w-3 h-3 text-primary-action" />
                            GSM:{el?.gsmSignal.value ?? '—'} · GNSS:{el?.gnssStatus.value ?? '—'} · PDOP:
                            {el?.pdop.value ?? '—'}
                          </span>
                        </td>
                        <td className="px-sm py-xs font-label text-label-sm text-text-secondary">
                          <div>
                            io239={el?.ignition.value ?? '—'} · io200={el?.sleepMode.value ?? '—'}
                          </div>
                          <div dir="ltr" className="font-code text-code-xs">
                            {v.lastUpdateDateTime}
                          </div>
                        </td>
                        <td className="px-sm py-xs">
                          <button
                            type="button"
                            onClick={() =>
                              onNavigate('vehicle360', {
                                vehicleId: v.id,
                                navId: 'fleet:vehicles',
                              })
                            }
                            className="text-primary-action hover:underline font-label text-label-sm cursor-pointer"
                          >
                            پرونده ۳۶۰
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </main>
  );
};
