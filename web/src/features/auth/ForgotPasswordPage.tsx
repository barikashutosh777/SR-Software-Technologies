import { useCallback, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import { publicApi, authApi } from '@/api/auth';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { Button, Input } from '@/components/ui';
import { CaptchaField } from '@/components/security/CaptchaField';
import { OtpStep } from '@/components/security/OtpStep';
import { useBranding } from '@/theme/BrandingProvider';
import { apiErrorMessage } from '@/lib/http';
import { isValidSlug, passwordRules } from '@/lib/security';
import type { CaptchaAnswer, OtpChallenge } from '@/types';
import { PasswordStrength } from './PasswordFields';

/**
 * Reset password with an SMS code sent to the account's registered mobile:
 * 1) email + number captcha  2) code + new password.
 * The first step answers the same way whether or not the email exists.
 */
export function ForgotPasswordPage() {
  const { slug = '' } = useParams();
  const branded = slug !== '' && (isValidSlug(slug) || slug === 'platform');
  const { data: brand } = useQuery({ queryKey: ['branding', slug], queryFn: () => publicApi.branding(slug), enabled: branded });
  useBranding(brand?.branding, brand?.name);
  const [email, setEmail] = useState('');
  const [emailErr, setEmailErr] = useState('');
  const [captcha, setCaptcha] = useState<CaptchaAnswer | null>(null);
  const [captchaKey, setCaptchaKey] = useState(0);
  const [challenge, setChallenge] = useState<OtpChallenge | null>(null);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const onCaptcha = useCallback((v: CaptchaAnswer | null) => setCaptcha(v), []);
  const loginHref = slug ? `/i/${slug}/login` : '/login';

  const pwErr = password && !passwordRules.regex.test(password) ? passwordRules.message : '';
  const confirmErr = confirm && confirm !== password ? 'Passwords do not match' : '';

  const send = async (e: React.FormEvent) => {
    e.preventDefault(); setError(null);
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) { setEmailErr('Enter a valid email'); return; }
    if (!captcha) { setError('Please type the number shown in the picture.'); return; }
    setBusy(true);
    try { setChallenge(await authApi.forgotPassword(slug, email.trim(), captcha)); }
    catch (err) { setError(apiErrorMessage(err)); setCaptchaKey((k) => k + 1); }
    finally { setBusy(false); }
  };

  return (
    <AuthLayout branding={brand} title="Reset password" subtitle={challenge ? 'Enter the SMS code and choose a new password.' : 'We will send a code to the mobile number registered with your account.'}>
      {done ? (
        <div className="space-y-4">
          <div className="flex gap-2 rounded-lg bg-green-50 p-4 text-sm text-green-800"><CheckCircle2 className="h-5 w-5 shrink-0" />Password updated. You have been signed out on other devices.</div>
          <Link to={loginHref} className="block w-full rounded-lg bg-brand py-2.5 text-center font-medium text-white">Sign in</Link>
        </div>
      ) : challenge ? (
        <OtpStep challenge={challenge} submitText="Update password" canSubmit={!!password && !pwErr && confirm === password}
          onVerify={async (code) => { await authApi.resetPassword(challenge.otpToken, code, password); setDone(true); }}
          onResend={() => authApi.resendOtp(challenge.otpToken)}
          onBack={() => { setChallenge(null); setCaptchaKey((k) => k + 1); }}>
          <div>
            <Input label="New password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} error={pwErr} maxLength={64} />
            <PasswordStrength value={password} />
          </div>
          <Input label="Confirm new password" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} error={confirmErr} maxLength={64} />
        </OtpStep>
      ) : (
        <form className="space-y-4" onSubmit={send} noValidate>
          {error && <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}
          <Input label="Email" type="email" required value={email} onChange={(e) => { setEmail(e.target.value); setEmailErr(''); }} autoComplete="email" maxLength={120} error={emailErr} autoFocus />
          <CaptchaField onChange={onCaptcha} resetKey={captchaKey} />
          <Button type="submit" className="w-full py-2.5" loading={busy}>Send code</Button>
        </form>
      )}
      <p className="mt-6 text-center text-sm"><Link to={loginHref} className="text-brand hover:underline">Back to sign in</Link></p>
    </AuthLayout>
  );
}
