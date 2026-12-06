import { useState } from 'react';
import { institutionApi } from '@/api/institution';
import { useAuth } from '@/auth/AuthProvider';
import { Button, Input, Select, useToast } from '@/components/ui';
import { toMinutes } from '@/lib/time';
import { apiErrorMessage } from '@/lib/http';
import type { InstitutionSettings } from '@/types';

function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 rounded-lg border border-slate-200 p-3">
      <span><span className="block text-sm font-medium text-slate-800">{label}</span>{hint && <span className="text-xs text-slate-500">{hint}</span>}</span>
      <span className="relative mt-0.5 inline-flex">
        <input type="checkbox" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span className="h-6 w-11 rounded-full bg-slate-300 transition peer-checked:bg-brand" />
        <span className="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition peer-checked:translate-x-5" />
      </span>
    </label>
  );
}

export function PreferencesForm({ onSaved }: { onSaved?: () => void }) {
  const { user, updateInstitution, hasModule } = useAuth();
  const toast = useToast();
  const [s, setS] = useState<InstitutionSettings>(user!.institution!.settings);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!/^[A-Z0-9]{2,6}$/.test(s.receiptPrefix)) return toast.error('Receipt prefix: 2-6 capital letters or digits');
    if (s.defaultShift && !(toMinutes(s.defaultShift.end)! > toMinutes(s.defaultShift.start)!)) return toast.error('Default shift: end time must be after start time');
    setBusy(true);
    try { const r = await institutionApi.updateSettings(s); updateInstitution(r); toast.success('Settings saved'); onSaved?.(); }
    catch (e) { toast.error(apiErrorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <div className="max-w-2xl space-y-3">
      {hasModule('HOSTEL') && <Input label="Mark stays as 'ending soon' (yellow) this many days before the end date" type="number" min={1} max={90} value={s.hostelEndingSoonDays} onChange={(e) => setS({ ...s, hostelEndingSoonDays: Math.min(90, Math.max(1, Number(e.target.value))) })} wrapClass="max-w-xs" />}
      {hasModule('FEES') && <>
        <Toggle label="Teachers can record payments" hint="Otherwise only admins and accountants can record fee payments" checked={s.teachersCanRecordPayments} onChange={(v) => setS({ ...s, teachersCanRecordPayments: v })} />
        <Toggle label="Automatic late fee" hint="Add a fine when fees stay unpaid after the due date (configured on the server)" checked={s.lateFeeEnabled} onChange={(v) => setS({ ...s, lateFeeEnabled: v })} />
      </>}
      {hasModule('STAFF') && <>
        <Toggle label="Staff can check in / check out themselves" hint="From My Workspace on their phone or computer" checked={s.staffSelfAttendance} onChange={(v) => setS({ ...s, staffSelfAttendance: v })} />
        <Toggle label="Count unmarked working days as present in payroll" hint="Turn on if you only mark absences. Off = unmarked days count as absent (loss of pay)." checked={s.unmarkedDaysAsPresent} onChange={(v) => setS({ ...s, unmarkedDaysAsPresent: v })} />
        <div className="rounded-lg border border-slate-200 p-3">
          <p className="text-sm font-medium">Weekly off days</p>
          <div className="mt-2 flex flex-wrap gap-3">{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, i) => <label key={d} className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={s.weeklyOff.includes(i)} onChange={(e) => setS({ ...s, weeklyOff: e.target.checked ? [...s.weeklyOff, i] : s.weeklyOff.filter((x) => x !== i) })} />{d}</label>)}</div>
          <p className="mt-1 text-xs text-slate-500">Used for working days in attendance and payroll.</p>
        </div>
        <div className="rounded-lg border border-slate-200 p-3">
          <p className="text-sm font-medium">Default working hours</p>
          <p className="text-xs text-slate-500">Applies to every staff member without a custom timing. You can set a different timing per person in their profile.</p>
          <div className="mt-2 grid gap-3 sm:grid-cols-3">
            <Input label="Starts at" type="time" value={s.defaultShift?.start ?? '09:00'} onChange={(e) => setS({ ...s, defaultShift: { ...s.defaultShift, start: e.target.value } })} />
            <Input label="Ends at" type="time" value={s.defaultShift?.end ?? '17:00'} onChange={(e) => setS({ ...s, defaultShift: { ...s.defaultShift, end: e.target.value } })} />
            <Input label="Grace minutes" type="number" min={0} max={120} value={s.defaultShift?.graceMinutes ?? 10} onChange={(e) => setS({ ...s, defaultShift: { ...s.defaultShift, graceMinutes: Math.min(120, Math.max(0, Number(e.target.value))) } })} />
          </div>
        </div>
        <Toggle label="Deduct salary for repeated late arrival" hint={`Every ${s.lateRule?.latesPerHalfDay ?? 3} late marks in a month = half day loss of pay`} checked={!!s.lateRule?.enabled} onChange={(v) => setS({ ...s, lateRule: { latesPerHalfDay: s.lateRule?.latesPerHalfDay ?? 3, enabled: v } })} />
        {s.lateRule?.enabled && <Input label="Late marks per half-day deduction" type="number" min={1} max={10} value={s.lateRule.latesPerHalfDay} onChange={(e) => setS({ ...s, lateRule: { ...s.lateRule, latesPerHalfDay: Math.min(10, Math.max(1, Number(e.target.value))) } })} wrapClass="max-w-xs" />}
      </>}
      <Select label="Keep attendance records for" wrapClass="max-w-xs" value={String(s.attendanceRetentionMonths ?? 6)} onChange={(e) => setS({ ...s, attendanceRetentionMonths: Number(e.target.value) })} options={[{ value: '6', label: '6 months' }, { value: '12', label: '12 months' }, { value: '24', label: '2 years' }, { value: '36', label: '3 years' }]} hint="Older daily attendance, class sessions and track-sheet data are purged automatically. Payslips and audit logs are kept." />
      <Input label="Receipt / admission number prefix" value={s.receiptPrefix} maxLength={6} onChange={(e) => setS({ ...s, receiptPrefix: e.target.value.toUpperCase() })} wrapClass="max-w-xs" hint="Example: SUN gives receipts like SUN/2026-27/0001" />
      <div className="flex justify-end"><Button onClick={save} loading={busy}>Save settings</Button></div>
    </div>
  );
}
