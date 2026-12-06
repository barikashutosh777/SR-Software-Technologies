import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { feesApi } from '@/api/fees';
import { Button, Input, Modal, Select, Textarea, useToast } from '@/components/ui';
import { apiErrorMessage } from '@/lib/http';
import { money, toISODate } from '@/lib/format';

/** Ad-hoc fee on any day with a description, e.g. "Science trip 12 Dec". */
export function AddChargeModal({ studentIds, studentLabel, onClose }: { studentIds: string[]; studentLabel: string; onClose: () => void }) {
  const qc = useQueryClient(); const toast = useToast();
  const { data: heads } = useQuery({ queryKey: ['feeHeads'], queryFn: feesApi.heads });
  const [f, setF] = useState({ feeHeadId: '', amount: '', description: '', dueDate: toISODate() });
  const amount = Number(f.amount);
  const valid = f.feeHeadId && amount > 0 && amount <= 1_000_000 && f.description.trim().length >= 3 && f.dueDate;
  const save = useMutation({
    mutationFn: () => feesApi.addCharge({ studentIds, feeHeadId: f.feeHeadId, amount: Math.round(amount * 100) / 100, description: f.description.trim(), dueDate: f.dueDate }),
    onSuccess: () => { studentIds.forEach((id) => qc.invalidateQueries({ queryKey: ['ledger', id] })); qc.invalidateQueries({ queryKey: ['students'] }); qc.invalidateQueries({ queryKey: ['dashboard'] }); toast.success('Fee added'); onClose(); },
    onError: (e) => toast.error(apiErrorMessage(e)),
  });
  return (
    <Modal open onClose={onClose} title="Add fee / charge" size="sm"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button disabled={!valid} loading={save.isPending} onClick={() => save.mutate()}>Add {amount > 0 ? money(amount) : 'fee'}</Button></>}>
      <p className="mb-3 text-sm text-slate-600">For: <b>{studentLabel}</b></p>
      <div className="space-y-3">
        <Select label="Fee head" required placeholder="Select" options={(heads ?? []).filter((h) => h.active && !h.system).map((h) => ({ value: h.id, label: h.name }))} value={f.feeHeadId}
          onChange={(e) => { const h = heads?.find((x) => x.id === e.target.value); setF({ ...f, feeHeadId: e.target.value, description: f.description || (h ? `${h.name} - ` : '') }); }} />
        <Input label="Amount (₹)" required type="number" min={1} step="0.01" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
        <Textarea label="Description" required maxLength={200} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} hint="Shown on the statement and receipt, e.g. 'Science trip, 12 Dec'" />
        <Input label="Due date" type="date" required value={f.dueDate} onChange={(e) => setF({ ...f, dueDate: e.target.value })} />
      </div>
    </Modal>
  );
}
