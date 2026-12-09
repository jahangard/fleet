import {useEffect,useMemo,useRef,useState} from 'react';
import * as THREE from 'three';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import type {Vehicle} from '../../types/fleet';
import {historySegments,localMeters,sampleAt,summarizeHistory,type HistoryPoint} from './spatial';
import {createGenericTractor,disposeScene} from './VehicleModel';

type History={vehicleId:string;records:HistoryPoint[];start:string|null;end:string|null;retrievedAt:string|null;truncated:boolean};
type Series={id:string;label:string;color:string;history:History|null;error?:string};
const PALETTE=['#2563eb','#d97706','#059669','#9333ea','#dc2626'];
const time=(ms:number|null)=>ms===null?'—':new Date(ms).toISOString().replace('T',' ').slice(0,19);
const minutes=(seconds:number)=> (seconds/60).toFixed(1);

async function readCached(id:string,signal:AbortSignal):Promise<History>{
  const r=await fetch('/api/radpoo/history/'+encodeURIComponent(id),{cache:'no-store',signal});
  if(!r.ok)throw Error('HTTP '+r.status);
  return r.json();
}
export function HistoryComparison({vehicles,selectedId,onClose}:{vehicles:Vehicle[];selectedId?:string;onClose:()=>void}){
  const candidates=vehicles.filter(v=>v.radpoo);
  const [ids,setIds]=useState<string[]>(selectedId&&candidates.some(v=>v.id===selectedId)?[selectedId]:[]);
  const [search,setSearch]=useState(''),[series,setSeries]=useState<Series[]>([]),[busy,setBusy]=useState(false);
  const [playing,setPlaying]=useState(false),[speed,setSpeed]=useState(25),[cursor,setCursor]=useState(0),[error,setError]=useState('');
  const request=useRef<AbortController|null>(null),mount=useRef<HTMLDivElement>(null);
  const draw=useRef<(ms:number)=>void>(()=>{});
  const current=useRef(cursor);current.current=cursor;
  useEffect(()=>()=>request.current?.abort(),[]);
  const tracks=useMemo(()=>series.map(s=>({...s,segments:historySegments(s.history?.records??[]),summary:summarizeHistory(s.history?.records??[])})),[series]);
  const nonempty=tracks.filter(t=>t.summary.first!==null&&t.summary.last!==null);
  const first=nonempty.length?Math.min(...nonempty.map(t=>t.summary.first!)):0;
  const last=nonempty.length?Math.max(...nonempty.map(t=>t.summary.last!)):0;
  const commonStart=nonempty.length?Math.max(...nonempty.map(t=>t.summary.first!)):0;
  const commonEnd=nonempty.length?Math.min(...nonempty.map(t=>t.summary.last!)):0;
  async function load(){
    request.current?.abort();
    const ctl=new AbortController();request.current=ctl;
    setBusy(true);setPlaying(false);setError('');
    try{
      const result=await Promise.all(ids.map(async(id,i):Promise<Series>=>{
        const meta={id,label:candidates.find(v=>v.id===id)?.code??id,color:PALETTE[i]};
        try{return {...meta,history:await readCached(id,ctl.signal)};}
        catch(e){return {...meta,history:null,error:e instanceof Error?e.message:'خطای دریافت'};}
      }));
      if(!ctl.signal.aborted)setSeries(result);
    }finally{if(!ctl.signal.aborted)setBusy(false);}
  }
  useEffect(()=>{setCursor(first);current.current=first;setPlaying(false);},[series,first]);
  useEffect(()=>{
    if(!playing)return;
    let raf=0,previous=performance.now(),value=current.current,lastUi=0;
    const tick=(now:number)=>{value=Math.min(last,value+Math.min(now-previous,250)*speed);previous=now;draw.current(value);
      if(now-lastUi>80||value===last){setCursor(value);lastUi=now;}
      if(value===last)setPlaying(false);else raf=requestAnimationFrame(tick);
    };
    raf=requestAnimationFrame(tick);return()=>cancelAnimationFrame(raf);
  },[playing,speed,last]);
  useEffect(()=>{
    const root=mount.current;if(!root||!tracks.some(t=>t.segments.length))return;
    let renderer:THREE.WebGLRenderer;
    try{renderer=new THREE.WebGLRenderer({antialias:false});}catch{setError('WebGL در این مرورگر در دسترس نیست.');return;}
    const scene=new THREE.Scene();scene.background=new THREE.Color(0xe5e9ed);
    const points=tracks.flatMap(t=>t.segments.flat()),origin=points[0];
    const local=points.map(p=>localMeters(p,origin)),xs=local.map(p=>p.x),zs=local.map(p=>p.z);
    const span=Math.max(25,Math.max(...xs)-Math.min(...xs),Math.max(...zs)-Math.min(...zs));
    const center=new THREE.Vector3((Math.min(...xs)+Math.max(...xs))/2,0,(Math.min(...zs)+Math.max(...zs))/2);
    const camera=new THREE.PerspectiveCamera(42,1,.1,Math.max(1000,span*12));camera.position.copy(center).add(new THREE.Vector3(span*.85,span*1.6,span*.85));
    const controls=new OrbitControls(camera,renderer.domElement);controls.target.copy(center);controls.update();
    scene.add(new THREE.HemisphereLight(0xffffff,0x6b7b8c,2));
    const light=new THREE.DirectionalLight(0xffffff,2);light.position.set(4,8,5);scene.add(light);
    const grid=new THREE.GridHelper(span*2,20,0x81929e,0xc0cbd3);grid.position.copy(center);scene.add(grid);
    const models=tracks.map(t=>{
      for(const segment of t.segments){
        const pts=segment.map(p=>{const q=localMeters(p,origin);return new THREE.Vector3(q.x,.1,q.z);});
        if(pts.length>1)scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),new THREE.LineBasicMaterial({color:t.color})));
      }
      const model=createGenericTractor();const scale=Math.max(1,span/160);model.scale.setScalar(scale);
      const ring=new THREE.Mesh(new THREE.RingGeometry(2.8,3.3,24).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({color:t.color,side:THREE.DoubleSide}));ring.position.y=.05;model.add(ring);
      scene.add(model);return model;
    });
    root.appendChild(renderer.domElement);renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));
    const render=()=>renderer.render(scene,camera);
    const resize=()=>{const w=Math.max(1,root.clientWidth),h=Math.max(1,root.clientHeight);camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h);render();};
    const observer=new ResizeObserver(resize);observer.observe(root);controls.addEventListener('change',render);
    draw.current=ms=>{
      tracks.forEach((t,i)=>{
        const p=sampleAt(t.segments,ms),m=models[i];m.visible=Boolean(p);
        if(p){const q=localMeters(p,origin);m.position.set(q.x,0,q.z);
          const next=sampleAt(t.segments,ms+1000);if(next){const n=localMeters(next,origin);if(Math.hypot(n.x-q.x,n.z-q.z)>.1)m.rotation.y=Math.atan2(n.x-q.x,n.z-q.z);}
        }
      });render();
    };
    const lost=(e:Event)=>{e.preventDefault();setPlaying(false);setError('ارتباط WebGL قطع شد؛ جدول همچنان قابل استفاده است.');};
    renderer.domElement.addEventListener('webglcontextlost',lost);resize();draw.current(current.current);
    return()=>{observer.disconnect();controls.dispose();renderer.domElement.removeEventListener('webglcontextlost',lost);disposeScene(scene);grid.geometry.dispose();(grid.material as THREE.Material).dispose();renderer.dispose();renderer.domElement.remove();draw.current=()=>{};};
  },[tracks]);
  useEffect(()=>{if(!playing)draw.current(cursor);},[cursor,playing]);
  return <section className="fixed inset-0 z-[2000] bg-surface-app text-text-primary overflow-auto p-md space-y-md" dir="rtl">
    <header className="flex justify-between items-center gap-sm"><div><h1 className="font-headline text-headline-lg">مقایسه تاریخی سه‌بعدی خودروها</h1><p className="text-label-sm text-text-secondary">حداکثر ۵ خودرو؛ فقط سوابق دریافت‌شده در کش سرور. هیچ درخواست تازه‌ای به ردپو ارسال نمی‌شود.</p></div><button type="button" onClick={onClose} className="h-8 px-md bg-primary-action text-on-primary-action rounded-sm">بازگشت</button></header>
    <div className="grid grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)] gap-md">
      <aside className="bg-surface border border-border-standard rounded-sm p-sm space-y-sm">
        <label className="block text-label-sm">جست‌وجوی خودرو<input value={search} onChange={e=>setSearch(e.target.value)} className="block w-full h-8 px-sm border rounded-sm border-border-standard bg-surface" /></label>
        <div className="text-label-sm">{ids.length} از ۵ خودرو انتخاب شده</div>
        <div className="max-h-80 overflow-auto space-y-xs">{candidates.filter(v=>(v.code+' '+v.plate).toLowerCase().includes(search.toLowerCase())).map(v=><label key={v.id} className="flex items-center gap-xs p-xs border-b border-border-divider text-label-sm"><input type="checkbox" checked={ids.includes(v.id)} disabled={busy||(!ids.includes(v.id)&&ids.length>=5)} onChange={e=>setIds(old=>e.target.checked?[...old,v.id]:old.filter(id=>id!==v.id))}/><span>{v.code}</span></label>)}</div>
        <button type="button" disabled={busy||ids.length<2} onClick={load} className="w-full h-8 bg-primary-action text-on-primary-action rounded-sm disabled:opacity-50">{busy?'در حال خواندن کش…':'بارگذاری سوابق انتخاب‌شده'}</button>
        <p className="text-label-sm text-text-secondary">ابتدا از پرونده هر خودرو تاریخچه را دریافت کنید. پنجره‌های تاریخی هر خودرو ممکن است متفاوت باشند.</p>
      </aside>
      <div className="bg-surface border border-border-standard rounded-sm overflow-hidden space-y-sm">
        <div className="p-sm flex flex-wrap gap-sm">{tracks.map(t=><span key={t.id} className="text-label-sm flex items-center gap-xs"><span className="w-3 h-3 rounded-sm" style={{background:t.color}}/>{t.label}</span>)}</div>
        {nonempty.length?<div className="relative"><div ref={mount} className="h-[420px]"/>{error&&<p className="absolute inset-0 grid place-items-center bg-surface">{error}</p>}</div>:<p className="p-lg text-center text-text-secondary">سوابق معتبر کافی برای نمایش در دسترس نیست.</p>}
        {nonempty.length>0&&<div className="p-sm space-y-xs"><div className="flex items-center gap-sm flex-wrap"><button type="button" disabled={last<=first||!!error} onClick={()=>{if(cursor>=last){setCursor(first);current.current=first;}setPlaying(v=>!v);}} className="h-8 px-md bg-primary-action text-on-primary-action rounded-sm disabled:opacity-50">{playing?'مکث':'پخش'}</button><button type="button" onClick={()=>{setPlaying(false);setCursor(first);}} className="h-8 px-sm border border-border-standard rounded-sm">از ابتدا</button><select aria-label="سرعت" value={speed} onChange={e=>setSpeed(Number(e.target.value))} className="h-8 border border-border-standard rounded-sm bg-surface">{[1,5,10,25,60,120].map(n=><option key={n} value={n}>{n}x</option>)}</select><span dir="ltr" className="font-code text-label-sm">{time(cursor)} UTC</span></div><input type="range" aria-label="زمان مشترک" min={first} max={Math.max(first+1,last)} value={cursor} onChange={e=>{setPlaying(false);setCursor(Number(e.target.value));}} className="w-full"/><p className="text-label-sm text-text-secondary">{nonempty.length===tracks.length&&commonStart<=commonEnd?'بازه زمانی مشترک موجود است؛ وجود پیام در تمام لحظات تضمین نمی‌شود.':'هم‌پوشانی زمانی همه خودروها کامل نیست.'} خودرو در شکاف داده پنهان می‌شود.</p></div>}
      </div>
    </div>
    <div className="bg-surface border border-border-standard rounded-sm overflow-auto"><table className="w-full text-label-sm whitespace-nowrap"><thead className="bg-surface-secondary"><tr>{['خودرو','نمونه معتبر/کل','شروع UTC','پایان UTC','مسافت مشاهده‌شده km','پوشش min','حرکت min','توقف min','نامشخص min','شکاف min','موقعیت در زمان پخش'].map(x=><th key={x} className="p-sm text-right">{x}</th>)}</tr></thead><tbody>{tracks.map(t=>{const s=t.summary,p=sampleAt(t.segments,cursor);return <tr key={t.id} className="border-t border-border-divider"><td className="p-sm">{t.label}{t.history?.truncated?' (محدودشده)':''}{t.error?' — '+t.error:''}</td><td className="p-sm">{s.validSamples}/{s.totalSamples}</td><td dir="ltr" className="p-sm">{time(s.first)}</td><td dir="ltr" className="p-sm">{time(s.last)}</td><td className="p-sm">{s.coveredSeconds?(s.distanceMeters/1000).toFixed(2):'—'}</td>{[s.coveredSeconds,s.movingSeconds,s.stationarySeconds,s.unknownSeconds,s.gapSeconds].map((v,i)=><td key={i} className="p-sm">{v===null||!s.validSamples?'—':minutes(v)}</td>)}<td className="p-sm">{p?p.interpolated?'تخمینی':'ثبت‌شده':'ناموجود'}</td></tr>;})}</tbody></table></div>
    <p className="text-label-sm text-text-secondary">شاخص‌ها فقط از زوج نمونه‌های معتبر و پیوسته محاسبه می‌شوند؛ مقایسه مسافت یا زمان در پنجره‌های متفاوت، مقایسه بهره‌وری نیست. حرکت بین نقاط فقط نمایش بصری است.</p>
  </section>;
}
