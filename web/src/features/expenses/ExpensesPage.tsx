import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Download, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { expensesApi } from '@/api/expenses';
import { useAuth } from '@/auth/AuthProvider';
import { Badge, Button, Card, ConfirmDialog, DataTable, Input, Modal, PageHeader, Select, StatCard, useToast } from '@/components/ui';
import { P } from '@/lib/permissions';
import { fmtDate, money, titleCase, toISODate } from '@/lib/format';
import { apiErrorMessage, apiFieldErrors } from '@/lib/http';
import { exportCsv } from '@/lib/utils';
import type { Expense, PaymentMode } from '@/types';

export function ExpensesPage() {
  const { can, readOnly } = useAuth(); const qc = useQueryClient(); const toast = useToast();
  const d = new Date();
  const [f, setF] = useState({ from: toISODate(new Date(d.getFullYear(), d.getMonth(), 1)), to: toISODate(), category: '', q: '' });
  const [edit, setEdit] = useState<Partial<Expense> | null>(null);
  const [del, setDel] = useState<Expense | null>(null);
  const { data, isLoading } = useQuery({ queryKey: ['expenses', f], queryFn: () => expensesApi.list({ ...f, category: f.category || undefined, q: f.q || undefined }) });
  const { data: cats } = useQuery({ queryKey: ['expenseCats'], queryFn: expensesApi.categories });
  const { data: trend } = useQuery({ queryKey: ['incomeExpense'], queryFn: () => expensesApi.incomeVsExpense(6) });
  const remove = useMutation({ mutationFn: (reason: string) => expensesApi.remove(del!.id, reason), onSuccess: () => { qc.invalidateQueries({ queryKey: ['expenses'] }); qc.invalidateQueries({ queryKey: ['incomeExpense'] }); setDel(null); toast.success('Deleted'); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  const total = (data ?? []).reduce((s, e) => s + e.amount, 0);
  const byCat = Object.entries((data ?? []).reduce<Record<string, number>>((a, e) => ({ ...a, [e.category]: (a[e.category] ?? 0) + e.amount }), {})).sort((a, b) => b[1] - a[1]);
  const manage = can(P.EXPENSE_MANAGE) && !readOnly;
  return (
    <div className="space-y-5">
      <PageHeader title="Expenses" subtitle="Every rupee spent: rent, bills, mess, salaries (added automatically from payroll) and more."
        actions={<><Button variant="secondary" onClick={() => exportCsv(`expenses_${f.from}_${f.to}.csv`, data ?? [], [{ header: 'Date', value: (e) => e.date }, { header: 'Category', value: (e) => e.category }, { header: 'Description', value: (e) => e.description }, { header: 'Paid to', value: (e) => e.paidTo }, { header: 'Mode', value: (e) => e.mode }, { header: 'Reference', value: (e) => e.reference }, { header: 'Amount', value: (e) => e.amount }, { header: 'Added by', value: (e) => e.createdBy }])}><Download className="h-4 w-4" />Export</Button>
          {manage && <Button onClick={() => setEdit({ date: toISODate(), mode: 'CASH', category: 'Other' })}><Plus className="h-4 w-4" />Add expense</Button>}</>} />
      {trend && (
        <Card title="Income (fees) vs expenses - last 6 months">
          <div className="h-60 p-3"><ResponsiveContainer><BarChart data={trend}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" /><XAxis dataKey="month" tick={{ fontSize: 12 }} axisLine={false} tickLine={false} /><YAxis tick={{ fontSize: 11 }} width={55} axisLine={false} tickLine={false} tickFormatter={(v) => `₹${Math.round(Number(v) / 1000)}k`} /><Tooltip formatter={(v) => money(Number(v))} cursor={{ fill: '#f1f5f9' }} /><Legend /><Bar dataKey="income" name="Income" fill="#10B981" radius={[4, 4, 0, 0]} /><Bar dataKey="expense" name="Expense" fill="#EF4444" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div>
        </Card>
      )}
      <div className="grid gap-3 md:grid-cols-3">
        <StatCard label="Total in period" value={money(total)} tone="red" sub={`${data?.length ?? 0} entries`} />
        <Card title="Top categories" className="md:col-span-2"><div className="flex flex-wrap gap-2 p-3">{byCat.slice(0, 8).map(([c, a]) => <span key={c} className="rounded-lg bg-slate-50 px-3 py-1.5 text-sm">{c}: <b>{money(a)}</b></span>)}</div></Card>
      </div>
      <Card>
        <div className="flex flex-wrap items-end gap-3 border-b border-slate-100 p-3">
          <div className="relative min-w-[200px] flex-1"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" /><input aria-label="Search" className="input pl-9" placeholder="Description, paid to, reference" value={f.q} maxLength={60} onChange={(e) => setF({ ...f, q: e.target.value })} /></div>
          <Input label="From" type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} />
          <Input label="To" type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} />
          <Select aria-label="Category" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} placeholder="All categories" options={(cats ?? []).map((c) => ({ value: c, label: c }))} />
        </div>
        <DataTable rows={data} loading={isLoading} rowKey={(e) => e.id} columns={[
          { header: 'Date', cell: (e) => fmtDate(e.date) },
          { header: 'Category', cell: (e) => <Badge tone={e.source === 'PAYROLL' ? 'purple' : 'slate'}>{e.category}</Badge> },
          { header: 'Description', cell: (e) => <div><p>{e.description}</p>{e.paidTo && <p className="text-xs text-slate-500">To {e.paidTo}</p>}</div> },
          { header: 'Mode', cell: (e) => <div className="text-xs"><p>{titleCase(e.mode)}</p>{e.reference && <p className="text-slate-500">{e.reference}</p>}</div> },
          { header: 'By', cell: (e) => <span className="text-xs">{e.createdBy}</span> },
          { header: 'Amount', align: 'right', cell: (e) => <b>{money(e.amount)}</b> },
          { header: '', align: 'right', cell: (e) => manage && e.source !== 'PAYROLL' && <div className="flex justify-end gap-1"><Button size="sm" variant="ghost" onClick={() => setEdit(e)} aria-label="Edit"><Pencil className="h-3.5 w-3.5" /></Button><Button size="sm" variant="ghost" className="text-red-600" onClick={() => setDel(e)} aria-label="Delete"><Trash2 className="h-3.5 w-3.5" /></Button></div> },
        ]} footer={data?.length ? <tr><td className="td" colSpan={5}>Total</td><td className="td text-right">{money(total)}</td><td /></tr> : undefined} />
      </Card>
      {edit && <ExpenseModal value={edit} categories={cats ?? []} onClose={() => setEdit(null)} />}
      <ConfirmDialog open={!!del} requireReason title="Delete expense" message={`Delete "${del?.description}" (${money(del?.amount)})? The deletion is kept in the audit log.`} loading={remove.isPending} onClose={() => setDel(null)} onConfirm={(r) => remove.mutate(r)} />
    </div>
  );
}

