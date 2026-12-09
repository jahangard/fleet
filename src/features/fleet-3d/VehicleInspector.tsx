import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Vehicle } from '../../types/fleet';
import { createGenericTractor, disposeScene } from './VehicleModel';
import { resolveFleetModel } from './modelRegistry';

type View='iso'|'front'|'rear'|'left'|'right'|'top';
const viewPositions: Record<View,[number,number,number]>={iso:[8,6,9],front:[0,2,10],rear:[0,2,-10],left:[-10,2,0],right:[10,2,0],top:[0,12,.01]};
export function VehicleInspector({vehicle}:{vehicle:Vehicle}) {
  const mount=useRef<HTMLDivElement>(null);
  const cameraAction=useRef<(view:View)=>void>(()=>{});
  const [error,setError]=useState('');
  const [active,setActive]=useState('overview');
  const [assetStatus,setAssetStatus]=useState('در حال بارگذاری مدل GLB');
  const definition=resolveFleetModel(vehicle.model);
  useEffect(()=>{
    const root=mount.current;if(!root)return;
    setAssetStatus('در حال بارگذاری مدل GLB');
    let renderer:THREE.WebGLRenderer;
    try{renderer=new THREE.WebGLRenderer({antialias:true});}
    catch{setError('نمای سه‌بعدی در این مرورگر قابل استفاده نیست.');return;}
    const scene=new THREE.Scene();scene.background=new THREE.Color(0xe5e9ed);
    const camera=new THREE.PerspectiveCamera(38,1,.1,100);
    const controls=new OrbitControls(camera,renderer.domElement);controls.target.set(0,1,0);
    let model:THREE.Object3D=createGenericTractor();let disposed=false;scene.add(model,new THREE.HemisphereLight(0xffffff,0x8291a3,2));
    const key=new THREE.DirectionalLight(0xffffff,2);key.position.set(4,8,6);scene.add(key);
    const grid=new THREE.GridHelper(20,20,0xa5b4bf,0xc5ced5);scene.add(grid);
    const resize=()=>{const w=Math.max(1,root.clientWidth),h=Math.max(1,root.clientHeight);camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h);};
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));root.appendChild(renderer.domElement);
    const render=()=>renderer.render(scene,camera);
    new GLTFLoader().load(import.meta.env.BASE_URL+definition.assetPath,gltf=>{
      if(disposed){disposeScene(gltf.scene);return;}
      scene.remove(model);disposeScene(model);model=gltf.scene;scene.add(model);
      setAssetStatus('GLB داخلی — '+definition.label);render();
    },undefined,()=>{if(!disposed)setAssetStatus('مدل جایگزین هندسی (GLB بارگذاری نشد)');});
    cameraAction.current=view=>{camera.position.set(...viewPositions[view]);controls.target.set(0,1,0);controls.update();render();};
    controls.addEventListener('change',render);
    const observer=new ResizeObserver(()=>{resize();render();});observer.observe(root);resize();cameraAction.current('iso');
    const lost=(e:Event)=>{e.preventDefault();setError('ارتباط WebGL قطع شد. اطلاعات فنی همچنان در دسترس است.');};renderer.domElement.addEventListener('webglcontextlost',lost);
    return()=>{disposed=true;observer.disconnect();controls.dispose();renderer.domElement.removeEventListener('webglcontextlost',lost);disposeScene(scene);grid.geometry.dispose();(grid.material as THREE.Material).dispose();renderer.dispose();renderer.domElement.remove();cameraAction.current=()=>{};};
  },[definition]);
  const rp=vehicle.radpoo;
  const verified=(item:{verified:boolean;value:number|null;unit:string|null}|undefined)=>item?.verified&&item.value!==null?String(item.value)+' '+(item.unit??''):'تأیید نشده / ناموجود';
  const panels:Record<string,Array<[string,string|number]>>={
    overview:[['خودرو',vehicle.code],['مدل گزارش‌شده',vehicle.model],['پلاک',vehicle.plate],['سرعت گزارش‌شده',rp?.speedKmh===null||rp?.speedKmh===undefined?'ناموجود':rp.speedKmh+' km/h'],['زمان آخرین پیام',rp?.dtTracker??'ناموجود']],
    engine:[['ساعت کارکرد تأییدشده',rp?.engineHoursNormalized??'ناموجود'],['مسافت تأییدشده (km)',rp?.odometerKmNormalized??rp?.io16KmNormalized??'ناموجود'],['وضعیت سوئیچ',verified(rp?.electrical.ignition)]],
    tracker:[['ولتاژ تغذیه خارجی',verified(rp?.electrical.externalVoltage)],['ولتاژ باتری ردیاب',verified(rp?.electrical.internalBatteryVoltage)],['شارژ ردیاب',verified(rp?.electrical.trackerBatteryPct)],['قدرت سیگنال',verified(rp?.electrical.gsmSignal)],['GPS',rp?.locValid?'موقعیت معتبر گزارش‌شده':'نامعتبر / ناموجود']],
    maintenance:[['وضعیت فنی ثبت‌شده',vehicle.technicalReadiness],...vehicle.upcomingPm.map(p=>[p.title,p.dueInfo] as [string,string])],
  };
  const tabs=[['overview','نمای کلی'],['engine','کارکرد'],['tracker','سلامت ردیاب'],['maintenance','نگهداری']];
  return <section className="p-md space-y-md">
    <p className="text-label-sm text-text-secondary">مدل شماتیک عمومی کشنده؛ نوع واقعی بدنه، محل نصب حسگر و سلامت اجزای مکانیکی را تأیید نمی‌کند. <span>{assetStatus}</span></p>
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)] gap-md">
      <div className="border border-border-standard rounded-sm overflow-hidden">
        <div className="flex flex-wrap gap-xs p-sm bg-surface-secondary">{([['iso','ایزومتریک'],['front','جلو'],['rear','عقب'],['left','چپ'],['right','راست'],['top','بالا']] as Array<[View,string]>).map(([v,label])=><button key={v} type="button" onClick={()=>cameraAction.current(v)} className="h-8 px-sm border border-border-standard rounded-sm bg-surface text-label-sm">{label}</button>)}</div>
        <div className="relative"><div ref={mount} className="h-[400px]"/>{error&&<p role="alert" className="absolute inset-0 grid place-items-center bg-surface">{error}</p>}</div>
      </div>
      <div className="border border-border-standard rounded-sm p-sm space-y-sm">
        <div className="flex flex-wrap gap-xs">{tabs.map(([id,label])=><button key={id} type="button" onClick={()=>setActive(id)} className={'px-sm py-xs rounded-sm border border-border-standard text-label-sm '+(active===id?'bg-primary-action text-on-primary-action':'bg-surface-secondary')}>{label}</button>)}</div>
        <div className="divide-y divide-border-divider">{panels[active].map(([label,value])=><div key={label} className="py-sm flex justify-between gap-sm text-label-sm"><span className="text-text-secondary">{label}</span><span className="font-medium break-all">{value}</span></div>)}</div>
        <p className="text-label-sm text-text-muted">اطلاعات از پرونده موجود خودرو خوانده می‌شود؛ مقدار ناموجود با داده ساختگی جایگزین نمی‌شود.</p>
      </div>
    </div>
  </section>;
}
