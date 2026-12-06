import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Bell, Download, Printer } from 'lucide-react';
import { reportsApi } from '@/api/reports';
import { expensesApi } from '@/api/expenses';
import { useAuth } from '@/auth/AuthProvider';
import { P } from '@/lib/permissions';
import { academicApi } from '@/api/academic';
import { Badge, Button, Card, DataTable, Input, PageHeader, Select, StatCard, Tabs, useToast } from '@/components/ui';
import { fmtDate, money, titleCase, toISODate } from '@/lib/format';
import { apiErrorMessage } from '@/lib/http';
import { exportCsv } from '@/lib/utils';

type RTab = 'defaulters' | 'collections' | 'profit';
export function ReportsPage() {
  const { can, hasModule } = useAuth();
  const tabs: { value: RTab; label: string }[] = [];
  if (hasModule('FEES') && can(P.REPORT_VIEW)) tabs.push({ value: 'defaulters', label: 'Fee defaulters' }, { value: 'collections', label: 'Collection report' });
  if (hasModule('EXPENSES') && can(P.EXPENSE_VIEW)) tabs.push({ value: 'profit', label: 'Income vs expense' });
  const [tab, setTab] = useState<RTab>(tabs[0]?.value ?? 'defaulters');
  if (!tabs.length) return <PageHeader title="Reports" subtitle="No reports are available for your plan." />;
  return (
    <div>
      <PageHeader title="Reports" subtitle="Export to Excel (CSV) or print." actions={<Button variant="secondary" onClick={() => window.print()}><Printer className="h-4 w-4" />Print</Button>} />
      <Tabs value={tab} onChange={setTab} tabs={tabs} />
      {tab === 'defaulters' && <Defaulters />}
      {tab === 'collections' && <Collections />}
      {tab === 'profit' && <Profit />}
    </div>
  );
}

function Profit() {
  const [months, setMonths] = useState(6);
  const { data, isLoading } = useQuery({ queryKey: ['incomeExpense', months], queryFn: () => expensesApi.incomeVsExpense(months) });
  const t = (data ?? []).reduce((a, r) => ({ income: a.income + r.income, expense: a.expense + r.expense }), { income: 0, expense: 0 });
  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-3"><StatCard label="Income (fees)" value={money(t.income)} tone="green" /><StatCard label="Expenses" value={money(t.expense)} tone="red" /><StatCard label="Profit" value={money(t.income - t.expense)} tone={t.income >= t.expense ? 'green' : 'red'} /></div>
      <Card title="Month by month" actions={<><Select aria-label="Period" value={String(months)} onChange={(e) => setMonths(Number(e.target.value))} options={[3, 6, 12].map((m) => ({ value: String(m), label: `Last ${m} months` }))} /><Button size="sm" variant="secondary" onClick={() => exportCsv('income-vs-expense.csv', data ?? [], [{ header: 'Month', value: (r) => r.month }, { header: 'Income', value: (r) => r.income }, { header: 'Expense', value: (r) => r.expense }, { header: 'Profit', value: (r) => r.profit }])}><Download className="h-3.5 w-3.5" />Export</Button></>}>
        <DataTable rows={data} loading={isLoading} rowKey={(r) => r.month} columns={[
          { header: 'Month', cell: (r) => r.month }, { header: 'Income', align: 'right', cell: (r) => <span className="text-green-700">{money(r.income)}</span> },
          { header: 'Expense', align: 'right', cell: (r) => <span className="text-red-600">{money(r.expense)}</span> },
          { header: 'Profit', align: 'right', cell: (r) => <b className={r.profit >= 0 ? 'text-green-700' : 'text-red-600'}>{money(r.profit)}</b> },
        ]} />
      </Card>
    </div>
  );
}

