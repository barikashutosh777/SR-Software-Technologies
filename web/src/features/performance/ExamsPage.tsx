import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ClipboardList, Download, FilePlus2, Pencil, Save, Trash2, Trophy, UserX } from 'lucide-react';
import { examsApi, type ResultInput } from '@/api/performance';
import { academicApi } from '@/api/academic';
import { staffApi } from '@/api/staff';
import { useAuth } from '@/auth/AuthProvider';
import { ContactButtons } from '@/components/ContactButtons';
import { Badge, Button, Card, ConfirmDialog, DataTable, DatePicker, EmptyState, Input, Modal, PageHeader, Select, Spinner, Textarea, useToast } from '@/components/ui';
import { P } from '@/lib/permissions';
import { fmtDate, titleCase, toISODate } from '@/lib/format';
import { gradeOf, gradeTone, pctTone, GRADE_BANDS } from '@/lib/grade';
import { apiErrorMessage, apiFieldErrors } from '@/lib/http';
import { cn, exportCsv } from '@/lib/utils';
import { useIsPhone } from '@/lib/useMediaQuery';
import type { Assessment, AssessmentType } from '@/types';

const TYPES: AssessmentType[] = ['UNIT_TEST', 'WEEKLY_TEST', 'MONTHLY_TEST', 'MID_TERM', 'FINAL', 'MOCK', 'ASSIGNMENT', 'OTHER'];
const statusOf = (a: Assessment) => a.date > toISODate() ? { label: 'Upcoming', tone: 'blue' as const } : !a.stats?.entered ? { label: 'Marks pending', tone: 'yellow' as const } : a.stats.entered < a.stats.total ? { label: `${a.stats.entered}/${a.stats.total} entered`, tone: 'yellow' as const } : { label: 'Completed', tone: 'green' as const };
/** Teachers see only their assigned classes; admins see all. */
function useMyClasses() {
  const { can, user, hasModule } = useAuth();
  const { data: classes } = useQuery({ queryKey: ['classes'], queryFn: academicApi.classes });
  const scoped = !can(P.ACADEMIC_MANAGE) && !!user?.staffId && hasModule('STAFF');
  const { data: me } = useQuery({ queryKey: ['staffOne', user?.staffId], queryFn: () => staffApi.get(user!.staffId!), enabled: scoped });
  const ids = scoped && me?.assignments.length ? new Set(me.assignments.map((a) => a.classId)) : null;
  return (classes ?? []).filter((c) => !ids || ids.has(c.id));
}
const invalidate = (qc: ReturnType<typeof useQueryClient>) => ['assessments', 'assessmentResults', 'performance'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));

