import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ComposedChart, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowDownRight, ArrowUpRight, BedDouble, CalendarCheck, ChevronLeft, ChevronRight, ClipboardCheck, GraduationCap, IndianRupee, Minus, NotebookPen, UserPlus, type LucideIcon } from 'lucide-react';
import { insightsApi } from '@/api/reports';
import { academicApi } from '@/api/academic';
import { useAuth } from '@/auth/AuthProvider';
import { Badge, Card, DataTable, EmptyState, PageHeader, Select, Spinner, Tabs } from '@/components/ui';
import { fmtDate, money, parseDate, toISODate } from '@/lib/format';
import { fmtRange } from '@/lib/time';
import { cn } from '@/lib/utils';
import type { InsightPeriod, InsightStudentRow } from '@/types';

const C = { brand: 'rgb(var(--brand))', green: '#16A34A', red: '#EF4444', amber: '#F59E0B', blue: '#3B82F6', slate: '#CBD5E1', violet: '#8B5CF6' };
const PERIODS: [InsightPeriod, string][] = [['DAY', 'Day'], ['WEEK', 'Week'], ['MONTH', 'Month'], ['YEAR', 'Year']];
type Tab = 'overview' | 'students' | 'staff' | 'hostel';

function shift(period: InsightPeriod, date: string, n: number) {
  const d = parseDate(date);
  if (period === 'DAY') d.setDate(d.getDate() + n);
  else if (period === 'WEEK') d.setDate(d.getDate() + 7 * n);
  else if (period === 'MONTH') { d.setDate(1); d.setMonth(d.getMonth() + n); }
  else { d.setMonth(0, 1); d.setFullYear(d.getFullYear() + n); }
  return toISODate(d);
}
const pct = (v: number | null | undefined) => (v === null || v === undefined ? '-' : `${Math.round(v)}%`);
const pctTone = (v: number | null | undefined) => (v === null || v === undefined ? 'text-slate-400' : v >= 85 ? 'text-green-600' : v >= 70 ? 'text-amber-600' : 'text-red-600');

/** Change against the previous period: points for %, percent for amounts/counts. */
function Delta({ now, prev, points, invert }: { now: number | null; prev: number | null; points?: boolean; invert?: boolean }) {
  if (now !== null && prev === null) return <span className="text-xs text-slate-400">no data before</span>;
  if (now === null || prev === null || (prev === 0 && now === 0)) return <span className="text-xs text-slate-400">no change</span>;
  if (!points && prev === 0) return <span className={cn('text-xs font-semibold', invert ? 'text-red-600' : 'text-green-600')}>new (none before)</span>;
  const diff = points ? now - prev : prev ? ((now - prev) / prev) * 100 : 100;
  const r = Math.round(diff * 10) / 10;
  if (Math.abs(r) < 0.5) return <span className="inline-flex items-center gap-0.5 text-xs text-slate-500"><Minus className="h-3 w-3" />same as before</span>;
  const good = invert ? r < 0 : r > 0;
  const I = r > 0 ? ArrowUpRight : ArrowDownRight;
  return <span className={cn('inline-flex items-center gap-0.5 text-xs font-semibold', good ? 'text-green-600' : 'text-red-600')}><I className="h-3.5 w-3.5" />{r > 0 ? '+' : ''}{r}{points ? ' pts' : '%'}</span>;
}

function Kpi({ icon: Icon, label, value, sub, delta, tone }: { icon: LucideIcon; label: string; value: ReactNode; sub?: ReactNode; delta?: ReactNode; tone: string }) {
  return (
    <div className="card p-4">
      <div className="flex items-center justify-between"><p className="text-xs font-medium text-slate-500">{label}</p><span className={cn('rounded-lg p-1.5', tone)}><Icon className="h-4 w-4" /></span></div>
      <p className="mt-1 text-2xl font-bold text-slate-900">{value}</p>
      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">{delta}{sub && <span className="truncate">{sub}</span>}</div>
    </div>
  );
}

function ChartCard({ title, children, h = 'h-64', actions }: { title: string; children: ReactNode; h?: string; actions?: ReactNode }) {
  return <Card title={title} actions={actions}><div className={cn('p-3', h)}>{children}</div></Card>;
}
const axis = { tick: { fontSize: 11 }, axisLine: false, tickLine: false } as const;

