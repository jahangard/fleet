import { movementTransition, parseProviderTimestamp } from './radpooProtocol.ts';
import type {
  ApiTestLogEntry,
  ConnectionMode,
  HistoryOutcomeState,
  PreventiveScheduleRecord,
  ProvisionalParameterEntry,
  RadpooEventRecord,
  RadpooFleetObject,
  RadpooVerificationConfig,
  SanitizedRadpooStatePayload,
  SanitizedVehicleRecord,
} from './radpooTypes.ts';
import {
  buildSanitizedVehicleRecord,
  hashImeiSurrogate,
  type ParsedLocationRecord,
  updateParameterDiscovery,
} from './radpooParser.ts';

function createBaselineParameterRegistry(): Map<string, ProvisionalParameterEntry> {
  const entries: ProvisionalParameterEntry[] = [
    {
      key: 'io1',
      candidateDefinition: 'Digital Input 1 (ورودی دیجیتال ۱)',
      category: 'io_generic',
      verified: false,
      multiplierNote: 'باینری ۰/۱ (موقتی تا زمان تایید سیم‌کشی)',
      multiplierVerified: false,
      observedTrackerCount: 0,
      observedSamples: [],
      minValue: null,
      maxValue: null,
    },
    {
      key: 'io9',
      candidateDefinition: 'Analog Input 1 (ورودی آنالوگ ۱)',
      category: 'io_generic',
      verified: false,
      multiplierNote: 'نباید بدون کالیبراسیون سنسور به‌عنوان سطح سوخت تفسیر شود',
      multiplierVerified: false,
      cautionNote: 'io9 بدون نصب و کالیبراسیون سنسور تاییدشده، نشانگر سطح سوخت نیست.',
      observedTrackerCount: 0,
      observedSamples: [],
      minValue: null,
      maxValue: null,
    },
    {
      key: 'io16',
      candidateDefinition: 'Total Odometer (کیلومترشمار کل)',
      category: 'odometer',
      verified: false,
      multiplierNote: 'معمولاً در تلوتونیکا بر حسب متر تعریف می‌شود — پیش از تبدیل واحد تایید شود',
      multiplierVerified: false,
      observedTrackerCount: 0,
      observedSamples: [],
      minValue: null,
      maxValue: null,
    },
    {
      key: 'io21',
      candidateDefinition: 'GSM Signal (سطح سیگنال مخابراتی)',
      category: 'gnss_gsm',
      verified: false,
      multiplierNote: 'مقیاس ۰ تا ۵ یا RSSI (نیازمند بررسی مدل ردیاب)',
      multiplierVerified: false,
      observedTrackerCount: 0,
      observedSamples: [],
      minValue: null,
      maxValue: null,
    },
    {
      key: 'io66',
      candidateDefinition: 'External Voltage (ولتاژ تغذیه خارجی)',
      category: 'electrical',
      verified: false,
      multiplierNote: 'مستندات تلوتونیکا معمولاً میلی‌ولت (mV) است — در انتظار تایید RADPOO',
      multiplierVerified: false,
      observedTrackerCount: 0,
      observedSamples: [],
      minValue: null,
      maxValue: null,
    },
    {
      key: 'io67',
      candidateDefinition: 'Internal Battery Voltage (ولتاژ باتری داخلی ردیاب)',
      category: 'electrical',
      verified: false,
      multiplierNote: 'میلی‌ولت احتمالی؛ مربوط به باتری داخلی ردیاب نه باتری اصلی کشنده',
      multiplierVerified: false,
      cautionNote: 'io67 می‌تواند باتری داخلی ردیاب باشد، نه باتری اصلی خودرو.',
      observedTrackerCount: 0,
      observedSamples: [],
      minValue: null,
      maxValue: null,
    },
    {
      key: 'io68',
      candidateDefinition: 'Battery Current (جریان شارژ باتری)',
      category: 'electrical',
      verified: false,
      multiplierNote: 'واحد و تبدیل RADPOO تایید نشده است',
      multiplierVerified: false,
      observedTrackerCount: 0,
      observedSamples: [],
      minValue: null,
      maxValue: null,
    },
    {
      key: 'io69',
      candidateDefinition: 'GNSS Status (وضعیت ماژول موقعیت‌یاب)',
      category: 'gnss_gsm',
      verified: false,
      multiplierNote: 'کد وضعیت آنتن/فیکس GNSS',
      multiplierVerified: false,
      observedTrackerCount: 0,
      observedSamples: [],
      minValue: null,
      maxValue: null,
    },
    {
      key: 'io113',
      candidateDefinition: 'Internal Battery Level (درصد شارژ باتری ردیاب)',
      category: 'electrical',
      verified: false,
      multiplierNote: 'درصد باتری داخلی ردیاب (٪)',
      multiplierVerified: false,
      cautionNote: 'io113 سطح باتری ردیاب است، نه سطح سوخت خودرو!',
      observedTrackerCount: 0,
      observedSamples: [],
      minValue: null,
      maxValue: null,
    },
    {
      key: 'io179',
      candidateDefinition: 'Digital Output 1 (خروجی دیجیتال ۱)',
      category: 'io_generic',
      verified: false,
      multiplierNote: 'تایید نشده — دستورات ریموت ردیاب غیرفعال است',
      multiplierVerified: false,
      observedTrackerCount: 0,
      observedSamples: [],
      minValue: null,
      maxValue: null,
    },
    {
      key: 'io181',
      candidateDefinition: 'GNSS PDOP (دقت فضایی GPS)',
      category: 'gnss_gsm',
      verified: false,
      multiplierNote: 'مستندات تلوتونیکا معمولاً ضریب ۰.۱ دارد — پیش از اعمال تایید شود',
      multiplierVerified: false,
      observedTrackerCount: 0,
      observedSamples: [],
      minValue: null,
      maxValue: null,
    },
    {
      key: 'io182',
      candidateDefinition: 'GNSS HDOP (دقت افقی GPS)',
      category: 'gnss_gsm',
      verified: false,
      multiplierNote: 'مستندات تلوتونیکا معمولاً ضریب ۰.۱ دارد — پیش از اعمال تایید شود',
      multiplierVerified: false,
      observedTrackerCount: 0,
      observedSamples: [],
      minValue: null,
      maxValue: null,
    },
    {
      key: 'io199',
      candidateDefinition: 'Trip Odometer (مسافت سفر جاری)',
      category: 'odometer',
      verified: false,
      multiplierNote: 'متر یا کیلومتر نیازمند تایید',
      multiplierVerified: false,
      observedTrackerCount: 0,
      observedSamples: [],
      minValue: null,
      maxValue: null,
    },
    {
      key: 'io200',
      candidateDefinition: 'Sleep Mode (حالت خواب ردیاب)',
      category: 'electrical',
      verified: false,
      multiplierNote: 'کد وضعیت خواب / بیداری دستگاه',
      multiplierVerified: false,
      observedTrackerCount: 0,
      observedSamples: [],
      minValue: null,
      maxValue: null,
    },
    {
      key: 'io205',
      candidateDefinition: 'GSM Cell ID (شناسه دکل مخابراتی)',
      category: 'gnss_gsm',
      verified: false,
      multiplierNote: 'شناسه سلول BTS',
      multiplierVerified: false,
      observedTrackerCount: 0,
      observedSamples: [],
      minValue: null,
      maxValue: null,
    },
    {
      key: 'io206',
      candidateDefinition: 'GSM Area Code (کد منطقه شبکه)',
      category: 'gnss_gsm',
      verified: false,
      multiplierNote: 'کد LAC شبکه',
      multiplierVerified: false,
      observedTrackerCount: 0,
      observedSamples: [],
      minValue: null,
      maxValue: null,
    },
    {
      key: 'io239',
      candidateDefinition: 'Ignition (سیگنال سوئیچ)',
      category: 'ignition_motion',
      verified: false,
      multiplierNote: 'فقط وضعیت سوئیچ را نشان می‌دهد',
      multiplierVerified: false,
      cautionNote: 'io239 بیانگر وضعیت سوئیچ است و الزاماً روشن‌بودن موتور را ثابت نمی‌کند.',
      observedTrackerCount: 0,
      observedSamples: [],
      minValue: null,
      maxValue: null,
    },
    {
      key: 'io240',
      candidateDefinition: 'Movement (شتاب‌سنج حرکت)',
      category: 'ignition_motion',
      verified: false,
      multiplierNote: 'حسگر حرکت داخلی ردیاب',
      multiplierVerified: false,
      observedTrackerCount: 0,
      observedSamples: [],
      minValue: null,
      maxValue: null,
    },
    {
      key: 'io241',
      candidateDefinition: 'Active GSM Operator (اپراتور فعال سیم‌کارت)',
      category: 'gnss_gsm',
      verified: false,
      multiplierNote: 'کد MCC/MNC اپراتور',
      multiplierVerified: false,
      observedTrackerCount: 0,
      observedSamples: [],
      minValue: null,
      maxValue: null,
    },
    {
      key: 'io246',
      candidateDefinition: 'Towing Detection (تشخیص احتمالی بکسل)',
      category: 'security_event',
      verified: false,
      multiplierNote: 'فقط پس از تایید نگاشت فعال می‌شود (رویداد مشکوک، نه تایید قطعی)',
      multiplierVerified: false,
      observedTrackerCount: 0,
      observedSamples: [],
      minValue: null,
      maxValue: null,
    },
    {
      key: 'io247',
      candidateDefinition: 'Crash Detection (تشخیص احتمالی تصادف)',
      category: 'safety_event',
      verified: false,
      multiplierNote: 'فقط پس از تایید نگاشت رویداد شتاب‌سنج فعال می‌شود',
      multiplierVerified: false,
      observedTrackerCount: 0,
      observedSamples: [],
      minValue: null,
      maxValue: null,
    },
    {
      key: 'io249',
      candidateDefinition: 'Jamming Detection (تشخیص تداخل / جمر سیگنال)',
      category: 'security_event',
      verified: false,
      multiplierNote: 'نیازمند تایید آستانه فریم‌ور',
      multiplierVerified: false,
      observedTrackerCount: 0,
      observedSamples: [],
      minValue: null,
      maxValue: null,
    },
    {
      key: 'io250',
      candidateDefinition: 'Trip Status (وضعیت سفر ردیاب)',
      category: 'ignition_motion',
      verified: false,
      multiplierNote: 'کد شروع/پایان سفر',
      multiplierVerified: false,
      observedTrackerCount: 0,
      observedSamples: [],
      minValue: null,
      maxValue: null,
    },
    {
      key: 'io252',
      candidateDefinition: 'Unplug Detection (تشخیص جداشدن ردیاب)',
      category: 'security_event',
      verified: false,
      multiplierNote: 'رویداد گزارش‌شده مشکوک پس از تایید نگاشت',
      multiplierVerified: false,
      observedTrackerCount: 0,
      observedSamples: [],
      minValue: null,
      maxValue: null,
    },
    {
      key: 'io253',
      candidateDefinition: 'Green Driving Event Type (نوع رویداد رانندگی پرخطر)',
      category: 'safety_event',
      verified: false,
      multiplierNote: '۱=شتاب شدید، ۲=ترمز شدید، ۳=پیچ شدید (نیازمند تایید مدل ردیاب)',
      multiplierVerified: false,
      cautionNote: 'صرف وجود کلید io253 نشان‌دهنده وقوع تخلف نیست؛ مقدار فعال تاییدشده لازم است.',
      observedTrackerCount: 0,
      observedSamples: [],
      minValue: null,
      maxValue: null,
    },
    {
      key: 'io254',
      candidateDefinition: 'Green Driving Event Value (شدت رویداد رانندگی)',
      category: 'safety_event',
      verified: false,
      multiplierNote: 'مقدار شتاب g یا شدت رویداد',
      multiplierVerified: false,
      observedTrackerCount: 0,
      observedSamples: [],
      minValue: null,
      maxValue: null,
    },
    {
      key: 'gpslev',
      candidateDefinition: 'Provider-specific GPS indicator (تاییدنشده)',
      category: 'provider_unverified',
      verified: false,
      multiplierNote: 'شاخص اختصاصی ارائه‌دهنده؛ واحد و تبدیل تاییدنشده',
      multiplierVerified: false,
      observedTrackerCount: 0,
      observedSamples: [],
      minValue: null,
      maxValue: null,
    },
    {
      key: 'autogeo',
      candidateDefinition: 'Provider-specific parameter (تاییدنشده)',
      category: 'provider_unverified',
      verified: false,
      multiplierNote: 'پارامتر اختصاصی ارائه‌دهنده؛ نیازمند مستندسازی',
      multiplierVerified: false,
      observedTrackerCount: 0,
      observedSamples: [],
      minValue: null,
      maxValue: null,
    },
  ];

  const map = new Map<string, ProvisionalParameterEntry>();
  for (const e of entries) map.set(e.key, e);
  return map;
}

