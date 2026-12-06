import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LogIn, LogOut, Plane, FileText, ClipboardCheck, Clock, CalendarX, FilePen } from 'lucide-react';
import { SessionAttendanceModal } from '@/features/schedule/SessionAttendanceModal';
import { WardenContacts } from '@/components/hostel/WardenContacts';
import { fmtRange, fmtTime, nowHHmm, toMinutes, fmtDuration } from '@/lib/time';
import { meApi } from '@/api/me';
import { useAuth } from '@/auth/AuthProvider';
import { Badge, Button, Card, DataTable, DatePicker, EmptyState, ErrorState, Input, Modal, PageHeader, Select, Spinner, StatCard, Textarea, useToast } from '@/components/ui';
import { fmtDate, fmtDateTime, money, titleCase, toISODate } from '@/lib/format';
import { apiErrorMessage } from '@/lib/http';
import type { ClassSession, LeaveType, StaffAttendanceStatus } from '@/types';
import { MonthCalendar, ATT_STYLE } from '@/features/staff/MonthCalendar';

/** Employee self-service: check in/out, own attendance, leave, payslips. */
export function MyWorkspacePage() {
  const { user, hasModule, readOnly } = useAuth(); const qc = useQueryClient(); const toast = useToast();
  const [month, setMonth] = useState(toISODate().slice(0, 7));
  const [applying, setApplying] = useState(false);
  const [correcting, setCorrecting] = useState(false);
  const [att, setAtt] = useState<ClassSession | null>(null);
  const { data, isLoading, error } = useQuery({ queryKey: ['me', month], queryFn: () => meApi.workspace(month) });
  const inv = () => { qc.invalidateQueries({ queryKey: ['me'] }); qc.invalidateQueries({ queryKey: ['staffAtt'] }); };
  const inM = useMutation({ mutationFn: meApi.checkIn, onSuccess: () => { inv(); toast.success('Checked in. Have a good day!'); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  const outM = useMutation({ mutationFn: meApi.checkOut, onSuccess: () => { inv(); toast.success('Checked out'); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  const cancelReq = useMutation({ mutationFn: (id: string) => meApi.cancelRequest(id), onSuccess: () => { inv(); toast.success('Request withdrawn'); } });
  const cancel = useMutation({ mutationFn: (id: string) => meApi.cancelLeave(id), onSuccess: () => { inv(); toast.success('Leave request cancelled'); } });
  if (isLoading) return <Spinner />;
  if (error || !data) return <ErrorState message={apiErrorMessage(error)} />;
  if (!data.staff) return <EmptyState title="No staff profile linked" message={`Your login (${user?.email}) is not linked to a staff record. Ask your administrator to add you under Staff & Teachers with this email.`} />;
  const t = data.today; const mo = data.month;
  const shift = data.staff.shift ?? user?.institution?.settings.defaultShift;
  const today = toISODate(); const nowM = toMinutes(nowHHmm())!;
  const todaySessions = (data.sessions ?? []).filter((s) => s.date === today);
  const upcoming = (data.sessions ?? []).filter((s) => s.date > today && s.status !== 'CANCELLED');
  return (
    <div className="space-y-5">
      <PageHeader title={`Hi, ${data.staff.name.split(' ')[0]}`} subtitle={`${data.staff.designation} · ${data.staff.employeeCode}`} actions={<><Button variant="secondary" disabled={readOnly} onClick={() => setCorrecting(true)}><FilePen className="h-4 w-4" />Request correction</Button><Button variant="secondary" disabled={readOnly} onClick={() => setApplying(true)}><Plane className="h-4 w-4" />Apply for leave</Button></>} />
      {t.holiday && <p className="flex items-center gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-700"><CalendarX className="h-4 w-4" />Today is a holiday: <b>{t.holiday}</b></p>}
      <Card className="p-5">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex-1">
            <p className="text-sm text-slate-500">Today, {fmtDate(toISODate())}</p>
            <p className="text-lg font-semibold">{t.status ? ATT_STYLE[t.status].label : 'Not marked yet'}{t.checkIn ? ` · in ${fmtTime(t.checkIn)}` : ''}{t.checkOut ? ` · out ${fmtTime(t.checkOut)}` : ''}</p>
            <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">{shift && <span className="flex items-center gap-1"><Clock className="h-3 w-3" />Shift {fmtRange(shift.start, shift.end)} · {shift.graceMinutes} min grace</span>}{!!t.lateMinutes && <Badge tone="yellow">{t.lateMinutes} min late</Badge>}{t.checkIn && t.checkOut && <span>Worked {fmtDuration(toMinutes(t.checkOut)! - toMinutes(t.checkIn)!)}</span>}</p>
          </div>
          {t.canSelfMark && !readOnly && (!t.checkIn
            ? <Button loading={inM.isPending} onClick={() => inM.mutate()} disabled={t.status === 'LEAVE'}><LogIn className="h-4 w-4" />Check in</Button>
            : !t.checkOut && <Button variant="secondary" loading={outM.isPending} onClick={() => outM.mutate()}><LogOut className="h-4 w-4" />Check out</Button>)}
          {!t.canSelfMark && <span className="text-xs text-slate-500">Attendance is marked by your administrator.</span>}
        </div>
      </Card>
      <WardenContacts />
      {(data.sessions ?? []).length > 0 && (
        <Card title="My classes">
          <div className="grid gap-4 p-4 lg:grid-cols-2">
            <div>
              <p className="mb-2 text-xs font-semibold uppercase text-slate-500">Today</p>
              {!todaySessions.length ? <p className="text-sm text-slate-500">No classes today.</p> : <ul className="space-y-2">{todaySessions.map((s) => {
                const started = nowM >= toMinutes(s.startTime)! - 15;
                return (
                  <li key={s.key} className="flex items-center gap-3 rounded-lg border border-slate-200 p-2.5">
                    <div className="w-24 text-sm font-semibold">{fmtTime(s.startTime)}<p className="text-xs font-normal text-slate-500">to {fmtTime(s.endTime)}</p></div>
                    <div className="flex-1 text-sm"><p className={s.status === 'CANCELLED' ? 'line-through' : 'font-medium'}>{s.className}{s.subjectName ? ` · ${s.subjectName}` : ''}</p><p className="text-xs text-slate-500">{s.room ?? ''}{s.substitute ? ' · you are substituting' : ''}{s.note ? ` · ${s.note}` : ''}</p></div>
                    {s.status === 'CANCELLED' ? <Badge tone="red">Cancelled</Badge> : s.conducted ? <Button size="sm" variant="secondary" onClick={() => setAtt(s)}>{s.conducted.present}/{s.conducted.total} · Edit</Button> : <Button size="sm" disabled={!started || readOnly} title={started ? '' : 'Opens 15 minutes before class'} onClick={() => setAtt(s)}><ClipboardCheck className="h-3.5 w-3.5" />Take attendance</Button>}
                  </li>
                );
              })}</ul>}
            </div>
            <div>
              <p className="mb-2 text-xs font-semibold uppercase text-slate-500">Next 7 days</p>
              {!upcoming.length ? <p className="text-sm text-slate-500">Nothing scheduled.</p> : <ul className="max-h-64 space-y-1 overflow-y-auto text-sm">{upcoming.map((s) => <li key={s.key} className="flex justify-between gap-2 rounded px-2 py-1.5 odd:bg-slate-50"><span>{fmtDate(s.date)} · {fmtRange(s.startTime, s.endTime)}</span><span className="text-right text-slate-600">{s.className}{s.subjectName ? ` · ${s.subjectName}` : ''}{s.status !== 'SCHEDULED' && <Badge tone={s.status === 'EXTRA' ? 'purple' : 'yellow'}> {s.status === 'EXTRA' ? 'Extra' : 'Changed'}</Badge>}</span></li>)}</ul>}
            </div>
          </div>
        </Card>
      )}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
        <StatCard label="Present (month)" value={mo?.present ?? 0} tone="green" />
        <StatCard label="Late" value={mo?.late ?? 0} tone="yellow" />
        <StatCard label="Absent" value={mo?.absent ?? 0} tone="red" />
        <StatCard label="Casual leave left" value={data.staff.leaveBalance?.CASUAL ?? 0} />
        <StatCard label="Sick leave left" value={data.staff.leaveBalance?.SICK ?? 0} />
        <StatCard label="Earned leave left" value={data.staff.leaveBalance?.EARNED ?? 0} />
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title={<span>My attendance <input type="month" aria-label="Month" className="input ml-2 inline-block w-40 py-1" value={month} max={toISODate().slice(0, 7)} onChange={(e) => setMonth(e.target.value)} /></span>}>
          <div className="p-4">{mo && <MonthCalendar month={month} days={mo.days} />}</div>
        </Card>
        <Card title="My leave requests">
          <DataTable rows={data.leaves} rowKey={(l) => l.id} empty={<p className="p-6 text-center text-sm text-slate-500">No leave requests</p>} columns={[
            { header: 'Leave', cell: (l) => <div><p>{titleCase(l.type)} · {l.days}d</p><p className="text-xs text-slate-500">{fmtDate(l.fromDate)} - {fmtDate(l.toDate)}</p></div> },
            { header: 'Status', cell: (l) => <div><Badge tone={l.status === 'APPROVED' ? 'green' : l.status === 'PENDING' ? 'yellow' : 'red'}>{titleCase(l.status)}</Badge>{l.decisionNote && <p className="text-[11px] text-slate-500">{l.decisionNote}</p>}</div> },
            { header: '', align: 'right', cell: (l) => l.status === 'PENDING' && <Button size="sm" variant="ghost" onClick={() => cancel.mutate(l.id)}>Cancel</Button> },
          ]} />
        </Card>
      </div>
      {(data.requests ?? []).length > 0 && (
        <Card title="My attendance correction requests">
          <DataTable rows={data.requests} rowKey={(r) => r.id} columns={[
            { header: 'Date', cell: (r) => fmtDate(r.date) },
            { header: 'Requested', cell: (r) => <span>{ATT_STYLE[r.requestedStatus].label}{r.checkIn ? ` · ${fmtTime(r.checkIn)}` : ''}{r.checkOut ? ` - ${fmtTime(r.checkOut)}` : ''}</span> },
            { header: 'Reason', cell: (r) => <span className="text-xs">{r.reason}</span> },
            { header: 'Status', cell: (r) => <div><Badge tone={r.status === 'APPROVED' ? 'green' : r.status === 'PENDING' ? 'yellow' : 'red'}>{titleCase(r.status)}</Badge>{r.decisionNote && <p className="text-[11px] text-slate-500">{r.decisionNote}</p>}</div> },
            { header: '', align: 'right', cell: (r) => r.status === 'PENDING' && <Button size="sm" variant="ghost" onClick={() => cancelReq.mutate(r.id)}>Withdraw</Button> },
          ]} />
        </Card>
      )}
      {hasModule('PAYROLL') && (
        <Card title="My payslips">
          <DataTable rows={data.payslips} rowKey={(p) => p.id} empty={<p className="p-6 text-center text-sm text-slate-500">No payslips yet</p>} columns={[
            { header: 'Month', cell: (p) => p.month }, { header: 'Payable days', cell: (p) => `${p.payableDays} / ${p.workingDays}` },
            { header: 'Net pay', align: 'right', cell: (p) => <b>{money(p.net)}</b> },
            { header: 'Status', cell: (p) => <Badge tone={p.status === 'PAID' ? 'green' : 'blue'}>{p.status === 'PAID' ? `Paid ${fmtDate(p.paidOn)}` : 'Processing'}</Badge> },
            { header: '', align: 'right', cell: (p) => <Link to={`/app/me/payslips/${p.id}`}><Button size="sm" variant="ghost"><FileText className="h-3.5 w-3.5" />View</Button></Link> },
          ]} />
        </Card>
      )}
      {applying && <ApplyLeaveModal onClose={() => setApplying(false)} onDone={inv} />}
      {correcting && <CorrectionModal onClose={() => setCorrecting(false)} onDone={inv} />}
      {att && <SessionAttendanceModal session={att} onClose={() => setAtt(null)} />}
      <p className="text-center text-xs text-slate-400">Last updated {fmtDateTime(new Date().toISOString())}</p>
    </div>
  );
}

function ApplyLeaveModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [f, setF] = useState<{ type: LeaveType; fromDate: string; toDate: string; reason: string }>({ type: 'CASUAL', fromDate: toISODate(), toDate: toISODate(), reason: '' });
  const m = useMutation({ mutationFn: () => meApi.applyLeave({ ...f, reason: f.reason.trim() }), onSuccess: () => { onDone(); toast.success('Leave request sent for approval'); onClose(); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  return (
    <Modal open onClose={onClose} title="Apply for leave" size="sm" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button disabled={!f.reason.trim() || f.toDate < f.fromDate} loading={m.isPending} onClick={() => m.mutate()}>Send request</Button></>}>
      <div className="space-y-3">
        <Select label="Type" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as LeaveType })} options={[{ value: 'CASUAL', label: 'Casual leave' }, { value: 'SICK', label: 'Sick leave' }, { value: 'EARNED', label: 'Earned leave' }, { value: 'UNPAID', label: 'Unpaid leave (loss of pay)' }]} />
        <div className="grid grid-cols-2 gap-3"><DatePicker label="From" value={f.fromDate} onChange={(d) => setF({ ...f, fromDate: d, toDate: d > f.toDate ? d : f.toDate })} /><DatePicker label="To" min={f.fromDate} value={f.toDate} onChange={(d) => setF({ ...f, toDate: d })} /></div>
        <Textarea label="Reason" required maxLength={300} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} />
      </div>
    </Modal>
  );
}

function CorrectionModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const minD = (() => { const d = new Date(); d.setDate(d.getDate() - 30); return toISODate(d); })();
  const [f, setF] = useState<{ date: string; requestedStatus: StaffAttendanceStatus; checkIn: string; checkOut: string; reason: string }>({ date: toISODate(), requestedStatus: 'PRESENT', checkIn: '', checkOut: '', reason: '' });
  const timed = f.requestedStatus === 'PRESENT' || f.requestedStatus === 'LATE' || f.requestedStatus === 'HALF_DAY';
  const badTimes = !!f.checkIn && !!f.checkOut && toMinutes(f.checkOut)! <= toMinutes(f.checkIn)!;
  const m = useMutation({ mutationFn: () => meApi.requestCorrection({ date: f.date, requestedStatus: f.requestedStatus, checkIn: timed && f.checkIn ? f.checkIn : undefined, checkOut: timed && f.checkOut ? f.checkOut : undefined, reason: f.reason.trim() }), onSuccess: () => { onDone(); toast.success('Correction request sent to your administrator'); onClose(); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  return (
    <Modal open onClose={onClose} title="Request attendance correction" size="sm" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button disabled={!f.reason.trim() || badTimes} loading={m.isPending} onClick={() => m.mutate()}>Send request</Button></>}>
      <div className="space-y-3">
        <DatePicker label="Date" value={f.date} min={minD} max={toISODate()} onChange={(d) => setF({ ...f, date: d })} hint="Up to 30 days back" />
        <Select label="Correct status" value={f.requestedStatus} onChange={(e) => setF({ ...f, requestedStatus: e.target.value as StaffAttendanceStatus })} options={[{ value: 'PRESENT', label: 'Present' }, { value: 'LATE', label: 'Late' }, { value: 'HALF_DAY', label: 'Half day' }, { value: 'ABSENT', label: 'Absent' }]} />
        {timed && <div className="grid grid-cols-2 gap-3"><Input label="Check in" type="time" value={f.checkIn} onChange={(e) => setF({ ...f, checkIn: e.target.value })} /><Input label="Check out" type="time" value={f.checkOut} onChange={(e) => setF({ ...f, checkOut: e.target.value })} error={badTimes ? 'Must be after check in' : undefined} /></div>}
        <Textarea label="Reason" required maxLength={300} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} placeholder="e.g. Forgot to check in, was in class from 8:30" />
      </div>
    </Modal>
  );
}
