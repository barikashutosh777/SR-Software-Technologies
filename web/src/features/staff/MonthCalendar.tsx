import { cn } from '@/lib/utils';
import type { StaffAttendanceStatus } from '@/types';

const STYLE: Record<StaffAttendanceStatus, { cls: string; short: string; label: string }> = {
  PRESENT: { cls: 'bg-green-500 text-white', short: 'P', label: 'Present' },
  LATE: { cls: 'bg-orange-500 text-white', short: 'LT', label: 'Late' },
  ABSENT: { cls: 'bg-red-500 text-white', short: 'A', label: 'Absent' },
  HALF_DAY: { cls: 'bg-yellow-400 text-yellow-950', short: 'H', label: 'Half day' },
  LEAVE: { cls: 'bg-blue-500 text-white', short: 'L', label: 'Leave' },
  HOLIDAY: { cls: 'bg-slate-300 text-slate-700', short: 'O', label: 'Holiday / off' },
};
export const ATT_STYLE = STYLE;

export function MonthCalendar({ month, days }: { month: string; days: Record<string, StaffAttendanceStatus | null> }) {
  const [y, m] = month.split('-').map(Number);
  const first = new Date(y!, m! - 1, 1).getDay();
  const keys = Object.keys(days).sort();
  return (
    <div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <div key={d} className="py-1 font-semibold text-slate-500">{d}</div>)}
        {Array.from({ length: first }).map((_, i) => <div key={`e${i}`} />)}
        {keys.map((k) => { const st = days[k]; return <div key={k} title={st ? STYLE[st].label : 'Not marked'} className={cn('rounded-md py-2 font-medium', st ? STYLE[st].cls : 'bg-slate-100 text-slate-400')}><div>{Number(k.slice(8))}</div><div className="text-[10px] opacity-80">{st ? STYLE[st].short : '-'}</div></div>; })}
      </div>
      <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-600">{Object.values(STYLE).map((s) => <span key={s.label} className="flex items-center gap-1"><span className={cn('h-3 w-3 rounded', s.cls)} />{s.label}</span>)}<span className="flex items-center gap-1"><span className="h-3 w-3 rounded bg-slate-100" />Not marked</span></div>
    </div>
  );
}
