import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createGenericTractor, disposeScene } from './VehicleModel';
import { historySegments, localMeters, sampleAt, historyDensity, type HistoryPoint } from './spatial';

export function HistoryPlayback3D({records}:{records:HistoryPoint[]}) {
  const segments=useMemo(()=>historySegments(records),[records]);
  const points=useMemo(()=>segments.flat(),[segments]);
  const first=points[0]?.ms??0,last=points[points.length-1]?.ms??0;
  const [position,setPosition]=useState(first),[playing,setPlaying]=useState(false),[rate,setRate]=useState(10),[error,setError]=useState('');
  const [heat,setHeat]=useState<'off'|'samples'|'stationarySeconds'>('off');
  const [cellSize,setCellSize]=useState(50);
  const heatAction=useRef<(mode:typeof heat,size:number)=>void>(()=>{});
  const [heatStats,setHeatStats]=useState({cells:0,max:0,total:0});
  const mount=useRef<HTMLDivElement>(null);
  const drawPoint=useRef<(ms:number)=>void>(()=>{});
  const latest=useRef(position);latest.current=position;
  useEffect(()=>{setPosition(first);setPlaying(false);},[first,last]);
  useEffect(()=>{
    if(!playing)return;
    let previous=performance.now(),raf=0;
    const tick=(now:number)=>{const next=Math.min(last,latest.current+(now-previous)*rate);previous=now;latest.current=next;setPosition(next);if(next>=last)setPlaying(false);else raf=requestAnimationFrame(tick);};
    raf=requestAnimationFrame(tick);return()=>cancelAnimationFrame(raf);
  },[playing,last,rate]);
  useEffect(()=>{
    const root=mount.current;if(!root||!points.length)return;
    let renderer:THREE.WebGLRenderer;
    try{renderer=new THREE.WebGLRenderer({antialias:false});}catch{setError('WebGL پشتیبانی نمی‌شود. جدول تاریخچه قابل استفاده است.');return;}
    const scene=new THREE.Scene();scene.background=new THREE.Color(0xe5e9ed);
    const origin=points[0],local=points.map(p=>localMeters(p,origin));
    const xs=local.map(p=>p.x),zs=local.map(p=>p.z);
    const center=new THREE.Vector3((Math.min(...xs)+Math.max(...xs))/2,0,(Math.min(...zs)+Math.max(...zs))/2);
    const span=Math.max(25,Math.max(...xs)-Math.min(...xs),Math.max(...zs)-Math.min(...zs));
    const camera=new THREE.PerspectiveCamera(42,1,.1,Math.max(1000,span*10));
    camera.position.copy(center).add(new THREE.Vector3(span*.7,span*1.25,span*.7));
    const controls=new OrbitControls(camera,renderer.domElement);controls.target.copy(center);controls.update();
    scene.add(new THREE.HemisphereLight(0xffffff,0x667788,2));
    const light=new THREE.DirectionalLight(0xffffff,2);light.position.set(3,8,6);scene.add(light);
    const grid=new THREE.GridHelper(span*2,20,0x81929e,0xc0cbd3);grid.position.copy(center);scene.add(grid);
    for(const segment of segments){
      const coords=segment.map(p=>{const v=localMeters(p,origin);return new THREE.Vector3(v.x,.1,v.z);});
      if(coords.length>1)scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(coords),new THREE.LineBasicMaterial({color:0x326a8c})));
    }
    const model=createGenericTractor();model.scale.setScalar(Math.max(1,span/220));scene.add(model);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));root.appendChild(renderer.domElement);
    const render=()=>renderer.render(scene,camera);
    const heatGroup=new THREE.Group();scene.add(heatGroup);
    heatAction.current=(mode,size)=>{
      for(const child of [...heatGroup.children]){heatGroup.remove(child);disposeScene(child);}
      if(mode==='off'){setHeatStats({cells:0,max:0,total:0});render();return;}
      const cells=historyDensity(records,origin,size,mode);
      const max=cells.reduce((n,c)=>Math.max(n,c.value),0);
      const total=cells.reduce((n,c)=>n+c.value,0);
      if(cells.length){
        const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(size*.86,1,size*.86),new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.64,depthWrite:false}),cells.length);
        const obj=new THREE.Object3D(),color=new THREE.Color();
        cells.forEach((c,i)=>{const h=Math.max(1,c.value/max*Math.min(span*.16,size*3));obj.position.set(c.x,h/2,c.z);obj.scale.set(1,h,1);obj.updateMatrix();mesh.setMatrixAt(i,obj.matrix);mesh.setColorAt(i,color.setHSL(.58*(1-c.value/max),.75,.46));});
        heatGroup.add(mesh);
      }
      setHeatStats({cells:cells.length,max,total});render();
    };
    const resize=()=>{const w=Math.max(1,root.clientWidth),h=Math.max(1,root.clientHeight);camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h);render();};
    const observer=new ResizeObserver(resize);observer.observe(root);controls.addEventListener('change',render);
    drawPoint.current=ms=>{
      const p=sampleAt(segments,ms);model.visible=Boolean(p);
      if(p){const v=localMeters(p,origin);model.position.set(v.x,0,v.z);
        const ahead=sampleAt(segments,ms+1000);if(ahead){const a=localMeters(ahead,origin);if(Math.hypot(a.x-v.x,a.z-v.z)>.1)model.rotation.y=Math.atan2(a.x-v.x,a.z-v.z);}}
      render();
    };
    const lost=(e:Event)=>{e.preventDefault();setPlaying(false);setError('ارتباط WebGL قطع شد.');};renderer.domElement.addEventListener('webglcontextlost',lost);
    resize();drawPoint.current(latest.current);
    return()=>{observer.disconnect();controls.dispose();renderer.domElement.removeEventListener('webglcontextlost',lost);disposeScene(scene);grid.geometry.dispose();(grid.material as THREE.Material).dispose();renderer.dispose();renderer.domElement.remove();drawPoint.current=()=>{};heatAction.current=()=>{};};
  },[points,segments]);
  useEffect(()=>{drawPoint.current(position);},[position]);
  useEffect(()=>{heatAction.current(heat,cellSize);},[heat,cellSize,records]);
  if(!points.length)return <p className="text-label-sm text-text-secondary">برای بازپخش سه‌بعدی، پیام تاریخی دارای مختصات معتبر لازم است.</p>;
  const sample=sampleAt(segments,position);
  return <div className="border border-border-standard rounded-sm overflow-hidden space-y-sm">
    <div className="p-sm bg-surface-secondary font-label text-label-md">بازپخش سه‌بعدی — داده تاریخی، غیرزنده</div>
    <p className="px-sm text-label-sm text-text-secondary">نمای شماتیک مسیر؛ شکاف‌های زمانی و نقاط نامعتبر به هم متصل نمی‌شوند. حرکت بین نمونه‌ها تخمینی و صرفاً بصری است.</p>
    <div className="px-sm flex flex-wrap items-center gap-sm text-label-sm">
      <label>نقشه حرارتی <select value={heat} onChange={e=>setHeat(e.target.value as typeof heat)} className="h-8 border border-border-standard rounded-sm bg-surface"><option value="off">خاموش</option><option value="samples">تراکم پیام GPS</option><option value="stationarySeconds">مدت توقف مشاهده‌شده</option></select></label>
      {heat!=='off'&&<><label>ابعاد سلول <select value={cellSize} onChange={e=>setCellSize(Number(e.target.value))} className="h-8 border border-border-standard rounded-sm bg-surface">{[25,50,100,200].map(v=><option key={v} value={v}>{v} m</option>)}</select></label><span>سلول: {heatStats.cells} · بیشینه: {Math.round(heatStats.max)} · مجموع: {Math.round(heatStats.total)} {heat==='samples'?'پیام':'ثانیه'}</span><span className="text-text-secondary">آبی کم، قرمز زیاد؛ ارتفاع نسبی است. تراکم پیام معادل ترافیک نیست.</span></>}
    </div>
    <div className="relative"><div ref={mount} className="h-[360px]"/>{error&&<p role="alert" className="absolute inset-0 grid place-items-center bg-surface">{error}</p>}</div>
    <div className="px-sm flex flex-wrap items-center gap-sm">
      <button type="button" disabled={!!error||last<=first} onClick={()=>{if(position>=last){latest.current=first;setPosition(first);}setPlaying(v=>!v);}} className="h-8 px-md bg-primary-action text-on-primary-action rounded-sm disabled:opacity-50">{playing?'توقف موقت':'پخش'}</button>
      <button type="button" onClick={()=>{setPlaying(false);latest.current=first;setPosition(first);}} className="h-8 px-sm border border-border-standard rounded-sm">از ابتدا</button>
      <select aria-label="سرعت پخش" value={rate} onChange={e=>setRate(Number(e.target.value))} className="h-8 border border-border-standard rounded-sm bg-surface">{[.5,1,2,5,10,25,60].map(r=><option key={r} value={r}>{r}x</option>)}</select>
      <span dir="ltr" className="font-code text-label-sm">{new Date(position).toISOString()}</span>
    </div>
    <div className="px-sm"><input type="range" aria-label="زمان بازپخش" min={first} max={Math.max(first+1,last)} step={1} value={position} onChange={e=>{setPlaying(false);setPosition(Number(e.target.value));}} className="w-full"/></div>
    <p className="px-sm pb-sm text-label-sm">{sample?sample.interpolated?'موقعیت میانی تخمینی؛ سرعت گزارش‌شده در این لحظه موجود نیست.':`نقطه ثبت‌شده · سرعت: ${sample.speedKmh??'—'} km/h`:'شکاف اطلاعاتی؛ موقعیت نمایش داده نمی‌شود.'}</p>
  </div>;
}
