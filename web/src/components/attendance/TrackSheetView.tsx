import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Printer } from 'lucide-react';
import { trackSheetApi } from '@/api/schedule';
import { Button, Card, DatePicker, ErrorState, Spinner } from '@/components/ui';
import { parseDate, toISODate } from '@/lib/format';
import { apiErrorMessage } from '@/lib/http';
import { cn, exportCsv } from '@/lib/utils';
import { useAuth } from '@/auth/AuthProvider';

const CODES: Record<string, { short: string; cls: string; label: string }> = {
  PRESENT: { short: 'P', cls: 'bg-green-500 text-white', label: 'Present' },
  LATE: { short: 'LT', cls: 'bg-orange-500 text-white', label: 'Late' },
  HALF_DAY: { short: 'H', cls: 'bg-yellow-400 text-yellow-950', label: 'Half day' },
  ABSENT: { short: 'A', cls: 'bg-red-500 text-white', label: 'Absent' },
  LEAVE: { short: 'L', cls: 'bg-blue-500 text-white', label: 'Leave' },
  HOLIDAY: { short: 'HO', cls: 'bg-slate-300 text-slate-700', label: 'Holiday' },
  OFF: { short: '', cls: 'bg-slate-100', label: 'Weekly off / holiday' },
};

/** Attendance track sheet for any date range inside the retention window (default 6 months). */
export function TrackSheetView({ type, classId }: { type: 'STAFF' | 'STUDENT'; classId?: string }) {
  const { user } = useAuth();
  const months = user?.institution?.settings.attendanceRetentionMonths ?? 6;
  const now = new Date();
  const earliest = (() => { const d = new Date(); d.setMonth(d.getMonth() - months); return toISODate(d); })();
  const [from, setFrom] = useState(toISODate(new Date(now.getFullYear(), now.getMonth(), 1)));
  const [to, setTo] = useState(toISODate());
  const preset = (m: number, last = false) => {
    if (last) { setFrom(toISODate(new Date(now.getFullYear(), now.getMonth() - 1, 1))); setTo(toISODate(new Date(now.getFullYear(), now.getMonth(), 0))); return; }
    const f = new Date(now.getFullYear(), now.getMonth() - (m - 1), 1); setFrom(toISODate(f) < earliest ? earliest : toISODate(f)); setTo(toISODate());
  };
  const enabled = type === 'STAFF' || !!classId;
  const { data, isLoading, error } = useQuery({ queryKey: ['trackSheet', type, classId, from, to], queryFn: () => trackSheetApi.get({ type, from, to, classId }), enabled: enabled && from <= to });
  const keys = type === 'STAFF' ? ['PRESENT', 'LATE', 'HALF_DAY', 'ABSENT', 'LEAVE', 'HOLIDAY'] : ['PRESENT', 'LATE', 'ABSENT', 'LEAVE'];
  return (
    <Card title={<div className="flex flex-wrap items-end gap-2">
      <div className="w-56"><DatePicker label="From" value={from} min={earliest} max={to} onChange={setFrom} /></div>
      <div className="w-56"><DatePicker label="To" value={to} min={from} max={toISODate()} onChange={setTo} /></div>
      <div className="flex flex-wrap gap-1 pb-0.5 font-normal">
        <Button size="sm" variant="secondary" onClick={() => preset(1)}>This month</Button>
        <Button size="sm" variant="secondary" onClick={() => preset(1, true)}>Last month</Button>
        <Button size="sm" variant="secondary" onClick={() => preset(3)}>3 months</Button>
        <Button size="sm" variant="secondary" onClick={() => preset(months)}>{months} months</Button>
      </div>
    </div>}
      actions={data && <>
        <Button size="sm" variant="secondary" onClick={() => window.print()}><Printer className="h-3.5 w-3.5" />Print</Button>
        <Button size="sm" variant="secondary" onClick={() => exportCsv(`${type.toLowerCase()}-attendance_${from}_${to}.csv`, data.rows, [
          { header: 'Name', value: (r) => r.name }, { header: type === 'STAFF' ? 'Code / role' : 'Admission no.', value: (r) => r.sub },
          ...keys.map((k) => ({ header: CODES[k]!.label, value: (r: { totals: Record<string, number> }) => r.totals[k] ?? 0 })),
          { header: 'Attendance %', value: (r) => r.percent },
          ...data.dates.map((d) => ({ header: d, value: (r: { days: Record<string, string | null> }) => { const v = r.days[d]; return v ? (v === 'OFF' ? 'OFF' : CODES[v]?.short ?? v) : ''; } })),
        ])}><Download className="h-3.5 w-3.5" />Export Excel (CSV)</Button>
      </>}>
      {!enabled ? <p className="p-6 text-sm text-slate-500">Choose a class.</p> : isLoading ? <Spinner /> : error ? <ErrorState message={apiErrorMessage(error)} /> : data && (
        <>
          <p className="px-4 pt-3 text-xs text-slate-500">{data.rows.length} {type === 'STAFF' ? 'staff' : 'students'} · {data.dates.length} days · records kept for {data.retentionMonths} months (from {data.earliestAllowed})</p>
          <div className="max-h-[560px] overflow-auto p-2">
            <table className="text-[11px]">
              <thead className="sticky top-0 z-10 bg-white">
                <tr>
                  <th className="sticky left-0 z-20 min-w-[180px] bg-white px-2 py-1.5 text-left font-semibold text-slate-600">Name</th>
                  {keys.map((k) => <th key={k} className="px-1.5 text-center font-semibold text-slate-600" title={CODES[k]!.label}>{CODES[k]!.short}</th>)}
                  <th className="px-2 text-center font-semibold text-slate-600">%</th>
                  {data.dates.map((d) => { const x = parseDate(d); return <th key={d} className={cn('min-w-[26px] px-0.5 text-center font-medium', data.holidays[d] ? 'text-red-500' : 'text-slate-500')} title={data.holidays[d] ?? x.toDateString()}><div>{x.toLocaleDateString('en-IN', { weekday: 'narrow' })}</div><div>{x.getDate()}</div>{x.getDate() === 1 && <div className="text-[9px] text-brand">{x.toLocaleDateString('en-IN', { month: 'short' })}</div>}</th>; })}
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={r.id} className="border-t border-slate-100">
                    <td className="sticky left-0 bg-white px-2 py-1"><p className="font-medium text-slate-800">{r.name}</p><p className="text-[10px] text-slate-500">{r.sub}</p></td>
                    {keys.map((k) => <td key={k} className="px-1.5 text-center font-semibold">{r.totals[k] ?? 0}</td>)}
                    <td className={cn('px-2 text-center font-bold', r.percent < 75 ? 'text-red-600' : 'text-green-700')}>{r.percent}%</td>
                    {data.dates.map((d) => { const v = r.days[d]; const c = v ? CODES[v] : null; return <td key={d} className="px-0.5 py-0.5 text-center"><span className={cn('inline-block h-5 w-6 rounded leading-5', c ? c.cls : d > toISODate() ? '' : 'text-slate-300')} title={c?.label ?? 'Not marked'}>{c ? c.short : d > toISODate() ? '' : '·'}</span></td>; })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap gap-3 border-t border-slate-100 px-4 py-2 text-xs text-slate-600">{keys.map((k) => <span key={k} className="flex items-center gap-1"><span className={cn('inline-block h-3 w-4 rounded text-center text-[9px] leading-3', CODES[k]!.cls)}>{CODES[k]!.short}</span>{CODES[k]!.label}</span>)}<span className="flex items-center gap-1"><span className="h-3 w-4 rounded bg-slate-100" />Off / holiday</span><span>· Not marked</span></div>
        </>
      )}
    </Card>
  );
}
