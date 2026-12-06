import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Star, Trash2 } from 'lucide-react';
import { platformApi } from '@/api/platform';
import { Badge, Button, Card, ConfirmDialog, Input, Modal, PageHeader, Spinner, Textarea, useToast } from '@/components/ui';
import { apiErrorMessage } from '@/lib/http';
import { MODULE_INFO } from '@/lib/modules';
import { money } from '@/lib/format';
import type { Plan } from '@/types';
import { ModulePicker } from './ModulePicker';

export function PlansPage() {
  const qc = useQueryClient(); const toast = useToast();
  const { data, isLoading } = useQuery({ queryKey: ['plans'], queryFn: platformApi.plans });
  const [edit, setEdit] = useState<Partial<Plan> | null>(null);
  const [del, setDel] = useState<Plan | null>(null);
  const save = useMutation({ mutationFn: (p: Partial<Plan>) => platformApi.savePlan(p), onSuccess: () => { qc.invalidateQueries({ queryKey: ['plans'] }); setEdit(null); toast.success('Plan saved'); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  const remove = useMutation({ mutationFn: (id: string) => platformApi.deletePlan(id), onSuccess: () => { qc.invalidateQueries({ queryKey: ['plans'] }); setDel(null); }, onError: (e) => { toast.error(apiErrorMessage(e)); setDel(null); } });
  if (isLoading) return <Spinner />;
  return (
    <div>
      <PageHeader title="Plans & modules" subtitle="Build any package from the modules. The default plan is given to new self-registered institutions with its free days."
        actions={<Button onClick={() => setEdit({ modules: ['STUDENTS', 'FEES'], monthlyPrice: 0, yearlyPrice: 0, trialDays: 60, isActive: true, isDefault: false })}><Plus className="h-4 w-4" />New plan</Button>} />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {data?.map((p) => (
          <Card key={p.id} className={p.isActive ? '' : 'opacity-60'} title={<span className="flex items-center gap-2">{p.name}{p.isDefault && <Badge tone="yellow"><Star className="mr-0.5 h-3 w-3" />Default</Badge>}{!p.isActive && <Badge>Inactive</Badge>}</span>}
            actions={<><Button size="sm" variant="ghost" onClick={() => setEdit(p)} aria-label="Edit"><Pencil className="h-3.5 w-3.5" /></Button><Button size="sm" variant="ghost" className="text-red-600" onClick={() => setDel(p)} aria-label="Delete"><Trash2 className="h-3.5 w-3.5" /></Button></>}>
            <div className="space-y-3 p-4 text-sm">
              <p className="text-slate-600">{p.description}</p>
              <p><span className="text-2xl font-bold">{p.monthlyPrice ? money(p.monthlyPrice) : 'Free'}</span>{p.monthlyPrice ? <span className="text-slate-500"> / month · {money(p.yearlyPrice)} / year</span> : null}</p>
              <ul className="space-y-1">{p.modules.map((m) => <li key={m} className="flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full bg-brand" />{MODULE_INFO[m].label}</li>)}</ul>
              <p className="text-xs text-slate-500">{p.trialDays} free days · {p.maxStudents ? `up to ${p.maxStudents} students` : 'unlimited students'} · {p.maxStaff ? `up to ${p.maxStaff} staff` : 'unlimited staff'}</p>
              <p className="text-xs text-slate-500">Used by {p.institutionCount ?? 0} institution(s)</p>
            </div>
          </Card>
        ))}
      </div>
      {edit && (
        <Modal open onClose={() => setEdit(null)} title={edit.id ? `Edit ${edit.name}` : 'New plan'} size="xl" footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Cancel</Button><Button disabled={!edit.name?.trim() || !edit.modules?.length} loading={save.isPending} onClick={() => save.mutate(edit)}>Save plan</Button></>}>
          <div className="grid gap-3 sm:grid-cols-3">
            <Input label="Plan name" required wrapClass="sm:col-span-2" maxLength={60} value={edit.name ?? ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="e.g. Hostel Only" />
            <Input label="Free days" type="number" min={0} max={365} value={edit.trialDays ?? 0} onChange={(e) => setEdit({ ...edit, trialDays: Number(e.target.value) })} hint="90 = 3 months" />
            <Textarea label="Description" wrapClass="sm:col-span-3" maxLength={200} value={edit.description ?? ''} onChange={(e) => setEdit({ ...edit, description: e.target.value })} />
            <Input label="Monthly price (₹)" type="number" min={0} value={edit.monthlyPrice ?? 0} onChange={(e) => setEdit({ ...edit, monthlyPrice: Number(e.target.value) })} />
            <Input label="Yearly price (₹)" type="number" min={0} value={edit.yearlyPrice ?? 0} onChange={(e) => setEdit({ ...edit, yearlyPrice: Number(e.target.value) })} />
            <div />
            <Input label="Max students (empty = unlimited)" type="number" min={1} value={edit.maxStudents ?? ''} onChange={(e) => setEdit({ ...edit, maxStudents: e.target.value ? Number(e.target.value) : null })} />
            <Input label="Max staff (empty = unlimited)" type="number" min={1} value={edit.maxStaff ?? ''} onChange={(e) => setEdit({ ...edit, maxStaff: e.target.value ? Number(e.target.value) : null })} />
            <div className="flex flex-col justify-end gap-1 pb-1 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" checked={edit.isActive ?? true} onChange={(e) => setEdit({ ...edit, isActive: e.target.checked })} />Active (can be assigned)</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={edit.isDefault ?? false} onChange={(e) => setEdit({ ...edit, isDefault: e.target.checked })} />Default for new sign-ups</label>
            </div>
          </div>
          <p className="label mt-4">Modules in this plan</p>
          <ModulePicker value={edit.modules ?? []} onChange={(m) => setEdit({ ...edit, modules: m })} />
        </Modal>
      )}
      <ConfirmDialog open={!!del} title="Delete plan" message={`Delete "${del?.name}"? Plans used by institutions cannot be deleted; deactivate them instead.`} loading={remove.isPending} onClose={() => setDel(null)} onConfirm={() => del && remove.mutate(del.id)} />
    </div>
  );
}
