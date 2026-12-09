import { mkdirSync, writeFileSync } from 'node:fs';
function generateTractorGlb(){
  const chunks=[], bufferViews=[], accessors=[], meshes=[], nodes=[];
  let byteLength=0;
  function addBytes(bytes,target){
    const padding=(4-byteLength%4)%4;
    if(padding){chunks.push(new Uint8Array(padding));byteLength+=padding;}
    const index=bufferViews.length;bufferViews.push({buffer:0,byteOffset:byteLength,byteLength:bytes.length,target});
    chunks.push(bytes);byteLength+=bytes.length;return index;
  }
  function accessor(values,kind,componentType,target){
    const width=kind==='VEC3'?3:1;
    const bytes=new Uint8Array(values.length*(componentType===5126?4:2)),dv=new DataView(bytes.buffer);
    values.forEach((v,i)=>componentType===5126?dv.setFloat32(i*4,v,true):dv.setUint16(i*2,v,true));
    const a={bufferView:addBytes(bytes,target),componentType,count:values.length/width,type:kind};
    if(kind==='VEC3'&&target===34962){a.min=[0,1,2].map(j=>Math.min(...values.filter((_,i)=>i%3===j)));a.max=[0,1,2].map(j=>Math.max(...values.filter((_,i)=>i%3===j)));}
    accessors.push(a);return accessors.length-1;
  }
  function geom(p,n,idx){return {attributes:{POSITION:accessor(p,'VEC3',5126,34962),NORMAL:accessor(n,'VEC3',5126,34962)},indices:accessor(idx,'SCALAR',5123,34963)};}
  const p=[],n=[],idx=[];
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  for(const [normal,u,v] of [[[1,0,0],[0,1,0],[0,0,1]],[[-1,0,0],[0,0,1],[0,1,0]],[[0,1,0],[0,0,1],[1,0,0]],[[0,-1,0],[1,0,0],[0,0,1]],[[0,0,1],[1,0,0],[0,1,0]],[[0,0,-1],[0,1,0],[1,0,0]]]){
    const k=p.length/3;
    for(const [a,b] of [[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]]){p.push(...normal.map((q,i)=>q*.5+a*u[i]+b*v[i]));n.push(...cross(u,v));}
    idx.push(k,k+1,k+2,k,k+2,k+3);
  }
  const cube=geom(p,n,idx);
  const wp=[],wn=[],wi=[],N=16;
  for(let i=0;i<N;i++){
    const t=2*Math.PI*i/N, u=2*Math.PI*(i+1)/N;
    const a=[Math.cos(t),Math.sin(t)],b=[Math.cos(u),Math.sin(u)];
    const k=wp.length/3;
    wp.push(-.5,...a,-.5,...b,.5,...b,.5,...a);
    wn.push(0,...a,0,...b,0,...b,0,...a);wi.push(k,k+1,k+2,k,k+2,k+3);
    for(const side of [-1,1]){
      const j=wp.length/3;wp.push(side*.5,0,0,side*.5,...a,side*.5,...b);
      wn.push(side,0,0,side,0,0,side,0,0);
      if(side===1)wi.push(j,j+1,j+2);else wi.push(j,j+2,j+1);
    }
  }
  const wheel=geom(wp,wn,wi);
  const materials=[["Chassis",[.055,.075,.09,1]],["Cabin",[.09,.32,.48,1]],["Glass",[.12,.23,.29,1]],["Trim",[.55,.59,.62,1]],["Rubber",[.025,.03,.035,1]],["Lights",[.88,.87,.72,1]],["Rear lights",[.62,.035,.025,1]]].map(([name,baseColorFactor])=>({name,pbrMetallicRoughness:{baseColorFactor,metallicFactor:0,roughnessFactor:.72}}));
  const registry=new Map();
  function part(name,geometry,material,translation,scale){
    const key=(geometry===cube?'cube':'wheel')+material;let m=registry.get(key);
    if(m===undefined){m=meshes.length;meshes.push({primitives:[{...geometry,material}]});registry.set(key,m);}
    nodes.push({name,mesh:m,translation,scale});
  }
  const box=(name,m,pos,scale)=>part(name,cube,m,pos,scale);
  box("Chassis",0,[0,.70,-.1],[2.25,.46,5.3]);
  box("Cabin lower",1,[0,1.42,1.3],[2.20,1.05,1.95]);
  box("Cabin upper",1,[0,2.15,1.25],[2.12,.65,1.82]);
  box("Roof",1,[0,2.55,1.25],[2.25,.16,1.96]);
  box("Windscreen",2,[0,2.15,2.19],[1.90,.48,.035]);
  for(const side of [-1,1]){
    box("Side window",2,[side*1.068,2.15,1.35],[.025,.46,1.35]);
    box("Step",3,[side*1.13,.91,1.35],[.25,.15,.72]);
    box("Mirror",0,[side*1.28,2.12,1.96],[.20,.24,.18]);
    box("Front lamp",5,[side*.76,1.1,2.30],[.36,.22,.06]);
    box("Rear lamp",6,[side*.8,.78,-2.76],[.32,.18,.06]);
    for(const z of [1.52,-1.62]){
      part("Tire",wheel,4,[side*1.11,.49,z],[.36,.49,.49]);
      part("Hub",wheel,3,[side*1.305,.49,z],[.035,.24,.24]);
    }
  }
  box("Front grille",0,[0,1.48,2.295],[1.3,.48,.055]);
  for(let i=0;i<4;i++)box("Grille bar",3,[0,1.32+i*.105,2.33],[1.2,.025,.035]);
  box("Front bumper",3,[0,.80,2.40],[2.25,.2,.30]);
  box("Rear deck",0,[0,1,-1.15],[2.1,.17,2.55]);
  box("Fifth wheel plate",3,[0,1.14,-.9],[1.4,.15,1.2]);
  box("Rear bumper",3,[0,.73,-2.68],[2.24,.22,.22]);
  const binPad=(4-byteLength%4)%4; if(binPad){chunks.push(new Uint8Array(binPad));byteLength+=binPad;}
  const json={asset:{version:"2.0",generator:"Fleet original procedural asset generator",copyright:"Original generic project asset; no third-party model used"},scene:0,scenes:[{nodes:nodes.map((_,i)=>i)}],nodes,meshes,materials,accessors,bufferViews,buffers:[{byteLength}]};
  const jsonText=JSON.stringify(json);const jp=(4-jsonText.length%4)%4;const jsonLength=jsonText.length+jp;
  const out=new Uint8Array(12+8+jsonLength+8+byteLength),view=new DataView(out.buffer);
  view.setUint32(0,0x46546c67,true);view.setUint32(4,2,true);view.setUint32(8,out.length,true);view.setUint32(12,jsonLength,true);view.setUint32(16,0x4e4f534a,true);
  out.fill(32,20,20+jsonLength);for(let i=0;i<jsonText.length;i++)out[20+i]=jsonText.charCodeAt(i);
  const bi=20+jsonLength;view.setUint32(bi,byteLength,true);view.setUint32(bi+4,0x004e4942,true);let cursor=bi+8;for(const bytes of chunks){out.set(bytes,cursor);cursor+=bytes.length;}
  return out;
}
mkdirSync('public/models/fleet',{recursive:true});
writeFileSync('public/models/fleet/generic-terminal-tractor.glb',generateTractorGlb());
