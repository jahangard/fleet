import { randomUUID } from 'node:crypto';

const MAX_ENTRIES = 100;
const MAX_BODY_CHARS = 128_000;
const sensitiveKey = /^(?:api[-_]?key|authorization|proxy[-_]?authorization|cookie|set[-_]?cookie|token|access[-_]?token|refresh[-_]?token|password|secret|imei|vin|sim(?:2)?_number|phone|phone_number|plate_number|transit_number)$/i;
const entries: ApiTraceEntry[] = [];

export interface ApiTraceEntry {
  id: string;
  startedAt: string;
  command: string;
  method: 'GET';
  url: string;
  headerNames: string[];
  source: string;
  attempt: number;
  httpStatus: number | null;
  durationMs: number;
  contentType: string | null;
  responseBytes: number | null;
  outcome: 'success' | 'http_error' | 'invalid_response' | 'network_error' | 'not_configured';
  responsePreview: string | null;
  bodyTruncated: boolean;
  error: string | null;
}

function redactText(value: string, secrets: string[]): string {
  let text = value;
  for (const secret of secrets) {
    if (secret) text = text.split(secret).join('[REDACTED]').split(encodeURIComponent(secret)).join('[REDACTED]');
  }
  return text.replace(/\b\d{14,20}\b/g, '[ID MASKED]');
}

export function redactPayload(value: unknown, secrets: string[], depth = 0): unknown {
  if (depth > 40) return '[DEPTH LIMIT]';
  if (Array.isArray(value)) return value.map(v => redactPayload(v, secrets, depth + 1));
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = Object.create(null);
    let index = 0;
    for (const [key, v] of Object.entries(value)) {
      const safeKey = /^\d{6,20}$/.test(key) ? '[TRACKER KEY ' + (++index) + ']' : redactText(key, secrets);
      out[safeKey] = sensitiveKey.test(key) ? '[REDACTED]' : redactPayload(v, secrets, depth + 1);
    }
    return out;
  }
  return typeof value === 'string' ? redactText(value, secrets) : value;
}

export function previewResponse(raw: string, secrets: string[]) {
  let preview: string;
  try {
    preview = JSON.stringify(redactPayload(JSON.parse(raw), secrets), null, 2);
  } catch {
    // Arbitrary HTML/plain text may contain credentials or server diagnostics.
    // Do not expose unstructured upstream bodies.
    preview = '[Non-JSON response body withheld for security]';
  }
  return { responsePreview: preview.slice(0, MAX_BODY_CHARS), bodyTruncated: preview.length > MAX_BODY_CHARS, responseBytes: Buffer.byteLength(raw, 'utf8') };
}

export function sanitizedRequestUrl(raw: string, secrets: string[]): string {
  const url = new URL(raw);
  url.username = ''; url.password = ''; url.hash = '';
  for (const key of Array.from(url.searchParams.keys())) {
    if (key === 'cmd') {
      const value = url.searchParams.get(key) || '';
      const [command, ...args] = value.split(',');
      url.searchParams.set(key, [command, ...args.map((arg, i) => i === 0 && command !== 'USER_GET_OBJECTS' ? arg.replace(/\d{6,20}/g, '[IMEI]') : redactText(arg, secrets))].join(','));
    } else {
      url.searchParams.set(key, '[REDACTED]');
    }
  }
  return redactText(url.toString(), secrets);
}

export function recordApiTrace(entry: Omit<ApiTraceEntry, 'id'>): void {
  entries.unshift({ ...entry, id: randomUUID() });
  if (entries.length > MAX_ENTRIES) entries.length = MAX_ENTRIES;
}

export function listApiTraces() {
  return entries.map(({ responsePreview, ...meta }) => meta);
}

export function getApiTrace(id: string) {
  return entries.find(e => e.id === id) ?? null;
}