export function ExamsPage() {
  const { can } = useAuth(); const qc = useQueryClient(); const toast = useToast();
  const manage = can(P.EXAM_MANAGE);
  const classes = useMyClasses();
  const { data: subjects } = useQuery({ queryKey: ['subjects'], queryFn: academicApi.subjects });
  const [classId, setClassId] = useState(''); const [subjectId, setSubjectId] = useState(''); const [status, setStatus] = useState('');
  const { data, isLoading } = useQuery({ queryKey: ['assessments', classId, subjectId], queryFn: () => examsApi.list({ classId: classId || undefined, subjectId: subjectId || undefined }) });
  const [edit, setEdit] = useState<Partial<Assessment> | null>(null);
  const [marks, setMarks] = useState<Assessment | null>(null);
  const [del, setDel] = useState<Assessment | null>(null);
  const remove = useMutation({ mutationFn: (id: string) => examsApi.remove(id), onSuccess: () => { invalidate(qc); setDel(null); toast.success('Test deleted'); }, onError: (e) => { toast.error(apiErrorMessage(e)); setDel(null); } });
  const rows = (data ?? []).filter((a) => !status || statusOf(a).label.startsWith(status) || (status === 'Marks pending' && statusOf(a).label.includes('entered')));
  const pending = (data ?? []).filter((a) => a.date <= toISODate() && (a.stats?.entered ?? 0) < (a.stats?.total ?? 0)).length;

  return (
    <div>
      <PageHeader title="Tests & marks" subtitle="Create tests for any date, enter marks class-wise, and see ranks and results. Every student's progress is updated automatically."
        actions={manage && <Button onClick={() => setEdit({ classId: classId || undefined, subjectId: subjectId || undefined, type: 'UNIT_TEST', date: toISODate(), maxMarks: 25, passMarks: 9 })}><FilePlus2 className="h-4 w-4" />New test</Button>} />
      {pending > 0 && <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{pending} test{pending > 1 ? 's are' : ' is'} waiting for marks.</p>}
      <Card title={<div className="flex flex-wrap gap-2 font-normal">
        <Select aria-label="Class" value={classId} onChange={(e) => { setClassId(e.target.value); setSubjectId(''); }} placeholder="All classes" options={(classes ?? []).map((c) => ({ value: c.id, label: c.name }))} />
        <Select aria-label="Subject" value={subjectId} onChange={(e) => setSubjectId(e.target.value)} placeholder="All subjects" options={(subjects ?? []).filter((s) => (!classId || s.classId === classId) && classes.some((c) => c.id === s.classId)).map((s) => ({ value: s.id, label: classId ? s.name : `${s.name} (${classes?.find((c) => c.id === s.classId)?.name ?? ''})` }))} />
        <Select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} placeholder="Any status" options={[{ value: 'Upcoming', label: 'Upcoming' }, { value: 'Marks pending', label: 'Marks pending' }, { value: 'Completed', label: 'Completed' }]} />
      </div>}>
        <DataTable rows={rows} loading={isLoading} rowKey={(a) => a.id} onRowClick={(a) => a.date <= toISODate() && setMarks(a)} empty={<EmptyState icon={ClipboardList} title="No tests yet" message={manage ? 'Click "New test" to schedule one.' : undefined} />} columns={[
          { header: 'Date', mobile: 'row', cell: (a) => <div><p>{fmtDate(a.date)}</p>{a.date > toISODate() && <p className="text-[11px] text-blue-600">in {Math.round((new Date(a.date).getTime() - Date.now()) / 86_400_000) + 1} days</p>}</div> },
          { header: 'Test', mobile: 'title', cell: (a) => <div><p className="font-medium">{a.name}</p><p className="text-xs text-slate-500">{titleCase(a.type)}{a.createdBy ? ` · by ${a.createdBy}` : ''}</p></div> },
          { header: 'Class / subject', cell: (a) => <div><p>{a.className}{a.sectionName ? ` (${a.sectionName})` : ''}</p><p className="text-xs text-slate-500">{a.subjectName ?? 'General'}</p></div> },
          { header: 'Max / pass', cell: (a) => `${a.maxMarks} / ${a.passMarks}` },
          { header: 'Average', cell: (a) => a.stats?.entered ? <span className={cn('font-semibold', pctTone((a.stats.average / a.maxMarks) * 100))}>{a.stats.average} <span className="text-xs font-normal text-slate-400">({Math.round((a.stats.average / a.maxMarks) * 100)}%)</span></span> : '-' },
          { header: 'Pass %', cell: (a) => (a.stats?.entered ? `${a.stats.passPercent}%` : '-') },
          { header: 'Status', cell: (a) => <Badge tone={statusOf(a).tone}>{statusOf(a).label}</Badge> },
          { header: '', align: 'right', cell: (a) => <div className="flex justify-end gap-1">
            {a.date <= toISODate() && <Button size="sm" variant={a.stats?.entered ? 'secondary' : 'primary'} onClick={(e) => { e.stopPropagation(); setMarks(a); }}>{manage ? (a.stats?.entered ? 'Edit marks' : 'Enter marks') : 'View'}</Button>}
            {manage && <><Button size="sm" variant="ghost" aria-label="Edit test" onClick={(e) => { e.stopPropagation(); setEdit(a); }}><Pencil className="h-3.5 w-3.5" /></Button>
            <Button size="sm" variant="ghost" className="text-red-600" aria-label="Delete test" onClick={(e) => { e.stopPropagation(); setDel(a); }}><Trash2 className="h-3.5 w-3.5" /></Button></>}
          </div> },
        ]} />
      </Card>
      {edit && <TestFormModal test={edit} onClose={() => setEdit(null)} />}
      {marks && <MarksModal test={marks} readOnly={!manage} onClose={() => setMarks(null)} />}
      <ConfirmDialog open={!!del} title="Delete test" message={`Delete "${del?.name}" (${del?.className})? ${del?.stats?.entered ? `Marks of ${del.stats.entered} students will also be deleted. ` : ''}This is saved in the audit log.`} confirmText="Delete" loading={remove.isPending} onClose={() => setDel(null)} onConfirm={() => del && remove.mutate(del.id)} />
    </div>
  );
}

