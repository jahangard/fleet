/** RADPOO HTTP API 1.3: arguments belong inside the cmd query value. */
function requireImei(imei: string): string {
  if (!/^\d{6,20}$/.test(imei)) throw new Error('Invalid tracker identifier');
  return imei;
}

export function locationCommand(imeis: string[]): string {
  if (!imeis.length) throw new Error('At least one tracker is required');
  return 'OBJECT_GET_LOCATIONS,' + imeis.map(requireImei).join(';') + ';';
}

export function historyCommand(imei: string, start: string, end: string): string {
  const format = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;
  if (!format.test(start) || !format.test(end) || start >= end) {
    throw new Error('Invalid historical interval');
  }
  return 'OBJECT_GET_MESSAGES,' + requireImei(imei) + ',' + start + ',' + end + ';';
}

export function radpooUrl(baseUrl: string, command: string): string {
  const url = new URL(baseUrl);
  url.searchParams.set('cmd', command);
  return url.toString();
}

export function parseProviderTimestamp(value: string | null | undefined): number | null {
  if (!value) return null;
  const iso = value.trim().replace(' ', 'T');
  const normalized = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(iso) ? iso : iso + 'Z';
  const parsed = Date.parse(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}
