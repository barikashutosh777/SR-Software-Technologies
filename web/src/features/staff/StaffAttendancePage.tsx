import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, CheckCheck, Save, Info } from 'lucide-react';
import { staffApi } from '@/api/staff';
import { scheduleApi } from '@/api/schedule';
import { useAuth } from '@/auth/AuthProvider';
import { Badge, Button, Card, DataTable, DatePicker, Input, PageHeader, Tabs, useToast } from '@/components/ui';
import { TrackSheetView } from '@/components/attendance/TrackSheetView';
import { P } from '@/lib/permissions';
import { fmtDate, fmtDateTime, titleCase, toISODate } from '@/lib/format';
import { durationMin, fmtDuration, fmtRange, fmtTime, toMinutes } from '@/lib/time';
import { apiErrorMessage } from '@/lib/http';
import { cn, exportCsv } from '@/lib/utils';
import type { AttendanceRequest, LeaveRequest, StaffAttendanceRow, StaffAttendanceStatus, StaffShift } from '@/types';
import { ATT_STYLE } from './MonthCalendar';

type Tab = 'daily' | 'register' | 'sheet' | 'requests';
const OPTIONS: StaffAttendanceStatus[] = ['PRESENT', 'LATE', 'HALF_DAY', 'ABSENT', 'LEAVE', 'HOLIDAY'];
const FUTURE_OK: StaffAttendanceStatus[] = ['LEAVE', 'HOLIDAY'];
const WITH_TIME: StaffAttendanceStatus[] = ['PRESENT', 'LATE', 'HALF_DAY'];

export function StaffAttendancePage() {
  const { can } = useAuth();
  const tabs: { value: Tab; label: string }[] = [];
  if (can(P.STAFF_ATTENDANCE)) tabs.push({ value: 'daily', label: 'Mark attendance' }, { value: 'register', label: 'Monthly register' }, { value: 'sheet', label: 'Track sheet' });
  if (can(P.LEAVE_APPROVE) || can(P.STAFF_ATTENDANCE)) tabs.push({ value: 'requests', label: 'Leave & correction requests' });
  const [tab, setTab] = useState<Tab>(tabs[0]!.value);
  return (
    <div>
      <PageHeader title="Staff attendance & leave" subtitle="Mark Present, Late, Half day or Absent with check-in and check-out times. Future dates can be planned as leave or holiday. Payroll uses this to calculate salary." />
      <Tabs value={tab} onChange={setTab} tabs={tabs} />
      {tab === 'daily' && <Daily />}
      {tab === 'register' && <Register />}
      {tab === 'sheet' && <TrackSheetView type="STAFF" />}
      {tab === 'requests' && <Requests />}
    </div>
  );
}

interface Mark { status: StaffAttendanceStatus | null; checkIn: string; checkOut: string }
const lateBy = (shift: StaffShift, t: string) => { const a = toMinutes(t); const b = toMinutes(shift.start); return a === null || b === null ? 0 : Math.max(0, a - b - shift.graceMinutes); };

