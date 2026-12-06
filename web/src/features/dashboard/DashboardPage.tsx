import { useState, type ReactNode } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  AlertTriangle, ArrowRight, BarChart3, BedDouble, CalendarCheck, CalendarDays, CheckCircle2, ClipboardCheck, ClipboardList, FilePen, GraduationCap,
  IndianRupee, NotebookPen, PlusCircle, Receipt, TrendingUp, UserPlus, Users, Wallet, type LucideIcon,
} from 'lucide-react';
import { reportsApi } from '@/api/reports';
import { useAuth } from '@/auth/AuthProvider';
import { Badge, Card, DataTable, ErrorState, Spinner } from '@/components/ui';
import { WardenContacts } from '@/components/hostel/WardenContacts';
import { P } from '@/lib/permissions';
import { fmtDate, money, number, titleCase } from '@/lib/format';
import { apiErrorMessage } from '@/lib/http';
import { cn } from '@/lib/utils';

const PIE = ['rgb(var(--brand))', 'rgb(var(--accent))', '#10B981', '#F59E0B', '#8B5CF6', '#EF4444'];

/** Section heading used down the page. */
function Section({ title, icon: Icon, link, children }: { title: string; icon: LucideIcon; link?: { to: string; label: string }; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-500"><Icon className="h-4 w-4" />{title}</h2>
        {link && <Link to={link.to} className="flex items-center gap-1 text-sm font-medium text-brand hover:underline">{link.label}<ArrowRight className="h-3.5 w-3.5" /></Link>}
      </div>
      {children}
    </section>
  );
}

/** Small number card. Optional link makes the whole card clickable. */
function Metric({ label, value, sub, tone = 'slate', to, icon: Icon }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'slate' | 'green' | 'red' | 'amber' | 'brand'; to?: string; icon?: LucideIcon }) {
  const c = { slate: 'bg-slate-100 text-slate-600', green: 'bg-green-100 text-green-700', red: 'bg-red-100 text-red-700', amber: 'bg-amber-100 text-amber-700', brand: 'bg-brand-light text-brand' }[tone];
  const body = (
    <div className={cn('card flex h-full items-center gap-3 p-4', to && 'transition hover:border-brand hover:shadow-sm')}>
      {Icon && <div className={cn('shrink-0 rounded-xl p-2.5', c)}><Icon className="h-5 w-5" /></div>}
      <div className="min-w-0"><p className="text-xs font-medium text-slate-500">{label}</p><p className="truncate text-xl font-bold text-slate-900">{value}</p>{sub && <p className="truncate text-xs text-slate-500">{sub}</p>}</div>
    </div>
  );
  return to ? <Link to={to} className="block">{body}</Link> : body;
}

