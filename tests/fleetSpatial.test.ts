import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validPoint, localMeters, historySegments, sampleAt, aggregateCells, historyDensity, zoneCounts, summarizeHistory } from '../src/features/fleet-3d/spatial.ts';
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

test('cells aggregate counts, not artificial values',()=>{
  const cells=aggregateCells([{x:1,z:1,weight:1},{x:3,z:2,weight:2},{x:-1,z:1,weight:1},{x:NaN,z:1,weight:99}],100);
  assert.equal(cells.length,2);assert.equal(cells.reduce((n,c)=>n+c.value,0),4);
  assert.throws(()=>aggregateCells([],0));
});
test('stationary history only uses bounded nearby stationary pairs',()=>{
  const stationary=(time:string,lng:number)=>({...p(time,35,lng),speedKmh:0});
  const records=[stationary('2025-01-01 12:00:00',53),stationary('2025-01-01 12:01:00',53.00001),stationary('2025-01-01 12:10:00',53.00001)];
  const cells=historyDensity(records,{latitude:35,longitude:53},100,'stationarySeconds');
  assert.equal(cells.reduce((n,c)=>n+c.value,0),60);
  assert.equal(historyDensity(records,{latitude:35,longitude:53},100,'samples').reduce((n,c)=>n+c.value,0),3);
});
test('zone count uses coordinates and does not trust stored sample count',()=>{
  assert.deepEqual(zoneCounts([{latitude:35,longitude:53},{latitude:36,longitude:54}],[{id:'test',geoBounds:[[34,52],[35.5,53.5]]}]),[{id:'test',count:1}]);
});

test('comparison summaries exclude gaps and classify ambiguous intervals separately',()=>{
 const a={...p('2025-01-01 12:00:00',35,53),speedKmh:0};
 const b={...a,timestamp:'2025-01-01 12:01:00'};
 const c={...b,timestamp:'2025-01-01 12:02:00',speedKmh:10};
 const d={...c,timestamp:'2025-01-01 12:10:00'};
 const r=summarizeHistory([a,b,c,d]);
 assert.equal(r.coveredSeconds,120);
 assert.equal(r.stationarySeconds,60);
 assert.equal(r.unknownSeconds,60);
 assert.equal(r.gapSeconds,480);
 assert.equal(r.validSamples,4);
});