class RadpooStateStore {
  connectionMode: ConnectionMode = 'not_configured';
  isHistoricalSnapshot = false;
  dataSourceLabel = 'در انتظار اتصال به سرویس RADPOO یا بارگذاری اسنپ‌شات واقعی JSON';
  lastSyncTime: string | null = null;
  lastError: string | null = null;

  inventoryByImei = new Map<string, RadpooFleetObject>();
  locationsByImei = new Map<string, ParsedLocationRecord>();
  coursesByImei = new Map<string, number>();
  interpolableByImei = new Map<string, boolean>();
  historyByImei = new Map<string, { records: ParsedLocationRecord[]; start: string; end: string; retrievedAt: string; truncated: boolean }>();
  driverAssignments = new Map<string, string>(); // vehicleId -> driverName (explicit only)
  serviceStatusMap = new Map<string, SanitizedVehicleRecord['serviceStatus']>();
  maintenanceSchedules: PreventiveScheduleRecord[] = [];
  processedEventKeys = new Set<string>();
  events: RadpooEventRecord[] = [];

  parameterRegistry = createBaselineParameterRegistry();

  verificationConfig: RadpooVerificationConfig = {
    odometerUnit: 'unverified',
    engineHoursUnit: 'unverified',
    applyTeltonikaVoltageScale: false,
    applyTeltonikaPdopScale: false,
    applyIo16MeterScale: false,
    verifiedSafetyEventKeys: [],
    verifiedSecurityEventKeys: [],
    hardwareThresholds: [
      {
        hardwareName: 'FMB/FMC',
        minExternalVoltageRaw: 11500,
        minInternalBatteryPct: 25,
        minGsmSignal: 2,
        maxPdopRaw: 40,
        maxStaleMinutes: 30,
      },
    ],
  };

