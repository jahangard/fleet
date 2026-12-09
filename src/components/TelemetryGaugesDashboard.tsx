import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Check,
  Download,
  Fuel,
  Gauge,
  Layers,
  Pause,
  Play,
  SlidersHorizontal,
  Truck,
} from 'lucide-react';
import {
  CONTRACTOR_GROUPS,
  exportRowsToCsv,
  toPersianDigits,
} from '../data/fleetData';
import { ScreenId, Vehicle, VehicleStatus } from '../types/fleet';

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
}

type ScopeMode = 'single' | 'group' | 'custom';

interface TelemetrySample {
  time: string;
  avgSpeed: number;
  avgRpm: number;
  avgFuelPct: number;
  avgCoolant: number;
}

interface RadialGaugeProps {
  title: string;
  value: number;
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

  const clamped = Math.min(max, Math.max(min, value));
  const ratio = max > min ? (clamped - min) / (max - min) : 0;
  const needleAngle = startAngle + ratio * totalSweep;

  const statusTextClass =
    statusTone === 'critical'
      ? 'text-critical'
      : statusTone === 'warning'
      ? 'text-warning'
      : 'text-success';

  const activeColor =
    statusTone === 'critical'
      ? '#C62828'
      : statusTone === 'warning'
      ? '#B7791F'
      : '#326A8C';

  // Build 11 tick marks along the 250deg arc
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
          {statusLabel}
        </span>
      </div>

      <svg
        viewBox="0 0 200 156"
        className="w-full max-w-[215px] h-[156px]"
        role="img"
        aria-label={`${title}: ${formattedValue} ${unit}`}
      >
        {/* Base Track Arc */}
        <path
          d={describeArc(cx, cy, radius, startAngle, startAngle + totalSweep)}
          fill="none"
          stroke="#EDF0F3"
          strokeWidth="10"
          strokeLinecap="round"
        />

