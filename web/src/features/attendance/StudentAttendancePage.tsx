import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, CalendarX, CheckCircle2, ChevronRight, CircleDashed, Clock, Download, Printer, Search, UserX, Users } from 'lucide-react';
import { studentAttendanceApi } from '@/api/attendance';
import { scheduleApi } from '@/api/schedule';
import { useAuth } from '@/auth/AuthProvider';
import { ContactButtons } from '@/components/ContactButtons';
import { Badge, Button, Card, DataTable, EmptyState, PageHeader, Spinner, Tabs } from '@/components/ui';
import { fmtDate, toISODate } from '@/lib/format';
import { cn, exportCsv } from '@/lib/utils';
import type { AttendanceGroup } from '@/types';
import { AttendanceBar, DateNav, markedTime, pctColor, weekdayLong } from './attendanceUi';

type Filter = 'ALL' | 'PENDING' | 'DONE';
const groupState = (g: AttendanceGroup) => (!g.total ? 'EMPTY' : g.marked >= g.total ? 'DONE' : g.marked > 0 ? 'PARTLY' : 'PENDING');
const groupLink = (g: AttendanceGroup, date: string) => `/app/attendance/class/${g.classId}?${new URLSearchParams({ ...(g.sectionId ? { section: g.sectionId } : {}), date }).toString()}`;

