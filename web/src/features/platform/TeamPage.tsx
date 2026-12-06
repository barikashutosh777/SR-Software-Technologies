import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link2, ShieldCheck, UserPlus } from 'lucide-react';
import { teamApi } from '@/api/platform';
import { useAuth } from '@/auth/AuthProvider';
import { Badge, Button, Card, ConfirmDialog, DataTable, Input, Modal, PageHeader, statusTone, useToast } from '@/components/ui';
import { InviteLinkModal } from '@/components/security/InviteLinkModal';
import { apiErrorMessage, apiFieldErrors } from '@/lib/http';
import { fmtDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { CompanyRole, TeamMember } from '@/types';

const TEAM_ROLES: { value: CompanyRole; label: string; desc: string }[] = [
  { value: 'SUPER_ADMIN', label: 'Super admin', desc: 'Everything, including adding and removing team members' },
  { value: 'COMPANY_ADMIN', label: 'Admin', desc: 'Institutions, plans, website, settings and payments. Cannot manage the team' },
  { value: 'COMPANY_SUPPORT', label: 'Support', desc: 'See institutions, extend free trials and give free months' },
  { value: 'COMPANY_ACCOUNTS', label: 'Accounts', desc: 'See institutions, verify and record subscription payments' },
];
const roleLabel = (r: string) => TEAM_ROLES.find((x) => x.value === r)?.label ?? r;

type Edit = { id?: string; name: string; email: string; phone: string; role: CompanyRole; status: TeamMember['status'] };

/** SR Software Technologies' own team: who can sign in to the owner console and what they can do. */
export function TeamPage() {
  const qc = useQueryClient(); const toast = useToast();
  const { user: me } = useAuth();
  const { data, isLoading } = useQuery({ queryKey: ['team'], queryFn: teamApi.list });
  const [edit, setEdit] = useState<Edit | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [del, setDel] = useState<TeamMember | null>(null);
  const [link, setLink] = useState<{ name: string; phone?: string; url: string; title: string } | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ['team'] });

  const save = useMutation({
    mutationFn: async (e: Edit) => {
      if (e.id) { await teamApi.update(e.id, { name: e.name, phone: e.phone, role: e.role, status: e.status }); return null; }
      return teamApi.add({ name: e.name, email: e.email, phone: e.phone, role: e.role });
    },
    onSuccess: (r, e) => { refresh(); setEdit(null); setErrors({}); if (r) setLink({ name: e.name, phone: e.phone, url: r.inviteLink, title: 'Team member added' }); else toast.success('Saved. Their sessions were signed out so the change applies now.'); },
    onError: (err) => { setErrors(apiFieldErrors(err)); toast.error(apiErrorMessage(err)); },
  });
  const remove = useMutation({ mutationFn: (id: string) => teamApi.remove(id), onSuccess: () => { refresh(); setDel(null); toast.success('Removed. They can no longer sign in.'); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  const newLink = useMutation({ mutationFn: (m: TeamMember) => teamApi.link(m.id).then((r) => ({ m, r })), onSuccess: ({ m, r }) => setLink({ name: m.name, phone: m.phone, url: r.link, title: m.status === 'INVITED' ? 'New activation link' : 'Password reset link' }), onError: (e) => toast.error(apiErrorMessage(e)) });

  const valid = edit && edit.name.trim().length >= 2 && (edit.id || /^\S+@\S+\.\S+$/.test(edit.email)) && /^(\+?\d{10,15})$/.test(edit.phone.replace(/\s/g, ''));

  return (
    <div>
      <PageHeader title="Company team" subtitle="People of SR Software Technologies who can sign in to the owner console."
        actions={<Button onClick={() => { setErrors({}); setEdit({ name: '', email: '', phone: '', role: 'COMPANY_SUPPORT', status: 'INVITED' }); }}><UserPlus className="h-4 w-4" />Add team member</Button>} />
      <Card className="mb-4 flex gap-3 p-4 text-sm text-slate-600">
        <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-600" />
        <p>Every team member signs in with password <b>and</b> an SMS code on their own mobile. New members get a one-time link: they confirm their mobile and choose a password. Changing someone's role or disabling them signs them out at once.</p>
      </Card>
      <div className="card">
        <DataTable rows={data} loading={isLoading} rowKey={(m) => m.id} columns={[
          { header: 'Name', cell: (m) => <div><p className="font-medium">{m.name}</p><p className="text-xs text-slate-500">{m.email}{m.phone ? ` · ${m.phone}` : ''}</p></div> },
          { header: 'Role', cell: (m) => <div className="flex flex-wrap gap-1">{m.roles.map((r) => <Badge key={r} tone={r === 'SUPER_ADMIN' ? 'purple' : 'blue'}>{roleLabel(r)}</Badge>)}</div> },
          { header: 'Status', cell: (m) => <Badge tone={statusTone(m.status)}>{m.status === 'INVITED' ? 'Not activated' : m.status}</Badge> },
          { header: 'Last sign-in', cell: (m) => fmtDateTime(m.lastLoginAt) },
          { header: '', align: 'right', cell: (m) => m.id === me?.id ? <span className="text-xs text-slate-400">You</span> : (
            <div className="flex justify-end gap-1">
              <Button size="sm" variant="ghost" loading={newLink.isPending && newLink.variables?.id === m.id} onClick={() => newLink.mutate(m)} title={m.status === 'INVITED' ? 'New activation link' : 'Password reset link'}><Link2 className="h-3.5 w-3.5" /><span className="hidden sm:inline">{m.status === 'INVITED' ? 'Invite link' : 'Reset link'}</span></Button>
              <Button size="sm" variant="secondary" onClick={() => { setErrors({}); setEdit({ id: m.id, name: m.name, email: m.email, phone: m.phone ?? '', role: m.roles[0] ?? 'COMPANY_SUPPORT', status: m.status }); }}>Edit</Button>
              <Button size="sm" variant="ghost" className="text-red-600" onClick={() => setDel(m)}>Remove</Button>
            </div>
          ) },
        ]} />
      </div>

      {edit && (
        <Modal open onClose={() => setEdit(null)} title={edit.id ? `Edit ${edit.name}` : 'Add team member'} size="md"
          footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Cancel</Button><Button loading={save.isPending} disabled={!valid} onClick={() => save.mutate(edit)}>{edit.id ? 'Save' : 'Add & create link'}</Button></>}>
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="Name" required value={edit.name} maxLength={80} onChange={(e) => setEdit({ ...edit, name: e.target.value })} error={errors.name} />
              <Input label="Mobile" required inputMode="tel" maxLength={15} value={edit.phone} onChange={(e) => setEdit({ ...edit, phone: e.target.value.replace(/[^\d+]/g, '') })} error={errors.phone} hint="SMS codes for sign-in go here" />
            </div>
            <Input label="Email" type="email" required value={edit.email} maxLength={120} disabled={!!edit.id} onChange={(e) => setEdit({ ...edit, email: e.target.value })} error={errors.email} />
            <div>
              <p className="label">Role</p>
              <div className="space-y-2">
                {TEAM_ROLES.map((r) => (
                  <label key={r.value} className={cn('flex cursor-pointer gap-3 rounded-xl border p-3', edit.role === r.value ? 'border-brand bg-brand-light' : 'border-slate-200 hover:border-slate-300')}>
                    <input type="radio" name="role" className="mt-1" checked={edit.role === r.value} onChange={() => setEdit({ ...edit, role: r.value })} />
                    <span><span className="block text-sm font-semibold">{r.label}</span><span className="block text-xs text-slate-500">{r.desc}</span></span>
                  </label>
                ))}
              </div>
            </div>
            {edit.id && edit.status !== 'INVITED' && (
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.status === 'DISABLED'} onChange={(e) => setEdit({ ...edit, status: e.target.checked ? 'DISABLED' : 'ACTIVE' })} />Disable sign-in</label>
            )}
          </div>
        </Modal>
      )}
      {link && <InviteLinkModal title={link.title} name={link.name} phone={link.phone} link={link.url} onClose={() => setLink(null)} />}
      <ConfirmDialog open={!!del} danger title={`Remove ${del?.name}`} message="They are signed out at once and can no longer sign in. Their past actions stay in the audit log." confirmText="Remove" loading={remove.isPending} onClose={() => setDel(null)} onConfirm={() => del && remove.mutate(del.id)} />
    </div>
  );
}
