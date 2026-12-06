import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Layers3, Lock, Pencil, Plus, Trash2, Unlock } from 'lucide-react';
import { hostelApi, type BulkRoomsInput } from '@/api/hostel';
import { Badge, Button, Card, ConfirmDialog, DataTable, EmptyState, Input, Modal, PageHeader, Select, Textarea, useToast } from '@/components/ui';
import { apiErrorMessage } from '@/lib/http';
import { money, titleCase } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Bed, Hostel, Room, RoomType } from '@/types';
import { invalidateHostel } from './hostelModals';
import { WardensEditor } from './WardensEditor';
import { WARDEN_ROLE_LABEL } from '@/components/hostel/WardenContacts';

const ROOM_TYPES: RoomType[] = ['SINGLE', 'DOUBLE', 'TRIPLE', 'DORMITORY'];
const typeCap: Record<RoomType, number> = { SINGLE: 1, DOUBLE: 2, TRIPLE: 3, DORMITORY: 6 };

export function HostelSetupPage() {
  const qc = useQueryClient(); const toast = useToast();
  const { data: hostels, isLoading } = useQuery({ queryKey: ['hostels'], queryFn: hostelApi.hostels });
  const [hid, setHid] = useState('');
  const hostel = hostels?.find((h) => h.id === (hid || hostels?.[0]?.id));
  const { data: rooms, isLoading: rl } = useQuery({ queryKey: ['hostelRooms', hostel?.id], queryFn: () => hostelApi.rooms(hostel!.id), enabled: !!hostel });
  const [editH, setEditH] = useState<Partial<Hostel> | null>(null);
  const [delH, setDelH] = useState<Hostel | null>(null);
  const [editR, setEditR] = useState<Partial<Room> | null>(null);
  const [delR, setDelR] = useState<Room | null>(null);
  const [bulk, setBulk] = useState(false);
  const [delBed, setDelBed] = useState<{ room: Room; bed: Bed } | null>(null);
  const err = (e: unknown) => toast.error(apiErrorMessage(e));
  const ok = (m: string) => () => { invalidateHostel(qc); toast.success(m); };

  const saveH = useMutation({ mutationFn: (h: Partial<Hostel>) => hostelApi.saveHostel(h), onSuccess: (h) => { ok('Hostel saved')(); setEditH(null); setHid(h.id); }, onError: err });
  const removeH = useMutation({ mutationFn: (id: string) => hostelApi.deleteHostel(id), onSuccess: () => { ok('Hostel deleted')(); setDelH(null); setHid(''); }, onError: (e) => { err(e); setDelH(null); } });
  const saveR = useMutation({ mutationFn: (r: Partial<Room>) => hostelApi.saveRoom(hostel!.id, r), onSuccess: () => { ok('Room saved')(); setEditR(null); }, onError: err });
  const removeR = useMutation({ mutationFn: (id: string) => hostelApi.deleteRoom(hostel!.id, id), onSuccess: () => { ok('Room deleted')(); setDelR(null); }, onError: (e) => { err(e); setDelR(null); } });
  const addBed = useMutation({ mutationFn: (r: Room) => hostelApi.addBed(r.id, nextLabel(r)), onSuccess: ok('Bed added'), onError: err });
  const toggleBed = useMutation({ mutationFn: ({ room, bed }: { room: Room; bed: Bed }) => hostelApi.updateBed(room.id, { id: bed.id, status: bed.status === 'BLOCKED' ? 'AVAILABLE' : 'BLOCKED' }), onSuccess: ok('Bed updated'), onError: err });
  const removeBed = useMutation({ mutationFn: ({ room, bed }: { room: Room; bed: Bed }) => hostelApi.deleteBed(room.id, bed.id), onSuccess: () => { ok('Bed deleted')(); setDelBed(null); }, onError: (e) => { err(e); setDelBed(null); } });

  if (isLoading) return null;
  return (
    <div>
      <PageHeader title="Rooms & beds" subtitle="Add hostels, rooms and beds. Occupied rooms and beds cannot be deleted until the students are moved."
        actions={<Button onClick={() => setEditH({ type: 'BOYS', floors: 1, defaultRent: 4000, depositAmount: 5000, status: 'ACTIVE' })}><Plus className="h-4 w-4" />Add hostel</Button>} />
      {!hostels?.length ? <Card><EmptyState icon={Building2} title="No hostels yet" message="Start by adding your first hostel." /></Card> : (
        <>
          <div className="mb-4 flex flex-wrap gap-2">
            {hostels.map((h) => (
              <button key={h.id} onClick={() => setHid(h.id)} className={cn('rounded-xl border px-4 py-2.5 text-left', hostel?.id === h.id ? 'border-brand bg-brand-light' : 'border-slate-200 bg-white hover:bg-slate-50')}>
                <p className="text-sm font-semibold">{h.name}</p><p className="text-xs text-slate-500">{titleCase(h.type)} · {h.occupiedBeds ?? 0}/{h.totalBeds ?? 0} beds</p>
              </button>
            ))}
          </div>
          {hostel && (
            <Card title={<span>{hostel.name} <Badge tone={hostel.status === 'ACTIVE' ? 'green' : 'slate'}>{hostel.status}</Badge></span>}
              actions={<>
                <Button size="sm" variant="ghost" onClick={() => setEditH(hostel)}><Pencil className="h-3.5 w-3.5" />Edit</Button>
                <Button size="sm" variant="ghost" className="text-red-600" onClick={() => setDelH(hostel)}><Trash2 className="h-3.5 w-3.5" /></Button>
                <Button size="sm" variant="secondary" onClick={() => setBulk(true)}><Layers3 className="h-3.5 w-3.5" />Bulk add rooms</Button>
                <Button size="sm" onClick={() => setEditR({ floorNo: 1, roomType: 'DOUBLE', capacity: 2, monthlyRent: hostel.defaultRent, status: 'ACTIVE', amenities: [] })}><Plus className="h-3.5 w-3.5" />Add room</Button>
              </>}>
              <p className="border-b border-slate-100 px-4 py-2 text-xs text-slate-500">Wardens: {hostel.wardens?.length ? hostel.wardens.map((w) => `${w.name} (${WARDEN_ROLE_LABEL[w.role].toLowerCase()})`).join(', ') : 'none added'} · Default rent {money(hostel.defaultRent)} · Deposit {money(hostel.depositAmount)}</p>
              <DataTable rows={rooms} loading={rl} rowKey={(r) => r.id} empty={<EmptyState title="No rooms" message="Use 'Bulk add rooms' to create many rooms at once." />} columns={[
                { header: 'Room', cell: (r) => <div><p className="font-semibold">{r.roomNo}</p><p className="text-xs text-slate-500">Floor {r.floorNo}</p></div> },
                { header: 'Type', cell: (r) => <div><p>{titleCase(r.roomType)}</p><p className="text-xs text-slate-500">{r.amenities.join(', ')}</p></div> },
                { header: 'Rent', align: 'right', cell: (r) => money(r.monthlyRent) },
                { header: 'Beds', cell: (r) => (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {r.beds.map((b) => (
                      <span key={b.id} className={cn('group inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold', b.occupancy ? 'bg-red-100 text-red-700' : b.status === 'BLOCKED' ? 'bg-slate-200 text-slate-600' : 'bg-green-100 text-green-700')} title={b.occupancy?.studentName ?? (b.status === 'BLOCKED' ? 'Blocked' : 'Vacant')}>
                        {b.label}
                        {!b.occupancy && <>
                          <button onClick={() => toggleBed.mutate({ room: r, bed: b })} aria-label={b.status === 'BLOCKED' ? `Unblock bed ${b.label}` : `Block bed ${b.label}`} className="opacity-60 hover:opacity-100">{b.status === 'BLOCKED' ? <Unlock className="h-3 w-3" /> : <Lock className="h-3 w-3" />}</button>
                          <button onClick={() => setDelBed({ room: r, bed: b })} aria-label={`Delete bed ${b.label}`} className="opacity-60 hover:text-red-600 hover:opacity-100"><Trash2 className="h-3 w-3" /></button>
                        </>}
                      </span>
                    ))}
                    <button onClick={() => addBed.mutate(r)} className="rounded-md border border-dashed border-slate-300 px-2 py-1 text-xs text-slate-500 hover:border-brand hover:text-brand" aria-label={`Add bed to room ${r.roomNo}`}>+ bed</button>
                  </div>
                ) },
                { header: 'Status', cell: (r) => <Badge tone={r.status === 'ACTIVE' ? 'green' : 'yellow'}>{titleCase(r.status)}</Badge> },
                { header: '', align: 'right', cell: (r) => <div className="flex justify-end gap-1"><Button size="sm" variant="ghost" onClick={() => setEditR(r)} aria-label="Edit room"><Pencil className="h-3.5 w-3.5" /></Button><Button size="sm" variant="ghost" className="text-red-600" onClick={() => setDelR(r)} aria-label="Delete room"><Trash2 className="h-3.5 w-3.5" /></Button></div> },
              ]} />
            </Card>
          )}
        </>
      )}

      {editH && (
        <Modal open onClose={() => setEditH(null)} title={editH.id ? 'Edit hostel' : 'Add hostel'} size="xl" footer={<><Button variant="secondary" onClick={() => setEditH(null)}>Cancel</Button><Button disabled={!editH.name?.trim()} loading={saveH.isPending} onClick={() => saveH.mutate({ ...editH, name: editH.name!.trim() })}>Save</Button></>}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Hostel name" required maxLength={80} value={editH.name ?? ''} onChange={(e) => setEditH({ ...editH, name: e.target.value })} />
            <Select label="Type" options={[{ value: 'BOYS', label: 'Boys' }, { value: 'GIRLS', label: 'Girls' }, { value: 'COED', label: 'Co-ed' }]} value={editH.type} onChange={(e) => setEditH({ ...editH, type: e.target.value as Hostel['type'] })} />
            <Input label="Number of floors" type="number" min={1} max={50} value={editH.floors ?? 1} onChange={(e) => setEditH({ ...editH, floors: Number(e.target.value) })} />
            <Select label="Status" options={[{ value: 'ACTIVE', label: 'Active' }, { value: 'INACTIVE', label: 'Inactive' }]} value={editH.status} onChange={(e) => setEditH({ ...editH, status: e.target.value as Hostel['status'] })} />
            <Input label="Default monthly rent (₹)" type="number" min={0} value={editH.defaultRent ?? 0} onChange={(e) => setEditH({ ...editH, defaultRent: Number(e.target.value) })} />
            <Input label="Security deposit (₹)" type="number" min={0} value={editH.depositAmount ?? 0} onChange={(e) => setEditH({ ...editH, depositAmount: Number(e.target.value) })} />
            <Textarea label="Address" wrapClass="sm:col-span-2" maxLength={200} value={editH.address ?? ''} onChange={(e) => setEditH({ ...editH, address: e.target.value })} />
            <WardensEditor value={editH.wardens ?? []} onChange={(wardens) => setEditH({ ...editH, wardens })} />
          </div>
        </Modal>
      )}

      {editR && hostel && (
        <Modal open onClose={() => setEditR(null)} title={editR.id ? `Edit room ${editR.roomNo}` : 'Add room'} footer={<><Button variant="secondary" onClick={() => setEditR(null)}>Cancel</Button><Button disabled={!String(editR.roomNo ?? '').trim()} loading={saveR.isPending} onClick={() => saveR.mutate(editR)}>Save</Button></>}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Room number" required maxLength={10} value={editR.roomNo ?? ''} onChange={(e) => setEditR({ ...editR, roomNo: e.target.value })} />
            <Input label="Floor" type="number" min={0} max={50} value={editR.floorNo ?? 1} onChange={(e) => setEditR({ ...editR, floorNo: Number(e.target.value) })} />
            <Select label="Room type" options={ROOM_TYPES.map((t) => ({ value: t, label: titleCase(t) }))} value={editR.roomType} onChange={(e) => { const t = e.target.value as RoomType; setEditR({ ...editR, roomType: t, capacity: editR.id ? editR.capacity : typeCap[t] }); }} />
            {!editR.id ? <Input label="Number of beds" type="number" min={1} max={30} value={editR.capacity ?? 1} onChange={(e) => setEditR({ ...editR, capacity: Number(e.target.value) })} hint="Beds are labelled A, B, C..." /> : <p className="self-end pb-2 text-xs text-slate-500">Add or remove beds from the rooms list.</p>}
            <Input label="Monthly rent per bed (₹)" type="number" min={0} value={editR.monthlyRent ?? 0} onChange={(e) => setEditR({ ...editR, monthlyRent: Number(e.target.value) })} />
            <Select label="Status" options={[{ value: 'ACTIVE', label: 'Active' }, { value: 'MAINTENANCE', label: 'Maintenance' }, { value: 'INACTIVE', label: 'Inactive' }]} value={editR.status} onChange={(e) => setEditR({ ...editR, status: e.target.value as Room['status'] })} />
            <div className="sm:col-span-2">
              <p className="label">Amenities</p>
              <div className="flex flex-wrap gap-3">{['AC', 'Attached bathroom', 'Balcony', 'Study table', 'Wi-Fi'].map((a) => <label key={a} className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={editR.amenities?.includes(a) ?? false} onChange={(e) => setEditR({ ...editR, amenities: e.target.checked ? [...(editR.amenities ?? []), a] : (editR.amenities ?? []).filter((x) => x !== a) })} />{a}</label>)}</div>
            </div>
          </div>
        </Modal>
      )}

      {bulk && hostel && <BulkRoomsModal hostel={hostel} onClose={() => setBulk(false)} />}
      <ConfirmDialog open={!!delH} title="Delete hostel" message={`Delete ${delH?.name} with all its rooms and beds? Hostels with residents cannot be deleted.`} loading={removeH.isPending} onClose={() => setDelH(null)} onConfirm={() => delH && removeH.mutate(delH.id)} />
      <ConfirmDialog open={!!delR} title="Delete room" message={`Delete room ${delR?.roomNo} and its beds? Only possible when all beds are empty.`} loading={removeR.isPending} onClose={() => setDelR(null)} onConfirm={() => delR && removeR.mutate(delR.id)} />
      <ConfirmDialog open={!!delBed} title="Delete bed" message={`Delete bed ${delBed?.bed.label} from room ${delBed?.room.roomNo}? Past allocations stay in history.`} loading={removeBed.isPending} onClose={() => setDelBed(null)} onConfirm={() => delBed && removeBed.mutate(delBed)} />
    </div>
  );
}

