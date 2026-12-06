import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { Check, Gift, PartyPopper, Smartphone, Tag, X } from 'lucide-react';
import { authApi, publicApi, siteApi } from '@/api/auth';
import { useAuth } from '@/auth/AuthProvider';
import { Countdown } from '@/components/Countdown';
import { Button, Input, Select } from '@/components/ui';
import { PublicShell } from '@/features/landing/PublicShell';
import { CaptchaField } from '@/components/security/CaptchaField';
import { OtpStep } from '@/components/security/OtpStep';
import type { CaptchaAnswer, OtpChallenge } from '@/types';
import { PasswordStrength } from '@/features/auth/PasswordFields';
import { apiErrorMessage, apiFieldErrors } from '@/lib/http';
import { passwordRules } from '@/lib/security';
import { MODULE_INFO } from '@/lib/modules';
import { fmtDate, money, toISODate } from '@/lib/format';
import { cn } from '@/lib/utils';

const schema = z.object({
  institutionName: z.string().trim().min(3, 'At least 3 characters').max(100),
  type: z.enum(['TUITION', 'COACHING', 'SCHOOL', 'COLLEGE']),
  ownerName: z.string().trim().min(2, 'Required').max(80),
  email: z.string().trim().email('Enter a valid email').max(120),
  phone: z.string().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit mobile number'),
  city: z.string().trim().min(2, 'Required').max(60),
  password: z.string().regex(passwordRules.regex, passwordRules.message),
  acceptTerms: z.boolean().refine((v) => v, 'Please accept the terms'),
  website: z.string().max(0).optional(), // honeypot: bots fill hidden fields
});
type Form = z.infer<typeof schema>;
type Offer = { code: string; title: string; discountPercent: number; extraFreeDays: number };

