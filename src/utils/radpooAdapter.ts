import { TERMINAL_ZONES } from '../data/fleetData';
import type { FleetAlert, Vehicle, VehicleStatus, VehicleType } from '../types/fleet';
import type {
  HardwareThresholdConfig,
  PreventiveScheduleRecord,
  RadpooEventRecord,
  RadpooVerificationConfig,
  SanitizedVehicleRecord,
} from '../types/radpoo';

function inferZoneFromCoords(lat: number | null, lng: number | null): {
  id: string;
  name: string;
} {
  if (lat === null || lng === null) {
    return { id: 'unlocated', name: 'بدون مختصات معتبر' };
  }
  for (const z of TERMINAL_ZONES) {
    const [[minLat, minLng], [maxLat, maxLng]] = z.geoBounds;
    if (lat >= minLat && lat <= maxLat && lng >= minLng && lng <= maxLng) {
      return { id: z.id, name: z.name };
    }
  }
  return { id: 'outside-zones', name: 'محدوده اسکله / خارج زون تعریف‌شده' };
}

function inferVehicleType(rec: SanitizedVehicleRecord): VehicleType {
  const hint = `${rec.displayName} ${rec.reportedModelUnverified ?? ''}`.toLowerCase();
  if (
    hint.includes('سواری') ||
    hint.includes('sedan') ||
    hint.includes('peugeot') ||
    hint.includes('samand') ||
    hint.includes('pride') ||
    hint.includes('dena') ||
    hint.includes('tara') ||
    hint.includes('پارس') ||
    hint.includes('سمند')
  ) {
    return 'sedan';
  }
  return 'truck';
}

function computeVehicleHealthAlerts(
  rec: SanitizedVehicleRecord,
  cfg: RadpooVerificationConfig
): string[] {
  const issues: string[] = [];
  const hwCfg: HardwareThresholdConfig | undefined =
    cfg.hardwareThresholds.find(
      (h) =>
        rec.hardwareDevice &&
        rec.hardwareDevice.toLowerCase().includes(h.hardwareName.toLowerCase())
    ) ?? cfg.hardwareThresholds[0];

  if (rec.communicationInterrupted) {
    issues.push('انقطاع ارتباط تله‌متری با ردیاب');
  }
  if (rec.subscriptionExpired) {
    issues.push('اتمام اعتبار سرویس اشتراک ردیاب');
  }
  const extRaw = rec.electrical.externalVoltage.rawValue;
  if (
    typeof extRaw === 'number' &&
    hwCfg &&
    extRaw > 0 &&
    extRaw < hwCfg.minExternalVoltageRaw
  ) {
    issues.push('افت ولتاژ تغذیه خارجی خودرو');
  }
  const batPct = rec.electrical.trackerBatteryPct.value;
  if (typeof batPct === 'number' && hwCfg && batPct < hwCfg.minInternalBatteryPct) {
    issues.push('کاهش شارژ باتری داخلی ردیاب');
  }
  const gsm = rec.electrical.gsmSignal.value;
  if (typeof gsm === 'number' && hwCfg && gsm < hwCfg.minGsmSignal) {
    issues.push('ضعف سیگنال مخابراتی GSM');
  }
  const pdopRaw = rec.electrical.pdop.rawValue;
  if (typeof pdopRaw === 'number' && hwCfg && pdopRaw > hwCfg.maxPdopRaw) {
    issues.push('کاهش دقت موقعیت‌یابی GNSS (PDOP بالا)');
  }
  return issues;
}

