import { useEffect, useState } from 'react';
import { verifyRadpooHistory } from '../services/radpooApi';
import { HistoryPlayback3D } from '../features/fleet-3d/HistoryPlayback3D';

type Point = { timestamp: string | null; latitude: number | null; longitude: number | null; speedKmh: number | null; coordinateUsable: boolean };
type History = { vehicleId: string; records: Point[]; start: string | null; end: string | null; retrievedAt: string | null; truncated: boolean };

async function readHistory(id: string): Promise<History> {
  const res = await fetch('/api/radpoo/history/' + encodeURIComponent(id), { cache: 'no-store' });
  if (!res.ok) throw new Error('خطا در دریافت تاریخچه (' + res.status + ')');
  return res.json();
}

export function VehicleHistoryRecords({ vehicleId }: { vehicleId: string }) {
  const [history, setHistory] = useState<History | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [minutes, setMinutes] = useState(60);
  const [playbackOpen,setPlaybackOpen]=useState(false);
  useEffect(() => {
    let active = true;
    readHistory(vehicleId).then(h => { if (active) setHistory(h); }).catch(e => { if (active) setMessage(e.message); });
    return () => { active = false; };
  }, [vehicleId]);
  const load = async () => {
    setBusy(true); setMessage('');
    try {
      const result = await verifyRadpooHistory(vehicleId, minutes);
      setMessage(result.message);
      setHistory(await readHistory(vehicleId));
    } catch (e) { setMessage(e instanceof Error ? e.message : 'خطا در بازیابی تاریخچه'); }
    finally { setBusy(false); }
  };
  return <section className="p-md border border-border-standard rounded-sm bg-surface space-y-sm">
    <div className="flex flex-wrap items-center justify-between gap-sm">
      <h3 className="font-headline text-headline-sm">پیام‌های واقعی تاریخچه خودرو</h3>
      <div className="flex items-center gap-xs">
        <select aria-label="بازه تاریخچه" value={minutes} disabled={busy} onChange={e => setMinutes(Number(e.target.value))} className="h-8 border border-border-standard rounded-sm px-sm bg-surface">
          <option value={15}>۱۵ دقیقه</option><option value={60}>۱ ساعت</option><option value={180}>۳ ساعت</option>
        </select>
        <button type="button" disabled={busy} onClick={load} className="h-8 px-md rounded-sm bg-primary-action text-on-primary-action font-label text-label-md disabled:opacity-50">
          {busy ? 'در حال دریافت…' : 'دریافت از ردپو'}
        </button>
      </div>
    </div>
    <p className="font-body text-label-sm text-text-secondary">بازه بر اساس آخرین زمان پیام ردیاب است؛ این داده‌ها تاریخی‌اند و در حافظه موقت سرور نگهداری می‌شوند.</p>
    {message && <p role="status" className="text-label-sm">{message}</p>}
    {history?.retrievedAt && <p dir="ltr" className="font-code text-code-xs text-text-secondary">{history.start} — {history.end} (UTC requested)</p>}
    {!history?.records.length ? <p className="text-text-muted text-label-sm">هیچ رکورد تاریخی در حافظه فعلی وجود ندارد.</p> : <>
      <button type="button" onClick={()=>setPlaybackOpen(v=>!v)} className="h-8 px-md border border-border-standard rounded-sm text-label-sm">{playbackOpen?'بستن بازپخش سه‌بعدی':'بازپخش سه‌بعدی مسیر'}</button>
      {playbackOpen&&<HistoryPlayback3D records={history.records}/>}
      <p className="text-label-sm">{history.records.length} پیام در حافظه{history.truncated ? ' (محدود به ۵۰۰۰ پیام)' : ''}؛ نمایش ۱۰۰ پیام نخست</p>
      <div className="overflow-auto max-h-80"><table className="w-full text-label-sm">
        <thead className="sticky top-0 bg-surface-secondary"><tr><th className="p-xs text-right">زمان پیام</th><th>سرعت km/h</th><th>عرض</th><th>طول</th></tr></thead>
        <tbody>{history.records.slice(0,100).map((p,i) => <tr key={String(p.timestamp)+'-'+i} className="border-t border-border-divider">
          <td dir="ltr" className="p-xs font-code">{p.timestamp ?? '—'}</td><td dir="ltr" className="text-center">{p.speedKmh ?? '—'}</td>
          <td dir="ltr" className="text-center">{p.coordinateUsable ? p.latitude ?? '—' : '—'}</td><td dir="ltr" className="text-center">{p.coordinateUsable ? p.longitude ?? '—' : '—'}</td>
        </tr>)}</tbody>
      </table></div>
    </>}
  </section>;
}
