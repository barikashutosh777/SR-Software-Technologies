import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, KeyRound, Pencil, Plus, Trash2, X, Copy } from 'lucide-react';
import { staffApi } from '@/api/staff';
import { payrollApi } from '@/api/payroll';
import { academicApi } from '@/api/academic';
import { useAuth } from '@/auth/AuthProvider';
import { fmtRange } from '@/lib/time';
import { ContactButtons } from '@/components/ContactButtons';
import { displayPhone } from '@/lib/contact';
import { Badge, Button, Card, ConfirmDialog, DataTable, ErrorState, Modal, Select, Spinner, StatCard, Tabs, statusTone, useToast } from '@/components/ui';
import { Avatar } from '@/components/Logo';
import { P } from '@/lib/permissions';
import { fmtDate, money, titleCase, toISODate } from '@/lib/format';
import { apiErrorMessage } from '@/lib/http';
import type { Role } from '@/types';
import { StaffFormModal } from './StaffFormModal';
import { MonthCalendar } from './MonthCalendar';

type Tab = 'profile' | 'attendance' | 'salary';

export function StaffDetailPage() {
  const { id = '' } = useParams();
  const { can, hasModule } = useAuth(); const qc = useQueryClient(); const toast = useToast(); const nav = useNavigate();
  const [tab, setTab] = useState<Tab>('profile');
  const [edit, setEdit] = useState(false); const [del, setDel] = useState(false); const [invite, setInvite] = useState(false);
  const [month, setMonth] = useState(toISODate().slice(0, 7));
  const { data: s, isLoading, error } = useQuery({ queryKey: ['staffOne', id], queryFn: () => staffApi.get(id) });
  const { data: summary } = useQuery({ queryKey: ['staffMonth', month], queryFn: () => staffApi.monthSummary(month), enabled: tab === 'attendance' && can(P.STAFF_ATTENDANCE) });
  const { data: slips } = useQuery({ queryKey: ['staffSlips', id], queryFn: () => payrollApi.history(id), enabled: tab === 'salary' });
  const remove = useMutation({ mutationFn: () => staffApi.remove(id), onSuccess: () => { qc.invalidateQueries({ queryKey: ['staff'] }); toast.success('Deleted'); nav('/app/staff'); }, onError: (e) => { toast.error(apiErrorMessage(e)); setDel(false); } });
  if (isLoading) return <Spinner />;
  if (error || !s) return <ErrorState message={apiErrorMessage(error, 'Staff not found')} />;
  const mine = summary?.find((x) => x.staffId === s.id);
  return (
    <div>
      <Link to="/app/staff" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-brand"><ArrowLeft className="h-4 w-4" />Staff</Link>
      <Card className="mb-5 p-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-center">
          <Avatar name={s.name} size="lg" />
          <div className="flex-1">
            <div className="flex flex-wrap items-center gap-2"><h1 className="text-xl font-bold">{s.name}</h1><Badge tone={statusTone(s.status)}>{titleCase(s.status)}</Badge></div>
            <p className="text-sm text-slate-500">{s.employeeCode} · {s.designation} · {s.staffType === 'TEACHING' ? 'Teacher' : 'Non-teaching'} · joined {fmtDate(s.joiningDate)} · shift {s.shift ? `${fmtRange(s.shift.start, s.shift.end)} (custom)` : 'institution default'}</p>
            <p className="text-xs text-slate-500">{displayPhone(s.phone)} · {s.email}{s.loginRoles ? ` · login: ${s.loginRoles.join(', ').toLowerCase()}` : ''}</p>
            <ContactButtons className="no-print mt-2" phone={s.phone} name={s.name} />
          </div>
          {can(P.STAFF_MANAGE) && <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setInvite(true)}><KeyRound className="h-4 w-4" />{s.loginStatus === 'NONE' ? 'Give login' : 'Login & role'}</Button>
            <Button variant="secondary" onClick={() => setEdit(true)}><Pencil className="h-4 w-4" />Edit</Button>
            <Button variant="ghost" className="text-red-600" onClick={() => setDel(true)} aria-label="Delete"><Trash2 className="h-4 w-4" /></Button>
          </div>}
        </div>
      </Card>
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'profile', label: 'Profile & classes' }, ...(can(P.STAFF_ATTENDANCE) ? [{ value: 'attendance' as Tab, label: 'Attendance' }] : []), ...(hasModule('PAYROLL') && can(P.PAYROLL_VIEW) ? [{ value: 'salary' as Tab, label: 'Salary & payslips' }] : [])]} />
      {tab === 'profile' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Details"><dl className="grid grid-cols-2 gap-3 p-4 text-sm">{[['Gender', titleCase(s.gender)], ['Qualification', s.qualification || '-'], ['Address', s.address || '-'], ['Emergency contact', s.emergencyContact || '-'], ['Casual leave left', s.leaveBalance?.CASUAL ?? 0], ['Sick leave left', s.leaveBalance?.SICK ?? 0], ['Earned leave left', s.leaveBalance?.EARNED ?? 0]].map(([k, v]) => <div key={String(k)}><dt className="text-xs text-slate-500">{k}</dt><dd>{v}</dd></div>)}</dl></Card>
          {s.staffType === 'TEACHING' && hasModule('STUDENTS') && <Assignments staffId={s.id} assignments={s.assignments} canEdit={can(P.STAFF_MANAGE)} />}
        </div>
      )}
      {tab === 'attendance' && (
        <Card title={<span>Attendance <input type="month" aria-label="Month" className="input ml-2 inline-block w-40 py-1" value={month} max={toISODate().slice(0, 7)} onChange={(e) => setMonth(e.target.value)} /></span>}>
          {mine ? <div className="p-4">
            <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-6"><StatCard label="Present" value={mine.present} tone="green" /><StatCard label="Late" value={mine.late ?? 0} tone="yellow" /><StatCard label="Half day" value={mine.halfDay} tone="yellow" /><StatCard label="Leave" value={mine.leave} /><StatCard label="Absent" value={mine.absent} tone="red" /><StatCard label="Not marked" value={mine.unmarked} /></div>
            <MonthCalendar month={month} days={mine.days} />
          </div> : <Spinner />}
        </Card>
      )}
      {tab === 'salary' && (
        <div className="space-y-4">
          <Card title="Salary structure (per month)">
            <div className="grid gap-4 p-4 text-sm md:grid-cols-3">
              <div><p className="text-xs text-slate-500">Basic</p><p className="text-lg font-semibold">{money(s.salary.basic)}</p></div>
              <div><p className="text-xs text-slate-500">Allowances</p>{s.salary.allowances.map((a) => <p key={a.name}>{a.name}: {money(a.amount)}</p>)}</div>
              <div><p className="text-xs text-slate-500">Deductions</p>{s.salary.deductions.map((a) => <p key={a.name}>{a.name}: {money(a.amount)}</p>)}{!s.salary.deductions.length && '-'}</div>
            </div>
          </Card>
          <Card title="Salary history">
            <DataTable rows={slips} loading={!slips} rowKey={(p) => p.id} onRowClick={(p) => nav(`/app/payroll/payslips/${p.id}`)} empty={<p className="p-6 text-center text-sm text-slate-500">No payslips yet</p>} columns={[
              { header: 'Month', cell: (p) => p.month }, { header: 'Payable days', cell: (p) => `${p.payableDays} / ${p.workingDays}` },
              { header: 'Gross', align: 'right', cell: (p) => money(p.gross + p.bonus) }, { header: 'Deductions', align: 'right', cell: (p) => money(p.totalDeductions) },
              { header: 'Net', align: 'right', cell: (p) => <b>{money(p.net)}</b> }, { header: 'Status', cell: (p) => <Badge tone={p.status === 'PAID' ? 'green' : p.status === 'FINALIZED' ? 'blue' : 'yellow'}>{p.status}</Badge> },
              { header: 'Paid on', cell: (p) => fmtDate(p.paidOn) },
            ]} />
          </Card>
        </div>
      )}
      {edit && <StaffFormModal staff={s} onClose={() => setEdit(false)} />}
      {invite && <InviteModal staffId={s.id} name={s.name} current={s.loginRoles} onClose={() => setInvite(false)} />}
      <ConfirmDialog open={del} title="Delete staff" message="Staff with attendance or salary history cannot be deleted. Mark them as Resigned instead so history is kept." loading={remove.isPending} onClose={() => setDel(false)} onConfirm={() => remove.mutate()} />
    </div>
  );
}

