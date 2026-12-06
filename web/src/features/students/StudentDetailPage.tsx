import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Pencil, PlusCircle, Send, Trash2, Wallet, Link2, Camera, BadgePercent, Ban } from 'lucide-react';
import { studentsApi } from '@/api/students';
import { paymentsApi } from '@/api/payments';
import { hostelApi } from '@/api/hostel';
import { feesApi } from '@/api/fees';
import { studentAttendanceApi } from '@/api/attendance';
import { useAuth } from '@/auth/AuthProvider';
import { Badge, Button, Card, ConfirmDialog, DataTable, ErrorState, Input, Modal, Spinner, StatCard, Tabs, statusTone, useToast } from '@/components/ui';
import { Avatar } from '@/components/Logo';
import { P } from '@/lib/permissions';
import { fmtDate, fmtDateTime, money, titleCase } from '@/lib/format';
import { apiErrorMessage } from '@/lib/http';
import { IMAGE_TYPES, validateFile } from '@/lib/security';
import { cn } from '@/lib/utils';
import type { FeeCharge } from '@/types';
import { StudentFormModal } from './StudentFormModal';
import { AddChargeModal } from '@/features/fees/AddChargeModal';
import { StudentPerformanceTab } from '@/features/performance/StudentPerformanceTab';
import { ContactButtons, type MessageTemplate } from '@/components/ContactButtons';
import { WardenCard } from '@/components/hostel/WardenContacts';
import { displayPhone } from '@/lib/contact';

type Tab = 'ledger' | 'dues' | 'payments' | 'profile' | 'hostel' | 'attendance' | 'performance';

