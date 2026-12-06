import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CalendarPlus, Download, Gift, KeyRound, Power, PowerOff, Wallet, ExternalLink, Copy, Lock } from 'lucide-react';
import { platformApi } from '@/api/platform';
import { ownerApi } from '@/api/billing';
import { Badge, Button, Card, ConfirmDialog, ErrorState, Input, Modal, Select, Spinner, StatCard, Tabs, Textarea, useToast } from '@/components/ui';
import { apiErrorMessage } from '@/lib/http';
import { fmtDate, fmtDateTime, money, titleCase, toISODate } from '@/lib/format';
import { downloadBlob } from '@/lib/utils';
import type { Institution, Module } from '@/types';
import { ModulePicker } from './ModulePicker';
import { SubStatusBadge, ValidUntil } from './shared';
import { ContactButtons } from '@/components/ContactButtons';
import { COMPANY } from '@/config/company';
import { useAuth } from '@/auth/AuthProvider';
import { P } from '@/lib/permissions';

type Tab = 'subscription' | 'usage' | 'profile' | 'history';

export function InstitutionDetailPage() {
  const { id = '' } = useParams();
  const qc = useQueryClient(); const toast = useToast();
  const { can } = useAuth();
  const isAdmin = can(P.PLATFORM_ADMIN), isSupport = can(P.PLATFORM_SUPPORT), isBilling = can(P.PLATFORM_BILLING);
  const [tab, setTab] = useState<Tab>('subscription');
  const [statusDlg, setStatusDlg] = useState<'ACTIVE' | 'SUSPENDED' | null>(null);
  const [free, setFree] = useState(false);
  const [extend, setExtend] = useState(false);
  const [pay, setPay] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const { data: inst, isLoading, error } = useQuery({ queryKey: ['platformInstitution', id], queryFn: () => platformApi.institution(id) });
  const refresh = () => ['platformInstitution', 'platformInst', 'platformDash', 'subHistory'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  const setStatus = useMutation({ mutationFn: ({ s, reason }: { s: 'ACTIVE' | 'SUSPENDED'; reason: string }) => platformApi.setStatus(id, s, reason), onSuccess: (i) => { refresh(); setStatusDlg(null); toast.success(i.status === 'ACTIVE' ? 'Institution activated' : 'Institution deactivated. Its users are signed out.'); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  const reset = useMutation({ mutationFn: () => platformApi.resetOwnerPassword(id), onSuccess: (r) => { setLink(r.link); refresh(); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  const exportM = useMutation({ mutationFn: () => platformApi.exportInstitution(id), onSuccess: (d) => downloadBlob(new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' }), `${inst?.slug}-export-${toISODate()}.json`) });

  if (isLoading) return <Spinner />;
  if (error || !inst) return <ErrorState message={apiErrorMessage(error, 'Institution not found')} />;
  const s = inst.subscription;
  return (
    <div>
      <Link to="/app/platform/institutions" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-brand"><ArrowLeft className="h-4 w-4" />Institutions</Link>
      <Card className="mb-5 p-5">
        <div className="flex flex-col gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2"><h1 className="text-xl font-bold">{inst.name}</h1><SubStatusBadge status={s.status} /></div>
            <p className="text-sm text-slate-500">/{inst.slug} · {titleCase(inst.type)} · {inst.city || '-'} · {inst.email} · {inst.phone}</p>
            <ContactButtons className="mt-2" phone={inst.phone} name={inst.name} message={`Hello ${inst.name}, this is ${COMPANY.name} regarding your TuitionHub account.`} templates={[{ label: 'Trial ending', text: `Hello ${inst.name}, your TuitionHub free period ends on ${fmtDate(inst.subscription.validUntil)}. Reply here to continue without interruption. - ${COMPANY.name}` }, { label: 'Renewal reminder', text: `Hello ${inst.name}, your TuitionHub plan is due for renewal on ${fmtDate(inst.subscription.validUntil)}. - ${COMPANY.name}` }]} />
            <p className="mt-1 text-xs text-slate-500">Plan <b>{s.planName}</b> · valid until <b>{fmtDate(s.validUntil)}</b>{s.isTrial ? ' (free)' : ''} · joined {fmtDate(inst.createdAt)}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href={`/i/${inst.slug}/login`} target="_blank" rel="noopener"><Button variant="secondary"><ExternalLink className="h-4 w-4" />Login page</Button></a>
            {isSupport && <Button variant="secondary" onClick={() => setExtend(true)}><CalendarPlus className="h-4 w-4" />Extend free trial</Button>}
            {isSupport && <Button variant="secondary" onClick={() => setFree(true)}><Gift className="h-4 w-4" />Give free months</Button>}
            {isBilling && <Button variant="secondary" onClick={() => setPay(true)}><Wallet className="h-4 w-4" />Record payment</Button>}
            {isAdmin && <Button variant="secondary" loading={reset.isPending} onClick={() => reset.mutate()}><KeyRound className="h-4 w-4" />Owner password link</Button>}
            {isAdmin && <Button variant="secondary" loading={exportM.isPending} onClick={() => exportM.mutate()}><Download className="h-4 w-4" />Export account</Button>}
            {isAdmin && (inst.status === 'SUSPENDED' ? <Button variant="success" onClick={() => setStatusDlg('ACTIVE')}><Power className="h-4 w-4" />Activate</Button> : <Button variant="danger" onClick={() => setStatusDlg('SUSPENDED')}><PowerOff className="h-4 w-4" />Deactivate</Button>)}
          </div>
        </div>
      </Card>
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'subscription', label: 'Plan & modules' }, { value: 'usage', label: 'Usage' }, { value: 'profile', label: 'Profile' }, { value: 'history', label: 'Subscription history' }]} />
      {tab === 'subscription' && (isAdmin ? <SubscriptionEditor inst={inst} onSaved={refresh} /> : <Card className="p-4 text-sm text-slate-600">Plan <b>{s.planName}</b> with {s.modules.join(', ').toLowerCase()} · valid until <b>{fmtDate(s.validUntil)}</b>. Only company admins can change plans and modules.</Card>)}
      {tab === 'usage' && inst.usage && (
        <>
        <Card className="mb-3 flex gap-3 border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          <Lock className="mt-0.5 h-5 w-5 shrink-0" />
          <p>This institution's students, staff, attendance, marks and payments are <b>encrypted with the institution's own key</b> and are not visible to the company. The owner console shows only totals.</p>
        </Card>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          <StatCard label="Students" value={`${inst.usage.students}${s.maxStudents ? ` / ${s.maxStudents}` : ''}`} />
          <StatCard label="Staff" value={`${inst.usage.staff}${s.maxStaff ? ` / ${s.maxStaff}` : ''}`} />
          <StatCard label="Logins (users)" value={inst.usage.users} />
          <StatCard label="Hostels / beds" value={`${inst.usage.hostels} / ${inst.usage.beds}`} />
          <StatCard label="Payments recorded" value={inst.usage.payments} />
          <StatCard label="Last activity" value={inst.usage.lastActivityAt ? fmtDateTime(inst.usage.lastActivityAt) : '-'} />
        </div>
        </>
      )}
      {tab === 'profile' && (isAdmin ? <ProfileEditor inst={inst} onSaved={refresh} /> : <Card className="p-4 text-sm text-slate-600">Only company admins can edit the institution profile.</Card>)}
      {tab === 'history' && <History id={id} />}

      <ConfirmDialog open={!!statusDlg} requireReason danger={statusDlg === 'SUSPENDED'} title={statusDlg === 'SUSPENDED' ? `Deactivate ${inst.name}` : `Activate ${inst.name}`}
        message={statusDlg === 'SUSPENDED' ? 'All users of this institution are signed out and cannot log in. No data is deleted. You can activate again any time.' : 'Users can log in again.'}
        confirmText={statusDlg === 'SUSPENDED' ? 'Deactivate' : 'Activate'} loading={setStatus.isPending} onClose={() => setStatusDlg(null)} onConfirm={(reason) => statusDlg && setStatus.mutate({ s: statusDlg, reason })} />
      {free && <FreeMonthsModal inst={inst} onClose={() => setFree(false)} onDone={refresh} />}
      {extend && <ExtendTrialModal inst={inst} onClose={() => setExtend(false)} onDone={refresh} />}
      {pay && <RecordPaymentModal inst={inst} onClose={() => setPay(false)} onDone={refresh} />}
      <Modal open={!!link} onClose={() => setLink(null)} title="Owner password link" size="sm" footer={<Button onClick={() => { navigator.clipboard?.writeText(link ?? ''); toast.success('Copied'); }}><Copy className="h-4 w-4" />Copy link</Button>}>
        <p className="text-sm text-slate-600">Send this to the institution owner (for example on WhatsApp). It works for 24 hours, and they must also enter the SMS code sent to their registered mobile, so the link alone cannot be misused.</p>
        <p className="mt-3 break-all rounded-lg bg-slate-50 p-3 font-mono text-xs">{link}</p>
      </Modal>
    </div>
  );
}

function SubscriptionEditor({ inst, onSaved }: { inst: Institution; onSaved: () => void }) {
  const toast = useToast();
  const { data: plans } = useQuery({ queryKey: ['plans'], queryFn: platformApi.plans });
  const s = inst.subscription;
  const [f, setF] = useState({ planId: s.planId ?? '', modules: s.modules as Module[], validUntil: s.validUntil, isTrial: s.isTrial, maxStudents: s.maxStudents ?? '', maxStaff: s.maxStaff ?? '', notes: s.notes ?? '' });
  useEffect(() => { setF({ planId: s.planId ?? '', modules: s.modules, validUntil: s.validUntil, isTrial: s.isTrial, maxStudents: s.maxStudents ?? '', maxStaff: s.maxStaff ?? '', notes: s.notes ?? '' }); }, [inst]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = useMutation({ mutationFn: () => platformApi.updateSubscription(inst.id, { ...f, planId: f.planId || null, maxStudents: f.maxStudents ? Number(f.maxStudents) : null, maxStaff: f.maxStaff ? Number(f.maxStaff) : null }), onSuccess: () => { onSaved(); toast.success('Plan updated. Changes apply on the institution\'s next page load.'); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  return (
    <div className="grid gap-5 lg:grid-cols-3">
      <Card className="p-4 lg:col-span-2" title="Modules this institution can use">
        <div className="p-1">
          <Select label="Start from a plan" wrapClass="mb-4 max-w-sm" value={f.planId} placeholder="Custom (no plan)" options={(plans ?? []).map((p) => ({ value: p.id, label: `${p.name}${p.monthlyPrice ? ` · ₹${p.monthlyPrice}/mo` : ' · Free'}` }))}
            onChange={(e) => { const p = plans?.find((x) => x.id === e.target.value); setF({ ...f, planId: e.target.value, modules: p ? p.modules : f.modules, maxStudents: p?.maxStudents ?? '', maxStaff: p?.maxStaff ?? '' }); }} />
          <ModulePicker value={f.modules} onChange={(m) => setF({ ...f, modules: m })} />
          <p className="mt-3 text-xs text-slate-500">You can sell any combination, e.g. only Student management, only Staff & payroll, or only Hostel. Turning a module off hides it for the institution but keeps all its data.</p>
        </div>
      </Card>
      <Card className="p-4" title="Validity & limits">
        <div className="space-y-3 p-1">
          <Input label="Valid until" type="date" value={f.validUntil} onChange={(e) => setF({ ...f, validUntil: e.target.value })} />
          <div className="flex flex-wrap gap-1.5">{[1, 2, 3, 6, 12].map((m) => <Button key={m} size="sm" variant="secondary" onClick={() => { const d = new Date(f.validUntil > toISODate() ? f.validUntil : toISODate()); d.setMonth(d.getMonth() + m); setF({ ...f, validUntil: toISODate(d) }); }}>+{m} mo</Button>)}</div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.isTrial} onChange={(e) => setF({ ...f, isTrial: e.target.checked })} />Free / trial period</label>
          <Input label="Max students (empty = unlimited)" type="number" min={1} value={f.maxStudents} onChange={(e) => setF({ ...f, maxStudents: e.target.value })} />
          <Input label="Max staff (empty = unlimited)" type="number" min={1} value={f.maxStaff} onChange={(e) => setF({ ...f, maxStaff: e.target.value })} />
          <Textarea label="Internal notes" maxLength={300} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} hint="Only you can see this" />
          <Button className="w-full" loading={save.isPending} disabled={!f.modules.length} onClick={() => save.mutate()}>Save plan & modules</Button>
          <div className="text-xs text-slate-500">Current: <ValidUntil date={s.validUntil} /></div>
        </div>
      </Card>
    </div>
  );
}

function FreeMonthsModal({ inst, onClose, onDone }: { inst: Institution; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [months, setMonths] = useState(3); const [note, setNote] = useState('Free offer');
  const m = useMutation({ mutationFn: () => platformApi.grantFree(inst.id, months, note), onSuccess: (i) => { onDone(); toast.success(`${months} month(s) free added. Valid until ${fmtDate(i.subscription.validUntil)}`); onClose(); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  return (
    <Modal open onClose={onClose} title={`Give free months to ${inst.name}`} size="sm" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={m.isPending} onClick={() => m.mutate()}><Gift className="h-4 w-4" />Give {months} month(s) free</Button></>}>
      <div className="mb-3 flex flex-wrap gap-2">{[1, 2, 3, 6, 12].map((n) => <Button key={n} size="sm" variant={months === n ? 'primary' : 'secondary'} onClick={() => setMonths(n)}>{n} month{n > 1 ? 's' : ''}</Button>)}</div>
      <Input label="Or custom months" type="number" min={1} max={36} value={months} onChange={(e) => setMonths(Math.max(1, Math.min(36, Number(e.target.value))))} />
      <Input label="Note" wrapClass="mt-3" maxLength={120} value={note} onChange={(e) => setNote(e.target.value)} hint="Saved in subscription history, e.g. 'Diwali offer' or 'Referral reward'" />
      <p className="mt-3 text-xs text-slate-500">Extends from {fmtDate(inst.subscription.validUntil > toISODate() ? inst.subscription.validUntil : toISODate())}.</p>
    </Modal>
  );
}

/** Add free days for one institution only (e.g. needs more time to try, special request). */
function ExtendTrialModal({ inst, onClose, onDone }: { inst: Institution; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [days, setDays] = useState(15); const [note, setNote] = useState('');
  const from = inst.subscription.validUntil > toISODate() ? inst.subscription.validUntil : toISODate();
  const until = (() => { const d = new Date(from); d.setDate(d.getDate() + days); return toISODate(d); })();
  const m = useMutation({ mutationFn: () => ownerApi.extendTrial(inst.id, days, note || undefined), onSuccess: (i) => { onDone(); toast.success(`Free until ${fmtDate(i.subscription.validUntil)}`); onClose(); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  return (
    <Modal open onClose={onClose} title={`Extend free trial: ${inst.name}`} size="sm" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={m.isPending} onClick={() => m.mutate()}><CalendarPlus className="h-4 w-4" />Add {days} free day{days > 1 ? 's' : ''}</Button></>}>
      <div className="mb-3 flex flex-wrap gap-2">{[7, 15, 30, 45, 60].map((n) => <Button key={n} size="sm" variant={days === n ? 'primary' : 'secondary'} onClick={() => setDays(n)}>{n} days</Button>)}</div>
      <Input label="Or custom days" type="number" min={1} max={365} value={days} onChange={(e) => setDays(Math.max(1, Math.min(365, Number(e.target.value) || 1)))} />
      <Input label="Reason (optional)" wrapClass="mt-3" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Asked for more time to set up" />
      <p className="mt-3 rounded-lg bg-slate-50 p-3 text-sm">Free until <b>{fmtDate(until)}</b> (from {fmtDate(from)}). Only this institution gets it. Saved in subscription history.</p>
    </Modal>
  );
}

function RecordPaymentModal({ inst, onClose, onDone }: { inst: Institution; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ amount: '', months: 12, paidOn: toISODate(), mode: 'BANK_TRANSFER', reference: '', note: '' });
  const m = useMutation({ mutationFn: () => platformApi.recordPayment(inst.id, { ...f, amount: Number(f.amount) }), onSuccess: (i) => { onDone(); toast.success(`Payment recorded. Valid until ${fmtDate(i.subscription.validUntil)}`); onClose(); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  return (
    <Modal open onClose={onClose} title={`Subscription payment from ${inst.name}`} size="sm" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button disabled={!(Number(f.amount) >= 0) || f.amount === ''} loading={m.isPending} onClick={() => m.mutate()}>Save & extend</Button></>}>
      <div className="space-y-3">
        <Input label="Amount received (₹)" type="number" min={0} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
        <Select label="Extend by" value={String(f.months)} onChange={(e) => setF({ ...f, months: Number(e.target.value) })} options={[1, 3, 6, 12, 24].map((n) => ({ value: String(n), label: `${n} month${n > 1 ? 's' : ''}` }))} />
        <Input label="Received on" type="date" max={toISODate()} value={f.paidOn} onChange={(e) => setF({ ...f, paidOn: e.target.value })} />
        <Select label="Mode" value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value })} options={['BANK_TRANSFER', 'UPI', 'CASH', 'CHEQUE'].map((x) => ({ value: x, label: titleCase(x) }))} />
        <Input label="UTR / reference (optional)" maxLength={60} value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} />
        <Input label="Note (optional)" maxLength={120} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
      </div>
    </Modal>
  );
}

function ProfileEditor({ inst, onSaved }: { inst: Institution; onSaved: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ name: inst.name, type: inst.type, email: inst.email, phone: inst.phone, address: inst.address ?? '', city: inst.city ?? '', state: inst.state ?? '', pincode: inst.pincode ?? '' });
  const m = useMutation({ mutationFn: () => platformApi.updateProfile(inst.id, f), onSuccess: () => { onSaved(); toast.success('Saved'); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  return (
    <Card className="p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label="Name" value={f.name} maxLength={100} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <Select label="Type" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as Institution['type'] })} options={['TUITION', 'COACHING', 'SCHOOL', 'COLLEGE'].map((t) => ({ value: t, label: titleCase(t) }))} />
        <Input label="Email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
        <Input label="Phone" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
        <Textarea label="Address" wrapClass="sm:col-span-2" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} />
        <Input label="City" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} />
        <Input label="State" value={f.state} onChange={(e) => setF({ ...f, state: e.target.value })} />
        <Input label="PIN code" value={f.pincode} maxLength={6} onChange={(e) => setF({ ...f, pincode: e.target.value })} />
      </div>
      <div className="mt-4 flex justify-end"><Button loading={m.isPending} onClick={() => m.mutate()}>Save</Button></div>
    </Card>
  );
}

function History({ id }: { id: string }) {
  const { data, isLoading } = useQuery({ queryKey: ['subHistory', id], queryFn: () => platformApi.history(id) });
  if (isLoading) return <Spinner />;
  const tone = (t: string) => (t === 'PAYMENT_RECEIVED' ? 'green' : t === 'FREE_PERIOD' ? 'purple' : t === 'SUSPENDED' ? 'red' : t === 'ACTIVATED' ? 'green' : 'blue') as 'green';
  return (
    <Card>
      <ol className="divide-y divide-slate-100">
        {data?.map((e) => (
          <li key={e.id} className="flex flex-wrap items-start gap-3 px-4 py-3 text-sm">
            <span className="w-36 shrink-0 text-xs text-slate-500">{fmtDateTime(e.at)}</span>
            <Badge tone={tone(e.type)}>{titleCase(e.type)}</Badge>
            <span className="min-w-[200px] flex-1">{e.description}{e.amount !== undefined ? <b> · {money(e.amount)}</b> : null}{e.validUntil ? <span className="text-slate-500"> · valid until {fmtDate(e.validUntil)}</span> : null}</span>
            <span className="text-xs text-slate-500">by {e.by}</span>
          </li>
        ))}
      </ol>
    </Card>
  );
}