  historyStatus: {
    outcome: HistoryOutcomeState;
    recordCount: number;
    lastTestedAt: string | null;
    lastMessage: string | null;
    kpisEnabled: boolean;
  } = {
    outcome: 'untested',
    recordCount: 0,
    lastTestedAt: null,
    lastMessage:
      'درخواست آزمایشی یک‌ساعته اولیه بدون رکورد برگشت؛ برای فعال‌سازی شاخص‌های تاریخی، آزمایش بازه با آخرین مهر زمانی ردیاب لازم است.',
    kpisEnabled: false,
  };

  syncMetrics = {
    batchSize: 5,
    autoPollingEnabled: false,
    rateLimitsVerified: false,
    cacheHits: 0,
    dedupedRequests: 0,
  };

  apiTestLog: ApiTestLogEntry[] = [
    {
      id: 'WIN-TEST-01',
      timestamp: 'تست میدانی ویندوز (مرجع تاییدشده)',
      command: 'USER_GET_OBJECTS',
      source: 'windows_field_test',
      httpStatus: 200,
      durationMs: 6540,
      outcome: 'success_with_records',
      recordCount: 227,
      note: 'دریافت ۲۲۷ ردیاب با IMEI یکتا و ۱۳ فیلد (بدون ارسال هدر Accept: application/json).',
    },
    {
      id: 'WIN-TEST-02',
      timestamp: 'تست میدانی ویندوز (مرجع تاییدشده)',
      command: 'OBJECT_GET_LOCATIONS (تک ردیاب)',
      source: 'windows_field_test',
      httpStatus: 200,
      durationMs: 1031,
      outcome: 'success_with_records',
      recordCount: 1,
      note: 'پاسخ با ۹ فیلد شامل altitude و imei داخلی.',
    },
    {
      id: 'WIN-TEST-03',
      timestamp: 'تست میدانی ویندوز (مرجع تاییدشده)',
      command: 'OBJECT_GET_LOCATIONS (دسته ۵تایی)',
      source: 'windows_field_test',
      httpStatus: 200,
      durationMs: 798,
      outcome: 'success_with_records',
      recordCount: 5,
      note: 'کشف ۲۸ نام پارامتر واقعی در پاسخ چندردیابی.',
    },
    {
      id: 'WIN-TEST-04',
      timestamp: 'تست میدانی ویندوز (مرجع تاییدشده)',
      command: 'OBJECT_GET_MESSAGES (بازه ۱ ساعته)',
      source: 'windows_field_test',
      httpStatus: 200,
      durationMs: 991,
      outcome: 'success_empty',
      recordCount: 0,
      note: 'پاسخ HTTP 200 بدون رکورد برای بازه یک‌ساعته انتخاب‌شده (نیازمند آزمایش با آخرین timestamp واقعی).',
    },
  ];

