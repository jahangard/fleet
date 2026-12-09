import {
  parseLocationPayload,
  parseMessagesPayload,
  safeJsonParse,
  validateInventoryObjects,
} from './radpooParser.ts';
import { radpooStore } from './radpooStore.ts';
import { recordApiTrace, previewResponse, sanitizedRequestUrl, type ApiTraceEntry } from './radpooTrace.ts';
import { historyCommand, locationCommand, parseProviderTimestamp, radpooUrl } from './radpooProtocol.ts';
import type {
  ApiTestLogEntry,
  HardwareThresholdConfig,
  PreventiveScheduleRecord,
  RadpooVerificationConfig,
  SanitizedVehicleRecord,
} from './radpooTypes.ts';

const DEFAULT_RADPOO_BASE_URL = 'https://api.radpoo.com/v1/user';
const CACHE_TTL_MS = 15_000;
const MAX_CONCURRENT_BATCHES = 1;
const BATCH_SIZE = 5;

let lastLiveFetchMs = 0;
let inflightSyncPromise: Promise<{ ok: boolean; message: string }> | null = null;

function isAllowedGatewayUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    // Block cloud metadata endpoints (SSRF protection)
    if (
      host === '169.254.169.254' ||
      host === 'metadata.google.internal' ||
      host.endsWith('.internal')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function getUpstreamConfig(): {
  mode: 'live_direct' | 'live_gateway' | 'not_configured';
  baseUrl: string;
  headers: Record<string, string>;
  error?: string;
} {
  const gatewayUrl = process.env.RADPOO_GATEWAY_URL?.trim();
  const gatewayToken = process.env.RADPOO_GATEWAY_TOKEN?.trim();
  const apiKey = process.env.RADPOO_API_KEY?.trim();

  if (gatewayUrl) {
    if (!isAllowedGatewayUrl(gatewayUrl)) {
      return {
        mode: 'not_configured',
        baseUrl: DEFAULT_RADPOO_BASE_URL,
        headers: {},
        error: 'آدرس RADPOO_GATEWAY_URL نامعتبر یا غیرمجاز است.',
      };
    }
    const headers: Record<string, string> = {};
    if (!gatewayToken) return { mode: 'not_configured', baseUrl: DEFAULT_RADPOO_BASE_URL, headers: {}, error: 'RADPOO_GATEWAY_TOKEN is required for gateway mode.' };
    headers['authorization'] = `Bearer ${gatewayToken}`;
    return { mode: 'live_gateway', baseUrl: gatewayUrl.replace(/\/+$/, ''), headers };
  }

  if (apiKey) {
    const baseUrl = (process.env.RADPOO_BASE_URL?.trim() || DEFAULT_RADPOO_BASE_URL).replace(
      /\/+$/,
      ''
    );
    // CRITICAL OBSERVATION: Do NOT send `Accept: application/json` (causes HTTP 406 on RADPOO).
    // Send authentication header only.
    return {
      mode: 'live_direct',
      baseUrl,
      headers: {
        'api-key': apiKey,
      },
    };
  }

  return {
    mode: 'not_configured',
    baseUrl: DEFAULT_RADPOO_BASE_URL,
    headers: {},
  };
}

async function fetchRadpooCommand(
  cmd: string,
  attempt = 0
): Promise<{
  ok: boolean;
  httpStatus: number | null;
  durationMs: number;
  data?: unknown;
  error?: string;
}> {
  const cfg = getUpstreamConfig();
  const started = Date.now();
  const secrets = [process.env.RADPOO_API_KEY || '', process.env.RADPOO_GATEWAY_TOKEN || ''].map(v => v.trim()).filter(Boolean);
  const traceBase = {
    startedAt: new Date(started).toISOString(),
    command: cmd.split(',')[0],
    method: 'GET' as const,
    url: (() => { try { return sanitizedRequestUrl(radpooUrl(cfg.baseUrl, cmd), secrets); } catch { return '[Invalid provider URL]'; } })(),
    headerNames: Object.keys(cfg.headers),
    source: cfg.mode,
    attempt: attempt + 1,
  };
  let status: number | null = null;
  let contentType: string | null = null;
  const logTrace = (outcome: ApiTraceEntry['outcome'], error: string | null, raw?: string) => {
    recordApiTrace({
      ...traceBase, outcome, error, httpStatus: status, contentType,
      durationMs: Date.now() - started,
      ...(raw === undefined ? { responsePreview: null, bodyTruncated: false, responseBytes: null } : previewResponse(raw, secrets)),
    });
  };
  if (cfg.mode === 'not_configured') {
    logTrace('not_configured', 'Provider credential or authorized gateway is not configured.');
    return {
      ok: false,
      httpStatus: null,
      durationMs: 0,
      error:
        cfg.error ||
        'کلید RADPOO_API_KEY یا آدرس دروازه مجاز RADPOO_GATEWAY_URL روی سرور تنظیم نشده است.',
    };
  }

  try {
    const targetUrl = radpooUrl(cfg.baseUrl, cmd);
    const res = await fetch(targetUrl, {
      method: 'GET',
      headers: cfg.headers,
      signal: AbortSignal.timeout(15_000),
      redirect: 'error',
    });
    status = res.status;
    contentType = res.headers.get('content-type')?.split(';')[0] || null;
    const rawText = await res.text();
    const durationMs = Date.now() - started;

    if (!res.ok) {
      logTrace('http_error', 'HTTP ' + res.status, rawText);
      if (res.status >= 500 && attempt < 1) {
        await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
        return fetchRadpooCommand(cmd, attempt + 1);
      }
      return {
        ok: false,
        httpStatus: res.status,
        durationMs,
        error: `HTTP ${res.status} از سرور بالادستی RADPOO`,
      };
    }

    const parsed = safeJsonParse(rawText);
    if (!parsed.ok) {
      logTrace('invalid_response', 'Provider response failed JSON or business-response validation.', rawText);
      return {
        ok: false,
        httpStatus: res.status,
        durationMs,
        error: parsed.providerError || 'پاسخ نامعتبر با وجود وضعیت HTTP 200',
      };
    }

    logTrace('success', null, rawText);
    return {
      ok: true,
      httpStatus: res.status,
      durationMs,
      data: parsed.data,
    };
  } catch (err) {
    const durationMs = Date.now() - started;
    logTrace('network_error', err instanceof Error && err.name === 'TimeoutError' ? 'Request timeout' : 'Network or response-read failure');
    if (attempt < 1) {
      await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
      return fetchRadpooCommand(cmd, attempt + 1);
    }
    const msg = err instanceof Error ? err.message : 'خطای ارتباط شبکه با RADPOO';
    return {
      ok: false,
      httpStatus: null,
      durationMs,
      error: msg,
    };
  }
}

async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;

  async function next() {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx]);
    }
  }

  const runners = Array.from({ length: Math.min(limit, items.length) }, () => next());
  await Promise.all(runners);
  return results;
}

