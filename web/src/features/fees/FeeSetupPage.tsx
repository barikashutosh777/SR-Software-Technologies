import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { feesApi } from '@/api/fees';
import { academicApi } from '@/api/academic';
import { Badge, Button, Card, ConfirmDialog, DataTable, Input, Modal, PageHeader, Select, Tabs, useToast } from '@/components/ui';
import { apiErrorMessage } from '@/lib/http';
import { money, titleCase } from '@/lib/format';
import type { FeeFrequency, FeeHead, FeeStructure, FeeStructureItem } from '@/types';

const FREQS: FeeFrequency[] = ['MONTHLY', 'QUARTERLY', 'HALF_YEARLY', 'YEARLY', 'ONE_TIME', 'AD_HOC'];
const freqOpts = FREQS.map((f) => ({ value: f, label: titleCase(f) }));

export function FeeSetupPage() {
  const [tab, setTab] = useState<'heads' | 'structures'>('structures');
  return (
    <div>
      <PageHeader title="Fee setup" subtitle="Fee heads are the types of fees. Fee structures set the amount for each class." />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'structures', label: 'Class fee structures' }, { value: 'heads', label: 'Fee heads' }]} />
      {tab === 'heads' ? <HeadsTab /> : <StructuresTab />}
    </div>
  );
}

