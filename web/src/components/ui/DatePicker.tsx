import { useEffect, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { fmtDate, parseDate, toISODate } from '@/lib/format';

const WD = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
export interface DayMarker { color: string; title?: string }

interface CalProps {
  value: string;
  onChange: (d: string) => void;
  min?: string;
  max?: string;
  markers?: Record<string, DayMarker[]>;
  holidays?: Record<string, string>;
  weeklyOff?: number[];
  className?: string;
  onMonthChange?: (firstDay: string) => void;
}

/** Month grid calendar with today, selection, min/max, holiday and marker dots. Keyboard: arrows move, Enter selects. */
export function MonthGrid({ value, onChange, min, max, markers, holidays, weeklyOff = [], className, onMonthChange }: CalProps) {
  const sel = parseDate(value || toISODate());
  const [view, setView] = useState(new Date(sel.getFullYear(), sel.getMonth(), 1));
  useEffect(() => { const d = parseDate(value || toISODate()); setView(new Date(d.getFullYear(), d.getMonth(), 1)); }, [value]);
  useEffect(() => { onMonthChange?.(toISODate(view)); }, [view]); // eslint-disable-line react-hooks/exhaustive-deps
  const today = toISODate();
  const first = view.getDay();
  const days = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
  const cells = Array.from({ length: first + days }, (_, i) => (i < first ? null : toISODate(new Date(view.getFullYear(), view.getMonth(), i - first + 1))));
  const disabled = (d: string) => (!!min && d < min) || (!!max && d > max);
  const move = (n: number) => setView(new Date(view.getFullYear(), view.getMonth() + n, 1));
  const onKey = (e: React.KeyboardEvent) => {
    const map: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (map[e.key] !== undefined) { e.preventDefault(); const n = parseDate(value || today); n.setDate(n.getDate() + map[e.key]!); const iso = toISODate(n); if (!disabled(iso)) onChange(iso); }
  };
  return (
    <div className={cn('w-72 select-none', className)} onKeyDown={onKey}>
      <div className="mb-2 flex items-center justify-between">
        <button type="button" className="rounded-md p-1 hover:bg-slate-100" onClick={() => move(-1)} aria-label="Previous month"><ChevronLeft className="h-4 w-4" /></button>
        <p className="text-sm font-semibold">{view.toLocaleString('en-IN', { month: 'long', year: 'numeric' })}</p>
        <button type="button" className="rounded-md p-1 hover:bg-slate-100" onClick={() => move(1)} aria-label="Next month"><ChevronRight className="h-4 w-4" /></button>
      </div>
      <div className="grid grid-cols-7 gap-0.5 text-center text-xs" role="grid">
        {WD.map((w) => <div key={w} className="py-1 font-semibold text-slate-400">{w}</div>)}
        {cells.map((d, i) => d === null ? <div key={`e${i}`} /> : (
          <button key={d} type="button" role="gridcell" aria-selected={d === value} aria-label={`${fmtDate(d)}${holidays?.[d] ? `, holiday: ${holidays[d]}` : ''}`} disabled={disabled(d)} onClick={() => onChange(d)}
            title={holidays?.[d] ?? markers?.[d]?.map((m) => m.title).filter(Boolean).join(', ')}
            className={cn('relative flex h-9 flex-col items-center justify-center rounded-md transition disabled:cursor-not-allowed disabled:opacity-30',
              d === value ? 'bg-brand font-semibold text-white' : d === today ? 'bg-brand-light font-semibold text-brand' : 'hover:bg-slate-100',
              d !== value && (holidays?.[d] ? 'text-red-600' : weeklyOff.includes(parseDate(d).getDay()) ? 'text-slate-400' : ''))}>
            {Number(d.slice(8))}
            <span className="absolute bottom-0.5 flex gap-0.5">
              {holidays?.[d] && <span className={cn('h-1 w-1 rounded-full', d === value ? 'bg-white' : 'bg-red-500')} />}
              {markers?.[d]?.slice(0, 3).map((m, k) => <span key={k} className="h-1 w-1 rounded-full" style={{ background: d === value ? '#fff' : m.color }} />)}
            </span>
          </button>
        ))}
      </div>
      <div className="mt-2 flex justify-between text-xs">
        <button type="button" className="text-brand hover:underline" onClick={() => { const t = new Date(); setView(new Date(t.getFullYear(), t.getMonth(), 1)); if (!disabled(today)) onChange(today); }}>Today</button>
        {holidays && Object.keys(holidays).length > 0 && <span className="flex items-center gap-1 text-slate-500"><span className="h-1.5 w-1.5 rounded-full bg-red-500" />Holiday</span>}
      </div>
    </div>
  );
}

/** Button that opens a calendar popover. Works with real dates, including future dates when allowed. */
export function DatePicker({ label, value, onChange, min, max, markers, holidays, weeklyOff, hint }: CalProps & { label?: string; hint?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!open) return; const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); }; const k = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false); document.addEventListener('mousedown', h); document.addEventListener('keydown', k); return () => { document.removeEventListener('mousedown', h); document.removeEventListener('keydown', k); }; }, [open]);
  const d = value ? parseDate(value) : null;
  return (
    <div ref={ref} className="relative">
      {label && <p className="label">{label}</p>}
      <button type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="input flex items-center gap-2 text-left">
        <CalendarDays className="h-4 w-4 text-slate-400" />
        <span className="flex-1">{d ? `${d.toLocaleDateString('en-IN', { weekday: 'short' })}, ${fmtDate(value)}` : 'Select date'}</span>
        {value && holidays?.[value] && <span className="rounded bg-red-50 px-1.5 text-[10px] font-semibold text-red-600">Holiday</span>}
        {value && value > toISODate() && <span className="rounded bg-blue-50 px-1.5 text-[10px] font-semibold text-blue-600">Future</span>}
      </button>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
      {open && (
        <div role="dialog" aria-label="Choose date" className="absolute z-40 mt-1 rounded-xl border border-slate-200 bg-white p-3 shadow-xl">
          <MonthGrid value={value} onChange={(x) => { onChange(x); setOpen(false); }} min={min} max={max} markers={markers} holidays={holidays} weeklyOff={weeklyOff} />
        </div>
      )}
    </div>
  );
}