function StudentList({ rows, metric, empty }: { rows: InsightStudentRow[]; metric: 'test' | 'att'; empty: string }) {
  if (!rows.length) return <p className="p-4 text-sm text-slate-500">{empty}</p>;
  return (
    <ul className="divide-y divide-slate-100">
      {rows.map((r) => (
        <li key={r.studentId} className="flex items-center gap-3 px-4 py-2.5">
          <div className="min-w-0 flex-1"><Link to={`/app/students/${r.studentId}`} className="block truncate text-sm font-medium hover:text-brand">{r.name}</Link><p className="text-xs text-slate-500">{r.className}{metric === 'att' ? ` · ${r.absent} absent of ${r.daysMarked} days` : ` · ${r.testsTaken} test${r.testsTaken === 1 ? '' : 's'}`}</p></div>
          <span className={cn('text-sm font-bold', pctTone(metric === 'test' ? r.testAverage : r.attendance))}>{pct(metric === 'test' ? r.testAverage : r.attendance)}</span>
        </li>
      ))}
    </ul>
  );
}

/** One wide view of the institution for a day, week, month or year, compared with the period before. */
export function InsightsPage() {
  const { user } = useAuth();
  const [period, setPeriod] = useState<InsightPeriod>('WEEK');
  const [date, setDate] = useState(toISODate());
  const [classId, setClassId] = useState('');
  const [tab, setTab] = useState<Tab>('overview');
  const { data: classes } = useQuery({ queryKey: ['classes'], queryFn: academicApi.classes });
  const { data, isLoading, isFetching } = useQuery({ queryKey: ['insights', period, date, classId], queryFn: () => insightsApi.get({ period, date, classId: classId || undefined }), placeholderData: keepPreviousData });

  const today = toISODate();
  const nextDisabled = !!data && data.from > today;
  const prevLabel = { DAY: 'yesterday', WEEK: 'last week', MONTH: 'last month', YEAR: 'last year' }[period];
  const nowLabel = { DAY: 'Today', WEEK: 'This week', MONTH: 'This month', YEAR: 'This year' }[period];

  const header = (
    <div className="card z-10 flex flex-wrap items-center gap-3 p-3 sm:sticky sm:top-0">
      <div className="inline-flex rounded-lg bg-slate-100 p-1" role="radiogroup" aria-label="Period">
        {PERIODS.map(([v, l]) => <button key={v} role="radio" aria-checked={period === v} onClick={() => setPeriod(v)} className={cn('rounded-md px-3.5 py-1.5 text-sm font-semibold transition', period === v ? 'bg-white text-slate-900 shadow' : 'text-slate-500 hover:text-slate-700')}>{l}</button>)}
      </div>
      <div className="flex items-center gap-1.5">
        <button onClick={() => setDate(shift(period, date, -1))} className="rounded-lg p-2 ring-1 ring-slate-300 hover:bg-slate-50" aria-label="Previous period"><ChevronLeft className="h-4 w-4" /></button>
        <p className="min-w-[10rem] text-center text-sm font-semibold text-slate-800">{data?.label ?? ''}</p>
        <button onClick={() => setDate(shift(period, date, 1))} disabled={nextDisabled} className="rounded-lg p-2 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-40" aria-label="Next period"><ChevronRight className="h-4 w-4" /></button>
        {!data?.isCurrent && <button onClick={() => setDate(today)} className="ml-1 text-sm font-medium text-brand hover:underline">{nowLabel}</button>}
      </div>
      <div className="flex-1" />
      <Select aria-label="Class" value={classId} onChange={(e) => setClassId(e.target.value)} placeholder="All classes" options={(classes ?? []).map((c) => ({ value: c.id, label: c.name }))} wrapClass="w-full sm:w-48" />
      {isFetching && <span className="text-xs text-slate-400">updating…</span>}
    </div>
  );

  if (isLoading || !data) return <div className="space-y-4"><PageHeader title="Insights" />{header}<Spinner /></div>;
  const k = data.kpis; const p = data.prev; const s = data.students; const st = data.staff; const h = data.hostel;
  const tabs: { value: Tab; label: string }[] = [{ value: 'overview', label: 'Overview' }, ...(s ? [{ value: 'students' as Tab, label: 'Students & classes' }] : []), ...(st ? [{ value: 'staff' as Tab, label: 'Teachers & staff' }] : []), ...(h ? [{ value: 'hostel' as Tab, label: 'Hostel' }] : [])];
  const dayNote = period === 'DAY' ? 'Charts show the 7 days up to this day.' : undefined;

  return (
    <div className="space-y-5">
      <PageHeader title="Insights" subtitle={`${user?.institution?.name ?? ''} at a glance: classes, attendance, tests, fees, staff and hostel. ${data.isCurrent && period !== 'DAY' ? `Arrows compare with the same days of ${prevLabel} (${fmtDate(data.prevFrom)} to ${fmtDate(data.prevTo)}).` : `Arrows compare with ${prevLabel}.`}`} />
      {header}

      {/* headline numbers */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-[repeat(auto-fit,minmax(138px,1fr))]">
        {s && <Kpi icon={ClipboardCheck} tone="bg-green-100 text-green-700" label="Student attendance" value={pct(k.studentAttendance)} delta={<Delta now={k.studentAttendance} prev={p.studentAttendance} points />} sub={`${k.absences} absences`} />}
        {s && <Kpi icon={CalendarCheck} tone="bg-brand-light text-brand" label="Classes held" value={<>{k.classesHeld}<span className="text-sm font-medium text-slate-400"> / {k.classesScheduled}</span></>} delta={<Delta now={k.classesHeld} prev={p.classesHeld} />} sub={k.classesCancelled ? `${k.classesCancelled} cancelled` : undefined} />}
        {s && <Kpi icon={NotebookPen} tone="bg-violet-100 text-violet-700" label="Test average" value={pct(k.testAverage)} delta={<Delta now={k.testAverage} prev={p.testAverage} points />} sub={`${k.tests} test${k.tests === 1 ? '' : 's'}${k.upcomingTests ? ` · ${k.upcomingTests} upcoming` : ''}`} />}
        {s && <Kpi icon={UserPlus} tone="bg-sky-100 text-sky-700" label="New admissions" value={k.admissions} delta={<Delta now={k.admissions} prev={p.admissions} />} />}
        {s?.showFees && <Kpi icon={IndianRupee} tone="bg-emerald-100 text-emerald-700" label="Fees collected" value={money(k.feesCollected)} delta={<Delta now={k.feesCollected} prev={p.feesCollected} />} />}
        {st && <Kpi icon={GraduationCap} tone="bg-amber-100 text-amber-700" label="Staff attendance" value={pct(k.staffAttendance)} delta={<Delta now={k.staffAttendance} prev={p.staffAttendance} points />} sub={`${k.staffLate} late marks`} />}
        {h && <Kpi icon={BedDouble} tone="bg-pink-100 text-pink-700" label="Hostel beds used" value={pct(h.totals.beds ? (h.totals.occupiedNow / h.totals.beds) * 100 : null)} sub={`${h.totals.occupiedNow}/${h.totals.beds} now · ${h.totals.checkIns} check-ins`} />}
      </div>

      <Tabs value={tab} onChange={setTab} tabs={tabs} />

      {tab === 'overview' && (
        <div className="grid gap-4 lg:grid-cols-2">
          {s && <ChartCard title="Attendance %">
            <ResponsiveContainer><LineChart data={s.series.map((x, i) => ({ ...x, staff: st?.series[i]?.attendance ?? null }))} margin={{ left: -18, right: 8 }}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" /><XAxis dataKey="label" {...axis} /><YAxis domain={[0, 100]} unit="%" {...axis} /><Tooltip formatter={(v) => (v === null ? '-' : `${v}%`)} /><Legend wrapperStyle={{ fontSize: 12 }} /><Line type="monotone" dataKey="attendance" name="Students" stroke={C.brand} strokeWidth={2.5} dot={{ r: 3 }} connectNulls />{st && <Line type="monotone" dataKey="staff" name="Staff" stroke={C.amber} strokeWidth={2} dot={{ r: 2 }} connectNulls />}</LineChart></ResponsiveContainer>
          </ChartCard>}
          {s && <ChartCard title="Classes (timetable)">
            <ResponsiveContainer><BarChart data={s.series} margin={{ left: -18, right: 8 }}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" /><XAxis dataKey="label" {...axis} /><YAxis allowDecimals={false} {...axis} /><Tooltip cursor={{ fill: '#f1f5f9' }} /><Legend wrapperStyle={{ fontSize: 12 }} /><Bar dataKey="held" name="Held" stackId="a" fill={C.green} /><Bar dataKey="notTaken" name="Attendance not taken" stackId="a" fill={C.amber} /><Bar dataKey="upcoming" name="Upcoming" stackId="a" fill={C.slate} /><Bar dataKey="cancelled" name="Cancelled" stackId="a" fill={C.red} radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer>
          </ChartCard>}
          {s && <ChartCard title="Tests & average score">
            <ResponsiveContainer><ComposedChart data={s.series} margin={{ left: -18, right: 8 }}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" /><XAxis dataKey="label" {...axis} /><YAxis yAxisId="n" allowDecimals={false} {...axis} /><YAxis yAxisId="p" orientation="right" domain={[0, 100]} unit="%" {...axis} /><Tooltip /><Legend wrapperStyle={{ fontSize: 12 }} /><Bar yAxisId="n" dataKey="tests" name="Tests" fill={C.violet} radius={[4, 4, 0, 0]} /><Line yAxisId="p" type="monotone" dataKey="testAverage" name="Average %" stroke={C.brand} strokeWidth={2.5} dot={{ r: 3 }} connectNulls /></ComposedChart></ResponsiveContainer>
          </ChartCard>}
          {s && (s.showFees ? <ChartCard title="Fees collected">
            <ResponsiveContainer><BarChart data={s.series} margin={{ left: -6, right: 8 }}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" /><XAxis dataKey="label" {...axis} /><YAxis {...axis} tickFormatter={(v) => `₹${Number(v) >= 1000 ? `${Math.round(Number(v) / 1000)}k` : v}`} width={48} /><Tooltip formatter={(v) => money(Number(v))} cursor={{ fill: '#f1f5f9' }} /><Bar dataKey="fees" name="Collected" fill={C.green} radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer>
          </ChartCard> : <ChartCard title="New admissions"><ResponsiveContainer><BarChart data={s.series} margin={{ left: -18, right: 8 }}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" /><XAxis dataKey="label" {...axis} /><YAxis allowDecimals={false} {...axis} /><Tooltip /><Bar dataKey="admissions" name="Admissions" fill={C.blue} radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></ChartCard>)}
          {h && <ChartCard title="Hostel occupancy %"><ResponsiveContainer><AreaChart data={h.series} margin={{ left: -18, right: 8 }}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" /><XAxis dataKey="label" {...axis} /><YAxis domain={[0, 100]} unit="%" {...axis} /><Tooltip formatter={(v) => (v === null ? '-' : `${v}%`)} /><Area type="monotone" dataKey="occupancy" name="Occupied" stroke="#EC4899" fill="#FBCFE8" connectNulls /></AreaChart></ResponsiveContainer></ChartCard>}
          {s && <Card title="Class by class" className={cn(!h && 'lg:col-span-2')}>
            <DataTable rows={s.byClass.filter((c) => c.students)} rowKey={(c) => c.classId} columns={[
              { header: 'Class', cell: (c) => <Link to={`/app/attendance/class/${c.classId}`} className="font-medium hover:text-brand">{c.className}<p className="text-xs font-normal text-slate-500">{c.students} students</p></Link> },
              { header: 'Attendance', align: 'right', cell: (c) => <span className={cn('font-semibold', pctTone(c.attendance))}>{pct(c.attendance)}</span> },
              { header: 'Classes held', align: 'right', cell: (c) => `${c.held} / ${c.scheduled}` },
              { header: 'Test avg', align: 'right', cell: (c) => <span className={pctTone(c.testAverage)}>{pct(c.testAverage)}</span> },
            ]} />
          </Card>}
          {dayNote && <p className="text-xs text-slate-500 lg:col-span-2">{dayNote}</p>}
        </div>
      )}

      {tab === 'students' && s && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <div className="card p-3"><p className="text-xs text-slate-500">Active students</p><p className="text-xl font-bold">{s.totals.active}</p></div>
            <div className="card p-3"><p className="text-xs text-slate-500">Absent (student-days)</p><p className="text-xl font-bold text-red-600">{s.totals.absent}</p></div>
            <div className="card p-3"><p className="text-xs text-slate-500">Late / leave</p><p className="text-xl font-bold">{s.totals.late} / {s.totals.leave}</p></div>
            {s.outstanding !== null ? <div className="card p-3"><p className="text-xs text-slate-500">Fees outstanding now</p><p className="text-xl font-bold text-red-600">{money(s.outstanding)}</p></div> : <div className="card p-3"><p className="text-xs text-slate-500">Tests in period</p><p className="text-xl font-bold">{s.tests.length}</p></div>}
          </div>
          {period === 'DAY' && (
            <Card title={`Classes on ${fmtDate(data.date)}`} actions={<Link to="/app/schedule" className="text-xs font-medium text-brand hover:underline">Timetable</Link>}>
              <DataTable rows={s.sessions} rowKey={(x) => x.key} empty={<p className="p-6 text-center text-sm text-slate-500">No classes on this day.</p>} columns={[
                { header: 'Time', cell: (x) => <span className={cn('font-medium', x.status === 'CANCELLED' && 'line-through')}>{fmtRange(x.startTime, x.endTime)}</span> },
                { header: 'Class', cell: (x) => `${x.className}${x.sectionName ? ` ${x.sectionName}` : ''}${x.subjectName ? ` · ${x.subjectName}` : ''}` },
                { header: 'Teacher', cell: (x) => x.staffName ?? '-' },
                { header: 'Status', cell: (x) => x.status === 'CANCELLED' ? <Badge tone="red">Cancelled</Badge> : x.conducted ? <Badge tone={x.conducted.lateMinutes ? 'yellow' : 'green'}>Held · {x.conducted.present}/{x.conducted.total}{x.conducted.lateMinutes ? ` · ${x.conducted.lateMinutes}m late` : ''}</Badge> : data.date > toISODate() || (data.date === toISODate()) ? <Badge tone="blue">Scheduled</Badge> : <Badge tone="yellow">Attendance not taken</Badge> },
              ]} />
            </Card>
          )}
          <Card title="Class by class">
            <DataTable rows={s.byClass} rowKey={(c) => c.classId} columns={[
              { header: 'Class', cell: (c) => <Link to={`/app/attendance/class/${c.classId}`} className="font-medium hover:text-brand">{c.className}<p className="text-xs font-normal text-slate-500">{c.students} students</p></Link> },
              { header: 'Attendance', align: 'right', cell: (c) => <span className={cn('font-semibold', pctTone(c.attendance))}>{pct(c.attendance)}</span> },
              { header: 'Absences', align: 'right', cell: (c) => c.absent || '-' },
              { header: 'Held / so far', align: 'right', cell: (c) => `${c.held} / ${c.scheduled}` },
              { header: 'Cancelled', align: 'right', cell: (c) => c.cancelled || '-' },
              { header: 'Upcoming', align: 'right', cell: (c) => c.upcoming || '-' },
              { header: 'Tests', align: 'right', cell: (c) => c.tests },
              { header: 'Test avg', align: 'right', cell: (c) => <span className={cn('font-semibold', pctTone(c.testAverage))}>{pct(c.testAverage)}</span> },
            ]} />
          </Card>
          <div className="grid gap-4 lg:grid-cols-5">
            <Card title={`Tests (${s.tests.length})`} className="lg:col-span-3" actions={<Link to="/app/exams" className="text-xs font-medium text-brand hover:underline">Tests & marks</Link>}>
              <DataTable rows={s.tests} rowKey={(x) => x.id} empty={<EmptyState title="No tests in this period" />} columns={[
                { header: 'Test', cell: (x) => <div><p className="font-medium">{x.name}</p><p className="text-xs text-slate-500">{fmtDate(x.date)} · {x.className}{x.subjectName ? ` · ${x.subjectName}` : ''}</p></div> },
                { header: 'Average', align: 'right', cell: (x) => x.upcoming ? <Badge tone="blue">Upcoming</Badge> : x.average === null ? <Badge tone="yellow">Marks pending</Badge> : <span className={cn('font-semibold', pctTone(x.average))}>{pct(x.average)}</span> },
                { header: 'Pass %', align: 'right', cell: (x) => (x.passPercent === null ? '-' : `${x.passPercent}%`) },
                { header: 'Marks entered', align: 'right', cell: (x) => (x.upcoming ? '-' : `${x.entered}/${x.total}`) },
              ]} />
            </Card>
            <ChartCard title="Average by subject" h="h-72">
              {s.subjects.length ? <ResponsiveContainer><BarChart data={s.subjects} layout="vertical" margin={{ left: 8, right: 16 }}><XAxis type="number" domain={[0, 100]} unit="%" {...axis} /><YAxis type="category" dataKey="name" width={90} {...axis} /><Tooltip formatter={(v) => `${v}%`} cursor={{ fill: '#f1f5f9' }} /><Bar dataKey="average" name="Average" fill={C.violet} radius={[0, 4, 4, 0]} /></BarChart></ResponsiveContainer> : <p className="pt-24 text-center text-sm text-slate-400">No marks in this period</p>}
            </ChartCard>
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <Card title="Top performers"><StudentList rows={s.topStudents} metric="test" empty="No test marks in this period." /></Card>
            <Card title="Need help (below 50%)"><StudentList rows={s.needHelp} metric="test" empty="Nobody is below 50%. 🎉" /></Card>
            <Card title="Low attendance (below 75%)"><StudentList rows={s.lowAttendance} metric="att" empty="Everyone is above 75%." /></Card>
          </div>
        </div>
      )}

      {tab === 'staff' && st && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            {([['Present', st.totals.present, 'text-green-600'], ['Late', st.totals.late, 'text-orange-600'], ['Half day', st.totals.halfDay, 'text-amber-600'], ['Absent', st.totals.absent, 'text-red-600'], ['On leave', st.totals.leave, 'text-blue-600']] as const).map(([l, v, c]) => <div key={l} className="card p-3"><p className="text-xs text-slate-500">{l} (staff-days)</p><p className={cn('text-xl font-bold', c)}>{v}</p></div>)}
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <ChartCard title="Staff attendance by day" h="h-64">
              <ResponsiveContainer><BarChart data={st.series} margin={{ left: -18, right: 8 }}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" /><XAxis dataKey="label" {...axis} /><YAxis allowDecimals={false} {...axis} /><Tooltip cursor={{ fill: '#f1f5f9' }} /><Legend wrapperStyle={{ fontSize: 11 }} /><Bar dataKey="present" name="Present" stackId="a" fill={C.green} /><Bar dataKey="late" name="Late" stackId="a" fill="#FB923C" /><Bar dataKey="halfDay" name="Half" stackId="a" fill={C.amber} /><Bar dataKey="leave" name="Leave" stackId="a" fill={C.blue} /><Bar dataKey="absent" name="Absent" stackId="a" fill={C.red} radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer>
            </ChartCard>
            <div className="space-y-3 lg:col-span-2">
              <div className="grid grid-cols-3 gap-3">
                <div className="card p-3"><p className="text-xs text-slate-500">Leave applied</p><p className="text-xl font-bold">{st.leaves.applied}</p><p className="text-xs text-slate-500">{st.leaves.pending} pending now</p></div>
                <div className="card p-3"><p className="text-xs text-slate-500">Leave days approved</p><p className="text-xl font-bold">{st.leaves.approvedDays}</p></div>
                {st.payroll ? <div className="card p-3"><p className="text-xs text-slate-500">Salary (net)</p><p className="text-xl font-bold">{money(st.payroll.net)}</p><p className="text-xs text-slate-500">{st.payroll.paid}/{st.payroll.payslips} payslips paid</p></div> : <div className="card p-3"><p className="text-xs text-slate-500">Staff</p><p className="text-xl font-bold">{st.totals.staff}</p></div>}
              </div>
              <p className="text-xs text-slate-500">Class delay = how many minutes after the timetable the teacher actually started class (from class-wise attendance).</p>
            </div>
          </div>
          <Card title="Each staff member">
            <DataTable rows={st.people} rowKey={(x) => x.staffId} columns={[
              { header: 'Name', cell: (x) => <Link to={`/app/staff/${x.staffId}`} className="font-medium hover:text-brand">{x.name}<p className="text-xs font-normal text-slate-500">{x.designation}</p></Link> },
              { header: 'Present', align: 'right', cell: (x) => <span className="text-green-700">{x.present}</span> },
              { header: 'Late', align: 'right', cell: (x) => x.late ? <span className="text-orange-600">{x.late}{x.avgLateMinutes ? <span className="text-xs text-slate-500"> (~{x.avgLateMinutes}m)</span> : ''}</span> : '-' },
              { header: 'Half', align: 'right', cell: (x) => x.halfDay || '-' },
              { header: 'Absent', align: 'right', cell: (x) => x.absent ? <span className="font-semibold text-red-600">{x.absent}</span> : '-' },
              { header: 'Leave', align: 'right', cell: (x) => x.leave || '-' },
              { header: 'Classes taken', align: 'right', cell: (x) => (x.classesScheduled ? `${x.classesTaken} / ${x.classesScheduled}` : '-') },
              { header: 'Class delay', align: 'right', cell: (x) => (x.avgClassDelay === null ? '-' : x.avgClassDelay ? <span className="text-amber-600">{x.avgClassDelay} min</span> : <span className="text-green-600">on time</span>) },
            ]} />
          </Card>
        </div>
      )}

      {tab === 'hostel' && h && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            {([['Beds occupied now', `${h.totals.occupiedNow} / ${h.totals.beds}`], ['Check-ins', h.totals.checkIns], ['Check-outs', h.totals.checkOuts], ['Stays ending in 15 days', h.totals.endingSoon], ['Hostel dues now', money(h.totals.due)]] as const).map(([l, v]) => <div key={l} className="card p-3"><p className="text-xs text-slate-500">{l}</p><p className="text-xl font-bold">{v}</p></div>)}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <ChartCard title="Occupied beds"><ResponsiveContainer><AreaChart data={h.series} margin={{ left: -18, right: 8 }}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" /><XAxis dataKey="label" {...axis} /><YAxis allowDecimals={false} {...axis} /><Tooltip /><Area type="monotone" dataKey="occupied" name="Occupied beds" stroke="#EC4899" fill="#FBCFE8" connectNulls /></AreaChart></ResponsiveContainer></ChartCard>
            <ChartCard title="Check-ins and check-outs"><ResponsiveContainer><BarChart data={h.series} margin={{ left: -18, right: 8 }}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" /><XAxis dataKey="label" {...axis} /><YAxis allowDecimals={false} {...axis} /><Tooltip cursor={{ fill: '#f1f5f9' }} /><Legend wrapperStyle={{ fontSize: 12 }} /><Bar dataKey="checkIns" name="Check-ins" fill={C.green} radius={[4, 4, 0, 0]} /><Bar dataKey="checkOuts" name="Check-outs" fill={C.red} radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></ChartCard>
          </div>
          <Card title="Each hostel" actions={<Link to="/app/hostel" className="text-xs font-medium text-brand hover:underline">Open hostel</Link>}>
            <ul className="divide-y divide-slate-100">{h.hostels.map((x) => <li key={x.hostelId} className="flex flex-wrap items-center gap-3 px-4 py-3"><div className="min-w-[160px] flex-1"><p className="font-medium">{x.name}</p><p className="text-xs text-slate-500">{x.type.toLowerCase()} · {x.occupied}/{x.beds} beds</p></div><div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 sm:w-64"><div className="h-full rounded-full bg-pink-500" style={{ width: `${x.occupancy ?? 0}%` }} /></div><span className="w-12 text-right text-sm font-semibold">{pct(x.occupancy)}</span></li>)}</ul>
            <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">Hostel fees billed in this period: <b>{money(h.totals.billed)}</b></p>
          </Card>
        </div>
      )}
    </div>
  );
}
