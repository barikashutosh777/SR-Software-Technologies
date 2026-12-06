import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Printer } from 'lucide-react';
import { payrollApi } from '@/api/payroll';
import { useAuth } from '@/auth/AuthProvider';
import { Button, ErrorState, Spinner } from '@/components/ui';
import { InstitutionLogo } from '@/components/Logo';
import { fmtDate, money, titleCase } from '@/lib/format';
import { apiErrorMessage } from '@/lib/http';

export function PayslipPage() {
  const { id = '' } = useParams();
  const { user, can } = useAuth();
  const { data: p, isLoading, error } = useQuery({ queryKey: ['payslip', id], queryFn: () => payrollApi.payslip(id) });
  if (isLoading) return <Spinner />;
  if (error || !p) return <ErrorState message={apiErrorMessage(error, 'Payslip not found')} />;
  const inst = user!.institution!;
  const [y, m] = p.month.split('-').map(Number);
  const monthName = new Date(y!, m! - 1, 1).toLocaleString('en-IN', { month: 'long', year: 'numeric' });
  const earnings = [{ name: 'Basic', amount: p.basic }, ...p.allowances, ...(p.bonus ? [{ name: 'Bonus / incentive', amount: p.bonus }] : [])];
  const deductions = [...(p.lopAmount ? [{ name: `Loss of pay (${p.workingDays - p.payableDays} day(s)${p.lateDeductionDays ? `, incl. ${p.lateDeductionDays} for ${p.lateDays} late marks` : ''})`, amount: p.lopAmount }] : []), ...p.deductions, ...(p.advanceDeduction ? [{ name: 'Advance recovery', amount: p.advanceDeduction }] : [])];
  return (
    <div>
      <div className="no-print mb-4 flex items-center justify-between">
        <Link to={can('PAYROLL_VIEW') ? '/app/payroll' : '/app/me'} className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-brand"><ArrowLeft className="h-4 w-4" />Back</Link>
        <Button onClick={() => window.print()}><Printer className="h-4 w-4" />Print / Save PDF</Button>
      </div>
      <article className="mx-auto max-w-2xl rounded-xl border border-slate-200 bg-white p-8 shadow-sm print:border-0 print:shadow-none">
        <header className="flex items-start justify-between border-b-2 border-brand pb-4">
          <div className="flex items-center gap-3"><InstitutionLogo url={inst.branding.logoUrl} name={inst.name} className="h-14 w-14" /><div><h1 className="text-lg font-bold text-brand">{inst.name}</h1><p className="text-xs text-slate-500">{[inst.address, inst.city, inst.state, inst.pincode].filter(Boolean).join(', ')}</p></div></div>
          <div className="text-right"><p className="text-xs uppercase tracking-wider text-slate-500">Payslip</p><p className="font-bold">{monthName}</p>{p.status !== 'PAID' && <p className="text-xs font-semibold text-amber-600">{p.status === 'DRAFT' ? 'DRAFT' : 'NOT YET PAID'}</p>}</div>
        </header>
        <section className="grid grid-cols-2 gap-x-6 gap-y-1 py-4 text-sm">
          <p><span className="text-slate-500">Name:</span> <b>{p.staffName}</b></p><p><span className="text-slate-500">Employee code:</span> {p.employeeCode}</p>
          <p><span className="text-slate-500">Designation:</span> {p.designation}</p><p><span className="text-slate-500">Working days:</span> {p.workingDays}</p>
          <p><span className="text-slate-500">Payable days:</span> {p.payableDays}</p><p><span className="text-slate-500">Present / leave / half / absent:</span> {p.presentDays} / {p.leaveDays} / {p.halfDays} / {p.absentDays}</p>{!!p.lateDays && <p><span className="text-slate-500">Late marks:</span> {p.lateDays}{p.lateDeductionDays ? ` (${p.lateDeductionDays} day deducted)` : ''}</p>}
        </section>
        <div className="grid grid-cols-2 gap-4 text-sm">
          <table className="w-full"><thead><tr className="border-y border-slate-200 bg-slate-50 text-left text-xs uppercase text-slate-500"><th className="px-2 py-1.5">Earnings</th><th className="px-2 py-1.5 text-right">₹</th></tr></thead>
            <tbody>{earnings.map((e) => <tr key={e.name} className="border-b border-slate-100"><td className="px-2 py-1.5">{e.name}</td><td className="px-2 py-1.5 text-right">{money(e.amount)}</td></tr>)}</tbody>
            <tfoot><tr className="font-semibold"><td className="px-2 py-1.5">Total</td><td className="px-2 py-1.5 text-right">{money(p.gross + p.bonus)}</td></tr></tfoot></table>
          <table className="w-full"><thead><tr className="border-y border-slate-200 bg-slate-50 text-left text-xs uppercase text-slate-500"><th className="px-2 py-1.5">Deductions</th><th className="px-2 py-1.5 text-right">₹</th></tr></thead>
            <tbody>{deductions.map((e) => <tr key={e.name} className="border-b border-slate-100"><td className="px-2 py-1.5">{e.name}</td><td className="px-2 py-1.5 text-right">{money(e.amount)}</td></tr>)}{!deductions.length && <tr><td className="px-2 py-1.5 text-slate-400">None</td><td /></tr>}</tbody>
            <tfoot><tr className="font-semibold"><td className="px-2 py-1.5">Total</td><td className="px-2 py-1.5 text-right">{money(p.totalDeductions)}</td></tr></tfoot></table>
        </div>
        <div className="mt-5 flex items-center justify-between rounded-lg bg-brand-light p-4"><span className="font-semibold">Net pay</span><span className="text-2xl font-bold text-brand">{money(p.net)}</span></div>
        {p.status === 'PAID' && <p className="mt-3 text-xs text-slate-600">Paid on {fmtDate(p.paidOn)} by {titleCase(p.paymentMode ?? '')}{p.paymentReference ? ` (ref ${p.paymentReference})` : ''}.</p>}
        {p.remarks && <p className="mt-1 text-xs text-slate-600">Remarks: {p.remarks}</p>}
        <p className="mt-8 text-center text-[10px] text-slate-400">Computer-generated payslip · {user?.platform?.companyName}</p>
      </article>
    </div>
  );
}
