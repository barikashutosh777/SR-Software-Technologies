import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Plus, Trash2 } from 'lucide-react';
import { institutionApi } from '@/api/institution';
import { academicApi } from '@/api/academic';
import { feesApi } from '@/api/fees';
import { useAuth } from '@/auth/AuthProvider';
import { Badge, Button, Card, Input, Select, useToast } from '@/components/ui';
import { apiErrorMessage } from '@/lib/http';
import { cn } from '@/lib/utils';
import { fmtDate } from '@/lib/format';
import { ProfileForm } from '@/features/settings/ProfileForm';
import { BrandingForm } from '@/features/settings/BrandingForm';
import { PreferencesForm } from '@/features/settings/PreferencesForm';


export function SetupWizardPage() {
  const { user, updateInstitution, hasModule } = useAuth();
  const inst = user!.institution!;
  type K = 'profile' | 'branding' | 'year' | 'classes' | 'heads' | 'prefs';
  const keys: K[] = ['profile', 'branding', ...(hasModule('STUDENTS') ? ['year', 'classes'] as K[] : []), ...(hasModule('FEES') ? ['heads'] as K[] : []), 'prefs'];
  const LABEL: Record<K, string> = { profile: 'Profile', branding: 'Branding', year: 'Academic year', classes: 'Classes', heads: 'Fee heads', prefs: 'Preferences' };
  const STEPS = keys.map((k) => LABEL[k]);
  const [step, setStep] = useState(Math.min(inst.setupStep, keys.length - 1));
  const last = keys.length - 1;
  const nav = useNavigate();
  const toast = useToast();
  const next = async () => {
    try {
      const r = await institutionApi.completeSetupStep(step === last ? 6 : Math.min(step + 1, 5));
      updateInstitution(r);
      if (step === last) { toast.success('Setup complete. Welcome to your dashboard!'); nav('/app/dashboard', { replace: true }); }
      else setStep(step + 1);
    } catch (e) { toast.error(apiErrorMessage(e)); }
  };
  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="text-xl font-bold text-slate-900">Set up {inst.name}</h1>
      <p className="text-sm text-slate-500">A few quick steps and your institution's own app is ready.</p>
      <ol className="my-6 flex flex-wrap gap-2">
        {STEPS.map((s, i) => (
          <li key={s} className={cn('flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium', i < step ? 'bg-green-100 text-green-700' : i === step ? 'bg-brand text-white' : 'bg-slate-100 text-slate-500')}>
            {i < step ? <Check className="h-3.5 w-3.5" /> : <span>{i + 1}</span>}{s}
          </li>
        ))}
      </ol>
      <Card className="p-5">
        {keys[step] === 'profile' && <ProfileForm submitLabel="Save and continue" onSaved={next} />}
        {keys[step] === 'branding' && <BrandingForm submitLabel="Save and continue" onSaved={next} />}
        {keys[step] === 'year' && <YearStep onNext={next} />}
        {keys[step] === 'classes' && <ClassesStep onNext={next} />}
        {keys[step] === 'heads' && <HeadsStep onNext={next} />}
        {keys[step] === 'prefs' && <><p className="mb-4 text-sm text-slate-600">A few preferences. You can change these later in Settings. Your plan: <b>{inst.subscription.planName}</b>.</p><PreferencesForm onSaved={next} /></>}
      </Card>
      {step > 0 && <button className="mt-3 text-sm text-slate-500 hover:underline" onClick={() => setStep(step - 1)}>Back</button>}
    </div>
  );
}

function YearStep({ onNext }: { onNext: () => void }) {
  const { data } = useQuery({ queryKey: ['years'], queryFn: academicApi.years });
  const cur = data?.find((y) => y.isCurrent);
  return (
    <div>
      <p className="text-sm text-slate-600">Fees and enrolments are tracked per academic year.</p>
      {cur && <div className="my-4 rounded-lg bg-slate-50 p-4 text-sm"><b>{cur.name}</b> ({fmtDate(cur.startDate)} to {fmtDate(cur.endDate)}) <Badge tone="green">Current</Badge></div>}
      <p className="text-xs text-slate-500">You can add more years later in Classes & Subjects.</p>
      <div className="mt-4 flex justify-end"><Button onClick={onNext}>Continue</Button></div>
    </div>
  );
}

function ClassesStep({ onNext }: { onNext: () => void }) {
  const qc = useQueryClient(); const toast = useToast();
  const { data } = useQuery({ queryKey: ['classes'], queryFn: academicApi.classes });
  const [name, setName] = useState('');
  const add = useMutation({ mutationFn: () => academicApi.saveClass({ name: name.trim() }), onSuccess: () => { setName(''); qc.invalidateQueries({ queryKey: ['classes'] }); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  const del = useMutation({ mutationFn: (id: string) => academicApi.deleteClass(id), onSuccess: () => qc.invalidateQueries({ queryKey: ['classes'] }), onError: (e) => toast.error(apiErrorMessage(e)) });
  return (
    <div>
      <p className="text-sm text-slate-600">Add your classes, courses or batches (e.g. Class 10, JEE 2027 Batch, B.Com 1st Year).</p>
      <form className="my-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) add.mutate(); }}>
        <Input placeholder="Class name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} wrapClass="flex-1" />
        <Button type="submit" loading={add.isPending}><Plus className="h-4 w-4" />Add</Button>
      </form>
      <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
        {data?.map((c) => <li key={c.id} className="flex items-center justify-between px-3 py-2 text-sm">{c.name}<button aria-label={`Delete ${c.name}`} onClick={() => del.mutate(c.id)} className="text-slate-400 hover:text-red-600"><Trash2 className="h-4 w-4" /></button></li>)}
        {!data?.length && <li className="px-3 py-4 text-center text-sm text-slate-400">No classes yet</li>}
      </ul>
      <div className="mt-4 flex justify-end"><Button onClick={onNext} disabled={!data?.length}>Continue</Button></div>
    </div>
  );
}

function HeadsStep({ onNext }: { onNext: () => void }) {
  const qc = useQueryClient(); const toast = useToast();
  const { data } = useQuery({ queryKey: ['feeHeads'], queryFn: feesApi.heads });
  const [name, setName] = useState(''); const [freq, setFreq] = useState('MONTHLY');
  const add = useMutation({ mutationFn: () => feesApi.saveHead({ name: name.trim(), frequency: freq as never, active: true }), onSuccess: () => { setName(''); qc.invalidateQueries({ queryKey: ['feeHeads'] }); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  return (
    <div>
      <p className="text-sm text-slate-600">Fee heads are the types of fees you charge. Common ones are already added. You will set amounts per class in Fee Setup.</p>
      <form className="my-4 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) add.mutate(); }}>
        <Input placeholder="e.g. Transport Fee" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} wrapClass="flex-1" />
        <Select value={freq} onChange={(e) => setFreq(e.target.value)} options={['MONTHLY', 'QUARTERLY', 'HALF_YEARLY', 'YEARLY', 'ONE_TIME', 'AD_HOC'].map((v) => ({ value: v, label: v.replace('_', ' ') }))} />
        <Button type="submit" loading={add.isPending}><Plus className="h-4 w-4" />Add</Button>
      </form>
      <div className="flex flex-wrap gap-2">{data?.map((h) => <Badge key={h.id} tone="blue">{h.name} · {h.frequency.replace('_', ' ').toLowerCase()}</Badge>)}</div>
      <div className="mt-4 flex justify-end"><Button onClick={onNext}>Continue</Button></div>
    </div>
  );
}
