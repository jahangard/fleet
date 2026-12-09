import crypto from 'node:crypto';
import { parseProviderTimestamp } from './radpooProtocol.ts';
import type {
  ApiTestLogEntry,
  ElectricalDiagnostics,
  ProvisionalParameterEntry,
  RadpooFleetObject,
  RadpooRawLocation,
  RadpooVerificationConfig,
  SanitizedVehicleRecord,
  TelemetryValueSource,
} from './radpooTypes.ts';

export function hashImeiSurrogate(imei: string): string {
  const digest = crypto.createHash('sha256').update(imei).digest('hex').slice(0, 10);
  return `RAD-${digest.toUpperCase()}`;
}

export function maskImei(imei: string): string {
  const clean = imei.trim();
  if (clean.length <= 4) return '****';
  return `***${clean.slice(-4)}`;
}

function asTrimmedString(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function asFiniteNumber(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return null;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function asBooleanOrNull(val: unknown): boolean | null {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') {
    if (val === 1) return true;
    if (val === 0) return false;
  }
  if (typeof val === 'string') {
    const low = val.trim().toLowerCase();
    if (['true', '1', 'yes', 'active'].includes(low)) return true;
    if (['false', '0', 'no', 'inactive'].includes(low)) return false;
  }
  return null;
}

export function safeJsonParse(rawText: string): {
  ok: boolean;
  data?: unknown;
  providerError?: string;
} {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { ok: false, providerError: 'Empty response body from provider' };
  }
  try {
    const data = JSON.parse(trimmed);
    if (data && typeof data === 'object' && !Array.isArray(data)) {
      const obj = data as Record<string, unknown>;
      if (obj.error && typeof obj.error === 'string') {
        return { ok: false, data, providerError: obj.error };
      }
      if (obj.status === false || obj.success === false) {
        const msg =
          asTrimmedString(obj.message) ||
          asTrimmedString(obj.msg) ||
          'Provider returned failure status despite HTTP 200';
        return { ok: false, data, providerError: msg };
      }
    }
    return { ok: true, data };
  } catch {
    return {
      ok: false,
      providerError: 'Response is not valid JSON despite HTTP status',
    };
  }
}

export function validateInventoryObjects(rawPayload: unknown): {
  objects: RadpooFleetObject[];
  rejectedCount: number;
} {
  let candidateList: unknown[] = [];

  if (Array.isArray(rawPayload)) {
    candidateList = rawPayload;
  } else if (rawPayload && typeof rawPayload === 'object') {
    const rec = rawPayload as Record<string, unknown>;
    if (Array.isArray(rec.data)) candidateList = rec.data;
    else if (Array.isArray(rec.objects)) candidateList = rec.objects;
    else if (Array.isArray(rec.result)) candidateList = rec.result;
    else if (typeof rec.imei === 'string') candidateList = [rec];
    else {
      // Check if keyed by IMEI
      candidateList = Object.entries(rec)
        .filter(([k, v]) => /^\d{8,20}$/.test(k) && v && typeof v === 'object')
        .map(([k, v]) => ({ ...(v as Record<string, unknown>), imei: k }));
    }
  }

  const seenImeis = new Set<string>();
  const objects: RadpooFleetObject[] = [];
  let rejectedCount = 0;

  for (const item of candidateList) {
    if (!item || typeof item !== 'object') {
      rejectedCount++;
      continue;
    }
    const r = item as Record<string, unknown>;
    const imei = asTrimmedString(r.imei);
    if (!imei || !/^\d{6,20}$/.test(imei)) {
      rejectedCount++;
      continue;
    }
    if (seenImeis.has(imei)) continue;
    seenImeis.add(imei);

    objects.push({
      active: r.active,
      active_dt: r.active_dt,
      device: r.device,
      engine_hours: r.engine_hours,
      imei,
      model: r.model,
      name: r.name,
      odometer: r.odometer,
      plate_number: r.plate_number,
      sim_number: r.sim_number,
      sim2_number: r.sim2_number,
      transit_number: r.transit_number,
      vin: r.vin,
    });
  }

  return { objects, rejectedCount };
}

