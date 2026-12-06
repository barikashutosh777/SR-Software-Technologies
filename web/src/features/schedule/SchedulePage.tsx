import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarPlus, ClipboardCheck, Pencil, Plus, Repeat, Trash2, UserRoundCog, Undo2, X, CalendarX, PartyPopper } from 'lucide-react';
import { scheduleApi } from '@/api/schedule';
import { academicApi } from '@/api/academic';
import { staffApi } from '@/api/staff';
import { useAuth } from '@/auth/AuthProvider';
import { Badge, Button, Card, ConfirmDialog, DataTable, DatePicker, EmptyState, Input, MonthGrid, PageHeader, Select, Spinner, Tabs, useToast } from '@/components/ui';
import { P } from '@/lib/permissions';
import { fmtDate, parseDate, toISODate } from '@/lib/format';
import { DAY_NAMES, fmtRange, fmtTime, nowHHmm, toMinutes } from '@/lib/time';
import { apiErrorMessage } from '@/lib/http';
import { cn } from '@/lib/utils';
import type { ClassSession, Holiday, OverrideType, TimetableSlot } from '@/types';
import { OverrideModal, SlotModal, invalidateSchedule } from './ScheduleModals';
import { SessionAttendanceModal } from './SessionAttendanceModal';

type Tab = 'calendar' | 'timetable' | 'holidays';
const STATUS_TONE = { SCHEDULED: 'blue', CANCELLED: 'red', EXTRA: 'purple', RESCHEDULED: 'yellow' } as const;

export function SchedulePage() {
  const { can } = useAuth();
  const [tab, setTab] = useState<Tab>('calendar');
  return (
    <div>
      <PageHeader title="Timetable & calendar" subtitle="Class timings for every day, date-wise changes (cancel, reschedule, substitute, extra class), holidays, and class-wise attendance." />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'calendar', label: 'Calendar' }, { value: 'timetable', label: 'Weekly timetable' }, { value: 'holidays', label: 'Holidays & events' }]} />
      {tab === 'calendar' && <CalendarTab manage={can(P.ACADEMIC_MANAGE)} />}
      {tab === 'timetable' && <TimetableTab manage={can(P.ACADEMIC_MANAGE)} />}
      {tab === 'holidays' && <HolidaysTab manage={can(P.ACADEMIC_MANAGE)} />}
    </div>
  );
}

function useFilters() {
  const { hasModule } = useAuth();
  const { data: classes } = useQuery({ queryKey: ['classes'], queryFn: academicApi.classes });
  const { data: staff } = useQuery({ queryKey: ['staff', 'ACTIVE'], queryFn: () => staffApi.list({ status: 'ACTIVE' }), enabled: hasModule('STAFF') });
  return { classes: classes ?? [], teachers: (staff ?? []).filter((s) => s.staffType === 'TEACHING') };
}

