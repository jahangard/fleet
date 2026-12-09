import React, { useMemo, useState } from 'react';
import { RadpooApiMonitor } from './RadpooApiMonitor';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  FileJson,
  History,
  Lock,
  Plus,
  RefreshCw,
  Server,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Upload,
  Wrench,
} from 'lucide-react';
import { toPersianDigits } from '../data/fleetData';
import {
  createMaintenanceSchedule,
  patchRadpooConfig,
  triggerRadpooSync,
  updateMaintenanceSchedule,
  uploadRadpooSnapshot,
  verifyRadpooHistory,
} from '../services/radpooApi';
import type { ScreenId } from '../types/fleet';
import type {
  PreventiveScheduleRecord,
  RadpooVerificationConfig,
  SanitizedRadpooStatePayload,
} from '../types/radpoo';

interface RadpooIntegrationHubProps {
  radpooState: SanitizedRadpooStatePayload;
  onStateUpdated: (next: SanitizedRadpooStatePayload) => void;
  onNavigate: (
    screen: ScreenId,
    options?: { vehicleId?: string; vehicleTab?: string; navId?: string }
  ) => void;
  onNotify: (msg: string) => void;
}

type HubTab =
  | 'overview'
  | 'api_monitor'
  | 'parameters'
  | 'safety_security'
  | 'maintenance'
  | 'snapshot';