export interface ParsedLocationRecord {
  imei: string;
  lat: number | null;
  lng: number | null;
  altitude: number | null;
  speed: number | null;
  locValid: boolean;
  dtTracker: string | null;
  dtServer: string | null;
  params: Record<string, string | number | boolean | null>;
}

function isTelemetryRecordLike(obj: unknown): obj is Record<string, unknown> {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
  const r = obj as Record<string, unknown>;
  const hasCoordOrDt =
    'lat' in r ||
    'lng' in r ||
    'dt_tracker' in r ||
    'dt_server' in r ||
    'loc_valid' in r ||
    'params' in r;
  return hasCoordOrDt;
}

function sanitizeParamsRecord(
  rawParams: unknown
): Record<string, string | number | boolean | null> {
  if (!rawParams || typeof rawParams !== 'object' || Array.isArray(rawParams)) {
    return {};
  }
  const out: Record<string, string | number | boolean | null> = {};
  for (const [k, v] of Object.entries(rawParams as Record<string, unknown>)) {
    if (v === null || v === undefined) {
      out[k] = null;
    } else if (
      typeof v === 'string' ||
      typeof v === 'number' ||
      typeof v === 'boolean'
    ) {
      out[k] = typeof v === 'number' && !Number.isFinite(v) ? null : v;
    } else {
      out[k] = String(v);
    }
  }
  return out;
}

function normalizeSingleLocationRecord(
  raw: Record<string, unknown>,
  fallbackImei?: string
): ParsedLocationRecord | null {
  const imei = asTrimmedString(raw.imei) || fallbackImei || null;
  if (!imei || !/^\d{6,20}$/.test(imei)) return null;

  const rawLat = asFiniteNumber(raw.lat);
  const rawLng = asFiniteNumber(raw.lng);
  const rawValid = asBooleanOrNull(raw.loc_valid);

  const coordsInRange =
    rawLat !== null &&
    rawLng !== null &&
    rawLat >= -90 &&
    rawLat <= 90 &&
    rawLng >= -180 &&
    rawLng <= 180 &&
    !(rawLat === 0 && rawLng === 0);

  // Only treat coordinates as valid when loc_valid is explicitly true/1 (or absent? No: require explicit valid check if loc_valid is present!)
  const locValid =
    rawValid === null ? coordsInRange : rawValid === true && coordsInRange;

  return {
    imei,
    lat: locValid ? rawLat : null,
    lng: locValid ? rawLng : null,
    altitude: asFiniteNumber(raw.altitude),
    speed: asFiniteNumber(raw.speed),
    locValid,
    dtTracker: asTrimmedString(raw.dt_tracker),
    dtServer: asTrimmedString(raw.dt_server),
    params: sanitizeParamsRecord(raw.params),
  };
}

/**
 * Robust location response parser supporting:
 * 1) Single telemetry object
 * 2) Array of telemetry objects
 * 3) Object keyed by IMEI
 * Never counts internal object metadata properties as vehicles.
 */
