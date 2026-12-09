import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolveFleetModel} from '../src/features/fleet-3d/modelRegistry.ts';
test('unverified models resolve to the original generic model',()=>{
 for(const name of [null,'HOWO A7','Volvo','constructor','__proto__',''])assert.equal(resolveFleetModel(name).id,'generic-terminal-tractor');
 assert.equal(resolveFleetModel('unknown').assetPath,'models/fleet/generic-terminal-tractor.glb');
});