function Assignments({ staffId, assignments, canEdit }: { staffId: string; assignments: { id: string; classId: string; className?: string; subjectName?: string }[]; canEdit: boolean }) {
  const qc = useQueryClient(); const toast = useToast();
  const { data: classes } = useQuery({ queryKey: ['classes'], queryFn: academicApi.classes });
  const { data: subjects } = useQuery({ queryKey: ['subjects'], queryFn: academicApi.subjects });
  const [a, setA] = useState({ classId: '', subjectId: '' });
  const inv = () => { qc.invalidateQueries({ queryKey: ['staffOne', staffId] }); qc.invalidateQueries({ queryKey: ['staff'] }); };
  const add = useMutation({ mutationFn: () => staffApi.addAssignment(staffId, { classId: a.classId, subjectId: a.subjectId || null }), onSuccess: () => { inv(); setA({ classId: '', subjectId: '' }); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  const rm = useMutation({ mutationFn: (aid: string) => staffApi.removeAssignment(staffId, aid), onSuccess: inv });
  return (
    <Card title="Classes taught">
      <ul className="space-y-1.5 p-4">
        {assignments.map((x) => <li key={x.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm">{x.className}{x.subjectName ? ` · ${x.subjectName}` : ' · All subjects'}{canEdit && <button aria-label="Remove" onClick={() => rm.mutate(x.id)} className="text-slate-400 hover:text-red-600"><X className="h-4 w-4" /></button>}</li>)}
        {!assignments.length && <li className="text-sm text-slate-400">No classes assigned. The teacher sees all students.</li>}
      </ul>
      {canEdit && <div className="flex flex-wrap items-end gap-2 border-t border-slate-100 p-4">
        <Select label="Class" wrapClass="flex-1" placeholder="Select" options={(classes ?? []).map((c) => ({ value: c.id, label: c.name }))} value={a.classId} onChange={(e) => setA({ classId: e.target.value, subjectId: '' })} />
        <Select label="Subject" wrapClass="flex-1" placeholder="All subjects" options={(subjects ?? []).filter((s) => s.classId === a.classId).map((s) => ({ value: s.id, label: s.name }))} value={a.subjectId} onChange={(e) => setA({ ...a, subjectId: e.target.value })} />
        <Button disabled={!a.classId} loading={add.isPending} onClick={() => add.mutate()}><Plus className="h-4 w-4" />Assign</Button>
      </div>}
    </Card>
  );
}

const ROLE_OPTS: { value: Role; label: string; desc: string }[] = [
  { value: 'STAFF', label: 'Employee', desc: 'Own attendance, leave and payslips only' },
  { value: 'TEACHER', label: 'Teacher', desc: 'Students of assigned classes, student attendance' },
  { value: 'ACCOUNTANT', label: 'Accountant', desc: 'Fees, payments, payroll, expenses, reports' },
  { value: 'WARDEN', label: 'Warden', desc: 'Hostel management' },
  { value: 'INSTITUTION_ADMIN', label: 'Admin', desc: 'Full access to everything' },
];
function InviteModal({ staffId, name, current, onClose }: { staffId: string; name: string; current?: Role[]; onClose: () => void }) {
  const qc = useQueryClient(); const toast = useToast();
  const [roles, setRoles] = useState<Role[]>(current?.length ? current : ['STAFF']);
  const [link, setLink] = useState<string | null>(null);
  const m = useMutation({ mutationFn: () => staffApi.invite(staffId, roles), onSuccess: (r) => { qc.invalidateQueries({ queryKey: ['staffOne', staffId] }); toast.success(r.message); setLink(r.link ?? null); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  return (
    <Modal open onClose={onClose} title={`Login access for ${name}`} size="md" footer={link ? <Button onClick={onClose}>Done</Button> : <><Button variant="secondary" onClick={onClose}>Cancel</Button><Button disabled={!roles.length} loading={m.isPending} onClick={() => m.mutate()}>Save & send invite</Button></>}>
      {link ? (<><p className="text-sm text-slate-600">Share this activation link with {name}:</p><div className="mt-3 flex items-center gap-2 rounded-lg bg-slate-50 p-3"><p className="flex-1 break-all font-mono text-xs">{link}</p><Button size="sm" variant="secondary" onClick={() => { navigator.clipboard?.writeText(link); toast.success('Copied'); }}><Copy className="h-3.5 w-3.5" /></Button></div></>) : (
        <div className="space-y-1">{ROLE_OPTS.map((r) => <label key={r.value} className="flex items-start gap-2 rounded-lg p-2 text-sm hover:bg-slate-50"><input type="checkbox" className="mt-1" checked={roles.includes(r.value)} onChange={(e) => setRoles(e.target.checked ? [...roles, r.value] : roles.filter((x) => x !== r.value))} /><span><b>{r.label}</b><span className="block text-xs text-slate-500">{r.desc}</span></span></label>)}</div>
      )}
    </Modal>
  );
}