function ExpenseModal({ value, categories, onClose }: { value: Partial<Expense>; categories: string[]; onClose: () => void }) {
  const qc = useQueryClient(); const toast = useToast();
  const [e, setE] = useState(value);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const m = useMutation({ mutationFn: () => expensesApi.save({ ...e, amount: Number(e.amount) }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['expenses'] }); qc.invalidateQueries({ queryKey: ['incomeExpense'] }); qc.invalidateQueries({ queryKey: ['dashboard'] }); toast.success('Expense saved'); onClose(); }, onError: (x) => { setErrors(apiFieldErrors(x)); toast.error(apiErrorMessage(x)); } });
  return (
    <Modal open onClose={onClose} title={e.id ? 'Edit expense' : 'Add expense'} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={m.isPending} onClick={() => m.mutate()}>Save</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label="Date" type="date" max={toISODate()} value={e.date ?? ''} onChange={(x) => setE({ ...e, date: x.target.value })} error={errors.date} />
        <Input label="Amount (₹)" type="number" min={1} step="0.01" value={e.amount ?? ''} onChange={(x) => setE({ ...e, amount: x.target.value as unknown as number })} error={errors.amount} />
        <div><label className="label" htmlFor="exp-cat">Category</label><input id="exp-cat" list="exp-cats" className="input" maxLength={40} value={e.category ?? ''} onChange={(x) => setE({ ...e, category: x.target.value })} /><datalist id="exp-cats">{categories.map((c) => <option key={c} value={c} />)}</datalist>{errors.category && <p className="mt-1 text-xs text-red-600">{errors.category}</p>}</div>
        <Input label="Paid to" maxLength={80} value={e.paidTo ?? ''} onChange={(x) => setE({ ...e, paidTo: x.target.value })} />
        <Input label="Description" wrapClass="sm:col-span-2" maxLength={200} value={e.description ?? ''} onChange={(x) => setE({ ...e, description: x.target.value })} error={errors.description} />
        <Select label="Paid by" value={e.mode} onChange={(x) => setE({ ...e, mode: x.target.value as PaymentMode })} options={['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'CARD'].map((v) => ({ value: v, label: titleCase(v) }))} />
        <Input label="UTR / bill / reference (optional)" maxLength={60} value={e.reference ?? ''} onChange={(x) => setE({ ...e, reference: x.target.value })} />
      </div>
    </Modal>
  );
}