function nextLabel(r: Room) {
  const used = new Set(r.beds.map((b) => b.label));
  for (let i = 0; i < 26; i++) { const l = String.fromCharCode(65 + i); if (!used.has(l)) return l; }
  return String(r.beds.length + 1);
}

function BulkRoomsModal({ hostel, onClose }: { hostel: Hostel; onClose: () => void }) {
  const qc = useQueryClient(); const toast = useToast();
  const [f, setF] = useState<BulkRoomsInput>({ floorFrom: 1, floorTo: Math.max(1, hostel.floors), roomsPerFloor: 10, startNumber: 1, bedsPerRoom: 3, bedLabels: 'LETTERS', roomType: 'TRIPLE', monthlyRent: hostel.defaultRent });
  const total = Math.max(0, f.floorTo - f.floorFrom + 1) * f.roomsPerFloor;
  const sample = [`${f.floorFrom * 100 + f.startNumber}`, `${f.floorFrom * 100 + f.startNumber + 1}`, '...', `${f.floorTo * 100 + f.startNumber + f.roomsPerFloor - 1}`];
  const m = useMutation({ mutationFn: () => hostelApi.bulkRooms(hostel.id, f), onSuccess: (r) => { invalidateHostel(qc); toast.success(`${r.created} rooms created`); onClose(); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  const n = (k: keyof BulkRoomsInput) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: Math.max(0, Number(e.target.value)) });
  return (
    <Modal open onClose={onClose} title={`Bulk add rooms: ${hostel.name}`} size="lg" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button disabled={total < 1 || total > 500 || f.bedsPerRoom < 1 || f.bedsPerRoom > 30 || f.floorTo < f.floorFrom} loading={m.isPending} onClick={() => m.mutate()}>Create {total} rooms ({total * f.bedsPerRoom} beds)</Button></>}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Input label="From floor" type="number" min={0} value={f.floorFrom} onChange={n('floorFrom')} />
        <Input label="To floor" type="number" min={f.floorFrom} value={f.floorTo} onChange={n('floorTo')} />
        <Input label="Rooms per floor" type="number" min={1} max={99} value={f.roomsPerFloor} onChange={n('roomsPerFloor')} />
        <Input label="First room no. on floor" type="number" min={0} value={f.startNumber} onChange={n('startNumber')} hint="1 gives 101, 102..." />
        <Input label="Beds per room" type="number" min={1} max={30} value={f.bedsPerRoom} onChange={n('bedsPerRoom')} />
        <Select label="Bed labels" value={f.bedLabels} onChange={(e) => setF({ ...f, bedLabels: e.target.value as 'LETTERS' })} options={[{ value: 'LETTERS', label: 'A, B, C' }, { value: 'NUMBERS', label: '1, 2, 3' }]} />
        <Select label="Room type" value={f.roomType} onChange={(e) => setF({ ...f, roomType: e.target.value as RoomType })} options={ROOM_TYPES.map((t) => ({ value: t, label: titleCase(t) }))} />
        <Input label="Monthly rent per bed (₹)" type="number" min={0} value={f.monthlyRent} onChange={n('monthlyRent')} />
      </div>
      <p className="mt-4 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">Rooms will be numbered <b>{sample.join(', ')}</b>. Existing room numbers are skipped.</p>
    </Modal>
  );
}
