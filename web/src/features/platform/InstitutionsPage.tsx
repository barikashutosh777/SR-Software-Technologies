import { useState } from 'react';
import { useAuth } from '@/auth/AuthProvider';
import { P } from '@/lib/permissions';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Copy, Search } from 'lucide-react';
import { platformApi, type CreateInstitutionInput } from '@/api/platform';
import { Button, Card, DataTable, Input, Modal, PageHeader, Select, useToast } from '@/components/ui';
import { MODULES, MODULE_INFO } from '@/lib/modules';
import { apiErrorMessage, apiFieldErrors } from '@/lib/http';
import { fmtDate } from '@/lib/format';
import { SubStatusBadge, ValidUntil } from './shared';
import { ModuleBadges } from './ModulePicker';

export function InstitutionsPage() {
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const [q, setQ] = useState(''); const [status, setStatus] = useState(''); const [module, setModule] = useState('');
  const { data, isLoading } = useQuery({ queryKey: ['platformInst', q, status, module], queryFn: () => platformApi.institutions({ q: q || undefined, status: status || undefined, module: module || undefined }) });
  const { can } = useAuth();
  const adding = sp.get('new') === '1' && can(P.PLATFORM_ADMIN);
  return (
    <div>
      <PageHeader title="Institutions" subtitle="Activate, deactivate, change plans and modules, give free months." actions={can(P.PLATFORM_ADMIN) ? <Button onClick={() => setSp({ new: '1' })}><Building2 className="h-4 w-4" />Add institution</Button> : undefined} />
      <Card>
        <div className="flex flex-wrap gap-3 border-b border-slate-100 p-3">
          <div className="relative min-w-[220px] flex-1"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" /><input aria-label="Search" className="input pl-9" placeholder="Name, code, email, city" value={q} maxLength={60} onChange={(e) => setQ(e.target.value)} /></div>
          <Select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} placeholder="All statuses" options={[{ value: 'ACTIVE', label: 'Active (paid)' }, { value: 'TRIAL', label: 'Free / trial' }, { value: 'EXPIRED', label: 'Expired' }, { value: 'SUSPENDED', label: 'Deactivated' }]} />
          <Select aria-label="Module" value={module} onChange={(e) => setModule(e.target.value)} placeholder="Any module" options={MODULES.map((m) => ({ value: m, label: MODULE_INFO[m].label }))} />
        </div>
        <DataTable rows={data} loading={isLoading} rowKey={(i) => i.id} onRowClick={(i) => nav(`/app/platform/institutions/${i.id}`)} columns={[
          { header: 'Institution', cell: (i) => <div><p className="font-medium">{i.name}</p><p className="text-xs text-slate-500">/{i.slug} · {i.city || '-'} · since {fmtDate(i.createdAt)}</p></div> },
          { header: 'Plan & modules', cell: (i) => <div><p className="mb-1 text-xs font-medium">{i.subscription.planName}</p><ModuleBadges modules={i.subscription.modules} /></div> },
          { header: 'Usage', cell: (i) => <span className="text-xs">{i.usage?.students ?? 0} students · {i.usage?.staff ?? 0} staff{i.usage?.beds ? ` · ${i.usage.beds} beds` : ''}</span> },
          { header: 'Valid until', cell: (i) => <ValidUntil date={i.subscription.validUntil} /> },
          { header: 'Status', cell: (i) => <SubStatusBadge status={i.subscription.status} /> },
          { header: '', align: 'right', cell: (i) => <Link to={`/app/platform/institutions/${i.id}`} onClick={(e) => e.stopPropagation()}><Button size="sm" variant="secondary">Manage</Button></Link> },
        ]} />
      </Card>
      {adding && <CreateInstitutionModal onClose={() => setSp({})} />}
    </div>
  );
}

function CreateInstitutionModal({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient(); const toast = useToast();
  const { data: plans } = useQuery({ queryKey: ['plans'], queryFn: platformApi.plans });
  const def = plans?.find((p) => p.isDefault);
  const [f, setF] = useState<CreateInstitutionInput>({ name: '', type: 'TUITION', city: '', ownerName: '', ownerEmail: '', ownerPhone: '', planId: '', trialDays: 90 });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [link, setLink] = useState<string | null>(null);
  const planId = f.planId || def?.id || '';
  const m = useMutation({ mutationFn: () => platformApi.create({ ...f, planId }), onSuccess: (r) => { qc.invalidateQueries({ queryKey: ['platformInst'] }); qc.invalidateQueries({ queryKey: ['platformDash'] }); setLink(r.inviteLink); toast.success(`${r.institution.name} created`); }, onError: (e) => { setErrors(apiFieldErrors(e)); toast.error(apiErrorMessage(e)); } });
  if (link) return (
    <Modal open onClose={onClose} title="Institution created" size="md" footer={<Button onClick={onClose}>Done</Button>}>
      <p className="text-sm text-slate-600">Send this activation link to the owner (WhatsApp or email). They verify their mobile with an SMS code, set a password and complete setup. The link works for 7 days.</p>
      <div className="mt-3 flex items-center gap-2 rounded-lg bg-slate-50 p-3"><p className="flex-1 break-all font-mono text-xs">{link}</p><Button size="sm" variant="secondary" onClick={() => { navigator.clipboard?.writeText(link); toast.success('Copied'); }}><Copy className="h-3.5 w-3.5" /></Button></div>
    </Modal>
  );
  return (
    <Modal open onClose={onClose} title="Add institution" size="lg" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={m.isPending} onClick={() => m.mutate()}>Create & send invite</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label="Institution name" required value={f.name} maxLength={100} onChange={(e) => setF({ ...f, name: e.target.value })} error={errors.name} />
        <Select label="Type" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })} options={[{ value: 'TUITION', label: 'Tuition centre' }, { value: 'COACHING', label: 'Coaching institute' }, { value: 'SCHOOL', label: 'School' }, { value: 'COLLEGE', label: 'College' }]} />
        <Input label="City" value={f.city} maxLength={60} onChange={(e) => setF({ ...f, city: e.target.value })} />
        <Input label="Owner name" required value={f.ownerName} maxLength={80} onChange={(e) => setF({ ...f, ownerName: e.target.value })} error={errors.ownerName} />
        <Input label="Owner email" type="email" required value={f.ownerEmail} maxLength={120} onChange={(e) => setF({ ...f, ownerEmail: e.target.value })} error={errors.ownerEmail} />
        <Input label="Owner mobile" required inputMode="numeric" maxLength={10} value={f.ownerPhone} onChange={(e) => setF({ ...f, ownerPhone: e.target.value.replace(/\D/g, '') })} error={errors.ownerPhone ?? errors.phone} hint="The activation SMS code goes here" />
        <Select label="Plan" value={planId} onChange={(e) => { const p = plans?.find((x) => x.id === e.target.value); setF({ ...f, planId: e.target.value, trialDays: p?.trialDays ?? f.trialDays }); }} options={(plans ?? []).filter((p) => p.isActive).map((p) => ({ value: p.id, label: `${p.name} (${p.modules.map((m) => MODULE_INFO[m].label.split(' ')[0]).join(', ')})` }))} />
        <Input label="Free days to start" type="number" min={0} max={365} value={f.trialDays} onChange={(e) => setF({ ...f, trialDays: Number(e.target.value) })} hint="e.g. 90 = 3 months free, 60 = 2 months" />
      </div>
    </Modal>
  );
}
