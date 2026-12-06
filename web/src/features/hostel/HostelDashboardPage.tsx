import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, BedDouble, CheckCircle2, Clock, Percent, Search, Settings2, Wallet, XCircle } from 'lucide-react';
import { hostelApi } from '@/api/hostel';
import { useAuth } from '@/auth/AuthProvider';
import { Button, Card, EmptyState, ErrorState, PageHeader, Select, Spinner, StatCard } from '@/components/ui';
import { P } from '@/lib/permissions';
import { BED_STYLES, bedState, type BedState } from '@/lib/bed';
import { daysBetween, money, toISODate } from '@/lib/format';
import { apiErrorMessage } from '@/lib/http';
import { cn } from '@/lib/utils';
import type { Bed, Room } from '@/types';
import { BedPanel, type BedAction } from './BedPanel';
import { WardenContacts } from '@/components/hostel/WardenContacts';
import { AllocateModal, ExtendModal, TransferModal, VacateModal } from './hostelModals';

export function HostelDashboardPage() {
  const { can, hasModule } = useAuth();
  const { data: hostels, isLoading: hl } = useQuery({ queryKey: ['hostels'], queryFn: hostelApi.hostels });
  const [hid, setHid] = useState('');
  const [floor, setFloor] = useState('');
  const [filter, setFilter] = useState<'' | BedState>('');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<{ bed: Bed; room: Room } | null>(null);
  const [action, setAction] = useState<{ type: BedAction; bed: Bed; room: Room } | null>(null);
  const hostelId = hid || hostels?.[0]?.id || '';
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['occupancy', hostelId], queryFn: () => hostelApi.occupancy(hostelId), enabled: !!hostelId });

  const days = data?.endingSoonDays ?? 15;
  const rooms = useMemo(() => {
    const text = q.trim().toLowerCase();
    return (data?.rooms ?? []).filter((r) => !floor || r.floorNo === Number(floor)).map((r) => ({
      ...r,
      visible: r.beds.filter((b) => (!filter || bedState(b, days) === filter) && (!text || r.roomNo.includes(text) || b.occupancy?.studentName.toLowerCase().includes(text) || b.occupancy?.admissionNo.toLowerCase().includes(text))),
    })).filter((r) => r.visible.length || (!filter && !text));
  }, [data, floor, filter, q, days]);
  const floors = [...new Set((data?.rooms ?? []).map((r) => r.floorNo))].sort((a, b) => a - b);

  if (hl) return <Spinner />;
  if (!hostels?.length) return (
    <div><PageHeader title="Hostel" />
      <Card><EmptyState icon={BedDouble} title="No hostels yet" message="Create a hostel, then add its rooms and beds." action={can(P.HOSTEL_MANAGE) && <Link to="/app/hostel/setup"><Button>Set up hostel</Button></Link>} /></Card>
    </div>
  );
  const s = data?.stats;
  const legend: BedState[] = ['vacant', 'occupied', 'ending', 'overstay', 'blocked'];

  return (
    <div>
      <PageHeader title="Hostel dashboard" subtitle="Click any bed to see the student, stay dates and fees, or to allocate it."
        actions={<>
          {can(P.HOSTEL_ALLOCATE) && <Button onClick={() => setAction({ type: 'allocate', bed: undefined as never, room: undefined as never })}>Allocate bed</Button>}
          {can(P.HOSTEL_MANAGE) && <Link to="/app/hostel/setup"><Button variant="secondary"><Settings2 className="h-4 w-4" />Rooms & beds</Button></Link>}
        </>} />

      <div className="mb-4 flex gap-3 overflow-x-auto pb-1" role="tablist" aria-label="Hostels">
        {hostels.map((h) => {
          const pct = h.totalBeds ? Math.round(((h.occupiedBeds ?? 0) / h.totalBeds) * 100) : 0;
          return (
            <button key={h.id} role="tab" aria-selected={h.id === hostelId} onClick={() => { setHid(h.id); setFloor(''); }}
              className={cn('min-w-[200px] rounded-xl border-2 bg-white p-3 text-left transition', h.id === hostelId ? 'border-brand shadow-sm' : 'border-slate-200 hover:border-slate-300')}>
              <div className="flex items-center justify-between gap-2"><p className="truncate font-semibold">{h.name}</p><span className={cn('h-2.5 w-2.5 rounded-full', h.type === 'GIRLS' ? 'bg-pink-500' : h.type === 'BOYS' ? 'bg-green-500' : 'bg-violet-500')} title={h.type} /></div>
              <p className="text-xs text-slate-500">{h.type === 'COED' ? 'Co-ed' : h.type === 'GIRLS' ? 'Girls' : 'Boys'} · {h.occupiedBeds ?? 0}/{h.totalBeds ?? 0} beds · {(h.totalBeds ?? 0) - (h.occupiedBeds ?? 0)} free</p>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className={cn('h-full', pct >= 100 ? 'bg-red-500' : 'bg-brand')} style={{ width: `${pct}%` }} /></div>
            </button>
          );
        })}
      </div>

      {error ? <ErrorState message={apiErrorMessage(error)} onRetry={refetch} /> : isLoading || !s ? <Spinner /> : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-7">
            <StatCard label="Total beds" value={s.totalBeds} icon={BedDouble} />
            <StatCard label="Occupied" value={s.occupied} icon={XCircle} tone="red" />
            <StatCard label="Vacant" value={s.vacant} icon={CheckCircle2} tone="green" />
            <StatCard label={`Ending in ${days} days`} value={s.endingSoon} icon={Clock} tone="yellow" />
            <StatCard label="Overstay" value={s.overstay} icon={AlertTriangle} tone="red" />
            <StatCard label="Occupancy" value={`${s.occupancyPct}%`} icon={Percent} />
            {hasModule('FEES') ? <StatCard label="Hostel dues" value={money(s.hostelDue)} icon={Wallet} tone="red" /> : <StatCard label="Blocked" value={s.blocked} icon={XCircle} />}
          </div>
          <div className="mt-5"><WardenContacts hostelId={hostelId} title={`Wardens of ${hostels.find((h) => h.id === hostelId)?.name ?? 'this hostel'}`} /></div>

          <Card className="mt-5">
            <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-3">
              <div className="relative min-w-[200px] flex-1"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" /><input aria-label="Search rooms or students" className="input pl-9" placeholder="Room no. or student name" value={q} maxLength={50} onChange={(e) => setQ(e.target.value)} /></div>
              <Select aria-label="Floor" value={floor} onChange={(e) => setFloor(e.target.value)} placeholder="All floors" options={floors.map((f) => ({ value: String(f), label: `Floor ${f}` }))} />
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by bed status">
                {legend.map((st) => (
                  <button key={st} onClick={() => setFilter(filter === st ? '' : st)} className={cn('flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs', filter === st ? 'border-slate-800 bg-slate-800 text-white' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50')}>
                    <span className={cn('h-2.5 w-2.5 rounded-sm', BED_STYLES[st].bg.split(' ')[0])} />{BED_STYLES[st].label}
                  </button>
                ))}
              </div>
            </div>
            {!rooms.length ? <EmptyState title="No beds match" message="Change the filters to see more rooms." /> : (
              <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {rooms.map((r) => {
                  const occ = r.beds.filter((b) => b.occupancy).length;
                  const usable = r.beds.filter((b) => b.status !== 'BLOCKED').length;
                  const full = usable > 0 && occ >= usable;
                  return (
                    <div key={r.id} className={cn('rounded-xl border-2 bg-white p-3', r.status !== 'ACTIVE' ? 'border-slate-300 opacity-70' : full ? 'border-red-400' : 'border-green-400')}>
                      <div className="flex items-start justify-between">
                        <div><p className="font-semibold text-slate-800">Room {r.roomNo}</p><p className="text-[11px] text-slate-500">Floor {r.floorNo} · {r.roomType.toLowerCase()} · {money(r.monthlyRent)}</p></div>
                        <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-semibold', full ? 'bg-red-100 text-red-700' : 'bg-green-100 text-green-700')}>{occ}/{r.beds.length}{full ? ' Full' : ''}</span>
                      </div>
                      {r.status !== 'ACTIVE' && <p className="mt-1 text-[11px] font-medium text-slate-500">{r.status}</p>}
                      <div className="mt-3 flex flex-wrap gap-2">
                        {(r.visible.length ? r.visible : r.beds).map((b) => {
                          const st = bedState(b, days); const sty = BED_STYLES[st];
                          const left = b.occupancy?.plannedEndDate ? daysBetween(toISODate(), b.occupancy.plannedEndDate) : null;
                          return (
                            <button key={b.id} onClick={() => setSel({ bed: b, room: r })}
                              title={b.occupancy ? `${b.occupancy.studentName} (${b.occupancy.gender === 'FEMALE' ? 'girl' : 'boy'}) · ${left !== null ? (left < 0 ? `overstay ${-left}d` : `${left} days left`) : 'open-ended'} · due ${money(b.occupancy.due)}` : sty.label}
                              aria-label={`Bed ${b.label}: ${sty.label}${b.occupancy ? `, ${b.occupancy.studentName}` : ''}`}
                              className={cn('relative flex h-14 w-12 flex-col items-center justify-center rounded-lg text-xs font-bold shadow-sm transition focus:outline-none focus-visible:ring-4', sty.bg, sty.text, sty.ring)}>
                              <BedDouble className="h-4 w-4 opacity-90" />{b.label}
                              {st === 'overstay' && <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-white text-[10px] text-red-700 ring-1 ring-red-300">!</span>}
                              {b.occupancy && b.occupancy.due > 0 && st !== 'overstay' && hasModule('FEES') && <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-white ring-2 ring-orange-500" title="Fees due" />}
                              {b.occupancy && <span className={cn('absolute -left-1 -top-1 h-3 w-3 rounded-full ring-2 ring-white', b.occupancy.gender === 'FEMALE' ? 'bg-pink-500' : b.occupancy.gender === 'MALE' ? 'bg-green-500' : 'bg-violet-500')} title={b.occupancy.gender === 'FEMALE' ? 'Girl' : b.occupancy.gender === 'MALE' ? 'Boy' : 'Other'} />}
                            </button>
                          );
                        })}
                      </div>
                      {r.beds.filter((b) => b.occupancy).slice(0, 3).length > 0 && (
                        <ul className="mt-2 space-y-0.5 text-[11px] text-slate-600">
                          {r.beds.filter((b) => b.occupancy).map((b) => <li key={b.id} className="flex items-center gap-1 truncate"><span className={cn('h-2 w-2 shrink-0 rounded-full', b.occupancy!.gender === 'FEMALE' ? 'bg-pink-500' : 'bg-green-500')} /><b>{b.label}</b> {b.occupancy!.studentName}</li>)}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-100 px-4 py-2 text-xs text-slate-500">
              <span className="flex items-center gap-1"><span className="h-3 w-3 rounded-full bg-green-500 ring-2 ring-white" />Boy</span>
              <span className="flex items-center gap-1"><span className="h-3 w-3 rounded-full bg-pink-500 ring-2 ring-white" />Girl</span>
              <span>Yellow bed = stay ends within {days} days (change in Settings).</span>
              {hasModule('FEES') && <span>Orange ring = hostel fees due.</span>}
            </div>
          </Card>
        </>
      )}

      {sel && data && <BedPanel bed={sel.bed} room={sel.room} hostel={data.hostel} endingSoonDays={days} onClose={() => setSel(null)} onAction={(type) => { setAction({ type, ...sel }); setSel(null); }} />}
      {action?.type === 'allocate' && <AllocateModal bed={action.bed} room={action.room} hostel={data?.hostel} onClose={() => setAction(null)} />}
      {action?.type === 'transfer' && action.bed.occupancy && <TransferModal allocation={{ id: action.bed.occupancy.allocationId, studentName: action.bed.occupancy.studentName, roomNo: action.room.roomNo, bedLabel: action.bed.label, bedId: action.bed.id, monthlyRent: action.bed.occupancy.monthlyRent }} onClose={() => setAction(null)} />}
      {action?.type === 'extend' && action.bed.occupancy && <ExtendModal allocation={{ id: action.bed.occupancy.allocationId, studentName: action.bed.occupancy.studentName, startDate: action.bed.occupancy.startDate, plannedEndDate: action.bed.occupancy.plannedEndDate }} onClose={() => setAction(null)} />}
      {action?.type === 'vacate' && action.bed.occupancy && <VacateModal allocation={{ id: action.bed.occupancy.allocationId, studentName: action.bed.occupancy.studentName, roomNo: action.room.roomNo, bedLabel: action.bed.label, startDate: action.bed.occupancy.startDate, due: action.bed.occupancy.due }} onClose={() => setAction(null)} />}
    </div>
  );
}
