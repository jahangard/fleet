import { useEffect, useState } from 'react';
import { RefreshCw, Copy, ArrowDown, ArrowUp, AlertTriangle } from 'lucide-react';

type Trace = {
  id: string; startedAt: string; command: string; method: string; url: string;
  headerNames: string[]; source: string; attempt: number; httpStatus: number | null;
  durationMs: number; contentType: string | null; responseBytes: number | null;
  outcome: string; error: string | null; bodyTruncated: boolean; responsePreview?: string | null;
};

const outcomeLabels: Record<string,string> = {
  success: 'پاسخ معتبر اولیه', http_error: 'خطای HTTP', invalid_response: 'پاسخ نامعتبر',
  network_error: 'خطای شبکه', not_configured: 'پیکربندی‌نشده',
};

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json() as Promise<T>;
}

export function RadpooApiMonitor() {
  const [entries, setEntries] = useState<Trace[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [detail, setDetail] = useState<Trace | null>(null);
  const [command, setCommand] = useState('all');
  const [filter, setFilter] = useState('all');
  const [auto, setAuto] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState('');
  const [detailError, setDetailError] = useState('');
  const [copyStatus, setCopyStatus] = useState('');
  useEffect(() => {
    let active = true, pending = false;
    const load = async () => {
      if (pending) return; pending = true;
      try {
        const result = await getJson<{entries:Trace[]}>('/api/radpoo/traces');
        if (!active) return;
        setEntries(result.entries); setError('');
        setSelectedId(prev => result.entries.some(e => e.id === prev) ? prev : result.entries[0]?.id || '');
      } catch (e) { if (active) setError('خطا در دریافت لاگ: ' + String(e)); }
      finally { pending = false; }
    };
    void load();
    const timer = auto ? window.setInterval(load, 3000) : undefined;
    return () => { active = false; if (timer !== undefined) window.clearInterval(timer); };
  }, [auto, refresh]);

  useEffect(() => {
    let active = true; setDetail(null); setDetailError(''); setCopyStatus('');
    if (selectedId) getJson<Trace>('/api/radpoo/traces/' + encodeURIComponent(selectedId))
      .then(value => { if (active) setDetail(value); })
      .catch(e => { if (active) setDetailError('خطا در دریافت جزئیات: ' + String(e)); });
    return () => { active = false; };
  }, [selectedId]);

  const visible = entries.filter(e => (command === 'all' || command === e.command) &&
    (filter === 'all' || (filter === 'success' ? e.outcome === 'success' : e.outcome !== 'success')));
  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); setCopyStatus('کپی شد'); }
    catch { setCopyStatus('کپی خودکار ممکن نیست؛ متن را انتخاب کنید.'); }
  };
  return <section className="p-md space-y-md">
    <div className="flex flex-wrap items-center justify-between gap-sm">
      <div><h2 className="font-headline text-headline-md">مانیتور درخواست و پاسخ API</h2>
      <p className="font-body text-label-sm text-text-secondary">هر تلاش واقعی بک‌اند، حتی تلاش مجدد و پاسخ ناموفق، جداگانه ثبت می‌شود.</p></div>
      <div className="flex items-center gap-sm">
        <label className="flex items-center gap-xs text-label-sm"><input type="checkbox" checked={auto} onChange={e => setAuto(e.target.checked)}/> به‌روزرسانی خودکار لاگ</label>
        <button type="button" onClick={() => setRefresh(v=>v+1)} className="h-8 px-sm border border-border-standard rounded-sm flex items-center gap-xs text-label-sm"><RefreshCw size={14}/> تازه‌سازی</button>
      </div>
    </div>
    <div className="p-sm border border-border-divider rounded-sm bg-surface-secondary text-label-sm text-text-secondary flex items-start gap-xs">
      <AlertTriangle size={15} className="shrink-0"/> نمایش JSON واقعی با حذف کلیدها و شناسه‌های حساس؛ پاسخ غیر JSON نمایش داده نمی‌شود. حداکثر ۱۰۰ تلاش در حافظه سرور. تازه‌سازی فقط لاگ داخلی را می‌خواند و درخواست تازه‌ای به ردپو نمی‌فرستد.
    </div>
    <div className="grid grid-cols-2 md:grid-cols-4 gap-sm">
      {[['تعداد تلاش',entries.length],['پاسخ معتبر اولیه',entries.filter(e=>e.outcome==='success').length],['خطا',entries.filter(e=>e.outcome!=='success').length],['میانگین زمان (ms)',entries.length?Math.round(entries.reduce((n,e)=>n+e.durationMs,0)/entries.length):'—']].map(([label,value])=><div key={label} className="p-sm border border-border-standard rounded-sm bg-surface"><div className="text-label-sm text-text-secondary">{label}</div><div className="font-code text-headline-md">{value}</div></div>)}
    </div>
    <div className="flex flex-wrap items-center gap-sm">
      <select aria-label="نوع فرمان" value={command} onChange={e=>setCommand(e.target.value)} className="h-8 px-sm rounded-sm border border-border-standard bg-surface text-label-sm">
        <option value="all">تمام فرمان‌ها</option>{['USER_GET_OBJECTS','OBJECT_GET_LOCATIONS','OBJECT_GET_MESSAGES'].map(c=><option key={c}>{c}</option>)}
      </select>
      <select aria-label="نتیجه" value={filter} onChange={e=>setFilter(e.target.value)} className="h-8 px-sm rounded-sm border border-border-standard bg-surface text-label-sm">
        <option value="all">تمام نتایج</option><option value="success">پاسخ معتبر اولیه</option><option value="error">خطاها</option>
      </select>
    </div>
    {error && <p role="alert" className="text-critical text-label-sm">{error}</p>}
    <div className="border border-border-standard rounded-sm overflow-auto max-h-[340px]">
      <table className="w-full text-label-sm whitespace-nowrap">
        <thead className="sticky top-0 bg-surface-secondary"><tr>{['زمان UTC','فرمان','HTTP','زمان (ms)','حجم (byte)','تلاش','نتیجه'].map(h=><th key={h} className="p-sm text-right">{h}</th>)}</tr></thead>
        <tbody>{visible.map(e=><tr key={e.id} className={'border-t border-border-divider '+(selectedId===e.id?'bg-surface-secondary':'hover:bg-surface-secondary/50')}>
          <td className="p-sm"><button type="button" onClick={()=>setSelectedId(e.id)} className="font-code text-primary-action underline text-left" dir="ltr">{e.startedAt.replace('T',' ').slice(0,23)}</button></td>
          <td className="p-sm font-code" dir="ltr">{e.command}</td><td className="p-sm font-code">{e.httpStatus??'—'}</td><td className="p-sm font-code">{e.durationMs}</td><td className="p-sm font-code">{e.responseBytes??'—'}</td><td className="p-sm">{e.attempt}</td><td className={'p-sm '+(e.outcome==='success'?'text-success':'text-critical')}>{outcomeLabels[e.outcome]||e.outcome}</td>
        </tr>)}</tbody>
      </table>
      {!visible.length && <p className="p-md text-center text-label-sm text-text-muted">هنوز درخواست منطبق ثبت نشده است. از دکمه همگام‌سازی یا تست تاریخچه در مرکز ردپو استفاده کنید.</p>}
    </div>
    {detailError && <p role="alert" className="text-label-sm text-critical">{detailError}</p>}
    {selectedId && !detail && !detailError && <p className="text-label-sm">در حال دریافت جزئیات…</p>}
    {detail && <div className="grid grid-cols-1 xl:grid-cols-2 gap-md">
      <div className="border border-border-standard rounded-sm min-w-0">
        <div className="p-sm bg-surface-secondary flex items-center justify-between"><h3 className="flex items-center gap-xs font-label text-label-md"><ArrowUp size={14}/> Request</h3><button type="button" onClick={()=>copy(detail.method+' '+detail.url+'\n'+detail.headerNames.map(n=>n+': [REDACTED]').join('\n'))} aria-label="کپی درخواست"><Copy size={14}/></button></div>
        <div className="p-sm space-y-sm">
          <pre dir="ltr" className="font-code text-code-xs whitespace-pre-wrap break-all bg-surface-secondary p-sm rounded-sm">{detail.method} {detail.url}{'\n'}{detail.headerNames.map(n=>n+': [REDACTED]').join('\n')}</pre>
          <p className="text-label-sm">منبع: {detail.source} · تلاش {detail.attempt}</p>
        </div>
      </div>
      <div className="border border-border-standard rounded-sm min-w-0">
        <div className="p-sm bg-surface-secondary flex items-center justify-between"><h3 className="flex items-center gap-xs font-label text-label-md"><ArrowDown size={14}/> Response</h3><button type="button" disabled={!detail.responsePreview} onClick={()=>copy(detail.responsePreview||'')} aria-label="کپی پاسخ"><Copy size={14}/></button></div>
        <div className="p-sm space-y-xs"><p dir="ltr" className="font-code text-code-xs">HTTP {detail.httpStatus??'—'} · {detail.durationMs} ms · {detail.contentType??'—'}</p>
          {detail.error && <p role="alert" className="text-label-sm text-critical">{detail.error}</p>}
          {detail.bodyTruncated && <p className="text-label-sm text-warning">پیش‌نمایش به ۱۲۸۰۰۰ کاراکتر محدود شده است.</p>}
          <pre dir="ltr" className="font-code text-code-xs whitespace-pre-wrap break-all overflow-auto max-h-[520px] p-sm rounded-sm bg-surface-secondary">{detail.responsePreview??'بدنه‌ای دریافت نشده است.'}</pre>
        </div>
      </div>
    </div>}
    {copyStatus && <p role="status" className="text-label-sm">{copyStatus}</p>}
  </section>;
}
