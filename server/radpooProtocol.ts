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

/** Course over ground, not physical vehicle orientation. Never infer it from jitter or a long gap. */
export function movementTransition(
  previous: { lat: number | null; lng: number | null; dtTracker: string | null; locValid: boolean },
  next: { lat: number | null; lng: number | null; dtTracker: string | null; locValid: boolean }
): { courseDegrees: number | null; interpolate: boolean } {
  const empty = { courseDegrees: null, interpolate: false };
  if (!previous.locValid || !next.locValid || previous.lat === null || previous.lng === null ||
      next.lat === null || next.lng === null) return empty;
  const before = parseProviderTimestamp(previous.dtTracker);
  const after = parseProviderTimestamp(next.dtTracker);
  if (before === null || after === null || after <= before || after - before > 300_000) return empty;
  const rad = Math.PI / 180;
  const a = previous.lat * rad, b = next.lat * rad;
  const dLat = b - a, dLon = (next.lng - previous.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a) * Math.cos(b) * Math.sin(dLon / 2) ** 2;
  const distance = 6371000 * 2 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))));
  const kmh = distance / ((after - before) / 1000) * 3.6;
  if (!Number.isFinite(distance) || kmh > 150) return empty;
  if (distance < 5) return { courseDegrees: null, interpolate: false };
  const y = Math.sin(dLon) * Math.cos(b);
  const x = Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b) * Math.cos(dLon);
  return { courseDegrees: (Math.atan2(y, x) / rad + 360) % 360, interpolate: true };
}