  resolveImeiByVehicleId(vehicleId: string): string | null {
    for (const imei of this.inventoryByImei.keys()) {
      if (hashImeiSurrogate(imei) === vehicleId) return imei;
    }
    return null;
  }

  ingestInventoryAndLocations(
    objects: RadpooFleetObject[],
    locations: ParsedLocationRecord[],
    sourceMode: ConnectionMode,
    isHistorical: boolean,
    label: string
  ) {
    if (objects.length > 0) {
      this.inventoryByImei.clear();
      for (const obj of objects) {
        this.inventoryByImei.set(obj.imei, obj);
      }
    }

    for (const loc of locations) {
      const previous = this.locationsByImei.get(loc.imei);
      const previousTime = parseProviderTimestamp(previous?.dtTracker) ?? parseProviderTimestamp(previous?.dtServer);
      const incomingTime = parseProviderTimestamp(loc.dtTracker) ?? parseProviderTimestamp(loc.dtServer);
      if (previousTime !== null && (incomingTime === null || incomingTime < previousTime)) continue;
      if (previous && incomingTime !== null && incomingTime === previousTime) continue;
      const transition = previous && !isHistorical && !this.isHistoricalSnapshot ? movementTransition(previous, loc) : { courseDegrees: null, interpolate: false };
      if (transition.courseDegrees !== null) this.coursesByImei.set(loc.imei, transition.courseDegrees);
      else if (!transition.interpolate && (!previous?.locValid || !loc.locValid || isHistorical || this.isHistoricalSnapshot || previousTime === null || incomingTime === null || incomingTime - previousTime > 300_000)) this.coursesByImei.delete(loc.imei);
      this.interpolableByImei.set(loc.imei, transition.interpolate);
      this.locationsByImei.set(loc.imei, loc);
      // Ensure inventory holds a reference even if locations-only snapshot was imported
      if (!this.inventoryByImei.has(loc.imei)) {
        this.inventoryByImei.set(loc.imei, { imei: loc.imei });
      }
    }

    updateParameterDiscovery(locations, this.parameterRegistry);
    this.recomputeVerifiedEvents(label);

    this.connectionMode = sourceMode;
    this.isHistoricalSnapshot = isHistorical;
    this.dataSourceLabel = label;
    this.lastSyncTime = new Date().toISOString();
    this.lastError = null;
  }

