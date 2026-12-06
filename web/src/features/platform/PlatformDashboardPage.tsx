import { Link } from 'react-router-dom';
import { BadgeCheck } from 'lucide-react';
import { ownerApi } from '@/api/billing';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Building2, CheckCircle2, Clock, Gift, IndianRupee, PauseCircle, Users, XCircle } from 'lucide-react';
import { platformApi } from '@/api/platform';
import { useAuth } from '@/auth/AuthProvider';
import { P } from '@/lib/permissions';
import { Button, Card, DataTable, ErrorState, PageHeader, Spinner, StatCard } from '@/components/ui';
import { MODULE_INFO } from '@/lib/modules';
import { fmtDate, money, number } from '@/lib/format';
import { apiErrorMessage } from '@/lib/http';
import { SubStatusBadge, ValidUntil } from './shared';
import { ModuleBadges } from './ModulePicker';

export function PlatformDashboardPage() {
  const { user, can } = useAuth();
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['platformDash'], queryFn: platformApi.dashboard });
  const { data: pendingPay } = useQuery({ queryKey: ['ownerPayments', 'PENDING'], queryFn: () => ownerApi.payments('PENDING'), enabled: can(P.PLATFORM_BILLING) });
  if (isLoading) return <Spinner />;
  if (error || !data) return <ErrorState message={apiErrorMessage(error)} onRetry={refetch} />;
  const t = data.totals;
  return (
    <div className="space-y-6">
      <PageHeader title={`${user?.platform?.companyName ?? 'App owner'} console`} subtitle="Every institution using your app, their plans, modules and renewals."
        actions={can(P.PLATFORM_ADMIN) ? <><Link to="/app/platform/website"><Button variant="secondary">Website & offers</Button></Link><Link to="/app/platform/plans"><Button variant="secondary">Plans & modules</Button></Link><Link to="/app/platform/institutions?new=1"><Button><Building2 className="h-4 w-4" />Add institution</Button></Link></> : undefined} />
      {!!pendingPay?.length && <Link to="/app/platform/payments" className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900 hover:bg-amber-100"><BadgeCheck className="h-5 w-5" /><span className="flex-1"><b>{pendingPay.length} subscription payment{pendingPay.length > 1 ? 's' : ''}</b> waiting for you to check ({money(pendingPay.reduce((t, r) => t + r.total, 0))}).</span><span className="text-sm font-semibold">Check now →</span></Link>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Institutions" value={t.institutions} icon={Building2} sub={`${number(t.students)} students, ${number(t.staff)} staff`} />
        <StatCard label="Active (paid)" value={t.active} icon={CheckCircle2} tone="green" />
        <StatCard label="Free / trial" value={t.trial} icon={Gift} tone="yellow" />
        <StatCard label="Est. monthly revenue" value={money(data.estimatedMrr)} icon={IndianRupee} tone="green" sub="Paid plans at monthly price" />
        <StatCard label="Expiring in 15 days" value={t.expiringSoon} icon={Clock} tone="yellow" />
        <StatCard label="Expired" value={t.expired} icon={XCircle} tone="red" />
        <StatCard label="Deactivated" value={t.suspended} icon={PauseCircle} tone="red" />
        <StatCard label="Total students on platform" value={number(t.students)} icon={Users} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="New institutions per month">
          <div className="h-56 p-3"><ResponsiveContainer><BarChart data={data.monthlySignups}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" /><XAxis dataKey="month" tick={{ fontSize: 12 }} axisLine={false} tickLine={false} /><YAxis allowDecimals={false} tick={{ fontSize: 11 }} axisLine={false} tickLine={false} width={30} /><Tooltip cursor={{ fill: '#f1f5f9' }} /><Bar dataKey="count" name="Signups" fill="rgb(var(--brand))" radius={[6, 6, 0, 0]} /></BarChart></ResponsiveContainer></div>
        </Card>
        <Card title="Module adoption">
          <ul className="space-y-2.5 p-4">
            {data.moduleAdoption.map((m) => (
              <li key={m.module} className="text-sm">
                <div className="mb-1 flex justify-between"><span>{MODULE_INFO[m.module].label}</span><span className="text-slate-500">{m.count} of {t.institutions}</span></div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-brand" style={{ width: `${t.institutions ? (m.count / t.institutions) * 100 : 0}%` }} /></div>
              </li>
            ))}
          </ul>
        </Card>
      </div>
      <Card title="Expiring soon or expired: follow up for renewal">
        <DataTable rows={data.expiring} rowKey={(i) => i.id} empty={<p className="p-6 text-center text-sm text-slate-500">Nothing expiring in the next 15 days.</p>} columns={[
          { header: 'Institution', cell: (i) => <Link to={`/app/platform/institutions/${i.id}`} className="font-medium hover:text-brand">{i.name}<p className="text-xs font-normal text-slate-500">{i.email} · {i.phone}</p></Link> },
          { header: 'Plan', cell: (i) => i.subscription.planName },
          { header: 'Status', cell: (i) => <SubStatusBadge status={i.subscription.status} /> },
          { header: 'Valid until', cell: (i) => <ValidUntil date={i.subscription.validUntil} /> },
        ]} />
      </Card>
      <Card title="Recent signups">
        <DataTable rows={data.recentSignups} rowKey={(i) => i.id} columns={[
          { header: 'Institution', cell: (i) => <Link to={`/app/platform/institutions/${i.id}`} className="font-medium hover:text-brand">{i.name}</Link> },
          { header: 'City', cell: (i) => i.city || '-' },
          { header: 'Joined', cell: (i) => fmtDate(i.createdAt) },
          { header: 'Modules', cell: (i) => <ModuleBadges modules={i.subscription.modules} /> },
          { header: 'Status', cell: (i) => <SubStatusBadge status={i.subscription.status} /> },
        ]} />
      </Card>
    </div>
  );
}
