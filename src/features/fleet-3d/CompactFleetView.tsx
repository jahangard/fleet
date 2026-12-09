import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Vehicle, LiveTrackingScope } from '../../types/fleet';
import type { ShahidRajaeeMapHandle } from '../../components/ShahidRajaee2DMap';
import { localMeters, validPoint, aggregateCells, zoneCounts, timestampMs } from './spatial';
import { TERMINAL_ZONES } from '../../data/fleetData';
import { disposeScene, vehicleParts } from './VehicleModel';

type Props={vehicles:Vehicle[];selectedVehicle?:Vehicle;trackingScope:LiveTrackingScope;onSelectVehicle:(id:string)=>void;onFallback:()=>void};
const colors: Record<string,number>={moving:0x1e8e3e,stopped:0xd97706,idling:0x7955a8,offline:0x64748b,unknown:0x9ca3af};
type Quality='performance'|'balanced'|'high';
const LIMIT=3000;
export const CompactFleetView=forwardRef<ShahidRajaeeMapHandle,Props>(function CompactFleetView(props,ref){
  const mount=useRef<HTMLDivElement>(null);
  const latest=useRef(props);latest.current=props;
  const qualityRef=useRef<Quality>('balanced');
  const [quality,setQuality]=useState<Quality>('balanced');
  const [error,setError]=useState('');
  const [analysis,setAnalysis]=useState<'off'|'density'|'zones'>('off');
  const analysisRef=useRef(analysis);analysisRef.current=analysis;
  const [analysisSummary,setAnalysisSummary]=useState({count:0,max:0,excluded:0});
  const [stats,setStats]=useState({fps:0,count:0,calls:0,detail:false});
  const actions=useRef<ShahidRajaeeMapHandle|null>(null);
  useImperativeHandle(ref,()=>({zoomIn:()=>actions.current?.zoomIn(),zoomOut:()=>actions.current?.zoomOut(),fitAll:()=>actions.current?.fitAll()}),[]);
  useEffect(()=>{qualityRef.current=quality;},[quality]);
  useEffect(()=>{
    const root=mount.current;if(!root)return;
    let renderer:THREE.WebGLRenderer;
    try{renderer=new THREE.WebGLRenderer({antialias:false,powerPreference:'high-performance'});}
    catch{setError('WebGL در این دستگاه قابل استفاده نیست.');return;}
    const scene=new THREE.Scene();scene.background=new THREE.Color(0xe5e9ed);
    const camera=new THREE.OrthographicCamera(-500,500,500,-500,.1,10000000);
    camera.position.set(350,500,350);
    const controls=new OrbitControls(camera,renderer.domElement);
    controls.enableDamping=true;controls.maxPolarAngle=Math.PI*.47;
    scene.add(new THREE.HemisphereLight(0xffffff,0x667788,2),new THREE.DirectionalLight(0xffffff,1.4));
    const grid=new THREE.GridHelper(2000,40,0x8294a0,0xc3cdd3);scene.add(grid);
    const analytics=new THREE.Group();scene.add(analytics);
    let lastAnalysis='';
    const parts=vehicleParts();
    const meshes=parts.map(p=>{
      const mesh=new THREE.InstancedMesh(p.geometry,new THREE.MeshLambertMaterial({color:p.body?0xffffff:p.color}),LIMIT);
      mesh.count=0;mesh.frustumCulled=false;scene.add(mesh);return mesh;
    });
    const overview=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshBasicMaterial({color:0xffffff}),LIMIT);
    overview.count=0;overview.frustumCulled=false;scene.add(overview);
    const rings=new THREE.InstancedMesh(new THREE.RingGeometry(.78,1,20).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({color:0xffffff,side:THREE.DoubleSide}),LIMIT);
    rings.count=0;rings.frustumCulled=false;scene.add(rings);
    const dummy=new THREE.Object3D(), color=new THREE.Color(), offset=new THREE.Vector3();
    let ids:string[]=[];let origin:{latitude:number;longitude:number}|null=null;
    let positions:Array<{x:number;z:number;v:Vehicle}>=[];
    type Motion={x:number;z:number;fromX:number;fromZ:number;targetX:number;targetZ:number;started:number;duration:number;timestamp:string|null};
    const motion=new Map<string,Motion>();
    let renderDirty=true,lastScale=0,lastDetailed=false,lastSelected='',lastQuality:Quality|null=null;
    const sampleMotion=(m:Motion,now:number)=>{
      const t=m.duration?Math.min(1,Math.max(0,(now-m.started)/m.duration)):1;
      m.x=m.fromX+(m.targetX-m.fromX)*t;m.z=m.fromZ+(m.targetZ-m.fromZ)*t;
      return t<1;
    };let span=1000;let hasFit=false;
    let prevVehicles:Vehicle[]|null=null;
    let ratio=0;let raf=0;let disposed=false;let previousFrame=0,frames=0,lastStats=performance.now();
    const resize=()=>{
      const w=Math.max(1,root.clientWidth),h=Math.max(1,root.clientHeight),aspect=w/h;
      camera.left=-span*aspect/2;camera.right=span*aspect/2;camera.top=span/2;camera.bottom=-span/2;
      camera.updateProjectionMatrix();renderer.setSize(w,h);
    };
    const rebuild=()=>{
      const valid=latest.current.vehicles.filter(v=>validPoint(v.lat,v.lng)&&(!v.radpoo||v.radpoo.locValid));
      const list=valid.slice(0,LIMIT);
      if(!origin&&list.length)origin={latitude:list[0].lat!,longitude:list[0].lng!};
      positions=origin?list.map(v=>({...localMeters({latitude:v.lat!,longitude:v.lng!},origin!),v})):[];
      ids=positions.map(p=>p.v.id);
      const now=performance.now(), active=new Set(ids);
      for(const id of motion.keys())if(!active.has(id))motion.delete(id);
      for(const p of positions){
        const stamp=p.v.radpoo?.dtTracker??null,old=motion.get(p.v.id);
        if(!old){motion.set(p.v.id,{x:p.x,z:p.z,fromX:p.x,fromZ:p.z,targetX:p.x,targetZ:p.z,started:now,duration:0,timestamp:stamp});continue;}
        if(old.targetX===p.x&&old.targetZ===p.z){old.timestamp=stamp;continue;}
        sampleMotion(old,now);
        const before=timestampMs(old.timestamp),after=timestampMs(stamp);
        const interpolate=Boolean(p.v.radpoo?.canInterpolate&&!p.v.radpoo.communicationInterrupted&&!p.v.radpoo.isHistoricalSnapshot&&before!==null&&after!==null&&after>before&&after-before<=300000);
        motion.set(p.v.id,{x:interpolate?old.x:p.x,z:interpolate?old.z:p.z,fromX:interpolate?old.x:p.x,fromZ:interpolate?old.z:p.z,targetX:p.x,targetZ:p.z,started:now,duration:interpolate?500:0,timestamp:stamp});
      }
      renderDirty=true;
    };
    const rebuildAnalysis=()=>{
      for(const child of [...analytics.children]){analytics.remove(child);disposeScene(child);}
      const mode=analysisRef.current;
      if(mode==='off'||!origin){setAnalysisSummary({count:0,max:0,excluded:0});return;}
      const usable=positions.filter(p=>p.v.radpoo?.locValid && !p.v.radpoo.communicationInterrupted && p.v.radpoo.freshnessSeconds!==null && p.v.radpoo.freshnessSeconds<=300);
      const excluded=positions.length-usable.length;
      const cells=mode==='density'?aggregateCells(usable.map(p=>({x:p.x,z:p.z,weight:1})),100).map(c=>({...c,w:90,d:90})):
        zoneCounts(usable.map(p=>({latitude:p.v.lat!,longitude:p.v.lng!})),TERMINAL_ZONES).map(c=>{
          const z=TERMINAL_ZONES.find(z=>z.id===c.id)!;const [a,b]=z.geoBounds;
          const p=localMeters({latitude:a[0],longitude:a[1]},origin!),q=localMeters({latitude:b[0],longitude:b[1]},origin!);
          return {x:(p.x+q.x)/2,z:(p.z+q.z)/2,w:Math.abs(p.x-q.x)*.94,d:Math.abs(p.z-q.z)*.94,value:c.count};
        }).filter(c=>c.value>0);
      const max=cells.reduce((m,c)=>Math.max(m,c.value),0);
      const color=new THREE.Color();
      for(const c of cells){const h=Math.max(2,Math.min(120,c.value*8));const mesh=new THREE.Mesh(new THREE.BoxGeometry(c.w,h,c.d),new THREE.MeshBasicMaterial({color:color.setHSL(.58*(1-c.value/max),.7,.45),transparent:true,opacity:.35,depthWrite:false}));mesh.position.set(c.x,h/2,c.z);analytics.add(mesh);}
      setAnalysisSummary({count:cells.length,max,excluded});
    };
    const fit=()=>{
      if(!positions.length)return;
      const xs=positions.map(p=>p.x),zs=positions.map(p=>p.z);
      const center=new THREE.Vector3((Math.min(...xs)+Math.max(...xs))/2,0,(Math.min(...zs)+Math.max(...zs))/2);
      span=Math.max(60,(Math.max(...zs)-Math.min(...zs))*1.6,(Math.max(...xs)-Math.min(...xs))*1.6/Math.max(.1,root.clientWidth/root.clientHeight));
      camera.zoom=1;camera.position.copy(center).add(new THREE.Vector3(span*.6,span,span*.6));
      controls.target.copy(center);grid.position.copy(center);grid.scale.setScalar(Math.max(1,span/1000));
      resize();controls.update();hasFit=true;
    };
    actions.current={zoomIn:()=>{camera.zoom=Math.min(100,camera.zoom*1.3);camera.updateProjectionMatrix();},zoomOut:()=>{camera.zoom=Math.max(.05,camera.zoom/1.3);camera.updateProjectionMatrix();},fitAll:fit};
    const observer=new ResizeObserver(resize);observer.observe(root);root.appendChild(renderer.domElement);resize();
    const ray=new THREE.Raycaster();let down=[0,0];
    const pointerDown=(e:PointerEvent)=>{down=[e.clientX,e.clientY];};
    const pointerUp=(e:PointerEvent)=>{
      if(Math.hypot(e.clientX-down[0],e.clientY-down[1])>5)return;
      const rect=renderer.domElement.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2((e.clientX-rect.left)/rect.width*2-1,1-(e.clientY-rect.top)/rect.height*2),camera);
      const hit=ray.intersectObjects([overview,...meshes].filter(m=>m.visible),false)[0];
      if(hit?.instanceId!==undefined&&ids[hit.instanceId])latest.current.onSelectVehicle(ids[hit.instanceId]);
    };
    const lost=(e:Event)=>{e.preventDefault();setError('ارتباط WebGL قطع شد؛ به نمای دوبعدی برگردید.');};
    renderer.domElement.addEventListener('pointerdown',pointerDown);renderer.domElement.addEventListener('pointerup',pointerUp);renderer.domElement.addEventListener('webglcontextlost',lost);
    const render=(now:number)=>{
      if(disposed)return;raf=requestAnimationFrame(render);
      const q=qualityRef.current;if(now-previousFrame<(q==='performance'?32:15))return;previousFrame=now;
      if(latest.current.vehicles!==prevVehicles){prevVehicles=latest.current.vehicles;rebuild();if(!hasFit&&positions.length)fit();lastAnalysis='';}
      if(lastAnalysis!==analysisRef.current){lastAnalysis=analysisRef.current;rebuildAnalysis();}
      const desired=q==='performance'?1:Math.min(window.devicePixelRatio||1,q==='high'?2:1.5);
      if(ratio!==desired){ratio=desired;renderer.setPixelRatio(ratio);resize();}
      let animating=false;
      for(const m of motion.values()){if(m.duration){animating=true;if(!sampleMotion(m,now))m.duration=0;}}
      const selected=positions.find(p=>p.v.id===latest.current.selectedVehicle?.id);
      if(latest.current.trackingScope==='follow'&&selected&&!selected.v.radpoo?.communicationInterrupted){
        const m=motion.get(selected.v.id);
        const delta=new THREE.Vector3(m?.x??selected.x,0,m?.z??selected.z).sub(controls.target);
        controls.target.add(delta);camera.position.add(delta);
      }
      controls.update();
      const metersPerPixel=span/camera.zoom/Math.max(1,root.clientHeight);
      const detailed=q!=='performance'&&metersPerPixel<1.3;
      const size=Math.max(4,metersPerPixel*8);
      const selection=latest.current.selectedVehicle?.id??'';
      const updateInstances=renderDirty||animating||Math.abs(metersPerPixel-lastScale)>Math.max(.0001,lastScale*.015)||lastDetailed!==detailed||lastSelected!==selection||lastQuality!==q;
      if(updateInstances){
      renderDirty=false;lastScale=metersPerPixel;lastDetailed=detailed;lastSelected=selection;lastQuality=q;
      overview.visible=!detailed;overview.count=detailed?0:positions.length;
      rings.count=positions.length;
      meshes.forEach(m=>{m.visible=detailed;m.count=detailed?positions.length:0;});
      positions.forEach((p,i)=>{
        const m=motion.get(p.v.id),px=m?.x??p.x,pz=m?.z??p.z;
        const v=p.v,yaw=THREE.MathUtils.degToRad(180-v.headingDeg),scale=Math.max(1,metersPerPixel*2);
        color.setHex(v.hasCriticalAlert?0xdc2626:colors[v.status]??colors.unknown);
        dummy.rotation.set(0,yaw,0);
        dummy.position.set(px,size*.15,pz);dummy.scale.set(size*.65,size*.3,size);dummy.updateMatrix();
        overview.setMatrixAt(i,dummy.matrix);overview.setColorAt(i,color);
        dummy.position.set(px,.03,pz);dummy.rotation.set(0,0,0);dummy.scale.setScalar(Math.max(size*.9,4));dummy.updateMatrix();
        rings.setMatrixAt(i,dummy.matrix);rings.setColorAt(i,v.id===latest.current.selectedVehicle?.id?new THREE.Color(0x2563eb):color);
        if(detailed)parts.forEach((part,j)=>{
          offset.set(part.position[0],part.position[1],part.position[2]).multiplyScalar(scale).applyAxisAngle(new THREE.Vector3(0,1,0),yaw);
          dummy.position.set(px+offset.x,offset.y,pz+offset.z);dummy.rotation.set(0,yaw,0);dummy.scale.setScalar(scale);dummy.updateMatrix();
          meshes[j].setMatrixAt(i,dummy.matrix);if(part.body)meshes[j].setColorAt(i,color);
        });
      });
      [overview,rings,...meshes].forEach(m=>{if(m.visible){m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true;if(m.count>0)m.computeBoundingSphere();}});
      }
      renderer.render(scene,camera);frames++;
      if(now-lastStats>=1000){setStats({fps:Math.round(frames*1000/(now-lastStats)),count:positions.length,calls:renderer.info.render.calls,detail:detailed});frames=0;lastStats=now;}
    };raf=requestAnimationFrame(render);
    return()=>{disposed=true;cancelAnimationFrame(raf);observer.disconnect();controls.dispose();renderer.domElement.removeEventListener('pointerdown',pointerDown);renderer.domElement.removeEventListener('pointerup',pointerUp);renderer.domElement.removeEventListener('webglcontextlost',lost);disposeScene(scene);grid.geometry.dispose();(grid.material as THREE.Material).dispose();renderer.dispose();renderer.domElement.remove();actions.current=null;};
  },[]);
  return <div className="relative w-full h-full min-h-[420px] bg-surface-secondary">
    <div ref={mount} className="absolute inset-0"/>
    <div className="absolute bottom-sm left-sm z-20 bg-surface border border-border-standard rounded-sm p-sm space-y-xs text-label-sm">
      <div className="font-medium">نمای سبک ۲٫۵ بعدی — شماتیک مختصات واقعی</div>
      <div dir="ltr" className="font-code">{stats.count} vehicles · {stats.fps} FPS · {stats.calls} draws · {stats.detail?'3D':'LOD icons'}</div>
      <label className="flex gap-xs items-center">کیفیت <select value={quality} onChange={e=>setQuality(e.target.value as Quality)} className="border border-border-standard rounded-sm bg-surface px-xs"><option value="performance">سبک</option><option value="balanced">متعادل</option><option value="high">زیاد</option></select></label>
      <label className="flex gap-xs items-center">تحلیل حجمی <select value={analysis} onChange={e=>setAnalysis(e.target.value as typeof analysis)} className="border border-border-standard rounded-sm bg-surface px-xs"><option value="off">خاموش</option><option value="density">تراکم آخرین موقعیت</option><option value="zones">تعداد در زون‌های موجود</option></select></label>
      {analysis!=='off'&&<><div>سلول/زون: {analysisSummary.count} · بیشینه: {analysisSummary.max} خودرو</div><div>حذف از تحلیل به دلیل تازگی/اعتبار: {analysisSummary.excluded}</div><div className="text-text-secondary">فقط موقعیت معتبر تا ۵ دقیقه؛ ارتفاع نمایشی ۸ متر به ازای خودرو، تا سقف ۱۲۰ متر.</div>{analysis==='zones'&&<div className="text-warning">مرزهای نمونه موجود پروژه؛ نیازمند تأیید عملیاتی.</div>}</>}
      <p className="text-text-secondary">بدون نقشه پایه؛ اندازه‌گیری در نمای قبلی.</p>
    </div>
    {stats.count===0&&!error&&<div className="absolute top-1/2 left-1/2 -translate-x-1/2 bg-surface p-sm border rounded-sm text-label-sm">در انتظار مختصات معتبر</div>}
    {error&&<div className="absolute inset-0 flex flex-col items-center justify-center bg-surface gap-sm z-30"><p>{error}</p><button type="button" onClick={props.onFallback} className="bg-primary-action text-on-primary-action p-sm rounded-sm">بازگشت به ۲ بعدی</button></div>}
  </div>;
});
