import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { staffApi } from '@/api/staff';
import { Button, DatePicker, Input, Modal, Select, Textarea, useToast } from '@/components/ui';
import { fmtRange, durationMin, fmtDuration, toMinutes } from '@/lib/time';
import { apiErrorMessage, apiFieldErrors } from '@/lib/http';
import { money, toISODate } from '@/lib/format';
import type { SalaryComponent, Staff } from '@/types';
import { useAuth } from '@/auth/AuthProvider';

const blank: Partial<Staff> = { staffType: 'TEACHING', gender: 'MALE', status: 'ACTIVE', joiningDate: toISODate(), salary: { basic: 0, allowances: [{ name: 'HRA', amount: 0 }], deductions: [] }, leaveBalance: { CASUAL: 8, SICK: 6, EARNED: 0, UNPAID: 0 } };

function Components({ label, items, onChange }: { label: string; items: SalaryComponent[]; onChange: (v: SalaryComponent[]) => void }) {
  return (
    <div>
      <p className="label">{label}</p>
      <div className="space-y-2">
        {items.map((c, i) => (
          <div key={i} className="flex gap-2">
            <Input aria-label={`${label} name`} wrapClass="flex-1" placeholder="Name" maxLength={40} value={c.name} onChange={(e) => onChange(items.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
            <Input aria-label={`${label} amount`} wrapClass="w-32" type="number" min={0} placeholder="Amount" value={c.amount || ''} onChange={(e) => onChange(items.map((x, j) => (j === i ? { ...x, amount: Number(e.target.value) } : x)))} />
            <button type="button" className="text-slate-400 hover:text-red-600" onClick={() => onChange(items.filter((_, j) => j !== i))} aria-label="Remove"><Trash2 className="h-4 w-4" /></button>
          </div>
        ))}
      </div>
      <Button size="sm" variant="ghost" className="mt-1" onClick={() => onChange([...items, { name: '', amount: 0 }])}><Plus className="h-3.5 w-3.5" />Add</Button>
    </div>
  );
}

export function StaffFormModal({ staff, onClose }: { staff?: Staff | null; onClose: () => void }) {
  const qc = useQueryClient(); const toast = useToast(); const { hasModule, user } = useAuth();
  const def = user?.institution?.settings.defaultShift ?? { start: '09:00', end: '17:00', graceMinutes: 10 };

  const [f, setF] = useState<Partial<Staff>>(staff ?? blank);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const sal = f.salary ?? blank.salary!;
  const gross = sal.basic + sal.allowances.reduce((s, a) => s + (a.amount || 0), 0);
  const ded = sal.deductions.reduce((s, a) => s + (a.amount || 0), 0);
  const save = useMutation({ mutationFn: () => staffApi.save(f), onSuccess: (s) => { qc.invalidateQueries({ queryKey: ['staff'] }); qc.invalidateQueries({ queryKey: ['staffOne', s.id] }); toast.success(staff ? 'Staff updated' : `Staff added (${s.employeeCode})`); onClose(); }, onError: (e) => { setErrors(apiFieldErrors(e)); toast.error(apiErrorMessage(e)); } });
  return (
    <Modal open onClose={onClose} title={staff ? `Edit ${staff.name}` : 'Add teacher / staff'} size="xl" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Save</Button></>}>
      <div className="space-y-5">
        <fieldset className="grid gap-3 sm:grid-cols-3">
          <legend className="mb-2 text-sm font-semibold">Details</legend>
          <Input label="Full name" required maxLength={80} value={f.name ?? ''} onChange={(e) => setF({ ...f, name: e.target.value })} error={errors.name} />
          <Select label="Type" value={f.staffType} onChange={(e) => setF({ ...f, staffType: e.target.value as Staff['staffType'] })} options={[{ value: 'TEACHING', label: 'Teacher' }, { value: 'NON_TEACHING', label: 'Non-teaching staff' }]} />
          <Input label="Designation" maxLength={60} placeholder="Maths Teacher / Accountant / Warden" value={f.designation ?? ''} onChange={(e) => setF({ ...f, designation: e.target.value })} />
          <Select label="Gender" value={f.gender} onChange={(e) => setF({ ...f, gender: e.target.value as Staff['gender'] })} options={[{ value: 'MALE', label: 'Male' }, { value: 'FEMALE', label: 'Female' }, { value: 'OTHER', label: 'Other' }]} />
          <Input label="Mobile" maxLength={10} value={f.phone ?? ''} onChange={(e) => setF({ ...f, phone: e.target.value.replace(/\D/g, '') })} error={errors.phone} />
          <Input label="Email (used for login)" required type="email" maxLength={120} value={f.email ?? ''} onChange={(e) => setF({ ...f, email: e.target.value })} error={errors.email} />
          <Input label="Qualification" maxLength={80} value={f.qualification ?? ''} onChange={(e) => setF({ ...f, qualification: e.target.value })} />
          <DatePicker label="Joining date" value={f.joiningDate ?? ''} onChange={(d) => setF({ ...f, joiningDate: d })} />
          <Select label="Status" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as Staff['status'] })} options={[{ value: 'ACTIVE', label: 'Active' }, { value: 'INACTIVE', label: 'Inactive' }, { value: 'RESIGNED', label: 'Resigned / left' }]} />
          <Textarea label="Address" wrapClass="sm:col-span-2" maxLength={250} value={f.address ?? ''} onChange={(e) => setF({ ...f, address: e.target.value })} />
          <Input label="Emergency contact" maxLength={15} value={f.emergencyContact ?? ''} onChange={(e) => setF({ ...f, emergencyContact: e.target.value })} />
        </fieldset>
        <fieldset className="rounded-lg border border-slate-200 p-3">
          <legend className="px-1 text-sm font-semibold">Working hours (shift)</legend>
          <div className="flex flex-wrap gap-4 text-sm">
            <label className="flex items-center gap-2"><input type="radio" name="shiftMode" checked={!f.shift} onChange={() => setF({ ...f, shift: null })} />Use institution default ({fmtRange(def.start, def.end)}, {def.graceMinutes} min grace)</label>
            <label className="flex items-center gap-2"><input type="radio" name="shiftMode" checked={!!f.shift} onChange={() => setF({ ...f, shift: { ...def } })} />Custom timing for this person</label>
          </div>
          {f.shift && <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <Input label="Starts at" type="time" value={f.shift.start} onChange={(e) => setF({ ...f, shift: { ...f.shift!, start: e.target.value } })} />
            <Input label="Ends at" type="time" value={f.shift.end} onChange={(e) => setF({ ...f, shift: { ...f.shift!, end: e.target.value } })} error={toMinutes(f.shift.end)! <= toMinutes(f.shift.start)! ? 'Must be after start' : errors.shift} />
            <Input label="Grace (minutes before LATE)" type="number" min={0} max={120} value={f.shift.graceMinutes} onChange={(e) => setF({ ...f, shift: { ...f.shift!, graceMinutes: Math.min(120, Math.max(0, Number(e.target.value))) } })} />
          </div>}
          <p className="mt-2 text-xs text-slate-500">{f.shift && toMinutes(f.shift.end)! > toMinutes(f.shift.start)! ? `${fmtDuration(durationMin(f.shift.start, f.shift.end))} per day. ` : ''}Check-in after start + grace is marked LATE automatically. You can change this any time; past attendance is not changed. Class timings are set in Timetable & Calendar.</p>
        </fieldset>
        {hasModule('PAYROLL') && (
          <fieldset>
            <legend className="mb-2 text-sm font-semibold">Monthly salary structure</legend>
            <div className="grid gap-4 md:grid-cols-3">
              <Input label="Basic salary (₹ / month)" type="number" min={0} value={sal.basic || ''} onChange={(e) => setF({ ...f, salary: { ...sal, basic: Number(e.target.value) } })} error={errors.basic} />
              <Components label="Allowances (+)" items={sal.allowances} onChange={(v) => setF({ ...f, salary: { ...sal, allowances: v } })} />
              <Components label="Fixed deductions (-)" items={sal.deductions} onChange={(v) => setF({ ...f, salary: { ...sal, deductions: v } })} />
            </div>
            <p className="mt-2 rounded-lg bg-slate-50 p-2 text-sm">Gross <b>{money(gross)}</b> · Deductions <b>{money(ded)}</b> · Net before absences <b className="text-green-700">{money(gross - ded)}</b></p>
          </fieldset>
        )}
        <fieldset className="grid gap-3 sm:grid-cols-3">
          <legend className="mb-2 text-sm font-semibold">Leave balance (days per year)</legend>
          {(['CASUAL', 'SICK', 'EARNED'] as const).map((t) => <Input key={t} label={`${t[0]}${t.slice(1).toLowerCase()} leave`} type="number" min={0} max={365} value={f.leaveBalance?.[t] ?? 0} onChange={(e) => setF({ ...f, leaveBalance: { ...(f.leaveBalance ?? { CASUAL: 0, SICK: 0, EARNED: 0, UNPAID: 0 }), [t]: Number(e.target.value) } })} />)}
        </fieldset>
      </div>
    </Modal>
  );
}