function TestFormModal({ test, onClose }: { test: Partial<Assessment>; onClose: () => void }) {
  const qc = useQueryClient(); const toast = useToast();
  const classes = useMyClasses();
  const { data: subjects } = useQuery({ queryKey: ['subjects'], queryFn: academicApi.subjects });
  const [f, setF] = useState<Partial<Assessment>>(test);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const cls = classes?.find((c) => c.id === f.classId);
  const save = useMutation({ mutationFn: () => examsApi.save(f), onSuccess: () => { invalidate(qc); toast.success(test.id ? 'Test updated' : 'Test created'); onClose(); }, onError: (e) => { setErrors(apiFieldErrors(e)); toast.error(apiErrorMessage(e)); } });
  const setMax = (v: number) => setF({ ...f, maxMarks: v, passMarks: f.passMarks === Math.round((f.maxMarks ?? 0) * 0.35) || !f.passMarks ? Math.round(v * 0.35) : f.passMarks });
  return (
    <Modal open onClose={onClose} title={test.id ? 'Edit test' : 'New test'} size="lg" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button disabled={!f.name?.trim() || !f.classId || !f.date || !f.maxMarks} loading={save.isPending} onClick={() => save.mutate()}>Save</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label="Test name" required maxLength={80} value={f.name ?? ''} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Unit Test 4, Weekly Test 12" error={errors.name} />
        <Select label="Type" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as AssessmentType })} options={TYPES.map((t) => ({ value: t, label: titleCase(t) }))} />
        <Select label="Class" required placeholder="Select" value={f.classId ?? ''} onChange={(e) => setF({ ...f, classId: e.target.value, subjectId: null, sectionId: null })} options={(classes ?? []).map((c) => ({ value: c.id, label: c.name }))} error={errors.classId} />
        <Select label="Section / batch" placeholder="Whole class" value={f.sectionId ?? ''} onChange={(e) => setF({ ...f, sectionId: e.target.value || null })} options={(cls?.sections ?? []).map((s) => ({ value: s.id, label: s.name }))} />
        <Select label="Subject" placeholder="General / all subjects" value={f.subjectId ?? ''} onChange={(e) => setF({ ...f, subjectId: e.target.value || null })} options={(subjects ?? []).filter((s) => s.classId === f.classId).map((s) => ({ value: s.id, label: s.name }))} error={errors.subjectId} />
        <DatePicker label="Test date" value={f.date ?? ''} onChange={(d) => setF({ ...f, date: d })} hint="Future dates allowed. Marks can be entered from this date." />
        <Input label="Maximum marks" type="number" min={1} max={1000} value={f.maxMarks ?? ''} onChange={(e) => setMax(Number(e.target.value))} error={errors.maxMarks} />
        <Input label="Pass marks" type="number" min={0} max={f.maxMarks} value={f.passMarks ?? ''} onChange={(e) => setF({ ...f, passMarks: Number(e.target.value) })} error={errors.passMarks} hint={f.maxMarks ? `${Math.round(((f.passMarks ?? 0) / f.maxMarks) * 100)}% of max` : undefined} />
        <Textarea label="Syllabus / notes (optional)" wrapClass="sm:col-span-2" maxLength={200} value={f.description ?? ''} onChange={(e) => setF({ ...f, description: e.target.value })} />
      </div>
    </Modal>
  );
}

