import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { isAxiosError } from 'axios';
import { Building2, Eye, EyeOff, Lock } from 'lucide-react';
import { authApi } from '@/api/auth';
import { useAuth } from '@/auth/AuthProvider';
import { Button, Input } from '@/components/ui';
import { CaptchaField } from '@/components/security/CaptchaField';
import { OtpStep } from '@/components/security/OtpStep';
import { apiErrorMessage } from '@/lib/http';
import { isCompanyUser, type CaptchaAnswer, type OtpRequired, type User } from '@/types';
import { env } from '@/config/env';

const schema = z.object({ email: z.string().trim().email('Enter a valid email').max(120), password: z.string().min(1, 'Password is required').max(128) });
type Form = z.infer<typeof schema>;

/** Where to go after signing in. */
export const homeFor = (u: User | null | undefined) => (isCompanyUser(u) ? '/app/platform' : '/app/dashboard');

/**
 * Email + password sign-in used by both login pages.
 * After a few wrong passwords the server asks for the number captcha; owners, admins and the company team
 * then confirm with a 6-digit SMS code.
 */
export function SignInForm({ slug, onDone, forgotHref, demo }: {
  slug: string; onDone: (u: User) => void; forgotHref: string; demo?: { email: string; label: string }[];
}) {
  const { login, verifyLogin } = useAuth();
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [choices, setChoices] = useState<{ slug: string; name: string }[] | null>(null);
  const [needCaptcha, setNeedCaptcha] = useState(false);
  const [captcha, setCaptcha] = useState<CaptchaAnswer | null>(null);
  const [captchaKey, setCaptchaKey] = useState(0);
  const [otp, setOtp] = useState<OtpRequired | null>(null);
  const [usedSlug, setUsedSlug] = useState(slug);
  const { register, handleSubmit, setValue, getValues, formState: { errors, isSubmitting } } = useForm<Form>({ resolver: zodResolver(schema) });
  const onCaptcha = useCallback((v: CaptchaAnswer | null) => setCaptcha(v), []);

  const attempt = async (s: string, f: Form) => {
    setError(null);
    if (needCaptcha && !captcha) { setError('Please type the number shown in the picture.'); return; }
    try {
      const r = await login(s, f.email, f.password, needCaptcha ? captcha ?? undefined : undefined);
      setUsedSlug(s);
      if ('otpRequired' in r) { setOtp(r); setChoices(null); return; }
      onDone(r);
    } catch (e) {
      const d = isAxiosError(e) ? (e.response?.data as { code?: string; captchaRequired?: boolean; institutions?: { slug: string; name: string }[] } | undefined) : undefined;
      if (d?.code === 'CHOOSE_INSTITUTION' && d.institutions) { setChoices(d.institutions); return; }
      if (d?.captchaRequired) setNeedCaptcha(true);
      if (needCaptcha || d?.captchaRequired) setCaptchaKey((k) => k + 1); // every picture works once
      setError(apiErrorMessage(e, 'Invalid email or password'));
    }
  };

  if (otp) {
    return (
      <div>
        <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-700"><Lock className="h-4 w-4 text-brand" />Two-step sign-in</p>
        <OtpStep challenge={otp} submitText="Verify & sign in"
          onVerify={async (code) => { onDone(await verifyLogin(otp.otpToken, code)); }}
          onResend={() => authApi.resendOtp(otp.otpToken)}
          onBack={() => { setOtp(null); setValue('password', ''); }} />
        {usedSlug === 'platform' && <p className="mt-3 text-xs text-slate-500">App owner accounts always need the SMS code.</p>}
      </div>
    );
  }

  if (choices) {
    return (
      <div className="space-y-2">
        {error && <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}
        <p className="text-sm text-slate-600">Your email is used in more than one institution. Choose where to sign in:</p>
        {choices.map((c) => <button key={c.slug} type="button" onClick={() => attempt(c.slug, getValues())} className="flex w-full items-center gap-3 rounded-xl border border-slate-200 p-3 text-left hover:border-brand hover:bg-slate-50"><Building2 className="h-5 w-5 text-slate-400" /><span className="font-medium">{c.name}</span></button>)}
        <button type="button" className="text-sm text-slate-500 hover:underline" onClick={() => setChoices(null)}>Back</button>
      </div>
    );
  }

  return (
    <>
      {error && <div role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      <form onSubmit={handleSubmit((f) => attempt(slug, f))} className="space-y-4" noValidate>
        <Input label="Email" type="email" autoComplete="username" autoFocus {...register('email')} error={errors.email?.message} />
        <div className="relative">
          <Input label="Password" type={show ? 'text' : 'password'} autoComplete="current-password" {...register('password')} error={errors.password?.message} />
          <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-2.5 top-8 text-slate-400 hover:text-slate-600" aria-label={show ? 'Hide password' : 'Show password'}>{show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
        </div>
        {needCaptcha && <CaptchaField onChange={onCaptcha} resetKey={captchaKey} />}
        <div className="flex justify-end"><Link to={forgotHref} className="text-sm text-brand hover:underline">Forgot password?</Link></div>
        <Button type="submit" className="w-full py-2.5" loading={isSubmitting}>Sign in</Button>
      </form>
      {env.useMock && demo && demo.length > 0 && (
        <div className="mt-6 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-800">
          <p className="font-semibold">Demo accounts (password: Admin@123)</p>
          <p className="mt-0.5 text-blue-700">Owners and the app owner get a demo SMS code shown on screen.</p>
          <div className="mt-2 flex flex-wrap gap-1.5">{demo.map((d) => <button key={d.email} type="button" className="rounded-md bg-white px-2 py-1 ring-1 ring-blue-200 hover:bg-blue-100" onClick={() => { setValue('email', d.email); setValue('password', 'Admin@123'); }}>{d.label}</button>)}</div>
        </div>
      )}
    </>
  );
}