/** Join as an institution: free trial starts at once and the owner is signed in straight to the setup wizard. */
export function RegisterPage() {
  const nav = useNavigate(); const [params] = useSearchParams(); const { setSession } = useAuth();
  const { data: site } = useQuery({ queryKey: ['publicSite'], queryFn: siteApi.get, staleTime: 60_000 });
  const [planId, setPlanId] = useState(params.get('plan') ?? '');
  const [code, setCode] = useState(params.get('offer') ?? '');
  const [offer, setOffer] = useState<Offer | null>(null);
  const [offerErr, setOfferErr] = useState('');
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, watch, setError: setFieldError, formState: { errors, isSubmitting } } = useForm<Form>({ resolver: zodResolver(schema), defaultValues: { type: 'TUITION' } });
  const [captcha, setCaptcha] = useState<CaptchaAnswer | null>(null);
  const [captchaKey, setCaptchaKey] = useState(0);
  const onCaptcha = useCallback((v: CaptchaAnswer | null) => setCaptcha(v), []);
  // Step 2: the mobile number is verified with an SMS code before the account is created.
  const [pending, setPending] = useState<{ form: Form; challenge: OtpChallenge } | null>(null);

  const plans = site?.plans ?? [];
  const plan = plans.find((p) => p.id === planId) ?? plans.find((p) => p.isDefault) ?? plans[0];
  useEffect(() => { if (!planId && plan) setPlanId(plan.id); }, [plan, planId]);
  const trialDays = (site?.trialDays ?? 30) + (offer?.extraFreeDays ?? 0);
  const trialEnd = (() => { const d = new Date(); d.setDate(d.getDate() + trialDays); return toISODate(d); })();

  const apply = async (c = code) => {
    setOfferErr(''); setOffer(null);
    if (!c.trim()) return;
    try { setOffer(await siteApi.checkOffer(c.trim(), planId || undefined)); }
    catch (e) { setOfferErr(apiErrorMessage(e)); }
  };
  useEffect(() => { if (params.get('offer') && planId) void apply(params.get('offer')!); }, [planId]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Step 1: details are valid -> captcha -> SMS code to the owner's mobile. */
  const submit = async (f: Form) => {
    setError(null);
    if (f.website) return; // honeypot: silently ignore bots
    if (!captcha) { setError('Please type the number shown in the picture.'); return; }
    try {
      const challenge = await authApi.sendOtp(f.phone, captcha);
      setPending({ form: f, challenge });
    } catch (e) {
      const fe = apiFieldErrors(e); Object.entries(fe).forEach(([k, m]) => { if (k !== 'captcha') setFieldError(k as keyof Form, { message: m }); });
      setError(apiErrorMessage(e)); setCaptchaKey((k) => k + 1);
    }
  };

  /** Step 2: code is right -> create the institution and sign in. Field problems send the user back to the form. */
  const finish = async (code: string) => {
    if (!pending) return;
    const { website: _hp, ...f } = pending.form; void _hp;
    try {
      const r = await publicApi.register({ ...f, planId: plan?.id, offerCode: offer?.code, otpToken: pending.challenge.otpToken, otpCode: code });
      setSession(r.accessToken, r.user);
      nav('/app/setup', { replace: true, state: { welcome: true, trialDays: r.trialDays } });
    } catch (e) {
      const fe = apiFieldErrors(e);
      const formFields = Object.keys(fe).filter((k) => k !== 'otpCode');
      if (formFields.length) {
        formFields.forEach((k) => setFieldError(k as keyof Form, { message: fe[k]! }));
        setError(apiErrorMessage(e)); setPending(null); setCaptchaKey((k) => k + 1);
        return;
      }
      throw e; // wrong / expired code: shown inside the code step
    }
  };

  const side = (
    <div>
      <p className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-white/70"><PartyPopper className="h-4 w-4" />Your free trial</p>
      <p className="mt-2 text-4xl font-extrabold">{trialDays} days free</p>
      <p className="mt-1 text-white/75">No card needed. Free until <b>{fmtDate(trialEnd)}</b>.</p>
      <Countdown until={trialEnd} tone="light" className="mt-4" />
      {plan && (
        <div className="mt-6 rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur">
          <p className="text-sm text-white/70">Plan after trial</p>
          <p className="text-xl font-bold">{plan.name}</p>
          <p className="text-white/80">{money(plan.monthlyPrice)}/month or {money(plan.yearlyPrice)}/year{offer?.discountPercent ? <span className="ml-1 font-semibold" style={{ color: 'var(--lp-accent)' }}>({offer.discountPercent}% off with {offer.code})</span> : ''}</p>
          <ul className="mt-3 grid grid-cols-2 gap-1.5 text-sm text-white/85">{plan.modules.map((m) => <li key={m} className="flex gap-1.5"><Check className="h-4 w-4 shrink-0" style={{ color: 'var(--lp-accent)' }} />{MODULE_INFO[m].label}</li>)}</ul>
        </div>
      )}
    </div>
  );

  return (
    <PublicShell title="Join as an institution" subtitle={`Create your account in 2 minutes and start your ${trialDays}-day free trial.`} side={side}>
      {error && <div role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      {pending && (
        <div>
          <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-700"><Smartphone className="h-4 w-4 text-brand" />Verify your mobile number</p>
          <OtpStep challenge={pending.challenge} submitText={`Verify & start ${trialDays}-day free trial`} onVerify={finish}
            onResend={() => authApi.resendOtp(pending.challenge.otpToken)}
            onBack={() => { setPending(null); setCaptchaKey((k) => k + 1); }} />
          <p className="mt-3 text-xs text-slate-500">Wrong number? Press Back and correct it.</p>
        </div>
      )}
      <form onSubmit={handleSubmit(submit)} className={cn('space-y-5', pending && 'hidden')} noValidate>
        <fieldset className="space-y-3">
          <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">1 · Choose a plan</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {plans.map((p) => (
              <button key={p.id} type="button" onClick={() => { setPlanId(p.id); if (offer) void apply(offer.code); }} aria-pressed={plan?.id === p.id}
                className={cn('rounded-xl border p-3 text-left transition', plan?.id === p.id ? 'border-brand bg-brand-light ring-1 ring-brand' : 'border-slate-200 hover:border-slate-300')}>
                <p className="flex items-center justify-between text-sm font-semibold">{p.name}{p.isDefault && <span className="rounded-full bg-amber-100 px-1.5 text-[10px] text-amber-700">Popular</span>}</p>
                <p className="text-xs text-slate-500">{money(p.monthlyPrice)}/month after trial</p>
              </button>
            ))}
          </div>
          <div>
            <label className="label" htmlFor="offer">Offer code (optional)</label>
            <div className="flex gap-2">
              <div className="relative flex-1"><Tag className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input id="offer" className="input pl-9 uppercase" maxLength={20} value={code} onChange={(e) => { setCode(e.target.value.toUpperCase()); setOffer(null); setOfferErr(''); }} placeholder="e.g. EXTRA15" /></div>
              <Button type="button" variant="secondary" onClick={() => apply()} disabled={!code.trim()}>Apply</Button>
            </div>
            {offer && <p className="mt-1.5 flex items-center gap-1.5 text-sm text-green-700"><Gift className="h-4 w-4" /><b>{offer.code}</b> applied: {offer.extraFreeDays > 0 && `${offer.extraFreeDays} extra free days`}{offer.extraFreeDays > 0 && offer.discountPercent > 0 && ' and '}{offer.discountPercent > 0 && `${offer.discountPercent}% off when you pay`}<button type="button" onClick={() => { setOffer(null); setCode(''); }} aria-label="Remove offer" className="ml-1 text-slate-400"><X className="h-3.5 w-3.5" /></button></p>}
            {offerErr && <p className="mt-1.5 text-sm text-red-600">{offerErr}</p>}
          </div>
        </fieldset>
        <fieldset className="space-y-3">
          <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">2 · Your institution</legend>
          <Input label="Institution name" required {...register('institutionName')} error={errors.institutionName?.message} autoComplete="organization" />
          <div className="grid grid-cols-2 gap-3">
            <Select label="Type" options={[{ value: 'TUITION', label: 'Tuition centre' }, { value: 'COACHING', label: 'Coaching institute' }, { value: 'SCHOOL', label: 'School' }, { value: 'COLLEGE', label: 'College' }]} {...register('type')} />
            <Input label="City" required {...register('city')} error={errors.city?.message} autoComplete="address-level2" />
          </div>
        </fieldset>
        <fieldset className="space-y-3">
          <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">3 · Your login</legend>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Your name" required {...register('ownerName')} error={errors.ownerName?.message} autoComplete="name" />
            <Input label="Mobile" required inputMode="numeric" maxLength={10} {...register('phone')} error={errors.phone?.message} autoComplete="tel-national" />
          </div>
          <Input label="Email" type="email" required {...register('email')} error={errors.email?.message} autoComplete="email" />
          <div><Input label="Password" type="password" required {...register('password')} error={errors.password?.message} autoComplete="new-password" /><PasswordStrength value={watch('password') ?? ''} /></div>
        </fieldset>
        <input type="text" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden {...register('website')} />
        <label className="flex items-start gap-2 text-sm text-slate-600">
          <input type="checkbox" className="mt-0.5 rounded" {...register('acceptTerms')} />
          <span>I agree to the <a href="/terms" target="_blank" rel="noopener" className="text-brand underline">Terms of Service</a> and <a href="/privacy" target="_blank" rel="noopener" className="text-brand underline">Privacy Policy</a>.</span>
        </label>
        {errors.acceptTerms && <p className="text-xs text-red-600">{errors.acceptTerms.message}</p>}
        <CaptchaField onChange={onCaptcha} resetKey={captchaKey} />
        <Button type="submit" className="w-full py-2.5" loading={isSubmitting}>Verify mobile & continue</Button>
        <p className="text-center text-xs text-slate-500">We send a 6-digit code to your mobile to confirm it is yours. Then you are signed in and taken to a quick setup. After the trial, choose a plan and pay by UPI or bank transfer.</p>
      </form>
      <p className="mt-6 text-center text-sm text-slate-500">Already registered? <Link to="/login" className="font-medium text-brand hover:underline">Sign in</Link></p>
    </PublicShell>
  );
}
