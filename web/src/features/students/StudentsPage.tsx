import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Download, Search, Upload, UserPlus } from 'lucide-react';
import { studentsApi } from '@/api/students';
import { academicApi } from '@/api/academic';
import { useAuth } from '@/auth/AuthProvider';
import { Badge, Button, Card, DataTable, EmptyState, ErrorState, Pagination, PageHeader, Select, statusTone } from '@/components/ui';
import { Avatar } from '@/components/Logo';
import { P } from '@/lib/permissions';
import { money, titleCase } from '@/lib/format';
import { apiErrorMessage } from '@/lib/http';
import { exportCsv } from '@/lib/utils';
import { StudentFormModal } from './StudentFormModal';
import { ImportStudentsModal } from './ImportStudentsModal';
import type { Student } from '@/types';
import { ContactButtons } from '@/components/ContactButtons';

export function StudentsPage() {
  const { can, hasModule } = useAuth();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const [q, setQ] = useState(sp.get('q') ?? '');
  const [debounced, setDebounced] = useState(q);
  const classId = sp.get('classId') ?? '';
  const status = sp.get('status') ?? 'ACTIVE';
  const feeDue = sp.get('feeDue') === 'true';
  const page = Number(sp.get('page') ?? 0);
  const [adding, setAdding] = useState(sp.get('new') === '1');
  const [importing, setImporting] = useState(false);
  useEffect(() => { const t = setTimeout(() => setDebounced(q.trim()), 300); return () => clearTimeout(t); }, [q]);
  const setParam = (k: string, v: string) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); n.delete('page'); n.delete('new'); setSp(n, { replace: true }); };

  const { data: classes } = useQuery({ queryKey: ['classes'], queryFn: academicApi.classes });
  const query = { q: debounced || undefined, classId: classId || undefined, status: status || undefined, feeDue: feeDue || undefined, page, size: 20 };
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['students', query], queryFn: () => studentsApi.list(query), placeholderData: keepPreviousData });

  const doExport = async () => {
    const all = await studentsApi.list({ ...query, page: 0, size: 100 });
    exportCsv('students.csv', all.content, [
      { header: 'Admission No', value: (s) => s.admissionNo }, { header: 'Name', value: (s) => `${s.firstName} ${s.lastName}` }, { header: 'Class', value: (s) => s.className },
      { header: 'Phone', value: (s) => s.phone }, { header: 'Guardian', value: (s) => s.guardians[0]?.name }, { header: 'Guardian phone', value: (s) => s.guardians[0]?.phone },
      { header: 'Status', value: (s) => s.status }, { header: 'Due', value: (s) => s.totalDue },
    ]);
  };

  return (
    <div>
      <PageHeader title="Students" subtitle="Onboard students class-wise and manage their profiles and fees"
        actions={<>
          <Button variant="secondary" onClick={doExport}><Download className="h-4 w-4" />Export</Button>
          {can(P.STUDENT_EDIT) && <Button variant="secondary" onClick={() => setImporting(true)}><Upload className="h-4 w-4" />Import CSV</Button>}
          {can(P.STUDENT_EDIT) && <Button onClick={() => setAdding(true)}><UserPlus className="h-4 w-4" />Add student</Button>}
        </>} />
      <Card>
        <div className="flex flex-wrap items-end gap-3 border-b border-slate-100 p-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input className="input pl-9" placeholder="Search name, admission no, phone" value={q} onChange={(e) => setQ(e.target.value)} maxLength={60} aria-label="Search students" />
          </div>
          <Select aria-label="Class" value={classId} onChange={(e) => setParam('classId', e.target.value)} placeholder="All classes" options={(classes ?? []).map((c) => ({ value: c.id, label: c.name }))} />
          <Select aria-label="Status" value={status} onChange={(e) => setParam('status', e.target.value)} placeholder="All statuses" options={['ACTIVE', 'INACTIVE', 'LEFT', 'PASSED_OUT'].map((s) => ({ value: s, label: titleCase(s) }))} />
          {hasModule('FEES') && <label className="flex items-center gap-2 pb-2 text-sm text-slate-600"><input type="checkbox" checked={feeDue} onChange={(e) => setParam('feeDue', e.target.checked ? 'true' : '')} />Fee due only</label>}
        </div>
        {error ? <ErrorState message={apiErrorMessage(error)} onRetry={refetch} /> : (
          <DataTable rows={data?.content} loading={isLoading} rowKey={(s) => s.id} onRowClick={(s) => nav(`/app/students/${s.id}`)}
            empty={<EmptyState title="No students found" message="Try changing the filters, or add your first student." action={can(P.STUDENT_EDIT) && <Button onClick={() => setAdding(true)}><UserPlus className="h-4 w-4" />Add student</Button>} />}
            columns={[
              { header: 'Student', cell: (s) => <div className="flex items-center gap-3"><Avatar name={`${s.firstName} ${s.lastName}`} url={s.photoUrl} size="sm" /><div><p className="font-medium text-slate-800">{s.firstName} {s.lastName}</p><p className="text-xs text-slate-500">{s.admissionNo}</p></div></div> },
              { header: 'Class', cell: (s) => <span>{s.className}{s.sectionName ? ` - ${s.sectionName}` : ''}</span> },
              { header: 'Guardian', cell: (s) => { const g = s.guardians.find((x) => x.isPrimary) ?? s.guardians[0]; return <div className="flex items-center gap-2 text-xs"><div className="min-w-0"><p>{g?.name ?? '-'}</p><p className="text-slate-500">{g?.phone ?? s.phone}</p></div><ContactButtons compact size="xs" phone={g?.phone ?? s.phone} name={g?.name ?? `${s.firstName} ${s.lastName}`} message={g ? `Hello ${g.name.split(' ')[0]}, regarding ${s.firstName} ${s.lastName} (${s.admissionNo}): ` : undefined} /></div>; } },
              ...(hasModule('HOSTEL') ? [{ header: 'Hostel', cell: (s: Student) => s.hostelBed ? <span className="text-xs">{s.hostelBed}</span> : <span className="text-xs text-slate-400">-</span> }] : []),
              { header: 'Status', cell: (s) => <Badge tone={statusTone(s.status)}>{titleCase(s.status)}</Badge> },
              ...(hasModule('FEES') ? [{ header: 'Due', align: 'right' as const, cell: (s: Student) => <span className={(s.totalDue ?? 0) > 0 ? 'font-semibold text-red-600' : 'text-green-700'}>{money(s.totalDue)}</span> }] : []),
            ]} />
        )}
        {data && <Pagination page={data.page} totalPages={data.totalPages} total={data.totalElements} onChange={(p) => { const n = new URLSearchParams(sp); n.set('page', String(p)); setSp(n); }} />}
      </Card>
      {adding && <StudentFormModal defaultClassId={classId} onClose={() => setAdding(false)} onSaved={(s) => nav(`/app/students/${s.id}`)} />}
      {importing && <ImportStudentsModal onClose={() => setImporting(false)} />}
    </div>
  );
}
