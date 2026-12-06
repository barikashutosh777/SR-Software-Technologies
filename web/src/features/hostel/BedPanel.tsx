import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowRightLeft, CalendarClock, LogOut, Wallet, BookOpen, Lock, Unlock } from 'lucide-react';
import { ContactButtons } from '@/components/ContactButtons';
import { hostelApi } from '@/api/hostel';
import { useAuth } from '@/auth/AuthProvider';
import { Badge, Button, Modal, useToast } from '@/components/ui';
import { Avatar } from '@/components/Logo';
import { P } from '@/lib/permissions';
import { BED_STYLES, bedState } from '@/lib/bed';
import { daysBetween, durationLabel, fmtDate, money, toISODate } from '@/lib/format';
import { apiErrorMessage } from '@/lib/http';
import type { Bed, Hostel, Room } from '@/types';
import { invalidateHostel } from './hostelModals';

export type BedAction = 'allocate' | 'transfer' | 'extend' | 'vacate';

/** Side panel shown when a bed is clicked on the hostel map. */
export function BedPanel({ bed, room, hostel, endingSoonDays, onClose, onAction }: { bed: Bed; room: Room; hostel: Hostel; endingSoonDays: number; onClose: () => void; onAction: (a: BedAction) => void }) {
  const { can, hasModule, user } = useAuth(); const qc = useQueryClient(); const toast = useToast();
  const state = bedState(bed, endingSoonDays);
  const o = bed.occupancy;
  const block = useMutation({ mutationFn: (status: Bed['status']) => hostelApi.updateBed(room.id, { id: bed.id, status }), onSuccess: () => { invalidateHostel(qc); onClose(); toast.success('Bed updated'); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  const left = o?.plannedEndDate ? daysBetween(toISODate(), o.plannedEndDate) : null;
  const tone = state === 'vacant' ? 'green' : state === 'ending' ? 'yellow' : state === 'blocked' ? 'slate' : 'red';

  return (
    <Modal open side onClose={onClose} title={`${hostel.name} · Room ${room.roomNo} · Bed ${bed.label}`}>
      <div className="space-y-5">
        <div className="flex items-center gap-2"><Badge tone={tone}>{BED_STYLES[state].label}</Badge><span className="text-xs text-slate-500">Floor {room.floorNo} · {room.roomType.toLowerCase()} · {money(bed.rentOverride ?? room.monthlyRent)}/month</span></div>

        {!o && state === 'vacant' && (
          <div className="rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-800">
            This bed is free.
            {can(P.HOSTEL_ALLOCATE) && <Button className="mt-3 w-full" onClick={() => onAction('allocate')}>Allocate to a student</Button>}
            {can(P.HOSTEL_MANAGE) && <Button variant="secondary" className="mt-2 w-full" loading={block.isPending} onClick={() => block.mutate('BLOCKED')}><Lock className="h-4 w-4" />Block for maintenance</Button>}
          </div>
        )}
        {state === 'blocked' && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
            This bed is blocked and cannot be allocated.
            {can(P.HOSTEL_MANAGE) && <Button variant="secondary" className="mt-3 w-full" loading={block.isPending} onClick={() => block.mutate('AVAILABLE')}><Unlock className="h-4 w-4" />Unblock</Button>}
          </div>
        )}

        {o && (
          <>
            <div className="flex items-center gap-3">
              <Avatar name={o.studentName} size="lg" />
              <div>
                <Link to={`/app/students/${o.studentId}`} className="text-base font-semibold text-slate-900 hover:text-brand">{o.studentName}</Link>
                {o.gender && <span className={`ml-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${o.gender === 'FEMALE' ? 'bg-pink-100 text-pink-700' : 'bg-green-100 text-green-700'}`}><span className={`h-2 w-2 rounded-full ${o.gender === 'FEMALE' ? 'bg-pink-500' : 'bg-green-500'}`} />{o.gender === 'FEMALE' ? 'Girl' : o.gender === 'MALE' ? 'Boy' : 'Other'}</span>}
                <p className="text-xs text-slate-500">{o.admissionNo} · {o.className}</p>
                <div className="mt-2 space-y-1.5 text-xs">
                  {o.phone && <div className="flex flex-wrap items-center gap-2"><span className="w-16 text-slate-500">Student</span><ContactButtons size="xs" phone={o.phone} name={o.studentName} /></div>}
                  {o.guardianPhone && <div className="flex flex-wrap items-center gap-2"><span className="w-16 text-slate-500">Guardian</span><ContactButtons size="xs" phone={o.guardianPhone} message={`Hello, this is ${user?.name ?? ''} from ${hostel.name}. Regarding ${o.studentName} (Room ${room.roomNo}-${bed.label}): `} /></div>}
                </div>
              </div>
            </div>
            <div className="rounded-lg bg-slate-50 p-4 text-sm">
              <p className="text-xs font-semibold uppercase text-slate-500">Stay period</p>
              <p className="mt-1 font-medium">{fmtDate(o.startDate)} to {o.plannedEndDate ? fmtDate(o.plannedEndDate) : 'open-ended'}</p>
              {o.plannedEndDate && <p className="text-xs text-slate-500">{durationLabel(o.startDate, o.plannedEndDate)}</p>}
              {left !== null && <p className={`mt-2 text-sm font-semibold ${left < 0 ? 'text-red-700' : left <= endingSoonDays ? 'text-yellow-700' : 'text-green-700'}`}>{left < 0 ? `Overstay by ${-left} days` : left === 0 ? 'Stay ends today' : `${left} days remaining`}</p>}
              <p className="mt-1 text-xs text-slate-500">Stayed so far: {durationLabel(o.startDate, toISODate())}</p>
            </div>
            {hasModule('FEES') ? <div className="grid grid-cols-2 gap-3 text-sm">
              {[['Monthly rent', money(o.monthlyRent)], ['Deposit', money(o.deposit)], ['Hostel fees charged', money(o.charged)], ['Paid', money(o.paid)]].map(([k, v]) => <div key={k} className="rounded-lg border border-slate-200 p-3"><p className="text-xs text-slate-500">{k}</p><p className="font-semibold">{v}</p></div>)}
              <div className={`col-span-2 rounded-lg p-3 ${o.due > 0 ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-700'}`}><p className="text-xs">Hostel dues</p><p className="text-lg font-bold">{money(o.due)}</p></div>
            </div> : <div className="grid grid-cols-2 gap-3 text-sm"><div className="rounded-lg border border-slate-200 p-3"><p className="text-xs text-slate-500">Monthly rent</p><p className="font-semibold">{money(o.monthlyRent)}</p></div><div className="rounded-lg border border-slate-200 p-3"><p className="text-xs text-slate-500">Deposit</p><p className="font-semibold">{money(o.deposit)}</p></div></div>}
            <div className="grid grid-cols-2 gap-2">
              {can(P.HOSTEL_ALLOCATE) && <Button variant="secondary" onClick={() => onAction('transfer')}><ArrowRightLeft className="h-4 w-4" />Transfer</Button>}
              {can(P.HOSTEL_ALLOCATE) && <Button variant="secondary" onClick={() => onAction('extend')}><CalendarClock className="h-4 w-4" />Extend</Button>}
              {can(P.PAYMENT_RECORD) && hasModule('FEES') && <Link to={`/app/payments/collect?studentId=${o.studentId}`}><Button className="w-full"><Wallet className="h-4 w-4" />Collect</Button></Link>}
              <Link to={`/app/students/${o.studentId}`}><Button variant="secondary" className="w-full"><BookOpen className="h-4 w-4" />{hasModule('FEES') ? 'Ledger' : 'Profile'}</Button></Link>
              {can(P.HOSTEL_ALLOCATE) && <Button variant="danger" className="col-span-2" onClick={() => onAction('vacate')}><LogOut className="h-4 w-4" />Vacate bed</Button>}
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
