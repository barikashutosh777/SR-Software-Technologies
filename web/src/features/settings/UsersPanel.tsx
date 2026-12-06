import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link2, UserPlus } from 'lucide-react';
import { InviteLinkModal } from '@/components/security/InviteLinkModal';
import { usersApi } from '@/api/users';
import { useAuth } from '@/auth/AuthProvider';
import { Badge, Button, ConfirmDialog, DataTable, Input, Modal, statusTone, useToast } from '@/components/ui';
import { apiErrorMessage } from '@/lib/http';
import { fmtDateTime } from '@/lib/format';
import type { Role, User } from '@/types';

const ROLES: { value: Role; label: string; desc: string }[] = [
  { value: 'INSTITUTION_ADMIN', label: 'Admin', desc: 'Full access' },
  { value: 'ACCOUNTANT', label: 'Accountant', desc: 'Fees, payments, reports' },
  { value: 'TEACHER', label: 'Teacher', desc: 'Students of assigned classes' },
  { value: 'WARDEN', label: 'Warden', desc: 'Hostel management' },
  { value: 'STAFF', label: 'Employee', desc: 'Own attendance, leave and payslips only' },
];

export function UsersPanel() {
  const qc = useQueryClient();
  const toast = useToast();
  const { user: me } = useAuth();
  const { data, isLoading } = useQuery({ queryKey: ['users'], queryFn: usersApi.list });
  const [edit, setEdit] = useState<Partial<User> | null>(null);
  const [del, setDel] = useState<User | null>(null);
  const [link, setLink] = useState<{ name: string; phone?: string; url: string } | null>(null);
  const save = useMutation({
    mutationFn: async (u: Partial<User>) => (u.id ? usersApi.update(u.id, { roles: u.roles!, status: u.status! }) : usersApi.invite({ name: u.name!, email: u.email!, phone: u.phone ?? '', roles: u.roles! })),
    onSuccess: (r, u) => {
      qc.invalidateQueries({ queryKey: ['users'] }); setEdit(null);
      const url = (r as { inviteLink?: string }).inviteLink;
      if (!u.id && url) setLink({ name: u.name!, phone: u.phone, url });
      else toast.success('User updated');
    },
    onError: (e) => toast.error(apiErrorMessage(e)),
  });
  const newLink = useMutation({ mutationFn: (u: User) => usersApi.link(u.id).then((r) => ({ u, r })), onSuccess: ({ u, r }) => setLink({ name: u.name, phone: u.phone, url: r.link }), onError: (e) => toast.error(apiErrorMessage(e)) });
  const remove = useMutation({ mutationFn: (id: string) => usersApi.remove(id), onSuccess: () => { qc.invalidateQueries({ queryKey: ['users'] }); setDel(null); toast.success('User removed'); }, onError: (e) => toast.error(apiErrorMessage(e)) });

  return (
    <div>
      <div className="mb-3 flex justify-end"><Button onClick={() => setEdit({ roles: ['TEACHER'], status: 'INVITED' })}><UserPlus className="h-4 w-4" />Invite user</Button></div>
      <div className="card">
        <DataTable rows={data} loading={isLoading} rowKey={(u) => u.id} columns={[
          { header: 'Name', cell: (u) => <div><p className="font-medium">{u.name}</p><p className="text-xs text-slate-500">{u.email}</p></div> },
          { header: 'Roles', cell: (u) => <div className="flex flex-wrap gap-1">{u.roles.map((r) => <Badge key={r} tone="blue">{ROLES.find((x) => x.value === r)?.label ?? r}</Badge>)}</div> },
          { header: 'Status', cell: (u) => <Badge tone={statusTone(u.status)}>{u.status}</Badge> },
          { header: 'Last login', cell: (u) => fmtDateTime(u.lastLoginAt) },
          { header: '', align: 'right', cell: (u) => u.id === me?.id ? <span className="text-xs text-slate-400">You</span> : <div className="flex justify-end gap-1"><Button size="sm" variant="ghost" title={u.status === 'INVITED' ? 'New activation link' : 'Password reset link'} loading={newLink.isPending && newLink.variables?.id === u.id} onClick={() => newLink.mutate(u)}><Link2 className="h-3.5 w-3.5" /><span className="hidden sm:inline">{u.status === 'INVITED' ? 'Invite link' : 'Reset link'}</span></Button><Button size="sm" variant="secondary" onClick={() => setEdit(u)}>Edit</Button><Button size="sm" variant="ghost" className="text-red-600" onClick={() => setDel(u)}>Remove</Button></div> },
        ]} />
      </div>
      {edit && (
        <Modal open onClose={() => setEdit(null)} title={edit.id ? 'Edit user' : 'Invite user'} size="sm"
          footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Cancel</Button><Button loading={save.isPending} disabled={!edit.roles?.length || (!edit.id && (!edit.name?.trim() || !/^\S+@\S+\.\S+$/.test(edit.email ?? '') || !/^[6-9]\d{9}$/.test(edit.phone ?? '')))} onClick={() => save.mutate(edit)}>{edit.id ? 'Save' : 'Send invite'}</Button></>}>
          <div className="space-y-3">
            {!edit.id && <><Input label="Name" value={edit.name ?? ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} maxLength={80} /><Input label="Email" type="email" value={edit.email ?? ''} onChange={(e) => setEdit({ ...edit, email: e.target.value })} maxLength={120} /><Input label="Mobile" inputMode="numeric" maxLength={10} value={edit.phone ?? ''} onChange={(e) => setEdit({ ...edit, phone: e.target.value.replace(/\D/g, '') })} hint="They get an SMS code here to activate their login" /></>}
            <div>
              <p className="label">Roles</p>
              {ROLES.map((r) => (
                <label key={r.value} className="flex items-center gap-2 py-1 text-sm">
                  <input type="checkbox" checked={edit.roles?.includes(r.value) ?? false} onChange={(e) => setEdit({ ...edit, roles: e.target.checked ? [...(edit.roles ?? []), r.value] : (edit.roles ?? []).filter((x) => x !== r.value) })} />
                  <span className="font-medium">{r.label}</span><span className="text-xs text-slate-500">{r.desc}</span>
                </label>
              ))}
            </div>
            {edit.id && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.status === 'DISABLED'} onChange={(e) => setEdit({ ...edit, status: e.target.checked ? 'DISABLED' : (edit.lastLoginAt ? 'ACTIVE' : 'INVITED') })} />Disable login</label>}
          </div>
        </Modal>
      )}
      {link && <InviteLinkModal name={link.name} phone={link.phone} link={link.url} onClose={() => setLink(null)} />}
      <ConfirmDialog open={!!del} title="Remove user" message={`Remove ${del?.name}? They will lose access immediately.`} confirmText="Remove" loading={remove.isPending} onClose={() => setDel(null)} onConfirm={() => del && remove.mutate(del.id)} />
    </div>
  );
}
