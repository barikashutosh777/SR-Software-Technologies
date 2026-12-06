import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Search, Wallet } from 'lucide-react';
import { paymentsApi } from '@/api/payments';
import { useAuth } from '@/auth/AuthProvider';
import { Badge, Button, Card, ConfirmDialog, DataTable, Input, Pagination, PageHeader, Select, statusTone, useToast } from '@/components/ui';
import { P } from '@/lib/permissions';
import { fmtDate, money, titleCase, toISODate } from '@/lib/format';
import { apiErrorMessage } from '@/lib/http';
import { exportCsv, cn } from '@/lib/utils';
import type { Payment } from '@/types';

export function PaymentsPage() {
  const { can } = useAuth(); const nav = useNavigate(); const qc = useQueryClient(); const toast = useToast();
  const first = new Date(); first.setDate(1);
  const [f, setF] = useState({ from: toISODate(new Date(first.getFullYear(), first.getMonth() - 2, 1)), to: toISODate(), mode: '', status: '', q: '' });
  const [deb, setDeb] = useState('');
  const [page, setPage] = useState(0);
  const [voiding, setVoiding] = useState<Payment | null>(null);
  useEffect(() => { const t = setTimeout(() => { setDeb(f.q.trim()); setPage(0); }, 300); return () => clearTimeout(t); }, [f.q]);
  const query = { from: f.from, to: f.to, mode: f.mode || undefined, status: f.status || undefined, q: deb || undefined, page, size: 25 };
  const { data, isLoading } = useQuery({ queryKey: ['payments', query], queryFn: () => paymentsApi.list(query), placeholderData: keepPreviousData });
  const voidM = useMutation({ mutationFn: (reason: string) => paymentsApi.void(voiding!.id, reason), onSuccess: () => { toast.success('Payment voided'); setVoiding(null); ['payments', 'ledger', 'students', 'dashboard'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  const pageTotal = (data?.content ?? []).filter((p) => p.status === 'ACTIVE').reduce((s, p) => s + p.amount, 0);

  return (
    <div>
      <PageHeader title="Payments" subtitle="Payment register with full history. Wrong entries are voided with a reason, never deleted."
        actions={<>
          <Button variant="secondary" onClick={async () => { const all = await paymentsApi.list({ ...query, page: 0, size: 100 }); exportCsv(`payments_${f.from}_${f.to}.csv`, all.content, [{ header: 'Receipt', value: (p) => p.receiptNo }, { header: 'Date', value: (p) => p.paidOn }, { header: 'Student', value: (p) => p.studentName }, { header: 'Admission', value: (p) => p.admissionNo }, { header: 'Mode', value: (p) => p.mode }, { header: 'Reference', value: (p) => p.referenceNo }, { header: 'Paid by', value: (p) => p.payerName }, { header: 'Amount', value: (p) => p.amount }, { header: 'Status', value: (p) => p.status }, { header: 'Collected by', value: (p) => p.collectedBy }]); }}><Download className="h-4 w-4" />Export</Button>
          {can(P.PAYMENT_RECORD) && <Link to="/app/payments/collect"><Button><Wallet className="h-4 w-4" />Record payment</Button></Link>}
        </>} />
      <Card>
        <div className="flex flex-wrap items-end gap-3 border-b border-slate-100 p-3">
          <div className="relative min-w-[200px] flex-1"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" /><input aria-label="Search payments" className="input pl-9" placeholder="Student, payer, receipt no., UTR" value={f.q} maxLength={60} onChange={(e) => setF({ ...f, q: e.target.value })} /></div>
          <Input label="From" type="date" value={f.from} onChange={(e) => { setF({ ...f, from: e.target.value }); setPage(0); }} />
          <Input label="To" type="date" value={f.to} onChange={(e) => { setF({ ...f, to: e.target.value }); setPage(0); }} />
          <Select aria-label="Mode" value={f.mode} onChange={(e) => { setF({ ...f, mode: e.target.value }); setPage(0); }} placeholder="All modes" options={['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'CARD', 'ONLINE'].map((m) => ({ value: m, label: titleCase(m) }))} />
          <Select aria-label="Status" value={f.status} onChange={(e) => { setF({ ...f, status: e.target.value }); setPage(0); }} placeholder="All" options={[{ value: 'ACTIVE', label: 'Active' }, { value: 'VOID', label: 'Void' }]} />
        </div>
        <DataTable rows={data?.content} loading={isLoading} rowKey={(p) => p.id} onRowClick={(p) => nav(`/app/payments/${p.id}/receipt`)} rowClass={(p) => cn(p.status === 'VOID' && 'bg-red-50/40')}
          columns={[
            { header: 'Receipt', cell: (p) => <span className="font-medium">{p.receiptNo}</span> },
            { header: 'Date', cell: (p) => fmtDate(p.paidOn) },
            { header: 'Student', cell: (p) => <div><p>{p.studentName}</p><p className="text-xs text-slate-500">{p.admissionNo} · {p.className}</p>{p.payerName && <p className="text-xs text-slate-500">Paid by {p.payerName}</p>}</div> },
            { header: 'Mode', cell: (p) => <div><p>{titleCase(p.mode)}</p>{p.referenceNo && <p className="text-xs text-slate-500">{p.referenceNo}</p>}</div> },
            { header: 'By', cell: (p) => <span className="text-xs">{p.collectedBy}</span> },
            { header: 'Status', cell: (p) => <Badge tone={statusTone(p.status)}>{p.status}</Badge> },
            { header: 'Amount', align: 'right', cell: (p) => <span className={cn('font-semibold', p.status === 'VOID' && 'text-slate-400 line-through')}>{money(p.amount)}</span> },
            { header: '', align: 'right', cell: (p) => can(P.PAYMENT_VOID) && p.status === 'ACTIVE' && <Button size="sm" variant="ghost" className="text-red-600" onClick={(e) => { e.stopPropagation(); setVoiding(p); }}>Void</Button> },
          ]}
          footer={data?.content.length ? <tr><td className="td" colSpan={6}>Total on this page (active)</td><td className="td text-right">{money(pageTotal)}</td><td /></tr> : undefined} />
        {data && <Pagination page={data.page} totalPages={data.totalPages} total={data.totalElements} onChange={setPage} />}
      </Card>
      <ConfirmDialog open={!!voiding} requireReason title={`Void receipt ${voiding?.receiptNo}`} message={`This reverses ${money(voiding?.amount)} from ${voiding?.studentName}'s account and re-opens the fees it paid. The receipt number is never reused.`} confirmText="Void payment" loading={voidM.isPending} onClose={() => setVoiding(null)} onConfirm={(r) => voidM.mutate(r)} />
    </div>
  );
}