export function StudentDetailPage() {
  const { id = '' } = useParams();
  const { can, hasModule } = useAuth();
  const fees = hasModule('FEES');
  const nav = useNavigate(); const qc = useQueryClient(); const toast = useToast();
  const [tab, setTab] = useState<Tab>(hasModule('FEES') ? 'ledger' : 'profile');
  const [edit, setEdit] = useState(false);
  const [addFee, setAddFee] = useState(false);
  const [del, setDel] = useState(false);
  const [cancel, setCancel] = useState<FeeCharge | null>(null);
  const [discount, setDiscount] = useState<FeeCharge | null>(null);
  const [link, setLink] = useState<string | null>(null);

  const { data: s, isLoading, error } = useQuery({ queryKey: ['student', id], queryFn: () => studentsApi.get(id) });
  const { data: ledger } = useQuery({ queryKey: ['ledger', id], queryFn: () => studentsApi.ledger(id), enabled: fees });
  const { data: att } = useQuery({ queryKey: ['studentAttOne', id], queryFn: () => studentAttendanceApi.student(id), enabled: tab === 'attendance' });
  const { data: pays } = useQuery({ queryKey: ['payments', { studentId: id }], queryFn: () => paymentsApi.list({ studentId: id, size: 100 }), enabled: tab === 'payments' && !!s });
  const hostelOn = hasModule('HOSTEL');
  const { data: allocs } = useQuery({ queryKey: ['studentAllocs', id], queryFn: () => hostelApi.studentAllocations(id), enabled: tab === 'hostel' && hostelOn });
  const { data: wardens } = useQuery({ queryKey: ['wardens'], queryFn: hostelApi.wardens, enabled: tab === 'hostel' && hostelOn });
  const { user } = useAuth();

  const refresh = () => { qc.invalidateQueries({ queryKey: ['ledger', id] }); qc.invalidateQueries({ queryKey: ['student', id] }); qc.invalidateQueries({ queryKey: ['students'] }); };
  const remove = useMutation({ mutationFn: () => studentsApi.remove(id), onSuccess: () => { toast.success('Student deleted'); qc.invalidateQueries({ queryKey: ['students'] }); nav('/app/students'); }, onError: (e) => { toast.error(apiErrorMessage(e)); setDel(false); } });
  const send = useMutation({ mutationFn: (ch: 'EMAIL' | 'LINK') => studentsApi.sendStatement(id, ch), onSuccess: (r, ch) => { toast.success(r.message); if (ch === 'LINK' && r.link) setLink(r.link); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  const cancelM = useMutation({ mutationFn: (reason: string) => feesApi.cancelCharge(cancel!.id, reason), onSuccess: () => { toast.success('Charge cancelled'); setCancel(null); refresh(); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  const photo = useMutation({ mutationFn: (f: File) => studentsApi.uploadPhoto(id, f), onSuccess: () => { refresh(); toast.success('Photo updated'); }, onError: (e) => toast.error(apiErrorMessage(e)) });

  if (isLoading) return <Spinner />;
  if (error || !s) return <ErrorState message={apiErrorMessage(error, 'Student not found')} />;
  const name = `${s.firstName} ${s.lastName}`;
  const guardian = s.guardians.find((g) => g.isPrimary) ?? s.guardians[0];
  const from = `${user?.name ?? ''}${user?.institution ? `, ${user.institution.name}` : ''}`;
  const templates = (gName?: string): MessageTemplate[] => [
    ...(fees && ledger && ledger.balance > 0 ? [{ label: 'Fee reminder', text: `Hello${gName ? ` ${gName.split(' ')[0]}` : ''}, a gentle reminder that ${money(ledger.balance)} is due for ${name} (${s.admissionNo}). Please pay at the earliest. Thank you. - ${from}` }] : []),
    { label: 'Absent today', text: `Hello${gName ? ` ${gName.split(' ')[0]}` : ''}, ${name} is absent today (${fmtDate(new Date().toISOString().slice(0, 10))}). Please let us know the reason. - ${from}` },
    { label: 'Parent meeting', text: `Hello${gName ? ` ${gName.split(' ')[0]}` : ''}, we would like to meet you to discuss ${name}'s progress. Please tell us a convenient time. - ${from}` },
  ];
  const curAlloc = allocs?.find((a) => a.status === 'ACTIVE');

  return (
    <div>
      <Link to="/app/students" className="no-print mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-brand"><ArrowLeft className="h-4 w-4" />Students</Link>
      <Card className="mb-5 p-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-center">
          <div className="relative">
            <Avatar name={name} url={s.photoUrl} size="lg" />
            {can(P.STUDENT_EDIT) && <label className="absolute -bottom-1 -right-1 cursor-pointer rounded-full bg-white p-1 shadow ring-1 ring-slate-200" title="Change photo"><Camera className="h-3.5 w-3.5 text-slate-600" /><input type="file" accept={IMAGE_TYPES.join(',')} className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (!f) return; const er = validateFile(f, { types: IMAGE_TYPES, maxMb: 2 }); if (er) toast.error(er); else photo.mutate(f); }} /></label>}
          </div>
          <div className="flex-1">
            <div className="flex flex-wrap items-center gap-2"><h1 className="text-xl font-bold text-slate-900">{name}</h1><Badge tone={statusTone(s.status)}>{titleCase(s.status)}</Badge></div>
            <p className="text-sm text-slate-500">{s.admissionNo} · {s.className}{s.sectionName ? ` - ${s.sectionName}` : ''}{s.rollNo ? ` · Roll ${s.rollNo}` : ''} · Joined {fmtDate(s.joinDate)}</p>
            {s.hostelBed && <p className="mt-1 text-xs text-slate-500">Hostel: {s.hostelBed}</p>}
            <div className="no-print mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
              {guardian && <span className="flex items-center gap-2"><span className="whitespace-nowrap text-slate-500">{guardian.relation} ({guardian.name.split(' ')[0]})</span><ContactButtons phone={guardian.phone} name={guardian.name} templates={templates(guardian.name)} message={`Hello ${guardian.name.split(' ')[0]}, this is ${from}, regarding ${name}.`} /></span>}
              {s.phone && <span className="flex items-center gap-2"><span className="text-slate-500">Student</span><ContactButtons phone={s.phone} name={name} /></span>}
            </div>
          </div>
          <div className="no-print flex flex-wrap gap-2">
            {fees && can(P.PAYMENT_RECORD) && <Link to={`/app/payments/collect?studentId=${s.id}`}><Button><Wallet className="h-4 w-4" />Record payment</Button></Link>}
            {fees && can(P.FEE_CHARGE_CREATE) && <Button variant="secondary" onClick={() => setAddFee(true)}><PlusCircle className="h-4 w-4" />Add fee</Button>}
            {fees && <><Button variant="secondary" loading={send.isPending} onClick={() => send.mutate('EMAIL')}><Send className="h-4 w-4" />Email statement</Button>
            <Button variant="secondary" onClick={() => send.mutate('LINK')}><Link2 className="h-4 w-4" />Share link</Button></>}
            {can(P.STUDENT_EDIT) && <Button variant="secondary" onClick={() => setEdit(true)}><Pencil className="h-4 w-4" />Edit</Button>}
            {can(P.STUDENT_DELETE) && <Button variant="ghost" className="text-red-600" onClick={() => setDel(true)} aria-label="Delete student"><Trash2 className="h-4 w-4" /></Button>}
          </div>
        </div>
      </Card>

      {fees && ledger && (
        <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Total charged" value={money(ledger.totalCharged)} />
          <StatCard label="Discounts" value={money(ledger.totalDiscount)} tone="yellow" />
          <StatCard label="Paid" value={money(ledger.totalPaid)} tone="green" />
          <StatCard label={ledger.balance >= 0 ? 'Balance due' : 'Advance credit'} value={money(Math.abs(ledger.balance))} tone={ledger.balance > 0 ? 'red' : 'green'} />
        </div>
      )}

      <Tabs value={tab} onChange={setTab} tabs={[
        ...(fees ? [{ value: 'ledger' as Tab, label: 'Fee ledger' }, { value: 'dues' as Tab, label: 'Open dues', count: ledger?.openCharges.length }, { value: 'payments' as Tab, label: 'Payments' }] : []),
        { value: 'profile', label: 'Profile' }, { value: 'performance', label: 'Performance' }, { value: 'attendance', label: 'Attendance' }, ...(hostelOn ? [{ value: 'hostel' as Tab, label: 'Hostel' }] : []),
      ]} />
      {tab === 'performance' && <StudentPerformanceTab studentId={s.id} studentName={name} guardianPhone={guardian?.phone ?? s.phone} />}

      {tab === 'attendance' && (
        <Card title="Attendance">
          {!att ? <Spinner /> : <div className="p-4">
            <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4"><StatCard label="Attendance" value={att.marked ? `${att.percent}%` : '-'} tone={att.percent >= 75 ? 'green' : 'red'} /><StatCard label="Present" value={att.present} tone="green" /><StatCard label="Absent" value={att.absent} tone="red" /><StatCard label="Days marked" value={att.marked} /></div>
            <div className="flex flex-wrap gap-1.5">{att.recent.map((r) => <span key={r.date} title={r.status} className={cn('rounded-md px-2 py-1 text-xs font-medium', r.status === 'PRESENT' ? 'bg-green-100 text-green-700' : r.status === 'ABSENT' ? 'bg-red-100 text-red-700' : r.status === 'LATE' ? 'bg-yellow-100 text-yellow-800' : 'bg-blue-100 text-blue-700')}>{fmtDate(r.date).slice(0, 6)} · {r.status[0]}</span>)}</div>
          </div>}
        </Card>
      )}

      {tab === 'ledger' && (
        <Card>
          <DataTable rows={ledger?.entries} loading={!ledger} rowKey={(e) => e.id} rowClass={(e) => cn((e.type === 'CANCELLED' || e.type === 'VOID') && 'text-slate-400 line-through')} columns={[
            { header: 'Date', cell: (e) => fmtDate(e.date) },
            { header: 'Type', cell: (e) => <Badge tone={e.type === 'PAYMENT' ? 'green' : e.type === 'DISCOUNT' ? 'yellow' : e.type === 'CHARGE' ? 'blue' : 'slate'}>{titleCase(e.type)}</Badge> },
            { header: 'Description', cell: (e) => e.description },
            { header: 'Debit', align: 'right', cell: (e) => (e.debit ? money(e.debit) : '') },
            { header: 'Credit', align: 'right', cell: (e) => (e.credit ? money(e.credit) : '') },
            { header: 'Balance', align: 'right', cell: (e) => <span className="font-medium">{money(e.balance)}</span> },
          ]} />
        </Card>
      )}

      {tab === 'dues' && (
        <Card>
          <DataTable rows={ledger?.openCharges} loading={!ledger} rowKey={(c) => c.id} columns={[
            { header: 'Due date', cell: (c) => <span className={c.dueDate < new Date().toISOString().slice(0, 10) ? 'font-medium text-red-600' : ''}>{fmtDate(c.dueDate)}</span> },
            { header: 'Fee', cell: (c) => <div><p>{c.description}</p><p className="text-xs text-slate-500">{c.feeHeadName} · {titleCase(c.source)}{c.createdBy ? ` · by ${c.createdBy}` : ''}</p></div> },
            { header: 'Amount', align: 'right', cell: (c) => money(c.amount) },
            { header: 'Discount', align: 'right', cell: (c) => (c.discountAmount ? money(c.discountAmount) : '-') },
            { header: 'Paid', align: 'right', cell: (c) => money(c.paidAmount) },
            { header: 'Due', align: 'right', cell: (c) => <span className="font-semibold text-red-600">{money(c.amount - c.discountAmount - c.paidAmount)}</span> },
            { header: '', align: 'right', cell: (c) => can(P.FEE_CHARGE_CANCEL) && <div className="flex justify-end gap-1">
              <Button size="sm" variant="ghost" title="Discount" onClick={() => setDiscount(c)}><BadgePercent className="h-3.5 w-3.5" /></Button>
              {c.paidAmount === 0 && <Button size="sm" variant="ghost" className="text-red-600" title="Cancel charge" onClick={() => setCancel(c)}><Ban className="h-3.5 w-3.5" /></Button>}
            </div> },
          ]} empty={<p className="p-8 text-center text-sm text-green-700">No dues. All fees are paid.</p>} />
        </Card>
      )}

      {tab === 'payments' && (
        <Card>
          <DataTable rows={pays?.content.filter((p) => p.studentId === s.id)} loading={!pays} rowKey={(p) => p.id} onRowClick={(p) => nav(`/app/payments/${p.id}/receipt`)} columns={[
            { header: 'Receipt', cell: (p) => <span className="font-medium">{p.receiptNo}</span> },
            { header: 'Date', cell: (p) => fmtDate(p.paidOn) },
            { header: 'Mode', cell: (p) => `${titleCase(p.mode)}${p.referenceNo ? ` (${p.referenceNo})` : ''}` },
            { header: 'Paid by', cell: (p) => p.payerName ?? '-' },
            { header: 'Collected by', cell: (p) => p.collectedBy },
            { header: 'Status', cell: (p) => <Badge tone={statusTone(p.status)}>{p.status}</Badge> },
            { header: 'Amount', align: 'right', cell: (p) => <span className={cn('font-semibold', p.status === 'VOID' && 'line-through text-slate-400')}>{money(p.amount)}</span> },
          ]} />
        </Card>
      )}

      {tab === 'profile' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Personal details" className="p-0">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 p-4 text-sm">
              {[['Gender', titleCase(s.gender)], ['Date of birth', fmtDate(s.dob)], ['Mobile', s.phone || '-'], ['Email', s.email || '-'], ['School / College', s.schoolName || '-'], ['Address', s.address || '-']].map(([k, v]) => (
                <div key={k}><dt className="text-xs text-slate-500">{k}</dt><dd className="break-words text-slate-800">{v}</dd></div>
              ))}
            </dl>
          </Card>
          <Card title="Guardians">
            <ul className="divide-y divide-slate-100">
              {s.guardians.map((g) => <li key={g.id ?? g.phone} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"><div><p className="font-medium">{g.name} <span className="text-xs font-normal text-slate-500">({g.relation})</span>{g.isPrimary && <span className="ml-2"><Badge tone="blue">Fee contact</Badge></span>}</p><p className="text-xs text-slate-500">{displayPhone(g.phone)}{g.email ? ` · ${g.email}` : ''}</p></div><ContactButtons phone={g.phone} name={g.name} templates={templates(g.name)} message={`Hello ${g.name.split(' ')[0]}, this is ${from}, regarding ${name}.`} /></li>)}
              {!s.guardians.length && <li className="p-4 text-sm text-slate-400">No guardians added</li>}
            </ul>
          </Card>
        </div>
      )}

      {tab === 'hostel' && curAlloc && (wardens ?? []).some((w) => w.hostelId === curAlloc.hostelId) && (
        <Card title={`Wardens of ${curAlloc.hostelName}`} className="mb-4"><div className="flex flex-wrap gap-3 p-4">{wardens!.filter((w) => w.hostelId === curAlloc.hostelId).map((w) => <WardenCard key={w.id} w={w} hostelName={`${curAlloc.hostelName} · Room ${curAlloc.roomNo}-${curAlloc.bedLabel}`} />)}</div></Card>
      )}
      {tab === 'hostel' && (
        <Card actions={can(P.HOSTEL_ALLOCATE) && <Link to="/app/hostel" className="text-xs font-medium text-brand hover:underline">Open hostel dashboard</Link>} title="Hostel history">
          <DataTable rows={allocs} loading={!allocs} rowKey={(a) => a.id} empty={<p className="p-8 text-center text-sm text-slate-500">No hostel allocations</p>} columns={[
            { header: 'Hostel / Room', cell: (a) => `${a.hostelName} · ${a.roomNo}-${a.bedLabel}` },
            { header: 'From', cell: (a) => fmtDate(a.startDate) },
            { header: 'To', cell: (a) => fmtDate(a.actualEndDate ?? a.plannedEndDate) },
            { header: 'Rent / month', align: 'right', cell: (a) => money(a.monthlyRent) },
            { header: 'Status', cell: (a) => <Badge tone={statusTone(a.status)}>{titleCase(a.status)}</Badge> },
          ]} />
        </Card>
      )}

      {edit && <StudentFormModal student={s} onClose={() => setEdit(false)} />}
      {addFee && <AddChargeModal studentIds={[s.id]} studentLabel={`${name} (${s.admissionNo})`} onClose={() => setAddFee(false)} />}
      {discount && <DiscountModal charge={discount} onClose={() => setDiscount(null)} onDone={refresh} />}
      <ConfirmDialog open={del} title="Delete student" message="This permanently deletes the student. Students with payments cannot be deleted; mark them as Left instead." confirmText="Delete" loading={remove.isPending} onClose={() => setDel(false)} onConfirm={() => remove.mutate()} />
      <ConfirmDialog open={!!cancel} requireReason title="Cancel charge" message={`Cancel "${cancel?.description}" (${money(cancel?.amount)})? It stays in history as cancelled.`} confirmText="Cancel charge" loading={cancelM.isPending} onClose={() => setCancel(null)} onConfirm={(r) => cancelM.mutate(r)} />
      <Modal open={!!link} onClose={() => setLink(null)} title="Share fee statement" size="sm" footer={<Button onClick={() => { navigator.clipboard?.writeText(link ?? ''); toast.success('Link copied'); }}>Copy link</Button>}>
        <p className="text-sm text-slate-600">Send this secure link to the parent by WhatsApp or SMS. It expires in 7 days.</p>
        <p className="mt-3 break-all rounded-lg bg-slate-50 p-3 font-mono text-xs">{link}</p>
        <p className="mt-2 text-xs text-slate-400">Generated {fmtDateTime(new Date().toISOString())}</p>
      </Modal>
    </div>
  );
}

function DiscountModal({ charge, onClose, onDone }: { charge: FeeCharge; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [amount, setAmount] = useState(String(charge.discountAmount || ''));
  const [reason, setReason] = useState('');
  const max = charge.amount - charge.paidAmount;
  const n = Number(amount);
  const m = useMutation({ mutationFn: () => feesApi.addDiscount(charge.id, n, reason.trim()), onSuccess: () => { toast.success('Discount applied'); onDone(); onClose(); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  return (
    <Modal open onClose={onClose} title="Discount / concession" size="sm" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button disabled={!(n >= 0 && n <= max) || reason.trim().length < 3} loading={m.isPending} onClick={() => m.mutate()}>Apply</Button></>}>
      <p className="mb-3 text-sm text-slate-600">{charge.description}: {money(charge.amount)}</p>
      <div className="space-y-3">
        <div className="flex gap-2">{[10, 25, 50, 100].map((p) => <Button key={p} size="sm" variant="secondary" onClick={() => setAmount(String(Math.min(max, Math.round((charge.amount * p) / 100))))}>{p}%</Button>)}</div>
        <Input label="Discount amount (₹)" type="number" min={0} max={max} value={amount} onChange={(e) => setAmount(e.target.value)} error={n > max ? `Max ${money(max)}` : undefined} />
        <Input label="Reason" required maxLength={150} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Sibling concession, merit scholarship..." />
      </div>
    </Modal>
  );
}
