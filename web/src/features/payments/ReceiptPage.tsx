import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowLeft, Mail, Printer } from 'lucide-react';
import { paymentsApi } from '@/api/payments';
import { useAuth } from '@/auth/AuthProvider';
import { Button, ErrorState, Spinner, useToast } from '@/components/ui';
import { InstitutionLogo } from '@/components/Logo';
import { fmtDate, money, titleCase } from '@/lib/format';
import { apiErrorMessage } from '@/lib/http';

function inWords(n: number): string {
  const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const two = (x: number) => (x < 20 ? a[x]! : `${b[Math.floor(x / 10)]}${x % 10 ? ' ' + a[x % 10] : ''}`);
  const three = (x: number) => (x >= 100 ? `${a[Math.floor(x / 100)]} Hundred${x % 100 ? ' ' + two(x % 100) : ''}` : two(x));
  let r = Math.floor(n); if (r === 0) return 'Zero';
  const parts: string[] = [];
  for (const [d, w] of [[10_000_000, 'Crore'], [100_000, 'Lakh'], [1000, 'Thousand']] as const) { if (r >= d) { parts.push(`${three(Math.floor(r / d))} ${w}`); r %= d; } }
  if (r) parts.push(three(r));
  return parts.join(' ');
}

export function ReceiptPage() {
  const { id = '' } = useParams();
  const { user } = useAuth(); const toast = useToast();
  const { data: p, isLoading, error } = useQuery({ queryKey: ['payment', id], queryFn: () => paymentsApi.get(id) });
  const email = useMutation({ mutationFn: () => paymentsApi.emailReceipt(id), onSuccess: (r) => toast.success(r.message), onError: (e) => toast.error(apiErrorMessage(e)) });
  if (isLoading) return <Spinner />;
  if (error || !p) return <ErrorState message={apiErrorMessage(error, 'Receipt not found')} />;
  const inst = user!.institution!;
  return (
    <div>
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2">
        <Link to="/app/payments" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-brand"><ArrowLeft className="h-4 w-4" />Payments</Link>
        <div className="flex gap-2"><Button variant="secondary" loading={email.isPending} onClick={() => email.mutate()}><Mail className="h-4 w-4" />Email</Button><Button onClick={() => window.print()}><Printer className="h-4 w-4" />Print / Save PDF</Button></div>
      </div>
      <article className="relative mx-auto max-w-2xl overflow-hidden rounded-xl border border-slate-200 bg-white p-8 shadow-sm print:border-0 print:shadow-none">
        {p.status === 'VOID' && <div className="pointer-events-none absolute inset-0 flex items-center justify-center"><span className="-rotate-12 rounded-lg border-4 border-red-500 px-6 py-2 text-5xl font-black text-red-500/70">VOID</span></div>}
        <header className="flex items-start justify-between border-b-2 border-brand pb-4">
          <div className="flex items-center gap-3">
            <InstitutionLogo url={inst.branding.logoUrl} name={inst.name} className="h-14 w-14" />
            <div><h1 className="text-lg font-bold text-brand">{inst.name}</h1><p className="text-xs text-slate-500">{[inst.address, inst.city, inst.state, inst.pincode].filter(Boolean).join(', ')}</p><p className="text-xs text-slate-500">{inst.phone} · {inst.email}</p></div>
          </div>
          <div className="text-right"><p className="text-xs uppercase tracking-wider text-slate-500">Fee receipt</p><p className="font-mono text-sm font-bold">{p.receiptNo}</p><p className="text-xs text-slate-500">{fmtDate(p.paidOn)}</p></div>
        </header>
        <section className="grid grid-cols-2 gap-4 py-4 text-sm">
          <div><p className="text-xs text-slate-500">Student</p><p className="font-semibold">{p.studentName}</p><p className="text-xs text-slate-500">Adm. no. {p.admissionNo} · {p.className}</p>{p.payerName && <p className="mt-1 text-xs"><span className="text-slate-500">Paid by:</span> <b>{p.payerName}</b></p>}</div>
          <div className="text-right"><p className="text-xs text-slate-500">Payment mode</p><p className="font-semibold">{titleCase(p.mode)}</p>{p.referenceNo && <p className="text-xs text-slate-500">UTR / Ref: {p.referenceNo}</p>}</div>
        </section>
        <table className="w-full text-sm">
          <thead><tr className="border-y border-slate-200 bg-slate-50 text-left text-xs uppercase text-slate-500"><th className="px-2 py-2">#</th><th className="px-2 py-2">Particulars</th><th className="px-2 py-2 text-right">Amount</th></tr></thead>
          <tbody>
            {p.allocations.map((a, i) => <tr key={a.chargeId} className="border-b border-slate-100"><td className="px-2 py-2">{i + 1}</td><td className="px-2 py-2">{a.description}</td><td className="px-2 py-2 text-right tabular-nums">{money(a.amount)}</td></tr>)}
            {!!p.advanceAmount && <tr className="border-b border-slate-100"><td className="px-2 py-2">{p.allocations.length + 1}</td><td className="px-2 py-2">Advance (adjusted against future fees)</td><td className="px-2 py-2 text-right">{money(p.advanceAmount)}</td></tr>}
          </tbody>
          <tfoot><tr className="font-bold"><td /><td className="px-2 py-3 text-right">Total received</td><td className="px-2 py-3 text-right text-brand">{money(p.amount)}</td></tr></tfoot>
        </table>
        <p className="mt-2 text-xs text-slate-600"><b>In words:</b> Rupees {inWords(p.amount)} only</p>
        {p.remarks && <p className="mt-1 text-xs text-slate-600"><b>Remarks:</b> {p.remarks}</p>}
        {p.status === 'VOID' && <p className="mt-2 text-xs font-semibold text-red-600">Voided: {p.voidReason}</p>}
        <footer className="mt-10 flex items-end justify-between text-xs text-slate-500">
          <p className="max-w-xs">{inst.branding.receiptFooter}</p>
          <div className="text-center"><div className="mb-1 h-8 w-40 border-b border-slate-400" />Received by {p.collectedBy}</div>
        </footer>
        <p className="mt-6 text-center text-[10px] text-slate-400">Computer-generated receipt</p>
      </article>
    </div>
  );
}
