import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Plus, Search } from 'lucide-react';
import { hostelApi } from '@/api/hostel';
import { useAuth } from '@/auth/AuthProvider';
import { Badge, Button, Card, ConfirmDialog, DataTable, PageHeader, Select, Tabs, statusTone, useToast } from '@/components/ui';
import { P } from '@/lib/permissions';
import { daysBetween, durationLabel, fmtDate, money, titleCase, toISODate } from '@/lib/format';
import { apiErrorMessage } from '@/lib/http';
import { exportCsv, cn } from '@/lib/utils';
import type { HostelAllocation } from '@/types';
import { AllocateModal, ExtendModal, TransferModal, VacateModal, invalidateHostel } from './hostelModals';

type View = 'ACTIVE' | 'ENDING' | 'OVERSTAY' | 'ALL';

export function AllocationsPage() {
  const { can, user } = useAuth(); const qc = useQueryClient(); const toast = useToast();
  const days = user?.institution?.settings.hostelEndingSoonDays ?? 15;
  const [view, setView] = useState<View>('ACTIVE');
  const [hostelId, setHostelId] = useState('');
  const [q, setQ] = useState('');
  const [act, setAct] = useState<{ t: 'transfer' | 'extend' | 'vacate' | 'cancel'; a: HostelAllocation } | null>(null);
  const [allocating, setAllocating] = useState(false);
  const { data: hostels } = useQuery({ queryKey: ['hostels'], queryFn: hostelApi.hostels });
  const { data, isLoading } = useQuery({ queryKey: ['allocations', view === 'ALL' ? '' : 'ACTIVE', hostelId], queryFn: () => hostelApi.allocations({ status: view === 'ALL' ? undefined : 'ACTIVE', hostelId: hostelId || undefined }) });
  const today = toISODate();
  const rows = useMemo(() => (data ?? []).filter((a) => {
    const left = a.plannedEndDate ? daysBetween(today, a.plannedEndDate) : null;
    if (view === 'ENDING' && !(left !== null && left >= 0 && left <= days)) return false;
    if (view === 'OVERSTAY' && !(left !== null && left < 0)) return false;
    const t = q.trim().toLowerCase();
    return !t || `${a.studentName} ${a.admissionNo} ${a.roomNo}`.toLowerCase().includes(t);
  }), [data, view, q, days, today]);
  const cancel = useMutation({ mutationFn: (reason: string) => hostelApi.cancel(act!.a.id, reason), onSuccess: () => { invalidateHostel(qc); setAct(null); toast.success('Allocation cancelled'); }, onError: (e) => toast.error(apiErrorMessage(e)) });

  return (
    <div>
      <PageHeader title="Hostel allocations" subtitle="Who is staying where, from when to when."
        actions={<>
          <Button variant="secondary" onClick={() => exportCsv('hostel-allocations.csv', rows, [{ header: 'Student', value: (a) => a.studentName }, { header: 'Admission', value: (a) => a.admissionNo }, { header: 'Hostel', value: (a) => a.hostelName }, { header: 'Room', value: (a) => a.roomNo }, { header: 'Bed', value: (a) => a.bedLabel }, { header: 'From', value: (a) => a.startDate }, { header: 'To', value: (a) => a.plannedEndDate }, { header: 'Rent', value: (a) => a.monthlyRent }, { header: 'Status', value: (a) => a.status }])}><Download className="h-4 w-4" />Export</Button>
          {can(P.HOSTEL_ALLOCATE) && <Button onClick={() => setAllocating(true)}><Plus className="h-4 w-4" />Allocate bed</Button>}
        </>} />
      <Tabs value={view} onChange={setView} tabs={[{ value: 'ACTIVE', label: 'Current residents' }, { value: 'ENDING', label: `Ending in ${days} days` }, { value: 'OVERSTAY', label: 'Overstay' }, { value: 'ALL', label: 'All history' }]} />
      <Card>
        <div className="flex flex-wrap gap-3 border-b border-slate-100 p-3">
          <div className="relative min-w-[200px] flex-1"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" /><input aria-label="Search" className="input pl-9" placeholder="Student or room" value={q} maxLength={50} onChange={(e) => setQ(e.target.value)} /></div>
          <Select aria-label="Hostel" value={hostelId} onChange={(e) => setHostelId(e.target.value)} placeholder="All hostels" options={(hostels ?? []).map((h) => ({ value: h.id, label: h.name }))} />
        </div>
        <DataTable rows={rows} loading={isLoading} rowKey={(a) => a.id} columns={[
          { header: 'Student', cell: (a) => <Link to={`/app/students/${a.studentId}`} className="hover:text-brand"><p className="font-medium">{a.studentName}</p><p className="text-xs text-slate-500">{a.admissionNo}</p></Link> },
          { header: 'Hostel / Room', cell: (a) => <div><p>{a.hostelName}</p><p className="text-xs text-slate-500">Room {a.roomNo} · Bed {a.bedLabel}</p></div> },
          { header: 'Stay', cell: (a) => <div><p>{fmtDate(a.startDate)} to {fmtDate(a.actualEndDate ?? a.plannedEndDate)}</p>{(a.actualEndDate ?? a.plannedEndDate) && <p className="text-xs text-slate-500">{durationLabel(a.startDate, (a.actualEndDate ?? a.plannedEndDate)!)}</p>}</div> },
          { header: 'Remaining', cell: (a) => {
            if (a.status !== 'ACTIVE' || !a.plannedEndDate) return <span className="text-xs text-slate-400">-</span>;
            const left = daysBetween(today, a.plannedEndDate);
            return <span className={cn('rounded-full px-2 py-0.5 text-xs font-semibold', left < 0 ? 'bg-red-100 text-red-700' : left <= days ? 'bg-yellow-100 text-yellow-800' : 'bg-green-100 text-green-700')}>{left < 0 ? `${-left}d overstay` : `${left} days`}</span>;
          } },
          { header: 'Rent', align: 'right', cell: (a) => money(a.monthlyRent) },
          { header: 'Status', cell: (a) => <Badge tone={statusTone(a.status)}>{titleCase(a.status)}</Badge> },
          { header: '', align: 'right', cell: (a) => a.status === 'ACTIVE' && can(P.HOSTEL_ALLOCATE) && (
            <div className="flex justify-end gap-1">
              <Button size="sm" variant="ghost" onClick={() => setAct({ t: 'transfer', a })}>Transfer</Button>
              <Button size="sm" variant="ghost" onClick={() => setAct({ t: 'extend', a })}>Extend</Button>
              <Button size="sm" variant="ghost" className="text-red-600" onClick={() => setAct({ t: 'vacate', a })}>Vacate</Button>
              <Button size="sm" variant="ghost" className="text-slate-500" onClick={() => setAct({ t: 'cancel', a })}>Cancel</Button>
            </div>
          ) },
        ]} />
      </Card>
      {allocating && <AllocateModal onClose={() => setAllocating(false)} />}
      {act?.t === 'transfer' && <TransferModal allocation={act.a} onClose={() => setAct(null)} />}
      {act?.t === 'extend' && <ExtendModal allocation={act.a} onClose={() => setAct(null)} />}
      {act?.t === 'vacate' && <VacateModal allocation={act.a} onClose={() => setAct(null)} />}
      <ConfirmDialog open={act?.t === 'cancel'} requireReason title="Cancel allocation" message="Use this only for allocations made by mistake. All hostel charges created by it are cancelled. If the student actually stayed, use Vacate instead." confirmText="Cancel allocation" loading={cancel.isPending} onClose={() => setAct(null)} onConfirm={(r) => cancel.mutate(r)} />
    </div>
  );
}