        {/* Calibrated Zone Thresholds (subtle outer guide arcs) */}
        {zones.map((z, idx) => {
          const zStart =
            startAngle + (Math.max(0, (z.from - min) / (max - min))) * totalSweep;
          const zEnd =
            startAngle + (Math.min(1, (z.to - min) / (max - min))) * totalSweep;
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

        {/* Active Value Arc */}
        {ratio > 0.005 && (
          <path
            d={describeArc(cx, cy, radius, startAngle, needleAngle)}
            fill="none"
            stroke={activeColor}
            strokeWidth="10"
            strokeLinecap="round"
          />
        )}

        {/* Scale Ticks */}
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

        {/* Min / Max Scale Labels */}
        <text
          x="36"
          y="142"
          textAnchor="middle"
          fill="#8B95A1"
          fontFamily="Fira Sans"
          fontSize="9"
        >
          {min}
        </text>
        <text
          x="164"
          y="142"
          textAnchor="middle"
          fill="#8B95A1"
          fontFamily="Fira Sans"
          fontSize="9"
        >
          {max}
        </text>

        {/* Precision Rotating Needle */}
        <g
          style={{
            transform: `rotate(${needleAngle}deg)`,
            transformOrigin: `${cx}px ${cy}px`,
            transition: 'transform 380ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
        >
          <polygon
            points={`${cx - 2.6},${cy + 8} ${cx + 2.6},${cy + 8} ${cx},${cy - radius + 16}`}
            fill="#192B3A"
          />
          <circle cx={cx} cy={cy} r="6.5" fill="#24384B" stroke="#FFFFFF" strokeWidth="2" />
        </g>

        {/* Centered Tabular Value Readout */}
        <text
          x={cx}
          y={cy + 34}
          textAnchor="middle"
          fill="#263442"
          fontFamily="Fira Sans"
          fontSize="21"
          fontWeight="700"
          className="tabular-nums"
        >
          {formattedValue}
        </text>
        <text
          x={cx}
          y={cy + 49}
          textAnchor="middle"
          fill="#556270"
          fontFamily="Fira Sans"
          fontSize="10"
        >
          {unit}
        </text>
      </svg>

      <div className="w-full pt-xs border-t border-border-divider flex items-center justify-between text-label-sm text-text-secondary">
        <span>{subtitle}</span>
        <span dir="ltr" className="font-code text-code-xs tabular-nums">
          {formattedValue} {unit}
        </span>
      </div>
    </article>
  );
};

export const TelemetryGaugesDashboard: React.FC<TelemetryGaugesDashboardProps> = ({
  vehicles,
  selectedVehicleId,
  isLiveStreaming,
  onToggleLiveStreaming,
  onSelectVehicle,
  onNavigate,
  onNotify,
  lastRefreshTime,
}) => {
  const [scopeMode, setScopeMode] = useState<ScopeMode>('group');
  const [selectedGroupId, setSelectedGroupId] = useState<string>('all');
  const [customVehicleIds, setCustomVehicleIds] = useState<string[]>([
    'HOVA 5841',
    'HOVA 7529',
    'SHACMAN 5393',
    'OWNED 104',
  ]);
  const [chartMetric, setChartMetric] = useState<'speed' | 'fuel' | 'containers'>(
    'speed'
  );
  const [historyBuffer, setHistoryBuffer] = useState<TelemetrySample[]>([]);
  const [hoveredSampleIdx, setHoveredSampleIdx] = useState<number | null>(null);

  // Determine active vehicles matching the chosen mode (single / group / custom)
  const activeVehicles = useMemo(() => {
    if (scopeMode === 'single') {
      const found = vehicles.find((v) => v.id === selectedVehicleId) ?? vehicles[0];
      return found ? [found] : [];
    }
    if (scopeMode === 'group') {
      if (selectedGroupId === 'all') return vehicles;
      return vehicles.filter((v) => v.contractorId === selectedGroupId);
    }
    // custom combination
    const idSet = new Set(customVehicleIds);
    return vehicles.filter((v) => idSet.has(v.id));
  }, [scopeMode, vehicles, selectedVehicleId, selectedGroupId, customVehicleIds]);

  // Compute live aggregate KPIs / gauge inputs for the active selection
  const aggregates = useMemo(() => {
    const count = activeVehicles.length;
    if (count === 0) {
      return {
        count: 0,
        movingCount: 0,
        alertCount: 0,
        avgSpeed: 0,
        avgRpm: 0,
        avgFuelPct: 0,
        totalFuelLiters: 0,
        avgCoolant: 0,
        avgOilBar: 0,
        avgVoltage: 0,
        totalContainers: 0,
      };
    }

    const movingCount = activeVehicles.filter((v) => v.status === 'moving').length;
    const alertCount = activeVehicles.filter((v) => v.hasCriticalAlert).length;

    const sumSpeed = activeVehicles.reduce((acc, v) => acc + v.speedKmh, 0);
    const sumRpm = activeVehicles.reduce((acc, v) => acc + v.telemetry.rpm, 0);
    const sumFuelPct = activeVehicles.reduce(
      (acc, v) =>
        acc +
        (v.telemetry.fuelLevelLiters / Math.max(1, v.telemetry.fuelCapacityLiters)) *
          100,
      0
    );
    const totalFuelLiters = activeVehicles.reduce(
      (acc, v) => acc + v.telemetry.fuelLevelLiters,
      0
    );
    const sumCoolant = activeVehicles.reduce(
      (acc, v) => acc + v.telemetry.coolantTempC,
      0
    );
    const sumOil = activeVehicles.reduce(
      (acc, v) => acc + v.telemetry.oilPressureBar,
      0
    );
    const sumVolt = activeVehicles.reduce(
      (acc, v) => acc + v.telemetry.alternatorVoltage,
      0
    );
    const totalContainers = activeVehicles.reduce(
      (acc, v) => acc + v.containersMovedToday,
      0
    );

    return {
      count,
      movingCount,
      alertCount,
      avgSpeed: Math.round((sumSpeed / count) * 10) / 10,
      avgRpm: Math.round(sumRpm / count),
      avgFuelPct: Math.round(sumFuelPct / count),
      totalFuelLiters: Math.round(totalFuelLiters),
      avgCoolant: Math.round(sumCoolant / count),
      avgOilBar: Math.round((sumOil / count) * 10) / 10,
      avgVoltage: Math.round((sumVolt / count) * 10) / 10,
      totalContainers,
    };
  }, [activeVehicles]);

  // Seed / reset rolling history buffer smoothly when scope selection changes
  useEffect(() => {
    if (aggregates.count === 0) {
      setHistoryBuffer([]);
      return;
    }
    const baseTime = lastRefreshTime.split(' ')[1] || '14:30:12';
    const seed: TelemetrySample[] = Array.from({ length: 12 }, (_, idx) => {
      const wave = Math.sin(idx * 0.75);
      return {
        time: idx === 11 ? baseTime : `-${(11 - idx) * 2}s`,
        avgSpeed: Math.max(0, Math.round((aggregates.avgSpeed + wave * 1.8) * 10) / 10),
        avgRpm: Math.max(0, Math.round(aggregates.avgRpm + wave * 75)),
        avgFuelPct: aggregates.avgFuelPct,
        avgCoolant: aggregates.avgCoolant,
      };
    });
    setHistoryBuffer(seed);
  }, [scopeMode, selectedVehicleId, selectedGroupId, customVehicleIds.length]);

  // Append real-time samples on each telemetry tick
  useEffect(() => {
    if (aggregates.count === 0) return;
    const tStr = lastRefreshTime.split(' ')[1] || '14:30:12';
    setHistoryBuffer((prev) => {
      const next: TelemetrySample = {
        time: tStr,
        avgSpeed: aggregates.avgSpeed,
        avgRpm: aggregates.avgRpm,
        avgFuelPct: aggregates.avgFuelPct,
        avgCoolant: aggregates.avgCoolant,
      };
      if (prev.length > 0 && prev[prev.length - 1].time === tStr) {
        return prev;
      }
      return [...prev.slice(-15), next];
    });
  }, [
    lastRefreshTime,
    aggregates.count,
    aggregates.avgSpeed,
    aggregates.avgRpm,
    aggregates.avgFuelPct,
    aggregates.avgCoolant,
  ]);

  const toggleCustomVehicle = (id: string) => {
    setCustomVehicleIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const applyCustomPreset = (
    preset: 'moving' | 'critical' | 'all' | 'clear'
  ) => {
    if (preset === 'clear') setCustomVehicleIds([]);
    else if (preset === 'all') setCustomVehicleIds(vehicles.map((v) => v.id));
    else if (preset === 'moving')
      setCustomVehicleIds(
        vehicles.filter((v) => v.status === 'moving').map((v) => v.id)
      );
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
        return 'درجا';
      case 'offline':
        return 'آفلاین';
      default:
        return 'نامشخص';
    }
  };

  const scopeTitle = useMemo(() => {
    if (scopeMode === 'single' && activeVehicles[0]) {
      return `تله‌متری زنده کشنده ${activeVehicles[0].code}`;
    }
    if (scopeMode === 'group') {
      const grp = CONTRACTOR_GROUPS.find((g) => g.id === selectedGroupId);
      return grp
        ? `نمای تجمیعی گروه ${grp.name}`
        : 'نمای تجمیعی کل ناوگان اسکله شهید رجایی';
    }
    return `نمای ترکیبی سفارشی (${toPersianDigits(activeVehicles.length)} کشنده منتخب)`;
  }, [scopeMode, activeVehicles, selectedGroupId]);

  const handleExportTelemetryCsv = () => {
    const headers = [
      'کد کشنده',
      'پیمانکار',
      'راننده',
      'وضعیت',
      'سرعت (km/h)',
      'دور موتور (RPM)',
      'فشار روغن (bar)',
      'دمای آب (°C)',
      'سوخت (L)',
      'کانتینر امروز',
    ];
    const rows = activeVehicles.map((v) => [
      v.code,
      v.contractorName,
      v.driverName,
      getStatusText(v.status),
      v.speedKmh,
      v.telemetry.rpm,
      v.telemetry.oilPressureBar,
      v.telemetry.coolantTempC,
      v.telemetry.fuelLevelLiters,
      v.containersMovedToday,
    ]);
    exportRowsToCsv('nexora-telemetry-gauges.csv', headers, rows);
    onNotify('گزارش تله‌متری و گیج‌های انتخاب‌شده دانلود شد.');
  };

  const speedChartPoints = useMemo(() => {
    if (historyBuffer.length < 2) return '';
    const w = 520;
    const h = 135;
    const maxSpd = 40;
    return historyBuffer
      .map((pt, i) => {
        const x = 36 + (i / (historyBuffer.length - 1)) * w;
        const y = 18 + (1 - Math.min(1, pt.avgSpeed / maxSpd)) * h;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }, [historyBuffer]);

  const rpmChartPoints = useMemo(() => {
    if (historyBuffer.length < 2) return '';
    const w = 520;
    const h = 135;
    const maxRpm = 2200;
    return historyBuffer
      .map((pt, i) => {
        const x = 36 + (i / (historyBuffer.length - 1)) * w;
        const y = 18 + (1 - Math.min(1, pt.avgRpm / maxRpm)) * h;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }, [historyBuffer]);

  return (
    <main className="flex-1 min-w-0 p-lg space-y-md">
      {/* PAGE HEADER & SCOPE CONTROLS */}
      <div className="flex flex-wrap items-center justify-between gap-md pb-sm border-b border-border-standard">
        <div className="space-y-xs">
          <div className="flex items-center gap-xs font-label text-label-sm text-text-secondary">
            <span>داشبورد تله‌متری و گیج‌های زنده</span>
            <span aria-hidden="true">·</span>
            <span>مجتمع بندری شهید رجایی</span>
            <span aria-hidden="true">·</span>
            <span dir="ltr" className="font-code">
              {lastRefreshTime.split(' ')[1] || '14:30:12'}
            </span>
          </div>
          <h1 className="font-headline text-headline-lg text-text-primary flex items-center gap-sm">
            <Gauge className="w-5 h-5 text-primary-action" aria-hidden="true" />
            <span>{scopeTitle}</span>
          </h1>
        </div>

        {/* Clean Action Strip */}
        <div className="flex flex-wrap items-center gap-sm">
          {/* Scope Mode Segmented Control */}
          <div
            className="inline-flex rounded-sm border border-border-input bg-surface-secondary overflow-hidden"
            role="group"
            aria-label="انتخاب نوع نمایش ناوگان"
          >
            {[
              { id: 'single' as ScopeMode, label: 'تک خودرو' },
              { id: 'group' as ScopeMode, label: 'گروهی / پیمانکار' },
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
            {isLiveStreaming ? (
              <>
                <Pause className="w-[14px] h-[14px]" aria-hidden="true" />
                <span>دریافت زنده</span>
              </>
            ) : (
              <>
                <Play className="w-[14px] h-[14px]" aria-hidden="true" />
                <span>توقف موقت</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleExportTelemetryCsv}
            disabled={activeVehicles.length === 0}
            className="h-[32px] px-widget rounded-sm border border-border-input bg-surface text-text-primary hover:bg-surface-hover disabled:opacity-50 flex items-center gap-xs font-label text-label-md cursor-pointer whitespace-nowrap"
          >
            <Download className="w-[14px] h-[14px] text-primary-action" aria-hidden="true" />
            <span>خروجی CSV</span>
          </button>
        </div>
      </div>

      {/* CONTEXTUAL SELECTION BAR (Adapts cleanly to Single / Group / Custom) */}
      <section
        aria-label="تنظیم ترکیب خودروها"
        className="bg-surface border border-border-standard rounded-sm p-md space-y-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-md">
          {scopeMode === 'single' && (
            <div className="flex flex-wrap items-center gap-md">
              <div className="flex items-center gap-sm">
                <label
                  htmlFor="single-vehicle-select"
                  className="font-label text-label-md text-text-secondary"
                >
                  انتخاب کشنده:
                </label>
                <select
                  id="single-vehicle-select"
                  value={selectedVehicleId}
                  onChange={(e) => onSelectVehicle(e.target.value)}
                  className="h-[32px] min-w-[240px] px-sm rounded-sm border border-border-input bg-surface font-body text-body-md text-text-primary focus:border-border-focus focus:outline-none"
                >
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.code} — {v.contractorName} ({getStatusText(v.status)})
                    </option>
                  ))}
                </select>
              </div>
              {activeVehicles[0] && (
                <div className="flex flex-wrap items-center gap-sm text-body-md text-text-secondary">
                  <span>راننده: {activeVehicles[0].driverName}</span>
                  <span aria-hidden="true">·</span>
                  <span>منطقه: {activeVehicles[0].currentZoneName}</span>
                  <span aria-hidden="true">·</span>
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
                <label
                  htmlFor="group-fleet-select"
                  className="font-label text-label-md text-text-secondary"
                >
                  گروه یا پیمانکار:
                </label>
                <select
                  id="group-fleet-select"
                  value={selectedGroupId}
                  onChange={(e) => setSelectedGroupId(e.target.value)}
                  className="h-[32px] min-w-[220px] px-sm rounded-sm border border-border-input bg-surface font-body text-body-md text-text-primary focus:border-border-focus focus:outline-none"
                >
                  <option value="all">کل ناوگان پایش‌شده ({toPersianDigits(vehicles.length)} دستگاه)</option>
                  {CONTRACTOR_GROUPS.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({toPersianDigits(vehicles.filter((v) => v.contractorId === g.id).length)} فعال در نقشه)
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-sm text-body-md text-text-secondary tabular-nums">
                <span>در حال حرکت: {toPersianDigits(aggregates.movingCount)}</span>
                <span aria-hidden="true">·</span>
                <span>جابه‌جایی کانتینر امروز: {toPersianDigits(aggregates.totalContainers)}</span>
                <span aria-hidden="true">·</span>
                <span>مجموع سوخت مخازن: {toPersianDigits(aggregates.totalFuelLiters)} لیتر</span>
              </div>
            </div>
          )}

          {scopeMode === 'custom' && (
            <div className="w-full space-y-sm">
              <div className="flex flex-wrap items-center justify-between gap-sm">
                <div className="flex items-center gap-xs font-label text-label-md text-text-primary">
                  <SlidersHorizontal className="w-4 h-4 text-primary-action" aria-hidden="true" />
                  <span>
                    انتخاب دلخواه خودروها ({toPersianDigits(customVehicleIds.length)} از{' '}
                    {toPersianDigits(vehicles.length)} انتخاب‌شده)
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-xs">
                  <button
                    type="button"
                    onClick={() => applyCustomPreset('moving')}
                    className="h-[28px] px-sm rounded-sm border border-border-input bg-surface-secondary hover:bg-surface-hover font-label text-label-sm cursor-pointer"
                  >
                    فقط خودروهای در حال حرکت
                  </button>
                  <button
                    type="button"
                    onClick={() => applyCustomPreset('critical')}
                    className="h-[28px] px-sm rounded-sm border border-border-input bg-surface-secondary hover:bg-surface-hover font-label text-label-sm cursor-pointer"
                  >
                    دارای هشدار
                  </button>
                  <button
                    type="button"
                    onClick={() => applyCustomPreset('all')}
                    className="h-[28px] px-sm rounded-sm border border-border-input bg-surface-secondary hover:bg-surface-hover font-label text-label-sm cursor-pointer"
                  >
                    انتخاب همه
                  </button>
                  <button
                    type="button"
                    onClick={() => applyCustomPreset('clear')}
                    className="h-[28px] px-sm rounded-sm border border-border-input bg-surface hover:bg-surface-hover font-label text-label-sm text-text-secondary cursor-pointer"
                  >
                    پاک کردن
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-7 gap-xs">
                {vehicles.map((v) => {
                  const checked = customVehicleIds.includes(v.id);
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => toggleCustomVehicle(v.id)}
                      className={`h-[34px] px-sm rounded-sm border flex items-center justify-between gap-xs text-right cursor-pointer transition-colors ${
                        checked
                          ? 'bg-surface-selected border-primary-action text-primary font-medium'
                          : 'bg-surface border-border-divider text-text-secondary hover:bg-surface-hover'
                      }`}
                    >
                      <span dir="ltr" className="font-code text-code-xs truncate">
                        {v.code}
                      </span>
                      <span className="flex items-center gap-1 shrink-0">
                        {v.hasCriticalAlert && (
                          <AlertCircle className="w-3 h-3 text-critical" aria-hidden="true" />
                        )}
                        {checked && <Check className="w-3.5 h-3.5 text-primary-action" aria-hidden="true" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* EMPTY STATE WHEN CUSTOM COMBINATION HAS 0 VEHICLES */}
      {activeVehicles.length === 0 ? (
        <div className="bg-surface border border-border-standard rounded-sm p-lg text-center space-y-sm py-12">
          <Truck className="w-10 h-10 text-text-muted mx-auto" aria-hidden="true" />
          <h2 className="font-headline text-headline-md text-text-primary">
            هیچ خودرویی در ترکیب فعلی انتخاب نشده است
          </h2>
          <p className="font-body text-body-md text-text-secondary max-w-md mx-auto">
            برای نمایش گیج‌های زنده، نمودارها و مقایسه عملکرد، حداقل یک کشنده از فهرست بالا انتخاب کنید.
          </p>
          <button
            type="button"
            onClick={() => applyCustomPreset('moving')}
            className="h-[34px] px-md rounded-sm bg-primary-action text-on-primary-action hover:bg-primary-hover font-label text-label-md cursor-pointer"
          >
            انتخاب خودروهای در حال حرکت
          </button>
        </div>
      ) : (
        <>
          {/* ROW 1: 4 PRECISION RADIAL INSTRUMENT GAUGES */}
          <section
            aria-label="گیج‌های دقیق تله‌متری"
            className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-md"
          >
            <RadialGauge
              title={scopeMode === 'single' ? 'سرعت لحظه‌ای' : 'میانگین سرعت ناوگان'}
              value={aggregates.avgSpeed}
              min={0}
              max={40}
              unit="km/h"
              formattedValue={String(aggregates.avgSpeed)}
              subtitle={
                scopeMode === 'single'
                  ? 'سقف مجاز اسکله: ۲۵'
                  : `${toPersianDigits(aggregates.movingCount)} از ${toPersianDigits(aggregates.count)} متحرک`
              }
              statusLabel={
                aggregates.avgSpeed > 28
                  ? 'سرعت بالا'
                  : aggregates.avgSpeed > 0
                  ? 'در حرکت'
                  : 'توقف'
              }
              statusTone={aggregates.avgSpeed > 28 ? 'warning' : 'normal'}
              zones={[
                { from: 0, to: 25, color: '#2E7D32' },
                { from: 25, to: 30, color: '#B7791F' },
                { from: 30, to: 40, color: '#C62828' },
              ]}
            />

            <RadialGauge
              title={scopeMode === 'single' ? 'دور موتور لحظه‌ای' : 'میانگین دور موتور'}
              value={aggregates.avgRpm}
              min={0}
              max={2400}
              unit="RPM"
              formattedValue={aggregates.avgRpm.toLocaleString('en-US')}
              subtitle="بازه بهینه: ۱۰۰۰ تا ۱۷۰۰"
              statusLabel={
                aggregates.avgRpm > 1850
                  ? 'بار زیاد'
                  : aggregates.avgRpm > 850
                  ? 'بهینه'
                  : aggregates.avgRpm > 0
                  ? 'درجا'
                  : 'خاموش'
              }
              statusTone={aggregates.avgRpm > 1850 ? 'warning' : 'normal'}
              zones={[
                { from: 600, to: 900, color: '#7955A8' },
                { from: 900, to: 1750, color: '#2E7D32' },
                { from: 1750, to: 2400, color: '#B7791F' },
              ]}
            />

            <RadialGauge
              title={scopeMode === 'single' ? 'سطح مخزن سوخت' : 'میانگین ذخیره سوخت'}
              value={aggregates.avgFuelPct}
              min={0}
              max={100}
              unit="%"
              formattedValue={String(aggregates.avgFuelPct)}
              subtitle={`حجم کل: ${toPersianDigits(aggregates.totalFuelLiters)} لیتر`}
              statusLabel={aggregates.avgFuelPct < 25 ? 'کم‌سوخت' : 'پایدار'}
              statusTone={aggregates.avgFuelPct < 25 ? 'critical' : 'normal'}
              zones={[
                { from: 0, to: 22, color: '#C62828' },
                { from: 22, to: 45, color: '#B7791F' },
                { from: 45, to: 100, color: '#2E7D32' },
              ]}
            />

            <RadialGauge
              title={scopeMode === 'single' ? 'دمای آب موتور' : 'میانگین دمای موتور'}
              value={aggregates.avgCoolant}
              min={30}
              max={120}
              unit="°C"
              formattedValue={String(aggregates.avgCoolant)}
              subtitle={`فشار روغن: ${aggregates.avgOilBar} bar · ${aggregates.avgVoltage} V`}
              statusLabel={
                aggregates.avgCoolant >= 95
                  ? 'هشدار دما'
                  : aggregates.avgOilBar > 0 && aggregates.avgOilBar < 1.5
                  ? 'فشار روغن پایین'
                  : 'عادی'
              }
              statusTone={
                aggregates.avgCoolant >= 95 ||
                (aggregates.avgOilBar > 0 && aggregates.avgOilBar < 1.5)
                  ? 'critical'
                  : aggregates.avgCoolant >= 90
                  ? 'warning'
                  : 'normal'
              }
              zones={[
                { from: 30, to: 90, color: '#2E7D32' },
                { from: 90, to: 98, color: '#B7791F' },
                { from: 98, to: 120, color: '#C62828' },
              ]}
            />
          </section>

          {/* ROW 2: REAL-TIME TREND STREAM + COMPARATIVE VEHICLE BAR CHART */}
          <div className="grid grid-cols-12 gap-md">
            {/* Real-time Rolling Telemetry Line Chart (6/12) */}
            <article className="col-span-12 lg:col-span-6 bg-surface border border-border-standard rounded-sm overflow-hidden">
              <header className="px-md py-sm bg-surface-secondary border-b border-border-divider flex items-center justify-between">
                <div className="flex items-center gap-xs">
                  <Activity className="w-4 h-4 text-primary-action" aria-hidden="true" />
                  <h2 className="font-headline text-headline-sm text-text-primary">
                    روند لحظه‌ای سرعت و دور موتور
                  </h2>
                </div>
                <div className="flex items-center gap-md text-label-sm text-text-secondary">
                  <span className="flex items-center gap-xs">
                    <span className="w-2.5 h-[2px] bg-primary-action inline-block" />
                    سرعت (km/h)
                  </span>
                  <span className="flex items-center gap-xs">
                    <span className="w-2.5 h-[2px] bg-success inline-block" />
                    دور موتور
                  </span>
                </div>
              </header>

              <div className="p-md relative">
                <svg
                  viewBox="0 0 580 175"
                  className="w-full h-[180px]"
                  role="img"
                  aria-label="نمودار روند زنده سرعت و دور موتور"
                >
                  <g stroke="#E8EBEF" strokeWidth="1">
                    <line x1="36" y1="18" x2="556" y2="18" />
                    <line x1="36" y1="63" x2="556" y2="63" />
                    <line x1="36" y1="108" x2="556" y2="108" />
                    <line x1="36" y1="153" x2="556" y2="153" />
                  </g>
                  <g fill="#8B95A1" fontFamily="Fira Sans" fontSize="9" textAnchor="end">
                    <text x="30" y="21">40</text>
                    <text x="30" y="66">27</text>
                    <text x="30" y="111">13</text>
                    <text x="30" y="156">0</text>
                  </g>

                  {speedChartPoints && (
                    <polyline
                      fill="none"
                      stroke="#326A8C"
                      strokeWidth="2.4"
                      points={speedChartPoints}
                    />
                  )}
                  {rpmChartPoints && (
                    <polyline
                      fill="none"
                      stroke="#2E7D32"
                      strokeWidth="1.8"
                      strokeDasharray="5 3"
                      points={rpmChartPoints}
                    />
                  )}

                  {historyBuffer.map((pt, idx) => {
                    const x =
                      historyBuffer.length > 1
                        ? 36 + (idx / (historyBuffer.length - 1)) * 520
                        : 296;
                    const ySpd = 18 + (1 - Math.min(1, pt.avgSpeed / 40)) * 135;
                    return (
                      <g
                        key={idx}
                        onMouseEnter={() => setHoveredSampleIdx(idx)}
                        onMouseLeave={() => setHoveredSampleIdx(null)}
                        className="cursor-pointer"
                      >
                        <line
                          x1={x}
                          y1="18"
                          x2={x}
                          y2="153"
                          stroke={hoveredSampleIdx === idx ? '#7297B4' : 'transparent'}
                          strokeDasharray="2 2"
                        />
                        <circle
                          cx={x}
                          cy={ySpd}
                          r={hoveredSampleIdx === idx ? 4.5 : 2.8}
                          fill="#326A8C"
                        />
                        {(idx === 0 ||
                          idx === Math.floor(historyBuffer.length / 2) ||
                          idx === historyBuffer.length - 1) && (
                          <text
                            x={x}
                            y="169"
                            fill="#8B95A1"
                            fontFamily="Fira Sans"
                            fontSize="9"
                            textAnchor="middle"
                          >
                            {pt.time}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </svg>

                {hoveredSampleIdx !== null && historyBuffer[hoveredSampleIdx] && (
                  <div className="absolute top-3 left-4 bg-primary-dark text-on-primary px-sm py-xs rounded-sm text-label-sm shadow-sm flex items-center gap-sm tabular-nums">
                    <span dir="ltr" className="font-code">
                      {historyBuffer[hoveredSampleIdx].time}
                    </span>
                    <span>سرعت: {historyBuffer[hoveredSampleIdx].avgSpeed} km/h</span>
                    <span>دور: {historyBuffer[hoveredSampleIdx].avgRpm} RPM</span>
                  </div>
                )}
              </div>
            </article>

            {/* Comparative Bar Chart Across Selected Vehicles (6/12) */}
            <article className="col-span-12 lg:col-span-6 bg-surface border border-border-standard rounded-sm overflow-hidden">
              <header className="px-md py-sm bg-surface-secondary border-b border-border-divider flex flex-wrap items-center justify-between gap-sm">
                <div className="flex items-center gap-xs">
                  <Layers className="w-4 h-4 text-primary-action" aria-hidden="true" />
                  <h2 className="font-headline text-headline-sm text-text-primary">
                    مقایسه عملکرد خودروهای منتخب
                  </h2>
                </div>
                <div
                  className="inline-flex rounded-sm border border-border-input bg-surface overflow-hidden"
                  role="group"
                  aria-label="شاخص نمودار مقایسه‌ای"
                >
                  {[
                    { id: 'speed' as const, label: 'سرعت' },
                    { id: 'fuel' as const, label: 'سوخت' },
                    { id: 'containers' as const, label: 'کانتینر' },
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
                {(scopeMode === 'single' ? vehicles.slice(0, 6) : activeVehicles).map(
                  (v) => {
                    const isFocused = v.id === selectedVehicleId;
                    const fuelPct = Math.round(
                      (v.telemetry.fuelLevelLiters /
                        Math.max(1, v.telemetry.fuelCapacityLiters)) *
                        100
                    );
                    const pct =
                      chartMetric === 'speed'
                        ? Math.min(100, Math.round((v.speedKmh / 35) * 100))
                        : chartMetric === 'fuel'
                        ? fuelPct
                        : Math.min(100, Math.round((v.containersMovedToday / 30) * 100));

                    const valueText =
                      chartMetric === 'speed'
                        ? `${v.speedKmh} km/h`
                        : chartMetric === 'fuel'
                        ? `${fuelPct}% (${v.telemetry.fuelLevelLiters} L)`
                        : `${toPersianDigits(v.containersMovedToday)} کانتینر`;

                    const barColor =
                      chartMetric === 'speed' && v.speedKmh > 28
                        ? 'bg-warning'
                        : chartMetric === 'fuel' && fuelPct < 25
                        ? 'bg-critical'
                        : isFocused
                        ? 'bg-primary'
                        : 'bg-primary-action';

                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => {
                          onSelectVehicle(v.id);
                          setScopeMode('single');
                        }}
                        className={`w-full text-right p-xs rounded-sm hover:bg-surface-hover cursor-pointer block ${
                          isFocused ? 'bg-surface-selected/60' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between text-label-sm mb-[3px]">
                          <span className="flex items-center gap-sm">
                            <span dir="ltr" className="font-code font-medium text-text-primary">
                              {v.code}
                            </span>
                            <span className="text-text-secondary">{v.contractorName}</span>
                          </span>
                          <span dir="ltr" className="font-code text-text-primary tabular-nums">
                            {valueText}
                          </span>
                        </div>
                        <div className="h-2 bg-surface-table-header rounded-sm overflow-hidden">
                          <div
                            className={`h-full transition-all duration-200 ${barColor}`}
                            style={{ width: `${Math.max(4, pct)}%` }}
                          />
                        </div>
                      </button>
                    );
                  }
                )}
              </div>
            </article>
          </div>

          {/* ROW 3: COMPACT TELEMETRY & MINI-GAUGE MATRIX TABLE */}
          <section aria-label="جدول تله‌متری لحظه‌ای خودروهای منتخب">
            <div className="flex items-center justify-between mb-xs">
              <h2 className="font-headline text-headline-md text-text-primary">
                وضعیت لحظه‌ای سنسورها به تفکیک کشنده
              </h2>
              <span className="font-label text-label-sm text-text-secondary">
                کلیک روی هر خودرو برای نمایش پرونده ۳۶۰ یا نقشه زنده
              </span>
            </div>

            <div className="bg-surface border border-border-standard rounded-sm overflow-x-auto">
              <table className="w-full border-collapse text-right">
                <thead className="bg-surface-table-header border-b border-border-standard">
                  <tr className="h-[38px]">
                    <th className="px-md py-xs font-label text-label-md text-on-surface-table-header">
                      کد کشنده
                    </th>
                    <th className="px-md py-xs font-label text-label-md text-on-surface-table-header">
                      پیمانکار / راننده
                    </th>
                    <th className="px-md py-xs font-label text-label-md text-on-surface-table-header">
                      وضعیت
                    </th>
                    <th className="px-md py-xs font-label text-label-md text-on-surface-table-header">
                      سرعت / دور موتور
                    </th>
                    <th className="px-md py-xs font-label text-label-md text-on-surface-table-header">
                      سطح سوخت
                    </th>
                    <th className="px-md py-xs font-label text-label-md text-on-surface-table-header">
                      فشار روغن / دما
                    </th>
                    <th className="px-md py-xs font-label text-label-md text-on-surface-table-header">
                      عملیات
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-divider">
                  {activeVehicles.map((v) => {
                    const fuelPct = Math.round(
                      (v.telemetry.fuelLevelLiters /
                        Math.max(1, v.telemetry.fuelCapacityLiters)) *
                        100
                    );
                    const oilCritical =
                      v.telemetry.oilPressureBar > 0 && v.telemetry.oilPressureBar < 1.5;

                    return (
                      <tr key={v.id} className="h-[44px] hover:bg-surface-hover">
                        <td className="px-md py-xs">
                          <button
                            type="button"
                            onClick={() => {
                              onSelectVehicle(v.id);
                              setScopeMode('single');
                            }}
                            dir="ltr"
                            className="font-code text-code-sm font-semibold text-primary-action hover:underline cursor-pointer"
                          >
                            {v.code}
                          </button>
                        </td>
                        <td className="px-md py-xs">
                          <div className="font-body text-body-md text-text-primary">
                            {v.contractorName}
                          </div>
                          <div className="font-label text-label-sm text-text-secondary">
                            {v.driverName}
                          </div>
                        </td>
                        <td className="px-md py-xs font-label text-label-md">
                          <span
                            className={
                              v.status === 'moving'
                                ? 'text-success'
                                : v.status === 'idling'
                                ? 'text-idling'
                                : v.status === 'stopped'
                                ? 'text-warning'
                                : 'text-text-secondary'
                            }
                          >
                            {getStatusText(v.status)}
                          </span>
                        </td>
                        <td className="px-md py-xs tabular-nums">
                          <div dir="ltr" className="font-code text-code-sm text-text-primary">
                            {v.speedKmh} km/h
                          </div>
                          <div dir="ltr" className="font-code text-code-xs text-text-secondary">
                            {v.telemetry.rpm} RPM
                          </div>
                        </td>
                        <td className="px-md py-xs">
                          <div className="flex items-center gap-xs">
                            <Fuel className="w-3.5 h-3.5 text-primary-action shrink-0" aria-hidden="true" />
                            <div className="w-20 h-2 bg-surface-table-header rounded-sm overflow-hidden">
                              <div
                                className={`h-full ${
                                  fuelPct < 25 ? 'bg-critical' : 'bg-primary-action'
                                }`}
                                style={{ width: `${fuelPct}%` }}
                              />
                            </div>
                            <span dir="ltr" className="font-code text-code-xs tabular-nums">
                              {fuelPct}%
                            </span>
                          </div>
                        </td>
                        <td className="px-md py-xs tabular-nums">
                          <span
                            dir="ltr"
                            className={`font-code text-code-sm ${
                              oilCritical ? 'text-critical font-semibold' : 'text-text-primary'
                            }`}
                          >
                            {v.telemetry.oilPressureBar} bar
                          </span>
                          <span className="text-text-muted mx-1">·</span>
                          <span dir="ltr" className="font-code text-code-xs text-text-secondary">
                            {v.telemetry.coolantTempC} °C
                          </span>
                        </td>
                        <td className="px-md py-xs">
                          <div className="flex items-center gap-sm font-label text-label-sm">
                            <button
                              type="button"
                              onClick={() =>
                                onNavigate('vehicle360', {
                                  vehicleId: v.id,
                                  navId: 'fleet:vehicles',
                                })
                              }
                              className="text-primary-action hover:underline cursor-pointer whitespace-nowrap"
                            >
                              پرونده ۳۶۰
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onNavigate('live', {
                                  vehicleId: v.id,
                                  navId: 'live:map',
                                })
                              }
                              className="text-text-secondary hover:text-primary cursor-pointer whitespace-nowrap"
                            >
                              نقشه زنده
                            </button>
                          </div>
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
