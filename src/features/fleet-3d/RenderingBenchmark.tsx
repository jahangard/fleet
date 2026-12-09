import {useEffect,useRef,useState} from 'react';
import * as THREE from 'three';
import {disposeScene,vehicleParts} from './VehicleModel';

type Result={count:number;mode:string;fps:number;p95:number;calls:number;triangles:number;frames:number;resolution:string};
const COUNTS=[50,100,227,300,500,1000];
// Isolated renderer workload. No vehicle records, GPS coordinates, API calls or operational data.
export function RenderingBenchmark({onClose}:{onClose:()=>void}){
  const mount=useRef<HTMLDivElement>(null);
  const [count,setCount]=useState(300),[mode,setMode]=useState<'static'|'animated'>('animated');
  const [run,setRun]=useState(0),[running,setRunning]=useState(false),[progress,setProgress]=useState(0),[error,setError]=useState(''),[results,setResults]=useState<Result[]>([]);
  useEffect(()=>{
    if(run===0)return;
    const root=mount.current;if(!root)return;
    setRunning(true);setProgress(0);setError('');
    let renderer:THREE.WebGLRenderer;
    try{renderer=new THREE.WebGLRenderer({antialias:false,powerPreference:'high-performance'});}catch{setError('WebGL پشتیبانی نمی‌شود.');setRunning(false);return;}
    const scene=new THREE.Scene();scene.background=new THREE.Color(0xe5e9ed);
    const cols=Math.ceil(Math.sqrt(count)),extent=cols*10;
    const camera=new THREE.OrthographicCamera(-extent,extent,extent,-extent,.1,extent*10);
    camera.position.set(extent*.65,extent*1.4,extent*.65);camera.lookAt(0,0,0);
    scene.add(new THREE.HemisphereLight(0xffffff,0x667788,2));
    const light=new THREE.DirectionalLight(0xffffff,1.2);light.position.set(5,10,5);scene.add(light);
    const parts=vehicleParts(), meshes=parts.map(p=>{const m=new THREE.InstancedMesh(p.geometry,new THREE.MeshLambertMaterial({color:p.color}),count);m.frustumCulled=false;scene.add(m);return m;});
    const obj=new THREE.Object3D();
    const transform=(t:number)=>{
      for(let i=0;i<count;i++){
        const x=(i%cols-(cols-1)/2)*10,z=(Math.floor(i/cols)-(cols-1)/2)*10;
        const offset=mode==='animated'?Math.sin(t/1000+i*.37)*1.2:0;
        for(let j=0;j<parts.length;j++){
          const p=parts[j];obj.position.set(x+p.position[0]+offset,p.position[1],z+p.position[2]);obj.updateMatrix();meshes[j].setMatrixAt(i,obj.matrix);
        }
      }
      for(const m of meshes)m.instanceMatrix.needsUpdate=true;
    };
    renderer.setPixelRatio(1);root.appendChild(renderer.domElement);
    const size=()=>{const w=Math.max(1,root.clientWidth),h=Math.max(1,root.clientHeight);camera.left=-extent*w/h;camera.right=extent*w/h;camera.updateProjectionMatrix();renderer.setSize(w,h);};
    size();const obs=new ResizeObserver(size);obs.observe(root);
    transform(0);
    let raf=0,start=0,previous=0,lastUi=0,disposed=false,elapsed=0;
    const durations:number[]=[];
    const lost=(e:Event)=>{e.preventDefault();cancelAnimationFrame(raf);setError('WebGL context lost؛ آزمون نامعتبر است.');setRunning(false);};
    renderer.domElement.addEventListener('webglcontextlost',lost);
    const visibility=()=>{if(document.hidden){cancelAnimationFrame(raf);setError('تب از حالت فعال خارج شد؛ آزمون نامعتبر است.');setRunning(false);}};
    document.addEventListener('visibilitychange',visibility);
    const tick=(now:number)=>{
      if(disposed)return;
      if(!start){start=now;previous=now;}
      if(mode==='animated')transform(now-start);
      renderer.render(scene,camera);
      const delta=now-previous;previous=now;
      if(now-start>1000&&delta>0){durations.push(delta);elapsed+=delta;}
      if(now-lastUi>250){setProgress(Math.min(100,Math.round((now-start)/11000*100)));lastUi=now;}
      if(now-start>=11000){
        const sorted=[...durations].sort((a,b)=>a-b);
        if(!sorted.length||elapsed<=0){setError('نمونه زمانی کافی نیست.');setRunning(false);return;}
        const resolution=renderer.getDrawingBufferSize(new THREE.Vector2());
        setResults(old=>[{count,mode,fps:durations.length*1000/elapsed,p95:sorted[Math.min(sorted.length-1,Math.ceil(sorted.length*.95)-1)],calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,frames:durations.length,resolution:resolution.x+'×'+resolution.y},...old].slice(0,12));
        setProgress(100);setRunning(false);return;
      }
      raf=requestAnimationFrame(tick);
    };
    raf=requestAnimationFrame(tick);
    return()=>{disposed=true;cancelAnimationFrame(raf);obs.disconnect();document.removeEventListener('visibilitychange',visibility);renderer.domElement.removeEventListener('webglcontextlost',lost);disposeScene(scene);renderer.dispose();renderer.domElement.remove();};
  },[run,count,mode]);
  return <section dir="rtl" className="fixed inset-0 z-[2100] bg-surface-app overflow-auto p-md space-y-md text-text-primary">
    <header className="flex justify-between gap-sm"><div><h1 className="font-headline text-headline-lg">آزمایشگاه رندر سه‌بعدی (DEV)</h1><p className="text-label-sm text-text-secondary">آزمون محلی با اشکال آزمایشی؛ نه داده خودرو، نه مختصات GPS و نه درخواست ردپو. این بخش فقط در محیط توسعه نمایش داده می‌شود.</p></div><button type="button" onClick={onClose} className="h-8 px-md bg-primary-action text-on-primary-action rounded-sm">بازگشت</button></header>
    <div className="flex flex-wrap items-center gap-sm bg-surface p-sm border border-border-standard rounded-sm"><label>تعداد نمونه <select value={count} disabled={running} onChange={e=>{setRun(0);setCount(Number(e.target.value));}} className="h-8 border border-border-standard rounded-sm bg-surface">{COUNTS.map(n=><option key={n}>{n}</option>)}</select></label><label>بار رندر <select value={mode} disabled={running} onChange={e=>{setRun(0);setMode(e.target.value as typeof mode);}} className="h-8 border border-border-standard rounded-sm bg-surface"><option value="static">ثابت</option><option value="animated">ماتریس متحرک در هر فریم</option></select></label><button type="button" disabled={running} onClick={()=>setRun(n=>n+1)} className="h-8 px-md bg-primary-action text-on-primary-action rounded-sm disabled:opacity-50">اجرای آزمون</button>{running&&<button type="button" onClick={()=>{setRun(0);setRunning(false);setError('آزمون لغو شد.');}} className="h-8 px-sm border border-border-standard rounded-sm">لغو</button>}<span>{running?progress+'%':''}</span></div>
    {error&&<p role="alert" className="text-label-sm text-critical">{error}</p>}
    <div ref={mount} className="h-[430px] border border-border-standard rounded-sm bg-surface-secondary"/>
    <div className="bg-surface border border-border-standard rounded-sm overflow-auto"><table className="w-full text-label-sm whitespace-nowrap"><thead className="bg-surface-secondary"><tr>{['تعداد','حالت','FPS میانگین','P95 frame (ms)','Draw calls','Triangles','نمونه فریم','رزولوشن'].map(h=><th key={h} className="p-sm text-right">{h}</th>)}</tr></thead><tbody>{results.map((r,i)=><tr key={i} className="border-t border-border-divider">{[r.count,r.mode,r.fps.toFixed(1),r.p95.toFixed(1),r.calls,r.triangles,r.frames,r.resolution].map((v,j)=><td key={j} className="p-sm font-code">{v}</td>)}</tr>)}</tbody></table></div>
    <p className="text-label-sm text-text-secondary">۱ ثانیه گرم‌سازی و ۱۰ ثانیه نمونه‌برداری. نتایج مربوط به همین سخت‌افزار، اندازه canvas و بار آزمایشی هستند؛ آزمون کامل نقشه، شبکه، مرورگر و ۳۰۰ خودروی واقعی محسوب نمی‌شوند.</p>
  </section>;
}
