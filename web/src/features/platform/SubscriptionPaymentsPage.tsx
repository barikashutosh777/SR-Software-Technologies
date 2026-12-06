import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, XCircle } from 'lucide-react';
import { ownerApi } from '@/api/billing';
import { Badge, Button, Card, DataTable, EmptyState, Modal, PageHeader, Tabs, Textarea, useToast } from '@/components/ui';
import { fmtDate, fmtDateTime, money } from '@/lib/format';
import { apiErrorMessage } from '@/lib/http';
import type { BillingRequest } from '@/types';

/** Institutions submit their UPI / bank transfer details here; the app owner checks the bank statement and approves. */
export function SubscriptionPaymentsPage() {
  const qc = useQueryClient(); const toast = useToast();
  const [tab, setTab] = useState<'PENDING' | 'APPROVED' | 'REJECTED' | ''>('PENDING');
  const { data, isLoading } = useQuery({ queryKey: ['ownerPayments', tab], queryFn: () => ownerApi.payments(tab || undefined) });
  const { data: pending } = useQuery({ queryKey: ['ownerPayments', 'PENDING'], queryFn: () => ownerApi.payments('PENDING') });
  const [act, setAct] = useState<{ r: BillingRequest; approve: boolean } | null>(null);
  const [note, setNote] = useState('');
  const m = useMutation({
    mutationFn: () => (act!.approve ? ownerApi.approve(act!.r.id, note || undefined) : ownerApi.reject(act!.r.id, note)),
    onSuccess: () => { ['ownerPayments', 'platformDashboard', 'institutions', 'institution'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })); toast.success(act!.approve ? 'Payment approved. Plan activated.' : 'Payment rejected. The institution will see your reason.'); setAct(null); setNote(''); },
    onError: (e) => toast.error(apiErrorMessage(e)),
  });
  return (
    <div>
      <PageHeader title="Subscription payments" subtitle="Check each UTR / transaction ID in your bank or UPI app, then approve to activate the plan." />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'PENDING', label: 'Waiting for check', count: pending?.length }, { value: 'APPROVED', label: 'Approved' }, { value: 'REJECTED', label: 'Rejected' }, { value: '', label: 'All' }]} />
      <Card>
        <DataTable rows={data} loading={isLoading} rowKey={(r) => r.id} empty={<EmptyState title={tab === 'PENDING' ? 'Nothing to check' : 'No payments'} message={tab === 'PENDING' ? 'New payments from institutions will appear here.' : undefined} />} columns={[
          { header: 'Submitted', cell: (r) => <div className="text-xs"><p>{fmtDateTime(r.submittedAt)}</p><p className="text-slate-500">by {r.submittedBy}</p></div> },
          { header: 'Institution', cell: (r) => <Link to={`/app/platform/institutions/${r.institutionId}`} className="font-medium hover:text-brand">{r.institutionName}<p className="text-xs font-normal text-slate-500">/{r.institutionSlug}</p></Link> },
          { header: 'Plan', cell: (r) => <div><p>{r.planName}</p><p className="text-xs text-slate-500">{r.months} month(s){r.offerCode ? ` · ${r.offerCode}` : ''}</p></div> },
          { header: 'Amount', cell: (r) => <div><p className="font-semibold">{money(r.total)}</p>{r.discount > 0 && <p className="text-xs text-green-700">−{money(r.discount)} offer</p>}</div> },
          { header: 'Payment', cell: (r) => <div className="text-xs"><p className="font-mono font-semibold">{r.reference}</p><p className="text-slate-500">{r.mode.replace('_', ' ')} · {fmtDate(r.paidOn)} · {r.payerName}</p>{r.note && <p className="text-slate-500">“{r.note}”</p>}</div> },
          { header: 'Status', cell: (r) => <div><Badge tone={r.status === 'APPROVED' ? 'green' : r.status === 'PENDING' ? 'yellow' : 'red'}>{r.status === 'PENDING' ? 'Waiting' : r.status === 'APPROVED' ? 'Approved' : 'Rejected'}</Badge>{r.decidedBy && <p className="mt-0.5 text-[11px] text-slate-500">{r.decidedBy}{r.decisionNote ? `: ${r.decisionNote}` : ''}</p>}</div> },
          { header: '', align: 'right', cell: (r) => r.status === 'PENDING' && <div className="flex justify-end gap-1"><Button size="sm" onClick={() => setAct({ r, approve: true })}><CheckCircle2 className="h-3.5 w-3.5" />Approve</Button><Button size="sm" variant="ghost" className="text-red-600" onClick={() => setAct({ r, approve: false })}><XCircle className="h-3.5 w-3.5" />Reject</Button></div> },
        ]} />
      </Card>
      {act && (
        <Modal open onClose={() => setAct(null)} title={act.approve ? 'Approve payment' : 'Reject payment'} size="sm" footer={<><Button variant="secondary" onClick={() => setAct(null)}>Cancel</Button><Button variant={act.approve ? 'primary' : 'danger'} disabled={!act.approve && note.trim().length < 3} loading={m.isPending} onClick={() => m.mutate()}>{act.approve ? 'Approve & activate' : 'Reject'}</Button></>}>
          <p className="mb-3 text-sm">{act.r.institutionName} · <b>{money(act.r.total)}</b> · ref <span className="font-mono">{act.r.reference}</span></p>
          {act.approve && <p className="mb-3 rounded-lg bg-green-50 p-3 text-sm text-green-800">{act.r.planName} will be active for {act.r.months} month(s) and the free trial ends now.</p>}
          <Textarea label={act.approve ? 'Note (optional)' : 'Reason (shown to the institution)'} required={!act.approve} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder={act.approve ? '' : 'e.g. No payment found with this UTR. Please check and submit again.'} />
        </Modal>
      )}
    </div>
  );
}