export function DashboardPage() {
  const { user, can, hasModule } = useAuth();
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['dashboard'], queryFn: reportsApi.dashboard, enabled: can(P.DASHBOARD_VIEW) });
  const [chart, setChart] = useState<'trend' | 'mode' | 'class'>('trend');
  if (!can(P.DASHBOARD_VIEW)) {
    if (can(P.PLATFORM_VIEW)) return <Navigate to="/app/platform" replace />;
    if (can(P.SELF_SERVICE)) return <Navigate to="/app/me" replace />;
    return <h1 className="text-xl font-bold">Welcome, {user?.name}</h1>;
  }
  if (isLoading) return <Spinner />;
  if (error || !data) return <ErrorState message={apiErrorMessage(error)} onRetry={refetch} />;

  const hour = new Date().getHours();
  const fees = hasModule('FEES'); const students = hasModule('STUDENTS');
  const t = data.today; const pend = data.pending;
  const attPct = t?.marked ? Math.round((t.present / t.marked) * 100) : null;

  // What needs doing now, most important first.
  const todo: { icon: LucideIcon; tone: string; text: ReactNode; to: string; action: string }[] = [];
  if (t && !t.holiday && t.notMarked.length && can(P.STUDENT_ATTENDANCE)) todo.push({ icon: ClipboardCheck, tone: 'text-amber-600 bg-amber-50', text: <><b>{t.notMarked.length} class{t.notMarked.length > 1 ? 'es' : ''}</b> not marked today: {t.notMarked.slice(0, 4).join(', ')}{t.notMarked.length > 4 ? ` +${t.notMarked.length - 4} more` : ''}</>, to: '/app/attendance', action: 'Mark now' });
  if (pend?.leaves && can(P.LEAVE_APPROVE)) todo.push({ icon: CalendarCheck, tone: 'text-blue-600 bg-blue-50', text: <><b>{pend.leaves} leave request{pend.leaves > 1 ? 's' : ''}</b> waiting for approval</>, to: '/app/staff/attendance', action: 'Review' });
  if (pend?.corrections && can(P.LEAVE_APPROVE)) todo.push({ icon: FilePen, tone: 'text-blue-600 bg-blue-50', text: <><b>{pend.corrections} attendance correction{pend.corrections > 1 ? 's' : ''}</b> requested by staff</>, to: '/app/staff/attendance', action: 'Review' });
  if (pend?.testsAwaitingMarks && can(P.EXAM_MANAGE)) todo.push({ icon: NotebookPen, tone: 'text-violet-600 bg-violet-50', text: <><b>{pend.testsAwaitingMarks} test{pend.testsAwaitingMarks > 1 ? 's' : ''}</b> waiting for marks</>, to: '/app/exams', action: 'Enter marks' });
  if (fees && data.overdueStudents && can(P.REPORT_VIEW)) todo.push({ icon: AlertTriangle, tone: 'text-red-600 bg-red-50', text: <><b>{data.overdueStudents} students</b> have overdue fees ({money(data.totalOutstanding)} outstanding)</>, to: '/app/reports', action: 'Send reminders' });
  if (data.hostel?.endingSoon && can(P.HOSTEL_VIEW)) todo.push({ icon: BedDouble, tone: 'text-amber-600 bg-amber-50', text: <><b>{data.hostel.endingSoon} hostel stay{data.hostel.endingSoon > 1 ? 's' : ''}</b> ending soon</>, to: '/app/hostel/allocations', action: 'View' });

  const actions: { to: string; label: string; icon: LucideIcon; show: boolean; main?: boolean }[] = [
    { to: '/app/attendance', label: 'Mark attendance', icon: ClipboardCheck, show: students && can(P.STUDENT_ATTENDANCE), main: true },
    { to: '/app/payments/collect', label: 'Collect fee', icon: Wallet, show: fees && can(P.PAYMENT_RECORD), main: true },
    { to: '/app/students?new=1', label: 'Add student', icon: UserPlus, show: students && can(P.STUDENT_EDIT) },
    { to: '/app/students', label: 'Add a fee', icon: PlusCircle, show: fees && can(P.FEE_CHARGE_CREATE) },
    { to: '/app/exams', label: 'Tests & marks', icon: NotebookPen, show: students && can(P.EXAM_MANAGE) },
    { to: '/app/schedule', label: 'Timetable', icon: CalendarDays, show: students && (can(P.STUDENT_ATTENDANCE) || can(P.ACADEMIC_MANAGE)) },
    { to: '/app/staff/attendance', label: 'Staff attendance', icon: CalendarCheck, show: hasModule('STAFF') && can(P.STAFF_ATTENDANCE) },
    { to: '/app/hostel', label: 'Hostel beds', icon: BedDouble, show: !!data.hostel && can(P.HOSTEL_VIEW) },
  ];

  return (
    <div className="space-y-7">
      {/* header */}
      <div>
        <p className="text-sm text-slate-500">{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
        <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Good {hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'}, {user?.name.split(' ')[0]}</h1><Link to="/app/insights" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-brand hover:text-brand"><BarChart3 className="h-4 w-4" />Insights: day, week, month, year</Link></div>
        {t?.holiday && <p className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-red-50 px-3 py-1 text-sm text-red-700"><CalendarDays className="h-4 w-4" />Today: {t.holiday}</p>}
      </div>

      {/* quick actions */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {actions.filter((a) => a.show).map((a) => (
          <Link key={a.label} to={a.to} className={cn('flex items-center gap-3 rounded-xl border p-3 text-sm font-semibold transition active:scale-[0.98]', a.main ? 'border-transparent bg-brand text-white shadow-sm hover:opacity-95' : 'border-slate-200 bg-white text-slate-800 hover:border-brand hover:text-brand')}>
            <span className={cn('rounded-lg p-2', a.main ? 'bg-white/20' : 'bg-slate-100')}><a.icon className="h-4 w-4" /></span>{a.label}
          </Link>
        ))}
      </div>

      {/* needs attention */}
      <Section title="Needs your attention" icon={AlertTriangle}>
        {todo.length ? (
          <ul className="card divide-y divide-slate-100">
            {todo.map((x, i) => (
              <li key={i}><Link to={x.to} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50">
                <span className={cn('shrink-0 rounded-lg p-2', x.tone)}><x.icon className="h-4 w-4" /></span>
                <span className="min-w-0 flex-1 text-sm text-slate-700">{x.text}</span>
                <span className="hidden shrink-0 items-center gap-1 text-sm font-semibold text-brand sm:flex">{x.action}<ArrowRight className="h-3.5 w-3.5" /></span>
                <ArrowRight className="h-4 w-4 shrink-0 text-slate-400 sm:hidden" />
              </Link></li>
            ))}
          </ul>
        ) : <div className="card flex items-center gap-3 p-4 text-sm text-green-700"><CheckCircle2 className="h-5 w-5" />All caught up. Nothing is waiting for you right now.</div>}
      </Section>

      {/* today */}
      <Section title="Today" icon={CalendarDays}>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {t && <Link to="/app/attendance" className="card col-span-2 block p-4 transition hover:border-brand lg:col-span-2">
            <div className="flex items-start justify-between gap-3">
              <div><p className="text-xs font-medium text-slate-500">Student attendance</p><p className="text-xl font-bold text-slate-900">{t.holiday ? 'Holiday' : attPct === null ? 'Not marked yet' : `${attPct}% present`}</p>
                <p className="text-xs text-slate-500">{t.classesMarked} of {t.classesTotal} classes marked{t.absent ? ` · ${t.absent} absent` : ''}</p></div>
              <span className="rounded-xl bg-brand-light p-2.5 text-brand"><ClipboardCheck className="h-5 w-5" /></span>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-brand transition-all" style={{ width: `${t.classesTotal ? (t.classesMarked / t.classesTotal) * 100 : 0}%` }} /></div>
          </Link>}
          {fees && <Metric label="Fees collected today" value={money(data.todayCollection)} icon={Wallet} tone="green" to={can(P.PAYMENT_VIEW) ? '/app/payments' : undefined} />}
          {data.staff && <Metric label="Staff present" value={`${data.staff.presentToday} / ${data.staff.total}`} sub={data.staff.onLeaveToday ? `${data.staff.onLeaveToday} on leave` : 'Nobody on leave'} icon={GraduationCap} tone="brand" to={can(P.STAFF_ATTENDANCE) ? '/app/staff/attendance' : undefined} />}
          {!fees && !data.staff && students && <Metric label="Tests this week" value={pend?.upcomingTests ?? 0} icon={ClipboardList} tone="brand" to="/app/exams" />}
        </div>
      </Section>

      {/* students */}
      {students && (
        <Section title="Students" icon={Users} link={{ to: '/app/students', label: 'All students' }}>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Metric label="Active students" value={number(data.activeStudents)} sub={`${data.totalStudents} in total`} icon={Users} tone="brand" />
            <Metric label="New this month" value={data.newStudentsThisMonth ?? 0} icon={UserPlus} tone="green" />
            <Metric label="Upcoming tests (7 days)" value={pend?.upcomingTests ?? 0} icon={NotebookPen} to={can(P.EXAM_MANAGE) ? '/app/exams' : undefined} />
            <Metric label="Tests waiting for marks" value={pend?.testsAwaitingMarks ?? 0} icon={ClipboardList} tone={pend?.testsAwaitingMarks ? 'amber' : 'slate'} to={can(P.EXAM_MANAGE) ? '/app/exams' : undefined} />
          </div>
        </Section>
      )}

      {/* fees */}
      {fees && (
        <Section title="Fees" icon={IndianRupee} link={can(P.REPORT_VIEW) ? { to: '/app/reports', label: 'Reports' } : undefined}>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            <Metric label="Collected this month" value={money(data.monthCollection)} icon={TrendingUp} tone="green" />
            <Metric label="Outstanding" value={money(data.totalOutstanding)} icon={AlertTriangle} tone="red" sub={`${data.overdueStudents} students overdue`} to={can(P.REPORT_VIEW) ? '/app/reports' : undefined} />
            <div className="col-span-2 lg:col-span-1">{can(P.PAYMENT_RECORD) && <Link to="/app/payments/collect" className="card flex h-full items-center justify-center gap-2 border-dashed p-4 text-sm font-semibold text-brand hover:border-brand"><Wallet className="h-4 w-4" />Record a payment</Link>}</div>
          </div>
          <div className="grid gap-4 lg:grid-cols-5">
            <Card className="lg:col-span-3" title={
              <div className="no-scrollbar flex gap-1 overflow-x-auto" role="tablist">
                {([['trend', 'Last 6 months'], ['mode', 'By payment mode'], ['class', 'Due by class']] as const).map(([v, l]) => <button key={v} role="tab" aria-selected={chart === v} onClick={() => setChart(v)} className={cn('shrink-0 rounded-md px-2.5 py-1 text-xs font-semibold', chart === v ? 'bg-brand-light text-brand' : 'text-slate-500 hover:bg-slate-100')}>{l}</button>)}
              </div>}>
              <div className="h-64 p-3">
                {chart === 'trend' && <ResponsiveContainer><BarChart data={data.monthlyTrend} margin={{ left: -10 }}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" /><XAxis dataKey="month" tick={{ fontSize: 12 }} axisLine={false} tickLine={false} /><YAxis tick={{ fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(v) => `₹${Number(v) >= 1000 ? `${Math.round(Number(v) / 1000)}k` : v}`} width={50} /><Tooltip formatter={(v) => money(Number(v))} cursor={{ fill: '#f1f5f9' }} /><Bar dataKey="amount" name="Collected" fill="rgb(var(--brand))" radius={[6, 6, 0, 0]} /></BarChart></ResponsiveContainer>}
                {chart === 'mode' && (data.modeSplit.length ? <div className="flex h-full items-center gap-4"><ResponsiveContainer width="55%"><PieChart><Pie data={data.modeSplit} dataKey="amount" nameKey="mode" innerRadius={50} outerRadius={85} paddingAngle={2} isAnimationActive={false}>{data.modeSplit.map((_, i) => <Cell key={i} fill={PIE[i % PIE.length]} />)}</Pie><Tooltip formatter={(v, n) => [money(Number(v)), titleCase(String(n))]} /></PieChart></ResponsiveContainer><ul className="flex-1 space-y-1.5 text-sm">{data.modeSplit.map((m, i) => <li key={m.mode} className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: PIE[i % PIE.length] }} /><span className="flex-1 text-slate-600">{titleCase(m.mode)}</span><b>{money(m.amount)}</b></li>)}</ul></div> : <p className="pt-24 text-center text-sm text-slate-400">No collections yet this month</p>)}
                {chart === 'class' && <ResponsiveContainer><BarChart data={data.classOutstanding} layout="vertical" margin={{ left: 10 }}><XAxis type="number" hide /><YAxis type="category" dataKey="className" tick={{ fontSize: 11 }} width={100} axisLine={false} tickLine={false} /><Tooltip formatter={(v) => money(Number(v))} cursor={{ fill: '#f1f5f9' }} /><Bar dataKey="amount" name="Outstanding" fill="#EF4444" radius={[0, 6, 6, 0]} /></BarChart></ResponsiveContainer>}
              </div>
            </Card>
            <Card className="lg:col-span-2" title="Recent payments" actions={can(P.PAYMENT_VIEW) && <Link to="/app/payments" className="text-xs font-medium text-brand hover:underline">View all</Link>}>
              <DataTable rows={data.recentPayments.slice(0, 5)} rowKey={(p) => p.id} empty={<p className="p-6 text-center text-sm text-slate-400">No payments yet</p>} columns={[
                { header: 'Student', cell: (p) => <div><Link className="font-medium hover:text-brand" to={`/app/students/${p.studentId}`}>{p.studentName}</Link><p className="text-xs text-slate-500">{fmtDate(p.paidOn)} · {titleCase(p.mode)}</p></div> },
                { header: 'Amount', align: 'right', cell: (p) => <Link to={`/app/payments/${p.id}/receipt`} className="inline-flex items-center gap-1 font-semibold hover:text-brand"><Receipt className="h-3.5 w-3.5" />{money(p.amount)}</Link> },
              ]} />
            </Card>
          </div>
        </Section>
      )}

      {/* staff & money */}
      {(data.staff || data.expenses) && (
        <Section title="Staff & expenses" icon={GraduationCap} link={can(P.STAFF_VIEW) ? { to: '/app/staff', label: 'Staff' } : undefined}>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {data.staff && <Metric label="Total staff" value={data.staff.total} icon={GraduationCap} tone="brand" />}
            {data.staff && <Metric label="Leave requests" value={data.staff.pendingLeaves} sub="waiting for approval" icon={CalendarCheck} tone={data.staff.pendingLeaves ? 'amber' : 'slate'} to={can(P.LEAVE_APPROVE) ? '/app/staff/attendance' : undefined} />}
            {data.expenses && <Metric label="Expenses this month" value={money(data.expenses.thisMonth)} icon={IndianRupee} tone="red" to={can(P.EXPENSE_VIEW) ? '/app/expenses' : undefined} />}
            {data.expenses && <Metric label="Profit this month" value={money(data.expenses.incomeThisMonth - data.expenses.thisMonth)} icon={TrendingUp} tone={data.expenses.incomeThisMonth >= data.expenses.thisMonth ? 'green' : 'red'} sub={`Income ${money(data.expenses.incomeThisMonth)}`} />}
          </div>
        </Section>
      )}

      {/* hostel */}
      {data.hostel && can(P.HOSTEL_VIEW) && (
        <Section title="Hostel" icon={BedDouble} link={{ to: '/app/hostel', label: 'Open hostel' }}>
          <Link to="/app/hostel" className="card flex flex-wrap items-center gap-4 p-4 hover:border-brand">
            <div className="min-w-[160px] flex-1"><p className="text-xl font-bold text-slate-900">{data.hostel.occupied} / {data.hostel.totalBeds} <span className="text-sm font-normal text-slate-500">beds occupied</span></p>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-brand" style={{ width: `${data.hostel.totalBeds ? (data.hostel.occupied / data.hostel.totalBeds) * 100 : 0}%` }} /></div></div>
            <div className="flex gap-2"><Badge tone="green">{data.hostel.totalBeds - data.hostel.occupied} free</Badge>{data.hostel.endingSoon > 0 && <Badge tone="yellow">{data.hostel.endingSoon} ending soon</Badge>}</div>
          </Link>
          <WardenContacts />
        </Section>
      )}
      {!data.hostel && <WardenContacts />}
    </div>
  );
}