function appendApiLog(entry: Omit<ApiTestLogEntry, 'id' | 'timestamp'>) {
  radpooStore.apiTestLog.unshift({
    id: `LOG-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    timestamp: new Date().toISOString(),
    ...entry,
  });
  if (radpooStore.apiTestLog.length > 40) {
    radpooStore.apiTestLog.length = 40;
  }
}

export async function syncFleetFromProvider(options?: {
  vehicleIds?: string[];
  forceRefresh?: boolean;
  inventoryOnly?: boolean;
}): Promise<{ ok: boolean; message: string }> {
  const upstream = getUpstreamConfig();
  if (upstream.mode === 'not_configured') {
    radpooStore.connectionMode = 'not_configured';
    radpooStore.lastError =
      upstream.error ||
      'کلید RADPOO_API_KEY در متغیرهای محیطی سرور تعریف نشده است. می‌توانید فعلاً فایل JSON واقعی اسنپ‌شات را وارد کنید.';
    return { ok: false, message: radpooStore.lastError };
  }

  const now = Date.now();
  if (!options?.inventoryOnly && now - lastLiveFetchMs < CACHE_TTL_MS && radpooStore.inventoryByImei.size > 0) {
    radpooStore.syncMetrics.cacheHits++;
    return { ok: true, message: 'پاسخ از حافظه نهان معتبر سرور (TTL 15s) بازیابی شد.' };
  }

  if (inflightSyncPromise) {
    radpooStore.syncMetrics.dedupedRequests++;
    return inflightSyncPromise;
  }

  inflightSyncPromise = (async () => {
    try {
      const logSource: ApiTestLogEntry['source'] =
        upstream.mode === 'live_gateway' ? 'gateway_live' : 'backend_live';

      // 1. Fetch fleet inventory
      const invRes = await fetchRadpooCommand('USER_GET_OBJECTS');
      if (!invRes.ok) {
        appendApiLog({
          command: 'USER_GET_OBJECTS',
          source: logSource,
          httpStatus: invRes.httpStatus,
          durationMs: invRes.durationMs,
          outcome: 'connectivity_error',
          recordCount: 0,
          note: invRes.error || 'خطا در دریافت لیست ردیاب‌ها',
        });
        radpooStore.connectionMode = 'connectivity_error';
        radpooStore.lastError = invRes.error || 'خطای ارتباط با RADPOO';
        return { ok: false, message: radpooStore.lastError };
      }

      const { objects, rejectedCount } = validateInventoryObjects(invRes.data);
      appendApiLog({
        command: 'USER_GET_OBJECTS',
        source: logSource,
        httpStatus: invRes.httpStatus,
        durationMs: invRes.durationMs,
        outcome: objects.length > 0 ? 'success_with_records' : 'success_empty',
        recordCount: objects.length,
        note:
          rejectedCount > 0
            ? `${objects.length} ردیاب معتبر، ${rejectedCount} رکورد نامعتبر رد شد.`
            : `${objects.length} ردیاب معتبر دریافت شد.`,
      });

      if (objects.length === 0) {
        radpooStore.connectionMode = upstream.mode;
        radpooStore.lastSyncTime = new Date().toISOString();
        radpooStore.lastError = null;
        return { ok: true, message: 'فهرست ناوگان خالی است (۰ رکورد معتبر).' };
      }

      if (options?.inventoryOnly) {
        radpooStore.ingestInventoryAndLocations(objects, [], upstream.mode, false, 'فهرست واقعی RADPOO؛ موقعیت‌ها هنوز همگام نشده‌اند');
        return { ok: true, message: `${objects.length} ردیاب دریافت شد؛ دریافت موقعیت با همگام‌سازی دستی.` };
      }

      // 2. Select target IMEIs (either subset requested or up to full inventory in batches of 5)
      let targetImeis = objects.map((o) => o.imei);
      if (options?.vehicleIds && options.vehicleIds.length > 0) {
        const subset = options.vehicleIds
          .map((id) => radpooStore.resolveImeiByVehicleId(id))
          .filter((x): x is string => Boolean(x));
        targetImeis = [...new Set(subset.filter((id) => objects.some((o) => o.imei === id)))];
        if (!targetImeis.length) return { ok: false, message: 'هیچ ردیاب مجازی در انتخاب فعلی وجود ندارد.' };
      }

      const batches: string[][] = [];
      for (let i = 0; i < targetImeis.length; i += BATCH_SIZE) {
        batches.push(targetImeis.slice(i, i + BATCH_SIZE));
      }

      const allLocations = [];
      let totalLocDuration = 0;
      let batchErrors = 0;

      let blockedStatus: number | null = null;
      const batchResults = await runWithConcurrency(batches, MAX_CONCURRENT_BATCHES, async (chunk) => {
        if (blockedStatus !== null) { batchErrors++; return []; }
        const res = await fetchRadpooCommand(locationCommand(chunk));
        totalLocDuration += res.durationMs;
        if (!res.ok) {
          batchErrors++;
          if (res.httpStatus === 429 || res.httpStatus === 401 || res.httpStatus === 403) {
            blockedStatus = res.httpStatus;
          }
          return [];
        }
        const parsed = parseLocationPayload(res.data, new Set(chunk), chunk.length === 1 ? chunk[0] : undefined);
        if (new Set(parsed.records.map(r => r.imei)).size < chunk.length) batchErrors++;
        return parsed.records;
      });

      for (const list of batchResults) {
        allLocations.push(...list);
      }

      appendApiLog({
        command: `OBJECT_GET_LOCATIONS (${batches.length} دسته × ${BATCH_SIZE})`,
        source: logSource,
        httpStatus: batchErrors === batches.length ? null : 200,
        durationMs: Math.round(totalLocDuration / Math.max(1, batches.length)),
        outcome: allLocations.length > 0 ? 'success_with_records' : batchErrors > 0 ? 'provider_error' : 'success_empty',
        recordCount: allLocations.length,
        note: `${allLocations.length} رکورد موقعیت معتبر دریافت شد${batchErrors > 0 ? ` (${batchErrors} دسته ناموفق)` : ''}.`,
      });

      const sourceLabel =
        upstream.mode === 'live_gateway'
          ? 'اتصال زنده دروازه مجاز RADPOO'
          : 'اتصال مستقیم بک‌اند RADPOO';
      radpooStore.ingestInventoryAndLocations(objects, allLocations, upstream.mode, false, sourceLabel);
      lastLiveFetchMs = Date.now();
      if (batchErrors > 0) {
        radpooStore.lastError = `همگام‌سازی ناقص: ${batchErrors} دسته بدون پاسخ معتبر${blockedStatus ? ` (HTTP ${blockedStatus})` : ''}.`;
        if (!allLocations.length) radpooStore.connectionMode = 'connectivity_error';
        return { ok: false, message: radpooStore.lastError };
      }

      return {
        ok: true,
        message: `همگام‌سازی انجام شد: ${objects.length} ردیاب و ${allLocations.length} موقعیت معتبر.`,
      };
    } finally {
      inflightSyncPromise = null;
    }
  })();

  return inflightSyncPromise;
}

function formatRadpooDateUtc(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(
    d.getUTCHours()
  )}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

export async function verifyHistoryMessages(
  vehicleId: string,
  windowMinutes = 60
): Promise<{
  ok: boolean;
  outcome: string;
  recordCount: number;
  message: string;
}> {
  const imei = radpooStore.resolveImeiByVehicleId(vehicleId);
  if (!imei) {
    return {
      ok: false,
      outcome: 'invalid_request',
      recordCount: 0,
      message: 'خودرو در فهرست فعلی ناوگان یافت نشد.',
    };
  }

  const loc = radpooStore.locationsByImei.get(imei);
  const refTimestamp = loc?.dtTracker || loc?.dtServer;
  if (!refTimestamp) {
    radpooStore.historyStatus = {
      outcome: 'invalid_request',
      recordCount: 0,
      lastTestedAt: new Date().toISOString(),
      lastMessage: 'این خودرو هنوز دارای مهر زمانی معتبر (dt_tracker) برای تست بازه تاریخی نیست.',
      kpisEnabled: false,
    };
    return {
      ok: false,
      outcome: 'invalid_request',
      recordCount: 0,
      message: radpooStore.historyStatus.lastMessage!,
    };
  }

  const upstream = getUpstreamConfig();
  if (upstream.mode === 'not_configured') {
    const msg = 'برای تست زنده OBJECT_GET_MESSAGES، متغیر RADPOO_API_KEY یا دروازه باید روی سرور تنظیم شود (یا اسنپ‌شات پیام‌های تاریخی JSON بارگذاری گردد).';
    radpooStore.historyStatus = {
      outcome: 'provider_error',
      recordCount: 0,
      lastTestedAt: new Date().toISOString(),
      lastMessage: msg,
      kpisEnabled: false,
    };
    return { ok: false, outcome: 'provider_error', recordCount: 0, message: msg };
  }

  const anchorMs = parseProviderTimestamp(refTimestamp);
  if (anchorMs === null) return { ok: false, outcome: 'invalid_request', recordCount: 0, message: 'مهر زمانی ردیاب نامعتبر است.' };
  const safeWindow = Math.min(24 * 60, Math.max(15, Number(windowMinutes) || 60));
  const dtf = formatRadpooDateUtc(anchorMs - safeWindow * 60_000);
  const dtt = formatRadpooDateUtc(anchorMs + 5 * 60_000);

  const res = await fetchRadpooCommand(historyCommand(imei, dtf, dtt));

  const logSource: ApiTestLogEntry['source'] =
    upstream.mode === 'live_gateway' ? 'gateway_live' : 'backend_live';

  if (!res.ok) {
    appendApiLog({
      command: `OBJECT_GET_MESSAGES (${dtf} .. ${dtt})`,
      source: logSource,
      httpStatus: res.httpStatus,
      durationMs: res.durationMs,
      outcome: 'provider_error',
      recordCount: 0,
      note: res.error || 'خطای دریافت سوابق تاریخی',
    });
    radpooStore.historyStatus = {
      outcome: 'provider_error',
      recordCount: 0,
      lastTestedAt: new Date().toISOString(),
      lastMessage: res.error || 'خطای سرویس تاریخی',
      kpisEnabled: false,
    };
    return {
      ok: false,
      outcome: 'provider_error',
      recordCount: 0,
      message: radpooStore.historyStatus.lastMessage!,
    };
  }

  const parsed = parseMessagesPayload(res.data, imei);
  if (parsed.outcome === 'success_with_records' || parsed.outcome === 'success_empty') radpooStore.cacheHistory(imei, parsed.records, dtf, dtt);
  const msg =
    parsed.outcome === 'success_with_records'
      ? `${parsed.records.length} پیام تاریخی دریافت شد؛ از پرونده خودرو قابل مشاهده است. شاخص‌های تاریخی هنوز نیازمند محاسبه هستند.`
      : parsed.outcome === 'success_empty'
      ? `درخواست HTTP 200 برگرداند ولی هیچ رکوردی در بازه ${dtf} تا ${dtt} وجود نداشت.`
      : `وضعیت بازگشتی سرویس: ${parsed.outcome}`;

  appendApiLog({
    command: `OBJECT_GET_MESSAGES (${dtf} .. ${dtt})`,
    source: logSource,
    httpStatus: res.httpStatus,
    durationMs: res.durationMs,
    outcome: parsed.outcome,
    recordCount: parsed.records.length,
    note: msg,
  });

  radpooStore.historyStatus = {
    outcome: parsed.outcome,
    recordCount: parsed.records.length,
    lastTestedAt: new Date().toISOString(),
    lastMessage: msg,
    kpisEnabled: false,
  };

  return {
    ok: true,
    outcome: parsed.outcome,
    recordCount: parsed.records.length,
    message: msg,
  };
}

export function importSnapshotPayload(input: {
  kind?: 'auto' | 'objects' | 'locations' | 'messages';
  data: unknown;
  sourceLabel?: string;
}): { ok: boolean; message: string; objectsImported: number; locationsImported: number } {
  const kind = input.kind ?? 'auto';
  const raw = input.data;
  const label = input.sourceLabel?.trim() || 'اسنپ‌شات واقعی JSON (تاریخی / غیرزنده)';

  let objects = Array.from(radpooStore.inventoryByImei.values());
  let locations = Array.from(radpooStore.locationsByImei.values());
  let objectsImported = 0;
  let locationsImported = 0;

  if (kind === 'messages') {
    const parsedMsgs = parseMessagesPayload(raw);
    appendApiLog({
      command: 'SNAPSHOT_IMPORT (OBJECT_GET_MESSAGES)',
      source: 'json_snapshot',
      httpStatus: 200,
      durationMs: 0,
      outcome: parsedMsgs.outcome,
      recordCount: parsedMsgs.records.length,
      note: `اسنپ‌شات پیام تاریخی بارگذاری شد (${parsedMsgs.records.length} رکورد).`,
    });
    radpooStore.historyStatus = {
      outcome: parsedMsgs.outcome,
      recordCount: parsedMsgs.records.length,
      lastTestedAt: new Date().toISOString(),
      lastMessage:
        parsedMsgs.records.length > 0
          ? `${parsedMsgs.records.length} رکورد پیام تاریخی از فایل اسنپ‌شات بارگذاری شد.`
          : 'فایل پیام تاریخی رکورد معتبری نداشت.',
      kpisEnabled: false,
    };
    return {
      ok: true,
      message: radpooStore.historyStatus.lastMessage!,
      objectsImported: 0,
      locationsImported: parsedMsgs.records.length,
    };
  }

  // Handle combined bundle `{ objects: ..., locations: ... }`
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const bundle = raw as Record<string, unknown>;
    if ('objects' in bundle || 'locations' in bundle) {
      if ('objects' in bundle) {
        const inv = validateInventoryObjects(bundle.objects);
        if (inv.objects.length > 0) {
          objects = inv.objects;
          objectsImported = inv.objects.length;
        }
      }
      if ('locations' in bundle) {
        const known = new Set(objects.map((o) => o.imei));
        const locs = parseLocationPayload(bundle.locations, known);
        if (locs.records.length > 0) {
          locations = locs.records;
          locationsImported = locs.records.length;
        }
      }
    }
  }

  if (objectsImported === 0 && locationsImported === 0) {
    if (kind === 'objects' || kind === 'auto') {
      const inv = validateInventoryObjects(raw);
      if (inv.objects.length > 0) {
        objects = inv.objects;
        objectsImported = inv.objects.length;
      }
    }
    if (kind === 'locations' || (kind === 'auto' && objectsImported === 0)) {
      const known = new Set(objects.map((o) => o.imei));
      const locs = parseLocationPayload(raw, known);
      if (locs.records.length > 0) {
        locations = locs.records;
        locationsImported = locs.records.length;
      }
    }
  }

  if (objectsImported === 0 && locationsImported === 0) {
    return {
      ok: false,
      message: 'هیچ رکورد معتبر RADPOO (با IMEI یا مختصات تله‌متری معتبر) در فایل یافت نشد.',
      objectsImported: 0,
      locationsImported: 0,
    };
  }

  radpooStore.ingestInventoryAndLocations(objects, locations, 'imported_snapshot', true, label);
  appendApiLog({
    command: `SNAPSHOT_IMPORT (${objectsImported > 0 ? 'OBJECTS ' : ''}${locationsImported > 0 ? 'LOCATIONS' : ''})`,
    source: 'json_snapshot',
    httpStatus: 200,
    durationMs: 0,
    outcome: 'success_with_records',
    recordCount: objectsImported + locationsImported,
    note: `ورود اسنپ‌شات تاریخی: ${objectsImported} خودرو، ${locationsImported} موقعیت تله‌متری.`,
  });

  return {
    ok: true,
    message: `اسنپ‌شات با موفقیت بارگذاری شد (${objectsImported} ردیاب، ${locationsImported} تله‌متری).`,
    objectsImported,
    locationsImported,
  };
}

export function updateVerificationAndAssignments(body: {
  verificationConfig?: Partial<RadpooVerificationConfig>;
  hardwareThreshold?: HardwareThresholdConfig;
  driverAssignment?: { vehicleId: string; driverName: string | null };
  serviceStatusUpdate?: {
    vehicleId: string;
    status: SanitizedVehicleRecord['serviceStatus'];
  };
}) {
  if (body.verificationConfig) {
    const v = body.verificationConfig;
    if (v.odometerUnit) radpooStore.verificationConfig.odometerUnit = v.odometerUnit;
    if (v.engineHoursUnit) radpooStore.verificationConfig.engineHoursUnit = v.engineHoursUnit;
    if (typeof v.applyTeltonikaVoltageScale === 'boolean') {
      radpooStore.verificationConfig.applyTeltonikaVoltageScale = v.applyTeltonikaVoltageScale;
    }
    if (typeof v.applyTeltonikaPdopScale === 'boolean') {
      radpooStore.verificationConfig.applyTeltonikaPdopScale = v.applyTeltonikaPdopScale;
    }
    if (typeof v.applyIo16MeterScale === 'boolean') {
      radpooStore.verificationConfig.applyIo16MeterScale = v.applyIo16MeterScale;
    }
    if (Array.isArray(v.verifiedSafetyEventKeys)) {
      radpooStore.verificationConfig.verifiedSafetyEventKeys = v.verifiedSafetyEventKeys.map(String);
    }
    if (Array.isArray(v.verifiedSecurityEventKeys)) {
      radpooStore.verificationConfig.verifiedSecurityEventKeys =
        v.verifiedSecurityEventKeys.map(String);
    }
    radpooStore.recomputeVerifiedEvents(radpooStore.dataSourceLabel);
  }

  if (body.hardwareThreshold && body.hardwareThreshold.hardwareName) {
    const idx = radpooStore.verificationConfig.hardwareThresholds.findIndex(
      (h) => h.hardwareName === body.hardwareThreshold!.hardwareName
    );
    if (idx >= 0) {
      radpooStore.verificationConfig.hardwareThresholds[idx] = body.hardwareThreshold;
    } else {
      radpooStore.verificationConfig.hardwareThresholds.push(body.hardwareThreshold);
    }
  }

  if (body.driverAssignment?.vehicleId) {
    const { vehicleId, driverName } = body.driverAssignment;
    if (driverName && driverName.trim()) {
      radpooStore.driverAssignments.set(vehicleId, driverName.trim());
    } else {
      radpooStore.driverAssignments.delete(vehicleId);
    }
    radpooStore.recomputeVerifiedEvents(radpooStore.dataSourceLabel);
  }

  if (body.serviceStatusUpdate?.vehicleId) {
    radpooStore.serviceStatusMap.set(
      body.serviceStatusUpdate.vehicleId,
      body.serviceStatusUpdate.status
    );
  }
}

export function addMaintenanceSchedule(input: {
  vehicleId: string;
  vehicleLabel: string;
  scheduleType: PreventiveScheduleRecord['scheduleType'];
  title: string;
  intervalValue: number;
  lastCompletedValue: number | null;
  dueDate: string | null;
  dueMetricValue: number | null;
  costToman: number | null;
  notes?: string;
}): PreventiveScheduleRecord {
  const record: PreventiveScheduleRecord = {
    id: `PM-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    vehicleId: input.vehicleId,
    vehicleLabel: input.vehicleLabel,
    scheduleType: input.scheduleType,
    title: input.title.trim(),
    intervalValue: Math.max(1, Number(input.intervalValue) || 1),
    lastCompletedValue: input.lastCompletedValue,
    dueDate: input.dueDate,
    dueMetricValue: input.dueMetricValue,
    costToman: input.costToman,
    status: 'ثبت‌شده',
    notes: input.notes?.trim() || '',
    createdAt: new Date().toISOString(),
  };
  radpooStore.maintenanceSchedules.unshift(record);
  return record;
}

export function updateMaintenanceScheduleStatus(
  id: string,
  status: PreventiveScheduleRecord['status'],
  costToman?: number | null
): PreventiveScheduleRecord | null {
  const found = radpooStore.maintenanceSchedules.find((m) => m.id === id);
  if (!found) return null;
  found.status = status;
  if (costToman !== undefined) {
    found.costToman = costToman;
  }
  return found;
}

export async function probeStartupConnection(): Promise<void> {
  const cfg = getUpstreamConfig();
  if (cfg.mode !== 'not_configured') {
    await syncFleetFromProvider({ inventoryOnly: true, forceRefresh: true });
  }
}