export function parseLocationPayload(
  rawPayload: unknown,
  knownImeis?: Set<string>,
  fallbackImei?: string
): {
  records: ParsedLocationRecord[];
  shapeDetected: 'single_object' | 'array' | 'imei_keyed_object' | 'empty_or_invalid';
} {
  if (!rawPayload || typeof rawPayload !== 'object') {
    return { records: [], shapeDetected: 'empty_or_invalid' };
  }

  const allowed = (record: ParsedLocationRecord | null): record is ParsedLocationRecord =>
    record !== null && (!knownImeis || knownImeis.has(record.imei));

  // Shape 2: Array of telemetry objects
  if (Array.isArray(rawPayload)) {
    const records: ParsedLocationRecord[] = [];
    for (const entry of rawPayload) {
      if (isTelemetryRecordLike(entry)) {
        const parsed = normalizeSingleLocationRecord(entry, fallbackImei);
        if (allowed(parsed)) records.push(parsed);
      }
    }
    return { records, shapeDetected: 'array' };
  }

  const obj = rawPayload as Record<string, unknown>;

  // Unwrap standard envelope array if present
  if (Array.isArray(obj.data) || Array.isArray(obj.locations)) {
    const arr = (obj.data || obj.locations) as unknown[];
    const records: ParsedLocationRecord[] = [];
    for (const entry of arr) {
      if (isTelemetryRecordLike(entry)) {
        const parsed = normalizeSingleLocationRecord(entry, fallbackImei);
        if (allowed(parsed)) records.push(parsed);
      }
    }
    return { records, shapeDetected: 'array' };
  }

  // Shape 1: Single telemetry object
  if (isTelemetryRecordLike(obj) && (asTrimmedString(obj.imei) || fallbackImei)) {
    const single = normalizeSingleLocationRecord(obj, fallbackImei);
    return {
      records: allowed(single) ? [single] : [],
      shapeDetected: 'single_object',
    };
  }

  // Shape 3: Object keyed by IMEI (only accept keys that match IMEI pattern or known inventory AND have telemetry shape)
  const records: ParsedLocationRecord[] = [];
  for (const [key, value] of Object.entries(obj)) {
    const isImeiKey = /^\d{8,20}$/.test(key) || Boolean(knownImeis?.has(key));
    if (!isImeiKey || !isTelemetryRecordLike(value)) continue;
    const parsed = normalizeSingleLocationRecord(value, key);
    if (allowed(parsed) && parsed.imei === key) records.push(parsed);
  }

  return {
    records,
    shapeDetected: records.length > 0 ? 'imei_keyed_object' : 'empty_or_invalid',
  };
}

export function parseMessagesPayload(rawPayload: unknown, requestedImei?: string): {
  records: ParsedLocationRecord[];
  outcome: ApiTestLogEntry['outcome'];
} {
  if (rawPayload === null || rawPayload === undefined) {
    return { records: [], outcome: 'invalid_request' };
  }

  if (Array.isArray(rawPayload)) {
    if (rawPayload.length === 0) {
      return { records: [], outcome: 'success_empty' };
    }
    const parsed = parseLocationPayload(rawPayload, requestedImei ? new Set([requestedImei]) : undefined, requestedImei);
    return {
      records: parsed.records,
      outcome: parsed.records.length > 0 ? 'success_with_records' : 'success_empty',
    };
  }

  if (typeof rawPayload === 'object') {
    const obj = rawPayload as Record<string, unknown>;
    if (obj.error || obj.status === false) {
      const msg = String(obj.error || obj.message || '').toLowerCase();
      if (msg.includes('interval') || msg.includes('range') || msg.includes('date')) {
        return { records: [], outcome: 'unavailable_interval' };
      }
      if (msg.includes('invalid') || msg.includes('param')) {
        return { records: [], outcome: 'invalid_request' };
      }
      return { records: [], outcome: 'provider_error' };
    }
    const parsed = parseLocationPayload(rawPayload, requestedImei ? new Set([requestedImei]) : undefined, requestedImei);
    return {
      records: parsed.records,
      outcome: parsed.records.length > 0 ? 'success_with_records' : 'success_empty',
    };
  }

  return { records: [], outcome: 'provider_error' };
}

function makeDiagSource(
  rawVal: unknown,
  scaleMultiplier: number,
  scaleVerified: boolean,
  unitIfVerified: string,
  source: string,
  timestamp: string | null
): TelemetryValueSource<number> {
  const num = asFiniteNumber(rawVal);
  if (num === null) {
    return {
      value: null,
      rawValue: rawVal ?? null,
      unit: null,
      verified: false,
      source,
      timestamp,
    };
  }
  return {
    value: scaleVerified ? Number((num * scaleMultiplier).toFixed(3)) : num,
    rawValue: num,
    unit: scaleVerified ? unitIfVerified : 'مقدار خام (واحد تاییدنشده)',
    verified: scaleVerified,
    source,
    timestamp,
  };
}

function computeFreshnessSeconds(dtTracker: string | null, dtServer: string | null): number | null {
  const ts = parseProviderTimestamp(dtTracker) ?? parseProviderTimestamp(dtServer);
  if (ts === null) return null;
  return Math.max(0, Math.round((Date.now() - ts) / 1000));
}

