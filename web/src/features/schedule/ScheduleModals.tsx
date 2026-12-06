import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { scheduleApi } from '@/api/schedule';
import { academicApi } from '@/api/academic';
import { staffApi } from '@/api/staff';
import { useAuth } from '@/auth/AuthProvider';
import { Button, DatePicker, Input, Modal, Select, Textarea, useToast } from '@/components/ui';
import { fmtDate, toISODate } from '@/lib/format';
import { DAY_NAMES, fmtRange, toMinutes } from '@/lib/time';
import { apiErrorMessage } from '@/lib/http';
import { cn } from '@/lib/utils';
import type { ClassSession, OverrideType, TimetableSlot } from '@/types';

export const invalidateSchedule = (qc: ReturnType<typeof useQueryClient>) => ['timetable', 'sessions', 'holidays', 'me', 'sessionAtt'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));

function useLookups() {
  const { hasModule } = useAuth();
  const { data: classes } = useQuery({ queryKey: ['classes'], queryFn: academicApi.classes });
  const { data: subjects } = useQuery({ queryKey: ['subjects'], queryFn: academicApi.subjects });
  const { data: staff } = useQuery({ queryKey: ['staff', 'ACTIVE'], queryFn: () => staffApi.list({ status: 'ACTIVE' }), enabled: hasModule('STAFF') });
  return { classes: classes ?? [], subjects: subjects ?? [], teachers: (staff ?? []).filter((s) => s.staffType === 'TEACHING') };
}

/** Add or edit a weekly class slot. A new slot can be added to several days at once. */
export function SlotModal({ slot, defaults, onClose }: { slot?: TimetableSlot | null; defaults?: Partial<TimetableSlot>; onClose: () => void }) {
  const qc = useQueryClient(); const toast = useToast(); const { classes, subjects, teachers } = useLookups(); const { user } = useAuth();
  const [f, setF] = useState<Partial<TimetableSlot>>(slot ?? { startTime: '16:00', endTime: '17:00', dayOfWeek: 1, ...defaults });
  const [days, setDays] = useState<number[]>(slot ? [slot.dayOfWeek] : [defaults?.dayOfWeek ?? 1]);
  const [busy, setBusy] = useState(false);
  const off = user?.institution?.settings.weeklyOff ?? [0];
  const cls = classes.find((c) => c.id === f.classId);
  const valid = f.classId && toMinutes(f.startTime) !== null && toMinutes(f.endTime) !== null && toMinutes(f.endTime)! > toMinutes(f.startTime)! && days.length;
  const save = async () => {
    setBusy(true); let ok = 0;
    for (const d of days) {
      try { await scheduleApi.saveSlot({ ...f, dayOfWeek: d, id: slot?.id }); ok++; }
      catch (e) { toast.error(`${DAY_NAMES[d]}: ${apiErrorMessage(e)}`); }
    }
    setBusy(false); invalidateSchedule(qc);
    if (ok) { toast.success(slot ? 'Class timing updated' : `${ok} class slot(s) added`); onClose(); }
  };
  return (
    <Modal open onClose={onClose} title={slot ? 'Edit class timing' : 'Add class to timetable'} size="lg" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button disabled={!valid} loading={busy} onClick={save}>Save</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Select label="Class" required placeholder="Select" value={f.classId ?? ''} onChange={(e) => setF({ ...f, classId: e.target.value, sectionId: null, subjectId: null })} options={classes.map((c) => ({ value: c.id, label: c.name }))} />
        <Select label="Section / batch" placeholder="Whole class" value={f.sectionId ?? ''} onChange={(e) => setF({ ...f, sectionId: e.target.value || null })} options={(cls?.sections ?? []).map((s) => ({ value: s.id, label: s.name }))} />
        <Select label="Subject" placeholder="General" value={f.subjectId ?? ''} onChange={(e) => setF({ ...f, subjectId: e.target.value || null })} options={subjects.filter((s) => s.classId === f.classId).map((s) => ({ value: s.id, label: s.name }))} />
        <Select label="Teacher" placeholder="Not assigned" value={f.staffId ?? ''} onChange={(e) => setF({ ...f, staffId: e.target.value || null })} options={teachers.map((t) => ({ value: t.id, label: `${t.name} · ${t.designation}` }))} />
        <Input label="Start time" type="time" required value={f.startTime ?? ''} onChange={(e) => setF({ ...f, startTime: e.target.value })} />
        <Input label="End time" type="time" required value={f.endTime ?? ''} onChange={(e) => setF({ ...f, endTime: e.target.value })} error={f.startTime && f.endTime && toMinutes(f.endTime)! <= toMinutes(f.startTime)! ? 'Must be after start' : undefined} />
        <Input label="Room (optional)" maxLength={30} value={f.room ?? ''} onChange={(e) => setF({ ...f, room: e.target.value })} />
        <div />
        <div className="sm:col-span-2">
          <p className="label">{slot ? 'Day' : 'Days (select one or more)'}</p>
          <div className="flex flex-wrap gap-1.5">{[1, 2, 3, 4, 5, 6, 0].map((d) => <button key={d} type="button" aria-pressed={days.includes(d)} onClick={() => setDays(slot ? [d] : days.includes(d) ? days.filter((x) => x !== d) : [...days, d])} className={cn('rounded-lg px-3 py-1.5 text-sm ring-1', days.includes(d) ? 'bg-brand text-white ring-brand' : 'ring-slate-300 hover:bg-slate-50', off.includes(d) && !days.includes(d) && 'text-slate-400')}>{DAY_NAMES[d]!.slice(0, 3)}</button>)}</div>
        </div>
        <DatePicker label="Starts from (optional)" value={f.effectiveFrom ?? ''} onChange={(d) => setF({ ...f, effectiveFrom: d })} />
        <DatePicker label="Ends on (optional)" value={f.effectiveTo ?? ''} min={f.effectiveFrom ?? undefined} onChange={(d) => setF({ ...f, effectiveTo: d })} />
      </div>
      <p className="mt-3 text-xs text-slate-500">The system checks clashes: the same class, the same teacher or the same room cannot be booked twice at overlapping times.</p>
    </Modal>
  );
}