function Daily() {
  const qc = useQueryClient(); const toast = useToast(); const { readOnly, user } = useAuth();
  const [date, setDate] = useState(toISODate());
  const future = date > toISODate();
  const months = user?.institution?.settings.attendanceRetentionMonths ?? 6;
  const minDate = (() => { const d = new Date(); d.setMonth(d.getMonth() - months); return toISODate(d); })();
  const maxDate = (() => { const d = new Date(); d.setMonth(d.getMonth() + 6); return toISODate(d); })();
  const { data: hols } = useQuery({ queryKey: ['holidays'], queryFn: () => scheduleApi.holidays() });
  const holidayMap = useMemo(() => Object.fromEntries((hols ?? []).filter((h) => h.type === 'HOLIDAY').map((h) => [h.date, h.name])), [hols]);
  const { data, isLoading } = useQuery({ queryKey: ['staffAtt', date], queryFn: () => staffApi.attendance(date) });
  const [marks, setMarks] = useState<Record<string, Mark>>({});
  useEffect(() => { if (data) setMarks(Object.fromEntries(data.map((r) => [r.staffId, { status: r.source === 'HOLIDAY' ? null : r.status, checkIn: r.checkIn ?? '', checkOut: r.checkOut ?? '' }]))); }, [data]);
  const orig = (r: StaffAttendanceRow) => ({ status: r.source === 'HOLIDAY' ? null : r.status, checkIn: r.checkIn ?? '', checkOut: r.checkOut ?? '' });
  const dirty = data?.some((r) => JSON.stringify(orig(r)) !== JSON.stringify(marks[r.staffId]));
  const set = (r: StaffAttendanceRow, patch: Partial<Mark>) => setMarks((m) => {
    const cur = { ...(m[r.staffId] ?? { status: null, checkIn: '', checkOut: '' }), ...patch };
    // Typing a check-in time suggests Present or Late from the staff member's shift.
    if (patch.checkIn !== undefined && (cur.status === null || cur.status === 'PRESENT' || cur.status === 'LATE') && cur.checkIn) cur.status = lateBy(r.shift, cur.checkIn) > 0 ? 'LATE' : 'PRESENT';
    if (patch.status && !WITH_TIME.includes(patch.status)) { cur.checkIn = ''; cur.checkOut = ''; }
    if (patch.status && WITH_TIME.includes(patch.status) && !cur.checkIn && !future && date <= toISODate()) cur.checkIn = patch.status === 'LATE' ? '' : r.shift.start;
    return { ...m, [r.staffId]: cur };
  });
  const save = useMutation({
    mutationFn: () => staffApi.saveAttendance(date, (data ?? []).map((r) => { const m = marks[r.staffId]!; return { staffId: r.staffId, status: m.status, checkIn: m.checkIn || null, checkOut: m.checkOut || null }; })),
    onSuccess: () => { ['staffAtt', 'staffMonth', 'dashboard', 'trackSheet', 'me'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })); toast.success(`Attendance saved for ${fmtDate(date)}`); },
    onError: (e) => toast.error(apiErrorMessage(e)),
  });
  const allPresent = () => setMarks((m) => Object.fromEntries((data ?? []).map((r) => { const cur = m[r.staffId]!; return [r.staffId, cur.status ? cur : { status: 'PRESENT', checkIn: r.shift.start, checkOut: date < toISODate() ? r.shift.end : '' }]; })));
  const counts = OPTIONS.map((o) => [o, Object.values(marks).filter((v) => v.status === o).length] as const).filter(([, n]) => n);
  return (
    <div className="space-y-3">
      <Card className="p-4">
        <div className="flex flex-wrap items-end gap-4">
          <div className="w-72"><DatePicker label="Date" value={date} onChange={setDate} min={minDate} max={maxDate} holidays={holidayMap} weeklyOff={user?.institution?.settings.weeklyOff} /></div>
          <div className="flex flex-wrap gap-1.5 pb-1">{counts.map(([o, n]) => <span key={o} className={cn('rounded-full px-2 py-0.5 text-xs font-semibold', ATT_STYLE[o].cls)}>{ATT_STYLE[o].label}: {n}</span>)}</div>
          <div className="flex-1" />
          <Button variant="secondary" disabled={readOnly || future} onClick={allPresent}><CheckCheck className="h-4 w-4" />Mark rest present (shift time)</Button>
          <Button disabled={!dirty || readOnly} loading={save.isPending} onClick={() => save.mutate()}><Save className="h-4 w-4" />Save attendance</Button>
        </div>
        {holidayMap[date] && <p className="mt-3 rounded-lg bg-red-50 p-2.5 text-sm text-red-700">{fmtDate(date)} is a holiday: <b>{holidayMap[date]}</b>. Staff are shown as Holiday (paid). You can still mark anyone who worked.</p>}
        {future && <p className="mt-3 flex items-center gap-2 rounded-lg bg-blue-50 p-2.5 text-sm text-blue-800"><CalendarClock className="h-4 w-4" />Planning a future date: you can mark only <b>Leave</b> or <b>Holiday</b>. Present / Late / Absent are recorded on the day.</p>}
      </Card>
      <Card>
        <DataTable rows={data} loading={isLoading} rowKey={(r) => r.staffId} columns={[
          { header: 'Staff & shift', cell: (r) => <div><p className="font-medium">{r.staffName}</p><p className="text-xs text-slate-500">{r.designation}</p><p className="text-[11px] text-slate-400">Shift {fmtRange(r.shift.start, r.shift.end)} · {r.shift.graceMinutes} min grace</p></div> },
          { header: 'Status', cell: (r) => { const m = marks[r.staffId]; return (
            <div className="flex max-w-[330px] flex-wrap gap-1" role="radiogroup" aria-label={`Attendance for ${r.staffName}`}>
              {OPTIONS.map((o) => { const dis = readOnly || (future && !FUTURE_OK.includes(o)); return <button key={o} role="radio" aria-checked={m?.status === o} disabled={dis} onClick={() => set(r, { status: m?.status === o ? null : o })}
                className={cn('rounded-md px-2 py-1 text-xs font-semibold ring-1 transition disabled:cursor-not-allowed disabled:opacity-30', m?.status === o ? cn(ATT_STYLE[o].cls, 'ring-transparent') : 'bg-white text-slate-600 ring-slate-200 hover:bg-slate-50')}>{ATT_STYLE[o].label}</button>; })}
            </div>); } },
          { header: 'Check in', cell: (r) => { const m = marks[r.staffId]; const on = !!m?.status && WITH_TIME.includes(m.status) && !future; const late = on && m!.checkIn ? lateBy(r.shift, m!.checkIn) : 0; return (
            <div><input type="time" aria-label={`Check in for ${r.staffName}`} disabled={!on || readOnly} className="input w-28 py-1" value={m?.checkIn ?? ''} onChange={(e) => set(r, { checkIn: e.target.value })} />
              {late > 0 && <p className="mt-0.5 text-[11px] font-semibold text-orange-600">{late} min late</p>}</div>); } },
          { header: 'Check out', cell: (r) => { const m = marks[r.staffId]; const on = !!m?.status && WITH_TIME.includes(m.status) && !future; return <input type="time" aria-label={`Check out for ${r.staffName}`} disabled={!on || readOnly} className="input w-28 py-1" value={m?.checkOut ?? ''} onChange={(e) => set(r, { checkOut: e.target.value })} />; } },
          { header: 'Hours', cell: (r) => { const m = marks[r.staffId]; const d = durationMin(m?.checkIn, m?.checkOut); return <span className={cn('text-xs', d !== null && d < 0 ? 'text-red-600' : 'text-slate-600')}>{d !== null && d >= 0 ? fmtDuration(d) : d !== null ? 'Check times' : '-'}</span>; } },
          { header: 'Source', cell: (r) => r.source ? <Badge tone={r.source === 'SELF' ? 'blue' : r.source === 'LEAVE' ? 'purple' : r.source === 'REQUEST' ? 'yellow' : 'slate'}>{r.source === 'SELF' ? 'Self check-in' : r.source === 'LEAVE' ? 'Approved leave' : r.source === 'REQUEST' ? 'Correction' : r.source === 'HOLIDAY' ? 'Holiday' : 'Admin'}</Badge> : <span className="text-xs text-slate-300">-</span> },
        ]} />
      </Card>
      <p className="flex items-start gap-1.5 text-xs text-slate-500"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />Typing a check-in time after the shift start plus grace minutes marks the person Late automatically. You can still change it. Shift timings are set per staff member (Staff → Edit) or as the institution default (Settings → Preferences).</p>
    </div>
  );
}

