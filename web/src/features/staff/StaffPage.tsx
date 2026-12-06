import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Download, Search, UserPlus } from 'lucide-react';
import { staffApi } from '@/api/staff';
import { useAuth } from '@/auth/AuthProvider';
import { Badge, Button, Card, DataTable, EmptyState, PageHeader, Select, statusTone } from '@/components/ui';
import { Avatar } from '@/components/Logo';
import { P } from '@/lib/permissions';
import { money, titleCase } from '@/lib/format';
import { exportCsv } from '@/lib/utils';
import { StaffFormModal } from './StaffFormModal';
import { ContactButtons } from '@/components/ContactButtons';

export function StaffPage() {
  const { can, hasModule } = useAuth(); const nav = useNavigate();
  const [status, setStatus] = useState('ACTIVE'); const [q, setQ] = useState(''); const [type, setType] = useState('');
  const [adding, setAdding] = useState(false);
  const { data, isLoading } = useQuery({ queryKey: ['staff', status], queryFn: () => staffApi.list({ status: status || undefined }) });
  const rows = (data ?? []).filter((s) => (!type || s.staffType === type) && (!q || `${s.name} ${s.employeeCode} ${s.phone} ${s.designation}`.toLowerCase().includes(q.toLowerCase())));
  const payroll = hasModule('PAYROLL') && can(P.PAYROLL_VIEW);
  return (
    <div>
      <PageHeader title="Staff & teachers" subtitle="Teachers and non-teaching staff: profiles, classes, logins, salary and leave."
        actions={<>
          <Button variant="secondary" onClick={() => exportCsv('staff.csv', rows, [{ header: 'Code', value: (s) => s.employeeCode }, { header: 'Name', value: (s) => s.name }, { header: 'Designation', value: (s) => s.designation }, { header: 'Type', value: (s) => s.staffType }, { header: 'Phone', value: (s) => s.phone }, { header: 'Email', value: (s) => s.email }, { header: 'Joining', value: (s) => s.joiningDate }, { header: 'Status', value: (s) => s.status }])}><Download className="h-4 w-4" />Export</Button>
          {can(P.STAFF_MANAGE) && <Button onClick={() => setAdding(true)}><UserPlus className="h-4 w-4" />Add staff</Button>}
        </>} />
      <Card>
        <div className="flex flex-wrap gap-3 border-b border-slate-100 p-3">
          <div className="relative min-w-[200px] flex-1"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" /><input aria-label="Search staff" className="input pl-9" placeholder="Name, code, phone, designation" value={q} maxLength={60} onChange={(e) => setQ(e.target.value)} /></div>
          <Select aria-label="Type" value={type} onChange={(e) => setType(e.target.value)} placeholder="All staff" options={[{ value: 'TEACHING', label: 'Teachers' }, { value: 'NON_TEACHING', label: 'Non-teaching' }]} />
          <Select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} placeholder="All statuses" options={[{ value: 'ACTIVE', label: 'Active' }, { value: 'INACTIVE', label: 'Inactive' }, { value: 'RESIGNED', label: 'Resigned' }]} />
        </div>
        <DataTable rows={rows} loading={isLoading} rowKey={(s) => s.id} onRowClick={(s) => nav(`/app/staff/${s.id}`)}
          empty={<EmptyState title="No staff yet" message="Running the centre alone? Your own record is created automatically. Add teachers and staff when you grow." action={can(P.STAFF_MANAGE) && <Button onClick={() => setAdding(true)}><UserPlus className="h-4 w-4" />Add staff</Button>} />}
          columns={[
            { header: 'Staff', cell: (s) => <div className="flex items-center gap-3"><Avatar name={s.name} size="sm" /><div><p className="font-medium">{s.name}</p><p className="text-xs text-slate-500">{s.employeeCode} · {s.phone}</p></div></div> },
            { header: 'Contact', cell: (s) => <ContactButtons compact size="xs" phone={s.phone} name={s.name} /> },
            { header: 'Role', cell: (s) => <div><p>{s.designation}</p><p className="text-xs text-slate-500">{s.staffType === 'TEACHING' ? 'Teacher' : 'Non-teaching'}</p></div> },
            { header: 'Classes', cell: (s) => <div className="flex flex-wrap gap-1">{s.assignments.slice(0, 3).map((a) => <Badge key={a.id} tone="blue">{a.className}</Badge>)}{!s.assignments.length && <span className="text-xs text-slate-400">-</span>}</div> },
            ...(payroll ? [{ header: 'Monthly gross', align: 'right' as const, cell: (s: typeof rows[number]) => money(s.salary.basic + s.salary.allowances.reduce((t, a) => t + a.amount, 0)) }] : []),
            { header: 'Login', cell: (s) => <Badge tone={s.loginStatus === 'ACTIVE' ? 'green' : s.loginStatus === 'INVITED' ? 'yellow' : 'slate'}>{s.loginStatus === 'NONE' ? 'No login' : titleCase(s.loginStatus)}</Badge> },
            { header: 'Status', cell: (s) => <Badge tone={statusTone(s.status)}>{titleCase(s.status)}</Badge> },
          ]} />
      </Card>
      {adding && <StaffFormModal onClose={() => setAdding(false)} />}
    </div>
  );
}
