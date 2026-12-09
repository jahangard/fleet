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

export type SpatialCell = { x: number; z: number; value: number };
export function aggregateCells(points: Array<{x:number;z:number;weight:number}>, size:number): SpatialCell[] {
  if (!Number.isFinite(size) || size <= 0) throw new Error('Invalid cell size');
  const cells = new Map<string,SpatialCell>();
  for(const p of points) {
    if(!Number.isFinite(p.x)||!Number.isFinite(p.z)||!Number.isFinite(p.weight)||p.weight<=0) continue;
    const ix=Math.floor(p.x/size), iz=Math.floor(p.z/size), key=ix+':'+iz;
    const old=cells.get(key);
    if(old) old.value+=p.weight;
    else cells.set(key,{x:(ix+.5)*size,z:(iz+.5)*size,value:p.weight});
  }
  return [...cells.values()];
}
export function historyDensity(records:HistoryPoint[],origin:GeoPoint,size:number,metric:'samples'|'stationarySeconds') {
  const segments=historySegments(records);
  const points:Array<{x:number;z:number;weight:number}>=[];
  for(const segment of segments) {
    for(let i=0;i<segment.length;i++){
      const p=segment[i], next=segment[i+1];
      if(metric==='samples') points.push({...localMeters(p,origin),weight:1});
      else if(next && p.speedKmh!==null && next.speedKmh!==null &&
        p.speedKmh>=0 && p.speedKmh<=2 && next.speedKmh>=0 && next.speedKmh<=2) {
        const delta=localMeters(next,p);
        if(Math.hypot(delta.x,delta.z)<=10) points.push({...localMeters(p,origin),weight:(next.ms-p.ms)/1000});
      }
    }
  }
  return aggregateCells(points,size);
}
export type ZoneBounds={id:string;geoBounds:[[number,number],[number,number]]};
export function zoneCounts(points:GeoPoint[],zones:ZoneBounds[]) {
  return zones.map(z=>{
    const [[a,b],[c,d]]=z.geoBounds;
    return {id:z.id,count:points.filter(p=>validPoint(p.latitude,p.longitude)&&
      p.latitude>=Math.min(a,c)&&p.latitude<=Math.max(a,c)&&p.longitude>=Math.min(b,d)&&p.longitude<=Math.max(b,d)).length};
  });
}

/** Only observed, contiguous sample intervals contribute to these estimates. */
export function summarizeHistory(records:HistoryPoint[]) {
  const segments=historySegments(records);
  let distanceMeters=0,coveredSeconds=0,stationarySeconds=0, movingSeconds=0,unknownSeconds=0;
  let validSamples=0;
  for(const segment of segments){
    validSamples+=segment.length;
    for(let i=1;i<segment.length;i++){
      const a=segment[i-1],b=segment[i],delta=localMeters(b,a),distance=Math.hypot(delta.x,delta.z),seconds=(b.ms-a.ms)/1000;
      distanceMeters+=distance;coveredSeconds+=seconds;
      if(a.speedKmh!==null&&b.speedKmh!==null&&a.speedKmh>=0&&b.speedKmh>=0){
        if(a.speedKmh<=2&&b.speedKmh<=2&&distance<=10)stationarySeconds+=seconds;
        else if(a.speedKmh>2&&b.speedKmh>2)movingSeconds+=seconds;
        else unknownSeconds+=seconds;
      }else unknownSeconds+=seconds;
    }
  }
  const points=segments.flat(),first=points[0]?.ms??null,last=points[points.length-1]?.ms??null;
  return {validSamples,totalSamples:records.length,first,last,distanceMeters,coveredSeconds,stationarySeconds,movingSeconds,unknownSeconds,
    gapSeconds:first!==null&&last!==null?Math.max(0,(last-first)/1000-coveredSeconds):null};
}
