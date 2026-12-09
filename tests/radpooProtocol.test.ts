import { test } from 'node:test';
import assert from 'node:assert/strict';
import { locationCommand, historyCommand, radpooUrl, parseProviderTimestamp, movementTransition } from '../server/radpooProtocol.ts';
import { parseLocationPayload, parseMessagesPayload } from '../server/radpooParser.ts';

// Synthetic fixtures only; no live data, credentials or network calls.
const id = '111111111111111';
const other = '222222222222222';
const point = { dt_tracker: '2025-09-01 08:24:20', lat: '35.1', lng: '53.2', speed: '0', loc_valid: '1' };

test('documented command uses a single encoded cmd parameter', () => {
  const command = locationCommand([id, other]);
  assert.equal(command, 'OBJECT_GET_LOCATIONS,' + id + ';' + other + ';');
  const url = new URL(radpooUrl('https://api.radpoo.com/v1/user', command));
  assert.deepEqual([...url.searchParams.keys()], ['cmd']);
  assert.equal(url.searchParams.get('cmd'), command);
  assert.throws(() => locationCommand([]));
  assert.throws(() => locationCommand(['invalid;cmd']));
});

test('history command contains IMEI and both timestamps', () => {
  assert.equal(historyCommand(id, '2025-09-01 08:00:00', '2025-09-01 09:00:00'),
    'OBJECT_GET_MESSAGES,' + id + ',2025-09-01 08:00:00,2025-09-01 09:00:00;');
  assert.throws(() => historyCommand(id, '2025-09-01 09:00:00', '2025-09-01 08:00:00'));
});

test('single, array and keyed location shapes only accept requested trackers', () => {
  const allowed = new Set([id]);
  assert.equal(parseLocationPayload(point, allowed, id).records[0].imei, id);
  assert.equal(parseLocationPayload([{...point, imei: id}, {...point, imei: other}], allowed).records.length, 1);
  assert.equal(parseLocationPayload({[id]: point, [other]: point}, allowed).records.length, 1);
  assert.equal(parseLocationPayload({[id]: {...point, imei: other}}, allowed).records.length, 0);
});

test('historical messages without IMEI are associated with the scoped request', () => {
  const result = parseMessagesPayload([point, {...point, dt_tracker: '2025-09-01 08:25:20'}], id);
  assert.equal(result.outcome, 'success_with_records');
  assert.equal(result.records.length, 2);
  assert.ok(result.records.every(r => r.imei === id));
  assert.equal(parseMessagesPayload([], id).outcome, 'success_empty');
});

test('UTC conversion handles explicit offsets without appending another zone', () => {
  assert.equal(parseProviderTimestamp('2025-09-01 08:24:20'), Date.parse('2025-09-01T08:24:20Z'));
  assert.equal(parseProviderTimestamp('2025-09-01T11:54:20+03:30'), Date.parse('2025-09-01T08:24:20Z'));
  assert.equal(parseProviderTimestamp('invalid'), null);
});

test('course uses actual ordered points and rejects gaps and jumps', () => {
  const a = {lat: 35, lng: 53, dtTracker: '2025-09-01 08:00:00', locValid: true};
  const b = {...a, lng: 53.0002, dtTracker: '2025-09-01 08:00:10'};
  const result = movementTransition(a,b);
  assert.ok(result.interpolate);
  assert.ok(Math.abs(result.courseDegrees! - 90) < 1);
  assert.equal(movementTransition(a,{...b, dtTracker: '2025-09-01 08:10:00'}).interpolate,false);
  assert.equal(movementTransition(a,{...b, lng: 54}).interpolate,false);
  assert.equal(movementTransition(a,{...b, locValid:false}).courseDegrees,null);
  assert.equal(movementTransition(a,{...b,lng:53.000001}).courseDegrees,null);
});
