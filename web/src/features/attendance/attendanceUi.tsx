import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useAuth } from '@/auth/AuthProvider';
import { DatePicker } from '@/components/ui';
import { parseDate, toISODate } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { AttendanceDayStats, StudentAttendanceStatus } from '@/types';

export const ATT_OPTS: { v: StudentAttendanceStatus; short: string; label: string; on: string }[] = [
  { v: 'PRESENT', short: 'P', label: 'Present', on: 'bg-green-600 text-white ring-green-600' },
  { v: 'ABSENT', short: 'A', label: 'Absent', on: 'bg-red-600 text-white ring-red-600' },
  { v: 'LATE', short: 'L', label: 'Late', on: 'bg-orange-500 text-white ring-orange-500' },
  { v: 'LEAVE', short: 'Lv', label: 'Leave', on: 'bg-blue-600 text-white ring-blue-600' },
];

export const shiftDate = (d: string, n: number) => { const x = parseDate(d); x.setDate(x.getDate() + n); return toISODate(x); };
export const weekdayLong = (d: string) => parseDate(d).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

/** ‹ date › with a calendar in the middle. Future dates are blocked for marking. */
export function DateNav({ date, onChange, holidays, maxToday = true }: { date: string; onChange: (d: string) => void; holidays?: Record<string, string>; maxToday?: boolean }) {
  const { user } = useAuth();
  const keep = user?.institution?.settings.attendanceRetentionMonths ?? 6;
  const min = (() => { const d = new Date(); d.setMonth(d.getMonth() - keep); return toISODate(d); })();
  const today = toISODate();
  return (
    <div className="flex items-center gap-1.5">
      <button type="button" onClick={() => onChange(shiftDate(date, -1))} disabled={date <= min} className="rounded-lg p-2 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-40" aria-label="Previous day"><ChevronLeft className="h-4 w-4" /></button>
      <div className="w-48"><DatePicker value={date} onChange={onChange} min={min} max={maxToday ? today : undefined} holidays={holidays} weeklyOff={user?.institution?.settings.weeklyOff} /></div>
      <button type="button" onClick={() => onChange(shiftDate(date, 1))} disabled={maxToday && date >= today} className="rounded-lg p-2 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-40" aria-label="Next day"><ChevronRight className="h-4 w-4" /></button>
      {date !== today && <button type="button" onClick={() => onChange(today)} className="ml-1 text-sm font-medium text-brand hover:underline">Today</button>}
    </div>
  );
}

/** Thin stacked bar: present / late / absent / leave / not marked. */
export function AttendanceBar({ s, className }: { s: Pick<AttendanceDayStats, 'total' | 'present' | 'late' | 'absent' | 'leave'>; className?: string }) {
  const w = (n: number) => `${s.total ? (n / s.total) * 100 : 0}%`;
  return (
    <div className={cn('flex h-2 overflow-hidden rounded-full bg-slate-100', className)} aria-hidden>
      <div className="bg-green-500" style={{ width: w(s.present) }} /><div className="bg-orange-400" style={{ width: w(s.late) }} />
      <div className="bg-red-500" style={{ width: w(s.absent) }} /><div className="bg-blue-500" style={{ width: w(s.leave) }} />
    </div>
  );
}
/** 9:10 am (today) or 2 Dec, 9:10 am (other days). */
export const markedTime = (iso?: string) => { if (!iso) return ''; const d = new Date(iso); const t = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }); return d.toDateString() === new Date().toDateString() ? t : `${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}, ${t}`; };
export const pctColor = (p: number | null | undefined) => (p === null || p === undefined ? 'text-slate-400' : p >= 90 ? 'text-green-600' : p >= 75 ? 'text-amber-600' : 'text-red-600');
