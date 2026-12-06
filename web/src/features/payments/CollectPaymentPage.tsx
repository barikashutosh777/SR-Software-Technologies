import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Printer, Mail, Wallet } from 'lucide-react';
import { studentsApi } from '@/api/students';
import { paymentsApi } from '@/api/payments';
import { Button, Card, Input, PageHeader, Select, Spinner, Textarea, useToast } from '@/components/ui';
import { apiErrorMessage, apiFieldErrors } from '@/lib/http';
import { fmtDate, money, round2, toISODate } from '@/lib/format';
import type { Payment, PaymentMode, Student } from '@/types';
import { StudentPicker } from '@/features/students/StudentPicker';
import { cn } from '@/lib/utils';

const MODES: { value: PaymentMode; label: string }[] = [
  { value: 'CASH', label: 'Cash' }, { value: 'UPI', label: 'UPI' }, { value: 'BANK_TRANSFER', label: 'Bank transfer' }, { value: 'CHEQUE', label: 'Cheque' }, { value: 'CARD', label: 'Card' },
];

export function CollectPaymentPage() {
  const [sp] = useSearchParams();
  const qc = useQueryClient(); const toast = useToast();
  const [student, setStudent] = useState<Student | null>(null);
  const preId = sp.get('studentId');
  const { data: pre } = useQuery({ queryKey: ['student', preId], queryFn: () => studentsApi.get(preId!), enabled: !!preId && !student });
  useEffect(() => { if (pre && !student) setStudent(pre); }, [pre]); // eslint-disable-line react-hooks/exhaustive-deps

  const { data: ledger, isLoading } = useQuery({ queryKey: ['ledger', student?.id], queryFn: () => studentsApi.ledger(student!.id), enabled: !!student });
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState<PaymentMode>('CASH');
  const [ref, setRef] = useState('');
  const [payer, setPayer] = useState('');
  const [paidOn, setPaidOn] = useState(toISODate());
  const [remarks, setRemarks] = useState('');
  const [manual, setManual] = useState(false);
  const [alloc, setAlloc] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState<Payment | null>(null);
  const [idem, setIdem] = useState(() => crypto.randomUUID());

  const due = ledger?.openCharges.reduce((s, c) => s + c.amount - c.discountAmount - c.paidAmount, 0) ?? 0;
  const amt = round2(Number(amount) || 0);
  const allocTotal = useMemo(() => round2(Object.values(alloc).reduce((s, v) => s + (Number(v) || 0), 0)), [alloc]);

  const reset = () => { setStudent(null); setAmount(''); setRef(''); setPayer(''); setRemarks(''); setAlloc({}); setManual(false); setDone(null); setErrors({}); setIdem(crypto.randomUUID()); setMode('CASH'); setPaidOn(toISODate()); };

  const save = useMutation({
    mutationFn: () => paymentsApi.record({
      studentId: student!.id, amount: amt, mode, referenceNo: ref.trim() || undefined, payerName: payer.trim() || undefined, paidOn, remarks: remarks.trim() || undefined, idempotencyKey: idem,
      allocation: manual ? 'MANUAL' : 'AUTO', allocations: manual ? Object.entries(alloc).filter(([, v]) => Number(v) > 0).map(([chargeId, v]) => ({ chargeId, amount: round2(Number(v)) })) : undefined,
    }),
    onSuccess: (p) => { setDone(p); ['ledger', 'students', 'student', 'payments', 'dashboard'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })); toast.success(`Payment recorded. Receipt ${p.receiptNo}`); },
    onError: (e) => { setErrors(apiFieldErrors(e)); toast.error(apiErrorMessage(e)); },
  });
  const email = useMutation({ mutationFn: () => paymentsApi.emailReceipt(done!.id), onSuccess: (r) => toast.success(r.message) });

  const submit = () => {
    const e: Record<string, string> = {};
    if (!(amt > 0)) e.amount = 'Enter an amount';
    if (amt > 10_000_000) e.amount = 'Amount looks too large';
    if (paidOn > toISODate()) e.paidOn = 'Cannot be a future date';
    if (manual && allocTotal > amt) e.amount = 'Allocated total exceeds the amount';
    setErrors(e);
    if (!Object.keys(e).length) save.mutate();
  };

  if (done) return (
    <div className="mx-auto max-w-lg">
      <Card className="p-8 text-center">
        <CheckCircle2 className="mx-auto h-14 w-14 text-green-500" />
        <h2 className="mt-3 text-xl font-bold">{money(done.amount)} received</h2>
        <p className="mt-1 text-sm text-slate-500">Receipt <b>{done.receiptNo}</b> for {done.studentName}</p>
        {!!done.advanceAmount && <p className="mt-2 text-sm text-blue-700">{money(done.advanceAmount)} kept as advance credit.</p>}
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Link to={`/app/payments/${done.id}/receipt`}><Button><Printer className="h-4 w-4" />View / print receipt</Button></Link>
          <Button variant="secondary" loading={email.isPending} onClick={() => email.mutate()}><Mail className="h-4 w-4" />Email receipt</Button>
          <Button variant="secondary" onClick={reset}>Collect another</Button>
        </div>
      </Card>
    </div>
  );

  return (
    <div>
      <PageHeader title="Record payment" subtitle="Record a fee payment the institution received (cash, UPI, bank, cheque). Full or partial; every payment gets a receipt and stays in the history." />
      <div className="grid gap-5 lg:grid-cols-5">
        <div className="space-y-5 lg:col-span-3">
          <Card className="p-4"><StudentPicker value={student} onChange={(s) => { setStudent(s); setAlloc({}); setAmount(''); }} /></Card>
          {student && (
            <Card title="Open dues" actions={<label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={manual} onChange={(e) => { setManual(e.target.checked); setAlloc({}); }} />Choose which fees to pay</label>}>
              {isLoading ? <Spinner /> : !ledger?.openCharges.length ? <p className="p-6 text-center text-sm text-green-700">No dues. Any amount will be kept as advance.</p> : (
                <ul className="divide-y divide-slate-100">
                  {ledger.openCharges.map((c) => {
                    const d = round2(c.amount - c.discountAmount - c.paidAmount);
                    return (
                      <li key={c.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                        <div className="flex-1"><p>{c.description}</p><p className={cn('text-xs', c.dueDate < toISODate() ? 'text-red-600' : 'text-slate-500')}>Due {fmtDate(c.dueDate)}{c.paidAmount ? ` · paid ${money(c.paidAmount)}` : ''}</p></div>
                        <span className="font-medium tabular-nums">{money(d)}</span>
                        {manual && <input aria-label={`Pay towards ${c.description}`} type="number" min={0} max={d} step="0.01" className="input w-28 py-1" value={alloc[c.id] ?? ''} placeholder="0"
                          onChange={(e) => { const v = e.target.value; setAlloc((a) => { const n = { ...a, [c.id]: Number(v) > d ? String(d) : v }; setAmount(String(round2(Object.values(n).reduce((s, x) => s + (Number(x) || 0), 0)))); return n; }); }} />}
                      </li>
                    );
                  })}
                  <li className="flex justify-between bg-slate-50 px-4 py-2.5 text-sm font-semibold"><span>Total due</span><span className="text-red-600">{money(due)}</span></li>
                </ul>
              )}
            </Card>
          )}
        </div>
        <div className="lg:col-span-2">
          <Card title="Payment" className="sticky top-4">
            <div className="space-y-3 p-4">
              <div>
                <Input label="Amount (₹)" required type="number" min={1} step="0.01" inputMode="decimal" value={amount} disabled={!student || manual} onChange={(e) => setAmount(e.target.value)} error={errors.amount} />
                {student && due > 0 && !manual && <div className="mt-1.5 flex gap-1.5"><Button size="sm" variant="secondary" onClick={() => setAmount(String(round2(due)))}>Full due {money(due)}</Button></div>}
              </div>
              <Select label="Mode" options={MODES} value={mode} onChange={(e) => setMode(e.target.value as PaymentMode)} />
              <div>
                <Input label="Paid by (name)" placeholder="Who paid? e.g. Ramesh Das (Father)" maxLength={80} value={payer} disabled={!student} onChange={(e) => setPayer(e.target.value)} error={errors.payerName} />
                {student && <div className="mt-1.5 flex flex-wrap gap-1.5">{[...student.guardians.map((g) => `${g.name} (${g.relation})`), `${student.firstName} ${student.lastName} (Student)`].map((n) => <button key={n} type="button" onClick={() => setPayer(n)} className={cn('rounded-full px-2 py-0.5 text-xs ring-1', payer === n ? 'bg-brand text-white ring-brand' : 'ring-slate-300 hover:bg-slate-50')}>{n}</button>)}</div>}
              </div>
              {mode !== 'CASH' && <Input label={mode === 'CHEQUE' ? 'Cheque no. / bank (optional)' : 'UTR / transaction no. (optional)'} maxLength={60} value={ref} onChange={(e) => setRef(e.target.value)} error={errors.referenceNo} />}
              <Input label="Payment date" type="date" max={toISODate()} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} error={errors.paidOn} />
              <Textarea label="Remarks" maxLength={200} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
              {student && amt > 0 && (
                <div className="rounded-lg bg-slate-50 p-3 text-sm">
                  <div className="flex justify-between"><span>Due now</span><span>{money(due)}</span></div>
                  <div className="flex justify-between"><span>Paying</span><span className="font-semibold text-green-700">- {money(amt)}</span></div>
                  <div className="mt-1 flex justify-between border-t border-slate-200 pt-1 font-semibold"><span>{due - amt >= 0 ? 'Balance after' : 'Advance credit'}</span><span>{money(Math.abs(round2(due - amt)))}</span></div>
                </div>
              )}
              <Button className="w-full" disabled={!student} loading={save.isPending} onClick={submit}><Wallet className="h-4 w-4" />Record payment</Button>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
