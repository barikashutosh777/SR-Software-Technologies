import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Printer } from 'lucide-react';
import { publicApi } from '@/api/auth';
import { Button, ErrorState, Spinner } from '@/components/ui';
import { InstitutionLogo } from '@/components/Logo';
import { useBranding } from '@/theme/BrandingProvider';
import { fmtDate, fmtDateTime, money } from '@/lib/format';
import type { StatementView } from '@/types';

/** Public, token-protected fee statement that parents open from a shared link. Read-only. */
export function StatementPage() {
  const { token = '' } = useParams();
  const { data, isLoading, error } = useQuery<StatementView>({ queryKey: ['statement', token], queryFn: () => publicApi.statement(token), enabled: /^[A-Za-z0-9+/=_-]{8,300}$/.test(token) });
  useBranding(data?.institution.branding, data?.institution.name);
  if (isLoading) return <Spinner className="h-screen" />;
  if (error || !data) return <div className="mx-auto max-w-lg p-6"><ErrorState message="This statement link is invalid or has expired. Please ask the institution for a new link." /></div>;
  return (
    <div className="min-h-screen bg-slate-100 p-4 sm:p-8">
      <article className="mx-auto max-w-3xl rounded-xl bg-white p-6 shadow-sm sm:p-8">
        <header className="flex items-start justify-between border-b-2 border-brand pb-4">
          <div className="flex items-center gap-3"><InstitutionLogo url={data.institution.branding.logoUrl} name={data.institution.name} className="h-12 w-12" /><div><h1 className="text-lg font-bold text-brand">{data.institution.name}</h1><p className="text-xs text-slate-500">{data.institution.address} · {data.institution.phone}</p></div></div>
          <Button size="sm" variant="secondary" className="no-print" onClick={() => window.print()}><Printer className="h-3.5 w-3.5" />Print</Button>
        </header>
        <div className="flex flex-wrap justify-between gap-2 py-4 text-sm">
          <div><p className="text-xs text-slate-500">Fee statement for</p><p className="font-semibold">{data.student.name}</p><p className="text-xs text-slate-500">{data.student.admissionNo} · {data.student.className}</p></div>
          <div className="text-right text-xs text-slate-500">Generated {fmtDateTime(data.generatedAt)}</div>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-2 py-2 text-left">Fee</th><th className="px-2 py-2 text-left">Due date</th><th className="px-2 py-2 text-right">Amount</th><th className="px-2 py-2 text-right">Discount</th><th className="px-2 py-2 text-right">Paid</th><th className="px-2 py-2 text-right">Balance</th></tr></thead>
            <tbody>{data.charges.map((c, i) => <tr key={i} className="border-b border-slate-100"><td className="px-2 py-2">{c.description}</td><td className="px-2 py-2">{fmtDate(c.dueDate)}</td><td className="px-2 py-2 text-right">{money(c.amount)}</td><td className="px-2 py-2 text-right">{c.discount ? money(c.discount) : '-'}</td><td className="px-2 py-2 text-right">{money(c.paid)}</td><td className={`px-2 py-2 text-right font-medium ${c.balance > 0 ? 'text-red-600' : 'text-green-700'}`}>{money(c.balance)}</td></tr>)}</tbody>
            <tfoot className="font-bold"><tr><td className="px-2 py-3" colSpan={2}>Total</td><td className="px-2 py-3 text-right">{money(data.totals.charged)}</td><td className="px-2 py-3 text-right">{money(data.totals.discount)}</td><td className="px-2 py-3 text-right">{money(data.totals.paid)}</td><td className="px-2 py-3 text-right text-red-600">{money(data.totals.due)}</td></tr></tfoot>
          </table>
        </div>
        <div className={`mt-6 rounded-lg p-4 text-center ${data.totals.due > 0 ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-700'}`}>
          <p className="text-sm">{data.totals.due > 0 ? 'Amount due' : 'All fees paid'}</p><p className="text-2xl font-bold">{money(data.totals.due)}</p>
        </div>
        <p className="mt-6 text-center text-xs text-slate-400">For questions contact {data.institution.name}. This link is private; please do not share it.</p>
      </article>
    </div>
  );
}
