import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validPoint, localMeters, historySegments, sampleAt } from '../src/features/fleet-3d/spatial.ts';
const p=(time:string,lat:number,lng:number,valid=true)=>({timestamp:time,latitude:lat,longitude:lng,speedKmh:10,coordinateUsable:valid});
test('spatial points validate and local north maps to negative z',()=>{
  assert.equal(validPoint(null,53),false);assert.equal(validPoint(0,0),false);assert.equal(validPoint(91,53),false);
  const result=localMeters({latitude:35.001,longitude:53},{latitude:35,longitude:53});
  assert.ok(result.z < -100 && result.z > -120);
});
test('historical interpolation respects invalid records and data gaps',()=>{
  const points=[p('2025-01-01 12:00:00',35,53),p('2025-01-01 12:00:10',35,53.0001),p('2025-01-01 12:00:20',35,53.0002,false),p('2025-01-01 12:00:30',35,53.0003),p('2025-01-01 12:10:00',35,53.0004)];
  const segments=historySegments(points);assert.equal(segments.length,3);
  assert.equal(sampleAt(segments,Date.parse('2025-01-01T12:00:05Z'))?.interpolated,true);
  assert.equal(sampleAt(segments,Date.parse('2025-01-01T12:00:20Z')),null);
  assert.equal(sampleAt(segments,Date.parse('2025-01-01T12:05:00Z')),null);
});