export function adaptRadpooVehicles(
  records: SanitizedVehicleRecord[],
  cfg: RadpooVerificationConfig,
  events: RadpooEventRecord[],
  schedules: PreventiveScheduleRecord[]
): Vehicle[] {
  return records.map((rec) => {
    const speed = rec.speedKmh ?? 0;
    const ignitionVal = rec.electrical.ignition.value;
    const movementVal = rec.electrical.movement.value;

    let status: VehicleStatus = 'unknown';
    if (rec.communicationInterrupted) {
      status = 'offline';
    } else if (!rec.locValid || rec.freshnessSeconds === null || rec.speedKmh === null) {
      status = 'unknown';
    } else if (speed > 2 || movementVal === 1) {
      status = 'moving';
    } else if (ignitionVal === 1 && speed <= 2) {
      status = 'idling';
    } else if (rec.dtTracker || rec.locValid) {
      status = 'stopped';
    }

    const zone = inferZoneFromCoords(rec.lat, rec.lng);
    const healthIssues = computeVehicleHealthAlerts(rec, cfg);
    const vehicleEvents = events.filter((e) => e.vehicleId === rec.id);
    const totalAlertCount = healthIssues.length + vehicleEvents.length;
    const hasCritical =
      rec.communicationInterrupted ||
      vehicleEvents.some((e) => e.category === 'security' || e.rawKey === 'io247') ||
      healthIssues.some((msg) => msg.includes('ولتاژ'));

    const vehicleSchedules = schedules.filter((s) => s.vehicleId === rec.id);
    const upcomingPm = vehicleSchedules.slice(0, 3).map((s) => ({
      title: s.title,
      dueInfo: s.dueDate
        ? `سررسید: ${s.dueDate}`
        : s.dueMetricValue !== null
        ? `هدف: ${s.dueMetricValue}`
        : `دوره: ${s.intervalValue}`,
      urgent: s.status === 'سررسید گذشته' || s.status === 'نزدیک سررسید',
    }));

    const timePart = rec.dtTracker?.split(' ')[1] || rec.dtServer?.split(' ')[1] || '—';

    return {
      id: rec.id,
      code: rec.displayName,
      vehicleType: inferVehicleType(rec),
      model: rec.reportedModelUnverified
        ? `${rec.reportedModelUnverified} (مدل تاییدنشده)`
        : rec.hardwareDevice || 'نامشخص (تاییدنشده)',
      plate: rec.plateNumber || rec.transitNumber || 'ثبت‌نشده',
      contractorId: 'radpoo-fleet',
      contractorName: 'ناوگان مجاز RADPOO',
      driverName: rec.driverName || 'راننده تخصیص‌داده‌نشده',
      driverPhone: 'محرمانه',
      status,
      speedKmh: speed,
      engineOn: ignitionVal === 1,
      technicalReadiness: rec.serviceStatus,
      currentZoneId: zone.id,
      currentZoneName: zone.name,
      lat: rec.lat,
      lng: rec.lng,
      mapX: 0,
      mapY: 0,
      headingDeg: rec.courseDegrees ?? 0,
      lastUpdateTime: timePart,
      lastUpdateDateTime: rec.dtTracker || rec.dtServer || 'بدون مهر زمانی',
      trackerId: `${rec.hardwareDevice ? `${rec.hardwareDevice} · ` : ''}${rec.maskedImei}`,
      hasCriticalAlert: hasCritical,
      alertCount: totalAlertCount,
      liveAlarmType: hasCritical ? 'critical_sensor' : null,
      containersMovedToday: null,
      timeUtilizationPct: null,
      fuelConsumedTodayLiters: null,
      idleFuelTodayLiters: null,
      telemetry: {
        // Explicit null for unverified/unsupported CANbus & engine diagnostics
        oilPressureBar: null,
        coolantTempC: null,
        transmissionOilTempC: null,
        alternatorVoltage: rec.electrical.externalVoltage.value,
        fuelRailPressureBar: null,
        fuelLevelLiters: null,
        fuelCapacityLiters: null,
        engineHours: rec.engineHoursNormalized,
        odometerKm: rec.odometerKmNormalized ?? rec.io16KmNormalized,
        todayDistanceKm: null,
        rpm: null,
        satellites: rec.electrical.gnssStatus.value,
        signalStrengthPct: rec.electrical.gsmSignal.value,
        batteryVoltage: rec.electrical.internalBatteryVoltage.value,
      },
      timeline: [],
      routePoints: [],
      geoRoute: [],
      lastRepair: null,
      upcomingPm,
      radpoo: rec,
    };
  });
}

export function adaptRadpooAlerts(
  records: SanitizedVehicleRecord[],
  cfg: RadpooVerificationConfig,
  events: RadpooEventRecord[]
): FleetAlert[] {
  const alerts: FleetAlert[] = [];

  for (const ev of events) {
    alerts.push({
      id: ev.dedupKey,
      vehicleCode: ev.vehicleLabel,
      contractorName: ev.driverName || 'تخصیص‌داده‌نشده',
      zoneName: 'محدوده ناوگان RADPOO',
      title: ev.eventType,
      description: `${ev.statusLabel} · منبع: ${ev.source} (${ev.rawKey}=${String(ev.rawValue)})`,
      severity: ev.category === 'security' || ev.rawKey === 'io247' ? 'critical' : 'high',
      severityLabel: ev.category === 'security' ? 'امنیتی (مشکوک)' : 'ایمنی',
      time: ev.timestamp || 'نامشخص',
      status: 'جدید',
      unit: ev.category === 'security' ? 'حراست و فنی' : 'ایمنی تردد',
      impact: 'گزارش‌شده توسط تله‌متری تاییدشده',
    });
  }

  for (const rec of records) {
    const issues = computeVehicleHealthAlerts(rec, cfg);
    issues.forEach((issue, idx) => {
      alerts.push({
        id: `HEALTH-${rec.id}-${idx}`,
        vehicleCode: rec.displayName,
        contractorName: rec.driverName || 'تخصیص‌داده‌نشده',
        zoneName: rec.hardwareDevice || 'سخت‌افزار نامشخص',
        title: issue,
        description: `منبع: ${rec.dataSourceLabel} | زمان ردیاب: ${rec.dtTracker || 'ناموجود'}`,
        severity: rec.communicationInterrupted || issue.includes('ولتاژ') ? 'critical' : 'medium',
        severityLabel:
          rec.communicationInterrupted || issue.includes('ولتاژ') ? 'بحرانی' : 'هشدار فنی',
        time: rec.dtTracker || rec.dtServer || '—',
        status: 'جدید',
        unit: 'پایش سلامت ردیاب و برق',
        impact: 'پایش آستانه سخت‌افزاری',
      });
    });
  }

  return alerts;
}