function CalendarTab({ manage }: { manage: boolean }) {
  const qc = useQueryClient(); const toast = useToast(); const { user } = useAuth();
  const { classes, teachers } = useFilters();
  const [date, setDate] = useState(toISODate());
  const [month, setMonth] = useState(toISODate().slice(0, 8) + '01');
  const [classId, setClassId] = useState(''); const [staffId, setStaffId] = useState('');
  const [att, setAtt] = useState<ClassSession | null>(null);
  const [ov, setOv] = useState<{ type: OverrideType; session?: ClassSession } | null>(null);
  const from = month; const last = (() => { const d = parseDate(month); return toISODate(new Date(d.getFullYear(), d.getMonth() + 1, 0)); })();
  const { data: sessions, isLoading } = useQuery({ queryKey: ['sessions', from, last, classId, staffId], queryFn: () => scheduleApi.sessions({ from, to: last, classId: classId || undefined, staffId: staffId || undefined }) });
  const { data: hols } = useQuery({ queryKey: ['holidays'], queryFn: () => scheduleApi.holidays() });
  const holidayMap = useMemo(() => Object.fromEntries((hols ?? []).filter((h) => h.type === 'HOLIDAY').map((h) => [h.date, h.name])), [hols]);
  const events = (hols ?? []).filter((h) => h.type === 'EVENT' && h.date === date);
  const markers = useMemo(() => {
    const m: Record<string, { color: string; title?: string }[]> = {};
    (sessions ?? []).forEach((s) => { if (s.status === 'CANCELLED') return; (m[s.date] ??= []); if (m[s.date]!.length < 3) m[s.date]!.push({ color: s.status === 'EXTRA' ? '#8B5CF6' : s.conducted ? '#10B981' : '#3B82F6' }); });
    (hols ?? []).filter((h) => h.type === 'EVENT').forEach((h) => (m[h.date] ??= []).push({ color: '#F59E0B', title: h.name }));
    return m;
  }, [sessions, hols]);
  const day = (sessions ?? []).filter((s) => s.date === date);
  const undo = useMutation({ mutationFn: (id: string) => scheduleApi.removeOverride(id), onSuccess: () => { invalidateSchedule(qc); toast.success('Change undone'); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  const today = toISODate(); const now = toMinutes(nowHHmm())!;
  const canTake = (s: ClassSession) => s.status !== 'CANCELLED' && (s.date < today || (s.date === today && now >= toMinutes(s.startTime)! - 15));

  return (
    <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
      <div className="space-y-3">
        <Card className="p-3"><MonthGrid value={date} onChange={setDate} onMonthChange={setMonth} markers={markers} holidays={holidayMap} weeklyOff={user?.institution?.settings.weeklyOff} className="w-full" /></Card>
        <Card className="space-y-2 p-3">
          <Select aria-label="Class" value={classId} onChange={(e) => setClassId(e.target.value)} placeholder="All classes" options={classes.map((c) => ({ value: c.id, label: c.name }))} />
          {teachers.length > 0 && <Select aria-label="Teacher" value={staffId} onChange={(e) => setStaffId(e.target.value)} placeholder="All teachers" options={[...teachers.filter((t) => t.id === user?.staffId).map((t) => ({ value: t.id, label: 'My classes' })), ...teachers.filter((t) => t.id !== user?.staffId).map((t) => ({ value: t.id, label: t.name }))]} />}
          <div className="flex flex-wrap gap-3 pt-1 text-[11px] text-slate-500"><span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-blue-500" />Scheduled</span><span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-green-500" />Attendance taken</span><span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-violet-500" />Extra</span><span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-amber-500" />Event</span><span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-red-500" />Holiday</span></div>
        </Card>
      </div>
      <Card title={<span>{parseDate(date).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}{date === today && <Badge tone="green"> Today</Badge>}{date > today && <Badge tone="blue"> Upcoming</Badge>}</span>}
        actions={manage && <Button size="sm" onClick={() => setOv({ type: 'EXTRA' })} disabled={date < today}><CalendarPlus className="h-3.5 w-3.5" />Add extra class</Button>}>
        {holidayMap[date] && <p className="m-4 mb-0 flex items-center gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-700"><CalendarX className="h-4 w-4" />Holiday: <b>{holidayMap[date]}</b>. Regular classes are cancelled automatically.</p>}
        {events.map((e) => <p key={e.id} className="m-4 mb-0 flex items-center gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-800"><PartyPopper className="h-4 w-4" />Event: <b>{e.name}</b></p>)}
        {isLoading ? <Spinner /> : !day.length ? <EmptyState title="No classes on this day" message={manage ? 'Add classes in the Weekly timetable tab, or add an extra class for this date.' : undefined} /> : (
          <ol className="divide-y divide-slate-100">
            {day.map((s) => (
              <li key={s.key} className={cn('flex flex-wrap items-start gap-4 p-4', s.status === 'CANCELLED' && 'bg-slate-50 opacity-70')}>
                <div className="w-28 shrink-0"><p className={cn('font-semibold', s.status === 'CANCELLED' && 'line-through')}>{fmtTime(s.startTime)}</p><p className="text-xs text-slate-500">to {fmtTime(s.endTime)}</p></div>
                <div className="min-w-[200px] flex-1">
                  <p className="font-medium">{s.className}{s.sectionName ? ` (${s.sectionName})` : ''}{s.subjectName ? ` · ${s.subjectName}` : ''}</p>
                  <p className="text-xs text-slate-500">{s.staffName ?? 'No teacher'}{s.substitute && <b className="text-amber-600"> (substitute)</b>}{s.room ? ` · ${s.room}` : ''}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <Badge tone={STATUS_TONE[s.status]}>{s.status === 'SCHEDULED' ? 'Scheduled' : s.status === 'EXTRA' ? 'Extra class' : s.status === 'RESCHEDULED' ? 'Rescheduled' : 'Cancelled'}</Badge>
                    {s.note && <span className="text-xs text-slate-500">{s.note}</span>}
                    {s.conducted && <Badge tone={s.conducted.lateMinutes ? 'yellow' : 'green'}>Taken: {s.conducted.present}/{s.conducted.total} present · started {fmtTime(s.conducted.at)}{s.conducted.lateMinutes ? ` (${s.conducted.lateMinutes} min late)` : ''}</Badge>}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1">
                  {canTake(s) && <Button size="sm" variant={s.conducted ? 'secondary' : 'primary'} onClick={() => setAtt(s)}><ClipboardCheck className="h-3.5 w-3.5" />{s.conducted ? 'Edit attendance' : 'Take attendance'}</Button>}
                  {manage && s.date >= today && s.status !== 'CANCELLED' && s.slotId && <>
                    <Button size="sm" variant="ghost" onClick={() => setOv({ type: 'RESCHEDULE', session: s })} title="Reschedule"><Repeat className="h-3.5 w-3.5" /></Button>
                    <Button size="sm" variant="ghost" onClick={() => setOv({ type: 'SUBSTITUTE', session: s })} title="Substitute teacher"><UserRoundCog className="h-3.5 w-3.5" /></Button>
                    <Button size="sm" variant="ghost" className="text-red-600" onClick={() => setOv({ type: 'CANCEL', session: s })} title="Cancel this class"><X className="h-3.5 w-3.5" /></Button>
                  </>}
                  {manage && s.overrideId && !s.conducted && <Button size="sm" variant="ghost" onClick={() => undo.mutate(s.overrideId!)} title={s.status === 'EXTRA' ? 'Remove extra class' : 'Undo change'}><Undo2 className="h-3.5 w-3.5" /></Button>}
                </div>
              </li>
            ))}
          </ol>
        )}
      </Card>
      {att && <SessionAttendanceModal session={att} onClose={() => setAtt(null)} />}
      {ov && <OverrideModal type={ov.type} session={ov.session} date={date < today ? today : date} onClose={() => setOv(null)} />}
    </div>
  );
}

function TimetableTab({ manage }: { manage: boolean }) {
  const qc = useQueryClient(); const toast = useToast(); const { user } = useAuth();
  const { classes, teachers } = useFilters();
  const [classId, setClassId] = useState(''); const [staffId, setStaffId] = useState('');
  const [edit, setEdit] = useState<{ slot?: TimetableSlot; day?: number } | null>(null);
  const [del, setDel] = useState<TimetableSlot | null>(null);
  const { data, isLoading } = useQuery({ queryKey: ['timetable', classId, staffId], queryFn: () => scheduleApi.timetable({ classId: classId || undefined, staffId: staffId || undefined }) });
  const remove = useMutation({ mutationFn: (id: string) => scheduleApi.deleteSlot(id), onSuccess: () => { invalidateSchedule(qc); setDel(null); toast.success('Removed from timetable'); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  const off = user?.institution?.settings.weeklyOff ?? [0];
  const days = [1, 2, 3, 4, 5, 6, 0].filter((d) => !off.includes(d) || (data ?? []).some((s) => s.dayOfWeek === d));
  return (
    <Card title={<div className="flex flex-wrap gap-2 font-normal"><Select aria-label="Class" value={classId} onChange={(e) => setClassId(e.target.value)} placeholder="All classes" options={classes.map((c) => ({ value: c.id, label: c.name }))} />{teachers.length > 0 && <Select aria-label="Teacher" value={staffId} onChange={(e) => setStaffId(e.target.value)} placeholder="All teachers" options={teachers.map((t) => ({ value: t.id, label: t.name }))} />}</div>}
      actions={manage && <Button size="sm" onClick={() => setEdit({ day: 1 })}><Plus className="h-3.5 w-3.5" />Add class timing</Button>}>
      {isLoading ? <Spinner /> : (
        <div className="grid gap-3 overflow-x-auto p-3 md:grid-cols-3 xl:grid-cols-6">
          {days.map((d) => {
            const list = (data ?? []).filter((s) => s.dayOfWeek === d);
            return (
              <div key={d} className="min-w-[180px] rounded-xl bg-slate-50 p-2">
                <div className="mb-2 flex items-center justify-between px-1"><p className="text-sm font-semibold">{DAY_NAMES[d]}</p><span className="text-xs text-slate-500">{list.length}</span></div>
                <div className="space-y-2">
                  {list.map((s) => (
                    <div key={s.id} className="group rounded-lg border-l-4 border-brand bg-white p-2 text-xs shadow-sm">
                      <p className="font-semibold">{fmtRange(s.startTime, s.endTime)}</p>
                      <p className="mt-0.5 font-medium text-slate-800">{s.className}{s.sectionName ? ` (${s.sectionName})` : ''}</p>
                      <p className="text-slate-500">{s.subjectName ?? 'General'}{s.room ? ` · ${s.room}` : ''}</p>
                      <p className="text-slate-500">{s.staffName ?? 'No teacher'}</p>
                      {(s.effectiveFrom || s.effectiveTo) && <p className="text-[10px] text-slate-400">{s.effectiveFrom ? `from ${fmtDate(s.effectiveFrom)}` : ''} {s.effectiveTo ? `until ${fmtDate(s.effectiveTo)}` : ''}</p>}
                      {manage && <div className="mt-1 flex gap-1"><button className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" onClick={() => setEdit({ slot: s })} aria-label="Edit"><Pencil className="h-3 w-3" /></button><button className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600" onClick={() => setDel(s)} aria-label="Delete"><Trash2 className="h-3 w-3" /></button></div>}
                    </div>
                  ))}
                  {manage && <button onClick={() => setEdit({ day: d })} className="w-full rounded-lg border border-dashed border-slate-300 py-1.5 text-xs text-slate-500 hover:border-brand hover:text-brand">+ Add</button>}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {edit && <SlotModal slot={edit.slot} defaults={{ dayOfWeek: edit.day, classId: classId || undefined, staffId: staffId || undefined }} onClose={() => setEdit(null)} />}
      <ConfirmDialog open={!!del} title="Remove class timing" message={`Remove ${del?.className} ${del ? fmtRange(del.startTime, del.endTime) : ''} on ${del ? DAY_NAMES[del.dayOfWeek] : ''}s? Attendance already taken is kept.`} loading={remove.isPending} onClose={() => setDel(null)} onConfirm={() => del && remove.mutate(del.id)} />
    </Card>
  );
}

function HolidaysTab({ manage }: { manage: boolean }) {
  const qc = useQueryClient(); const toast = useToast();
  const { data, isLoading } = useQuery({ queryKey: ['holidays'], queryFn: () => scheduleApi.holidays() });
  const [f, setF] = useState<Partial<Holiday>>({ date: toISODate(), name: '', type: 'HOLIDAY' });
  const [del, setDel] = useState<Holiday | null>(null);
  const save = useMutation({ mutationFn: () => scheduleApi.saveHoliday(f), onSuccess: () => { invalidateSchedule(qc); ['staffAtt', 'staffMonth', 'trackSheet'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })); setF({ date: f.date, name: '', type: 'HOLIDAY' }); toast.success('Saved'); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  const remove = useMutation({ mutationFn: (id: string) => scheduleApi.deleteHoliday(id), onSuccess: () => { invalidateSchedule(qc); setDel(null); } });
  const today = toISODate();
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
      <Card title="Holidays & events">
        <DataTable rows={data} loading={isLoading} rowKey={(h) => h.id} rowClass={(h) => (h.date < today ? 'opacity-60' : '')} columns={[
          { header: 'Date', cell: (h) => <div><p className="font-medium">{fmtDate(h.date)}</p><p className="text-xs text-slate-500">{parseDate(h.date).toLocaleDateString('en-IN', { weekday: 'long' })}</p></div> },
          { header: 'Name', cell: (h) => h.name },
          { header: 'Type', cell: (h) => <Badge tone={h.type === 'HOLIDAY' ? 'red' : 'yellow'}>{h.type === 'HOLIDAY' ? 'Holiday (closed)' : 'Event'}</Badge> },
          { header: '', cell: (h) => h.date >= today ? <Badge tone="blue">Upcoming</Badge> : null },
          { header: '', align: 'right', cell: (h) => manage && <Button size="sm" variant="ghost" className="text-red-600" onClick={() => setDel(h)} aria-label="Delete"><Trash2 className="h-3.5 w-3.5" /></Button> },
        ]} />
      </Card>
      {manage && <Card title="Add holiday or event" className="h-fit">
        <div className="space-y-3 p-4">
          <DatePicker label="Date" value={f.date ?? ''} onChange={(d) => setF({ ...f, date: d })} />
          <Input label="Name" maxLength={80} value={f.name ?? ''} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Durga Puja, Annual Day" />
          <Select label="Type" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as Holiday['type'] })} options={[{ value: 'HOLIDAY', label: 'Holiday: closed, classes cancelled, paid for staff' }, { value: 'EVENT', label: 'Event: shown on calendar only' }]} />
          <Button className="w-full" disabled={!f.name?.trim()} loading={save.isPending} onClick={() => save.mutate()}><Plus className="h-4 w-4" />Add</Button>
        </div>
      </Card>}
      <ConfirmDialog open={!!del} title="Remove holiday" message={`Remove "${del?.name}" on ${fmtDate(del?.date)}?`} loading={remove.isPending} onClose={() => setDel(null)} onConfirm={() => del && remove.mutate(del.id)} />
    </div>
  );
}
