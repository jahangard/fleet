import { test } from 'node:test';
import assert from 'node:assert/strict';
import { previewResponse, sanitizedRequestUrl, recordApiTrace, listApiTraces, getApiTrace } from '../server/radpooTrace.ts';

test('preview masks provider keys and raw identifiers, preserves telemetry', () => {
  const raw = JSON.stringify({'123456789012345': {imei:'123456789012345',lat:35.1,params:{io239:1},api_key:'test-secret',sim_number:'000000',vin:'TESTVIN'}});
  const result = previewResponse(raw, ['test-secret']);
  assert.ok(!result.responsePreview.includes('test-secret'));
  assert.ok(!result.responsePreview.includes('123456789012345'));
  assert.ok(!result.responsePreview.includes('TESTVIN'));
  assert.ok(result.responsePreview.includes('35.1'));
  assert.equal(result.responseBytes, Buffer.byteLength(raw));
  assert.equal(previewResponse('<html>test-secret</html>', ['test-secret']).responsePreview,'[Non-JSON response body withheld for security]');
});
test('request URL masks identifiers and extra query secrets', () => {
  const url = sanitizedRequestUrl('https://api.example.test/v1?cmd=OBJECT_GET_LOCATIONS%2C123456789012345%3B&key=secret', ['secret']);
  assert.ok(!url.includes('123456789012345'));
  assert.ok(!url.includes('secret'));
  assert.ok(url.includes('OBJECT_GET_LOCATIONS'));
});
test('retention is bounded and list never includes bodies', () => {
  for (let i=0;i<105;i++) recordApiTrace({startedAt:new Date().toISOString(),command:'USER_GET_OBJECTS',method:'GET',url:'https://api.example.test',headerNames:['api-key'],source:'test',attempt:1,httpStatus:200,durationMs:i,contentType:'application/json',responseBytes:2,outcome:'success',responsePreview:'[]',bodyTruncated:false,error:null});
  const rows = listApiTraces();
  assert.equal(rows.length,100);
  assert.equal(rows[0].durationMs,104);
  assert.ok(!('responsePreview' in rows[0]));
  assert.equal(getApiTrace(rows[0].id)?.responsePreview,'[]');
});
