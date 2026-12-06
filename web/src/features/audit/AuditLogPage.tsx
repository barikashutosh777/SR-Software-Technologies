import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { auditApi } from '@/api/users';
import { Badge, Card, DataTable, Pagination, PageHeader, Select } from '@/components/ui';
import { fmtDateTime } from '@/lib/format';

const ENTITIES = ['Staff', 'StaffAttendance', 'Leave', 'Payroll', 'Payslip', 'StudentAttendance', 'Expense', 'Student', 'Payment', 'FeeCharge', 'FeeStructure', 'FeeHead', 'HostelAllocation', 'Hostel', 'Room', 'Bed', 'Teacher', 'User', 'Class', 'Branding', 'Settings', 'Statement', 'Reminder'];

export function AuditLogPage() {
  const [q, setQ] = useState(''); const [deb, setDeb] = useState('');
  const [entity, setEntity] = useState(''); const [page, setPage] = useState(0);
  useEffect(() => { const t = setTimeout(() => { setDeb(q.trim()); setPage(0); }, 300); return () => clearTimeout(t); }, [q]);
  const { data, isLoading } = useQuery({ queryKey: ['audit', deb, entity, page], queryFn: () => auditApi.list({ q: deb || undefined, entity: entity || undefined, page, size: 30 }), placeholderData: keepPreviousData });
  return (
    <div>
      <PageHeader title="Audit log" subtitle="Every change, who made it and when. This log cannot be edited." />
      <Card>
        <div className="flex flex-wrap gap-3 border-b border-slate-100 p-3">
          <div className="relative min-w-[200px] flex-1"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" /><input aria-label="Search audit log" className="input pl-9" placeholder="Search" value={q} maxLength={60} onChange={(e) => setQ(e.target.value)} /></div>
          <Select aria-label="Entity" value={entity} onChange={(e) => { setEntity(e.target.value); setPage(0); }} placeholder="All records" options={ENTITIES.map((e) => ({ value: e, label: e }))} />
        </div>
        <DataTable rows={data?.content} loading={isLoading} rowKey={(a) => a.id} columns={[
          { header: 'When', cell: (a) => <span className="whitespace-nowrap text-xs">{fmtDateTime(a.at)}</span> },
          { header: 'User', cell: (a) => a.userName },
          { header: 'Action', cell: (a) => <Badge tone={['DELETE', 'VOID', 'CANCEL'].includes(a.action) ? 'red' : a.action === 'CREATE' ? 'green' : 'blue'}>{a.action}</Badge> },
          { header: 'Record', cell: (a) => <span className="text-xs text-slate-500">{a.entity}</span> },
          { header: 'Details', cell: (a) => a.summary },
        ]} />
        {data && <Pagination page={data.page} totalPages={data.totalPages} total={data.totalElements} onChange={setPage} />}
      </Card>
    </div>
  );
}