export const RadpooIntegrationHub: React.FC<RadpooIntegrationHubProps> = ({
  radpooState,
  onStateUpdated,
  onNavigate,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<HubTab>('overview');
  const [syncing, setSyncing] = useState(false);

  // Snapshot upload state
  const [snapshotKind, setSnapshotKind] = useState<'auto' | 'objects' | 'locations' | 'messages'>(
    'auto'
  );
  const [snapshotJsonText, setSnapshotJsonText] = useState('');
  const [snapshotLabel, setSnapshotLabel] = useState(
    'اسنپ‌شات JSON مجاز RADPOO (تاریخی / غیرزنده)'
  );
  const [importing, setImporting] = useState(false);

  // History verify state
  const [historyVehicleId, setHistoryVehicleId] = useState(
    radpooState.vehicles[0]?.id ?? ''
  );
  const [historyWindowMin, setHistoryWindowMin] = useState(60);
  const [verifyingHistory, setVerifyingHistory] = useState(false);

  // Preventive maintenance creation form
  const [pmVehicleId, setPmVehicleId] = useState(radpooState.vehicles[0]?.id ?? '');
  const [pmType, setPmType] = useState<PreventiveScheduleRecord['scheduleType']>('calendar');
  const [pmTitle, setPmTitle] = useState('');
  const [pmInterval, setPmInterval] = useState('30');
  const [pmDueDate, setPmDueDate] = useState('');
  const [pmCost, setPmCost] = useState('');
  const [pmNotes, setPmNotes] = useState('');

  // Hardware threshold draft
  const activeThreshold = radpooState.verificationConfig.hardwareThresholds[0] ?? {
    hardwareName: 'FMB/FMC',
    minExternalVoltageRaw: 11500,
    minInternalBatteryPct: 25,
    minGsmSignal: 2,
    maxPdopRaw: 40,
    maxStaleMinutes: 30,
  };
  const [minVoltage, setMinVoltage] = useState(String(activeThreshold.minExternalVoltageRaw));
  const [minBatPct, setMinBatPct] = useState(String(activeThreshold.minInternalBatteryPct));
  const [minGsm, setMinGsm] = useState(String(activeThreshold.minGsmSignal));
  const [maxPdop, setMaxPdop] = useState(String(activeThreshold.maxPdopRaw));
  const [maxStale, setMaxStale] = useState(String(activeThreshold.maxStaleMinutes));

  const connectionBadge = useMemo(() => {
    switch (radpooState.connectionMode) {
      case 'live_direct':
        return { label: 'متصل مستقیم (Backend)', tone: 'bg-success-container text-on-success-container' };
      case 'live_gateway':
        return { label: 'متصل از طریق دروازه مجاز', tone: 'bg-success-container text-on-success-container' };
      case 'imported_snapshot':
        return { label: 'اسنپ‌شات تاریخی JSON (غیرزنده)', tone: 'bg-warning-container text-on-warning-container' };
      case 'connectivity_error':
        return { label: 'خطای اتصال به سرویس RADPOO', tone: 'bg-critical-container text-on-critical-container' };
      default:
        return { label: 'پیکربندی‌نشده (نیازمند RADPOO_API_KEY در سرور)', tone: 'bg-surface-secondary text-text-secondary' };
    }
  }, [radpooState.connectionMode]);

  const handleSync = async () => {
    setSyncing(true);
    try {
      const res = await triggerRadpooSync({ forceRefresh: true });
      onStateUpdated(res.state);
      onNotify(res.message);
    } catch {
      onNotify('خطا در ارتباط با سرور داخلی برای همگام‌سازی RADPOO');
    } finally {
      setSyncing(false);
    }
  };

  const handleImportSnapshot = async () => {
    if (!snapshotJsonText.trim()) {
      onNotify('ابتدا متن یا فایل JSON واقعی RADPOO را وارد کنید.');
      return;
    }
    setImporting(true);
    try {
      const parsed = JSON.parse(snapshotJsonText);
      const res = await uploadRadpooSnapshot({
        kind: snapshotKind,
        data: parsed,
        sourceLabel: snapshotLabel,
      });
      onStateUpdated(res.state);
      onNotify(res.message);
    } catch {
      onNotify('ساختار JSON نامعتبر است؛ لطفاً خروجی واقعی RADPOO را وارد کنید.');
    } finally {
      setImporting(false);
    }
  };

  const handleSnapshotFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSnapshotJsonText(reader.result);
        setSnapshotLabel(`اسنپ‌شات فایل: ${file.name} (تاریخی / غیرزنده)`);
      }
    };
    reader.readAsText(file);
  };

  const handleVerifyHistory = async () => {
    const targetId = historyVehicleId || radpooState.vehicles[0]?.id;
    if (!targetId) {
      onNotify('ابتدا ناوگان را همگام‌سازی یا اسنپ‌شات وارد کنید.');
      return;
    }
    setVerifyingHistory(true);
    try {
      const res = await verifyRadpooHistory(targetId, historyWindowMin);
      onStateUpdated(res.state);
      onNotify(res.message);
    } catch {
      onNotify('خطا در اجرای تست تاریخچه OBJECT_GET_MESSAGES');
    } finally {
      setVerifyingHistory(false);
    }
  };

  const handlePatchVerification = async (partial: Partial<RadpooVerificationConfig>) => {
    try {
      const res = await patchRadpooConfig({ verificationConfig: partial });
      onStateUpdated(res.state);
      onNotify('تنظیمات اعتبارسنجی پارامترهای RADPOO به‌روزرسانی شد.');
    } catch {
      onNotify('خطا در ذخیره تنظیمات اعتبارسنجی');
    }
  };

  const toggleEventKey = async (bucket: 'safety' | 'security', key: string) => {
    const curr =
      bucket === 'safety'
        ? radpooState.verificationConfig.verifiedSafetyEventKeys
        : radpooState.verificationConfig.verifiedSecurityEventKeys;
    const next = curr.includes(key) ? curr.filter((k) => k !== key) : [...curr, key];
    await handlePatchVerification(
      bucket === 'safety'
        ? { verifiedSafetyEventKeys: next }
        : { verifiedSecurityEventKeys: next }
    );
  };

  const handleSaveThresholds = async () => {
    try {
      const res = await patchRadpooConfig({
        hardwareThreshold: {
          hardwareName: activeThreshold.hardwareName,
          minExternalVoltageRaw: Number(minVoltage) || 11500,
          minInternalBatteryPct: Number(minBatPct) || 25,
          minGsmSignal: Number(minGsm) || 2,
          maxPdopRaw: Number(maxPdop) || 40,
          maxStaleMinutes: Number(maxStale) || 30,
        },
      });
      onStateUpdated(res.state);
      onNotify('آستانه‌های هشدار سخت‌افزاری ذخیره شد.');
    } catch {
      onNotify('خطا در ذخیره آستانه‌های سخت‌افزاری');
    }
  };

  const handleAddSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    const veh =
      radpooState.vehicles.find((v) => v.id === (pmVehicleId || radpooState.vehicles[0]?.id)) ??
      radpooState.vehicles[0];
    if (!veh || !pmTitle.trim()) {
      onNotify('خودرو و عنوان سرویس الزامی است.');
      return;
    }

    const intervalNum = Math.max(1, Number(pmInterval) || 1);
    const currentMetric =
      pmType === 'distance_km'
        ? veh.odometerKmNormalized ?? veh.io16KmNormalized
        : pmType === 'engine_hours'
        ? veh.engineHoursNormalized
        : null;

    const res = await createMaintenanceSchedule({
      vehicleId: veh.id,
      vehicleLabel: veh.displayName,
      scheduleType: pmType,
      title: pmTitle.trim(),
      intervalValue: intervalNum,
      lastCompletedValue: currentMetric,
      dueDate: pmDueDate || null,
      dueMetricValue: currentMetric !== null ? currentMetric + intervalNum : null,
      costToman: pmCost ? Number(pmCost) : null,
      notes: pmNotes,
    });
    onStateUpdated(res.state);
    setPmTitle('');
    setPmCost('');
    setPmNotes('');
    onNotify('برنامه نگهداری پیشگیرانه ثبت شد.');
  };

  const safetyEvents = radpooState.events.filter((e) => e.category === 'safety');
  const securityEvents = radpooState.events.filter((e) => e.category === 'security');

  return (
    <main className="flex-1 min-w-0 p-lg space-y-md">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-md pb-sm border-b border-border-standard">
        <div>
          <div className="flex items-center gap-xs font-label text-label-sm text-text-secondary">
            <span>سامانه</span>
            <span>/</span>
            <span>اتصال امن و کنترل داده‌های واقعی RADPOO</span>
          </div>
          <h1 className="font-headline text-headline-lg text-text-primary flex items-center gap-sm mt-[2px]">
            <Server className="w-5 h-5 text-primary-action" aria-hidden="true" />
            <span>مرکز یکپارچه‌سازی و اعتبارسنجی RADPOO</span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-sm">
          <span className={`px-sm py-xs rounded-sm font-label text-label-sm ${connectionBadge.tone}`}>
            {connectionBadge.label}
          </span>
          <button
            type="button"
            onClick={handleSync}
            disabled={syncing}
            className="h-[32px] px-md rounded-sm bg-primary-action text-on-primary-action hover:bg-primary-hover disabled:opacity-60 flex items-center gap-xs font-label text-label-md cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? 'در حال همگام‌سازی...' : 'همگام‌سازی سمت سرور'}</span>
          </button>
        </div>
      </div>

      {/* Historical Snapshot Warning */}
      {radpooState.isHistoricalSnapshot && (
        <div className="p-sm rounded-sm bg-warning-container/60 border border-warning/40 text-on-warning-container flex items-center gap-sm font-body text-body-md">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            حالت نمایش فعلی: <strong>اسنپ‌شات واقعی JSON (تاریخی / غیرزنده)</strong> — داده‌ها بدون
            شبیه‌سازی یا تولید مختصات جعلی مستقیماً از فایل مجاز وارد شده‌اند.
          </span>
        </div>
      )}

      {/* Top KPI Summary Cards (All dynamic!) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-md">
        <div className="bg-surface border border-border-standard rounded-sm p-md">
          <div className="font-label text-label-sm text-text-secondary">اندازه فعلی ناوگان (پویا)</div>
          <div className="font-kpi text-kpi-value mt-xs tabular-nums">
            {toPersianDigits(radpooState.fleetCount)} دستگاه
          </div>
          <div className="font-label text-label-sm text-text-muted mt-xs">
            دارای مختصات معتبر: {toPersianDigits(radpooState.validLocationCount)}
          </div>
        </div>

        <div className="bg-surface border border-border-standard rounded-sm p-md">
          <div className="font-label text-label-sm text-text-secondary">دسته‌بندی دسته‌های همگام‌سازی</div>
          <div className="font-kpi text-kpi-value mt-xs tabular-nums">
            {toPersianDigits(radpooState.syncMetrics.recommendedBatchCount)} دسته (۵تایی)
          </div>
          <div className="font-label text-label-sm text-text-muted mt-xs">
            نرخ تئوریک تاییدنشده (بازه ۱۰ثانیه): {radpooState.syncMetrics.theoreticalCycleRateRps} req/s
          </div>
        </div>

        <div className="bg-surface border border-border-standard rounded-sm p-md">
          <div className="font-label text-label-sm text-text-secondary">پارامترهای کشف‌شده تله‌متری</div>
          <div className="font-kpi text-kpi-value mt-xs tabular-nums">
            {toPersianDigits(radpooState.parameters.length)} کلید
          </div>
          <div className="font-label text-label-sm text-text-muted mt-xs">
            تاییدشده: {toPersianDigits(radpooState.parameters.filter((p) => p.verified).length)} کلید
          </div>
        </div>

        <div className="bg-surface border border-border-standard rounded-sm p-md">
          <div className="font-label text-label-sm text-text-secondary">وضعیت تاریخچه (MESSAGES)</div>
          <div className="font-headline text-headline-md mt-xs">
            {radpooState.historyStatus.kpisEnabled ? (
              <span className="text-success">تاییدشده با رکورد</span>
            ) : (
              <span className="text-warning">غیرفعال (در انتظار رکورد)</span>
            )}
          </div>
          <div className="font-label text-label-sm text-text-muted mt-xs">
            وضعیت اخیر: {radpooState.historyStatus.outcome}
          </div>
        </div>
      </section>

      {/* Navigation Tabs */}
      <div className="bg-surface border border-border-standard rounded-sm overflow-hidden">
        <div className="flex items-center gap-xs px-md bg-surface-secondary border-b border-border-standard overflow-x-auto">
          {[
            { id: 'overview' as HubTab, label: 'لاگ تست API و قابلیت‌های غیرفعال' },
            { id: 'api_monitor' as HubTab, label: 'مانیتور درخواست و پاسخ API' },
            { id: 'parameters' as HubTab, label: 'کشف پارامترها و تایید واحدها' },
            { id: 'safety_security' as HubTab, label: 'رفتار راننده و امنیت ردیاب' },
            { id: 'maintenance' as HubTab, label: 'نگهداری پیشگیرانه (PM)' },
            { id: 'snapshot' as HubTab, label: 'ورود اسنپ‌شات واقعی JSON و تست تاریخچه' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-md py-sm border-b-2 font-label text-label-md whitespace-nowrap cursor-pointer ${
                activeTab === t.id
                  ? 'border-primary-action text-primary font-medium'
                  : 'border-transparent text-text-secondary hover:text-text-primary'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {activeTab === 'api_monitor' && <RadpooApiMonitor />}

        {/* TAB 1: API LOG & UNSUPPORTED FEATURES */}
        {activeTab === 'overview' && (
          <div className="p-md space-y-md">
            <div className="p-sm rounded-sm bg-surface-secondary border border-border-divider flex flex-wrap items-center justify-between gap-sm">
              <div className="flex items-center gap-sm font-body text-body-md">
                <Lock className="w-4 h-4 text-primary-action shrink-0" />
                <span>
                  اعتبارنامه <code className="font-code text-code-xs">RADPOO_API_KEY</code> منحصراً
                  در بک‌اند خوانده می‌شود، هرگز به مرورگر ارسال نمی‌شود و هدر{' '}
                  <code className="font-code text-code-xs">Accept: application/json</code> ارسال
                  نمی‌گردد (رفع خطای HTTP 406). شماره‌های SIM، VIN و IMEI خام ماسک شده‌اند.
                </span>
              </div>
              <span className="font-label text-label-sm text-text-secondary">
                پولینگ خودکار:{' '}
                {radpooState.syncMetrics.autoPollingEnabled ? 'فعال' : 'متوقف تا تایید Rate Limit'}
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-md">
              <div className="lg:col-span-7 border border-border-standard rounded-sm overflow-hidden">
                <div className="px-md py-xs bg-surface-secondary border-b border-border-divider font-headline text-headline-sm">
                  گزارش تست‌های واقعی API و سرور
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-right border-collapse">
                    <thead className="bg-surface-table-header border-b border-border-standard">
                      <tr className="h-[34px] font-label text-label-sm">
                        <th className="px-sm">دستور</th>
                        <th className="px-sm">منبع</th>
                        <th className="px-sm">HTTP / مدت</th>
                        <th className="px-sm">رکورد</th>
                        <th className="px-sm">یادداشت</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-divider font-body text-body-sm">
                      {radpooState.apiTestLog.map((log) => (
                        <tr key={log.id} className="hover:bg-surface-hover">
                          <td dir="ltr" className="px-sm py-xs font-code text-code-xs text-right">
                            {log.command}
                          </td>
                          <td className="px-sm py-xs font-label text-label-sm">{log.source}</td>
                          <td dir="ltr" className="px-sm py-xs font-code text-code-xs text-right">
                            {log.httpStatus ?? '—'} · {log.durationMs !== null ? `${log.durationMs}ms` : '—'}
                          </td>
                          <td className="px-sm py-xs tabular-nums">{toPersianDigits(log.recordCount)}</td>
                          <td className="px-sm py-xs text-text-secondary">{log.note}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="lg:col-span-5 border border-border-standard rounded-sm overflow-hidden">
                <div className="px-md py-xs bg-surface-secondary border-b border-border-divider font-headline text-headline-sm">
                  قابلیت‌های غیرفعال / تاییدنشده در RADPOO
                </div>
                <div className="divide-y divide-border-divider">
                  {radpooState.unsupportedFeatures.map((uf) => (
                    <div key={uf.key} className="p-sm space-y-1">
                      <div className="font-label text-label-md text-text-primary flex items-center gap-xs">
                        <AlertTriangle className="w-3.5 h-3.5 text-warning shrink-0" />
                        <span>{uf.label}</span>
                      </div>
                      <p className="font-body text-label-sm text-text-secondary">{uf.reason}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: PARAMETER DISCOVERY & UNIT VERIFICATION */}
        {activeTab === 'parameters' && (
          <div className="p-md space-y-md">
            {/* Unit & Scaling Verification Controls */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-md">
              <div className="border border-border-standard rounded-sm p-md space-y-sm bg-surface-secondary/40">
                <div className="font-headline text-headline-sm flex items-center gap-xs">
                  <Sliders className="w-4 h-4 text-primary-action" />
                  <span>تایید واحدها و ضرایب تبدیل RADPOO (پیش‌فرض: بدون تبدیل کورکورانه)</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-sm font-body text-body-md">
                  <label className="space-y-1 block">
                    <span className="font-label text-label-sm text-text-secondary">واحد odometer موجودی:</span>
                    <select
                      value={radpooState.verificationConfig.odometerUnit}
                      onChange={(e) =>
                        void handlePatchVerification({
                          odometerUnit: e.target.value as RadpooVerificationConfig['odometerUnit'],
                        })
                      }
                      className="w-full h-[32px] px-sm rounded-sm border border-border-input bg-surface"
                    >
                      <option value="unverified">تاییدنشده (نمایش مقدار خام)</option>
                      <option value="km">کیلومتر (km)</option>
                      <option value="meters">متر (تبدیل ÷ ۱۰۰۰)</option>
                    </select>
                  </label>
                  <label className="space-y-1 block">
                    <span className="font-label text-label-sm text-text-secondary">واحد engine_hours:</span>
                    <select
                      value={radpooState.verificationConfig.engineHoursUnit}
                      onChange={(e) =>
                        void handlePatchVerification({
                          engineHoursUnit:
                            e.target.value as RadpooVerificationConfig['engineHoursUnit'],
                        })
                      }
                      className="w-full h-[32px] px-sm rounded-sm border border-border-input bg-surface"
                    >
                      <option value="unverified">تاییدنشده (نمایش مقدار خام)</option>
                      <option value="hours">ساعت (Hours)</option>
                      <option value="seconds">ثانیه (تبدیل ÷ ۳۶۰۰)</option>
                    </select>
                  </label>
                </div>
                <div className="space-y-xs pt-xs font-label text-label-sm">
                  <label className="flex items-center gap-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={radpooState.verificationConfig.applyTeltonikaVoltageScale}
                      onChange={(e) =>
                        void handlePatchVerification({
                          applyTeltonikaVoltageScale: e.target.checked,
                        })
                      }
                    />
                    <span>ضریب میلی‌ولت (×۰.۰۰۱) برای io66 / io67 تایید شده است</span>
                  </label>
                  <label className="flex items-center gap-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={radpooState.verificationConfig.applyTeltonikaPdopScale}
                      onChange={(e) =>
                        void handlePatchVerification({
                          applyTeltonikaPdopScale: e.target.checked,
                        })
                      }
                    />
                    <span>ضریب ۰.۱ برای io181 (PDOP) و io182 (HDOP) تایید شده است</span>
                  </label>
                  <label className="flex items-center gap-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={radpooState.verificationConfig.applyIo16MeterScale}
                      onChange={(e) =>
                        void handlePatchVerification({
                          applyIo16MeterScale: e.target.checked,
                        })
                      }
                    />
                    <span>مقدار io16 بر حسب متر است (تبدیل به کیلومتر ÷ ۱۰۰۰)</span>
                  </label>
                </div>
              </div>

              <div className="border border-border-standard rounded-sm p-md space-y-sm bg-surface-secondary/40">
                <div className="font-headline text-headline-sm">
                  آستانه‌های هشدار سلامت برق و ردیاب ({activeThreshold.hardwareName})
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-sm font-label text-label-sm">
                  <label className="space-y-1">
                    <span>حداقل ولتاژ تغذیه خام</span>
                    <input
                      type="number"
                      value={minVoltage}
                      onChange={(e) => setMinVoltage(e.target.value)}
                      className="w-full h-[30px] px-xs rounded-sm border border-border-input bg-surface font-code"
                    />
                  </label>
                  <label className="space-y-1">
                    <span>حداقل شارژ باتری داخلی ٪</span>
                    <input
                      type="number"
                      value={minBatPct}
                      onChange={(e) => setMinBatPct(e.target.value)}
                      className="w-full h-[30px] px-xs rounded-sm border border-border-input bg-surface font-code"
                    />
                  </label>
                  <label className="space-y-1">
                    <span>حداقل سیگنال GSM</span>
                    <input
                      type="number"
                      value={minGsm}
                      onChange={(e) => setMinGsm(e.target.value)}
                      className="w-full h-[30px] px-xs rounded-sm border border-border-input bg-surface font-code"
                    />
                  </label>
                  <label className="space-y-1">
                    <span>حداکثر PDOP مجاز</span>
                    <input
                      type="number"
                      value={maxPdop}
                      onChange={(e) => setMaxPdop(e.target.value)}
                      className="w-full h-[30px] px-xs rounded-sm border border-border-input bg-surface font-code"
                    />
                  </label>
                  <label className="space-y-1">
                    <span>مهلت قطعی داده (دقیقه)</span>
                    <input
                      type="number"
                      value={maxStale}
                      onChange={(e) => setMaxStale(e.target.value)}
                      className="w-full h-[30px] px-xs rounded-sm border border-border-input bg-surface font-code"
                    />
                  </label>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSaveThresholds()}
                  className="h-[30px] px-md rounded-sm bg-primary text-on-primary font-label text-label-sm cursor-pointer"
                >
                  ذخیره آستانه‌های سخت‌افزاری
                </button>
              </div>
            </div>

            {/* Discovered Parameters Dictionary Table */}
            <div className="border border-border-standard rounded-sm overflow-x-auto">
              <table className="w-full text-right border-collapse">
                <thead className="bg-surface-table-header border-b border-border-standard">
                  <tr className="h-[36px] font-label text-label-sm">
                    <th className="px-sm">کلید خام</th>
                    <th className="px-sm">تعریف پیشنهادی Teltonika AVL (موقتی)</th>
                    <th className="px-sm">وضعیت</th>
                    <th className="px-sm">مشاهده در ردیاب‌ها</th>
                    <th className="px-sm">بازه / نمونه‌ها</th>
                    <th className="px-sm">یادداشت احتیاطی و ضریب</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-divider font-body text-body-sm">
                  {radpooState.parameters.map((p) => (
                    <tr key={p.key} className="hover:bg-surface-hover">
                      <td dir="ltr" className="px-sm py-xs font-code text-code-xs font-medium text-right">
                        {p.key}
                      </td>
                      <td className="px-sm py-xs">{p.candidateDefinition}</td>
                      <td className="px-sm py-xs font-label text-label-sm">
                        {p.verified ? (
                          <span className="text-success">تاییدشده</span>
                        ) : (
                          <span className="text-warning">موقتی / تاییدنشده</span>
                        )}
                      </td>
                      <td className="px-sm py-xs tabular-nums">
                        {toPersianDigits(p.observedTrackerCount)}
                      </td>
                      <td dir="ltr" className="px-sm py-xs font-code text-code-xs text-right">
                        {p.observedSamples.length > 0
                          ? p.observedSamples.join(', ')
                          : 'در انتظار اسکن ناوگان'}
                      </td>
                      <td className="px-sm py-xs text-text-secondary">
                        <div>{p.multiplierNote}</div>
                        {p.cautionNote && (
                          <div className="text-critical font-label text-label-sm mt-[2px]">
                            هشدار: {p.cautionNote}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: DRIVER BEHAVIOR & SECURITY */}
        {activeTab === 'safety_security' && (
          <div className="p-md space-y-md">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-md">
              <div className="border border-border-standard rounded-sm p-md space-y-sm">
                <div className="font-headline text-headline-sm flex items-center gap-xs">
                  <ShieldCheck className="w-4 h-4 text-primary-action" />
                  <span>نگاشت تاییدشده رفتار راننده و ایمنی</span>
                </div>
                <p className="font-body text-label-sm text-text-secondary">
                  صرف وجود کلید <code className="font-code">io253</code> یا{' '}
                  <code className="font-code">io247</code> به معنای وقوع رویداد نیست. رویداد فقط
                  با مقدار فعال غیردرونی، بدون تکرار و با انتساب معتبر به راننده ثبت می‌شود.
                </p>
                <div className="flex flex-wrap gap-sm font-label text-label-sm">
                  {[
                    { key: 'io253', label: 'io253 (شتاب / ترمز / پیچ شدید)' },
                    { key: 'io247', label: 'io247 (تشخیص احتمالی تصادف)' },
                  ].map((item) => (
                    <label
                      key={item.key}
                      className="flex items-center gap-xs px-sm py-xs border border-border-divider rounded-sm cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={radpooState.verificationConfig.verifiedSafetyEventKeys.includes(
                          item.key
                        )}
                        onChange={() => void toggleEventKey('safety', item.key)}
                      />
                      <span>{item.label}</span>
                    </label>
                  ))}
                </div>
                <div className="border-t border-border-divider pt-sm space-y-xs">
                  {safetyEvents.length === 0 ? (
                    <div className="text-text-secondary font-body text-label-sm">
                      هیچ رویداد تاییدشده رفتار راننده تاکنون ثبت نشده است.
                    </div>
                  ) : (
                    safetyEvents.slice(0, 8).map((ev) => (
                      <div
                        key={ev.dedupKey}
                        className="p-xs rounded-sm bg-surface-secondary border border-border-divider flex items-center justify-between text-label-sm"
                      >
                        <div>
                          <div className="font-medium text-text-primary">
                            {ev.eventType} — {ev.vehicleLabel}
                          </div>
                          <div className="text-text-secondary">{ev.statusLabel}</div>
                        </div>
                        <span dir="ltr" className="font-code text-code-xs">
                          {ev.timestamp ?? '—'}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="border border-border-standard rounded-sm p-md space-y-sm">
                <div className="font-headline text-headline-sm flex items-center gap-xs">
                  <ShieldAlert className="w-4 h-4 text-critical" />
                  <span>نگاشت تاییدشده امنیت و دسترسی‌پذیری ردیاب</span>
                </div>
                <p className="font-body text-label-sm text-text-secondary">
                  کلیه هشدارهای بکسل، جمر، قطع تغذیه و جداشدن ردیاب به‌صورت «گزارش‌شده / مشکوک»
                  ثبت می‌شوند و به‌عنوان حادثه تاییدشده مستقل تلقی نمی‌گردند.
                </p>
                <div className="flex flex-wrap gap-sm font-label text-label-sm">
                  {[
                    { key: 'io246', label: 'io246 (احتمال بکسل)' },
                    { key: 'io252', label: 'io252 (احتمال جداشدن ردیاب)' },
                    { key: 'io249', label: 'io249 (احتمال تداخل/جمر)' },
                  ].map((item) => (
                    <label
                      key={item.key}
                      className="flex items-center gap-xs px-sm py-xs border border-border-divider rounded-sm cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={radpooState.verificationConfig.verifiedSecurityEventKeys.includes(
                          item.key
                        )}
                        onChange={() => void toggleEventKey('security', item.key)}
                      />
                      <span>{item.label}</span>
                    </label>
                  ))}
                </div>
                <div className="border-t border-border-divider pt-sm space-y-xs">
                  {securityEvents.length === 0 ? (
                    <div className="text-text-secondary font-body text-label-sm">
                      هیچ رویداد مشکوک امنیتی تاییدشده ثبت نشده است.
                    </div>
                  ) : (
                    securityEvents.slice(0, 8).map((ev) => (
                      <div
                        key={ev.dedupKey}
                        className="p-xs rounded-sm bg-critical-container/25 border border-critical/30 flex items-center justify-between text-label-sm"
                      >
                        <div>
                          <div className="font-medium text-critical">
                            {ev.eventType} — {ev.vehicleLabel}
                          </div>
                          <div className="text-text-secondary">{ev.statusLabel}</div>
                        </div>
                        <span dir="ltr" className="font-code text-code-xs">
                          {ev.timestamp ?? '—'}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: PREVENTIVE MAINTENANCE */}
        {activeTab === 'maintenance' && (
          <div className="p-md space-y-md">
            <form
              onSubmit={(e) => void handleAddSchedule(e)}
              className="border border-border-standard rounded-sm p-md bg-surface-secondary/40 space-y-sm"
            >
              <div className="font-headline text-headline-sm flex items-center gap-xs">
                <Wrench className="w-4 h-4 text-primary-action" />
                <span>ثبت برنامه نگهداری پیشگیرانه (مبتنی بر تقویم، مسافت یا ساعت کارکرد تاییدشده)</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-sm font-label text-label-sm">
                <select
                  value={pmVehicleId}
                  onChange={(e) => setPmVehicleId(e.target.value)}
                  className="h-[32px] px-xs rounded-sm border border-border-input bg-surface"
                >
                  {radpooState.vehicles.length === 0 ? (
                    <option value="">ابتدا ناوگان را بارگذاری کنید</option>
                  ) : (
                    radpooState.vehicles.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.displayName} ({v.maskedImei})
                      </option>
                    ))
                  )}
                </select>
                <select
                  value={pmType}
                  onChange={(e) =>
                    setPmType(e.target.value as PreventiveScheduleRecord['scheduleType'])
                  }
                  className="h-[32px] px-xs rounded-sm border border-border-input bg-surface"
                >
                  <option value="calendar">برنامه زمانی (تقویمی)</option>
                  <option value="distance_km">مبتنی بر مسافت (odometer / io16)</option>
                  <option value="engine_hours">مبتنی بر ساعت کارکرد (engine_hours)</option>
                </select>
                <input
                  type="text"
                  placeholder="عنوان سرویس (مثلاً تعویض روغن)"
                  value={pmTitle}
                  onChange={(e) => setPmTitle(e.target.value)}
                  className="h-[32px] px-xs rounded-sm border border-border-input bg-surface"
                />
                <input
                  type="number"
                  placeholder="بازه دوره (کیلومتر/ساعت/روز)"
                  value={pmInterval}
                  onChange={(e) => setPmInterval(e.target.value)}
                  className="h-[32px] px-xs rounded-sm border border-border-input bg-surface font-code"
                />
                <input
                  type="text"
                  placeholder="تاریخ سررسید (اختیاری)"
                  value={pmDueDate}
                  onChange={(e) => setPmDueDate(e.target.value)}
                  className="h-[32px] px-xs rounded-sm border border-border-input bg-surface font-code"
                />
                <input
                  type="number"
                  placeholder="برآورد هزینه (تومان)"
                  value={pmCost}
                  onChange={(e) => setPmCost(e.target.value)}
                  className="h-[32px] px-xs rounded-sm border border-border-input bg-surface font-code"
                />
              </div>
              <div className="flex flex-wrap items-center gap-sm">
                <input
                  type="text"
                  placeholder="توضیحات تکمیلی یا قطعات..."
                  value={pmNotes}
                  onChange={(e) => setPmNotes(e.target.value)}
                  className="flex-1 min-w-[220px] h-[32px] px-xs rounded-sm border border-border-input bg-surface text-body-md"
                />
                <button
                  type="submit"
                  disabled={radpooState.vehicles.length === 0}
                  className="h-[32px] px-md rounded-sm bg-primary-action text-on-primary-action disabled:opacity-50 flex items-center gap-xs font-label text-label-md cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>ثبت برنامه PM</span>
                </button>
              </div>
            </form>

            {radpooState.maintenanceSchedules.length === 0 ? (
              <div className="p-md border border-border-divider rounded-sm text-center text-text-secondary font-body text-body-md">
                هنوز هیچ رکورد نگهداری پیشگیرانه‌ای ثبت نشده است (داده‌های ساختگی حذف شده‌اند).
              </div>
            ) : (
              <div className="border border-border-standard rounded-sm overflow-x-auto">
                <table className="w-full text-right border-collapse">
                  <thead className="bg-surface-table-header border-b border-border-standard">
                    <tr className="h-[36px] font-label text-label-sm">
                      <th className="px-sm">خودرو</th>
                      <th className="px-sm">عنوان سرویس</th>
                      <th className="px-sm">نوع معیار</th>
                      <th className="px-sm">بازه / هدف</th>
                      <th className="px-sm">هزینه (تومان)</th>
                      <th className="px-sm">وضعیت</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-divider font-body text-body-sm">
                    {radpooState.maintenanceSchedules.map((m) => (
                      <tr key={m.id} className="hover:bg-surface-hover">
                        <td className="px-sm py-xs font-medium">{m.vehicleLabel}</td>
                        <td className="px-sm py-xs">{m.title}</td>
                        <td className="px-sm py-xs">{m.scheduleType}</td>
                        <td dir="ltr" className="px-sm py-xs font-code text-code-xs text-right">
                          {m.dueMetricValue ?? m.dueDate ?? m.intervalValue}
                        </td>
                        <td className="px-sm py-xs tabular-nums">
                          {m.costToman !== null ? toPersianDigits(m.costToman.toLocaleString()) : '—'}
                        </td>
                        <td className="px-sm py-xs">
                          <select
                            value={m.status}
                            onChange={async (e) => {
                              const next = await updateMaintenanceSchedule(
                                m.id,
                                e.target.value as PreventiveScheduleRecord['status']
                              );
                              onStateUpdated(next.state);
                            }}
                            className="h-[26px] px-xs rounded-sm border border-border-input bg-surface font-label text-label-sm"
                          >
                            <option value="ثبت‌شده">ثبت‌شده</option>
                            <option value="نزدیک سررسید">نزدیک سررسید</option>
                            <option value="سررسید گذشته">سررسید گذشته</option>
                            <option value="تکمیل‌شده">تکمیل‌شده</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 5: AUTHORIZED JSON SNAPSHOT IMPORT & BOUNDED HISTORY TEST */}
        {activeTab === 'snapshot' && (
          <div className="p-md grid grid-cols-1 lg:grid-cols-12 gap-md">
            <div className="lg:col-span-7 border border-border-standard rounded-sm p-md space-y-sm">
              <div className="font-headline text-headline-sm flex items-center gap-xs">
                <FileJson className="w-4 h-4 text-primary-action" />
                <span>بارگذاری اسنپ‌شات واقعی JSON از خروجی RADPOO (تاریخی / غیرزنده)</span>
              </div>
              <p className="font-body text-label-sm text-text-secondary">
                پشتیبانی کامل از سه ساختار تائیدشده خروجی RADPOO: شیء تکی تله‌متری، آرایه اشیاء
                تله‌متری، و شیء کلیدگذاری‌شده با IMEI (همچنین لیست ۱۳ فیلدی USER_GET_OBJECTS یا
                بسته ترکیبی <code className="font-code">{`{ objects, locations }`}</code>).
              </p>

              <div className="flex flex-wrap items-center gap-sm font-label text-label-sm">
                <select
                  value={snapshotKind}
                  onChange={(e) => setSnapshotKind(e.target.value as typeof snapshotKind)}
                  className="h-[32px] px-sm rounded-sm border border-border-input bg-surface"
                >
                  <option value="auto">تشخیص خودکار نوع خروجی</option>
                  <option value="objects">لیست موجودی ناوگان (USER_GET_OBJECTS)</option>
                  <option value="locations">موقعیت‌های تله‌متری (OBJECT_GET_LOCATIONS)</option>
                  <option value="messages">پیام‌های تاریخی (OBJECT_GET_MESSAGES)</option>
                </select>

                <label className="h-[32px] px-sm rounded-sm border border-border-input bg-surface-secondary hover:bg-surface-hover inline-flex items-center gap-xs cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-primary-action" />
                  <span>انتخاب فایل JSON</span>
                  <input type="file" accept=".json,application/json" onChange={handleSnapshotFile} className="hidden" />
                </label>

                <input
                  type="text"
                  value={snapshotLabel}
                  onChange={(e) => setSnapshotLabel(e.target.value)}
                  className="flex-1 min-w-[200px] h-[32px] px-xs rounded-sm border border-border-input bg-surface"
                  placeholder="برچسب منبع اسنپ‌شات..."
                />
              </div>

              <textarea
                rows={8}
                dir="ltr"
                value={snapshotJsonText}
                onChange={(e) => setSnapshotJsonText(e.target.value)}
                placeholder='{"objects": [...], "locations": [...]} یا خروجی مستقیم RADPOO JSON'
                className="w-full p-sm rounded-sm border border-border-input bg-surface font-code text-code-xs focus:border-border-focus focus:outline-none"
              />

              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => void handleImportSnapshot()}
                  disabled={importing}
                  className="h-[34px] px-md rounded-sm bg-primary-action text-on-primary-action hover:bg-primary-hover disabled:opacity-50 font-label text-label-md flex items-center gap-xs cursor-pointer"
                >
                  <Database className="w-4 h-4" />
                  <span>{importing ? 'در حال اعتبارسنجی...' : 'وارد کردن اسنپ‌شات واقعی'}</span>
                </button>
                {radpooState.fleetCount > 0 && (
                  <button
                    type="button"
                    onClick={() => onNavigate('live', { navId: 'live:map' })}
                    className="font-label text-label-sm text-primary-action hover:underline cursor-pointer"
                  >
                    مشاهده ناوگان در نقشه زنده ←
                  </button>
                )}
              </div>
            </div>

            <div className="lg:col-span-5 border border-border-standard rounded-sm p-md space-y-sm">
              <div className="font-headline text-headline-sm flex items-center gap-xs">
                <History className="w-4 h-4 text-primary-action" />
                <span>تست بازه تاریخچه (OBJECT_GET_MESSAGES)</span>
              </div>
              <p className="font-body text-label-sm text-text-secondary">
                شاخص‌های تاریخی تا زمانی که یک درخواست واقعی با رکورد معتبر در بازه{' '}
                <code className="font-code">dt_tracker</code> تایید نشود غیرفعال باقی می‌مانند.
              </p>

              <div className="space-y-sm font-label text-label-sm">
                <select
                  value={historyVehicleId}
                  onChange={(e) => setHistoryVehicleId(e.target.value)}
                  className="w-full h-[32px] px-xs rounded-sm border border-border-input bg-surface"
                >
                  {radpooState.vehicles.length === 0 ? (
                    <option value="">ابتدا لیست خودروها را دریافت کنید</option>
                  ) : (
                    radpooState.vehicles.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.displayName} ({v.dtTracker || 'بدون timestamp'})
                      </option>
                    ))
                  )}
                </select>

                <label className="flex items-center justify-between gap-sm">
                  <span>پنجره زمانی قبل از آخرین موقعیت (دقیقه):</span>
                  <input
                    type="number"
                    min={15}
                    max={1440}
                    value={historyWindowMin}
                    onChange={(e) => setHistoryWindowMin(Number(e.target.value) || 60)}
                    className="w-24 h-[30px] px-xs rounded-sm border border-border-input bg-surface font-code"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => void handleVerifyHistory()}
                  disabled={verifyingHistory || radpooState.vehicles.length === 0}
                  className="w-full h-[34px] rounded-sm bg-primary text-on-primary disabled:opacity-50 font-label text-label-md cursor-pointer"
                >
                  {verifyingHistory ? 'در حال بررسی...' : 'اجرای تست بازه تاریخی با آخرین dt_tracker'}
                </button>
              </div>

              <div className="p-sm rounded-sm bg-surface-secondary border border-border-divider space-y-xs text-label-sm">
                <div className="flex items-center gap-xs font-medium">
                  <CheckCircle2
                    className={`w-4 h-4 ${
                      radpooState.historyStatus.kpisEnabled ? 'text-success' : 'text-warning'
                    }`}
                  />
                  <span>وضعیت: {radpooState.historyStatus.outcome}</span>
                </div>
                <p className="text-text-secondary font-body">
                  {radpooState.historyStatus.lastMessage}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
};