export function buildSanitizedVehicleRecord(
  inv: RadpooFleetObject,
  loc: ParsedLocationRecord | undefined,
  cfg: RadpooVerificationConfig,
  assignedDriver: string | null,
  serviceStatus: SanitizedVehicleRecord['serviceStatus'],
  isHistoricalSnapshot: boolean,
  dataSourceLabel: string
): SanitizedVehicleRecord {
  const active = asBooleanOrNull(inv.active);
  const activeDt = asTrimmedString(inv.active_dt);
  let subscriptionExpired: boolean | null = null;
  if (active === false) {
    subscriptionExpired = true;
  } else if (activeDt) {
    const dtMs = Date.parse(activeDt.replace(' ', 'T'));
    if (Number.isFinite(dtMs)) {
      subscriptionExpired = dtMs < Date.now();
    }
  }

  const hardwareDevice = asTrimmedString(inv.device);
  const reportedModelUnverified = asTrimmedString(inv.model);

  const engineHoursRaw = asFiniteNumber(inv.engine_hours);
  const engineHoursUnitVerified = cfg.engineHoursUnit !== 'unverified';
  const engineHoursNormalized =
    engineHoursRaw === null || !engineHoursUnitVerified
      ? null
      : cfg.engineHoursUnit === 'seconds'
      ? Number((engineHoursRaw / 3600).toFixed(1))
      : Number(engineHoursRaw.toFixed(1));

  const odometerRaw = asFiniteNumber(inv.odometer);
  const odometerUnitVerified = cfg.odometerUnit !== 'unverified';
  const odometerKmNormalized =
    odometerRaw === null || !odometerUnitVerified
      ? null
      : cfg.odometerUnit === 'meters'
      ? Number((odometerRaw / 1000).toFixed(1))
      : Number(odometerRaw.toFixed(1));

  const params = loc?.params ?? {};
  const io16Raw = asFiniteNumber(params.io16);
  const io16KmNormalized =
    io16Raw === null || !cfg.applyIo16MeterScale
      ? null
      : Number((io16Raw / 1000).toFixed(1));

  const dtTracker = loc?.dtTracker ?? null;
  const dtServer = loc?.dtServer ?? null;
  const freshnessSeconds = computeFreshnessSeconds(dtTracker, dtServer);

  const thresholdCfg =
    cfg.hardwareThresholds.find(
      (h) =>
        hardwareDevice &&
        hardwareDevice.toLowerCase().includes(h.hardwareName.toLowerCase())
    ) ?? cfg.hardwareThresholds[0];
  const maxStaleSec = (thresholdCfg?.maxStaleMinutes ?? 30) * 60;
  const communicationInterrupted =
    !isHistoricalSnapshot &&
    freshnessSeconds !== null &&
    freshnessSeconds > maxStaleSec;

  const ts = dtTracker || dtServer;
  const electrical: ElectricalDiagnostics = {
    externalVoltage: makeDiagSource(
      params.io66,
      0.001,
      cfg.applyTeltonikaVoltageScale,
      'V',
      'RADPOO params.io66',
      ts
    ),
    internalBatteryVoltage: makeDiagSource(
      params.io67,
      0.001,
      cfg.applyTeltonikaVoltageScale,
      'V',
      'RADPOO params.io67 (باتری داخلی ردیاب)',
      ts
    ),
    trackerBatteryPct: makeDiagSource(
      params.io113,
      1,
      true,
      '%',
      'RADPOO params.io113 (شارژ باتری ردیاب)',
      ts
    ),
    batteryCurrent: makeDiagSource(
      params.io68,
      1,
      false,
      'mA',
      'RADPOO params.io68',
      ts
    ),
    gsmSignal: makeDiagSource(params.io21, 1, true, 'سطح سیگنال', 'RADPOO params.io21', ts),
    gnssStatus: makeDiagSource(params.io69, 1, true, 'کد وضعیت', 'RADPOO params.io69', ts),
    pdop: makeDiagSource(
      params.io181,
      0.1,
      cfg.applyTeltonikaPdopScale,
      'PDOP',
      'RADPOO params.io181',
      ts
    ),
    hdop: makeDiagSource(
      params.io182,
      0.1,
      cfg.applyTeltonikaPdopScale,
      'HDOP',
      'RADPOO params.io182',
      ts
    ),
    sleepMode: makeDiagSource(params.io200, 1, true, 'وضعیت', 'RADPOO params.io200', ts),
    ignition: makeDiagSource(
      params.io239,
      1,
      true,
      'وضعیت سوئیچ (نه الزاماً روشن‌بودن موتور)',
      'RADPOO params.io239',
      ts
    ),
    movement: makeDiagSource(params.io240, 1, true, 'وضعیت حرکت', 'RADPOO params.io240', ts),
  };

  return {
    id: hashImeiSurrogate(inv.imei),
    maskedImei: maskImei(inv.imei),
    displayName: asTrimmedString(inv.name) || `Tracker ${maskImei(inv.imei)}`,
    plateNumber: asTrimmedString(inv.plate_number),
    transitNumber: asTrimmedString(inv.transit_number),
    hardwareDevice,
    reportedModelUnverified,
    active,
    activeDt,
    subscriptionExpired,
    hasSim1: Boolean(asTrimmedString(inv.sim_number)),
    hasSim2: Boolean(asTrimmedString(inv.sim2_number)),
    hasVin: Boolean(asTrimmedString(inv.vin)),
    driverName: assignedDriver,
    engineHoursRaw,
    engineHoursNormalized,
    engineHoursUnitVerified,
    odometerRaw,
    odometerKmNormalized,
    odometerUnitVerified,
    io16Raw,
    io16KmNormalized,
    lat: loc?.locValid ? loc.lat : null,
    lng: loc?.locValid ? loc.lng : null,
    altitude: loc?.altitude ?? null,
    locValid: Boolean(loc?.locValid),
    speedKmh: loc?.speed ?? null,
    dtTracker,
    dtServer,
    freshnessSeconds,
    communicationInterrupted,
    electrical,
    unsupported: {
      fuelLevel: null,
      fuelConsumption: null,
      engineRpm: null,
      engineTemperature: null,
      coolantTemperature: null,
      ecuDiagnosticCodes: null,
      canbusFms: null,
    },
    rawParamsSummary: params,
    dataSourceLabel,
    isHistoricalSnapshot,
    serviceStatus,
  };
}