  cacheHistory(imei: string, records: ParsedLocationRecord[], start: string, end: string) {
    const seen = new Set<string>();
    const sorted = records.filter(r => {
      if (r.imei !== imei || parseProviderTimestamp(r.dtTracker) === null) return false;
      const key = JSON.stringify([r.dtTracker, r.lat, r.lng, r.speed, r.params]);
      if (seen.has(key)) return false;
      seen.add(key); return true;
    }).sort((a,b) => parseProviderTimestamp(a.dtTracker)! - parseProviderTimestamp(b.dtTracker)!);
    this.historyByImei.delete(imei);
    this.historyByImei.set(imei, { records: sorted.slice(0,5000), start, end, retrievedAt: new Date().toISOString(), truncated: sorted.length > 5000 });
    while (this.historyByImei.size > 20) {
      const oldest = this.historyByImei.keys().next().value;
      if (oldest === undefined) break;
      this.historyByImei.delete(oldest);
    }
  }

  getHistory(vehicleId: string) {
    const imei = this.resolveImeiByVehicleId(vehicleId);
    if (!imei) return null;
    const cached = this.historyByImei.get(imei);
    if (!cached) return { vehicleId, records: [], start: null, end: null, retrievedAt: null, truncated: false };
    return { vehicleId, start: cached.start, end: cached.end, retrievedAt: cached.retrievedAt, truncated: cached.truncated,
      records: cached.records.map(r => ({ timestamp: r.dtTracker, latitude: r.lat, longitude: r.lng, speedKmh: r.speed, coordinateUsable: r.locValid })) };
  }

