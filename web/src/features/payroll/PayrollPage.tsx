import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Lock, RefreshCw, Wallet, Download } from 'lucide-react';
import { payrollApi } from '@/api/payroll';
import { useAuth } from '@/auth/AuthProvider';
import { Badge, Button, Card, ConfirmDialog, DataTable, EmptyState, Input, Modal, PageHeader, Select, StatCard, useToast } from '@/components/ui';
import { P } from '@/lib/permissions';
import { money, titleCase, toISODate } from '@/lib/format';
import { apiErrorMessage } from '@/lib/http';
import { exportCsv } from '@/lib/utils';
import type { PaymentMode, Payslip } from '@/types';

export function PayrollPage() {
  const { can, readOnly } = useAuth(); const qc = useQueryClient(); const toast = useToast();
  const now = new Date();
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const [month, setMonth] = useState(`${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`);
  const isCurrent = month === toISODate().slice(0, 7);
  const [adjust, setAdjust] = useState<Payslip | null>(null);
  const [paying, setPaying] = useState<string[] | null>(null);
  const [confirmFinal, setConfirmFinal] = useState(false);
  const { data, isLoading } = useQuery({ queryKey: ['payroll', month], queryFn: () => payrollApi.month(month) });
  const inv = () => { qc.invalidateQueries({ queryKey: ['payroll', month] }); qc.invalidateQueries({ queryKey: ['staffSlips'] }); };
  const gen = useMutation({ mutationFn: () => payrollApi.generate(month), onSuccess: () => { inv(); toast.success('Payroll calculated from attendance'); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  const fin = useMutation({ mutationFn: () => payrollApi.finalize(month), onSuccess: () => { inv(); setConfirmFinal(false); toast.success('Payroll finalised. Payslips are now visible to staff.'); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  const manage = can(P.PAYROLL_MANAGE) && !readOnly;
  const slips = data?.payslips ?? [];
  const drafts = slips.filter((p) => p.status === 'DRAFT').length;
  const unpaid = slips.filter((p) => p.status === 'FINALIZED').map((p) => p.id);
  return (
    <div>
      <PageHeader title="Salary & payroll" subtitle="Monthly salary calculated from attendance: absent days and half days reduce pay (loss of pay); approved paid leave does not."
        actions={<>
          <Input aria-label="Month" type="month" max={toISODate().slice(0, 7)} value={month} onChange={(e) => setMonth(e.target.value)} />
          {slips.length > 0 && <Button variant="secondary" onClick={() => exportCsv(`payroll-${month}.csv`, slips, [{ header: 'Code', value: (p) => p.employeeCode }, { header: 'Name', value: (p) => p.staffName }, { header: 'Working days', value: (p) => p.workingDays }, { header: 'Payable days', value: (p) => p.payableDays }, { header: 'Gross', value: (p) => p.gross }, { header: 'Bonus', value: (p) => p.bonus }, { header: 'LOP', value: (p) => p.lopAmount }, { header: 'Deductions', value: (p) => p.totalDeductions }, { header: 'Net', value: (p) => p.net }, { header: 'Status', value: (p) => p.status }, { header: 'Paid on', value: (p) => p.paidOn }, { header: 'Reference', value: (p) => p.paymentReference }])}><Download className="h-4 w-4" />Export</Button>}
          {manage && <Button variant="secondary" loading={gen.isPending} onClick={() => gen.mutate()}><RefreshCw className="h-4 w-4" />{slips.length ? 'Recalculate drafts' : 'Generate payroll'}</Button>}
          {manage && drafts > 0 && <Button onClick={() => setConfirmFinal(true)}><Lock className="h-4 w-4" />Finalise {drafts}</Button>}
          {manage && unpaid.length > 0 && <Button variant="success" onClick={() => setPaying(unpaid)}><Wallet className="h-4 w-4" />Mark {unpaid.length} as paid</Button>}
        </>} />
      {isCurrent && <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">This month is not over yet. Remaining working days are counted as payable, so the figures are an estimate. Usually you generate payroll for the previous month.</div>}
      {data && slips.length > 0 && (
        <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatCard label="Gross (incl. bonus)" value={money(data.totals.gross)} />
          <StatCard label="Deductions" value={money(data.totals.deductions)} tone="red" />
          <StatCard label="Paid" value={money(data.totals.paid)} tone="green" />
          <StatCard label="To pay" value={money(data.totals.pending)} tone="yellow" />
        </div>
      )}
      <Card>
        <DataTable rows={slips} loading={isLoading} rowKey={(p) => p.id}
          empty={<EmptyState title={`No payroll for ${month} yet`} message="Generate payroll to calculate each staff member's salary from their attendance." action={manage && <Button loading={gen.isPending} onClick={() => gen.mutate()}>Generate payroll</Button>} />}
          columns={[
            { header: 'Staff', cell: (p) => <div><p className="font-medium">{p.staffName}</p><p className="text-xs text-slate-500">{p.employeeCode} · {p.designation}</p></div> },
            { header: 'Days', cell: (p) => <div className="text-xs"><p><b>{p.payableDays}</b> / {p.workingDays} payable</p><p className="text-slate-500">P {p.presentDays} · L {p.leaveDays} · H {p.halfDays} · A {p.absentDays}{p.lateDays ? ` · Late ${p.lateDays}` : ''}</p>{!!p.lateDeductionDays && <p className="text-orange-600">−{p.lateDeductionDays}d for late</p>}</div> },
            { header: 'Gross', align: 'right', cell: (p) => money(p.gross) },
            { header: 'Bonus', align: 'right', cell: (p) => (p.bonus ? <span className="text-green-700">+{money(p.bonus)}</span> : '-') },
            { header: 'Loss of pay', align: 'right', cell: (p) => (p.lopAmount ? <span className="text-red-600">-{money(p.lopAmount)}</span> : '-') },
            { header: 'Other deductions', align: 'right', cell: (p) => money(p.totalDeductions - p.lopAmount) },
            { header: 'Net pay', align: 'right', cell: (p) => <b>{money(p.net)}</b> },
            { header: 'Status', cell: (p) => <div><Badge tone={p.status === 'PAID' ? 'green' : p.status === 'FINALIZED' ? 'blue' : 'yellow'}>{p.status === 'FINALIZED' ? 'Ready to pay' : titleCase(p.status)}</Badge>{p.status === 'PAID' && <p className="mt-0.5 text-[11px] text-slate-500">{p.paidOn} · {titleCase(p.paymentMode ?? '')}{p.paymentReference ? ` · ${p.paymentReference}` : ''}</p>}</div> },
            { header: '', align: 'right', cell: (p) => <div className="flex justify-end gap-1">
              {manage && p.status === 'DRAFT' && <Button size="sm" variant="ghost" onClick={() => setAdjust(p)}>Adjust</Button>}
              {manage && p.status === 'FINALIZED' && <Button size="sm" variant="ghost" onClick={() => setPaying([p.id])}>Pay</Button>}
              <Link to={`/app/payroll/payslips/${p.id}`}><Button size="sm" variant="ghost">Payslip</Button></Link>
            </div> },
          ]}
          footer={slips.length ? <tr><td className="td" colSpan={6}>Total</td><td className="td text-right">{money(data?.totals.net)}</td><td colSpan={2} /></tr> : undefined} />
      </Card>
      <p className="mt-3 text-xs text-slate-500">Draft: still editable and recalculated from attendance. Finalised: locked, visible to the staff member. Paid: salary handed over (the payment method and UTR/reference are recorded; it is also added to Expenses).</p>
      {adjust && <AdjustModal slip={adjust} onClose={() => setAdjust(null)} onDone={inv} />}
      {paying && <PayModal ids={paying} onClose={() => setPaying(null)} onDone={inv} />}
      <ConfirmDialog open={confirmFinal} danger={false} title={`Finalise payroll for ${month}`} message="Finalised payslips are locked (attendance changes no longer affect them) and become visible to staff in My Workspace." confirmText="Finalise" loading={fin.isPending} onClose={() => setConfirmFinal(false)} onConfirm={() => fin.mutate()} />
    </div>
  );
}

function AdjustModal({ slip, onClose, onDone }: { slip: Payslip; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ bonus: String(slip.bonus || ''), advanceDeduction: String(slip.advanceDeduction || ''), remarks: slip.remarks ?? '' });
  const m = useMutation({ mutationFn: () => payrollApi.adjust(slip.id, { bonus: Number(f.bonus) || 0, advanceDeduction: Number(f.advanceDeduction) || 0, remarks: f.remarks.trim() || undefined }), onSuccess: () => { onDone(); toast.success('Payslip updated'); onClose(); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  const net = slip.gross + (Number(f.bonus) || 0) - (slip.totalDeductions - slip.advanceDeduction) - (Number(f.advanceDeduction) || 0);
  return (
    <Modal open onClose={onClose} title={`Adjust ${slip.staffName} · ${slip.month}`} size="sm" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={m.isPending} onClick={() => m.mutate()}>Save</Button></>}>
      <div className="space-y-3">
        <Input label="Bonus / incentive (₹)" type="number" min={0} value={f.bonus} onChange={(e) => setF({ ...f, bonus: e.target.value })} />
        <Input label="Advance recovery (₹)" type="number" min={0} value={f.advanceDeduction} onChange={(e) => setF({ ...f, advanceDeduction: e.target.value })} hint="Salary advance given earlier, recovered this month" />
        <Input label="Remarks" maxLength={150} value={f.remarks} onChange={(e) => setF({ ...f, remarks: e.target.value })} />
        <p className="rounded-lg bg-slate-50 p-3 text-sm">New net pay: <b>{money(net)}</b></p>
      </div>
    </Modal>
  );
}

function PayModal({ ids, onClose, onDone }: { ids: string[]; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [f, setF] = useState<{ paidOn: string; mode: PaymentMode; reference: string }>({ paidOn: toISODate(), mode: 'BANK_TRANSFER', reference: '' });
  const m = useMutation({ mutationFn: () => payrollApi.markPaid(ids, { ...f, reference: f.reference.trim() || undefined }), onSuccess: (r) => { onDone(); toast.success(`${r.updated} salary payment(s) recorded`); onClose(); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  return (
    <Modal open onClose={onClose} title={`Record salary payment (${ids.length})`} size="sm" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant="success" loading={m.isPending} onClick={() => m.mutate()}><CheckCircle2 className="h-4 w-4" />Mark as paid</Button></>}>
      <div className="space-y-3">
        <Input label="Paid on" type="date" max={toISODate()} value={f.paidOn} onChange={(e) => setF({ ...f, paidOn: e.target.value })} />
        <Select label="Paid by" value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value as PaymentMode })} options={['BANK_TRANSFER', 'UPI', 'CASH', 'CHEQUE'].map((x) => ({ value: x, label: titleCase(x) }))} />
        <Input label="UTR / cheque / reference no. (optional)" maxLength={60} value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} />
      </div>
    </Modal>
  );
}