export function updateParameterDiscovery(
  locations: ParsedLocationRecord[],
  registry: Map<string, ProvisionalParameterEntry>
): void {
  const seenKeysPerRun = new Map<string, number>();

  for (const loc of locations) {
    for (const [key, val] of Object.entries(loc.params)) {
      seenKeysPerRun.set(key, (seenKeysPerRun.get(key) ?? 0) + 1);
      let entry = registry.get(key);
      if (!entry) {
        entry = {
          key,
          candidateDefinition: 'پارامتر کشف‌شده جدید (تاییدنشده)',
          category: 'provider_unverified',
          verified: false,
          multiplierNote: 'نیازمند بررسی مستندات سخت‌افزار و مقیاس',
          multiplierVerified: false,
          observedTrackerCount: 0,
          observedSamples: [],
          minValue: null,
          maxValue: null,
        };
        registry.set(key, entry);
      }

      if (val !== null && val !== undefined) {
        const strVal = String(val);
        if (entry.observedSamples.length < 5 && !entry.observedSamples.includes(strVal)) {
          entry.observedSamples.push(strVal);
        }
        const n = asFiniteNumber(val);
        if (n !== null) {
          entry.minValue = entry.minValue === null ? n : Math.min(entry.minValue, n);
          entry.maxValue = entry.maxValue === null ? n : Math.max(entry.maxValue, n);
        }
      }
    }
  }

  seenKeysPerRun.forEach((cnt, key) => {
    const entry = registry.get(key);
    if (entry) {
      entry.observedTrackerCount = Math.max(entry.observedTrackerCount, cnt);
    }
  });
}