type Draft = Record<string, { marks: string; absent: boolean; remark: string }>;

function MarksModal({ test, readOnly, onClose }: { test: Assessment; readOnly: boolean; onClose: () => void }) {
  const qc = useQueryClient(); const toast = useToast(); const { user } = useAuth();
  const { data, isLoading } = useQuery({ queryKey: ['assessmentResults', test.id], queryFn: () => examsApi.results(test.id) });
  const [d, setD] = useState<Draft>({});
  const [dirty, setDirty] = useState(false);
  const phone = useIsPhone();
  const inputs = useRef<Record<string, HTMLInputElement | null>>({});
  useEffect(() => { if (data) { setD(Object.fromEntries(data.rows.map((r) => [r.studentId, { marks: r.marks === null ? '' : String(r.marks), absent: r.absent, remark: r.remark ?? '' }]))); setDirty(false); } }, [data]);
  const a = data?.assessment ?? test;
  const invalid = (v: string) => v !== '' && (isNaN(Number(v)) || Number(v) < 0 || Number(v) > a.maxMarks || Math.round(Number(v) * 2) !== Number(v) * 2);
  const anyInvalid = Object.values(d).some((x) => !x.absent && invalid(x.marks));
  const save = useMutation({
    mutationFn: () => examsApi.saveResults(test.id, Object.entries(d).map(([studentId, x]): ResultInput => ({ studentId, marks: x.absent || x.marks === '' ? null : Number(x.marks), absent: x.absent, remark: x.remark.trim() || undefined }))),
    onSuccess: (r) => { qc.setQueryData(['assessmentResults', test.id], r); ['assessments', 'performance'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })); setDirty(false); toast.success('Marks saved. Ranks updated.'); },
    onError: (e) => toast.error(apiErrorMessage(e)),
  });
  const upd = (id: string, patch: Partial<Draft[string]>) => { setD({ ...d, [id]: { ...d[id]!, ...patch } }); setDirty(true); };
  const live = useMemo(() => {
    const vals = Object.values(d).filter((x) => !x.absent && x.marks !== '' && !invalid(x.marks)).map((x) => Number(x.marks));
    return { n: vals.length, avg: vals.length ? Math.round((vals.reduce((s, v) => s + v, 0) / vals.length) * 10) / 10 : 0, hi: vals.length ? Math.max(...vals) : 0, lo: vals.length ? Math.min(...vals) : 0, pass: vals.filter((v) => v >= a.passMarks).length, absent: Object.values(d).filter((x) => x.absent).length };
  }, [d, a]); // eslint-disable-line react-hooks/exhaustive-deps
  const dist = useMemo(() => GRADE_BANDS.map(([, g]) => ({ g, n: Object.values(d).filter((x) => !x.absent && x.marks !== '' && !invalid(x.marks) && gradeOf((Number(x.marks) / a.maxMarks) * 100) === g).length })), [d, a]); // eslint-disable-line react-hooks/exhaustive-deps
  const toppers = (data?.rows ?? []).filter((r) => r.rank && r.rank <= 3).sort((x, y) => x.rank! - y.rank!);
  const ids = (data?.rows ?? []).map((r) => r.studentId);
  const next = (id: string) => { const i = ids.indexOf(id); const n = ids[i + 1]; if (n) inputs.current[n]?.focus(); };
  const close = () => { if (dirty && !window.confirm('You have unsaved marks. Close anyway?')) return; onClose(); };

  return (
    <Modal open onClose={close} size="xl" title={`${a.name} · ${a.className}${a.subjectName ? ` · ${a.subjectName}` : ''}`}
      footer={<>
        <Button variant="secondary" onClick={() => exportCsv(`${a.name}-${a.className}.csv`.replace(/\s+/g, '-'), data?.rows ?? [], [{ header: 'Roll', value: (r) => r.rollNo }, { header: 'Admission no', value: (r) => r.admissionNo }, { header: 'Name', value: (r) => r.name }, { header: 'Marks', value: (r) => (r.absent ? 'Absent' : r.marks) }, { header: 'Out of', value: () => a.maxMarks }, { header: '%', value: (r) => r.percent }, { header: 'Grade', value: (r) => r.grade }, { header: 'Rank', value: (r) => r.rank }, { header: 'Remark', value: (r) => r.remark }])}><Download className="h-4 w-4" />Export</Button>
        <div className="flex-1" />
        <Button variant="secondary" onClick={close}>Close</Button>
        {!readOnly && <Button loading={save.isPending} disabled={!dirty || anyInvalid} onClick={() => save.mutate()}><Save className="h-4 w-4" />Save marks</Button>}
      </>}>
      <div className="mb-3 grid grid-cols-3 gap-2 text-center text-xs sm:grid-cols-7">
        {[['Date', fmtDate(a.date)], ['Out of', a.maxMarks], ['Pass', a.passMarks], ['Entered', `${live.n + live.absent}/${data?.rows.length ?? 0}`], ['Average', live.n ? live.avg : '-'], ['High / low', live.n ? `${live.hi} / ${live.lo}` : '-'], ['Passed', live.n ? `${live.pass}/${live.n}` : '-']].map(([k, v]) => <div key={String(k)} className="rounded-lg bg-slate-50 p-2"><p className="text-slate-500">{k}</p><p className="text-sm font-semibold text-slate-800">{v}</p></div>)}
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
        <span className="text-slate-500">Grades:</span>{dist.map((x) => <Badge key={x.g} tone={gradeTone(x.g)}>{x.g}: {x.n}</Badge>)}
        {toppers.length > 0 && <span className="ml-auto flex items-center gap-1 text-slate-600"><Trophy className="h-3.5 w-3.5 text-amber-500" />{toppers.map((t) => `${t.rank}. ${t.name.split(' ')[0]}`).join('  ')}</span>}
      </div>
      {!readOnly && <div className="mb-2 flex flex-wrap gap-2"><Button size="sm" variant="ghost" onClick={() => { setD(Object.fromEntries(Object.entries(d).map(([k, x]) => [k, x.marks === '' && !x.absent ? { ...x, absent: true } : x]))); setDirty(true); }}><UserX className="h-3.5 w-3.5" />Mark blanks as absent</Button><span className="self-center text-xs text-slate-500">Tip: press Enter to move to the next student. Half marks (e.g. 17.5) are allowed.</span></div>}
      {isLoading ? <Spinner /> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className={cn(phone && 'sr-only')}><tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500"><th className="py-2 pr-2">Roll</th><th className="pr-2">Student</th><th className="w-28 pr-2">Marks</th><th className="pr-2">Absent</th><th className="pr-2">%</th><th className="pr-2">Grade</th><th className="pr-2">Rank</th><th className="pr-2">Remark</th><th>Parent</th></tr></thead>
            <tbody>
              {data?.rows.map((r) => {
                const x = d[r.studentId] ?? { marks: '', absent: false, remark: '' };
                const bad = !x.absent && invalid(x.marks);
                const pct = !x.absent && x.marks !== '' && !bad ? Math.round((Number(x.marks) / a.maxMarks) * 1000) / 10 : null;
                const g = gradeOf(pct);
                const msg = `Hello${r.guardianName ? ` ${r.guardianName.split(' ')[0]}` : ''}, ${r.name} ${x.absent ? `was absent for ${a.name}` : pct === null ? `has ${a.name}` : `scored ${x.marks}/${a.maxMarks} (${pct}%, grade ${g}) in ${a.name}`}${a.subjectName ? ` (${a.subjectName})` : ''} on ${fmtDate(a.date)}.${r.rank && !dirty ? ` Rank ${r.rank} in class.` : ''} - ${user?.name ?? ''}, ${user?.institution?.name ?? ''}`;
                if (phone) return (
                  <tr key={r.studentId} className={cn('border-b border-slate-100', x.absent && 'bg-red-50/40')}><td colSpan={9} className="py-2.5">
                    <div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="font-medium">{r.name}</p><p className="text-[11px] text-slate-500">Roll {r.rollNo ?? '-'} · {r.admissionNo}</p></div><ContactButtons compact size="xs" showCall={false} phone={r.guardianPhone} name={r.guardianName} message={msg} /></div>
                    <div className="mt-2 flex items-center gap-2">
                      <input ref={(el) => { inputs.current[r.studentId] = el; }} aria-label={`Marks for ${r.name}`} inputMode="decimal" enterKeyHint="next" disabled={readOnly || x.absent} className={cn('input w-24 py-1.5', bad && 'border-red-500 ring-1 ring-red-500')} value={x.absent ? '' : x.marks} placeholder={x.absent ? 'AB' : `/${a.maxMarks}`} onChange={(e) => upd(r.studentId, { marks: e.target.value.replace(/[^\d.]/g, '') })} onKeyDown={(e) => e.key === 'Enter' && next(r.studentId)} />
                      <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" className="h-5 w-5" aria-label={`${r.name} absent`} disabled={readOnly} checked={x.absent} onChange={(e) => upd(r.studentId, { absent: e.target.checked })} />Absent</label>
                      <span className={cn('ml-auto text-sm font-semibold', pctTone(pct))}>{pct === null ? '' : `${pct}%`}</span>{pct !== null && <Badge tone={gradeTone(g)}>{g}</Badge>}{!dirty && r.rank ? <span className="text-xs text-slate-500">#{r.rank}</span> : null}
                    </div>
                    <input aria-label={`Remark for ${r.name}`} disabled={readOnly} maxLength={120} placeholder="Remark (optional)" className="input mt-2 py-1.5" value={x.remark} onChange={(e) => upd(r.studentId, { remark: e.target.value })} />
                  </td></tr>
                );
                return (
                  <tr key={r.studentId} className={cn('border-b border-slate-100', x.absent && 'bg-red-50/40')}>
                    <td className="py-1.5 pr-2 text-xs text-slate-400">{r.rollNo ?? '-'}</td>
                    <td className="pr-2"><p className="font-medium">{r.name}</p><p className="text-[11px] text-slate-500">{r.admissionNo}</p></td>
                    <td className="pr-2"><input ref={(el) => { inputs.current[r.studentId] = el; }} aria-label={`Marks for ${r.name}`} inputMode="decimal" disabled={readOnly || x.absent} className={cn('input w-24 py-1', bad && 'border-red-500 ring-1 ring-red-500')} value={x.absent ? '' : x.marks} placeholder={x.absent ? 'AB' : `/${a.maxMarks}`} onChange={(e) => upd(r.studentId, { marks: e.target.value.replace(/[^\d.]/g, '') })} onKeyDown={(e) => e.key === 'Enter' && next(r.studentId)} /></td>
                    <td className="pr-2"><input type="checkbox" aria-label={`${r.name} absent`} disabled={readOnly} checked={x.absent} onChange={(e) => upd(r.studentId, { absent: e.target.checked })} /></td>
                    <td className={cn('pr-2 font-semibold', pctTone(pct))}>{pct === null ? '-' : `${pct}%`}</td>
                    <td className="pr-2">{pct === null ? '-' : <Badge tone={gradeTone(g)}>{g}</Badge>}</td>
                    <td className="pr-2 text-xs">{!dirty && r.rank ? `#${r.rank}` : '-'}</td>
                    <td className="pr-2"><input aria-label={`Remark for ${r.name}`} disabled={readOnly} maxLength={120} className="input w-40 py-1 text-xs" value={x.remark} onChange={(e) => upd(r.studentId, { remark: e.target.value })} /></td>
                    <td><ContactButtons compact size="xs" showCall={false} phone={r.guardianPhone} name={r.guardianName} message={msg} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!data?.rows.length && <p className="p-6 text-center text-sm text-slate-500">No active students in this class.</p>}
        </div>
      )}
    </Modal>
  );
}