function HeadsTab() {
  const qc = useQueryClient(); const toast = useToast();
  const { data, isLoading } = useQuery({ queryKey: ['feeHeads'], queryFn: feesApi.heads });
  const [edit, setEdit] = useState<Partial<FeeHead> | null>(null);
  const [del, setDel] = useState<FeeHead | null>(null);
  const save = useMutation({ mutationFn: (h: Partial<FeeHead>) => feesApi.saveHead(h), onSuccess: () => { qc.invalidateQueries({ queryKey: ['feeHeads'] }); setEdit(null); toast.success('Fee head saved'); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  const remove = useMutation({ mutationFn: (id: string) => feesApi.deleteHead(id), onSuccess: () => { qc.invalidateQueries({ queryKey: ['feeHeads'] }); setDel(null); toast.success('Deleted'); }, onError: (e) => { toast.error(apiErrorMessage(e)); setDel(null); } });
  return (
    <Card actions={<Button size="sm" onClick={() => setEdit({ frequency: 'MONTHLY', active: true })}><Plus className="h-3.5 w-3.5" />Add fee head</Button>} title="Fee heads">
      <DataTable rows={data} loading={isLoading} rowKey={(h) => h.id} columns={[
        { header: 'Name', cell: (h) => <span className="font-medium">{h.name}{h.system && <Badge tone="purple"> system</Badge>}</span> },
        { header: 'Frequency', cell: (h) => titleCase(h.frequency) },
        { header: 'Status', cell: (h) => <Badge tone={h.active ? 'green' : 'slate'}>{h.active ? 'Active' : 'Inactive'}</Badge> },
        { header: '', align: 'right', cell: (h) => <div className="flex justify-end gap-1"><Button size="sm" variant="ghost" onClick={() => setEdit(h)} aria-label="Edit"><Pencil className="h-3.5 w-3.5" /></Button>{!h.system && <Button size="sm" variant="ghost" className="text-red-600" onClick={() => setDel(h)} aria-label="Delete"><Trash2 className="h-3.5 w-3.5" /></Button>}</div> },
      ]} />
      {edit && (
        <Modal open onClose={() => setEdit(null)} title={edit.id ? 'Edit fee head' : 'New fee head'} size="sm" footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Cancel</Button><Button disabled={!edit.name?.trim()} loading={save.isPending} onClick={() => save.mutate({ ...edit, name: edit.name!.trim() })}>Save</Button></>}>
          <div className="space-y-3">
            <Input label="Name" required maxLength={60} value={edit.name ?? ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="Transport Fee" />
            <Select label="Default frequency" options={freqOpts} value={edit.frequency} disabled={edit.system} onChange={(e) => setEdit({ ...edit, frequency: e.target.value as FeeFrequency })} />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.active ?? true} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} />Active</label>
          </div>
        </Modal>
      )}
      <ConfirmDialog open={!!del} title="Delete fee head" message={`Delete "${del?.name}"? Heads already used in charges cannot be deleted; deactivate them instead.`} onClose={() => setDel(null)} loading={remove.isPending} onConfirm={() => del && remove.mutate(del.id)} />
    </Card>
  );
}

function StructuresTab() {
  const qc = useQueryClient(); const toast = useToast();
  const { data, isLoading } = useQuery({ queryKey: ['feeStructures'], queryFn: feesApi.structures });
  const { data: classes } = useQuery({ queryKey: ['classes'], queryFn: academicApi.classes });
  const { data: heads } = useQuery({ queryKey: ['feeHeads'], queryFn: feesApi.heads });
  const [edit, setEdit] = useState<Partial<FeeStructure> | null>(null);
  const [del, setDel] = useState<FeeStructure | null>(null);
  const save = useMutation({ mutationFn: (s: Partial<FeeStructure>) => feesApi.saveStructure(s), onSuccess: () => { qc.invalidateQueries({ queryKey: ['feeStructures'] }); setEdit(null); toast.success('Fee structure saved'); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  const remove = useMutation({ mutationFn: (id: string) => feesApi.deleteStructure(id), onSuccess: () => { qc.invalidateQueries({ queryKey: ['feeStructures'] }); setDel(null); } });
  const usable = (heads ?? []).filter((h) => h.active && !h.system);
  const items = edit?.items ?? [];
  const setItem = (i: number, patch: Partial<FeeStructureItem>) => setEdit({ ...edit, items: items.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  const yearly = (s: Partial<FeeStructure>) => (s.items ?? []).reduce((t, i) => t + i.amount * ({ MONTHLY: 12, QUARTERLY: 4, HALF_YEARLY: 2, YEARLY: 1, ONE_TIME: 1, AD_HOC: 0 }[i.frequency] ?? 0), 0);
  const valid = edit?.classId && edit?.name?.trim() && items.length && items.every((i) => i.feeHeadId && i.amount > 0 && i.dueDay >= 1 && i.dueDay <= 28);

  return (
    <div>
      <div className="mb-3 flex justify-end"><Button onClick={() => setEdit({ items: [] })}><Plus className="h-4 w-4" />New fee structure</Button></div>
      {isLoading ? null : !data?.length ? <Card className="p-8 text-center text-sm text-slate-500">No fee structures yet. Create one for each class.</Card> : (
        <div className="grid gap-4 md:grid-cols-2">
          {data.map((s) => (
            <Card key={s.id} title={<span>{s.className} <span className="font-normal text-slate-500">· {s.name}</span></span>} actions={<><Button size="sm" variant="ghost" onClick={() => setEdit(s)}><Pencil className="h-3.5 w-3.5" /></Button><Button size="sm" variant="ghost" className="text-red-600" onClick={() => setDel(s)}><Trash2 className="h-3.5 w-3.5" /></Button></>}>
              <ul className="divide-y divide-slate-100 text-sm">
                {s.items.map((i) => <li key={i.feeHeadId} className="flex justify-between px-4 py-2"><span>{i.feeHeadName} <span className="text-xs text-slate-500">({titleCase(i.frequency)}, due day {i.dueDay})</span></span><span className="font-medium">{money(i.amount)}</span></li>)}
                <li className="flex justify-between bg-slate-50 px-4 py-2 text-xs font-semibold"><span>Estimated yearly total</span><span>{money(yearly(s))}</span></li>
              </ul>
            </Card>
          ))}
        </div>
      )}
      {edit && (
        <Modal open onClose={() => setEdit(null)} title={edit.id ? 'Edit fee structure' : 'New fee structure'} size="lg" footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Cancel</Button><Button disabled={!valid} loading={save.isPending} onClick={() => save.mutate(edit)}>Save</Button></>}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Select label="Class" required placeholder="Select" options={(classes ?? []).map((c) => ({ value: c.id, label: c.name }))} value={edit.classId ?? ''} onChange={(e) => setEdit({ ...edit, classId: e.target.value, name: edit.name || `${classes?.find((c) => c.id === e.target.value)?.name} fees` })} />
            <Input label="Name" required maxLength={80} value={edit.name ?? ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
          </div>
          <p className="label mt-4">Fees in this structure</p>
          <div className="space-y-2">
            {items.map((it, i) => (
              <div key={i} className="grid grid-cols-12 items-end gap-2">
                <Select wrapClass="col-span-4" aria-label="Fee head" placeholder="Fee head" options={usable.map((h) => ({ value: h.id, label: h.name }))} value={it.feeHeadId} onChange={(e) => setItem(i, { feeHeadId: e.target.value, frequency: usable.find((h) => h.id === e.target.value)?.frequency ?? it.frequency })} />
                <Input wrapClass="col-span-3" aria-label="Amount" type="number" min={1} placeholder="Amount" value={it.amount || ''} onChange={(e) => setItem(i, { amount: Number(e.target.value) })} />
                <Select wrapClass="col-span-3" aria-label="Frequency" options={freqOpts.filter((f) => f.value !== 'AD_HOC')} value={it.frequency} onChange={(e) => setItem(i, { frequency: e.target.value as FeeFrequency })} />
                <Input wrapClass="col-span-1" aria-label="Due day" type="number" min={1} max={28} title="Due day of month" value={it.dueDay} onChange={(e) => setItem(i, { dueDay: Number(e.target.value) })} />
                <button className="col-span-1 pb-2 text-slate-400 hover:text-red-600" onClick={() => setEdit({ ...edit, items: items.filter((_, j) => j !== i) })} aria-label="Remove fee"><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}
          </div>
          <Button size="sm" variant="ghost" className="mt-2" onClick={() => setEdit({ ...edit, items: [...items, { feeHeadId: '', amount: 0, frequency: 'MONTHLY', dueDay: 10 }] })}><Plus className="h-3.5 w-3.5" />Add fee</Button>
          <p className="mt-3 text-right text-sm">Estimated yearly total: <b>{money(yearly(edit))}</b></p>
        </Modal>
      )}
      <ConfirmDialog open={!!del} title="Delete fee structure" message="Existing charges are not affected. New students in this class will not get fees automatically." onClose={() => setDel(null)} loading={remove.isPending} onConfirm={() => del && remove.mutate(del.id)} />
    </div>
  );
}
