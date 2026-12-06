import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarPlus, Eye } from 'lucide-react';
import { feesApi, type GenerateInput } from '@/api/fees';
import { academicApi } from '@/api/academic';
import { Badge, Button, Card, DataTable, Input, PageHeader, Select, StatCard, useToast } from '@/components/ui';
import { apiErrorMessage } from '@/lib/http';
import { money, toISODate } from '@/lib/format';
import type { ChargePreview } from '@/types';

export function GenerateChargesPage() {
  const qc = useQueryClient(); const toast = useToast();
  const { data: classes } = useQuery({ queryKey: ['classes'], queryFn: academicApi.classes });
  const { data: heads } = useQuery({ queryKey: ['feeHeads'], queryFn: feesApi.heads });
  const { data: years } = useQuery({ queryKey: ['years'], queryFn: academicApi.years });
  const now = new Date();
  const [classId, setClassId] = useState('ALL');
  const [headIds, setHeadIds] = useState<string[]>([]);
  const [month, setMonth] = useState(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`);
  const [dueDate, setDueDate] = useState(toISODate(new Date(now.getFullYear(), now.getMonth(), 10)));
  const [preview, setPreview] = useState<ChargePreview | null>(null);
  const recurring = (heads ?? []).filter((h) => h.active && ['MONTHLY', 'QUARTERLY', 'HALF_YEARLY', 'YEARLY'].includes(h.frequency));
  const yearlyOnly = headIds.length > 0 && headIds.every((id) => heads?.find((h) => h.id === id)?.frequency === 'YEARLY');
  const periodLabel = yearlyOnly ? years?.find((y) => y.isCurrent)?.name ?? month : month;
  const input: GenerateInput = { classId, feeHeadIds: headIds, periodLabel, dueDate };

  const pv = useMutation({ mutationFn: () => feesApi.preview(input), onSuccess: setPreview, onError: (e) => toast.error(apiErrorMessage(e)) });
  const gen = useMutation({ mutationFn: () => feesApi.generate(input), onSuccess: (r) => { toast.success(`${r.created} charges created`); setPreview(null); ['students', 'ledger', 'dashboard'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })); }, onError: (e) => toast.error(apiErrorMessage(e)) });

  return (
    <div>
      <PageHeader title="Generate charges" subtitle="Create this month's (or term's) fees for a class in one go. Running it twice never double-bills a student." />
      <Card className="p-4">
        <div className="grid gap-4 md:grid-cols-4">
          <Select label="Class" value={classId} onChange={(e) => { setClassId(e.target.value); setPreview(null); }} options={[{ value: 'ALL', label: 'All classes' }, ...(classes ?? []).map((c) => ({ value: c.id, label: c.name }))]} />
          <Input label={yearlyOnly ? 'Academic year' : 'Billing month'} type={yearlyOnly ? 'text' : 'month'} value={yearlyOnly ? periodLabel : month} disabled={yearlyOnly} onChange={(e) => { setMonth(e.target.value); setPreview(null); }} />
          <Input label="Due date" type="date" value={dueDate} onChange={(e) => { setDueDate(e.target.value); setPreview(null); }} />
        </div>
        <p className="label mt-4">Fee heads</p>
        <div className="flex flex-wrap gap-2">
          {recurring.map((h) => (
            <label key={h.id} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-sm ${headIds.includes(h.id) ? 'border-brand bg-brand-light text-brand' : 'border-slate-300'}`}>
              <input type="checkbox" className="sr-only" checked={headIds.includes(h.id)} onChange={(e) => { setHeadIds(e.target.checked ? [...headIds, h.id] : headIds.filter((x) => x !== h.id)); setPreview(null); }} />
              {h.name} <span className="text-xs opacity-70">{h.frequency.toLowerCase().replace('_', ' ')}</span>
            </label>
          ))}
        </div>
        <div className="mt-4 flex justify-end"><Button variant="secondary" disabled={!headIds.length || !dueDate} loading={pv.isPending} onClick={() => pv.mutate()}><Eye className="h-4 w-4" />Preview</Button></div>
      </Card>

      {preview && (
        <div className="mt-5 space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <StatCard label="New charges" value={preview.newCount} tone="green" />
            <StatCard label="Already billed (skipped)" value={preview.skippedCount} tone="yellow" />
            <StatCard label="Total to bill" value={money(preview.totalAmount)} />
          </div>
          <Card title="Preview" actions={<Button disabled={!preview.newCount} loading={gen.isPending} onClick={() => gen.mutate()}><CalendarPlus className="h-4 w-4" />Create {preview.newCount} charges</Button>}>
            <div className="max-h-[420px] overflow-auto">
              <DataTable rows={preview.rows} rowKey={(r) => r.studentId + r.feeHeadName} columns={[
                { header: 'Student', cell: (r) => <div><p>{r.studentName}</p><p className="text-xs text-slate-500">{r.admissionNo}</p></div> },
                { header: 'Fee', cell: (r) => r.feeHeadName },
                { header: 'Amount', align: 'right', cell: (r) => money(r.amount) },
                { header: 'Status', cell: (r) => (r.alreadyExists ? <Badge tone="yellow">Already billed</Badge> : <Badge tone="green">New</Badge>) },
              ]} empty={<p className="p-6 text-center text-sm text-slate-500">No students match. Check that the class has a fee structure with these heads.</p>} />
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