function Register() {
  const [month, setMonth] = useState(toISODate().slice(0, 7));
  const { data, isLoading } = useQuery({ queryKey: ['staffMonth', month], queryFn: () => staffApi.monthSummary(month) });
  const days = useMemo(() => Object.keys(data?.[0]?.days ?? {}).sort(), [data]);
  return (
    <Card title={<Input aria-label="Month" type="month" value={month} onChange={(e) => setMonth(e.target.value)} />}
      actions={<Button size="sm" variant="secondary" onClick={() => exportCsv(`staff-attendance-${month}.csv`, data ?? [], [{ header: 'Staff', value: (r) => r.staffName }, { header: 'Designation', value: (r) => r.designation }, { header: 'Present', value: (r) => r.present }, { header: 'Late', value: (r) => r.late }, { header: 'Half day', value: (r) => r.halfDay }, { header: 'Leave', value: (r) => r.leave }, { header: 'Absent', value: (r) => r.absent }, { header: 'Not marked', value: (r) => r.unmarked }, ...days.map((d) => ({ header: d.slice(8), value: (r: { days: Record<string, StaffAttendanceStatus | null> }) => (r.days[d] ? ATT_STYLE[r.days[d]!].short : '') }))])}>Export</Button>}>
      {isLoading ? null : (
        <div className="overflow-x-auto">
          <table className="min-w-full text-xs">
            <thead className="bg-slate-50"><tr><th className="th sticky left-0 bg-slate-50">Staff</th>{days.map((d) => <th key={d} className={cn('px-1 py-2 text-center font-semibold', d > toISODate() ? 'text-blue-400' : 'text-slate-500')}>{Number(d.slice(8))}</th>)}<th className="th">P</th><th className="th">LT</th><th className="th">H</th><th className="th">L</th><th className="th">A</th></tr></thead>
            <tbody>{data?.map((r) => (
              <tr key={r.staffId} className="border-t border-slate-100">
                <td className="sticky left-0 whitespace-nowrap bg-white px-3 py-2 font-medium">{r.staffName}</td>
                {days.map((d) => { const st = r.days[d]; return <td key={d} className="px-0.5 py-1 text-center"><span className={cn('inline-block w-6 rounded py-0.5 font-semibold', st ? ATT_STYLE[st].cls : 'text-slate-300')}>{st ? ATT_STYLE[st].short : d > toISODate() ? '' : '·'}</span></td>; })}
                <td className="px-3 font-semibold text-green-700">{r.present}</td><td className="px-3 font-semibold text-orange-600">{r.late}</td><td className="px-3">{r.halfDay}</td><td className="px-3">{r.leave}</td><td className="px-3 font-semibold text-red-600">{r.absent}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function Requests() {
  const qc = useQueryClient(); const toast = useToast(); const { can } = useAuth();
  const [status, setStatus] = useState<'PENDING' | ''>('PENDING');
  const { data: leaves, isLoading } = useQuery({ queryKey: ['leaves', status], queryFn: () => staffApi.leaves({ status: status || undefined }), enabled: can(P.LEAVE_APPROVE) });
  const { data: corr } = useQuery({ queryKey: ['attRequests', status], queryFn: () => staffApi.requests({ status: status || undefined }), enabled: can(P.STAFF_ATTENDANCE) });
  const inv = () => ['leaves', 'attRequests', 'staffAtt', 'staffMonth', 'dashboard', 'trackSheet'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  const decide = useMutation({ mutationFn: ({ l, s }: { l: LeaveRequest; s: 'APPROVED' | 'REJECTED' }) => staffApi.decideLeave(l.id, s), onSuccess: (l) => { inv(); toast.success(`Leave ${l.status.toLowerCase()}`); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  const decideC = useMutation({ mutationFn: ({ r, s }: { r: AttendanceRequest; s: 'APPROVED' | 'REJECTED' }) => staffApi.decideRequest(r.id, s), onSuccess: (r) => { inv(); toast.success(`Correction ${r.status.toLowerCase()}`); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  const tone = (s: string) => (s === 'APPROVED' ? 'green' : s === 'PENDING' ? 'yellow' : 'red') as 'green';
  return (
    <div className="space-y-4">
      <div className="flex gap-1"><Button size="sm" variant={status === 'PENDING' ? 'primary' : 'secondary'} onClick={() => setStatus('PENDING')}>Pending</Button><Button size="sm" variant={status === '' ? 'primary' : 'secondary'} onClick={() => setStatus('')}>All</Button></div>
      {can(P.LEAVE_APPROVE) && <Card title="Leave requests">
        <DataTable rows={leaves} loading={isLoading} rowKey={(l) => l.id} empty={<p className="p-6 text-center text-sm text-slate-500">No leave requests</p>} columns={[
          { header: 'Staff', cell: (l) => <span className="font-medium">{l.staffName}</span> },
          { header: 'Leave', cell: (l) => <div><p>{titleCase(l.type)} · {l.days} day(s)</p><p className="text-xs text-slate-500">{fmtDate(l.fromDate)} to {fmtDate(l.toDate)}</p></div> },
          { header: 'Reason', cell: (l) => <span className="text-xs">{l.reason}</span> },
          { header: 'Applied', cell: (l) => <span className="text-xs">{fmtDateTime(l.appliedAt)}</span> },
          { header: 'Status', cell: (l) => <div><Badge tone={tone(l.status)}>{titleCase(l.status)}</Badge>{l.decidedBy && <p className="mt-0.5 text-[11px] text-slate-500">by {l.decidedBy}{l.decisionNote ? `: ${l.decisionNote}` : ''}</p>}</div> },
          { header: '', align: 'right', cell: (l) => l.status === 'PENDING' && <div className="flex justify-end gap-1"><Button size="sm" variant="success" onClick={() => decide.mutate({ l, s: 'APPROVED' })}>Approve</Button><Button size="sm" variant="ghost" className="text-red-600" onClick={() => decide.mutate({ l, s: 'REJECTED' })}>Reject</Button></div> },
        ]} />
      </Card>}
      {can(P.STAFF_ATTENDANCE) && <Card title="Attendance correction requests (forgot to check in, wrong time...)">
        <DataTable rows={corr} loading={!corr} rowKey={(r) => r.id} empty={<p className="p-6 text-center text-sm text-slate-500">No correction requests</p>} columns={[
          { header: 'Staff', cell: (r) => <span className="font-medium">{r.staffName}</span> },
          { header: 'Date', cell: (r) => fmtDate(r.date) },
          { header: 'Requested', cell: (r) => <div><span className={cn('rounded px-1.5 py-0.5 text-xs font-semibold', ATT_STYLE[r.requestedStatus].cls)}>{ATT_STYLE[r.requestedStatus].label}</span>{r.checkIn && <p className="mt-0.5 text-xs text-slate-500">{fmtTime(r.checkIn)} - {fmtTime(r.checkOut)}</p>}</div> },
          { header: 'Reason', cell: (r) => <span className="text-xs">{r.reason}</span> },
          { header: 'Status', cell: (r) => <div><Badge tone={tone(r.status)}>{titleCase(r.status)}</Badge>{r.decidedBy && <p className="text-[11px] text-slate-500">by {r.decidedBy}</p>}</div> },
          { header: '', align: 'right', cell: (r) => r.status === 'PENDING' && <div className="flex justify-end gap-1"><Button size="sm" variant="success" onClick={() => decideC.mutate({ r, s: 'APPROVED' })}>Approve</Button><Button size="sm" variant="ghost" className="text-red-600" onClick={() => decideC.mutate({ r, s: 'REJECTED' })}>Reject</Button></div> },
        ]} />
      </Card>}
    </div>
  );
}
