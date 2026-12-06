import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { academicApi } from '@/api/academic';
import { Badge, Button, Card, ConfirmDialog, DataTable, Input, Modal, PageHeader, Select, Tabs, useToast } from '@/components/ui';
import { apiErrorMessage } from '@/lib/http';
import { fmtDate } from '@/lib/format';
import type { AcademicYear, ClassCourse, Subject } from '@/types';

export function AcademicPage() {
  const [tab, setTab] = useState<'classes' | 'subjects' | 'years'>('classes');
  return (
    <div>
      <PageHeader title="Classes & subjects" subtitle="Classes, courses or batches; their sections; subjects; and academic years." />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'classes', label: 'Classes & sections' }, { value: 'subjects', label: 'Subjects' }, { value: 'years', label: 'Academic years' }]} />
      {tab === 'classes' && <ClassesTab />}
      {tab === 'subjects' && <SubjectsTab />}
      {tab === 'years' && <YearsTab />}
    </div>
  );
}

function ClassesTab() {
  const qc = useQueryClient(); const toast = useToast();
  const { data, isLoading } = useQuery({ queryKey: ['classes'], queryFn: academicApi.classes });
  const [edit, setEdit] = useState<Partial<ClassCourse> | null>(null);
  const [del, setDel] = useState<ClassCourse | null>(null);
  const [sec, setSec] = useState<Record<string, string>>({});
  const inv = () => qc.invalidateQueries({ queryKey: ['classes'] });
  const e = (x: unknown) => toast.error(apiErrorMessage(x));
  const save = useMutation({ mutationFn: (c: Partial<ClassCourse>) => academicApi.saveClass(c), onSuccess: () => { inv(); setEdit(null); toast.success('Saved'); }, onError: e });
  const remove = useMutation({ mutationFn: (id: string) => academicApi.deleteClass(id), onSuccess: () => { inv(); setDel(null); }, onError: (x) => { e(x); setDel(null); } });
  const addSec = useMutation({ mutationFn: ({ id, name }: { id: string; name: string }) => academicApi.addSection(id, name), onSuccess: (_, v) => { inv(); setSec({ ...sec, [v.id]: '' }); }, onError: e });
  const rmSec = useMutation({ mutationFn: ({ id, sid }: { id: string; sid: string }) => academicApi.deleteSection(id, sid), onSuccess: inv, onError: e });
  return (
    <Card title="Classes" actions={<Button size="sm" onClick={() => setEdit({ displayOrder: (data?.length ?? 0) + 1 })}><Plus className="h-3.5 w-3.5" />Add class</Button>}>
      <DataTable rows={data} loading={isLoading} rowKey={(c) => c.id} columns={[
        { header: 'Order', cell: (c) => c.displayOrder, mobile: 'hide' },
        { header: 'Class / course', mobile: 'title', cell: (c) => <span className="font-medium">{c.name}</span> },
        { header: 'Students', cell: (c) => c.studentCount ?? 0 },
        { header: 'Sections / batches', cell: (c) => (
          <div className="flex flex-wrap items-center gap-1.5">
            {c.sections.map((s) => <span key={s.id} className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs">{s.name}<button aria-label={`Remove section ${s.name}`} onClick={() => rmSec.mutate({ id: c.id, sid: s.id })} className="text-slate-400 hover:text-red-600"><X className="h-3 w-3" /></button></span>)}
            <form onSubmit={(ev) => { ev.preventDefault(); const n = sec[c.id]?.trim(); if (n) addSec.mutate({ id: c.id, name: n }); }} className="inline-flex"><input aria-label="New section" className="w-20 rounded-md border border-dashed border-slate-300 px-2 py-0.5 text-xs" placeholder="+ section" maxLength={20} value={sec[c.id] ?? ''} onChange={(ev) => setSec({ ...sec, [c.id]: ev.target.value })} /></form>
          </div>
        ) },
        { header: '', align: 'right', cell: (c) => <div className="flex justify-end gap-1"><Button size="sm" variant="ghost" onClick={() => setEdit(c)} aria-label="Edit"><Pencil className="h-3.5 w-3.5" /></Button><Button size="sm" variant="ghost" className="text-red-600" onClick={() => setDel(c)} aria-label="Delete"><Trash2 className="h-3.5 w-3.5" /></Button></div> },
      ]} />
      {edit && <Modal open onClose={() => setEdit(null)} title={edit.id ? 'Edit class' : 'Add class'} size="sm" footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Cancel</Button><Button disabled={!edit.name?.trim()} loading={save.isPending} onClick={() => save.mutate({ ...edit, name: edit.name!.trim() })}>Save</Button></>}>
        <div className="space-y-3"><Input label="Name" required maxLength={60} value={edit.name ?? ''} onChange={(ev) => setEdit({ ...edit, name: ev.target.value })} placeholder="Class 10 / JEE 2027 / B.Com 1st Year" /><Input label="Display order" type="number" min={1} value={edit.displayOrder ?? 1} onChange={(ev) => setEdit({ ...edit, displayOrder: Number(ev.target.value) })} /></div>
      </Modal>}
      <ConfirmDialog open={!!del} title="Delete class" message={`Delete ${del?.name}? Classes with students cannot be deleted.`} loading={remove.isPending} onClose={() => setDel(null)} onConfirm={() => del && remove.mutate(del.id)} />
    </Card>
  );
}

function SubjectsTab() {
  const qc = useQueryClient(); const toast = useToast();
  const { data, isLoading } = useQuery({ queryKey: ['subjects'], queryFn: academicApi.subjects });
  const { data: classes } = useQuery({ queryKey: ['classes'], queryFn: academicApi.classes });
  const [edit, setEdit] = useState<Partial<Subject> | null>(null);
  const [cls, setCls] = useState('');
  const save = useMutation({ mutationFn: (s: Partial<Subject>) => academicApi.saveSubject(s), onSuccess: () => { qc.invalidateQueries({ queryKey: ['subjects'] }); setEdit(null); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  const remove = useMutation({ mutationFn: (id: string) => academicApi.deleteSubject(id), onSuccess: () => qc.invalidateQueries({ queryKey: ['subjects'] }) });
  const rows = (data ?? []).filter((s) => !cls || s.classId === cls);
  return (
    <Card title="Subjects" actions={<><Select aria-label="Filter class" value={cls} onChange={(e) => setCls(e.target.value)} placeholder="All classes" options={(classes ?? []).map((c) => ({ value: c.id, label: c.name }))} /><Button size="sm" onClick={() => setEdit({ classId: cls })}><Plus className="h-3.5 w-3.5" />Add</Button></>}>
      <DataTable rows={rows} loading={isLoading} rowKey={(s) => s.id} columns={[
        { header: 'Subject', cell: (s) => s.name },
        { header: 'Class', cell: (s) => classes?.find((c) => c.id === s.classId)?.name },
        { header: '', align: 'right', cell: (s) => <div className="flex justify-end gap-1"><Button size="sm" variant="ghost" onClick={() => setEdit(s)}><Pencil className="h-3.5 w-3.5" /></Button><Button size="sm" variant="ghost" className="text-red-600" onClick={() => remove.mutate(s.id)}><Trash2 className="h-3.5 w-3.5" /></Button></div> },
      ]} />
      {edit && <Modal open onClose={() => setEdit(null)} title={edit.id ? 'Edit subject' : 'Add subject'} size="sm" footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Cancel</Button><Button disabled={!edit.name?.trim() || !edit.classId} loading={save.isPending} onClick={() => save.mutate(edit)}>Save</Button></>}>
        <div className="space-y-3"><Select label="Class" placeholder="Select" options={(classes ?? []).map((c) => ({ value: c.id, label: c.name }))} value={edit.classId ?? ''} onChange={(e) => setEdit({ ...edit, classId: e.target.value })} /><Input label="Subject name" maxLength={60} value={edit.name ?? ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></div>
      </Modal>}
    </Card>
  );
}

function YearsTab() {
  const qc = useQueryClient(); const toast = useToast();
  const { data, isLoading } = useQuery({ queryKey: ['years'], queryFn: academicApi.years });
  const [edit, setEdit] = useState<Partial<AcademicYear> | null>(null);
  const save = useMutation({ mutationFn: (y: Partial<AcademicYear>) => academicApi.saveYear(y), onSuccess: () => { qc.invalidateQueries({ queryKey: ['years'] }); setEdit(null); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  const remove = useMutation({ mutationFn: (id: string) => academicApi.deleteYear(id), onSuccess: () => qc.invalidateQueries({ queryKey: ['years'] }), onError: (e) => toast.error(apiErrorMessage(e)) });
  return (
    <Card title="Academic years" actions={<Button size="sm" onClick={() => setEdit({ isCurrent: false })}><Plus className="h-3.5 w-3.5" />Add year</Button>}>
      <DataTable rows={data} loading={isLoading} rowKey={(y) => y.id} columns={[
        { header: 'Year', cell: (y) => <span className="font-medium">{y.name} {y.isCurrent && <Badge tone="green">Current</Badge>}</span> },
        { header: 'From', cell: (y) => fmtDate(y.startDate) }, { header: 'To', cell: (y) => fmtDate(y.endDate) },
        { header: '', align: 'right', cell: (y) => <div className="flex justify-end gap-1"><Button size="sm" variant="ghost" onClick={() => setEdit(y)}><Pencil className="h-3.5 w-3.5" /></Button>{!y.isCurrent && <Button size="sm" variant="ghost" className="text-red-600" onClick={() => remove.mutate(y.id)}><Trash2 className="h-3.5 w-3.5" /></Button>}</div> },
      ]} />
      {edit && <Modal open onClose={() => setEdit(null)} title={edit.id ? 'Edit year' : 'Add academic year'} size="sm" footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Cancel</Button><Button disabled={!edit.name || !edit.startDate || !edit.endDate || edit.endDate <= edit.startDate} loading={save.isPending} onClick={() => save.mutate(edit)}>Save</Button></>}>
        <div className="space-y-3">
          <Input label="Name" placeholder="2027-28" maxLength={20} value={edit.name ?? ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
          <Input label="Start date" type="date" value={edit.startDate ?? ''} onChange={(e) => setEdit({ ...edit, startDate: e.target.value })} />
          <Input label="End date" type="date" value={edit.endDate ?? ''} onChange={(e) => setEdit({ ...edit, endDate: e.target.value })} />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.isCurrent ?? false} onChange={(e) => setEdit({ ...edit, isCurrent: e.target.checked })} />Set as current year</label>
        </div>
      </Modal>}
    </Card>
  );
}