/** Start here: every class (and section) as a card for the chosen day. Tap a card to mark that class. */
export function StudentAttendancePage() {
  const [params, setParams] = useSearchParams(); const nav = useNavigate(); const { user } = useAuth();
  const date = params.get('date') ?? toISODate();
  const setDate = (d: string) => setParams((p) => { p.set('date', d); return p; }, { replace: true });
  const [tab, setTab] = useState<'classes' | 'report'>('classes');
  const [filter, setFilter] = useState<Filter>('ALL');
  const [q, setQ] = useState('');
  const { data, isLoading } = useQuery({ queryKey: ['studentAtt', 'overview', date], queryFn: () => studentAttendanceApi.overview(date) });
  const { data: hols } = useQuery({ queryKey: ['holidays'], queryFn: () => scheduleApi.holidays() });
  const holidayMap = useMemo(() => Object.fromEntries((hols ?? []).filter((h) => h.type === 'HOLIDAY').map((h) => [h.date, h.name])), [hols]);

  const groups = (data?.groups ?? []).filter((g) => {
    const st = groupState(g);
    if (filter === 'PENDING' && (st === 'DONE' || st === 'EMPTY')) return false;
    if (filter === 'DONE' && st !== 'DONE') return false;
    return !q || `${g.className} ${g.sectionName ?? ''}`.toLowerCase().includes(q.toLowerCase());
  }).sort((a, b) => Number(!a.total) - Number(!b.total)); // empty sections last
  const t = data?.totals;
  const presentPct = t?.marked ? Math.round(((t.present + t.late) / t.marked) * 100) : null;
  const off = data?.holiday || data?.weeklyOff;
  const inst = user?.institution?.name ?? '';

  return (
    <div className="space-y-5">
      <PageHeader title="Student attendance" subtitle="Pick a day, then tap a class to mark attendance, manage its students or see its report."
        actions={<Link to="/app/schedule"><Button variant="secondary"><CalendarDays className="h-4 w-4" />Period-wise (timetable)</Button></Link>} />

      <div className="card flex flex-wrap items-center justify-between gap-3 p-3">
        <DateNav date={date} onChange={setDate} holidays={holidayMap} />
        <p className="text-sm font-medium text-slate-700">{weekdayLong(date)}{date === toISODate() && <Badge tone="green"> Today</Badge>}</p>
      </div>

      {off && <div className="flex items-center gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-700"><CalendarX className="h-4 w-4 shrink-0" />{data?.holiday ? <>Holiday: <b>{data.holiday}</b>. Attendance is not needed.</> : 'Weekly off day. Attendance is not needed.'}</div>}

      {t && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile icon={CheckCircle2} tone="green" label="Classes done" value={`${t.classesMarked} / ${t.classes}`} sub={t.classesPartly ? `${t.classesPartly} partly marked` : t.classesMarked === t.classes ? 'All classes marked' : `${t.classes - t.classesMarked} to go`} />
          <Tile icon={Users} tone="brand" label="Present" value={presentPct === null ? '-' : `${presentPct}%`} sub={`${t.present + t.late} of ${t.marked} marked`} />
          <Tile icon={UserX} tone="red" label="Absent / leave" value={`${t.absent} / ${t.leave}`} sub={t.late ? `${t.late} came late` : 'No late arrivals'} />
          <Tile icon={CircleDashed} tone="yellow" label="Not marked" value={t.students - t.marked} sub={`of ${t.students} students`} />
        </div>
      )}

      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'classes', label: 'Classes' }, { value: 'report', label: 'Day report', count: data?.absentees.length || undefined }]} />

      {isLoading || !data ? <Spinner /> : tab === 'classes' ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1 sm:max-w-xs"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input className="input pl-9" placeholder="Find a class" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find a class" /></div>
            <div className="inline-flex rounded-lg bg-slate-100 p-1" role="radiogroup" aria-label="Show">
              {([['ALL', 'All'], ['PENDING', 'Not marked'], ['DONE', 'Marked']] as [Filter, string][]).map(([v, l]) => <button key={v} role="radio" aria-checked={filter === v} onClick={() => setFilter(v)} className={cn('rounded-md px-3 py-1.5 text-sm font-medium', filter === v ? 'bg-white shadow text-slate-900' : 'text-slate-500')}>{l}</button>)}
            </div>
          </div>
          {!groups.length ? <EmptyState title={filter === 'PENDING' ? 'Every class is marked' : 'No classes'} message={filter === 'PENDING' ? 'Nothing left to mark for this day.' : 'Add classes in Classes & Subjects.'} /> : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {groups.map((g) => {
                const st = groupState(g);
                if (st === 'EMPTY') return (
                  <button key={`${g.classId}_${g.sectionId}`} onClick={() => nav(`${groupLink(g, date)}&tab=students`)} className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-slate-300 px-4 py-3 text-left text-sm text-slate-500 hover:border-brand hover:text-brand">
                    <span><b className="font-medium text-slate-700">{g.className}</b>{g.sectionName ? ` · Section ${g.sectionName}` : ''} · no students</span><span className="text-xs font-semibold">Add students</span>
                  </button>
                );
                return (
                  <button key={`${g.classId}_${g.sectionId}`} onClick={() => nav(groupLink(g, date))} className={cn('card group flex flex-col gap-3 border-l-4 p-4 text-left transition hover:shadow-md active:scale-[0.99]', st === 'DONE' ? 'border-l-green-500' : st === 'PARTLY' ? 'border-l-amber-400' : 'border-l-slate-300')}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-base font-semibold text-slate-900">{g.className}</p>
                        <p className="text-xs text-slate-500">{g.sectionName ? `Section ${g.sectionName} · ` : ''}{g.total} student{g.total === 1 ? '' : 's'}</p>
                      </div>
                      {st === 'DONE' ? <Badge tone="green">Marked</Badge> : st === 'PARTLY' ? <Badge tone="yellow">{g.marked}/{g.total} marked</Badge> : <Badge tone="slate">Not marked</Badge>}
                    </div>
                    {g.marked > 0 ? (
                      <div>
                        <div className="mb-1.5 flex items-baseline justify-between text-sm"><span><b className="text-slate-900">{g.present + g.late}</b> <span className="text-slate-500">present</span>{g.absent > 0 && <> · <b className="text-red-600">{g.absent}</b> <span className="text-slate-500">absent</span></>}{g.leave > 0 && <> · <b className="text-blue-600">{g.leave}</b> <span className="text-slate-500">leave</span></>}</span><span className={cn('font-semibold', pctColor(g.percent))}>{g.percent}%</span></div>
                        <AttendanceBar s={g} />
                      </div>
                    ) : <div className="h-[34px] rounded-lg border border-dashed border-slate-200 text-center text-xs leading-[34px] text-slate-400">{off ? 'Holiday' : 'Waiting to be marked'}</div>}
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span className="flex items-center gap-1 truncate">{g.markedBy ? <><Clock className="h-3 w-3" />{g.markedBy} · {markedTime(g.markedAt)}</> : ' '}</span>
                      <span className="flex items-center gap-0.5 font-semibold text-brand">{st === 'DONE' ? 'Open' : 'Mark now'}<ChevronRight className="h-4 w-4 transition group-hover:translate-x-0.5" /></span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <div className="space-y-4">
          <Card title={`Class-wise report · ${fmtDate(date)}`} actions={<><Button size="sm" variant="secondary" onClick={() => exportCsv(`attendance-${date}.csv`, data.groups.filter((g) => g.total), [{ header: 'Class', value: (g) => g.className }, { header: 'Section', value: (g) => g.sectionName }, { header: 'Students', value: (g) => g.total }, { header: 'Marked', value: (g) => g.marked }, { header: 'Present', value: (g) => g.present }, { header: 'Late', value: (g) => g.late }, { header: 'Absent', value: (g) => g.absent }, { header: 'Leave', value: (g) => g.leave }, { header: '%', value: (g) => g.percent }, { header: 'Marked by', value: (g) => g.markedBy }])}><Download className="h-3.5 w-3.5" />Export</Button><Button size="sm" variant="secondary" onClick={() => window.print()}><Printer className="h-3.5 w-3.5" />Print</Button></>}>
            <DataTable rows={data.groups.filter((g) => g.total)} rowKey={(g) => `${g.classId}_${g.sectionId}`} onRowClick={(g) => nav(groupLink(g, date))} columns={[
              { header: 'Class', cell: (g) => <span className="font-medium">{g.className}{g.sectionName ? ` · ${g.sectionName}` : ''}</span> },
              { header: 'Students', align: 'right', cell: (g) => g.total },
              { header: 'Marked', align: 'right', cell: (g) => g.marked >= g.total ? <span className="text-green-600">All</span> : g.marked ? `${g.marked}` : <span className="text-amber-600">Not yet</span> },
              { header: 'Present', align: 'right', cell: (g) => <span className="text-green-700">{g.present}</span> },
              { header: 'Late', align: 'right', cell: (g) => g.late || '-' },
              { header: 'Absent', align: 'right', cell: (g) => g.absent ? <span className="font-semibold text-red-600">{g.absent}</span> : '-' },
              { header: 'Leave', align: 'right', cell: (g) => g.leave || '-' },
              { header: '%', align: 'right', cell: (g) => <span className={cn('font-semibold', pctColor(g.percent))}>{g.percent === null ? '-' : `${g.percent}%`}</span> },
              { header: 'Marked by', cell: (g) => <span className="text-xs text-slate-500">{g.markedBy ?? '-'}</span> },
            ]} />
          </Card>
          <Card title={`Absent & on leave (${data.absentees.length})`} actions={data.absentees.length > 0 && <Button size="sm" variant="secondary" onClick={() => exportCsv(`absentees-${date}.csv`, data.absentees, [{ header: 'Student', value: (a) => a.name }, { header: 'Admission no', value: (a) => a.admissionNo }, { header: 'Class', value: (a) => a.className }, { header: 'Section', value: (a) => a.sectionName }, { header: 'Status', value: (a) => a.status }, { header: 'Parent', value: (a) => a.guardianName }, { header: 'Phone', value: (a) => a.guardianPhone }])}><Download className="h-3.5 w-3.5" />Export</Button>}>
            <DataTable rows={data.absentees} rowKey={(a) => a.studentId} empty={<p className="p-6 text-center text-sm text-slate-500">{data.totals.marked ? 'Everyone marked is present. 🎉' : 'No attendance marked for this day yet.'}</p>} columns={[
              { header: 'Student', cell: (a) => <Link to={`/app/students/${a.studentId}`} className="font-medium hover:text-brand">{a.name}<p className="text-xs font-normal text-slate-500">{a.admissionNo}</p></Link> },
              { header: 'Class', cell: (a) => `${a.className}${a.sectionName ? ` · ${a.sectionName}` : ''}` },
              { header: 'Status', cell: (a) => <Badge tone={a.status === 'ABSENT' ? 'red' : 'blue'}>{a.status === 'ABSENT' ? 'Absent' : 'Leave'}</Badge> },
              { header: 'Parent', cell: (a) => <span className="text-sm">{a.guardianName ?? '-'}</span> },
              { header: '', cell: (a) => <ContactButtons size="xs" phone={a.guardianPhone} name={a.guardianName} message={`Hello${a.guardianName ? ` ${a.guardianName.split(' ')[0]}` : ''}, ${a.name} (${a.className}${a.sectionName ? ` ${a.sectionName}` : ''}) is marked ${a.status === 'ABSENT' ? 'absent' : 'on leave'} today, ${fmtDate(date)}. Please let us know if anything is wrong. - ${inst}`} /> },
            ]} />
          </Card>
        </div>
      )}
    </div>
  );
}

function Tile({ icon: Icon, label, value, sub, tone }: { icon: typeof Users; label: string; value: React.ReactNode; sub?: string; tone: 'green' | 'brand' | 'red' | 'yellow' }) {
  const c = { green: 'bg-green-100 text-green-700', brand: 'bg-brand-light text-brand', red: 'bg-red-100 text-red-700', yellow: 'bg-amber-100 text-amber-700' }[tone];
  return <div className="card flex items-center gap-3 p-3.5"><div className={cn('rounded-xl p-2.5', c)}><Icon className="h-5 w-5" /></div><div className="min-w-0"><p className="text-xs text-slate-500">{label}</p><p className="text-lg font-bold leading-tight text-slate-900">{value}</p>{sub && <p className="truncate text-[11px] text-slate-500">{sub}</p>}</div></div>;
}