  recomputeVerifiedEvents(sourceLabel: string) {
    const safetyVerified = new Set(this.verificationConfig.verifiedSafetyEventKeys);
    const securityVerified = new Set(this.verificationConfig.verifiedSecurityEventKeys);

    this.locationsByImei.forEach((loc, imei) => {
      const vehicleId = hashImeiSurrogate(imei);
      const inv = this.inventoryByImei.get(imei);
      const vehicleLabel =
        typeof inv?.name === 'string' && inv.name.trim()
          ? inv.name.trim()
          : `***${imei.slice(-4)}`;
      const assignedDriver = this.driverAssignments.get(vehicleId) ?? null;

      // Safety events (ONLY when verified AND value is an active non-zero trigger)
      (['io253', 'io247'] as const).forEach((key) => {
        if (!safetyVerified.has(key)) return;
        const val = loc.params[key];
        const num = typeof val === 'number' ? val : Number(val);
        if (!Number.isFinite(num) || num <= 0) return;

        const dedupKey = `${vehicleId}|${loc.dtTracker ?? 'no_ts'}|${key}|${num}`;
        if (this.processedEventKeys.has(dedupKey)) return;
        this.processedEventKeys.add(dedupKey);

        const eventType =
          key === 'io247'
            ? 'رویداد احتمالی تصادف (گزارش‌شده)'
            : num === 1
            ? 'شتاب‌گیری شدید (گزارش‌شده)'
            : num === 2
            ? 'ترمز شدید (گزارش‌شده)'
            : 'پیچش تند (گزارش‌شده)';

        this.events.unshift({
          dedupKey,
          vehicleId,
          vehicleLabel,
          driverName: assignedDriver,
          driverAssigned: Boolean(assignedDriver),
          category: 'safety',
          eventType,
          rawKey: key,
          rawValue: num,
          statusLabel: assignedDriver
            ? `منتسب به راننده: ${assignedDriver}`
            : 'ثبت در سطح خودرو (بدون تخصیص راننده معتبر)',
          timestamp: loc.dtTracker || loc.dtServer,
          source: sourceLabel,
          verifiedMapping: true,
        });
      });

      // Security events (ONLY when verified AND active trigger; always marked as reported/suspected)
      (['io246', 'io249', 'io252'] as const).forEach((key) => {
        if (!securityVerified.has(key)) return;
        const val = loc.params[key];
        const num = typeof val === 'number' ? val : Number(val);
        if (!Number.isFinite(num) || num <= 0) return;

        const dedupKey = `${vehicleId}|${loc.dtTracker ?? 'no_ts'}|${key}|${num}`;
        if (this.processedEventKeys.has(dedupKey)) return;
        this.processedEventKeys.add(dedupKey);

        const eventType =
          key === 'io246'
            ? 'احتمال بکسل‌شدن خودرو (گزارش‌شده / مشکوک)'
            : key === 'io249'
            ? 'احتمال تداخل سیگنال / جمر (گزارش‌شده / مشکوک)'
            : 'احتمال جداشدن تغذیه ردیاب (گزارش‌شده / مشکوک)';

        this.events.unshift({
          dedupKey,
          vehicleId,
          vehicleLabel,
          driverName: assignedDriver,
          driverAssigned: Boolean(assignedDriver),
          category: 'security',
          eventType,
          rawKey: key,
          rawValue: num,
          statusLabel: 'رویداد گزارش‌شده (نیازمند بررسی فنی)',
          timestamp: loc.dtTracker || loc.dtServer,
          source: sourceLabel,
          verifiedMapping: true,
        });
      });
    });

    if (this.events.length > 200) {
      this.events.length = 200;
    }
  }