function Defaulters() {
  const toast = useToast();
  const [classId, setClassId] = useState('');
  const [sel, setSel] = useState<string[]>([]);
  const { data: classes } = useQuery({ queryKey: ['classes'], queryFn: academicApi.classes });
  const { data, isLoading } = useQuery({ queryKey: ['defaulters', classId], queryFn: () => reportsApi.defaulters({ classId: classId || undefined }) });
  const remind = useMutation({ mutationFn: (ids: string[]) => reportsApi.sendReminders(ids), onSuccess: (r) => { toast.success(`Reminders sent to ${r.sent} guardians`); setSel([]); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  const total = (data ?? []).reduce((s, r) => s + r.due, 0);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3"><StatCard label="Students overdue" value={data?.length ?? 0} tone="red" /><StatCard label="Overdue amount" value={money(total)} tone="red" /></div>
      <Card title="Overdue students" actions={<>
        <Select aria-label="Class" value={classId} onChange={(e) => setClassId(e.target.value)} placeholder="All classes" options={(classes ?? []).map((c) => ({ value: c.id, label: c.name }))} />
        <Button size="sm" variant="secondary" onClick={() => exportCsv('defaulters.csv', data ?? [], [{ header: 'Student', value: (r) => r.studentName }, { header: 'Admission', value: (r) => r.admissionNo }, { header: 'Class', value: (r) => r.className }, { header: 'Phone', value: (r) => r.phone }, { header: 'Overdue', value: (r) => r.due }, { header: 'Oldest due date', value: (r) => r.oldestDueDate }, { header: 'Days overdue', value: (r) => r.daysOverdue }])}><Download className="h-3.5 w-3.5" />Export</Button>
        <Button size="sm" disabled={!data?.length} loading={remind.isPending} onClick={() => remind.mutate(sel.length ? sel : (data ?? []).map((r) => r.studentId))}><Bell className="h-3.5 w-3.5" />Remind {sel.length ? sel.length : 'all'}</Button>
      </>}>
        <DataTable rows={data} loading={isLoading} rowKey={(r) => r.studentId} empty={<p className="p-8 text-center text-sm text-green-700">No overdue fees.</p>} columns={[
          { header: '', mobile: 'actions', cell: (r) => <input type="checkbox" className="h-5 w-5" aria-label={`Select ${r.studentName}`} checked={sel.includes(r.studentId)} onChange={(e) => setSel(e.target.checked ? [...sel, r.studentId] : sel.filter((x) => x !== r.studentId))} /> },
          { header: 'Student', mobile: 'title', cell: (r) => <Link to={`/app/students/${r.studentId}`} className="hover:text-brand"><p className="font-medium">{r.studentName}</p><p className="text-xs text-slate-500">{r.admissionNo}</p></Link> },
          { header: 'Class', cell: (r) => r.className },
          { header: 'Phone', cell: (r) => r.phone ? <a href={`tel:${r.phone}`} className="text-brand">{r.phone}</a> : '-' },
          { header: 'Oldest due', cell: (r) => fmtDate(r.oldestDueDate) },
          { header: 'Days', cell: (r) => <Badge tone={r.daysOverdue > 60 ? 'red' : r.daysOverdue > 30 ? 'yellow' : 'slate'}>{r.daysOverdue}d</Badge> },
          { header: 'Overdue', align: 'right', cell: (r) => <span className="font-semibold text-red-600">{money(r.due)}</span> },
        ]} />
      </Card>
    </div>
  );
}

function Collections() {
  const d = new Date();
  const [from, setFrom] = useState(toISODate(new Date(d.getFullYear(), d.getMonth(), 1)));
  const [to, setTo] = useState(toISODate());
  const { data, isLoading } = useQuery({ queryKey: ['collections', from, to], queryFn: () => reportsApi.collections({ from, to }), enabled: from <= to });
  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-end gap-3 p-3">
        <Input label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <Input label="To" type="date" value={to} max={toISODate()} onChange={(e) => setTo(e.target.value)} />
        <div className="flex gap-1.5 pb-0.5">
          <Button size="sm" variant="secondary" onClick={() => { setFrom(toISODate()); setTo(toISODate()); }}>Today</Button>
          <Button size="sm" variant="secondary" onClick={() => { setFrom(toISODate(new Date(d.getFullYear(), d.getMonth(), 1))); setTo(toISODate()); }}>This month</Button>
          <Button size="sm" variant="secondary" onClick={() => { setFrom(toISODate(new Date(d.getFullYear(), d.getMonth() - 1, 1))); setTo(toISODate(new Date(d.getFullYear(), d.getMonth(), 0))); }}>Last month</Button>
        </div>
      </Card>
      {data && (
        <>
          <div className="grid gap-3 md:grid-cols-3">
            <StatCard label="Total collected" value={money(data.total)} tone="green" sub={`${data.payments.length} payments`} />
            <Card title="By mode"><ul className="p-3 text-sm">{data.byMode.map((m) => <li key={m.mode} className="flex justify-between py-0.5"><span>{titleCase(m.mode)}</span><b>{money(m.amount)}</b></li>)}</ul></Card>
            <Card title="By fee head"><ul className="p-3 text-sm">{data.byHead.map((m) => <li key={m.head} className="flex justify-between py-0.5"><span>{m.head}</span><b>{money(m.amount)}</b></li>)}</ul></Card>
          </div>
          <Card title="Day book" actions={<Button size="sm" variant="secondary" onClick={() => exportCsv(`collections_${from}_${to}.csv`, data.payments, [{ header: 'Date', value: (p) => p.paidOn }, { header: 'Receipt', value: (p) => p.receiptNo }, { header: 'Student', value: (p) => p.studentName }, { header: 'Class', value: (p) => p.className }, { header: 'Mode', value: (p) => p.mode }, { header: 'Reference', value: (p) => p.referenceNo }, { header: 'Amount', value: (p) => p.amount }, { header: 'Collected by', value: (p) => p.collectedBy }])}><Download className="h-3.5 w-3.5" />Export</Button>}>
            <DataTable rows={data.payments} loading={isLoading} rowKey={(p) => p.id} columns={[
              { header: 'Date', cell: (p) => fmtDate(p.paidOn) }, { header: 'Receipt', cell: (p) => <Link className="hover:text-brand" to={`/app/payments/${p.id}/receipt`}>{p.receiptNo}</Link> },
              { header: 'Student', cell: (p) => p.studentName }, { header: 'Mode', cell: (p) => titleCase(p.mode) }, { header: 'By', cell: (p) => p.collectedBy },
              { header: 'Amount', align: 'right', cell: (p) => <b>{money(p.amount)}</b> },
            ]} footer={<tr><td className="td" colSpan={5}>Total</td><td className="td text-right">{money(data.total)}</td></tr>} />
          </Card>
        </>
      )}
    </div>
  );
}
