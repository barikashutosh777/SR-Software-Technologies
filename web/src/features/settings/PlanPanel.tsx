import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Countdown } from '@/components/Countdown';
import { SubscribeModal } from '@/features/billing/SubscribeModal';
import { CheckCircle2, Crown, Download, Lock, XCircle } from 'lucide-react';
import { useAuth } from '@/auth/AuthProvider';
import { dataApi } from '@/api/users';
import { Button } from '@/components/ui';
import { MODULES, MODULE_INFO } from '@/lib/modules';
import { fmtDate, toISODate } from '@/lib/format';
import { downloadBlob } from '@/lib/utils';
import { SubStatusBadge } from '@/features/platform/shared';

/** What the institution has bought, plus a full data export (the institution owns its data). */
export function PlanPanel() {
  const { user } = useAuth();
  const inst = user!.institution!; const sub = inst.subscription; const pf = user!.platform;
  const [pay, setPay] = useState(false);
  const exp = useMutation({ mutationFn: dataApi.exportAll, onSuccess: (d) => downloadBlob(new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' }), `${inst.slug}-data-${toISODate()}.json`) });
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div>
        <div className="flex flex-wrap items-center gap-2"><h3 className="text-lg font-semibold">{sub.planName}</h3><SubStatusBadge status={sub.status} /></div>
        <p className="text-sm text-slate-500">Valid until <b>{fmtDate(sub.validUntil)}</b>{sub.maxStudents ? ` · up to ${sub.maxStudents} students` : ''}{sub.maxStaff ? ` · up to ${sub.maxStaff} staff` : ''}</p>
        <ul className="mt-4 space-y-2">
          {MODULES.map((m) => { const on = sub.modules.includes(m); return (
            <li key={m} className="flex items-start gap-2 text-sm">{on ? <CheckCircle2 className="mt-0.5 h-4 w-4 text-green-600" /> : <XCircle className="mt-0.5 h-4 w-4 text-slate-300" />}<span className={on ? '' : 'text-slate-400'}><b>{MODULE_INFO[m].label}</b><span className="block text-xs text-slate-500">{MODULE_INFO[m].description}</span></span></li>
          ); })}
        </ul>
        {sub.status === 'TRIAL' && <div className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900"><p className="mb-2 font-medium">Free trial ends in</p><Countdown until={sub.validUntil} /></div>}
        <Button className="mt-4" onClick={() => setPay(true)}><Crown className="h-4 w-4" />{sub.status === 'TRIAL' ? 'Choose a plan' : sub.status === 'EXPIRED' ? 'Pay & reactivate' : 'Renew or change plan'}</Button>
        <p className="mt-4 rounded-lg bg-slate-50 p-3 text-sm">Need a custom plan or only one module? Contact <b>{pf?.companyName}</b>: {pf?.supportPhone} · {pf?.supportEmail}</p>
        {pay && <SubscribeModal open onClose={() => setPay(false)} expired={sub.status === 'EXPIRED'} />}
      </div>
      <div>
        <h3 className="text-lg font-semibold">Your data</h3>
        <p className="mt-1 text-sm text-slate-600">All data you enter belongs to your institution. Download a complete copy any time: students, attendance, fees, payments, staff, salary, hostel, expenses and the audit log.</p>
        <Button className="mt-3" variant="secondary" loading={exp.isPending} onClick={() => exp.mutate()}><Download className="h-4 w-4" />Download all data (JSON)</Button>
        <div className="mt-4 flex gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          <Lock className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="font-semibold">Your data is private and encrypted</p>
            <p className="mt-1">Names, phone numbers, addresses, parent details, payment references, payer names and notes are encrypted with a key that belongs only to your institution. In the database they are unreadable.</p>
            <p className="mt-1">{user?.platform?.companyName || 'SR Software Technologies'} (the app provider) cannot open your students, staff, attendance, marks or payments. They see only your plan, your account contact and totals such as how many students you have.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