  getSanitizedState(): SanitizedRadpooStatePayload {
    const vehicles: SanitizedVehicleRecord[] = [];
    this.inventoryByImei.forEach((inv, imei) => {
      const id = hashImeiSurrogate(imei);
      const loc = this.locationsByImei.get(imei);
      const assignedDriver = this.driverAssignments.get(id) ?? null;
      const serviceStatus = this.serviceStatusMap.get(id) ?? 'آماده‌به‌کار';
      vehicles.push({
        ...buildSanitizedVehicleRecord(
          inv,
          loc,
          this.verificationConfig,
          assignedDriver,
          serviceStatus,
          this.isHistoricalSnapshot,
          this.dataSourceLabel
        ),
        courseDegrees: this.coursesByImei.get(imei) ?? null,
        canInterpolate: this.interpolableByImei.get(imei) ?? false,
      });
    });

    const fleetCount = vehicles.length;
    const validLocationCount = vehicles.filter((v) => v.locValid).length;
    const recommendedBatchCount = Math.ceil(fleetCount / this.syncMetrics.batchSize);

    return {
      connectionMode: this.connectionMode,
      isHistoricalSnapshot: this.isHistoricalSnapshot,
      dataSourceLabel: this.dataSourceLabel,
      lastSyncTime: this.lastSyncTime,
      lastError: this.lastError,
      fleetCount,
      validLocationCount,
      syncMetrics: {
        batchSize: this.syncMetrics.batchSize,
        recommendedBatchCount,
        theoreticalCycleRateRps: Number((recommendedBatchCount / 10).toFixed(2)),
        autoPollingEnabled: this.syncMetrics.autoPollingEnabled,
        rateLimitsVerified: this.syncMetrics.rateLimitsVerified,
        cacheHits: this.syncMetrics.cacheHits,
        dedupedRequests: this.syncMetrics.dedupedRequests,
      },
      vehicles,
      parameters: Array.from(this.parameterRegistry.values()),
      verificationConfig: this.verificationConfig,
      apiTestLog: this.apiTestLog,
      events: this.events,
      maintenanceSchedules: this.maintenanceSchedules,
      historyStatus: this.historyStatus,
      unsupportedFeatures: [
        {
          key: 'fuel_level',
          label: 'سطح و مصرف واقعی سوخت',
          reason: 'در پاسخ‌های تست‌شده RADPOO و سنسورهای کالیبره‌شده تایید نشده است (io9/io113 سوخت نیستند).',
        },
        {
          key: 'engine_rpm_temp',
          label: 'دور موتور (RPM) و دمای موتور / آب رادیاتور',
          reason: 'داده CANbus / FMS یا کدهای خطای ECU در خروجی تست‌شده تایید نشده است.',
        },
        {
          key: 'webhooks_commands',
          label: 'وب‌هوک و دستورات از راه دور / ارسال اجباری GPS',
          reason: 'در تست‌های فعلی پشتیبانی از وب‌هوک، دستورات ریموت و حدود نرخ درخواست تایید نشده است.',
        },
      ],
    };
  }
}

export const radpooStore = new RadpooStateStore();
