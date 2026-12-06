import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCheck } from 'lucide-react';
import { scheduleApi } from '@/api/schedule';
import { Button, Modal, Spinner, useToast } from '@/components/ui';
import { fmtDate, toISODate } from '@/lib/format';
import { fmtDuration, fmtRange, nowHHmm, toMinutes } from '@/lib/time';
import { apiErrorMessage } from '@/lib/http';
import { cn } from '@/lib/utils';
import type { ClassSession, StudentAttendanceStatus } from '@/types';

const OPTS: { v: StudentAttendanceStatus; label: string; cls: string }[] = [
  { v: 'PRESENT', label: 'Present', cls: 'bg-green-500 text-white' }, { v: 'LATE', label: 'Late', cls: 'bg-orange-500 text-white' },
  { v: 'ABSENT', label: 'Absent', cls: 'bg-red-500 text-white' }, { v: 'LEAVE', label: 'Leave', cls: 'bg-blue-500 text-white' },
];

/** Period-wise attendance for one class session. Also fills the daily register when it is empty. */
export function SessionAttendanceModal({ session, onClose }: { session: ClassSession; onClose: () => void }) {
  const qc = useQueryClient(); const toast = useToast();
  const { data, isLoading } = useQuery({ queryKey: ['sessionAtt', session.key], queryFn: () => scheduleApi.sessionAttendance(session.key) });
  const [marks, setMarks] = useState<Record<string, StudentAttendanceStatus | null>>({});
  const [startedAt, setStartedAt] = useState(session.conducted?.at ?? (session.date === toISODate() ? (toMinutes(nowHHmm())! > toMinutes(session.startTime)! && toMinutes(nowHHmm())! < toMinutes(session.endTime)! ? nowHHmm() : session.startTime) : session.startTime));
  useEffect(() => { if (data) setMarks(Object.fromEntries(data.rows.map((r) => [r.studentId, r.status]))); }, [data]);
  const save = useMutation({
    mutationFn: () => scheduleApi.saveSessionAttendance(session.key, { startedAt, rows: (data?.rows ?? []).map((r) => ({ studentId: r.studentId, status: marks[r.studentId] ?? null })) }),
    onSuccess: () => { ['sessions', 'sessionAtt', 'studentAtt', 'trackSheet', 'me', 'dashboard'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })); toast.success('Class attendance saved'); onClose(); },
    onError: (e) => toast.error(apiErrorMessage(e)),
  });
  const present = Object.values(marks).filter((v) => v === 'PRESENT' || v === 'LATE').length;
  const late = Math.max(0, (toMinutes(startedAt) ?? 0) - (toMinutes(session.startTime) ?? 0));
  return (
    <Modal open onClose={onClose} size="lg" title={`${session.className}${session.subjectName ? ` · ${session.subjectName}` : ''}`}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={save.isPending} disabled={!data?.rows.length || !toMinutes(startedAt)} onClick={() => save.mutate()}>Save attendance ({present}/{data?.rows.length ?? 0})</Button></>}>
      <div className="mb-3 flex flex-wrap items-end gap-4 rounded-lg bg-slate-50 p-3 text-sm">
        <div><p className="text-xs text-slate-500">Date & time</p><p className="font-medium">{fmtDate(session.date)} · {fmtRange(session.startTime, session.endTime)}</p></div>
        <div><p className="text-xs text-slate-500">Teacher</p><p className="font-medium">{session.staffName ?? '-'}{session.substitute ? ' (substitute)' : ''}</p></div>
        <div><label className="text-xs text-slate-500" htmlFor="started">Class actually started at</label><input id="started" type="time" className="input w-32 py-1" value={startedAt} onChange={(e) => setStartedAt(e.target.value)} />{late > 0 && <p className="text-[11px] font-semibold text-orange-600">{fmtDuration(late)} after schedule</p>}</div>
        <div className="flex-1" />
        <Button size="sm" variant="secondary" onClick={() => setMarks(Object.fromEntries((data?.rows ?? []).map((r) => [r.studentId, marks[r.studentId] ?? 'PRESENT'])))}><CheckCheck className="h-3.5 w-3.5" />Rest present</Button>
      </div>
      {isLoading ? <Spinner /> : (
        <ul className="divide-y divide-slate-100">
          {data?.rows.map((r) => (
            <li key={r.studentId} className="flex flex-wrap items-center gap-3 py-2">
              <span className="w-8 text-xs text-slate-400">{r.rollNo ?? '-'}</span>
              <div className="min-w-[160px] flex-1"><p className="text-sm font-medium">{r.name}</p><p className="text-xs text-slate-500">{r.admissionNo}</p></div>
              <div className="flex gap-1" role="radiogroup" aria-label={`Attendance for ${r.name}`}>
                {OPTS.map((o) => <button key={o.v} role="radio" aria-checked={marks[r.studentId] === o.v} onClick={() => setMarks({ ...marks, [r.studentId]: marks[r.studentId] === o.v ? null : o.v })} className={cn('rounded-md px-2.5 py-1 text-xs font-semibold ring-1', marks[r.studentId] === o.v ? cn(o.cls, 'ring-transparent') : 'bg-white text-slate-600 ring-slate-200 hover:bg-slate-50')}>{o.label}</button>)}
              </div>
            </li>
          ))}
          {!data?.rows.length && <li className="py-6 text-center text-sm text-slate-500">No active students in this class.</li>}
        </ul>
      )}
    </Modal>
  );
}
