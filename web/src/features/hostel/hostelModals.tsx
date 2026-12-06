import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { hostelApi } from '@/api/hostel';
import { Button, Input, Modal, Select, Textarea, useToast } from '@/components/ui';
import { apiErrorMessage } from '@/lib/http';
import { durationLabel, fmtDate, money, toISODate } from '@/lib/format';
import type { Bed, Hostel, HostelAllocation, Room, Student } from '@/types';
import { StudentPicker } from '@/features/students/StudentPicker';
import { useAuth } from '@/auth/AuthProvider';

export const invalidateHostel = (qc: ReturnType<typeof useQueryClient>) => ['occupancy', 'allocations', 'hostels', 'hostelRooms', 'students', 'ledger', 'dashboard', 'studentAllocs', 'wardens'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));

/** Picks a vacant bed in any hostel. */
function VacantBedSelect({ value, onChange, excludeBedId }: { value: string; onChange: (bedId: string, room?: Room, bed?: Bed) => void; excludeBedId?: string }) {
  const { data: hostels } = useQuery({ queryKey: ['hostels'], queryFn: hostelApi.hostels });
  const [hid, setHid] = useState('');
  const hostelId = hid || hostels?.[0]?.id || '';
  const { data: rooms } = useQuery({ queryKey: ['hostelRooms', hostelId], queryFn: () => hostelApi.rooms(hostelId), enabled: !!hostelId });
  const opts = (rooms ?? []).filter((r) => r.status === 'ACTIVE').flatMap((r) => r.beds.filter((b) => b.status === 'AVAILABLE' && !b.occupancy && b.id !== excludeBedId).map((b) => ({ value: b.id, label: `Room ${r.roomNo} - Bed ${b.label} (${money(b.rentOverride ?? r.monthlyRent)}/month)`, r, b })));
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Select label="Hostel" value={hostelId} onChange={(e) => { setHid(e.target.value); onChange(''); }} options={(hostels ?? []).map((h: Hostel) => ({ value: h.id, label: `${h.name} (${(h.totalBeds ?? 0) - (h.occupiedBeds ?? 0)} free)` }))} />
      <Select label="Vacant bed" required placeholder={opts.length ? 'Select a bed' : 'No vacant beds'} value={value} options={opts} onChange={(e) => { const o = opts.find((x) => x.value === e.target.value); onChange(e.target.value, o?.r, o?.b); }} />
    </div>
  );
}

export function AllocateModal({ bed, room, hostel, onClose }: { bed?: Bed; room?: Room; hostel?: Hostel; onClose: () => void }) {
  const qc = useQueryClient(); const toast = useToast();
  const hasFees = useAuth().hasModule('FEES');
  const [student, setStudent] = useState<Student | null>(null);
  const [bedId, setBedId] = useState(bed?.id ?? '');
  const defaultRent = bed?.rentOverride ?? room?.monthlyRent ?? hostel?.defaultRent ?? 0;
  const end = new Date(); end.setMonth(end.getMonth() + 10);
  const [f, setF] = useState({ startDate: toISODate(), plannedEndDate: toISODate(end), monthlyRent: String(defaultRent), deposit: String(hostel?.depositAmount ?? 0), remarks: '' });
  const valid = student && bedId && f.startDate && Number(f.monthlyRent) >= 0 && Number(f.deposit) >= 0 && (!f.plannedEndDate || f.plannedEndDate >= f.startDate);
  const m = useMutation({
    mutationFn: () => hostelApi.allocate({ studentId: student!.id, bedId, startDate: f.startDate, plannedEndDate: f.plannedEndDate || null, monthlyRent: Number(f.monthlyRent), deposit: Number(f.deposit), remarks: f.remarks.trim() || undefined }),
    onSuccess: (a) => { invalidateHostel(qc); toast.success(`${a.studentName} allocated Room ${a.roomNo} Bed ${a.bedLabel}`); onClose(); },
    onError: (e) => toast.error(apiErrorMessage(e)),
  });
  return (
    <Modal open onClose={onClose} title={bed ? `Allocate Room ${room?.roomNo} - Bed ${bed.label}` : 'Allocate a bed'} size="lg"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button disabled={!valid} loading={m.isPending} onClick={() => m.mutate()}>Allocate bed</Button></>}>
      <div className="space-y-4">
        <StudentPicker value={student} onChange={setStudent} excludeWithHostel />
        {!bed && <VacantBedSelect value={bedId} onChange={(id, r, b) => { setBedId(id); if (r) setF((x) => ({ ...x, monthlyRent: String(b?.rentOverride ?? r.monthlyRent) })); }} />}
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="From date" type="date" required value={f.startDate} onChange={(e) => setF({ ...f, startDate: e.target.value })} />
          <Input label="To date (planned)" type="date" min={f.startDate} value={f.plannedEndDate} onChange={(e) => setF({ ...f, plannedEndDate: e.target.value })} hint={f.plannedEndDate && f.plannedEndDate >= f.startDate ? `Stay: ${durationLabel(f.startDate, f.plannedEndDate)}` : 'Leave empty if open-ended'} />
          <Input label="Monthly rent (₹)" type="number" min={0} value={f.monthlyRent} onChange={(e) => setF({ ...f, monthlyRent: e.target.value })} />
          <Input label="Security deposit (₹)" type="number" min={0} value={f.deposit} onChange={(e) => setF({ ...f, deposit: e.target.value })} />
        </div>
        <Textarea label="Remarks" maxLength={200} value={f.remarks} onChange={(e) => setF({ ...f, remarks: e.target.value })} />
        {hasFees && <p className="rounded-lg bg-blue-50 p-3 text-xs text-blue-800">The deposit and the first month's rent (pro-rata from the start date) are added to the student's fee ledger. Later months are billed with Generate Charges, using the Hostel Rent fee head.</p>}
      </div>
    </Modal>
  );
}

