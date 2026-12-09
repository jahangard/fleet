import { useEffect, useRef, useState } from 'react';
import { CompactFleetView } from './CompactFleetView';
import type { FleetAlert, Vehicle } from '../../types/fleet';
import type { SanitizedRadpooStatePayload } from '../../types/radpoo';
import { ShahidRajaee2DMap } from '../../components/ShahidRajaee2DMap';
import type { ShahidRajaeeMapHandle } from '../../components/ShahidRajaee2DMap';

type Props={vehicles:Vehicle[];alerts:FleetAlert[];state?:SanitizedRadpooStatePayload|null;selectedVehicle?:Vehicle;onSelect:(id:string)=>void;onClose:()=>void;onRefresh:()=>void};
export function ControlRoom({vehicles,alerts,state,selectedVehicle,onSelect,onClose,onRefresh}:Props){
  const root=useRef<HTMLDivElement>(null),map=useRef<ShahidRajaeeMapHandle>(null);
  const closeRef=useRef(onClose);closeRef.current=onClose;
  const [mode,setMode]=useState<'compact'|'2d'>('compact'),[follow,setFollow]=useState(false),[fullscreen,setFullscreen]=useState(false),[note,setNote]=useState('');
  useEffect(()=>{
    const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!document.fullscreenElement)closeRef.current();};
    const onFull=()=>setFullscreen(document.fullscreenElement===root.current);
    document.addEventListener('keydown',onKey);document.addEventListener('fullscreenchange',onFull);
    return()=>{document.removeEventListener('keydown',onKey);document.removeEventListener('fullscreenchange',onFull);};
  },[]);
  const toggleFullscreen=async()=>{try{if(document.fullscreenElement===root.current)await document.exitFullscreen();else await root.current?.requestFullscreen();}catch{setNote('مرورگر حالت تمام صفحه را نپذیرفت؛ نمای اتاق فرمان همچنان باز است.');}};
  const real=vehicles.filter(v=>v.radpoo);
  const fresh=real.filter(v=>v.radpoo!.locValid && v.radpoo!.freshnessSeconds!==null && v.radpoo!.freshnessSeconds<=300 && !v.radpoo!.communicationInterrupted);
  const metrics=[['ردیاب‌ها',real.length],['موقعیت تازه',fresh.length],['در حرکت (تازه)',fresh.filter(v=>v.status==='moving').length],['متوقف/سوئیچ باز (تازه)',fresh.filter(v=>v.status==='stopped'||v.status==='idling').length],['موقعیت نامعتبر',real.filter(v=>!v.radpoo!.locValid).length],['قدیمی/نامشخص',real.filter(v=>v.radpoo!.locValid&&!fresh.includes(v)).length]];
  const currentAlerts=alerts.filter(a=>a.severity==='critical'||a.severity==='high');
  const source=state?.isHistoricalSnapshot?'اسنپ‌شات تاریخی — غیرزنده':state?.connectionMode==='connectivity_error'?'خطای اتصال — داده قبلی':state?.connectionMode==='live_direct'||state?.connectionMode==='live_gateway'?'آخرین داده دریافت‌شده از ردپو':'داده در دسترس نیست';
  return <div ref={root} className="fixed inset-0 z-[2000] bg-surface-app text-text-primary flex flex-col overflow-auto">
    <header className="flex flex-wrap items-center justify-between gap-sm px-md py-sm border-b border-border-standard bg-surface">
      <div><h1 className="font-headline text-headline-lg">اتاق فرمان ناوگان</h1><p className="text-label-sm text-text-secondary">{source} · آخرین همگام‌سازی: {state?.lastSyncTime??'—'}</p></div>
      <div className="flex flex-wrap gap-xs">
        <button type="button" className="h-8 px-sm border border-border-standard rounded-sm" onClick={()=>setMode(m=>m==='compact'?'2d':'compact')}>{mode==='compact'?'نقشه دوبعدی':'نمای سبک ۲٫۵D'}</button>
        <button type="button" className="h-8 px-sm border border-border-standard rounded-sm" onClick={()=>map.current?.fitAll()}>نمای همه</button>
        <button type="button" className="h-8 px-sm border border-border-standard rounded-sm" disabled={!selectedVehicle} onClick={()=>setFollow(v=>!v)}>{follow?'قطع تعقیب':'تعقیب خودرو'}</button>
        <button type="button" className="h-8 px-sm border border-border-standard rounded-sm" onClick={onRefresh}>همگام‌سازی دستی</button>
        <button type="button" className="h-8 px-sm border border-border-standard rounded-sm" onClick={toggleFullscreen}>{fullscreen?'خروج از تمام‌صفحه':'تمام‌صفحه'}</button>
        <button type="button" className="h-8 px-md bg-primary-action text-on-primary-action rounded-sm" onClick={onClose}>بازگشت</button>
      </div>
    </header>
    {note&&<div role="status" className="p-sm text-label-sm">{note}</div>}
    <div className="grid grid-cols-2 md:grid-cols-6 gap-xs p-sm">{metrics.map(([label,value])=><div key={label} className="bg-surface border border-border-standard p-sm rounded-sm"><div className="text-label-sm text-text-secondary">{label}</div><div className="font-code text-headline-lg">{value}</div></div>)}</div>
    <div className="flex-1 min-h-[460px] grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px] gap-sm p-sm">
      <div className="relative min-h-[420px] border border-border-standard rounded-sm overflow-hidden">{mode==='compact'?<CompactFleetView ref={map} vehicles={real} selectedVehicle={selectedVehicle} trackingScope={follow?'follow':'all'} onSelectVehicle={onSelect} onFallback={()=>setMode('2d')}/>:<ShahidRajaee2DMap ref={map} vehicles={real} selectedVehicle={selectedVehicle} trackingScope={follow?'follow':'all'} showZones showTraffic={false} showRoute={false} highlightedZoneId={null} measureMode={false} onSelectVehicle={onSelect} onMeasuredMetersChange={()=>{}}/>}</div>
      <aside className="bg-surface border border-border-standard rounded-sm overflow-auto p-sm space-y-sm"><h2 className="font-headline text-headline-md">هشدارهای مهم ثبت‌شده ({currentAlerts.length})</h2>
        <p className="text-label-sm text-text-secondary">از موتور هشدار موجود؛ نمایش تاریخچه رویداد به معنای فعال بودن فعلی نیست.</p>
        {!currentAlerts.length&&<p className="text-label-sm">هشدار مهم ثبت نشده است.</p>}
        {currentAlerts.slice(0,100).map(a=><button key={a.id} type="button" className="block text-right w-full p-sm border border-border-divider rounded-sm" onClick={()=>{const v=real.find(v=>v.code===a.vehicleCode);if(v){onSelect(v.id);setFollow(true);}}}><div className="font-medium text-label-md">{a.title}</div><div className="text-label-sm">{a.vehicleCode} · {a.status}</div><div className="text-label-sm text-text-secondary">{a.time}</div></button>)}
      </aside>
    </div>
    <footer className="px-sm py-xs text-label-sm text-text-secondary">تازگی موقعیت: حداکثر ۵ دقیقه (آستانه نمایشی) · تعداد ردیاب‌ها لزوماً تعداد خودروهای فیزیکی نیست · داده کش هر ۵ ثانیه خوانده می‌شود؛ همگام‌سازی بالادستی تابع تنظیمات موجود است.</footer>
  </div>;
}
