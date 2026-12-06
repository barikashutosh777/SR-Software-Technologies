import { useQuery } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { staffApi } from '@/api/staff';
import { useAuth } from '@/auth/AuthProvider';
import { Button, Input, Select } from '@/components/ui';
import { WARDEN_ROLE_LABEL } from '@/components/hostel/WardenContacts';
import { normalizePhone } from '@/lib/contact';
import type { HostelWarden } from '@/types';

/** Add one or more wardens (day, night, assistant). Pick from staff or type the details. */
export function WardensEditor({ value, onChange }: { value: HostelWarden[]; onChange: (v: HostelWarden[]) => void }) {
  const { hasModule } = useAuth();
  const { data: staff } = useQuery({ queryKey: ['staff', 'ACTIVE'], queryFn: () => staffApi.list({ status: 'ACTIVE' }), enabled: hasModule('STAFF') });
  const set = (i: number, patch: Partial<HostelWarden>) => onChange(value.map((w, j) => (j === i ? { ...w, ...patch } : patch.isPrimary ? { ...w, isPrimary: false } : w)));
  return (
    <div className="sm:col-span-2">
      <p className="label">Wardens (shown to all staff with Call and WhatsApp buttons)</p>
      <div className="space-y-2">
        {value.map((w, i) => {
          const badPhone = !!w.phone && !normalizePhone(w.phone);
          return (
            <div key={w.id || i} className="grid gap-2 rounded-lg border border-slate-200 p-2 sm:grid-cols-12">
              {staff && <Select aria-label="Staff member" wrapClass="sm:col-span-3" placeholder="Not a staff member" value={w.staffId ?? ''} onChange={(e) => { const st = staff.find((s) => s.id === e.target.value); set(i, st ? { staffId: st.id, name: st.name, phone: st.phone, gender: st.gender } : { staffId: null }); }} options={staff.map((s) => ({ value: s.id, label: `${s.name} · ${s.designation}` }))} />}
              <Input aria-label="Warden name" wrapClass={staff ? 'sm:col-span-3' : 'sm:col-span-4'} placeholder="Name" maxLength={80} value={w.name} onChange={(e) => set(i, { name: e.target.value })} />
              <Input aria-label="Warden mobile" wrapClass="sm:col-span-2" placeholder="Mobile" maxLength={14} value={w.phone} onChange={(e) => set(i, { phone: e.target.value.replace(/[^\d+]/g, '') })} error={badPhone ? 'Invalid' : undefined} />
              <Select aria-label="Role" wrapClass="sm:col-span-2" value={w.role} onChange={(e) => set(i, { role: e.target.value as HostelWarden['role'] })} options={Object.entries(WARDEN_ROLE_LABEL).map(([v, l]) => ({ value: v, label: l }))} />
              <div className="flex items-center gap-2 sm:col-span-2">
                <label className="flex items-center gap-1 text-xs" title="Main contact"><input type="radio" name="primaryWarden" checked={!!w.isPrimary} onChange={() => set(i, { isPrimary: true })} />In charge</label>
                <button type="button" className="ml-auto text-slate-400 hover:text-red-600" onClick={() => onChange(value.filter((_, j) => j !== i))} aria-label="Remove warden"><Trash2 className="h-4 w-4" /></button>
              </div>
              <Input aria-label="Duty timing" wrapClass="sm:col-span-12" placeholder="Duty timing (optional), e.g. Night 8 PM - 8 AM" maxLength={60} value={w.duty ?? ''} onChange={(e) => set(i, { duty: e.target.value })} />
            </div>
          );
        })}
      </div>
      {value.length < 6 && <Button size="sm" variant="ghost" className="mt-1" onClick={() => onChange([...value, { id: '', name: '', phone: '', role: value.length ? 'NIGHT' : 'WARDEN', isPrimary: !value.length }])}><Plus className="h-3.5 w-3.5" />Add warden</Button>}
    </div>
  );
}
