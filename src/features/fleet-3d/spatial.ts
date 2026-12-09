export type GeoPoint = { latitude: number; longitude: number };
export type HistoryPoint = { timestamp: string | null; latitude: number | null; longitude: number | null; speedKmh: number | null; coordinateUsable: boolean };
export function timestampMs(value: string | null): number | null {
  if (!value) return null;
  const iso = value.trim().replace(' ', 'T');
  const n = Date.parse(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(iso) ? iso : iso + 'Z');
  return Number.isFinite(n) ? n : null;
}
export function validPoint(lat: number | null, lng: number | null): boolean {
  return lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng) &&
    Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
}
export function localMeters(point: GeoPoint, origin: GeoPoint) {
  const rad = Math.PI / 180;
  const dlon = ((point.longitude - origin.longitude + 540) % 360) - 180;
  return { x: dlon * rad * 6371000 * Math.cos(origin.latitude * rad), z: (origin.latitude - point.latitude) * rad * 6371000 };
}
export function historySegments(records: HistoryPoint[]) {
  const points = records.map(p => ({...p, ms: timestampMs(p.timestamp)}))
    .filter(p => p.ms !== null).sort((a,b) => a.ms! - b.ms!);
  const segments: Array<Array<GeoPoint & {ms:number; speedKmh:number|null}>> = [];
  let current: typeof segments[number] = [];
  for (const p of points) {
    if (!p.coordinateUsable || !validPoint(p.latitude,p.longitude)) {
      if (current.length) segments.push(current); current = []; continue;
    }
    const next = {latitude:p.latitude!,longitude:p.longitude!,ms:p.ms!,speedKmh:p.speedKmh};
    const last = current[current.length-1];
    if (last) {
      const d = localMeters(next,last);
      const dt = (next.ms-last.ms)/1000;
      if (dt <= 0 || dt > 300 || Math.hypot(d.x,d.z)/dt*3.6 > 150) {
        segments.push(current); current = [];
      }
    }
    current.push(next);
  }
  if (current.length) segments.push(current);
  return segments;
}
export function sampleAt(segments: ReturnType<typeof historySegments>, ms: number) {
  for (const segment of segments) {
    if (ms < segment[0].ms || ms > segment[segment.length-1].ms) continue;
    const i = segment.findIndex(p=>p.ms>=ms);
    const b=segment[i];
    if (i===0 || b.ms===ms) return {...b, interpolated:false};
    const a=segment[i-1], t=(ms-a.ms)/(b.ms-a.ms);
    const dlon=((b.longitude-a.longitude+540)%360)-180;
    return {latitude:a.latitude+(b.latitude-a.latitude)*t,longitude:((a.longitude+dlon*t+540)%360)-180,ms,speedKmh:null,interpolated:true};
  }
  return null;
}
