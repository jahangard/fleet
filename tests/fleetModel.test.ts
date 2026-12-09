import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('bundled GLB uses a valid 2.0 container and in-bounds buffer views',()=>{
 const b=readFileSync(new URL('../public/models/fleet/generic-terminal-tractor.glb',import.meta.url));
 assert.equal(b.toString('ascii',0,4),'glTF');assert.equal(b.readUInt32LE(4),2);assert.equal(b.readUInt32LE(8),b.length);
 const len=b.readUInt32LE(12);assert.equal(b.readUInt32LE(16),0x4e4f534a);
 const g=JSON.parse(b.toString('utf8',20,20+len));const off=20+len;
 assert.equal(g.asset.version,'2.0');assert.equal(b.readUInt32LE(off+4),0x004e4942);
 assert.equal(b.readUInt32LE(off),g.buffers[0].byteLength);
 assert.equal(off+8+g.buffers[0].byteLength,b.length);
 assert.ok(g.nodes.length>10);
 for(const v of g.bufferViews)assert.ok(v.byteOffset+v.byteLength<=g.buffers[0].byteLength);
});