export function TransferModal({ allocation, onClose }: { allocation: Pick<HostelAllocation, 'id' | 'studentName' | 'roomNo' | 'bedLabel' | 'bedId' | 'monthlyRent'>; onClose: () => void }) {
  const qc = useQueryClient(); const toast = useToast();
  const [bedId, setBedId] = useState('');
  const [date, setDate] = useState(toISODate());
  const [rent, setRent] = useState(String(allocation.monthlyRent));
  const m = useMutation({ mutationFn: () => hostelApi.transfer(allocation.id, { newBedId: bedId, transferDate: date, monthlyRent: Number(rent) }), onSuccess: (a) => { invalidateHostel(qc); toast.success(`Moved to Room ${a.roomNo} Bed ${a.bedLabel}`); onClose(); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  return (
    <Modal open onClose={onClose} title={`Transfer ${allocation.studentName}`} size="lg" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button disabled={!bedId || !date} loading={m.isPending} onClick={() => m.mutate()}>Transfer</Button></>}>
      <p className="mb-4 text-sm text-slate-600">Currently in Room <b>{allocation.roomNo}</b> Bed <b>{allocation.bedLabel}</b>. Pick the new bed.</p>
      <div className="space-y-3">
        <VacantBedSelect value={bedId} excludeBedId={allocation.bedId} onChange={(id, r, b) => { setBedId(id); if (r) setRent(String(b?.rentOverride ?? r.monthlyRent)); }} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Transfer date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <Input label="New monthly rent (₹)" type="number" min={0} value={rent} onChange={(e) => setRent(e.target.value)} hint="Applies from the transfer date" />
        </div>
      </div>
    </Modal>
  );
}

export function ExtendModal({ allocation, onClose }: { allocation: Pick<HostelAllocation, 'id' | 'studentName' | 'startDate' | 'plannedEndDate'>; onClose: () => void }) {
  const qc = useQueryClient(); const toast = useToast();
  const [date, setDate] = useState(allocation.plannedEndDate ?? toISODate());
  const m = useMutation({ mutationFn: () => hostelApi.extend(allocation.id, date), onSuccess: () => { invalidateHostel(qc); toast.success('Stay updated'); onClose(); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  const quick = (months: number) => { const d = new Date(allocation.plannedEndDate ?? toISODate()); d.setMonth(d.getMonth() + months); setDate(toISODate(d)); };
  return (
    <Modal open onClose={onClose} title={`Extend stay: ${allocation.studentName}`} size="sm" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button disabled={date < allocation.startDate} loading={m.isPending} onClick={() => m.mutate()}>Save</Button></>}>
      <p className="mb-3 text-sm text-slate-600">Current end date: <b>{fmtDate(allocation.plannedEndDate)}</b></p>
      <div className="mb-3 flex gap-2">{[1, 3, 6, 12].map((n) => <Button key={n} size="sm" variant="secondary" onClick={() => quick(n)}>+{n} mo</Button>)}</div>
      <Input label="New end date" type="date" min={allocation.startDate} value={date} onChange={(e) => setDate(e.target.value)} hint={`Total stay: ${durationLabel(allocation.startDate, date)}`} />
    </Modal>
  );
}

export function VacateModal({ allocation, onClose }: { allocation: Pick<HostelAllocation, 'id' | 'studentName' | 'roomNo' | 'bedLabel' | 'startDate'> & { due?: number }; onClose: () => void }) {
  const qc = useQueryClient(); const toast = useToast();
  const [date, setDate] = useState(toISODate());
  const [refund, setRefund] = useState(true);
  const [remarks, setRemarks] = useState('');
  const m = useMutation({ mutationFn: () => hostelApi.vacate(allocation.id, { actualEndDate: date, refundDeposit: refund, remarks: remarks.trim() || undefined }), onSuccess: () => { invalidateHostel(qc); toast.success(`${allocation.studentName} vacated. Bed is now free.`); onClose(); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  return (
    <Modal open onClose={onClose} title={`Vacate Room ${allocation.roomNo} - Bed ${allocation.bedLabel}`} size="sm" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant="danger" loading={m.isPending} disabled={date < allocation.startDate} onClick={() => m.mutate()}>Vacate</Button></>}>
      <div className="space-y-3">
        <p className="text-sm text-slate-600"><b>{allocation.studentName}</b> stayed {durationLabel(allocation.startDate, date)}.</p>
        {!!allocation.due && allocation.due > 0 && <p className="rounded-lg bg-red-50 p-2 text-sm text-red-700">Hostel dues pending: <b>{money(allocation.due)}</b></p>}
        <Input label="Leaving date" type="date" min={allocation.startDate} value={date} onChange={(e) => setDate(e.target.value)} />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={refund} onChange={(e) => setRefund(e.target.checked)} />Refund / adjust security deposit</label>
        <Textarea label="Remarks" maxLength={200} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
        <p className="text-xs text-slate-500">Future hostel rent charges after the leaving date are cancelled automatically.</p>
      </div>
    </Modal>
  );
}