/** One-date change: cancel, reschedule, substitute teacher, or add an extra class (future dates allowed). */
export function OverrideModal({ type, session, date, onClose }: { type: OverrideType; session?: ClassSession; date: string; onClose: () => void }) {
  const qc = useQueryClient(); const toast = useToast(); const { classes, subjects, teachers } = useLookups();
  const [f, setF] = useState({ date, classId: session?.classId ?? '', subjectId: session?.subjectId ?? '', staffId: type === 'SUBSTITUTE' ? '' : session?.staffId ?? '', startTime: session?.startTime ?? '18:00', endTime: session?.endTime ?? '19:00', room: session?.room ?? '', note: '' });
  const title = { CANCEL: 'Cancel class', RESCHEDULE: 'Reschedule class', SUBSTITUTE: 'Assign substitute teacher', EXTRA: 'Add extra class' }[type];
  const m = useMutation({
    mutationFn: () => scheduleApi.override({ type, date: f.date, slotId: session?.slotId ?? null, classId: f.classId, subjectId: f.subjectId || null, staffId: f.staffId || null, startTime: f.startTime, endTime: f.endTime, room: f.room || undefined, note: f.note || undefined }),
    onSuccess: () => { invalidateSchedule(qc); toast.success(`${title}: saved for ${fmtDate(f.date)}`); onClose(); },
    onError: (e) => toast.error(apiErrorMessage(e)),
  });
  const timesOk = toMinutes(f.endTime) !== null && toMinutes(f.startTime) !== null && toMinutes(f.endTime)! > toMinutes(f.startTime)!;
  const valid = type === 'CANCEL' ? true : type === 'SUBSTITUTE' ? !!f.staffId : type === 'EXTRA' ? !!f.classId && timesOk : timesOk;
  return (
    <Modal open onClose={onClose} title={title} size="md" footer={<><Button variant="secondary" onClick={onClose}>Close</Button><Button variant={type === 'CANCEL' ? 'danger' : 'primary'} disabled={!valid} loading={m.isPending} onClick={() => m.mutate()}>{title}</Button></>}>
      {session && <p className="mb-3 rounded-lg bg-slate-50 p-3 text-sm"><b>{session.className}</b>{session.subjectName ? ` · ${session.subjectName}` : ''} · {fmtDate(session.date)} · {fmtRange(session.startTime, session.endTime)}{session.staffName ? ` · ${session.staffName}` : ''}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        {type === 'EXTRA' && <>
          <div className="sm:col-span-2"><DatePicker label="Date" value={f.date} min={toISODate()} onChange={(d) => setF({ ...f, date: d })} /></div>
          <Select label="Class" required placeholder="Select" value={f.classId} onChange={(e) => setF({ ...f, classId: e.target.value, subjectId: '' })} options={classes.map((c) => ({ value: c.id, label: c.name }))} />
          <Select label="Subject" placeholder="General" value={f.subjectId} onChange={(e) => setF({ ...f, subjectId: e.target.value })} options={subjects.filter((s) => s.classId === f.classId).map((s) => ({ value: s.id, label: s.name }))} />
        </>}
        {(type === 'EXTRA' || type === 'SUBSTITUTE') && <Select label={type === 'SUBSTITUTE' ? 'Substitute teacher' : 'Teacher'} required={type === 'SUBSTITUTE'} wrapClass={type === 'SUBSTITUTE' ? 'sm:col-span-2' : ''} placeholder="Select" value={f.staffId} onChange={(e) => setF({ ...f, staffId: e.target.value })} options={teachers.filter((t) => t.id !== session?.staffId).map((t) => ({ value: t.id, label: `${t.name} · ${t.designation}` }))} />}
        {(type === 'EXTRA' || type === 'RESCHEDULE') && <>
          <Input label="Start time" type="time" value={f.startTime} onChange={(e) => setF({ ...f, startTime: e.target.value })} />
          <Input label="End time" type="time" value={f.endTime} onChange={(e) => setF({ ...f, endTime: e.target.value })} error={!timesOk ? 'Must be after start' : undefined} />
          <Input label="Room" maxLength={30} value={f.room} onChange={(e) => setF({ ...f, room: e.target.value })} />
        </>}
        <Textarea label={type === 'CANCEL' ? 'Reason' : 'Note (optional)'} wrapClass="sm:col-span-2" maxLength={200} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder={type === 'CANCEL' ? 'e.g. Teacher on exam duty' : ''} />
      </div>
      <p className="mt-3 text-xs text-slate-500">This changes only {fmtDate(f.date)}. The weekly timetable stays the same. Every change is saved in the audit log.</p>
    </Modal>
  );
}
